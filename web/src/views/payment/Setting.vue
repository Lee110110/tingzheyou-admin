<template>
  <div v-loading="loading" element-loading-text="数据加载中">
    <el-card class="page-card" shadow="never">
      <el-alert
        type="info" :closable="false" show-icon
        title="支付设置按「终端 × 支付渠道」合法入口矩阵管理：平台开通状态按平台侧实际开通情况手动标记；业务停用后停止新下单，已支付订单继续履约与退款。"
      />
    </el-card>

    <el-card v-for="g in groups" :key="g.terminal" class="table-card terminal-card" shadow="never">
      <template #header>
        <div class="group-head">
          <span class="group-title">{{ g.label }}</span>
          <el-tag v-if="g.active" type="success" size="small">本期已接入</el-tag>
          <el-tag v-else type="info" size="small">预留 · 未接入</el-tag>
          <span v-if="!g.active" class="dim">该终端尚未接入，以下入口仅作结构预留，暂不可配置</span>
        </div>
      </template>
      <el-table
        :data="g.rows" size="small" empty-text="暂无数据"
        :row-class-name="({ row }) => (row.phase === 'ACTIVE' ? '' : 'row-reserved')"
      >
        <el-table-column label="支付渠道" width="150">
          <template #default="{ row }">{{ PAY_CHANNEL_LABELS[row.pay_channel] || row.pay_channel }}</template>
        </el-table-column>
        <el-table-column label="支付方式" width="120">
          <template #default="{ row }">
            <span v-if="row.pay_route && row.pay_route !== 'ALL'">{{ PAY_METHOD_LABELS[row.pay_route] || row.pay_route }}</span>
            <span v-else class="dim">—</span>
          </template>
        </el-table-column>
        <el-table-column prop="terminal_desc" label="适用设备" min-width="150" />
        <el-table-column label="平台开通状态" width="150">
          <template #default="{ row }">
            <template v-if="row.phase === 'ACTIVE'">
              <el-select v-model="row.platform_status" size="small" style="width: 110px" @change="onPlatformStatusChange(row)">
                <el-option :value="0" label="未开通" />
                <el-option :value="1" label="已开通" />
              </el-select>
            </template>
            <span v-else class="dim">待接入</span>
          </template>
        </el-table-column>
        <el-table-column label="业务启停" width="140">
          <template #default="{ row }">
            <template v-if="row.phase === 'ACTIVE'">
              <el-switch
                v-model="row.business_enabled"
                :active-value="1" :inactive-value="0"
                :disabled="!row.platform_status"
                active-text="启用" inactive-text="停用"
              />
            </template>
            <span v-else class="dim">—</span>
          </template>
        </el-table-column>
        <el-table-column label="操作人" width="100">
          <template #default="{ row }">{{ row.updated_by || '-' }}</template>
        </el-table-column>
        <el-table-column prop="updated_at" label="更新时间" width="170">
          <template #default="{ row }">{{ row.updated_at || '-' }}</template>
        </el-table-column>
        <el-table-column label="操作" width="80" fixed="right">
          <template #default="{ row }">
            <el-button
              v-if="row.phase === 'ACTIVE'"
              link type="primary" :loading="savingId === row.id" @click="save(row)"
            >保存</el-button>
            <span v-else class="dim">—</span>
          </template>
        </el-table-column>
      </el-table>
    </el-card>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { paymentApi } from '../../api';
import { PAY_CHANNEL_LABELS, PAY_METHOD_LABELS, USER_CHANNEL_LABELS } from '../../constants';

const loading = ref(false);
const savingId = ref(null);
const list = ref([]);

// 按终端分组（后端按 sort 排序：小程序 → iOS → 安卓 → 鸿蒙 → H5）
const groups = computed(() => {
  const map = new Map();
  for (const row of list.value) {
    if (!map.has(row.terminal)) {
      map.set(row.terminal, {
        terminal: row.terminal,
        label: USER_CHANNEL_LABELS[row.terminal] || row.terminal,
        rows: [],
      });
    }
    map.get(row.terminal).rows.push(row);
  }
  return [...map.values()].map(g => ({
    ...g,
    active: g.rows.some(r => r.phase === 'ACTIVE'),
  }));
});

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

<style scoped>
.terminal-card { margin-bottom: 16px; }
.group-head { display: flex; align-items: center; gap: 8px; }
.group-title { font-size: 15px; font-weight: 600; }
.dim { color: #909399; font-size: 12px; }
:deep(.row-reserved) td.el-table__cell { color: #b1b3b8; }
</style>