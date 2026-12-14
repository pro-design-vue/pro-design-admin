#!/usr/bin/env node
/**
 * micro-app 集成测试服务器
 *
 * 单端口同时服务三类资源，保证同源（避免 CORS）：
 *   /test-host        → test-micro/host.html   测试宿主页面
 *   /micro-app.js     → node_modules 里的 micro-app UMD 构建
 *   其余所有路径       → dist/                   Vue 子应用产物
 *
 * 用法: node scripts/serve-micro-test.mjs [port]
 * 前置: 已运行 pnpm build（dist 需存在且为 IIFE 兼容产物）
 */
import { createServer } from 'http'
import { readFile, stat } from 'fs/promises'
import { resolve, join, dirname, normalize } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const rootDir = resolve(__dirname, '..')
const distDir = join(rootDir, 'dist')
const hostPage = join(rootDir, 'test-micro', 'host.html')
const microAppUmd = join(
  rootDir,
  'node_modules',
  '@micro-zoe',
  'micro-app',
  'lib',
  'index.umd.js',
)

const PORT = Number(process.argv[2]) || 4173

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.map': 'application/json; charset=utf-8',
}

function mimeOf(file) {
  const dot = file.lastIndexOf('.')
  return dot === -1 ? 'application/octet-stream' : MIME[file.slice(dot)] || 'application/octet-stream'
}

async function sendFile(res, file, code = 200) {
  const body = await readFile(file)
  res.writeHead(code, {
    'Content-Type': mimeOf(file),
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
  })
  res.end(body)
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`)
  let pathname = decodeURIComponent(url.pathname)

  try {
    // 测试宿主页面
    // /vue-app/* 也映射到宿主页面，用于模拟真实宿主 URL 位于 baseroute 下的场景
    // （vue-router 以 baseroute 为 base，宿主 URL 必须在其下才能正确解析子应用路由）
    if (
      pathname === '/test-host' ||
      pathname === '/test-host/' ||
      pathname.startsWith('/vue-app')
    ) {
      return await sendFile(res, hostPage)
    }
    // micro-app UMD 库
    if (pathname === '/micro-app.js') {
      return await sendFile(res, microAppUmd)
    }

    // 其余走 dist
    if (pathname === '/') pathname = '/index.html'

    // 防目录穿越
    const safe = normalize(pathname).replace(/^(\.\.[/\\])+/, '')
    let file = join(distDir, safe)
    if (!file.startsWith(distDir)) {
      res.writeHead(403).end('Forbidden')
      return
    }

    let s
    try {
      s = await stat(file)
    } catch {
      // SPA history 模式回退
      return await sendFile(res, join(distDir, 'index.html'))
    }
    if (s.isDirectory()) file = join(file, 'index.html')

    return await sendFile(res, file)
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end('500 ' + err.message)
  }
})

server.listen(PORT, () => {
  console.log(`\n  micro-app 集成测试服务器已启动`)
  console.log(`  ├─ 测试宿主(bare) : http://localhost:${PORT}/test-host`)
  console.log(`  ├─ 测试宿主(react): http://localhost:${PORT}/test-host?mode=react`)
  console.log(`  └─ 子应用独立访问 : http://localhost:${PORT}/\n`)
})
