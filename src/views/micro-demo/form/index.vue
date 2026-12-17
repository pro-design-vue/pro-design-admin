<script setup lang="ts">
import { reactive } from 'vue'
import { Button, Card, Form, Input, Radio, Space, message } from 'ant-design-vue'
import { ProPage } from 'pro-design-vue'

const form = reactive({
  name: '',
  email: '',
  phone: '',
  gender: 'male',
})

function onSubmit() {
  message.success(`提交成功：${form.name}`)
}

function onReset() {
  form.name = ''
  form.email = ''
  form.phone = ''
  form.gender = 'male'
}
</script>

<template>
  <ProPage title="表单示例">
    <Card title="用户信息">
      <Form :label-col="{ span: 4 }" :wrapper-col="{ span: 12 }">
        <Form.Item label="姓名" required>
          <Input v-model:value="form.name" placeholder="请输入姓名" />
        </Form.Item>
        <Form.Item label="邮箱" required>
          <Input v-model:value="form.email" placeholder="请输入邮箱" />
        </Form.Item>
        <Form.Item label="电话">
          <Input v-model:value="form.phone" placeholder="请输入电话" />
        </Form.Item>
        <Form.Item label="性别">
          <Radio.Group v-model:value="form.gender">
            <Radio value="male">男</Radio>
            <Radio value="female">女</Radio>
          </Radio.Group>
        </Form.Item>
        <Form.Item :wrapper-col="{ offset: 4, span: 12 }">
          <Space>
            <Button type="primary" @click="onSubmit">提交</Button>
            <Button @click="onReset">重置</Button>
          </Space>
        </Form.Item>
      </Form>
    </Card>
  </ProPage>
</template>
