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
import { createApp } from 'vue'
import { setupI18n } from './locales'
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

const createHistory = () => {
  return VITE_ROUTER_HISTORY === 'hash'
    ? createWebHashHistory(window.__MICRO_APP_BASE_ROUTE__)
    : createWebHistory(window.__MICRO_APP_BASE_ROUTE__)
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
  const pathRoute = props.pathRoute || ''

  // pathRoute 可能是完整路径（含 baseroute），需要去掉前缀得到 Vue 内部路径
  const path = pathRoute.startsWith(baseroute)
    ? pathRoute.slice(baseroute.length) || '/'
    : pathRoute || '/'

  // token 从 URL 参数获取（React 宿主可能通过菜单 URL 注入）
  const urlParams = new URLSearchParams(window.location.search)
  const accessToken = urlParams.get('jwt') || urlParams.get('token') || ''

  let userInfo = {}
  const userInfoStr = urlParams.get('user_info') || urlParams.get('userInfo')
  if (userInfoStr) {
    try {
      userInfo = JSON.parse(decodeURIComponent(userInfoStr))
    } catch {
      console.warn('[micro] user_info 解析失败')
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

// function handleGlobalDataListener(data: Record<string, any>) {
//   // const { theme } = data
//   // if (!isEqual(theme, preferences.theme)) {
//   //   updatePreferences({ theme })
//   // }
// }

function handleDataListener(data: Record<string, any>) {
  const { theme } = data
  if (!isEqual(theme, preferences.theme)) {
    updatePreferences({ theme })
  }
  if (data.actived !== preferences.micro.actived) {
    updatePreferences({
      micro: {
        actived: data.actived,
      },
    })
  }
}

async function bootstrap(rawProps: Record<string, any>) {
  const props = adaptReactProps(rawProps)
  console.log('🚀 ~ bootstrap ~ props:', props)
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
  // 国际化 i18n 配置
  await setupI18n(app)
  app?.mount('#app')
  window.microApp.addDataListener(handleDataListener)
  // window.microApp.addGlobalDataListener(handleGlobalDataListener)
}

async function mount(props) {
  console.log(`[${config.microName}] micro app mounted`)
  bootstrap(props)
}

async function unmount() {
  console.log(`[${config.microName}] micro app unmounted`)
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
