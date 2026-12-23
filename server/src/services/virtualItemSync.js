const { query, queryOne } = require('../config/db');
const pricing = require('./pricing');
const { VIRTUAL_ITEM_CHANNELS } = require('../utils/constants');

/**
 * 虚拟商品同步服务 —— 平台 API 待验证，当前为本地模拟实现（结构按真实对接预留）。
 *
 * 多支付平台扩展（渠道化）：
 *   - 渠道清单见 utils/constants.js VIRTUAL_ITEM_CHANNELS（ACTIVE 已接入 / RESERVED 预留）；
 *   - 映射表 sku_pay_item 按 (sku_id, pay_channel) 唯一：一个 SKU 可按渠道各存一行；
 *   - 定价联动/自动建行只处理 ACTIVE 渠道（当前仅 WECHAT_VIRTUAL）；后续渠道把 status
 *     改为 ACTIVE 并接入对应的同步实现即可复用同一套流程；
 *   - genItemId(channel) 按渠道生成平台商品ID前缀（模拟）；真实对接时按 pay_channel 分发
 *     到各自平台 API（微信虚拟支付道具管理 / App Store Connect / Google Play Developer API）。
 *
 * 模拟流程：
 *   1. 后台提交 SKU 虚拟商品配置（首次 / 调价 / 重试）→ 生成 pending_product_id（新道具ID）
 *      + pending_price，sync_status = PENDING（同步中），记录 sync_started_at。
 *   2. 定时任务 processPendingItems() 轮询：同步满 SYNC_DELAY_SECONDS 秒的 PENDING 记录视为
 *      平台已生效 → 把 pending_* 切换为 platform_product_id / price（生效），
 *      旧道具ID 写入 sku_pay_item_history（调价切换历史），sync_status = EFFECTIVE（已生效）。
 *   3. 真实对接时：替换 genItemId（平台返回的道具 ID）与 processPendingItems（调平台查询接口），
 *      并把失败场景置为 sync_status = FAILED + sync_error（支持重新同步）。
 *
 * 门店售价来源：虚拟商品售价以「定价管理」中 小程序 + 全部用户 口径的命中售价为准
 *   （syncPricesFromPricing / syncAllPricesFromPricing）：
 *   - 新增商品自动生成虚拟商品配置行（UNSET 待定价）；
 *   - 定价方案保存 / 启停 / 删除后自动带入或更新售价并触发同步（调价走新道具ID重新发布）；
 *   - 60 秒定时任务校验时段生效/失效导致的生效价漂移，自动跟进更新。
 */

const DEFAULT_CHANNEL = 'WECHAT_VIRTUAL';
const ACTIVE_CHANNEL_META = VIRTUAL_ITEM_CHANNELS.filter(c => c.status === 'ACTIVE');
const ACTIVE_CHANNELS = ACTIVE_CHANNEL_META.map(c => c.pay_channel);
const SYNC_DELAY_SECONDS = 8;

// 模拟生成平台商品ID（前缀区分渠道；真实对接时由平台返回）
const ITEM_ID_PREFIX = { WECHAT_VIRTUAL: 'wxv', APPLE_IAP: 'iap', GOOGLE_PLAY: 'gplay', HUAWEI_IAP: 'hwiap' };
function genItemId(channel = DEFAULT_CHANNEL) {
  const prefix = ITEM_ID_PREFIX[channel] || 'item';
  return prefix + '_' + Date.now().toString(36) + Math.floor(Math.random() * 9000 + 1000);
}

// 轮询同步结果：把到期的 PENDING 推进为 EFFECTIVE
async function processPendingItems() {
  const threshold = new Date(Date.now() - SYNC_DELAY_SECONDS * 1000);
  const rows = await query(
    `SELECT * FROM sku_pay_item
     WHERE sync_status = 'PENDING' AND pending_product_id IS NOT NULL
       AND sync_started_at IS NOT NULL AND sync_started_at <= ?`,
    [threshold]
  );
  let promoted = 0;
  for (const r of rows) {
    const newId = r.pending_product_id;
    const newPrice = r.pending_price != null ? r.pending_price : r.price;
    // 调价切换：保留旧道具 ID 映射
    if (r.platform_product_id && r.platform_product_id !== newId) {
      await query(
        `INSERT INTO sku_pay_item_history (sku_id, pay_channel, platform_product_id, price, new_product_id)
         VALUES (?,?,?,?,?)`,
        [r.sku_id, r.pay_channel, r.platform_product_id, r.price, newId]
      );
    }
    await query(
      `UPDATE sku_pay_item
       SET platform_product_id = ?, price = ?, sync_status = 'EFFECTIVE',
           pending_product_id = NULL, pending_price = NULL, sync_error = NULL, sync_started_at = NULL
       WHERE id = ? AND sync_status = 'PENDING'`,
      [newId, newPrice, r.id]
    );
    promoted += 1;
  }
  return promoted;
}

