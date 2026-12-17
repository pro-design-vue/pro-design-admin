import type { RouteRecordRaw } from 'vue-router'

const routes: RouteRecordRaw[] = [
  {
    name: 'MicroList',
    path: '/list',
    component: () => import('@/views/micro-demo/list/index.vue'),
    meta: {
      icon: 'lucide:list',
      title: 'page.microDemo.list',
    },
  },
  {
    name: 'MicroForm',
    path: '/form',
    component: () => import('@/views/micro-demo/form/index.vue'),
    meta: {
      icon: 'lucide:clipboard-edit',
      title: 'page.microDemo.form',
    },
  },
  {
    name: 'MicroDetail',
    path: '/detail',
    component: () => import('@/views/micro-demo/detail/index.vue'),
    meta: {
      icon: 'lucide:file-text',
      title: 'page.microDemo.detail',
    },
  },
  {
    name: 'MicroNested',
    path: '/nested',
    component: () => import('@/views/micro-demo/nested/index.vue'),
    meta: {
      icon: 'lucide:layers',
      title: 'page.microDemo.nested',
    },
  },
]

export default routes
