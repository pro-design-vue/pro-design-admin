/*
 * @Author: shen
 * @Date: 2025-05-26 13:45:12
 * @LastEditors: shen
 * @LastEditTime: 2025-09-08 16:08:36
 * @Description:
 */
import type { App as AppInstance } from 'vue'
import type { Pinia } from 'pinia'
import type { ComponentRecordType } from './typings'
import type { Router, RouteRecordRaw, RouterHistory } from 'vue-router'
import { createRouter, createWebHashHistory, createWebHistory } from 'vue-router'
import { createPinia } from 'pinia'
import { createApp, watch } from 'vue'
import { setupI18n } from './locales'
import { loadLocaleMessages } from './shared/locales'
import { updatePreferences, preferences } from './shared/preferences'
import { VITE_APP_NAME, VITE_LOGGER_LEVEL, VITE_ROUTER_HISTORY } from './shared/constants'
import { setupLogger } from './shared/logger'
import { accessRoutes, fallbackNotFoundRoute } from './router/routes'
import { useAuthStore } from '@/stores'
import { isEqual } from './shared/utils'
import config from './config'
import App from './App.vue'
import './styles'

let app: AppInstance | null = null
let router: Router | null = null
let history: RouterHistory | null = null
let store: Pinia | null = null

/**
 * React 宿主（faw-workbench-cli）通过 mitt 事件器下发的事件名。
 * 取值必须与宿主 src/store/types.ts 中的常量字符串完全一致，
 * 宿主在主题色 / 主题模式 / 语言 / 组件尺寸变化时 $emit 对应事件，
 * 子应用在此 $on 订阅并同步到 Vue 侧 preferences。
 */
const MICRO_EVENTS = {
  THEME_COLOR: 'THEME_COLOR',
  THEME_TYPE: 'THEME_TYPE',
  LOCALE_LANG: 'LOCALE_LANG',
  COMP_SIZE: 'COMP_SIZE',
  SITE_INFO: 'SITE_INFO',
} as const

/** 宿主与子应用同源时，宿主写入的明文 localStorage 键（用于初始状态同步） */
const HOST_STORAGE_KEYS = {
  themeColor: 'theme_color',
  themeType: 'theme_type',
  size: 'size',
  lang: 'lang',
} as const

/** 事件桥接的清理函数集合，unmount 时统一 $off */
let bridgeCleanups: Array<() => void> = []
/** 宿主下发的站点信息缓存（title / leader 等），暂存备用 */
let siteInfoCache: Record<string, any> | null = null
/** 调试用：实时 preferences 输出的 watch 停止句柄 */
let debugLiveStop: (() => void) | null = null

const createHistory = () => {
  // 真实 React 宿主把完整的菜单路径作为 baseroute（如 /vue-app/dashboard），
  // 而 Vue Router 的 base 应该是应用级前缀（如 /vue-app），否则 route path 会
  // 被拼接成 /vue-app/dashboard/dashboard。这里取去掉最后一级后的前缀作为 base。
  const base = window.__MICRO_ROUTER_BASE__ || window.__MICRO_APP_BASE_ROUTE__ || '/'
  return VITE_ROUTER_HISTORY === 'hash' ? createWebHashHistory(base) : createWebHistory(base)
}

/**
 * 把宿主语言标识归一化为 Vue 侧 SupportedLanguagesType
 * 宿主取值：'zh-cn' | 'en'；Vue 取值：'zh-CN' | 'en-US'
 */
function normalizeLocale(lang: unknown): '' | 'en-US' | 'zh-CN' {
  if (!lang) return ''
  const lower = String(lang).toLowerCase()
  if (lower.startsWith('zh')) return 'zh-CN'
  if (lower.startsWith('en')) return 'en-US'
  return ''
}

/**
 * 合并 mount 入参与 window.microApp.getData()。
 * micro-app 在子应用给 window.mount 赋值瞬间同步调用 mount(getData(name, true))，
 * 若宿主 setData 尚未完成，入参可能为 null/空对象；getData() 在稍后调用通常已就绪。
 * 对齐 React 子应用 bootstrap 中 initialMicro(window.microApp.getData()) 的做法。
 */