// 把定价方案给出的售价应用到某 SKU 在某渠道的虚拟商品映射（无配置行则自动生成；价格未变化则不动）
// 返回是否产生了变更（新增 / 待生效售价变化）
async function applyPricingPrice(skuId, price, channel = DEFAULT_CHANNEL, operatorName = 'system') {
  if (!price || price <= 0) return false;
  const row = await queryOne(
    'SELECT * FROM sku_pay_item WHERE sku_id = ? AND pay_channel = ?',
    [skuId, channel]
  );
  if (!row) {
    // 自动生成配置行并进入同步（首次）
    await query(
      `INSERT INTO sku_pay_item (sku_id, pay_channel, platform_product_id, price, currency, enabled,
         sync_status, pending_product_id, pending_price, sync_error, sync_started_at, updated_by)
       VALUES (?, ?, NULL, 0, 'CNY', 1, 'PENDING', ?, ?, NULL, NOW(), ?)`,
      [skuId, channel, genItemId(channel), price, operatorName]
    );
    return true;
  }
  if (row.sync_status === 'EFFECTIVE') {
    if (row.price === price) return false;
    // 调价：新道具ID重新发布；新道具生效前保持旧道具/旧售价
    await query(
      `UPDATE sku_pay_item SET sync_status='PENDING', pending_product_id=?, pending_price=?, sync_error=NULL,
         sync_started_at=NOW(), updated_by=? WHERE id=?`,
      [genItemId(channel), price, operatorName, row.id]
    );
    return true;
  }
  if (row.sync_status === 'PENDING') {
    if (row.pending_price === price && row.pending_product_id) return false;
    await query(
      `UPDATE sku_pay_item SET pending_product_id=?, pending_price=?, sync_error=NULL,
         sync_started_at=NOW(), updated_by=? WHERE id=?`,
      [genItemId(channel), price, operatorName, row.id]
    );
    return true;
  }
  // UNSET（待定价）/ FAILED：提交/重新提交同步
  await query(
    `UPDATE sku_pay_item SET sync_status='PENDING', pending_product_id=?, pending_price=?, sync_error=NULL,
       sync_started_at=NOW(), updated_by=? WHERE id=?`,
    [genItemId(channel), price, operatorName, row.id]
  );
  return true;
}

// 按定价方案自动更新虚拟商品售价并触发同步：
// 对每个 ACTIVE 渠道，以「该渠道对应终端 + 全部用户 + 该支付渠道」口径解析命中价
// （定价方案 pay_channel = ALL 或 = 该渠道；终端维度沿用渠道对应终端）
// 后续渠道接入（status 改 ACTIVE）后自动覆盖；无命中方案保持现有售价不变
async function syncPricesFromPricing(skuIds, operatorName = 'system') {
  let changed = 0;
  for (const skuId of skuIds) {
    try {
      for (const ch of ACTIVE_CHANNEL_META) {
        const terminal = ch.terminal || 'MINI_PROGRAM';
        const r = await pricing.resolvePrice(skuId, terminal, 'ALL', ch.pay_channel);
        // 无命中方案（回落到 SKU 基础价 0）时保持虚拟商品现有售价不变
        if (r.hit && r.salePrice > 0) {
          if (await applyPricingPrice(skuId, r.salePrice, ch.pay_channel, operatorName)) changed += 1;
        }
      }
    } catch (e) {
      console.error('[virtualItemSync] syncPricesFromPricing sku', skuId, e.message);
    }
  }
  return changed;
}

// 全量校验：定价方案时段生效/失效等时间原因导致的生效价变化，定时跟进（仅 ACTIVE 渠道）
async function syncAllPricesFromPricing() {
  if (!ACTIVE_CHANNELS.length) return 0;
  const rows = await query(
    `SELECT v.sku_id FROM sku_pay_item v
     JOIN product_sku s ON s.id = v.sku_id AND s.is_deleted = 0
     JOIN product p ON p.id = s.product_id AND p.is_deleted = 0
     WHERE v.pay_channel IN (?)`,
    [ACTIVE_CHANNELS]
  );
  return syncPricesFromPricing([...new Set(rows.map(r => r.sku_id))], 'system');
}

module.exports = {
  genItemId, processPendingItems, applyPricingPrice,
  syncPricesFromPricing, syncAllPricesFromPricing,
  SYNC_DELAY_SECONDS, DEFAULT_CHANNEL, ACTIVE_CHANNELS,
  CHANNEL: DEFAULT_CHANNEL,
};