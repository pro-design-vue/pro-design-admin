<!--
 * @Author: shen
 * @Date: 2025-05-14 13:36:49
 * @LastEditors: shen
 * @LastEditTime: 2025-10-16 11:20:07
 * @Description:
-->
<script lang="ts" setup>
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { ProConfigProvider } from 'pro-design-vue'
import { preferences, usePreferences } from '@/shared/preferences'
import { antdLocale } from './locales'
import config from './config'

interface Props {
  contentOffsetTop?: number
}
defineOptions({ name: 'App' })
defineProps<Props>()

const { isDark } = usePreferences()

const isMicroEnv = typeof window !== 'undefined' && !!window.__MICRO_APP_BASE_ROUTE__

// 仅向组件库传入 antd 真正需要的 token 字段。
// mode/builtinType/semiDark* 等非 token 偏好变化时，该 computed 不会重新求值，
// token 引用保持稳定，避免触发不必要的主题重算。
const themeToken = computed(() => ({
  colorPrimary: preferences.theme.colorPrimary,
  colorSuccess: preferences.theme.colorSuccess,
  colorWarning: preferences.theme.colorWarning,
  colorError: preferences.theme.colorError,
  borderRadius: preferences.theme.borderRadius,
}))
</script>

<template>
  <ProConfigProvider
    :dark="isDark"
    :compact="preferences.app.compact"
    :component-size="preferences.app.componentSize"
    :locale="antdLocale"
    :token="themeToken"
    :content-offset-top="contentOffsetTop"
    :prefix-cls="config.antdPrefixCls"
  >
    <div v-if="!isMicroEnv" class="standalone-nav">
      <div class="standalone-nav__brand">Vue 微应用</div>
      <nav class="standalone-nav__links">
        <RouterLink to="/dashboard">分析页</RouterLink>
        <RouterLink to="/list">用户列表</RouterLink>
        <RouterLink to="/form">表单</RouterLink>
        <RouterLink to="/detail">详情</RouterLink>
        <RouterLink to="/nested">嵌套</RouterLink>
      </nav>
    </div>
    <RouterView />
  </ProConfigProvider>
</template>

<style scoped>
.standalone-nav {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 0 16px;
  height: 48px;
  background: var(--pro-primary, #1890ff);
  color: #fff;
}
.standalone-nav__brand {
  font-weight: 600;
}
.standalone-nav__links {
  display: flex;
  gap: 12px;
}
.standalone-nav__links a {
  color: rgba(255, 255, 255, 0.85);
  text-decoration: none;
}
.standalone-nav__links a.router-link-active,
.standalone-nav__links a:hover {
  color: #fff;
  font-weight: 500;
}
</style>
