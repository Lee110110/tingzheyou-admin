<template>
  <el-dialog
    :model-value="modelValue" title="批量创建商品" width="860px" :close-on-click-modal="false"
    @update:model-value="v => emit('update:modelValue', v)" @open="init"
  >
    <el-alert
      type="info" :closable="false" show-icon style="margin-bottom: 14px"
      title="以现有商品为模板，为每个目标景区各生成一个专属商品：勾选要复制的 SKU（默认全选），「指定景区」权益范围平移到目标景区，「按级别」范围原样保留，价格置 0（在定价方案里配置）"
    />

    <!-- 创建结果（提交后替换表单展示） -->
    <template v-if="result">
      <div class="result-bar">
        <el-tag type="success" size="large">成功 {{ result.created.length }}</el-tag>
        <el-tag v-if="result.skipped.length" type="warning" size="large">跳过 {{ result.skipped.length }}</el-tag>
        <el-tag v-if="result.failed.length" type="danger" size="large">失败 {{ result.failed.length }}</el-tag>
      </div>
      <el-table v-if="result.created.length" :data="result.created" size="small" max-height="180" style="margin-bottom: 10px">
        <el-table-column label="已创建">
          <template #default="{ row }">
            {{ row.name }} <span class="dim">（{{ row.scenicAreaName }}）</span>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="90">
          <template #default>已{{ autoOn ? '上架' : '下架' }}</template>
        </el-table-column>
      </el-table>
      <el-table v-if="result.skipped.length" :data="result.skipped" size="small" max-height="140" style="margin-bottom: 10px">
        <el-table-column label="跳过">
          <template #default="{ row }">
            {{ row.name || row.scenicAreaName }} <span class="dim">（{{ row.reason }}）</span>
          </template>
        </el-table-column>
      </el-table>
      <el-table v-if="result.failed.length" :data="result.failed" size="small" max-height="140">
        <el-table-column label="失败">
          <template #default="{ row }">
            {{ row.scenicAreaName }} <span class="dim">（{{ row.reason }}）</span>
          </template>
        </el-table-column>
      </el-table>
    </template>

    <!-- 创建表单 -->
    <el-form v-else label-width="90px">
      <el-form-item label="模板商品" required>
        <div class="row">
          <el-select
            v-model="templateId" filterable remote :remote-method="searchProducts" :loading="productSearchLoading"
            placeholder="搜索选择商品作为模板" style="width: 320px" @change="loadTemplate"
          >
            <el-option v-for="p in productOptions" :key="p.id" :value="p.id" :label="p.name" />
          </el-select>
          <span v-if="templateDetail" class="dim">
            共 {{ templateDetail.skus.length }} 个 SKU · {{ templateDetail.scenic_area_name || '全国通用' }}
            <template v-if="templateDetail.skus.length">，已选 {{ selectedSkus.length }} 个</template>
          </span>
        </div>
        <el-table
          v-if="templateDetail && templateDetail.skus.length" ref="skuTable" :data="templateDetail.skus"
          size="small" max-height="200" style="width: 100%; margin-top: 8px"
          @selection-change="sel => (selectedSkus = sel)"
        >
          <el-table-column type="selection" width="40" />
          <el-table-column prop="name" label="SKU" width="100" />
          <el-table-column label="卡类型" width="70">
            <template #default="{ row }">{{ CARD_TYPE_LABELS[row.card_type] || row.card_type }}</template>
          </el-table-column>
          <el-table-column label="权益范围" min-width="170">
            <template #default="{ row }">
              {{ row.scope_type === 'SCENIC'
                ? '指定景区（生成时平移到目标景区）'
                : `按级别：${parseJson(row.scope_levels).join('、') || '-'}（原样保留）` }}
            </template>
          </el-table-column>
          <el-table-column label="可售卖渠道" min-width="130">
            <template #default="{ row }">{{ parseJson(row.platforms).map(p => PLAN_CHANNEL_LABELS[p] || p).join('、') || '-' }}</template>
          </el-table-column>
        </el-table>
        <div v-if="templateDetail && !templateDetail.skus.length" class="dim" style="width: 100%; color: #e6a23c">该商品没有 SKU，无法作为模板</div>
        <div v-if="templateDetail && templateDetail.skus.length" class="dim" style="width: 100%">只复制勾选的 SKU 到每个目标景区，切换模板后重新默认全选</div>
      </el-form-item>

      <el-form-item label="目标景区" required>
        <div class="row">
          <el-input v-model="areaKeyword" placeholder="景区名称过滤" clearable style="width: 180px" />
          <el-select v-model="areaLevelFilter" placeholder="级别" clearable style="width: 100px">
            <el-option v-for="o in SCENIC_LEVEL_OPTIONS" :key="o.value" :value="o.value" :label="o.label" />
          </el-select>
          <span class="dim">已选 {{ selectedAreas.length }} 个，可多选</span>
        </div>
        <el-table
          ref="areaTable" :data="filteredAreas" size="small" max-height="260" style="width: 100%; margin-top: 8px"
          @selection-change="sel => (selectedAreas = sel)"
        >
          <el-table-column type="selection" width="40" />
          <el-table-column prop="name" label="景区" min-width="150" />
          <el-table-column label="级别" width="70">
            <template #default="{ row }">{{ SCENIC_LEVEL_LABELS[row.level] || row.level }}</template>
          </el-table-column>
          <el-table-column label="已有商品" width="110">
            <template #default="{ row }">
              <el-tag v-if="productCountByArea[row.id]" type="warning" size="small">{{ productCountByArea[row.id] }} 个</el-tag>
              <span v-else class="dim">0</span>
            </template>
          </el-table-column>
          <el-table-column prop="address" label="地点" min-width="130" show-overflow-tooltip />
        </el-table>
        <div class="dim" style="width: 100%">「已有商品」仅提示防重，不阻止创建；同名商品会自动跳过</div>
      </el-form-item>

      <el-form-item label="名称模板" required>
        <div class="row">
          <el-input v-model="nameTemplate" placeholder="如：{景区名}讲解卡" style="width: 320px" />
          <el-button size="small" @click="insertPlaceholder">插入 {景区名}</el-button>
          <span class="dim">名称里 {景区名} 的位置会替换为每个景区的名字</span>
        </div>
        <div v-if="templateMissingPh" class="err-hint">
          名称模板必须包含 {景区名} 占位符（半角大括号），点「插入 {景区名}」补充
        </div>
        <div v-if="previewNames.length" class="dim" style="width: 100%">
          预览：{{ previewNames.slice(0, 3).join('、') }}<template v-if="previewNames.length > 3"> 等 {{ previewNames.length }} 个</template>
        </div>
      </el-form-item>

      <el-form-item label="复制内容">
        <div class="row">
          <el-checkbox v-model="copy.subtitle" :disabled="!templateHas.subtitle" :title="templateHas.subtitle ? '' : '模板商品没有副标题'">副标题</el-checkbox>
          <el-checkbox v-model="copy.images" :disabled="!templateHas.images" :title="templateHas.images ? '' : '模板商品没有详情图'">详情图</el-checkbox>
          <el-checkbox v-model="copy.notice" :disabled="!templateHas.notice" :title="templateHas.notice ? '' : '模板商品没有购买须知'">购买须知</el-checkbox>
          <el-checkbox v-model="copy.agreement" :disabled="!templateHas.agreement" :title="templateHas.agreement ? '' : '模板商品没有协议文本'">协议</el-checkbox>
          <el-checkbox v-model="copy.description" :disabled="!templateHas.description" :title="templateHas.description ? '' : '模板 SKU 均无卡介绍'">卡介绍</el-checkbox>
        </div>
        <div class="dim" style="width: 100%">
          前四项为商品维度信息，卡介绍为勾选的模板 SKU 维度信息；灰色 = 模板无此内容、无从复制（勾选状态随模板自动同步，模板有的项默认勾选）
        </div>
      </el-form-item>

      <el-form-item label="上架状态">
        <el-switch v-model="autoOn" active-text="创建后直接上架" inactive-text="默认下架（抽查后再上架）" />
      </el-form-item>
    </el-form>

    <template #footer>
      <template v-if="result">
        <el-button @click="again">继续创建</el-button>
        <el-button type="primary" @click="finish">完成</el-button>
      </template>
      <template v-else>
        <el-button @click="emit('update:modelValue', false)">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submit">创建 {{ selectedAreas.length }} 个商品</el-button>
      </template>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, nextTick, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { productApi, scenicApi } from '../../api';
