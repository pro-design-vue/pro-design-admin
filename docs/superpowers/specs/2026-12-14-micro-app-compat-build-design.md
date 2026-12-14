# Vue 子应用 micro-app 兼容构建方案

## 背景与约束

- **React 宿主**（faw-workbench-cli）使用 `@micro-zoe/micro-app` 加载子应用，`<micro-app>` 容器**无 `iframe` 属性**，默认走 shadow DOM 沙箱。
- **Vue 子应用**（pro-design-admin）是 Vite ESM 产物，shadow DOM 沙箱下脚本被 `new Function()` 执行，触发 `Cannot use import statement outside a module`（项目实测文档已证实）。
- **硬约束**：React 侧零代码改动，只能修改 Vue 侧。
- **目标**：Vue 产物既能被 React 宿主的 micro-app shadow DOM 沙箱加载，又能独立访问；本地开发仍用 Vite dev server。

## 方案选择

| 方案                               | 说明                                                                       | 结论                                        |
| ---------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------- |
| **A. Vite build + 后处理（选定）** | Vite 照常构建 ESM，后处理用 esbuild 转 IIFE 经典脚本，改写 dist/index.html | 复用现有配置，改动最小                      |
| B. 完全独立构建链                  | esbuild/Rolldown 从源码直接打包，不走 Vite build                           | 需重实现 SFC/less/alias/env，工作量大，放弃 |
| iframe 方案                        | 走 React 宿主原生 iframe 通道                                              | 非 micro-app 形态，用户坚持 micro-app，放弃 |

## 详细设计

### 1. 构建流程

**本地开发**（零改动）：

- `index.html` 保持 `<script type="module" src="/src/main.ts">`
- Vite dev server 正常工作，HMR/模块加载不受影响

**生产构建**（新增后处理）：

1. Vite build 产出 ESM chunks（复用现有 SFC、less、`@` 别名、env 注入等配置）
2. 后处理脚本 `scripts/build-compat.mjs`：
   - 用 esbuild 将入口 chunk 及其依赖 bundle 成**单个 IIFE 经典脚本**
   - 动态 `import()` 由 esbuild 内联为懒初始化函数（不会提前执行 `bootstrap.ts` 的 micro-app 副作用）
3. 改写 `dist/index.html`：
   - `<script type="module" crossorigin src="/assets/index-xxx.js">` → `<script src="/assets/micro-compat.js">`
   - 去掉 `type="module"` 和 `crossorigin`
4. 清理原始 ESM chunks（可选，保留也不影响）

### 2. 产物特性

`dist/index.html` **同时服务两种场景**：

- **独立访问**：浏览器直接执行经典脚本，Vue 正常启动（走 `main.ts` 的 `isMainApp` 分支）
- **micro-app 嵌入**：micro-app fetch 该 HTML，经典脚本被 `new Function()` 执行，走 `powerByMicro` 分支

**副作用隔离**：

- IIFE bundle 中 `bootstrap.ts`（含 `microApp.start()` / `customElements.define('micro-app')`）被 esbuild 包装为懒执行函数
- 子应用模式只执行 `micro.ts`，**不会注册 `micro-app` 自定义元素**，避免与 React 宿主冲突
- 需用产物扫描验证：确认 IIFE 中无顶层 `import` 语句、无立即执行的 `customElements.define`

### 3. 数据协议适配（`src/micro.ts`）

React 宿主下发 `{microEvent, isMainEnv, isWidget, pathRoute, extraProps, siteInfo}`，与 Vue 原生协议 `{route, path, router.push, baseroute, accessToken, userInfo, url, theme, actived}` 不匹配。改造 `bootstrap(props)` 做双协议兼容：

- **协议检测**：`props.route` 存在 → Vue 原生宿主；否则 → React 工作台
- **React 协议适配**：
  - `pathRoute` → 当前路由路径
  - `extraProps` / `siteInfo` → 站点信息
  - `theme` / `actived` 从 `microEvent` 事件同步（`$on('theme-change')` 等）
  - `props.router.push` 缺失时，降级为 Vue 内部路由自管理，不回写宿主
- **Token 获取**（三路兜底，以实测为准）：
  1. URL 查询参数（React `addUrlToken` 可能注入 `jwt`）
  2. Cookie（同源场景）
  3. `microEvent` 事件或 `props.accessToken`

### 4. 改动清单

| 文件                       | 操作     | 说明                                                           |
| -------------------------- | -------- | -------------------------------------------------------------- |
| `scripts/build-compat.mjs` | 新增     | esbuild 后处理：ESM→IIFE + 改写 HTML                           |
| `package.json`             | 修改     | `build` 脚本改为 `vite build && node scripts/build-compat.mjs` |
| `src/micro.ts`             | 修改     | 双协议兼容适配                                                 |
| `vite.config.ts`           | 可选修改 | 调整 build 配置以配合后处理（如关闭 manifest、固定入口名）     |

React 侧：**0 行代码**。后端菜单：1 条 `microHost` 配置指向 Vue 部署地址。

### 5. 验证计划

1. **最小验证（关键）**：临时起一个 micro-app 宿主页面加载 `dist/index.html`，确认「经典脚本在 shadow DOM 下能跑通 Vue」这一核心假设。若失败，整条路线需重估。
2. **产物扫描**：确认 IIFE bundle 无顶层 `import` 语句、无立即执行的 `customElements.define`、无 `type="module"` 残留。
3. **集成验证**：React 宿主配菜单指向 Vue 地址，验证加载 / mount / unmount / 路由跳转 / token 注入 / 主题语言同步 / tab 切换。
4. **回归验证**：Vue 独立访问（`dist/index.html` 直接打开）功能完整；本地 `vite dev` 不受影响。

### 6. 风险与应对

| 风险                                              | 应对                                                               |
| ------------------------------------------------- | ------------------------------------------------------------------ |
| esbuild 对动态 import 的内联行为不符合预期        | 最小验证阶段实测；必要时改用 Rollup 或调整 esbuild 配置            |
| Vue runtime 在 micro-app 代理 window 下兼容性问题 | 最小验证阶段实测；React 子应用（webpack UMD）已证明经典脚本可行    |
| Token 传递方式依赖 React 宿主实际行为             | 三路兜底 + 实测确认；必要时与后端协调菜单 URL 参数                 |
| IIFE 单文件体积过大                               | 可接受（子应用通常不大）；如需优化可保留代码分割但需验证沙箱兼容性 |

## 决策记录

- 2026-12-14：用户确认方案 A（Vite build + 后处理），React 侧零改动，Vue 侧构建改造 + `micro.ts` 适配。
- 2026-12-14：确认不新增 `compat.html`，直接改写生产产物 `dist/index.html`，本地开发保持 Vite dev 不变。