function resolveProps(rawProps: Record<string, any> | null | undefined): Record<string, any> {
  let fromGetData: Record<string, any> = {}
  try {
    const data = window.microApp?.getData?.()
    if (data && typeof data === 'object') fromGetData = data
  } catch {
    // getData 失败时忽略，退回 mount 入参
  }
  return { ...fromGetData, ...(rawProps ?? {}) }
}

/**
 * 初始状态同步：在 Vue 挂载前，从宿主同源 localStorage 读取当前主题/尺寸/语言，
 * 使子应用首屏即与宿主一致。
 *
 * 必须在 app.mount() 之前执行：ProConfigProvider 对 dark 的 watch 是 immediate 的，
 * 挂载瞬间会按当前 isDark 执行 documentElement.classList.toggle('dark', isDark)；
 * micro-app 默认沙箱下 document 与宿主共享，若子应用以默认 light 挂载会误删宿主的 .dark 类。
 */
function applyHostInitialState(): void {
  try {
    const theme: Record<string, any> = {}
    const color = localStorage.getItem(HOST_STORAGE_KEYS.themeColor)
    const type = localStorage.getItem(HOST_STORAGE_KEYS.themeType)
    if (color) {
      theme.colorPrimary = color
      theme.builtinType = 'custom'
    }
    if (type === 'dark' || type === 'light') {
      theme.mode = type
    }
    if (Object.keys(theme).length > 0) {
      updatePreferences({ theme })
    }

    const size = localStorage.getItem(HOST_STORAGE_KEYS.size)
    if (size === 'large' || size === 'middle' || size === 'small') {
      updatePreferences({ app: { componentSize: size } })
    }

    // 语言仅写入 preferences，随后 setupI18n 会读取 preferences.app.locale 完成消息/antd/dayjs 加载
    const locale = normalizeLocale(localStorage.getItem(HOST_STORAGE_KEYS.lang))
    if (locale && locale !== preferences.app.locale) {
      updatePreferences({ app: { locale } })
    }
  } catch {
    // 同源存储不可用时忽略，退回子应用默认偏好
  }
}

/**
 * 建立事件桥接：订阅宿主 mitt 事件器，实时同步主题色/主题模式/语言/组件尺寸/站点信息。
 * @param microEvent 宿主通过 data 下发的 mitt 实例（含 $on/$off/$emit）
 */
function setupEventBridge(microEvent: any): void {
  if (!microEvent || typeof microEvent.$on !== 'function') return
  // 幂等：重复挂载前先清理旧订阅
  teardownEventBridge()

  const onThemeColor = (color: unknown) => {
    if (typeof color === 'string' && color) {
      updatePreferences({ theme: { colorPrimary: color, builtinType: 'custom' } })
    }
  }
  const onThemeType = (mode: unknown) => {
    if (mode === 'dark' || mode === 'light') {
      updatePreferences({ theme: { mode } })
    }
  }
  const onLocale = (lang: unknown) => {
    const locale = normalizeLocale(lang)
    if (locale && locale !== preferences.app.locale) {
      updatePreferences({ app: { locale } })
      // 运行时切换：加载 i18n 消息并联动更新 antdLocale / dayjs（响应式，无需刷新）
      loadLocaleMessages(locale)
    }
  }
  const onSize = (size: unknown) => {
    if (size === 'large' || size === 'middle' || size === 'small') {
      updatePreferences({ app: { componentSize: size } })
    }
  }
  const onSiteInfo = (info: unknown) => {
    if (info && typeof info === 'object') {
      siteInfoCache = info as Record<string, any>
    }
  }

  const subscriptions: Array<[string, (payload: unknown) => void]> = [
    [MICRO_EVENTS.THEME_COLOR, onThemeColor],
    [MICRO_EVENTS.THEME_TYPE, onThemeType],
    [MICRO_EVENTS.LOCALE_LANG, onLocale],
    [MICRO_EVENTS.COMP_SIZE, onSize],
    [MICRO_EVENTS.SITE_INFO, onSiteInfo],
  ]

  for (const [event, handler] of subscriptions) {
    microEvent.$on(event, handler)
    bridgeCleanups.push(() => {
      try {
        microEvent.$off?.(event, handler)
      } catch {
        // 忽略卸载时的解绑异常
      }
    })
  }
}

