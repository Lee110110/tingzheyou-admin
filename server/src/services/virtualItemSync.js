const { query, queryOne } = require('../config/db');
const pricing = require('./pricing');

/**
 * 虚拟商品同步服务 —— 平台 API 待验证，当前为本地模拟实现（结构按真实对接预留）。
 *
 * 模拟流程：
 *   1. 后台保存 SKU 虚拟商品配置（首次 / 调价 / 重试）→ 生成 pending_product_id（新道具ID）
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

const CHANNEL = 'WECHAT_VIRTUAL';
const SYNC_DELAY_SECONDS = 8;

// 模拟生成平台道具ID（真实对接时由平台返回）
function genItemId() {
  return 'wxv_' + Date.now().toString(36) + Math.floor(Math.random() * 9000 + 1000);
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

// 把定价方案给出的售价应用到某 SKU 的虚拟商品映射（无配置行则自动生成；价格未变化则不动）
// 返回是否产生了变更（新增 / 待生效售价变化）
async function applyPricingPrice(skuId, price, operatorName = 'system') {
  if (!price || price <= 0) return false;
  const row = await queryOne(
    'SELECT * FROM sku_pay_item WHERE sku_id = ? AND pay_channel = ?',
    [skuId, CHANNEL]
  );
  if (!row) {
    // 自动生成配置行并进入同步（首次）
    await query(
      `INSERT INTO sku_pay_item (sku_id, pay_channel, platform_product_id, price, currency, enabled,
         sync_status, pending_product_id, pending_price, sync_error, sync_started_at, updated_by)
       VALUES (?, ?, NULL, 0, 'CNY', 1, 'PENDING', ?, ?, NULL, NOW(), ?)`,
      [skuId, CHANNEL, genItemId(), price, operatorName]
    );
    return true;
  }
  if (row.sync_status === 'EFFECTIVE') {
    if (row.price === price) return false;
    // 调价：新道具ID重新发布；新道具生效前保持旧道具/旧售价
    await query(
      `UPDATE sku_pay_item SET sync_status='PENDING', pending_product_id=?, pending_price=?, sync_error=NULL,
         sync_started_at=NOW(), updated_by=? WHERE id=?`,
      [genItemId(), price, operatorName, row.id]
    );
    return true;
  }
  if (row.sync_status === 'PENDING') {
    if (row.pending_price === price && row.pending_product_id) return false;
    await query(
      `UPDATE sku_pay_item SET pending_product_id=?, pending_price=?, sync_error=NULL,
         sync_started_at=NOW(), updated_by=? WHERE id=?`,
      [genItemId(), price, operatorName, row.id]
    );
    return true;
  }
  // UNSET（待定价）/ FAILED：提交/重新提交同步
  await query(
    `UPDATE sku_pay_item SET sync_status='PENDING', pending_product_id=?, pending_price=?, sync_error=NULL,
       sync_started_at=NOW(), updated_by=? WHERE id=?`,
    [genItemId(), price, operatorName, row.id]
  );
  return true;
}

// 按定价方案（小程序 + 全部用户口径）的命中售价，自动更新虚拟商品售价并触发同步
async function syncPricesFromPricing(skuIds, operatorName = 'system') {
  let changed = 0;
  for (const skuId of skuIds) {
    try {
      const r = await pricing.resolvePrice(skuId, 'MINI_PROGRAM', 'ALL');
      // 无命中方案（回落到 SKU 基础价 0）时保持虚拟商品现有售价不变
      if (r.hit && r.salePrice > 0) {
        if (await applyPricingPrice(skuId, r.salePrice, operatorName)) changed += 1;
      }
    } catch (e) {
      console.error('[virtualItemSync] syncPricesFromPricing sku', skuId, e.message);
    }
  }
  return changed;
}

// 全量校验：定价方案时段生效/失效等时间原因导致的生效价变化，定时跟进
async function syncAllPricesFromPricing() {
  const rows = await query(
    `SELECT v.sku_id FROM sku_pay_item v
     JOIN product_sku s ON s.id = v.sku_id AND s.is_deleted = 0
     JOIN product p ON p.id = s.product_id AND p.is_deleted = 0
     WHERE v.pay_channel = ?`,
    [CHANNEL]
  );
  return syncPricesFromPricing(rows.map(r => r.sku_id), 'system');
}

module.exports = {
  genItemId, processPendingItems, applyPricingPrice,
  syncPricesFromPricing, syncAllPricesFromPricing,
  SYNC_DELAY_SECONDS, CHANNEL,
};