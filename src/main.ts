/*
 * @Author: shen
 * @Date: 2025-05-12 10:43:02
 * @LastEditors: shen
 * @LastEditTime: 2025-08-25 17:18:46
 * @Description:
 */
import { unmountGlobalLoading } from './shared/utils/unmount-global-loading'
import { createNamespace } from './shared/utils/namespace'
import { initPreferences } from './shared/preferences'
import { overridesPreferences } from './preferences'
import config from './config'
/**
 * 应用初始化完成之后再进行页面加载渲染
 */
async function initApplication() {
  const namespace = createNamespace()
  // app偏好设置初始化
  await initPreferences({
    overrides: overridesPreferences,
  })
  // 启动应用并挂载
  // vue应用主要逻辑及视图
  const { bootstrap } = await import('./bootstrap')
  await bootstrap(namespace)
  unmountGlobalLoading()
}

let unmountMicro: any
async function initialMicro(rawProps: Record<string, any> | null | undefined) {
  // micro-app 在子应用赋值 window.mount 时会立即触发 UMD hook，
  // 此时若宿主尚未下发 data，props 为 null，需兜底避免解构崩溃。
  // 同时合并 window.microApp.getData()：对齐 React 子应用 bootstrap 的做法，
  // 应对 mount 入参与 setData 的竞态（入参为空时以 getData 为准）。
  let fromGetData: Record<string, any> = {}
  try {
    const data = window.microApp?.getData?.()
    if (data && typeof data === 'object') fromGetData = data
  } catch {
    // getData 不可用时忽略
  }
  const props = { ...fromGetData, ...(rawProps ?? {}) }
  unmountGlobalLoading()
  // app偏好设置初始化
  // 微前端环境下，不使用本地缓存，使用主应用配置
  await initPreferences({
    useCache: false,
    overrides: {
      ...props.preferences,
      micro: {
        url: props.url,
        baseroute: props.baseroute,
        name: props.microName,
        appName: props.appName,
        path: props.path,
        tabName: props.tabName,
        actived: true,
      },
    },
  })
  // 启动微前端应用并挂载
  // umd模式渲染微前端
  const { bootstrap, unmount } = await import('./micro')
  unmountMicro = unmount
  bootstrap(props)
}

function mount(props: Record<string, any> | null | undefined) {
  console.log(`[${config.microName}] micro app mounted`, props)
  initialMicro(props)
}

function unmount() {
  unmountMicro?.()
}

if (config.isMainApp) {
  initApplication()
} else {
  Object.assign(window, { mount, unmount })
}
