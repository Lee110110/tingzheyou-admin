<template>
  <div>
    <el-card class="page-card" shadow="never">
      <div class="filter-bar">
        <el-select v-model="channel" style="width: 190px" @change="onChannelChange">
          <el-option
            v-for="c in VIRTUAL_ITEM_CHANNELS" :key="c.pay_channel" :value="c.pay_channel"
            :label="c.status === 'ACTIVE' ? c.label : `${c.label}（预留）`"
          />
        </el-select>
        <el-input v-model="query.keyword" placeholder="商品 / SKU / 道具ID" clearable @keyup.enter="search" />
        <el-select v-model="query.syncStatus" placeholder="同步状态" clearable style="width: 130px">
          <el-option v-for="o in VIRTUAL_SYNC_STATUS_OPTIONS" :key="o.value" :value="o.value" :label="o.label" />
          <el-option value="NONE" label="未配置" />
        </el-select>
        <el-button type="primary" @click="search">查询</el-button>
        <el-button @click="reset">重置</el-button>
        <div style="flex: 1" />
        <el-button :loading="loading" @click="load">刷新</el-button>
      </div>
    </el-card>

    <el-card v-if="isReservedChannel" class="page-card" shadow="never">
      <el-alert
        type="info" :closable="false" show-icon
        :title="`${currentChannelMeta.label}为预留渠道，尚未接入同步服务`"
        :description="`${currentChannelMeta.note}。接入后复用同一套 SKU ↔ 平台商品映射、定价同步与同步状态流程。`"
      />
    </el-card>

    <el-card class="table-card" shadow="never">
      <el-table v-loading="loading" element-loading-text="数据加载中" :data="list" empty-text="暂无数据">
        <el-table-column label="商品" min-width="160">
          <template #default="{ row }">
            <div class="name">{{ row.product_name }}</div>
            <div class="dim">{{ row.scenic_area_name || '全国通用' }}</div>
          </template>
        </el-table-column>
        <el-table-column prop="sku_name" label="SKU" min-width="100" />
        <el-table-column label="虚拟支付售价" width="150">
          <template #default="{ row }">
            <template v-if="!row.item_id"><span class="dim">-</span></template>
            <template v-else-if="row.sync_status === 'UNSET'"><span class="dim">待定价</span></template>
            <template v-else-if="row.sync_status === 'PENDING'">
              <div v-if="row.price > 0" class="money">¥{{ (row.price / 100).toFixed(2) }}</div>
              <div v-else class="dim">—</div>
              <div class="dim">→ ¥{{ ((row.pending_price ?? 0) / 100).toFixed(2) }} 待生效</div>
            </template>
            <template v-else><span class="money">¥{{ (row.price / 100).toFixed(2) }}</span></template>
          </template>
        </el-table-column>
        <el-table-column label="道具ID" min-width="190">
          <template #default="{ row }">
            <template v-if="!row.item_id"><span class="dim">-</span></template>
            <template v-else>
              <div>{{ row.platform_product_id || '—' }}</div>
              <div v-if="row.sync_status === 'PENDING' && row.pending_product_id" class="dim">新: {{ row.pending_product_id }}</div>
            </template>
          </template>
        </el-table-column>
        <el-table-column label="上下架" width="80">
          <template #default="{ row }">
            <el-tag v-if="row.item_id" :type="row.enabled ? 'success' : 'info'" size="small">{{ row.enabled ? '启用' : '停用' }}</el-tag>
            <span v-else class="dim">-</span>
          </template>
        </el-table-column>
        <el-table-column label="同步状态" width="130">
          <template #default="{ row }">
            <template v-if="!row.item_id"><el-tag type="info" size="small">未配置</el-tag></template>
            <template v-else>
              <el-tag :type="VIRTUAL_SYNC_STATUS_TAG[row.sync_status] || 'info'" size="small">
                {{ VIRTUAL_SYNC_STATUS_LABELS[row.sync_status] || row.sync_status }}
              </el-tag>
              <div v-if="row.sync_status === 'FAILED' && row.sync_error" class="dim error-text">{{ row.sync_error }}</div>
            </template>
          </template>
        </el-table-column>
        <el-table-column prop="updated_at" label="更新时间" width="160">
          <template #default="{ row }">{{ row.updated_at || '-' }}</template>
        </el-table-column>
        <el-table-column label="操作" width="150" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" :disabled="!isActiveChannel" @click="openDialog(row)">配置</el-button>
            <el-button
              v-if="row.item_id && row.sync_status === 'FAILED'"
              link type="warning" :disabled="!isActiveChannel" @click="resync(row)"
            >重新同步</el-button>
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

    <!-- 虚拟商品配置弹窗 -->
    <el-dialog v-model="dialogVisible" :title="`虚拟商品配置：${form.productName} / ${form.skuName}`" width="620px" :close-on-click-modal="false">
      <el-form label-width="120px">
        <el-form-item label="支付渠道">
          <span>{{ channelLabel(form.payChannel) }}</span>
        </el-form-item>
        <el-form-item label="虚拟支付售价">
          <template v-if="!form.itemId || form.syncStatus === 'UNSET'">
            <span class="dim">待定价（由定价方案自动带入）</span>
          </template>
          <template v-else-if="form.syncStatus === 'PENDING'">
            <span v-if="form.effectivePrice > 0" class="money">¥{{ (form.effectivePrice / 100).toFixed(2) }}</span>
            <span v-else class="dim">—</span>
            <span class="dim" style="margin-left: 6px">→ 待生效 ¥{{ ((form.pendingPrice ?? 0) / 100).toFixed(2) }}</span>
          </template>
          <template v-else>
            <span class="money">¥{{ (form.effectivePrice / 100).toFixed(2) }}</span>
          </template>
          <div class="dim" style="width: 100%">由定价方案按「渠道对应终端 + 全部用户 + 支付渠道」口径命中价自动带入与更新</div>
        </el-form-item>
        <el-form-item label="上下架">
          <el-switch v-model="form.enabled" :active-value="1" :inactive-value="0" active-text="启用" inactive-text="停用" />
        </el-form-item>
        <template v-if="form.itemId">
          <el-form-item label="当前生效">
            <span>道具ID：{{ form.platformProductId || '—' }}；售价：
              <span v-if="form.effectivePrice > 0" class="money">¥{{ (form.effectivePrice / 100).toFixed(2) }}</span>
              <span v-else class="dim">—</span>
            </span>
          </el-form-item>
          <el-form-item label="同步状态">
            <el-tag :type="VIRTUAL_SYNC_STATUS_TAG[form.syncStatus] || 'info'" size="small">
              {{ VIRTUAL_SYNC_STATUS_LABELS[form.syncStatus] || form.syncStatus }}
            </el-tag>
            <span v-if="form.syncError" class="dim error-text" style="margin-left: 8px">{{ form.syncError }}</span>
          </el-form-item>
          <el-form-item v-if="form.syncStatus === 'PENDING'" label="待生效">
            <span>新道具ID：{{ form.pendingProductId || '—' }}；新售价：¥{{ ((form.pendingPrice ?? 0) / 100).toFixed(2) }}</span>
          </el-form-item>
        </template>
        <el-form-item v-if="history.length" label="历史道具ID">
          <el-table :data="history" size="small" style="width: 100%">
            <el-table-column prop="platform_product_id" label="旧道具ID" min-width="120" />
            <el-table-column label="旧售价" width="90">
              <template #default="{ row }">¥{{ (row.price / 100).toFixed(2) }}</template>
            </el-table-column>
            <el-table-column prop="new_product_id" label="切换为" min-width="120" />
            <el-table-column prop="replaced_at" label="切换时间" width="150" />
          </el-table>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { virtualItemApi } from '../../api';
