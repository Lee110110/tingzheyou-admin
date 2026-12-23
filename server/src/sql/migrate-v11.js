/**
 * 增量迁移 v11（2026-12-23）：SKU ↔ 平台虚拟商品映射（支付改造 Phase 2 管理端）。
 * - 新建 sku_pay_item：SKU 维度的平台商品关联（支付渠道 / 道具ID / 售价 / 上下架 / 同步状态 / 调价待生效信息）
 * - 新建 sku_pay_item_history：调价切换时保留的旧道具 ID 映射
 * 幂等：表已存在则跳过。
 * 用法：node src/sql/migrate-v11.js
 */
require('dotenv').config();
const mysql = require('mysql2/promise');

async function main() {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASS || '',
    database: process.env.DB_NAME || 'tingzheyou_admin',
    charset: 'utf8mb4',
    multipleStatements: true,
  });

  await conn.query(`
    CREATE TABLE IF NOT EXISTS sku_pay_item (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      sku_id INT UNSIGNED NOT NULL,
      pay_channel VARCHAR(30) NOT NULL DEFAULT 'WECHAT_VIRTUAL' COMMENT '支付渠道：本期 WECHAT_VIRTUAL（预留 APPLE_IAP/GOOGLE_PLAY 等）',
      platform_product_id VARCHAR(100) NULL COMMENT '平台已生效商品ID（如微信虚拟支付道具ID）',
      price INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '已生效售价（分）',
      currency VARCHAR(10) NOT NULL DEFAULT 'CNY' COMMENT '币种（预留）',
      enabled TINYINT NOT NULL DEFAULT 1 COMMENT '上下架：1启用 0停用',
      sync_status VARCHAR(20) NOT NULL DEFAULT 'PENDING' COMMENT 'PENDING同步中/EFFECTIVE已生效/FAILED同步失败',
      pending_product_id VARCHAR(100) NULL COMMENT '新建/调价中的新道具ID（生效后切换为 platform_product_id）',
      pending_price INT UNSIGNED NULL COMMENT '同步中的新售价（分）',
      sync_error VARCHAR(500) NULL COMMENT '同步失败原因',
      sync_started_at DATETIME NULL COMMENT '本次同步开始时间（轮询同步结果的判断依据）',
      updated_by VARCHAR(50) NOT NULL DEFAULT '',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uk_sku_channel (sku_id, pay_channel),
      KEY idx_sync_status (sync_status)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='SKU ↔ 平台虚拟商品映射'
  `);
  console.log('[migrate-v11] sku_pay_item 表已就绪');

  await conn.query(`
    CREATE TABLE IF NOT EXISTS sku_pay_item_history (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      sku_id INT UNSIGNED NOT NULL,
      pay_channel VARCHAR(30) NOT NULL,
      platform_product_id VARCHAR(100) NOT NULL COMMENT '被替换的旧道具ID',
      price INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '旧道具售价（分）',
      new_product_id VARCHAR(100) NULL COMMENT '替换后的新道具ID',
      replaced_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      KEY idx_sku (sku_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='平台虚拟商品旧道具ID映射（调价切换历史）'
  `);
  console.log('[migrate-v11] sku_pay_item_history 表已就绪');

  await conn.end();
  console.log('[migrate-v11] 迁移完成。');
}

main().catch(e => {
  console.error('[migrate-v11] 失败：', e.message);
  process.exit(1);
});