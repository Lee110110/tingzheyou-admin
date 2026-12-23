<template>
  <div>
    <el-card class="page-card" shadow="never">
      <el-tabs v-model="tab" @tab-change="onTabChange">
        <el-tab-pane label="对账批次" name="batches" />
        <el-tab-pane label="对账汇总" name="summary" />
      </el-tabs>

      <div v-if="tab === 'batches'" class="filter-bar">
        <el-select v-model="query.payChannel" placeholder="支付渠道" clearable style="width: 150px">
          <el-option v-for="o in PAY_CHANNEL_OPTIONS" :key="o.value" :value="o.value" :label="o.label" />
        </el-select>
        <el-date-picker v-model="query.month" type="month" value-format="YYYY-MM" placeholder="账期月份" style="width: 140px" />
        <el-select v-model="query.status" placeholder="对账结果" clearable style="width: 120px">
          <el-option v-for="o in SETTLE_STATUS_OPTIONS" :key="o.value" :value="o.value" :label="o.label" />
        </el-select>
        <el-button type="primary" @click="search">查询</el-button>
        <el-button @click="reset">重置</el-button>
        <div style="flex: 1" />
        <el-button type="primary" @click="openImport">导入账单</el-button>
      </div>

      <div v-else class="filter-bar">
        <el-date-picker v-model="summaryQuery.month" type="month" value-format="YYYY-MM" placeholder="账期月份" style="width: 140px" />
        <el-button type="primary" @click="loadSummary">查询</el-button>
        <el-button @click="summaryQuery.month = ''; loadSummary()">重置</el-button>
      </div>
    </el-card>

    <!-- 对账批次列表 -->
    <el-card v-if="tab === 'batches'" class="table-card" shadow="never">
      <el-table v-loading="loading" element-loading-text="数据加载中" :data="list" empty-text="暂无数据">
        <el-table-column prop="id" label="ID" width="60" />
        <el-table-column prop="bill_date" label="账期" width="110" />
        <el-table-column label="支付渠道" width="130">
          <template #default="{ row }">{{ PAY_CHANNEL_LABELS[row.pay_channel] || row.pay_channel }}</template>
        </el-table-column>
        <el-table-column prop="file_name" label="账单文件" min-width="170" show-overflow-tooltip />
        <el-table-column prop="total_lines" label="笔数" width="70" />
        <el-table-column label="成交总额" width="110">
          <template #default="{ row }">¥{{ (row.total_amount / 100).toFixed(2) }}</template>
        </el-table-column>
        <el-table-column label="手续费" width="100">
          <template #default="{ row }">¥{{ (row.total_fee / 100).toFixed(2) }}</template>
        </el-table-column>
        <el-table-column label="实收" width="110">
          <template #default="{ row }"><span class="money">¥{{ (row.total_net / 100).toFixed(2) }}</span></template>
        </el-table-column>
        <el-table-column label="对账结果" width="180">
          <template #default="{ row }">
            <el-tag :type="SETTLE_STATUS_TAG[row.status] || 'info'" size="small">
              {{ SETTLE_STATUS_LABELS[row.status] || row.status }}
            </el-tag>
            <div v-if="row.status === 'DIFF'" class="dim">差异 {{ row.diff_count }} 笔 · 有单无账 {{ row.missing_count }} 笔</div>
          </template>
        </el-table-column>
        <el-table-column prop="created_by" label="导入人" width="90" />
        <el-table-column prop="created_at" label="导入时间" width="160" />
        <el-table-column label="操作" width="140" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" @click="router.push(`/settle/${row.id}`)">查看明细</el-button>
            <el-button link type="danger" @click="remove(row)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
      <div class="pager">
        <el-pagination
          v-model:current-page="page"
          :page-size="PAGE_SIZE"
          :total="total"
          layout="total, prev, pager, next, jumper"
          @current-change="load"
        />
      </div>
    </el-card>

    <!-- 对账汇总 -->
    <el-card v-else class="table-card" shadow="never">
      <el-table v-loading="summaryLoading" element-loading-text="数据加载中" :data="summary" empty-text="暂无数据">
        <el-table-column prop="month" label="月份" width="110" />
        <el-table-column label="支付渠道" width="140">
          <template #default="{ row }">{{ PAY_CHANNEL_LABELS[row.pay_channel] || row.pay_channel }}</template>
        </el-table-column>
        <el-table-column prop="batch_count" label="批次数" width="80" />
        <el-table-column prop="total_lines" label="笔数" width="90" />
        <el-table-column label="成交总额" width="120">
          <template #default="{ row }">¥{{ (row.total_amount / 100).toFixed(2) }}</template>
        </el-table-column>
        <el-table-column label="手续费合计" width="110">
          <template #default="{ row }">¥{{ (row.total_fee / 100).toFixed(2) }}</template>
        </el-table-column>
        <el-table-column label="实收合计" width="120">
          <template #default="{ row }"><span class="money">¥{{ (row.total_net / 100).toFixed(2) }}</span></template>
        </el-table-column>
        <el-table-column label="差异笔数" width="90">
          <template #default="{ row }">{{ row.diff_count || 0 }}</template>
        </el-table-column>
        <el-table-column label="有单无账" width="90">
          <template #default="{ row }">{{ row.missing_count || 0 }}</template>
        </el-table-column>
      </el-table>
    </el-card>

    <!-- 导入账单弹窗 -->
    <el-dialog v-model="importVisible" title="导入对账账单" width="560px" :close-on-click-modal="false">
      <el-form label-width="100px">
        <el-form-item label="支付渠道" required>
          <el-select v-model="importForm.payChannel" placeholder="请选择支付渠道" style="width: 100%">
            <el-option v-for="o in PAY_CHANNEL_OPTIONS" :key="o.value" :value="o.value" :label="o.label" />
          </el-select>
        </el-form-item>
        <el-form-item label="账单日期" required>
          <el-date-picker v-model="importForm.billDate" type="date" value-format="YYYY-MM-DD" placeholder="选择账期日期" style="width: 100%" />
        </el-form-item>
        <el-form-item label="账单文件" required>
          <el-upload
            drag :auto-upload="false" :limit="1" accept=".csv,.xlsx"
            :on-change="onFileChange" :on-remove="onFileRemove"
            style="width: 100%"
          >
            <div class="dim">将 CSV / XLSX 文件拖到此处，或点击上传</div>
          </el-upload>
        </el-form-item>
        <el-form-item label=" ">
          <div class="dim" style="line-height: 1.8">
            表头列：平台交易单号、成交金额、手续费、实收金额（金额单位：元）<br />
            按「平台交易单号」与订单自动匹配；同渠道同账期只能导入一批。
            <el-link type="primary" style="margin-left: 8px" @click="downloadTemplate">下载 CSV 模板</el-link>
          </div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="importVisible = false">取消</el-button>
        <el-button type="primary" :loading="importing" @click="submitImport">导入并对账</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import { settleApi } from '../../api';