import {
  CARD_TYPE_LABELS, PLAN_CHANNEL_LABELS, SCENIC_LEVEL_OPTIONS, SCENIC_LEVEL_LABELS,
} from '../../constants';

const props = defineProps({ modelValue: Boolean });
const emit = defineEmits(['update:modelValue', 'done']);

const productOptions = ref([]);
const productSearchLoading = ref(false);
const templateId = ref('');
const templateDetail = ref(null); // 模板详情（含 skus）
const selectedSkus = ref([]); // 勾选要复制的模板 SKU（默认全选）
const skuTable = ref(null);

const areas = ref([]);
const areaKeyword = ref('');
const areaLevelFilter = ref('');
const selectedAreas = ref([]);
const areaTable = ref(null);
const productCountByArea = ref({});

const nameTemplate = ref('{景区名}');
const copy = reactive({ subtitle: true, images: true, notice: true, agreement: true, description: true });
const autoOn = ref(false);
const submitting = ref(false);
const result = ref(null);

const filteredAreas = computed(() => {
  const kw = areaKeyword.value.trim();
  return areas.value.filter(a =>
    (!kw || a.name.includes(kw)) && (!areaLevelFilter.value || a.level === areaLevelFilter.value)
  );
});
const templateHas = computed(() => ({
  subtitle: !!(templateDetail.value && templateDetail.value.subtitle),
  images: !!(templateDetail.value && parseJson(templateDetail.value.detail_images).length),
  notice: !!(templateDetail.value && templateDetail.value.purchase_notice),
  agreement: !!(templateDetail.value && templateDetail.value.agreement),
  // 卡介绍：勾选的模板 SKU 中任意一个有介绍即可复制
  description: !!(templateDetail.value && (templateDetail.value.skus || []).some(s => s.description)),
}));
const previewNames = computed(() =>
  selectedAreas.value.map(a => nameTemplate.value.split('{景区名}').join(a.name))
);
const templateMissingPh = computed(() => !nameTemplate.value.includes('{景区名}'));