import {
  PAY_CHANNEL_LABELS, VIRTUAL_SYNC_STATUS_OPTIONS, VIRTUAL_SYNC_STATUS_LABELS,
  VIRTUAL_SYNC_STATUS_TAG, VIRTUAL_ITEM_CHANNELS, PAGE_SIZE,
} from '../../constants';

const loading = ref(false);
const list = ref([]);
const total = ref(0);
const page = ref(1);
const channel = ref('WECHAT_VIRTUAL');
const query = reactive({ keyword: '', syncStatus: '' });
let refreshTimer = null;

const currentChannelMeta = computed(
  () => VIRTUAL_ITEM_CHANNELS.find(c => c.pay_channel === channel.value) || VIRTUAL_ITEM_CHANNELS[0]
);
const isActiveChannel = computed(() => currentChannelMeta.value.status === 'ACTIVE');
const isReservedChannel = computed(() => !isActiveChannel.value);

function channelLabel(code) {
  const c = VIRTUAL_ITEM_CHANNELS.find(x => x.pay_channel === code);
  return c ? c.label : (PAY_CHANNEL_LABELS[code] || code);
}

onMounted(load);

async function load() {
  loading.value = true;
  try {
    const data = await virtualItemApi.list({
      page: page.value, pageSize: PAGE_SIZE,
      channel: channel.value,
      keyword: query.keyword || '', syncStatus: query.syncStatus || '',
    });
    list.value = data.list;
    total.value = data.total;
    // 有同步中的记录时，稍后自动刷新一次（模拟同步约 8 秒生效）
    if (refreshTimer) clearTimeout(refreshTimer);
    if (list.value.some(r => r.sync_status === 'PENDING')) {
      refreshTimer = setTimeout(() => load(), 9000);
    }
  } finally {
    loading.value = false;
  }
}

function onChannelChange() {
  if (refreshTimer) clearTimeout(refreshTimer);
  page.value = 1;
  load();
}

function search() {
  page.value = 1;
  load();
}

function reset() {
  query.keyword = '';
  query.syncStatus = '';
  search();
}

const dialogVisible = ref(false);
const saving = ref(false);
const history = ref([]);
const form = reactive({
  skuId: null, skuName: '', productName: '', payChannel: 'WECHAT_VIRTUAL',
  itemId: null, enabled: 1,
  platformProductId: '', effectivePrice: 0, syncStatus: '', syncError: '',
  pendingProductId: '', pendingPrice: null,
});

function openDialog(row) {
  Object.assign(form, {
    skuId: row.sku_id, skuName: row.sku_name, productName: row.product_name,
    payChannel: row.pay_channel || channel.value,
    itemId: row.item_id || null,
    enabled: row.item_id ? row.enabled : 1,
    platformProductId: row.platform_product_id || '', effectivePrice: row.price || 0,
    syncStatus: row.sync_status || '', syncError: row.sync_error || '',
    pendingProductId: row.pending_product_id || '', pendingPrice: row.pending_price ?? null,
  });
  history.value = [];
  dialogVisible.value = true;
  if (row.item_id) {
    virtualItemApi.history(row.sku_id, { channel: form.payChannel }).then(h => { history.value = h || []; }).catch(() => {});
  }
}

async function save() {
  saving.value = true;
  try {
    await virtualItemApi.save(form.skuId, { enabled: form.enabled, payChannel: form.payChannel });
    ElMessage.success('已保存');
    dialogVisible.value = false;
    load();
  } finally {
    saving.value = false;
  }
}

async function resync(row) {
  await virtualItemApi.resync(row.sku_id, { payChannel: channel.value });
  ElMessage.success('已重新提交同步');
  load();
}
</script>

<style scoped>
.name { font-weight: 600; color: #303133; }
.error-text { color: #f56c6c; }
</style>