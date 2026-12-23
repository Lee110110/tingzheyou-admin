<template>
  <div>
    <el-card class="page-card" shadow="never">
      <el-alert
        type="info" :closable="false" show-icon
        title="支付设置只控制新下单入口：平台开通状态按微信/腾讯云等平台侧实际开通情况手动标记；业务停用后停止新下单，已支付订单继续履约与退款。"
      />
    </el-card>

    <el-card class="table-card" shadow="never">
      <el-table v-loading="loading" element-loading-text="数据加载中" :data="list" empty-text="暂无数据">
        <el-table-column label="支付渠道" width="140">
          <template #default="{ row }">{{ PAY_CHANNEL_LABELS[row.pay_channel] || row.pay_channel }}</template>
        </el-table-column>
        <el-table-column label="支付方式" width="120">
          <template #default="{ row }">{{ PAY_METHOD_LABELS[row.pay_method] || row.pay_method }}</template>
        </el-table-column>
        <el-table-column prop="terminal_desc" label="适用终端" min-width="160" />
        <el-table-column label="平台开通状态" width="150">
          <template #default="{ row }">
            <el-select v-model="row.platform_status" size="small" style="width: 110px" @change="onPlatformStatusChange(row)">
              <el-option :value="0" label="未开通" />
              <el-option :value="1" label="已开通" />
            </el-select>
          </template>
        </el-table-column>
        <el-table-column label="业务启停" width="140">
          <template #default="{ row }">
            <el-switch
              v-model="row.business_enabled"
              :active-value="1" :inactive-value="0"
              :disabled="!row.platform_status"
              active-text="启用" inactive-text="停用"
            />
          </template>
        </el-table-column>
        <el-table-column prop="updated_by" label="操作人" width="100">
          <template #default="{ row }">{{ row.updated_by || '-' }}</template>
        </el-table-column>
        <el-table-column prop="updated_at" label="更新时间" width="170" />
        <el-table-column label="操作" width="80" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" :loading="savingId === row.id" @click="save(row)">保存</el-button>
          </template>
        </el-table-column>
      </el-table>
    </el-card>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { paymentApi } from '../../api';
import { PAY_CHANNEL_LABELS, PAY_METHOD_LABELS } from '../../constants';

const loading = ref(false);
const savingId = ref(null);
const list = ref([]);

onMounted(load);

async function load() {
  loading.value = true;
  try {
    list.value = await paymentApi.configs();
  } finally {
    loading.value = false;
  }
}

// 平台标记为未开通时，业务启停同步置为停用
function onPlatformStatusChange(row) {
  if (!row.platform_status) row.business_enabled = 0;
}

async function save(row) {
  if (row.business_enabled && !row.platform_status) {
    return ElMessage.warning('平台尚未开通，不能启用该支付入口');
  }
  savingId.value = row.id;
  try {
    await paymentApi.updateConfig(row.id, {
      platformStatus: row.platform_status,
      businessEnabled: row.business_enabled,
    });
    ElMessage.success('已保存');
    await load();
  } finally {
    savingId.value = null;
  }
}
</script>