/** 解除全部事件订阅 */
function teardownEventBridge(): void {
  bridgeCleanups.forEach((cleanup) => cleanup())
  bridgeCleanups = []
}

/**
 * 调试用：当宿主设置 window.__MICRO_DEBUG__ 时，把当前 preferences 关键字段
 * 实时写入子应用 DOM（#__micro_debug_live__ 的 data-* 属性），供宿主页面轮询断言。
 * 生产环境（未开启 __MICRO_DEBUG__）无任何副作用。
 */
function setupDebugLiveDump(): void {
  if (typeof window === 'undefined' || !window.__MICRO_DEBUG__) return
  try {
    let el = document.getElementById('__micro_debug_live__')
    if (!el) {
      el = document.createElement('div')
      el.id = '__micro_debug_live__'
      ;(document.body ?? document.documentElement).appendChild(el)
    }
    const target = el
    const write = () => {
      target.setAttribute('data-theme-mode', String(preferences.theme.mode))
      target.setAttribute('data-color-primary', String(preferences.theme.colorPrimary))
      target.setAttribute('data-locale', String(preferences.app.locale))
      target.setAttribute('data-component-size', String(preferences.app.componentSize ?? ''))
    }
    write()
    debugLiveStop?.()
    debugLiveStop = watch(
      () => [
        preferences.theme.mode,
        preferences.theme.colorPrimary,
        preferences.app.locale,
        preferences.app.componentSize,
      ],
      write,
      { flush: 'post' },
    )
  } catch {
    // 调试输出失败不影响应用
  }
}

/**
 * 诊断输出：把 mount 收到的 props 写入 DOM，供宿主页面读取
 * 仅当宿主显式设置 window.__MICRO_DEBUG__ = true 时生效，生产环境无副作用
 */
function debugDumpMicroProps(
  rawProps: Record<string, any> | null | undefined,
  adapted: Record<string, any>,
): void {
  if (typeof window === 'undefined' || !window.__MICRO_DEBUG__) return
  try {
    const info = {
      raw: {
        isNull: rawProps === null || rawProps === undefined,
        keys: rawProps ? Object.keys(rawProps) : [],
        pathRoute: rawProps?.pathRoute,
        hasRoute: !!rawProps?.route,
        hasMicroEvent: !!rawProps?.microEvent,
      },
      adapted: {
        protocol: adapted.__protocol,
        path: adapted.path,
        baseroute: adapted.baseroute,
        accessToken: adapted.accessToken ? '(present)' : '(empty)',
      },
      synced: {
        themeMode: preferences.theme.mode,
        colorPrimary: preferences.theme.colorPrimary,
        locale: preferences.app.locale,
        componentSize: preferences.app.componentSize ?? '(default)',
        hasSiteInfo: !!siteInfoCache,
      },
      env: {
        microAppName: window.__MICRO_APP_NAME__,
        microAppBaseRoute: window.__MICRO_APP_BASE_ROUTE__,
        locationPathname: window.location.pathname,
        locationSearch: window.location.search,
      },
    }
    const pre = document.createElement('pre')
    pre.id = '__micro_debug_props__'
    pre.setAttribute('data-json', JSON.stringify(info))
    pre.textContent = JSON.stringify(info, null, 2)
    ;(document.body ?? document.documentElement).appendChild(pre)
  } catch {
    // 诊断失败不应影响应用启动
  }
}

/**
 * 适配 React 宿主（faw-workbench-cli）下发的 props
 * React 协议: {microEvent, isMainEnv, isWidget, pathRoute, extraProps, siteInfo}
 * Vue 协议: {route, path, router, baseroute, accessToken, userInfo, theme, actived, contentOffsetTop}
 */
