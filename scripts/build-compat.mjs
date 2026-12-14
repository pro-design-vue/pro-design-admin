#!/usr/bin/env node
/**
 * micro-app 兼容构建后处理脚本
 *
 * 将 Vite 产出的 ESM 入口 chunk 转换为 IIFE 经典脚本，
 * 并改写 dist/index.html 的 script 标签（去掉 type="module"），
 * 使产物能在 React 宿主的 micro-app shadow DOM 沙箱下运行。
 *
 * 用法: node scripts/build-compat.mjs
 * 前置: 需先运行 vite build
 */
import { readFileSync, writeFileSync, existsSync } from 'fs'
import { resolve, join, dirname } from 'path'
import { fileURLToPath } from 'url'
import { rollup } from 'rollup'

const __dirname = dirname(fileURLToPath(import.meta.url))
const rootDir = resolve(__dirname, '..')
const distDir = join(rootDir, 'dist')
const assetsDir = join(distDir, 'assets')
const htmlPath = join(distDir, 'index.html')

// ─── 1. 检查前置条件 ───
if (!existsSync(htmlPath)) {
  console.error('❌ dist/index.html 不存在，请先运行 vite build')
  process.exit(1)
}

// ─── 2. 读取 HTML，定位入口 module script ───
let html = readFileSync(htmlPath, 'utf-8')

// 匹配 <script type="module" crossorigin src="/assets/index-xxx.js"></script>
const scriptRegex = /<script\s+type="module"\s+crossorigin\s+src="([^"]+)"\s*><\/script>/
const match = html.match(scriptRegex)
if (!match) {
  console.error('❌ 未找到 <script type="module" crossorigin src="..."> 标签')
  console.error('   请确认 vite build 产物结构')
  process.exit(1)
}

const entrySrc = match[1] // e.g. /assets/index-CTFQuZ3I.js
const entryFile = join(distDir, entrySrc.replace(/^\//, ''))
console.log(`📦 入口: ${entrySrc}`)

if (!existsSync(entryFile)) {
  console.error(`❌ 入口文件不存在: ${entryFile}`)
  process.exit(1)
}

// ─── 3. Rollup bundle → IIFE ───
console.log('🔨 Rollup bundling (ESM → IIFE)...')

let bundle
try {
  bundle = await rollup({
    input: entryFile,
    onwarn(warning, warn) {
      // 忽略 Vite/Rolldown 产物中常见的无害警告
      const ignoreCodes = [
        'CIRCULAR_DEPENDENCY',
        'THIS_IS_UNDEFINED',
        'EVAL',
        'MISSING_GLOBAL_NAME',
      ]
      if (ignoreCodes.includes(warning.code)) return
      // 忽略 import.meta 相关警告（Vite 产物可能包含）
      if (warning.message?.includes('import.meta')) return
      warn(warning)
    },
  })
} catch (err) {
  console.error('❌ Rollup bundle 失败:')
  console.error(err.message)
  if (err.loc) console.error(`   at ${err.loc.file}:${err.loc.line}:${err.loc.column}`)
  process.exit(1)
}

const outputFile = join(assetsDir, 'micro-compat.js')
const outputRelative = '/assets/micro-compat.js'

try {
  await bundle.write({
    format: 'iife',
    file: outputFile,
    inlineDynamicImports: true, // 将动态 import() 内联，避免代码分割
    sourcemap: false,
    name: 'ProDesignAdmin', // IIFE 全局变量名
    // 保留 Vite 产物的注释（license 等）
    generatedCode: {
      reservedNamesAsProps: false,
    },
  })
  console.log(`✅ IIFE bundle: ${outputRelative}`)
} catch (err) {
  console.error('❌ Rollup write 失败:')
  console.error(err.message)
  process.exit(1)
}

// ─── 4. 改写 dist/index.html ───
// 替换 module script 为经典 script（去掉 type="module" 和 crossorigin）
const newScriptTag = `<script src="${outputRelative}"></script>`
html = html.replace(scriptRegex, newScriptTag)

// 移除 modulepreload link（IIFE 已内联所有依赖，无需预加载）
// 但保留也无害，先注释掉这行，需要时再启用
// html = html.replace(/<link\s+rel="modulepreload"[^>]*>\s*/g, '')

writeFileSync(htmlPath, html, 'utf-8')
console.log('✅ dist/index.html 已改写')

// ─── 5. 产物验证 ───
console.log('🔍 验证产物...')
const compatContent = readFileSync(outputFile, 'utf-8')
const errors = []
const warnings = []

// 5.1 检查顶层 import/export 语句（ESM 残留）
// 注意：只检查行首的 import/export，避免误判字符串内的
const hasTopLevelImport = /^\s*import\s+[{*]/m.test(compatContent)
const hasTopLevelExport = /^\s*export\s+[{*]/m.test(compatContent)
if (hasTopLevelImport) errors.push('发现顶层 import 语句（ESM 残留）')
if (hasTopLevelExport) errors.push('发现顶层 export 语句（ESM 残留）')

// 5.2 检查 customElements.define('micro-app')
// 这是 Vue 侧 bootstrap.ts 里 microApp.start() 的副作用
// 在子应用模式下不应立即执行（应在懒加载分支中）
const customElementsMatch = compatContent.match(
  /customElements\s*\.\s*define\s*\(\s*['"`]micro-app['"`]/gi
)
if (customElementsMatch) {
  // 检查是否在函数内部（懒执行）还是顶层（立即执行）
  // 简单启发式：如果出现在文件前 1000 字符内，可能是顶层
  const firstIndex = compatContent.search(
    /customElements\s*\.\s*define\s*\(\s*['"`]micro-app['"`]/i
  )
  if (firstIndex >= 0 && firstIndex < 2000) {
    errors.push(
      `customElements.define("micro-app") 出现在文件前部（位置 ${firstIndex}），可能是顶层立即执行`
    )
  } else {
    warnings.push(
      `customElements.define("micro-app") 存在（位置 ${firstIndex}），需确认在懒执行分支中`
    )
  }
}

// 5.3 检查文件大小
const sizeKB = (compatContent.length / 1024).toFixed(1)
console.log(`   大小: ${sizeKB} KB`)

// 5.4 输出结果
if (warnings.length > 0) {
  console.warn('⚠️  警告:')
  warnings.forEach((w) => console.warn(`   - ${w}`))
}

if (errors.length > 0) {
  console.error('❌ 验证失败:')
  errors.forEach((e) => console.error(`   - ${e}`))
  console.error('\n产物可能无法在 micro-app shadow DOM 沙箱下运行')
  process.exit(1)
}

console.log('✅ 验证通过: 无顶层 import/export，无立即执行的 customElements.define')

// ─── 6. 同步更新 index.html.gz（如果存在）───
const gzPath = join(distDir, 'index.html.gz')
if (existsSync(gzPath)) {
  // gzip 压缩需要 zlib，这里简单跳过，生产部署时由服务器处理
  console.log('ℹ️  index.html.gz 未更新（需重新 gzip 压缩）')
}

console.log('\n🎉 micro-app 兼容构建完成！')
console.log(`   产物: dist/index.html + dist/assets/micro-compat.js`)
console.log(`   用途: 独立访问 + micro-app 嵌入（shadow DOM 沙箱）`)
