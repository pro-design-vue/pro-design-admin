<script setup lang="ts">
import { ref } from 'vue'
import { Card, Tabs, Tag } from 'ant-design-vue'
import { ProPage } from 'pro-design-vue'

const activeKey = ref('1')

const features = [
  { label: 'Vue 3 Composition API', color: 'blue' },
  { label: 'Vite 构建', color: 'green' },
  { label: 'Ant Design Vue 组件库', color: 'orange' },
  { label: 'micro-app 微前端接入', color: 'purple' },
  { label: 'React 宿主事件桥接', color: 'red' },
  { label: '主题/语言/尺寸实时同步', color: 'cyan' },
]
</script>

<template>
  <ProPage title="嵌套能力">
    <Card>
      <Tabs v-model:activeKey="activeKey">
        <Tabs.TabPane key="1" tab="技术特性">
          <div style="padding: 16px 0">
            <p>当前激活 Tab：{{ activeKey }}</p>
            <p>子应用内部 Tab 切换不依赖宿主路由，仅更新组件状态。</p>
          </div>
        </Tabs.TabPane>
        <Tabs.TabPane key="2" tab="标签云">
          <div style="padding: 16px 0">
            <Tag v-for="item in features" :key="item.label" :color="item.color" style="margin: 4px">
              {{ item.label }}
            </Tag>
          </div>
        </Tabs.TabPane>
        <Tabs.TabPane key="3" tab="说明">
          <div style="padding: 16px 0">
            <p>该页面用于验证子应用自身的复杂组件（Tabs、Tag、Card）在独立访问和宿主嵌入两种模式下都能正常渲染。</p>
          </div>
        </Tabs.TabPane>
      </Tabs>
    </Card>
  </ProPage>
</template>
