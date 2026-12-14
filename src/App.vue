<!--
 * @Author: shen
 * @Date: 2025-05-14 13:36:49
 * @LastEditors: shen
 * @LastEditTime: 2025-10-16 11:20:07
 * @Description:
-->
<script lang="ts" setup>
import { computed } from 'vue'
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
    <RouterView />
  </ProConfigProvider>
</template>
