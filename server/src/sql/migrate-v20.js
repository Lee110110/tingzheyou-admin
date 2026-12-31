/**
 * 增量迁移 v20（2026-12-31）：收支概览。
 * - 新建 order_commission_snapshot：订单佣金快照（分佣后台 guide-hub 佣金结果的只读缓存；运营后台不计算佣金）
 * - 新增菜单 id=16「收支概览」（/finance，perm_code=finance，图标 TrendCharts，排序 14），仅授予内置管理员角色（role_id=1）
 * 幂等：表已存在则跳过；菜单/角色菜单 INSERT IGNORE。
 * 用法：node src/sql/migrate-v20.js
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
    CREATE TABLE IF NOT EXISTS order_commission_snapshot (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      order_id BIGINT UNSIGNED NOT NULL COMMENT '系统订单ID',
      order_no VARCHAR(32) NOT NULL COMMENT '订单号',
      status VARCHAR(20) NOT NULL DEFAULT 'NONE' COMMENT '订单级佣金状态：NONE/PENDING/SETTLING/SETTLED/FAILED/FROZEN/REVOKED/OFFSET',
      commission_total INT NOT NULL DEFAULT 0 COMMENT '应付佣金（分；不含已撤销）',
      commission_paid INT NOT NULL DEFAULT 0 COMMENT '已分账佣金（分）',
      detail JSON NULL COMMENT '佣金明细（L1/L2；受益人编号脱敏）',
      synced_at DATETIME NULL COMMENT '最近同步时间',
      sync_error VARCHAR(300) NOT NULL DEFAULT '' COMMENT '最近同步失败原因',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uk_order (order_id),
      KEY idx_order_no (order_no),
      KEY idx_status (status)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='订单佣金快照（分佣后台只读缓存）'
  `);
  console.log('[migrate-v20] order_commission_snapshot 表已就绪');

  const [menuRows] = await conn.query('SELECT id FROM menu WHERE id = 16 OR perm_code = ?', ['finance']);
  if (menuRows.length === 0) {
    await conn.query(
      "INSERT INTO menu (id, parent_id, title, path, icon, sort, perm_code) VALUES (16, 0, '收支概览', '/finance', 'TrendCharts', 14, 'finance')"
    );
    console.log('[migrate-v20] 菜单「收支概览」已新增');
  } else {
    console.log('[migrate-v20] 菜单「收支概览」已存在，跳过');
  }
  const [rm] = await conn.query('SELECT COUNT(*) AS c FROM role_menu WHERE role_id = 1 AND menu_id = 16');
  if (rm[0].c === 0) {
    const [menu16] = await conn.query("SELECT id FROM menu WHERE perm_code = ? LIMIT 1", ['finance']);
    if (menu16.length) {
      await conn.query('INSERT IGNORE INTO role_menu (role_id, menu_id) VALUES (1, ?)', [menu16[0].id]);
      console.log('[migrate-v20] 管理员角色已授予「收支概览」菜单');
    }
  } else {
    console.log('[migrate-v20] 管理员角色菜单权限已存在，跳过');
  }

  await conn.end();
  console.log('[migrate-v20] 迁移完成。');
}

main().catch(e => {
  console.error('[migrate-v20] 失败：', e.message);
  process.exit(1);
});
