<template>
  <div>
    <el-card class="page-card" shadow="never">
      <div class="filter-bar">
        <el-input v-model="query.keyword" placeholder="方案名称" clearable @keyup.enter="search" />
        <el-select v-model="query.audience" placeholder="适用人群" clearable style="width: 120px">
          <el-option v-for="o in PLAN_AUDIENCE_OPTIONS" :key="o.value" :value="o.value" :label="o.label" />
        </el-select>
        <el-select v-model="query.channel" placeholder="渠道" clearable style="width: 120px">
          <el-option v-for="o in PLAN_CHANNEL_OPTIONS" :key="o.value" :value="o.value" :label="o.label" />
        </el-select>
        <el-select v-model="query.payChannel" placeholder="支付渠道" clearable style="width: 140px">
          <el-option v-for="o in PAY_CHANNEL_OPTIONS" :key="o.value" :value="o.value" :label="o.label" />
        </el-select>
        <el-select v-model="query.status" placeholder="状态" clearable style="width: 110px">
          <el-option v-for="o in PLAN_STATUS_OPTIONS" :key="o.value" :value="o.value" :label="o.label" />
        </el-select>
        <el-button type="primary" @click="search">查询</el-button>
        <el-button @click="reset">重置</el-button>
        <div style="flex: 1" />
        <el-button @click="resolveVisible = true">命中测试</el-button>
        <el-button type="primary" @click="openDialog()">新建方案</el-button>
      </div>
    </el-card>

    <el-card class="table-card" shadow="never">
      <el-table v-loading="loading" element-loading-text="数据加载中" :data="list" empty-text="暂无数据">
        <el-table-column prop="id" label="ID" width="60" />
        <el-table-column label="方案" min-width="200">
          <template #default="{ row }">
            <div class="name">
              {{ row.name }}
              <el-tag v-if="row.expired" type="info" size="small">已过期</el-tag>
            </div>
            <div class="dim">
              <el-tag size="small" :type="row.audience === 'ALL' ? 'info' : 'warning'">{{ PLAN_AUDIENCE_LABELS[row.audience] || row.audience }}</el-tag>
              <el-tag size="small" style="margin-left: 4px">{{ PLAN_CHANNEL_LABELS[row.channel] || row.channel }}</el-tag>
              <el-tag size="small" style="margin-left: 4px" :type="row.pay_channel && row.pay_channel !== 'ALL' ? 'success' : 'info'">
                {{ PLAN_PAY_CHANNEL_LABELS[row.pay_channel || 'ALL'] || row.pay_channel }}
              </el-tag>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="优先级" width="90">
          <template #default="{ row }">
            <el-tag :type="row.priority >= 100 ? 'danger' : row.priority >= 50 ? 'warning' : 'info'" size="small">{{ row.priority }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="绑定 SKU" min-width="240">
          <template #default="{ row }">
            <div v-for="it in row.items.slice(0, 3)" :key="it.skuId" class="sku-item">
              <span class="dim">{{ it.productName }} / {{ it.skuName }}</span>
              <span class="money">¥{{ (it.salePrice / 100).toFixed(2) }}</span>
              <span class="dim line-through">¥{{ (it.originalPrice / 100).toFixed(2) }}</span>
            </div>
            <div v-if="row.items.length > 3" class="sku-item">
              <span class="dim">共 {{ row.items.length }} 个 SKU</span>
              <el-button link type="primary" @click="openSkuList(row)">查看全部</el-button>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="生效周期" width="210">
          <template #default="{ row }">
            <div>{{ row.start_at }}</div>
            <div class="dim">至 {{ row.end_at || '长期有效' }}</div>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="90">
          <template #default="{ row }">
            <el-tag :type="row.status === 'ENABLED' ? 'success' : 'info'">{{ PLAN_STATUS_LABELS[row.status] }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="created_by" label="创建人" width="100" />
        <el-table-column label="操作" width="210" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" :disabled="row.expired" @click="openDialog(row)">编辑</el-button>
            <el-button
              v-if="row.status === 'ENABLED'" link type="warning" :disabled="row.expired"
              @click="toggleStatus(row, 'DISABLED')"
            >停用</el-button>
            <el-button
              v-else link type="success" :disabled="row.expired"
              @click="toggleStatus(row, 'ENABLED')"
            >启用</el-button>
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

    <!-- 新建 / 编辑方案（新建默认停用，手动启用后参与价格匹配） -->
    <el-dialog v-model="dialogVisible" :title="form.id ? '编辑定价方案' : '新建定价方案'" width="780px" :close-on-click-modal="false">
      <el-alert
        type="info" :closable="false" show-icon style="margin-bottom: 14px"
        :title="(form.id ? '命中规则：优先级大的优先 → 渠道精确 > 全部渠道 → 支付渠道精确 > 全部支付渠道 → 创建时间新的优先' : '新建方案默认为停用状态，保存后需手动启用才参与价格匹配') + '；各已接入渠道按「对应终端 + 全部用户 + 支付渠道」口径命中价自动同步到虚拟商品售价'"
      />
      <el-form label-width="100px">
        <el-row>
          <el-col :span="12">
            <el-form-item label="方案名称" required>
              <el-input v-model="form.name" placeholder="如：双11大促" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="优先级" required>
              <el-input-number v-model="form.priority" :min="0" :max="999" :controls="false" style="width: 120px" />
              <span class="dim" style="margin-left: 8px">0-999，数值越大命中优先级越高</span>
            </el-form-item>
          </el-col>
        </el-row>
        <el-row>
          <el-col :span="12">
            <el-form-item label="适用人群" required>
              <el-select v-model="form.audience" style="width: 100%">
                <el-option v-for="o in PLAN_AUDIENCE_OPTIONS" :key="o.value" :value="o.value" :label="o.label" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="适用渠道" required>
              <el-select v-model="form.channel" style="width: 100%">
                <el-option v-for="o in PLAN_CHANNEL_OPTIONS" :key="o.value" :value="o.value" :label="o.label" />
              </el-select>
              <div class="dim" style="width: 100%">仅作价格匹配条件，不能超出 SKU 的可售卖渠道范围</div>
            </el-form-item>
          </el-col>
        </el-row>
        <el-row>
          <el-col :span="12">
            <el-form-item label="支付渠道" required>
              <el-select v-model="form.payChannel" style="width: 100%">
                <el-option v-for="o in PLAN_PAY_CHANNEL_OPTIONS" :key="o.value" :value="o.value" :label="o.label" />
              </el-select>
              <div class="dim" style="width: 100%">仅作价格匹配条件：全部支付渠道，或指定支付渠道单独定价（如苹果支付）</div>
            </el-form-item>
          </el-col>
        </el-row>
        <el-row>
          <el-col :span="12">
            <el-form-item label="上线时间" required>
              <el-date-picker v-model="form.startAt" type="datetime" placeholder="上线时间" value-format="YYYY-MM-DD HH:mm:ss" style="width: 100%" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="长期有效">
              <el-switch v-model="form.isPermanent" />
            </el-form-item>
            <el-form-item v-if="!form.isPermanent" label="失效时间" required>
              <el-date-picker v-model="form.endAt" type="datetime" placeholder="失效时间" value-format="YYYY-MM-DD HH:mm:ss" style="width: 100%" />
            </el-form-item>
          </el-col>
        </el-row>

        <el-form-item label="定价 SKU" required>
          <div class="sku-picker" style="width: 100%; margin-bottom: 8px">
            <el-radio-group v-model="pickMode">
              <el-radio-button value="byProduct">按商品添加</el-radio-button>
              <el-radio-button value="byFilter">按条件圈选</el-radio-button>
            </el-radio-group>
          </div>

          <!-- 模式一：按商品添加（原有交互，商品少时逐个挑选） -->
          <template v-if="pickMode === 'byProduct'">
            <div class="sku-picker">
              <el-select v-model="pickerProductId" filterable placeholder="选择商品载入 SKU" style="width: 220px" @change="loadProductSkus">
                <el-option v-for="p in productOptions" :key="p.id" :value="p.id" :label="p.name" />
              </el-select>
              <el-button type="primary" plain style="margin-left: 8px" :disabled="!pendingSkus.length" @click="addPickedSkus">
                添加已选（{{ pendingSkus.length }}）
              </el-button>
              <el-button v-if="pendingSkus.length" link type="danger" style="margin-left: 8px" @click="clearPicked">清空已选</el-button>
            </div>
            <el-table
              v-if="pickerSkus.length" ref="pickerTable" :data="pickerSkus" size="small" style="margin-top: 8px"
              :row-class-name="({ row }) => (isSkuInList(row) ? 'sku-in-list' : '')"
              @selection-change="sel => (pickerSelected = sel)"
            >
              <el-table-column type="selection" width="40" :selectable="row => !isSkuInList(row)" />
              <el-table-column prop="productName" label="商品" min-width="140" />
              <el-table-column label="SKU" min-width="110">
                <template #default="{ row }">
                  {{ row.skuName }}
                  <el-tag v-if="isSkuInList(row)" size="small" type="info" style="margin-left: 4px">已在清单</el-tag>
                </template>
              </el-table-column>
              <el-table-column prop="areaText" label="景区" min-width="110" />
              <el-table-column label="卡类型" width="70">
                <template #default="{ row }">{{ CARD_TYPE_LABELS[row.cardType] || row.cardType }}</template>
              </el-table-column>
              <el-table-column label="可售卖渠道" min-width="130">
                <template #default="{ row }">{{ parsePlatforms(row.platforms).map(p => PLAN_CHANNEL_LABELS[p] || p).join('、') || '-' }}</template>
              </el-table-column>
            </el-table>
            <div v-if="pendingSkus.length" class="dim" style="margin-top: 6px">
              待添加 {{ pendingSkus.length }} 个 SKU（切换商品勾选会保留，已在清单中的自动跳过）
            </div>
          </template>

          <!-- 模式二：按条件圈选（商品多时按级别/卡类型/关键词一次圈选 SKU） -->
          <div v-else style="width: 100%">
            <div class="filter-row">
              <el-input v-model="skuFilter.keyword" placeholder="商品 / SKU / 景区名称" clearable style="width: 200px" @keyup.enter="searchSkus" />
              <el-select v-model="skuFilter.level" placeholder="景区级别" clearable style="width: 110px">
                <el-option v-for="o in SCENIC_LEVEL_OPTIONS" :key="o.value" :value="o.value" :label="o.label" />
              </el-select>
              <el-select v-model="skuFilter.cardType" placeholder="卡类型" clearable style="width: 100px">
                <el-option v-for="o in CARD_TYPE_OPTIONS" :key="o.value" :value="o.value" :label="o.label" />
              </el-select>
              <el-button type="primary" plain :loading="searchingSkus" @click="searchSkus">查询</el-button>
            </div>
            <el-table
              v-if="filterSkus.length" ref="filterTable" :data="filterSkus" size="small" max-height="300" style="margin-top: 8px"
              :row-class-name="({ row }) => (isSkuInList(row) ? 'sku-in-list' : '')"
              @selection-change="sel => (filterSelected = sel)"
            >
              <el-table-column type="selection" width="40" :selectable="row => !isSkuInList(row)" />
              <el-table-column prop="productName" label="商品" min-width="140" />
              <el-table-column label="SKU" min-width="110">
                <template #default="{ row }">
                  {{ row.skuName }}
                  <el-tag v-if="isSkuInList(row)" size="small" type="info" style="margin-left: 4px">已在清单</el-tag>
                </template>
              </el-table-column>
              <el-table-column prop="areaText" label="景区" min-width="110" />
              <el-table-column label="卡类型" width="70">
                <template #default="{ row }">{{ CARD_TYPE_LABELS[row.cardType] || row.cardType }}</template>
              </el-table-column>
              <el-table-column label="可售卖渠道" min-width="130">
                <template #default="{ row }">{{ parsePlatforms(row.platforms).map(p => PLAN_CHANNEL_LABELS[p] || p).join('、') || '-' }}</template>
              </el-table-column>
            </el-table>
            <div class="filter-row" style="margin-top: 8px">
              <el-button type="primary" plain :disabled="!filterSelected.length" :loading="addingFilter" @click="addFilterSkus">
                加入清单（{{ filterSelected.length }}）
              </el-button>
              <div v-if="filterSkus.length" class="dim">
                匹配 {{ filterTotal }} 个<template v-if="filterInListCount">（已在清单 {{ filterInListCount }} 个）</template>，已选 {{ filterSelected.length }} 个<template v-if="filterTruncated">（结果超过 500 已截断，请细化筛选条件）</template>；已配置过价格的 SKU 会预填，其余可用下方批量设置
              </div>
              <div v-else class="dim">输入条件查询匹配的 SKU，勾选后一次加入定价清单；不带条件查询则匹配全部</div>
            </div>
          </div>
        </el-form-item>

        <el-form-item v-if="form.items.length" label=" ">
          <div class="batch-bar">
            <span class="dim">批量设置：</span>
            <span class="dim">原价</span>
            <PriceInput v-model="batchOriginal" />
            <span class="dim" style="margin-left: 8px">售价</span>
            <PriceInput v-model="batchSale" />
            <el-button size="small" type="primary" plain style="margin-left: 12px" @click="applyBatchPrice(form.items)">应用到全部</el-button>
            <el-button size="small" :disabled="!itemSelected.length" @click="applyBatchPrice(itemSelected)">
              应用到选中（{{ itemSelected.length }}）
            </el-button>
            <el-button size="small" @click="clearItemPrices">清空价格</el-button>
          </div>
          <el-table
            :data="form.items" size="small" style="width: 100%; margin-top: 4px"
            @selection-change="sel => (itemSelected = sel)"
          >
            <el-table-column type="selection" width="40" />
            <el-table-column label="商品" min-width="140">
              <template #default="{ row }">{{ row.productName }}</template>
            </el-table-column>
            <el-table-column prop="skuName" label="SKU" min-width="90" />
            <el-table-column label="划线原价（元）" width="170">
              <template #default="{ row }">
                <PriceInput v-model="row.originalPrice" />
              </template>
            </el-table-column>
            <el-table-column label="售卖价（元）" width="170">
              <template #default="{ row }">
                <PriceInput v-model="row.salePrice" />
              </template>
            </el-table-column>
            <el-table-column label="操作" width="70">
              <template #default="{ $index }">
                <el-button link type="danger" @click="form.items.splice($index, 1)">移除</el-button>
              </template>
            </el-table-column>
          </el-table>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">保存</el-button>
      </template>
    </el-dialog>

    <!-- 命中测试 -->
    <el-dialog v-model="resolveVisible" title="定价命中测试" width="560px">
      <el-form label-width="100px">
        <el-form-item label="商品">
          <el-select v-model="resolve.productId" filterable style="width: 100%" @change="onResolveProductChange">
            <el-option v-for="p in productOptions" :key="p.id" :value="p.id" :label="p.name" />
          </el-select>
        </el-form-item>
        <el-form-item label="SKU">
          <el-select v-model="resolve.skuId" style="width: 100%">
            <el-option v-for="s in resolveSkus" :key="s.id" :value="s.id" :label="s.name" />
          </el-select>
        </el-form-item>
        <el-form-item label="渠道">
          <el-select v-model="resolve.channel" style="width: 100%">
            <el-option v-for="o in PLAN_CHANNEL_OPTIONS.filter(o => o.value !== 'ALL')" :key="o.value" :value="o.value" :label="o.label" />
          </el-select>
        </el-form-item>
        <el-form-item label="支付渠道">
          <el-select v-model="resolve.payChannel" style="width: 100%">
            <el-option v-for="o in PLAN_PAY_CHANNEL_OPTIONS" :key="o.value" :value="o.value" :label="o.label" />
          </el-select>
        </el-form-item>
        <el-form-item label="适用人群">
          <el-select v-model="resolve.audience" style="width: 100%">
            <el-option v-for="o in PLAN_AUDIENCE_OPTIONS" :key="o.value" :value="o.value" :label="o.label" />
          </el-select>
        </el-form-item>
        <el-form-item label=" ">
          <el-button type="primary" :loading="resolving" @click="runResolve">测试命中</el-button>
        </el-form-item>
      </el-form>
      <el-descriptions v-if="resolveResult" :column="1" border>
        <el-descriptions-item label="命中方案">{{ resolveResult.planName }}</el-descriptions-item>
        <el-descriptions-item label="优先级">{{ resolveResult.planPriority ?? '-' }}</el-descriptions-item>
        <el-descriptions-item label="售卖价">
          <span class="money">¥{{ ((resolveResult.salePrice ?? 0) / 100).toFixed(2) }}</span>
        </el-descriptions-item>
        <el-descriptions-item label="划线原价">¥{{ ((resolveResult.originalPrice || 0) / 100).toFixed(2) }}</el-descriptions-item>
      </el-descriptions>
    </el-dialog>

    <!-- 绑定 SKU 明细（列表「查看全部」） -->
    <el-dialog v-model="skuListVisible" :title="`绑定 SKU：${skuListPlanName}`" width="720px">
      <el-input
        v-model="skuListKeyword" placeholder="搜索商品 / SKU 名称" clearable
        style="width: 260px; margin-bottom: 10px"
      />
      <el-table :data="filteredSkuList" size="small" max-height="480" empty-text="暂无数据">
        <el-table-column prop="productName" label="商品" min-width="180" />
        <el-table-column prop="skuName" label="SKU" min-width="110" />
        <el-table-column label="划线原价（元）" width="130">
          <template #default="{ row }">
            <span class="dim line-through">¥{{ (row.originalPrice / 100).toFixed(2) }}</span>
          </template>
        </el-table-column>
        <el-table-column label="售卖价（元）" width="130">
          <template #default="{ row }">
            <span class="money">¥{{ (row.salePrice / 100).toFixed(2) }}</span>
          </template>
        </el-table-column>
      </el-table>
      <div class="dim" style="margin-top: 8px">共 {{ filteredSkuList.length }} / {{ skuListItems.length }} 个 SKU</div>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, reactive, ref } from 'vue';
import { ElMessage, ElMessageBox, ElNotification } from 'element-plus';
import { pricingApi, productApi } from '../../api';
import {
  PLAN_AUDIENCE_OPTIONS, PLAN_AUDIENCE_LABELS, PLAN_CHANNEL_OPTIONS, PLAN_CHANNEL_LABELS,
  PLAN_PAY_CHANNEL_OPTIONS, PLAN_PAY_CHANNEL_LABELS, PAY_CHANNEL_OPTIONS,
  PLAN_STATUS_OPTIONS, PLAN_STATUS_LABELS, PAGE_SIZE,
  SCENIC_LEVEL_OPTIONS, SCENIC_LEVEL_LABELS, CARD_TYPE_OPTIONS, CARD_TYPE_LABELS,
} from '../../constants';
import PriceInput from '../../components/PriceInput.vue';

const loading = ref(false);
const list = ref([]);
const total = ref(0);
const page = ref(1);
const query = reactive({ keyword: '', audience: '', channel: '', payChannel: '', status: '' });

const productOptions = ref([]);

const dialogVisible = ref(false);
const saving = ref(false);
const form = reactive({
  id: null, name: '', priority: 0, audience: 'ALL', channel: 'ALL', payChannel: 'ALL',
  startAt: null, endAt: null, isPermanent: false, items: [],
});
const pickerProductId = ref('');
const pickerSkus = ref([]);
const pickerSelected = ref([]);
const pickerTable = ref(null);
// 跨商品累积勾选：切换商品不清空，添加时统一并入定价清单
const pickedSkus = ref([]); // [{ skuId, skuName, productId, productName }]

// SKU 添加模式：byProduct 按商品（原有）/ byFilter 按条件圈选
const pickMode = ref('byProduct');
const skuFilter = reactive({ keyword: '', level: '', cardType: '' });
const searchingSkus = ref(false);
const addingFilter = ref(false);
const filterSkus = ref([]);
const filterSelected = ref([]);
const filterTotal = ref(0);
const filterTruncated = ref(false);
const filterTable = ref(null);
// 当前筛选结果中已加入定价清单的数量（>0 时在汇总行提示）
const filterInListCount = computed(() => filterSkus.value.filter(r => isSkuInList(r)).length);

// 待添加的 SKU = 累积勾选 ∪ 当前表格勾选（去重，去掉已在清单中的），按钮实时跟随
const pendingSkus = computed(() => {
  const cur = pickerSelected.value.map(s => ({
    skuId: s.id, skuName: s.name, productId: pickerProductId.value || null,
    productName: (productOptions.value.find(p => p.id === pickerProductId.value) || {}).name || '',
  }));
  const map = new Map();
  [...pickedSkus.value, ...cur].forEach(p => {
    if (!map.has(p.skuId)) map.set(p.skuId, p);
  });
  return [...map.values()].filter(p => !form.items.some(it => it.skuId === p.skuId));
});

// 定价清单批量填价
const batchOriginal = ref(null);
const batchSale = ref(null);
const itemSelected = ref([]);

const resolveVisible = ref(false);
const resolving = ref(false);
const resolve = reactive({ productId: '', skuId: '', channel: 'MINI_PROGRAM', audience: 'ALL', payChannel: 'ALL' });
const resolveSkus = ref([]);
const resolveResult = ref(null);

// 绑定 SKU 明细弹窗（列表「查看全部」）
const skuListVisible = ref(false);
const skuListPlanName = ref('');
const skuListItems = ref([]);
const skuListKeyword = ref('');
const filteredSkuList = computed(() => {
  const kw = skuListKeyword.value.trim();
  if (!kw) return skuListItems.value;
  return skuListItems.value.filter(it => `${it.productName} ${it.skuName}`.includes(kw));
});

function openSkuList(row) {
  skuListPlanName.value = row.name;
  skuListItems.value = row.items || [];
  skuListKeyword.value = '';
  skuListVisible.value = true;
}

onMounted(async () => {
  load();
  productOptions.value = await productApi.all('');
});

async function load() {
  loading.value = true;
  try {
    const data = await pricingApi.list({
      page: page.value, pageSize: PAGE_SIZE,
      keyword: query.keyword || '', audience: query.audience || '', channel: query.channel || '',
      payChannel: query.payChannel || '', status: query.status || '',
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
  query.keyword = '';
  query.audience = '';
  query.channel = '';
  query.payChannel = '';
  query.status = '';
  search();
}

function parsePlatforms(p) {
  if (!p) return [];
  return Array.isArray(p) ? p : (JSON.parse(p) || []);
}

function openDialog(row) {
  form.id = null;
  form.name = '';
  form.priority = 0;
  form.audience = 'ALL';
  form.channel = 'ALL';
  form.payChannel = 'ALL';
  form.startAt = null;
  form.endAt = null;
  form.isPermanent = false;
  form.items = [];
  pickerProductId.value = '';
  pickerSkus.value = [];
  pickerSelected.value = [];
  pickedSkus.value = [];
  pickMode.value = 'byProduct';
  skuFilter.keyword = '';
  skuFilter.level = '';
  skuFilter.cardType = '';
  filterSkus.value = [];
  filterSelected.value = [];
  filterTotal.value = 0;
  filterTruncated.value = false;
  batchOriginal.value = null;
  batchSale.value = null;
  itemSelected.value = [];
  if (row) {
    form.id = row.id;
    form.name = row.name;
    form.priority = row.priority ?? 0;
    form.audience = row.audience || 'ALL';
    form.channel = row.channel;
    form.payChannel = row.pay_channel || 'ALL';
    form.startAt = row.start_at;
    form.endAt = row.end_at || null;
    form.isPermanent = !row.end_at;
    form.items = row.items.map(it => ({ ...it }));
  }
  dialogVisible.value = true;
}

// 切换商品前，把当前商品的表格勾选并入累积（当前商品以表格勾选为准覆盖）
function commitCurrentSelection() {
  const pid = pickerProductId.value;
  if (!pid) return;
  const others = pickedSkus.value.filter(p => p.productId !== pid);
  const cur = pickerSelected.value
    .filter(s => !others.some(p => p.skuId === s.id))
    .map(s => ({
      skuId: s.id, skuName: s.name, productId: pid,
      productName: (productOptions.value.find(p => p.id === pid) || {}).name || '',
    }));
  pickedSkus.value = [...others, ...cur];
}

async function loadProductSkus(productId) {
  commitCurrentSelection();
  if (!productId) { pickerSkus.value = []; return; }
  const p = await productApi.detail(productId);
  // 与「按条件圈选」结果行结构对齐（商品 / SKU / 景区 / 卡类型 / 渠道 统一展示）
  const areaText = p.scenic_area_name
    ? `${p.scenic_area_name}${p.scenic_level ? `（${SCENIC_LEVEL_LABELS[p.scenic_level] || p.scenic_level}）` : ''}`
    : '通用卡';
  pickerSkus.value = (p.skus || []).map(s => ({
    ...s,
    skuId: s.id,
    skuName: s.name,
    productName: p.name,
    cardType: s.card_type,
    areaText,
  }));
}

// 是否已在定价清单中（两种添加模式的表格共用：禁用勾选 + 灰显 + 「已在清单」标记）
function isSkuInList(row) {
  return form.items.some(it => it.skuId === row.skuId);
}

function clearPicked() {
  pickedSkus.value = [];
  if (pickerTable.value) pickerSkus.value.forEach(s => pickerTable.value.toggleRowSelection(s, false));
}

async function addPickedSkus() {
  commitCurrentSelection(); // 未切换商品直接点添加时，先把当前勾选并入
  if (!pickedSkus.value.length) return ElMessage.warning('请先勾选要定价的 SKU');
  const toAdd = pickedSkus.value.filter(p => !form.items.some(it => it.skuId === p.skuId));
  if (!toAdd.length) return ElMessage.warning('勾选的 SKU 均已在定价清单中');
  for (const p of toAdd) {
    form.items.push({
      skuId: p.skuId, skuName: p.skuName, productName: p.productName,
      originalPrice: null, salePrice: null,
    });
  }
  await showBoundWarnings(toAdd);
  clearPicked();
}

// 冲突提示（两种添加模式共用，批量一次查询）：SKU 已绑定其他启用方案（不阻止保存）
async function showBoundWarnings(toAdd) {
  const boundMap = await pricingApi.skuBoundBatch(toAdd.map(p => p.skuId), form.id || null);
  const conflicts = Object.entries(boundMap || {});
  if (!conflicts.length) return;
  ElNotification.warning({
    title: '优先级冲突提醒',
    message: conflicts.map(([skuId, names]) => {
      const it = toAdd.find(p => p.skuId === Number(skuId));
      return `SKU「${it ? it.skuName : `#${skuId}`}」已绑定启用中的方案：${names.join('、')}`;
    }).join('；') + '，将按命中规则（优先级 > 渠道精确 > 创建时间）取价',
    duration: 6000,
  });
}

// 按条件圈选：查询后默认全选，加入时跳过已在清单中的 SKU
async function searchSkus() {
  searchingSkus.value = true;
  try {
    const data = await productApi.searchSkus({
      keyword: skuFilter.keyword.trim(),
      level: skuFilter.level || '',
      cardType: skuFilter.cardType || '',
    });
    filterSkus.value = (data.list || []).map(r => ({
      ...r,
      areaText: r.scenicAreaName
        ? `${r.scenicAreaName}${r.level ? `（${SCENIC_LEVEL_LABELS[r.level] || r.level}）` : ''}`
        : '通用卡',
    }));
    filterTotal.value = data.total || 0;
    filterTruncated.value = !!data.truncated;
    filterSelected.value = [];
    await nextTick();
    // 默认全选未加入清单的行（已在清单的行勾选框已禁用，保持不选）
    filterSkus.value.forEach(r => {
      if (!isSkuInList(r) && filterTable.value) filterTable.value.toggleRowSelection(r, true);
    });
  } finally {
    searchingSkus.value = false;
  }
}

async function addFilterSkus() {
  const rows = filterSelected.value;
  if (!rows.length) return ElMessage.warning('请先勾选要定价的 SKU');
  const toAdd = rows.filter(r => !form.items.some(it => it.skuId === r.skuId));
  const skipped = rows.length - toAdd.length;
  if (!toAdd.length) return ElMessage.warning('勾选的 SKU 均已在定价清单中');
  addingFilter.value = true;
  try {
    for (const r of toAdd) {
      form.items.push({
        skuId: r.skuId, skuName: r.skuName, productName: r.productName,
        // SKU 侧配置过价格则预填（划线原价/基础售价），未配置留空走批量设置
        originalPrice: r.originalPrice || null,
        salePrice: r.basePrice || null,
      });
    }
    await showBoundWarnings(toAdd);
    ElMessage.success(`已加入 ${toAdd.length} 个 SKU${skipped ? `，跳过已在清单中的 ${skipped} 个` : ''}`);
    // 加入后清掉这些行的勾选（其勾选框已禁用），避免出现「禁用但选中」的歧义
    await nextTick();
    filterSkus.value.forEach(r => {
      if (isSkuInList(r) && filterTable.value) filterTable.value.toggleRowSelection(r, false);
    });
  } finally {
    addingFilter.value = false;
  }
}

// 批量填价：只覆盖已填的一侧（原价/售价），另一侧保留原值；应用后仍可逐行单独修改
function applyBatchPrice(rows) {
  if (batchOriginal.value == null && batchSale.value == null) return ElMessage.warning('请先填写批量设置的原价或售价');
  if (!rows || !rows.length) return ElMessage.warning('没有可应用的 SKU 行');
  rows.forEach(r => {
    if (batchOriginal.value != null) r.originalPrice = batchOriginal.value;
    if (batchSale.value != null) r.salePrice = batchSale.value;
  });
  ElMessage.success(`已批量应用到 ${rows.length} 行`);
}

function clearItemPrices() {
  form.items.forEach(r => { r.originalPrice = null; r.salePrice = null; });
  ElMessage.success('已清空价格，可重新批量设置或逐行填写');
}

async function save() {
  if (!form.name) return ElMessage.warning('请输入方案名称');
  if (!form.startAt) return ElMessage.warning('请选择上线时间');
  if (!form.isPermanent && !form.endAt) return ElMessage.warning('请选择失效时间，或勾选长期有效');
  if (!form.items.length) return ElMessage.warning('请添加要定价的 SKU');
  for (const it of form.items) {
    if (it.originalPrice == null || it.salePrice == null) return ElMessage.warning('请填写完整的划线原价和售卖价');
    if (it.salePrice > it.originalPrice) return ElMessage.warning(`SKU「${it.skuName}」售卖价不能高于划线原价`);
  }
  const body = {
    name: form.name, priority: form.priority ?? 0, audience: form.audience, channel: form.channel,
    payChannel: form.payChannel || 'ALL',
    startAt: form.startAt, endAt: form.isPermanent ? null : form.endAt,
    items: form.items.map(it => ({ skuId: it.skuId, originalPrice: it.originalPrice, salePrice: it.salePrice })),
  };
  saving.value = true;
  try {
    const data = form.id ? await pricingApi.update(form.id, body) : await pricingApi.create(body);
    // 保存后统一提示冲突（后端返回 warnings，不阻止保存）
    (data.warnings || []).forEach(w => {
      ElNotification.warning({
        title: '优先级冲突提醒',
        message: `SKU「${w.skuName}」同时处于启用方案：${w.planNames.join('、')}，将按命中规则取价`,
        duration: 6000,
      });
    });
    ElMessage.success(form.id ? '已保存' : '已创建（默认停用，启用后参与价格匹配）');
    dialogVisible.value = false;
    load();
  } finally {
    saving.value = false;
  }
}

async function toggleStatus(row, status) {
  await pricingApi.setStatus(row.id, status);
  ElMessage.success(status === 'ENABLED' ? '已启用，参与价格匹配' : '已停用');
  load();
}

async function remove(row) {
  try {
    await ElMessageBox.confirm(`确定删除方案「${row.name}」？删除后其 SKU 定价立即失效。`, '删除确认', { type: 'warning' });
  } catch (e) { return; }
  await pricingApi.remove(row.id);
  ElMessage.success('已删除');
  if (list.value.length === 1 && page.value > 1) page.value -= 1;
  load();
}

async function onResolveProductChange(productId) {
  resolve.skuId = '';
  resolveResult.value = null;
  if (!productId) { resolveSkus.value = []; return; }
  const p = await productApi.detail(productId);
  resolveSkus.value = p.skus || [];
}

async function runResolve() {
  if (!resolve.skuId) return ElMessage.warning('请选择 SKU');
  resolving.value = true;
  try {
    resolveResult.value = await pricingApi.resolve(resolve.skuId, resolve.channel, resolve.audience, resolve.payChannel);
  } finally {
    resolving.value = false;
  }
}
</script>

<style scoped>
.name { font-weight: 600; display: flex; align-items: center; gap: 6px; }
.dim { color: #909399; font-size: 12px; }
.sku-item { display: flex; gap: 10px; align-items: center; line-height: 22px; }
.line-through { text-decoration: line-through; }
.sku-picker { display: flex; align-items: center; }
.filter-row { display: flex; align-items: center; gap: 8px; width: 100%; flex-wrap: wrap; margin-bottom: 4px; }
/* 已加入定价清单的 SKU 行：灰显（行元素由 el-table 内部渲染，需 :deep 穿透） */
:deep(.sku-in-list) { color: #c0c4cc; }
.batch-bar { display: flex; align-items: center; gap: 6px; width: 100%; flex-wrap: wrap; margin-bottom: 4px; }
</style>
