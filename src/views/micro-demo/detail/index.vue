<script setup lang="ts">
import { Card, Descriptions, Statistic, Row, Col } from 'ant-design-vue'
import { ProPage } from 'pro-design-vue'
</script>

<template>
  <ProPage title="详情页">
    <Row :gutter="[16, 16]">
      <Col :xs="24" :lg="6">
        <Card>
          <Statistic title="总用户数" :value="12850" />
        </Card>
      </Col>
      <Col :xs="24" :lg="6">
        <Card>
          <Statistic title="本月新增" :value="843" />
        </Card>
      </Col>
      <Col :xs="24" :lg="6">
        <Card>
          <Statistic title="活跃率" :value="86.4" suffix="%" />
        </Card>
      </Col>
      <Col :xs="24" :lg="6">
        <Card>
          <Statistic title="订单总额" :value="1267800" prefix="¥" />
        </Card>
      </Col>
    </Row>

    <Card title="基本信息" style="margin-top: 16px">
      <Descriptions bordered>
        <Descriptions.Item label="项目名称">Vue 微前端子应用</Descriptions.Item>
        <Descriptions.Item label="版本号">v2.0.0</Descriptions.Item>
        <Descriptions.Item label="技术栈">Vue 3 + Vite + Ant Design Vue</Descriptions.Item>
        <Descriptions.Item label="部署方式">micro-app</Descriptions.Item>
        <Descriptions.Item label="所属团队">前端架构组</Descriptions.Item>
        <Descriptions.Item label="状态">运行中</Descriptions.Item>
      </Descriptions>
    </Card>
  </ProPage>
</template>
