<template>
  <div v-if="batch">
    <el-card class="page-card" shadow="never">
      <div class="head">
        <el-button @click="router.back()">← 返回</el-button>
        <span class="title">对账批次 #{{ batch.id }} · {{ batch.bill_date }} · {{ PAY_CHANNEL_LABELS[batch.pay_channel] || batch.pay_channel }}</span>
        <div style="flex: 1" />
        <el-tag :type="SETTLE_STATUS_TAG[batch.status] || 'info'">{{ SETTLE_STATUS_LABELS[batch.status] || batch.status }}</el-tag>
      </div>

      <el-descriptions :column="4" border>
        <el-descriptions-item label="账期">{{ batch.bill_date }}</el-descriptions-item>
        <el-descriptions-item label="支付渠道">{{ PAY_CHANNEL_LABELS[batch.pay_channel] || batch.pay_channel }}</el-descriptions-item>
        <el-descriptions-item label="账单文件" :span="2">{{ batch.file_name || '-' }}</el-descriptions-item>
        <el-descriptions-item label="账单笔数">{{ batch.total_lines }}</el-descriptions-item>
        <el-descriptions-item label="成交总额">¥{{ (batch.total_amount / 100).toFixed(2) }}</el-descriptions-item>
        <el-descriptions-item label="手续费合计">¥{{ (batch.total_fee / 100).toFixed(2) }}</el-descriptions-item>
        <el-descriptions-item label="实收合计"><span class="money">¥{{ (batch.total_net / 100).toFixed(2) }}</span></el-descriptions-item>
        <el-descriptions-item label="平账笔数">{{ batch.matched_count }}</el-descriptions-item>
        <el-descriptions-item label="差异笔数">{{ batch.diff_count }}</el-descriptions-item>
        <el-descriptions-item label="有单无账">{{ batch.missing_count }}</el-descriptions-item>
        <el-descriptions-item label="导入人 / 时间">{{ batch.created_by }} · {{ batch.created_at }}</el-descriptions-item>
      </el-descriptions>
    </el-card>

    <el-card shadow="never">
      <template #header>账单明细</template>
      <div class="line-filter">
        <el-select v-model="lineQuery.diffType" placeholder="匹配结果" clearable style="width: 150px" @change="searchLines">
          <el-option v-for="o in SETTLE_DIFF_OPTIONS" :key="o.value" :value="o.value" :label="o.label" />
        </el-select>
      </div>
      <el-table v-loading="linesLoading" :data="lines" size="small" empty-text="暂无数据">
        <el-table-column prop="trade_no" label="平台交易单号" min-width="170" />
        <el-table-column label="账单金额" width="100">
          <template #default="{ row }">¥{{ (row.amount / 100).toFixed(2) }}</template>
        </el-table-column>
        <el-table-column label="手续费" width="90">
          <template #default="{ row }">¥{{ (row.fee / 100).toFixed(2) }}</template>
        </el-table-column>
        <el-table-column label="实收" width="100">
          <template #default="{ row }">¥{{ (row.net_amount / 100).toFixed(2) }}</template>
        </el-table-column>
        <el-table-column label="匹配结果" width="120">
          <template #default="{ row }">
            <el-tag :type="SETTLE_DIFF_TAG[row.diff_type] || 'info'" size="small">
              {{ SETTLE_DIFF_LABELS[row.diff_type] || row.diff_type }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="系统订单" min-width="170">
          <template #default="{ row }">
            <template v-if="row.order_no">
              <el-link type="primary" @click="router.push(`/order/${row.order_id}`)">{{ row.order_no }}</el-link>
              <div class="dim">{{ row.sku_name || '' }}</div>
            </template>
            <span v-else class="dim">未匹配到订单</span>
          </template>
        </el-table-column>
        <el-table-column label="系统实付" width="100">
          <template #default="{ row }">
            <template v-if="row.order_pay_amount != null">¥{{ (row.order_pay_amount / 100).toFixed(2) }}</template>
            <span v-else class="dim">-</span>
          </template>
        </el-table-column>
        <el-table-column label="差额" width="100">
          <template #default="{ row }">
            <template v-if="row.diff_type === 'AMOUNT_DIFF'">
              <span class="diff-text">{{ diffText(row) }}</span>
            </template>
            <span v-else class="dim">-</span>
          </template>
        </el-table-column>
      </el-table>
      <div class="pager">
        <el-pagination
          v-model:current-page="lineQuery.page"
          v-model:page-size="lineQuery.pageSize"
          :page-sizes="[20, 50, 100]"
          :total="linesTotal"
          layout="total, sizes, prev, pager, next, jumper"
          @current-change="loadLines"
          @size-change="onLineSizeChange"
        />
      </div>
    </el-card>

    <el-card shadow="never">
      <template #header>有单无账（{{ missingTotal }}）</template>
      <el-table v-loading="missingLoading" :data="missing" size="small" empty-text="无有单无账记录">
        <el-table-column label="订单号" min-width="180">
          <template #default="{ row }">
            <el-link type="primary" @click="router.push(`/order/${row.id}`)">{{ row.order_no }}</el-link>
          </template>
        </el-table-column>
        <el-table-column prop="sku_name" label="订单项" min-width="120" />
        <el-table-column label="实付" width="100">
          <template #default="{ row }">¥{{ (row.pay_amount / 100).toFixed(2) }}</template>
        </el-table-column>
        <el-table-column prop="platform_trade_no" label="平台交易单号" min-width="170" />
        <el-table-column prop="paid_at" label="支付时间" width="160" />
      </el-table>
      <div class="pager">
        <el-pagination
          v-model:current-page="missingPage"
          :page-size="PAGE_SIZE"
          :total="missingTotal"
          layout="total, prev, pager, next, jumper"
          @current-change="loadMissing"
        />
      </div>
    </el-card>
  </div>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { settleApi } from '../../api';
import {
  PAY_CHANNEL_LABELS, SETTLE_STATUS_LABELS, SETTLE_STATUS_TAG,
  SETTLE_DIFF_OPTIONS, SETTLE_DIFF_LABELS, SETTLE_DIFF_TAG, PAGE_SIZE,
} from '../../constants';

const route = useRoute();
const router = useRouter();
const batchId = route.params.id;

const batch = ref(null);
const lines = ref([]);
const linesTotal = ref(0);
const linesLoading = ref(false);
const lineQuery = reactive({ page: 1, pageSize: PAGE_SIZE, diffType: '' });
const missing = ref([]);
const missingTotal = ref(0);
const missingPage = ref(1);
const missingLoading = ref(false);

onMounted(async () => {
  await loadBatch();
  loadLines();
  loadMissing();
});

async function loadBatch() {
  batch.value = await settleApi.detail(batchId);
}

async function loadLines() {
  linesLoading.value = true;
  try {
    const data = await settleApi.lines(batchId, {
      page: lineQuery.page, pageSize: lineQuery.pageSize, diffType: lineQuery.diffType || '',
    });
    lines.value = data.list;
    linesTotal.value = data.total;
  } finally {
    linesLoading.value = false;
  }
}

function onLineSizeChange() {
  lineQuery.page = 1;
  loadLines();
}

function searchLines() {
  lineQuery.page = 1;
  loadLines();
}

async function loadMissing() {
  missingLoading.value = true;
  try {
    const data = await settleApi.missing(batchId, { page: missingPage.value, pageSize: PAGE_SIZE });
    missing.value = data.list;
    missingTotal.value = data.total;
  } finally {
    missingLoading.value = false;
  }
}

function diffText(row) {
  const d = (row.order_pay_amount || 0) - row.amount;
  return `¥${(d / 100).toFixed(2)}`;
}
</script>

<style scoped>
.head { display: flex; align-items: center; gap: 14px; margin-bottom: 14px; }
.title { font-size: 16px; font-weight: 600; }
.money { color: #e6a23c; font-weight: 600; }
.dim { color: #909399; font-size: 12px; }
.line-filter { margin-bottom: 10px; }
.diff-text { color: #e6a23c; }
</style>