import {
  PAY_CHANNEL_OPTIONS, PAY_CHANNEL_LABELS, SETTLE_STATUS_OPTIONS, SETTLE_STATUS_LABELS,
  SETTLE_STATUS_TAG, PAGE_SIZE,
} from '../../constants';

const router = useRouter();
const tab = ref('batches');

// ---------- 对账批次 ----------
const loading = ref(false);
const list = ref([]);
const total = ref(0);
const page = ref(1);
const query = reactive({ payChannel: '', month: '', status: '' });

// ---------- 对账汇总 ----------
const summaryLoading = ref(false);
const summary = ref([]);
const summaryQuery = reactive({ month: '' });

onMounted(load);

async function load() {
  loading.value = true;
  try {
    const data = await settleApi.list({
      page: page.value, pageSize: PAGE_SIZE,
      payChannel: query.payChannel || '', month: query.month || '', status: query.status || '',
    });
    list.value = data.list;
    total.value = data.total;
  } finally {
    loading.value = false;
  }
}

function search() {
  page.value = 1;
  load();
}

function reset() {
  query.payChannel = '';
  query.month = '';
  query.status = '';
  search();
}

async function loadSummary() {
  summaryLoading.value = true;
  try {
    summary.value = await settleApi.summary({ month: summaryQuery.month || '' });
  } finally {
    summaryLoading.value = false;
  }
}

function onTabChange(name) {
  if (name === 'summary') loadSummary();
  else load();
}

async function remove(row) {
  try {
    await ElMessageBox.confirm(
      `确定删除对账批次 #${row.id}（${row.bill_date}）？删除后将清除该批次账单行，可重新导入。`,
      '删除确认', { type: 'warning' }
    );
  } catch (e) { return; }
  await settleApi.remove(row.id);
  ElMessage.success('已删除');
  if (list.value.length === 1 && page.value > 1) page.value -= 1;
  load();
}

// ---------- 导入账单 ----------
const importVisible = ref(false);
const importing = ref(false);
const importFile = ref(null);
const importForm = reactive({ payChannel: '', billDate: '' });

function openImport() {
  importForm.payChannel = query.payChannel || '';
  importForm.billDate = '';
  importFile.value = null;
  importVisible.value = true;
}

function onFileChange(file) {
  importFile.value = file.raw || null;
}

function onFileRemove() {
  importFile.value = null;
}

function downloadTemplate() {
  const csv = '\uFEFF平台交易单号,成交金额,手续费,实收金额\nWXT202612200001,45.00,0.27,44.73\n';
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = '对账账单模板.csv';
  a.click();
  URL.revokeObjectURL(a.href);
}

async function submitImport() {
  if (!importForm.payChannel) return ElMessage.warning('请选择支付渠道');
  if (!importForm.billDate) return ElMessage.warning('请选择账单日期');
  if (!importFile.value) return ElMessage.warning('请上传账单文件');
  importing.value = true;
  try {
    const fd = new FormData();
    fd.append('payChannel', importForm.payChannel);
    fd.append('billDate', importForm.billDate);
    fd.append('file', importFile.value);
    const batch = await settleApi.import(fd);
    ElMessage.success(
      batch.status === 'DIFF'
        ? `导入完成：共 ${batch.total_lines} 笔，存在差异（差异 ${batch.diff_count} 笔 / 有单无账 ${batch.missing_count} 笔），请查看明细`
        : `导入完成：共 ${batch.total_lines} 笔，已平账`
    );
    importVisible.value = false;
    search();
  } finally {
    importing.value = false;
  }
}
</script>

<style scoped>
.money { color: #e6a23c; font-weight: 600; }
</style>