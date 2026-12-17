<script setup lang="ts">
import { ref } from 'vue'
import { Button, Card, Input, Space, Table, Tag } from 'ant-design-vue'
import { ProPage } from 'pro-design-vue'

const keyword = ref('')

const columns = [
  { title: 'ID', dataIndex: 'id', key: 'id' },
  { title: '姓名', dataIndex: 'name', key: 'name' },
  { title: '角色', dataIndex: 'role', key: 'role' },
  { title: '状态', dataIndex: 'status', key: 'status' },
  { title: '注册时间', dataIndex: 'createdAt', key: 'createdAt' },
]

const data = Array.from({ length: 6 }).map((_, i) => ({
  id: `2026-${String(i + 1).padStart(3, '0')}`,
  name: ['张伟', '李娜', '王强', '刘洋', '陈静', '黄磊'][i],
  role: ['管理员', '运营', '开发者', '财务', '测试', '产品'][i],
  status: i % 2 === 0 ? 'active' : 'inactive',
  createdAt: `2026-0${(i % 9) + 1}-15`,
}))

function onSearch() {
  // eslint-disable-next-line no-console
  console.log('搜索关键字：', keyword.value)
}
</script>

<template>
  <ProPage title="用户列表">
    <Card>
      <Space>
        <Input v-model:value="keyword" placeholder="请输入姓名" @pressEnter="onSearch" />
        <Button type="primary" @click="onSearch">
          查询
        </Button>
      </Space>

      <Table
        :columns="columns"
        :data-source="data"
        :pagination="{ pageSize: 5 }"
        style="margin-top: 16px"
        row-key="id"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'status'">
            <Tag :color="record.status === 'active' ? 'success' : 'default'">
              {{ record.status === 'active' ? '启用' : '停用' }}
            </Tag>
          </template>
        </template>
      </Table>
    </Card>
  </ProPage>
</template>