function insertPlaceholder() {
  if (!templateMissingPh.value) return ElMessage.info('名称模板已包含 {景区名} 占位符');
  nameTemplate.value = `${nameTemplate.value}{景区名}`;
}

function parseJson(v) {
  if (!v) return [];
  return Array.isArray(v) ? v : safeParse(v);
}
function safeParse(v) {
  try { return JSON.parse(v) || []; } catch (e) { return []; }
}

// 分页拉全量（后端单页上限 100）：景区表 / 商品计数 都需要完整数据
async function fetchAllAreas() {
  const all = [];
  for (let p = 1; p <= 50; p += 1) {
    const data = await scenicApi.areas({ page: p, pageSize: 100 });
    all.push(...(data.list || []));
    if (all.length >= data.total || !data.list.length) break;
  }
  return all;
}
async function fetchAllProducts() {
  const all = [];
  for (let p = 1; p <= 50; p += 1) {
    const data = await productApi.list({ page: p, pageSize: 100 });
    all.push(...(data.list || []));
    if (all.length >= data.total || !data.list.length) break;
  }
  return all;
}

async function init() {
  result.value = null;
  templateId.value = '';
  templateDetail.value = null;
  selectedSkus.value = [];
  selectedAreas.value = [];
  nameTemplate.value = '{景区名}';
  Object.assign(copy, { subtitle: true, images: true, notice: true, agreement: true, description: true });
  autoOn.value = false;
  productSearchLoading.value = true;
  try {
    const [productOptionsRes, allAreas, allProducts] = await Promise.all([
      productApi.all(''),
      fetchAllAreas(),
      fetchAllProducts(),
    ]);
    productOptions.value = productOptionsRes;
    areas.value = allAreas;
    const count = {};
    allProducts.forEach(p => {
      if (p.scenic_area_id) count[p.scenic_area_id] = (count[p.scenic_area_id] || 0) + 1;
    });
    productCountByArea.value = count;
  } finally {
    productSearchLoading.value = false;
  }
}

async function searchProducts(keyword) {
  productSearchLoading.value = true;
  try {
    productOptions.value = await productApi.all(keyword || '');
  } finally {
    productSearchLoading.value = false;
  }
}

async function loadTemplate(pid) {
  selectedSkus.value = [];
  if (!pid) { templateDetail.value = null; return; }
  const p = await productApi.detail(pid);
  templateDetail.value = p;
  // 勾选项随模板实际内容同步：模板没有的自动取消勾选（配合置灰，避免「勾着但灰色」的歧义）
  copy.subtitle = !!p.subtitle;
  copy.images = parseJson(p.detail_images).length > 0;
  copy.notice = !!p.purchase_notice;
  copy.agreement = !!p.agreement;
  copy.description = (p.skus || []).some(s => s.description);
  // 默认全选模板 SKU（可按需取消勾选）
  await nextTick();
  (p.skus || []).forEach(s => skuTable.value && skuTable.value.toggleRowSelection(s, true));
}

async function submit() {
  if (!templateId.value || !templateDetail.value) return ElMessage.warning('请选择模板商品');
  if (!templateDetail.value.skus.length) return ElMessage.warning('该商品没有 SKU，无法作为模板');
  if (!selectedSkus.value.length) return ElMessage.warning('请勾选要复制的 SKU');
  if (!selectedAreas.value.length) return ElMessage.warning('请选择目标景区');
  if (templateMissingPh.value) return ElMessage.warning('名称模板必须包含 {景区名} 占位符，可点击「插入 {景区名}」补充');
  submitting.value = true;
  try {
    result.value = await productApi.batchCreate({
      templateId: templateId.value,
      scenicAreaIds: selectedAreas.value.map(a => a.id),
      skuIds: selectedSkus.value.map(s => s.id),
      nameTemplate: nameTemplate.value,
      copy: { ...copy },
      autoOn: autoOn.value,
    });
    ElMessage.success(`创建完成：成功 ${result.value.created.length} / 跳过 ${result.value.skipped.length} / 失败 ${result.value.failed.length}`);
  } finally {
    submitting.value = false;
  }
}

function again() {
  init();
}

function finish() {
  emit('update:modelValue', false);
  emit('done');
}
</script>

<style scoped>
.row { display: flex; align-items: center; gap: 12px; width: 100%; flex-wrap: wrap; }
.dim { color: #909399; font-size: 12px; }
.err-hint { width: 100%; color: #f56c6c; font-size: 12px; line-height: 1.4; }
.result-bar { display: flex; gap: 10px; margin-bottom: 12px; }
</style>