function adaptReactProps(props: Record<string, any>): Record<string, any> {
  // 如果已有 route 字段，说明是 Vue 原生协议，直接返回
  if (props.route) return { ...props, __protocol: 'vue' }

  console.log('[micro] 检测到 React 宿主协议，进行字段适配')

  const baseroute = window.__MICRO_APP_BASE_ROUTE__ || ''
  // Vue Router 的 base 应该是应用级前缀（去掉完整 baseroute 的最后一级），
  // 所以这里也要用应用级前缀来剥离 pathRoute / location.pathname。
  const appBase = (() => {
    if (!baseroute) return ''
    const parts = baseroute.split('/').filter(Boolean)
    parts.pop()
    return parts.length ? `/${parts.join('/')}` : '/'
  })()

  // 去掉 appBase 前缀，换算成 Vue 内部路径
  const stripBase = (p?: string): string => {
    if (!p) return ''
    const rest = appBase && p.startsWith(appBase) ? p.slice(appBase.length) : p
    return rest.startsWith('/') ? rest : `/${rest}`
  }

  // 路径来源优先级：
  // 1. 宿主下发的 pathRoute（React 侧为 route.microRule，形如 `/vue-app/analytics`）
  // 2. 沙箱 location.pathname —— 宿主以 router-mode:'native' 启动时，
  //    子应用沙箱的 location 即宿主真实 URL，可在 data 尚未下发时兜底。
  //    注意：micro-app 会在子应用给 window.mount 赋值的瞬间同步调用 mount，
  //    此时宿主 setData 可能还没执行完，props 会是空对象。
  const path = stripBase(props.pathRoute) || stripBase(window.location.pathname) || '/'

  // token 获取优先级：
  // 1. 宿主 data 注入（widget 形态会下发 jwt 字段；extraProps 也可能携带）
  // 2. URL 参数（宿主可能通过菜单 URL 注入）
  // 说明：宿主主视图的 user_info 为 AES 加密 + 命名空间存储，无法在子应用侧直接解密，
  // 同源部署下应由宿主通过 data/extraProps 显式下发，或后续接入约定的共享通道。
  const urlParams = new URLSearchParams(window.location.search)
  const accessToken =
    props.jwt || props.extraProps?.jwt || urlParams.get('jwt') || urlParams.get('token') || ''

  let userInfo: Record<string, any> = {}
  if (props.userInfo && typeof props.userInfo === 'object') {
    userInfo = props.userInfo
  } else if (props.extraProps?.userInfo && typeof props.extraProps.userInfo === 'object') {
    userInfo = props.extraProps.userInfo
  } else {
    const userInfoStr = urlParams.get('user_info') || urlParams.get('userInfo')
    if (userInfoStr) {
      try {
        userInfo = JSON.parse(decodeURIComponent(userInfoStr))
      } catch {
        console.warn('[micro] user_info 解析失败')
      }
    }
  }

  return {
    ...props,
    __protocol: 'react',
    path,
    route: { meta: {} }, // 最小 route 对象，让 createRoute 走本地 accessRoutes 查找
    baseroute,
    router: {
      push: (newPath: string) => {
        // React 宿主未提供 router.push，降级处理
        // 通过 microEvent 通知宿主（如果可用）
        if (props.microEvent?.$emit) {
          props.microEvent.$emit('open-view', `${baseroute}${newPath}`)
        }
        return false
      },
    },
    accessToken,
    userInfo,
    theme: { mode: 'light', color: '#1677ff' }, // 默认主题
    actived: true,
    contentOffsetTop: 0,
  }
}

async function createRoute(props: Record<string, any>): Promise<RouteRecordRaw> {
  const componentPath = props.route.meta?.componentPath
  // 服务端返回路由组件路径
  if (componentPath) {
    const pageMap: ComponentRecordType = import.meta.glob([
      './views/**/*.vue',
      '!./views/**/components/**/*.vue',
    ])
    const component = pageMap[`./views${componentPath}.vue`]
    if (!!component) {
      return {
        ...props.route,
        component,
        path: props.path,
      } as RouteRecordRaw
    }
    return {
      ...fallbackNotFoundRoute,
      path: props.path,
    } as RouteRecordRaw
  }

  // 查找本地路由组件
  const findRoute = (array) => {
    for (const item of array) {
      if (item.path === props.path) {
        return item
      } else if (item.children?.length) {
        const route = findRoute(item.children)
        if (route) {
          return route
        }
      }
    }
    return null
  }

  const route = findRoute(accessRoutes)
  return {
    ...(route ? route : fallbackNotFoundRoute),
    path: props.path,
  } as RouteRecordRaw
}

