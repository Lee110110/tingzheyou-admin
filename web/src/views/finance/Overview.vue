<template>
  <div>
    <el-card class="page-card" shadow="never">
      <div class="filter-bar">
        <el-radio-group v-model="preset" @change="onPresetChange">
          <el-radio-button value="today">今日</el-radio-button>
          <el-radio-button value="7">近7日</el-radio-button>
          <el-radio-button value="30">近30日</el-radio-button>
          <el-radio-button value="custom">自定义</el-radio-button>
        </el-radio-group>
        <el-date-picker
          v-if="preset === 'custom'"
          v-model="range"
          type="daterange"
          value-format="YYYY-MM-DD"
          start-placeholder="开始日期"
          end-placeholder="结束日期"
          @change="search"
        />
        <el-button type="primary" @click="loadAll">查询</el-button>
        <div style="flex: 1" />
        <span class="dim sync-meta">
          最近同步：{{ overview.lastSyncedAt || '未同步' }}
          <template v-if="overview.unsyncedOrders > 0"> · 未同步订单 {{ overview.unsyncedOrders }} 笔</template>
        </span>
        <el-button :loading="syncing" @click="syncNow">刷新分佣数据</el-button>
      </div>
      <el-alert
        v-if="overview.guideHubConfigured === false"
        type="warning"
        :closable="false"
        show-icon
        style="margin-top: 10px"
        title="分佣后台未配置（GUIDE_HUB_URL / GUIDE_HUB_API_KEY），分佣支出暂不可用，仅展示实收与渠道手续费"
      />
      <el-alert
        v-else-if="overview.unsyncedOrders > 0"
        type="info"
        :closable="false"
        show-icon
        style="margin-top: 10px"
        :title="`有 ${overview.unsyncedOrders} 笔已支付订单尚未同步分佣数据，可点击「刷新分佣数据」`"
      />
    </el-card>

    <div class="metric-grid">
      <el-card shadow="never" class="metric-card">
        <div class="metric-label">订单实收</div>
        <div class="metric-value">¥{{ fen(overview.payAmount) }}</div>
        <div class="dim">{{ overview.orderCount || 0 }} 笔支付成功订单</div>
      </el-card>
      <el-card shadow="never" class="metric-card">
        <div class="metric-label">退款金额</div>
        <div class="metric-value warn">¥{{ fen(overview.refundAmount) }}</div>
        <div class="dim">区间内已支付订单的退款</div>
      </el-card>
      <el-card shadow="never" class="metric-card">
        <div class="metric-label">渠道手续费</div>
        <div class="metric-value warn">¥{{ fen(overview.channelFee) }}</div>
        <div class="dim">来自对账账单（{{ overview.channelFeeOrderCount || 0 }} 笔），未导入期间为空</div>
      </el-card>
      <el-card shadow="never" class="metric-card">
        <div class="metric-label">分佣支出（应付）</div>
        <div class="metric-value warn">¥{{ fen(overview.commissionPayable) }}</div>
        <div class="dim">含待结算 / 分账中 / 冻结（不含已撤销）</div>
      </el-card>
      <el-card shadow="never" class="metric-card">
        <div class="metric-label">分佣支出（已付）</div>
        <div class="metric-value warn">¥{{ fen(overview.commissionPaid) }}</div>
        <div class="dim">仅已分账成功</div>
      </el-card>
      <el-card shadow="never" class="metric-card highlight">
        <div class="metric-label">净收入（应付口径）</div>
        <div class="metric-value primary" :class="{ negative: overview.netPayable < 0 }">¥{{ fen(overview.netPayable) }}</div>
        <div class="dim">实收 − 手续费 − 分佣支出（应付）</div>
      </el-card>
      <el-card shadow="never" class="metric-card highlight">
        <div class="metric-label">净收入（已付口径）</div>
        <div class="metric-value primary" :class="{ negative: overview.netPaid < 0 }">¥{{ fen(overview.netPaid) }}</div>
        <div class="dim">实收 − 手续费 − 分佣支出（已付）</div>
      </el-card>
      <el-card shadow="never" class="metric-card">
        <div class="metric-label">订单数</div>
        <div class="metric-value">{{ overview.orderCount || 0 }}</div>
        <div class="dim">区间内支付成功订单</div>
      </el-card>
    </div>

    <el-card v-if="breakdownList.length" shadow="never" class="page-card breakdown-card">
      <div class="section-title">分佣支出状态拆分（应付口径）</div>
      <div class="breakdown-list">
        <div v-for="b in breakdownList" :key="b.status" class="breakdown-item">
          <el-tag :type="COMMISSION_STATUS_TAG[b.status] || 'info'" size="small">{{ COMMISSION_STATUS_LABELS[b.status] || b.status }}</el-tag>
          <span class="money">¥{{ fen(b.amount) }}</span>
          <span class="dim">{{ b.count }} 笔</span>
        </div>
      </div>
    </el-card>

    <el-card shadow="never" class="page-card">
      <div class="section-title">每日趋势</div>
      <div v-if="trend.length" class="trend-wrap">
        <svg class="trend-svg" :viewBox="`0 0 ${chart.width} ${chart.height}`" preserveAspectRatio="none">
          <line v-for="i in 4" :key="i" :x1="chart.padX" :x2="chart.width - chart.padX"
                :y1="chart.padY + ((chart.height - chart.padY * 2) * (i - 1)) / 3"
                :y2="chart.padY + ((chart.height - chart.padY * 2) * (i - 1)) / 3" class="grid-line" />
          <polyline :points="chart.payPoints" fill="none" stroke="#409eff" stroke-width="2" />
          <polyline :points="chart.commPoints" fill="none" stroke="#e6a23c" stroke-width="2" />
          <polyline :points="chart.netPoints" fill="none" stroke="#67c23a" stroke-width="2" />
          <text v-for="l in chart.labels" :key="l.x" :x="l.x" :y="chart.height - 4" :text-anchor="l.anchor" class="axis-label">{{ l.text }}</text>
        </svg>
        <div class="legend">
          <span><i class="dot pay" />订单实收</span>
          <span><i class="dot comm" />分佣支出（应付）</span>
          <span><i class="dot net" />净收入（应付口径）</span>
        </div>
      </div>
      <div v-else class="dim">暂无趋势数据</div>
    </el-card>

    <el-card class="table-card" shadow="never">
      <div class="filter-bar" style="margin-bottom: 12px">
        <el-select v-model="filters.payChannel" placeholder="支付渠道" clearable style="width: 160px" @change="searchOrders">
          <el-option v-for="o in PAY_CHANNEL_OPTIONS" :key="o.value" :value="o.value" :label="o.label" />
        </el-select>
        <el-select v-model="filters.commissionStatus" placeholder="佣金状态" clearable style="width: 140px" @change="searchOrders">
          <el-option v-for="o in COMMISSION_STATUS_OPTIONS" :key="o.value" :value="o.value" :label="o.label" />
        </el-select>
        <el-input v-model="filters.orderNo" placeholder="订单号" clearable style="width: 200px" @keyup.enter="searchOrders" @clear="searchOrders" />
        <el-button type="primary" @click="searchOrders">查询</el-button>
        <el-button @click="resetFilters">重置</el-button>
        <div style="flex: 1" />
        <el-button :loading="exporting" @click="exportXlsx">导出</el-button>
      </div>
      <el-table v-loading="ordersLoading" element-loading-text="数据加载中" :data="orders" empty-text="暂无数据">
        <el-table-column type="expand" width="40">
          <template #default="{ row }">
            <div v-if="row.commission_detail && row.commission_detail.length" class="detail-box">
              <el-table :data="row.commission_detail" size="small" border>
                <el-table-column label="级别" width="70">
                  <template #default="{ row: d }">L{{ d.level }}</template>
                </el-table-column>
                <el-table-column label="分佣者编号" prop="beneficiary" width="140" />
                <el-table-column label="角色" prop="role" width="120" />
                <el-table-column label="计佣基数(元)" width="110" align="right">
                  <template #default="{ row: d }">{{ fen(d.baseFen) }}</template>
                </el-table-column>
                <el-table-column label="比例" width="80" align="right">
                  <template #default="{ row: d }">{{ (Number(d.levelBps || 0) / 100).toFixed(2) }}%</template>
                </el-table-column>
                <el-table-column label="佣金(元)" width="100" align="right">
                  <template #default="{ row: d }">¥{{ fen(d.amountFen) }}</template>
                </el-table-column>
                <el-table-column label="状态" width="100">
                  <template #default="{ row: d }">
                    <el-tag :type="COMMISSION_STATUS_TAG[d.status] || 'info'" size="small">{{ COMMISSION_STATUS_LABELS[d.status] || d.status }}</el-tag>
                  </template>
                </el-table-column>
              </el-table>
            </div>
            <div v-else class="dim detail-box">该订单无佣金明细（无分佣归属或尚未同步）</div>
          </template>
        </el-table-column>
        <el-table-column prop="order_no" label="订单号" width="200" />
        <el-table-column label="用户" width="140">
          <template #default="{ row }">
            <div>{{ row.user_nickname || '-' }}</div>
            <div class="dim">{{ row.user_phone || `ID ${row.user_id}` }}</div>
          </template>
        </el-table-column>
        <el-table-column label="商品 / 景区" min-width="160">
          <template #default="{ row }">
            <div>{{ row.sku_name }}</div>
            <div class="dim">{{ row.scenic_area_name || row.product_name || '-' }}</div>
          </template>
        </el-table-column>
        <el-table-column label="支付渠道" width="120">
          <template #default="{ row }">{{ PAY_CHANNEL_LABELS[row.pay_channel] || row.pay_channel || '-' }}</template>
        </el-table-column>
        <el-table-column label="实付(元)" width="100" align="right">
          <template #default="{ row }">¥{{ fen(row.pay_amount) }}</template>
        </el-table-column>
        <el-table-column label="手续费(元)" width="100" align="right">
          <template #default="{ row }">{{ row.channel_fee ? `¥${fen(row.channel_fee)}` : '-' }}</template>
        </el-table-column>
        <el-table-column label="分佣(元)" width="100" align="right">
          <template #default="{ row }">¥{{ fen(row.commission_total) }}</template>
        </el-table-column>
        <el-table-column label="佣金状态" width="100">
          <template #default="{ row }">
            <el-tag :type="COMMISSION_STATUS_TAG[row.commission_status] || 'info'" size="small">
              {{ COMMISSION_STATUS_LABELS[row.commission_status] || row.commission_status }}
            </el-tag>
            <el-tooltip v-if="row.sync_error" :content="row.sync_error" placement="top">
              <el-tag type="danger" size="small" style="margin-left: 4px">同步失败</el-tag>
            </el-tooltip>
          </template>
        </el-table-column>
        <el-table-column label="净收入(元)" width="110" align="right">
          <template #default="{ row }">
            <span :class="row.net_payable < 0 ? 'negative' : 'money'">¥{{ fen(row.net_payable) }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="paid_at" label="支付时间" width="160" />
      </el-table>
      <div class="pager">
        <el-pagination
          v-model:current-page="page"
          :page-size="PAGE_SIZE"
          :total="total"
          layout="total, prev, pager, next, jumper"
          @current-change="loadOrders"
        />
      </div>
    </el-card>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue';
import { ElMessage } from 'element-plus';
import dayjs from 'dayjs';
import { financeApi } from '../../api';
import {
  PAY_CHANNEL_OPTIONS, PAY_CHANNEL_LABELS,
  COMMISSION_STATUS_OPTIONS, COMMISSION_STATUS_LABELS, COMMISSION_STATUS_TAG,
} from '../../constants';

const PAGE_SIZE = 20;
const preset = ref('30');
const range = ref([]);
const overview = ref({});
const trend = ref([]);
const orders = ref([]);
const total = ref(0);
const page = ref(1);
const loading = ref(false);
const ordersLoading = ref(false);
const syncing = ref(false);
const exporting = ref(false);
const filters = reactive({ payChannel: '', commissionStatus: '', orderNo: '' });

const fen = v => (Number(v || 0) / 100).toFixed(2);

const breakdownList = computed(() => {
  const b = overview.value.commissionBreakdown || {};
  return Object.entries(b)
    .map(([status, v]) => ({ status, count: v.count, amount: v.amount }))
    .sort((a, b2) => b2.amount - a.amount);
});

function resolveRange() {
  const today = dayjs();
  if (preset.value === 'today') return { from: today.format('YYYY-MM-DD'), to: today.format('YYYY-MM-DD') };
  if (preset.value === '7') return { from: today.subtract(6, 'day').format('YYYY-MM-DD'), to: today.format('YYYY-MM-DD') };
  if (preset.value === '30') return { from: today.subtract(29, 'day').format('YYYY-MM-DD'), to: today.format('YYYY-MM-DD') };
  const [from, to] = range.value || [];
  if (!from || !to) return { from: today.subtract(29, 'day').format('YYYY-MM-DD'), to: today.format('YYYY-MM-DD') };
  return { from, to };
}

function baseParams() {
  const { from, to } = resolveRange();
  return { from, to };
}

function onPresetChange() {
  if (preset.value !== 'custom') loadAll();
}

async function loadOverview() {
  overview.value = await financeApi.overview(baseParams());
}

async function loadTrend() {
  trend.value = await financeApi.trend(baseParams());
}

const chart = computed(() => {
  const data = trend.value || [];
  const width = 1000;
  const height = 220;
  const padX = 40;
  const padY = 16;
  const n = data.length;
  if (!n) return { width, height, padX, padY, payPoints: '', commPoints: '', netPoints: '', labels: [] };
  const values = [];
  data.forEach(d => values.push(d.payAmount, d.commissionPayable, d.netPayable, 0));
  const max = Math.max(...values, 1);
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;
  const xOf = i => (n === 1 ? padX + plotW / 2 : padX + (plotW * i) / (n - 1));
  const yOf = v => padY + plotH - (plotH * Math.max(0, v)) / max;
  const points = key => data.map((d, i) => `${xOf(i).toFixed(1)},${yOf(Number(d[key]) || 0).toFixed(1)}`).join(' ');
  const step = Math.max(1, Math.ceil(n / 8));
  const labels = [];
  data.forEach((d, i) => {
    if (i % step === 0 || i === n - 1) labels.push({ x: xOf(i), text: String(d.date).slice(5), anchor: i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle' });
  });
  return {
    width, height, padX, padY,
    payPoints: points('payAmount'),
    commPoints: points('commissionPayable'),
    netPoints: points('netPayable'),
    labels,
  };
});

function orderParams() {
  return {
    ...baseParams(),
    page: page.value,
    pageSize: PAGE_SIZE,
    payChannel: filters.payChannel || '',
    commissionStatus: filters.commissionStatus || '',
    orderNo: filters.orderNo || '',
  };
}

async function loadOrders() {
  ordersLoading.value = true;
  try {
    const data = await financeApi.orders(orderParams());
    orders.value = data.list || [];
    total.value = data.total || 0;
  } finally {
    ordersLoading.value = false;
  }
}

async function loadAll() {
  loading.value = true;
  try {
    await Promise.all([loadOverview(), loadTrend(), loadOrders()]);
  } catch (e) {
    ElMessage.error(e.message || '加载失败');
  } finally {
    loading.value = false;
  }
}

function searchOrders() {
  page.value = 1;
  loadOrders();
}

function resetFilters() {
  filters.payChannel = '';
  filters.commissionStatus = '';
  filters.orderNo = '';
  searchOrders();
}

async function syncNow() {
  syncing.value = true;
  try {
    const r = await financeApi.sync({ mode: 'incremental' });
    ElMessage.success(`分佣数据已同步（${r.synced || 0} 笔订单）`);
    await loadAll();
  } catch (e) {
    ElMessage.error(e.message || '同步失败');
  } finally {
    syncing.value = false;
  }
}

async function exportXlsx() {
  exporting.value = true;
  try {
    await financeApi.export(orderParams());
  } catch (e) {
    ElMessage.error(e.message || '导出失败');
  } finally {
    exporting.value = false;
  }
}

onMounted(loadAll);
</script>

<style scoped>
.sync-meta { margin-right: 4px; }
.metric-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 16px;
}
.metric-card { border-radius: 6px; }
.metric-card.highlight { border-color: #c6e2ff; }
.metric-label { font-size: 13px; color: #606266; margin-bottom: 6px; }
.metric-value { font-size: 22px; font-weight: 600; color: #303133; line-height: 1.3; }
.metric-value.warn { color: #e6a23c; }
.metric-value.primary { color: #409eff; }
.metric-value.negative, .negative { color: #f56c6c; }
.breakdown-card { padding-bottom: 4px; }
.breakdown-list { display: flex; flex-wrap: wrap; gap: 16px; align-items: center; }
.breakdown-item { display: flex; align-items: center; gap: 6px; }
.section-title { font-size: 14px; font-weight: 600; color: #303133; margin-bottom: 10px; }
.trend-wrap { width: 100%; }
.trend-svg { width: 100%; height: 220px; display: block; }
.grid-line { stroke: #ebeef5; stroke-width: 1; }
.axis-label { font-size: 11px; fill: #909399; }
.legend { display: flex; gap: 18px; font-size: 12px; color: #606266; margin-top: 6px; }
.legend .dot { display: inline-block; width: 10px; height: 10px; border-radius: 50%; margin-right: 5px; vertical-align: middle; }
.dot.pay { background: #409eff; }
.dot.comm { background: #e6a23c; }
.dot.net { background: #67c23a; }
.detail-box { padding: 8px 16px; }
</style>