async function createRouterGuard(router: Router, props: Record<string, any>) {
  router.beforeEach(async (to) => {
    if (to.path === props.path) {
      return true
    }

    // React 协议下，允许 Vue 内部路由跳转
    // 宿主通过 micro-app 的 baseroute 机制自动同步地址栏
    if (props.__protocol === 'react') {
      return true
    }

    // Vue 原生协议：回写宿主，阻止内部跳转
    if (to.path === '/') {
      props.router.push(to.path)
    } else {
      props.router.push(`${props.baseroute}${to.path}`)
    }
    return false
  })
}

function initAuthstore(props: Record<string, any>) {
  const { accessToken, userInfo } = props
  const authStore = useAuthStore()
  authStore.setAccessToken(accessToken)
  authStore.setUserInfo(userInfo)
}

function handleDataListener(data: Record<string, any>) {
  // React 协议下 data 不含 theme 字段，lodash merge 会跳过 undefined，不会误清主题；
  // 此处仍显式判空，避免对 React 协议做无意义的 updatePreferences 调用。
  const { theme } = data
  if (theme && typeof theme === 'object' && !isEqual(theme, preferences.theme)) {
    updatePreferences({ theme })
  }
  if (data.actived !== undefined && data.actived !== preferences.micro.actived) {
    updatePreferences({
      micro: {
        actived: data.actived,
      },
    })
  }
}

async function bootstrap(rawProps: Record<string, any>) {
  // 合并 getData 兜底，应对 mount(null) 竞态
  const resolvedProps = resolveProps(rawProps)
  const props = adaptReactProps(resolvedProps)
  const isReactHost = props.__protocol === 'react'

  // React 宿主：挂载前先同步宿主当前主题/尺寸/语言，保证首屏一致且不误改宿主 .dark 类
  if (isReactHost) {
    applyHostInitialState()
  }
  // 宿主通过 data 下发的站点信息（title / leader 等），初始即缓存
  if (props.siteInfo && typeof props.siteInfo === 'object') {
    siteInfoCache = props.siteInfo
  }

  debugDumpMicroProps(resolvedProps, props)
  console.log('🚀 ~ bootstrap ~ props:', props)
  // 计算 Vue Router 的应用级 base：去掉完整 baseroute 的最后一级路径
  if (props.baseroute && typeof props.baseroute === 'string') {
    const baseParts = props.baseroute.split('/').filter(Boolean)
    baseParts.pop()
    window.__MICRO_ROUTER_BASE__ = baseParts.length ? `/${baseParts.join('/')}` : '/'
  }
  const route = await createRoute(props)
  history = createHistory()
  router = createRouter({
    history,
    routes: [route, fallbackNotFoundRoute],
  })
  router.listening = false
  store = createPinia()
  app = createApp(App, {
    contentOffsetTop: props.contentOffsetTop,
  })
  app?.use(router)
  app?.use(store)
  app?.provide('app', props)
  initAuthstore(props)
  createRouterGuard(router, props)
  setupLogger(app, {
    level: VITE_LOGGER_LEVEL,
    name: VITE_APP_NAME,
  })
  // 国际化 i18n 配置（读取已同步的 preferences.app.locale）
  await setupI18n(app)
  app?.mount('#app')
  window.microApp.addDataListener(handleDataListener)
  // window.microApp.addGlobalDataListener(handleGlobalDataListener)

  // React 宿主：建立事件桥接，订阅后续主题/语言/尺寸变化
  if (isReactHost) {
    setupEventBridge(props.microEvent)
  }
  // 调试：开启 __MICRO_DEBUG__ 时输出实时 preferences 供宿主断言
  setupDebugLiveDump()
}

async function mount(props) {
  console.log(`[${config.microName}] micro app mounted`)
  bootstrap(props)
}

async function unmount() {
  console.log(`[${config.microName}] micro app unmounted`)
  // 先解除事件订阅，避免宿主后续 $emit 命中已销毁的子应用
  teardownEventBridge()
  debugLiveStop?.()
  debugLiveStop = null
  siteInfoCache = null
  app?.unmount()
  history?.destroy()
  app = null
  router = null
  store = null
  history = null
  window.microApp.clearDataListener()
  window.microApp.clearGlobalDataListener()
  window.microApp.clearGlobalData()
}

export { mount, unmount, bootstrap }
