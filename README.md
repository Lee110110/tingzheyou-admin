# 听着游管理后台

独立的管理后台系统（与 Wxtravel 小程序无关），用于管理景区/景点、会员卡商品与 SKU、定价方案、兑换码、推荐位、订单、C 端用户、权限（RBAC）与操作日志。

## 技术栈

- 前端：Vue 3 + Vite + Element Plus + Pinia + Vue Router（端口 5173）
- 后端：Node.js + Express + MySQL（`mysql2` 连接池，端口 3001）
- 认证：JWT（Bearer，12 小时有效）

## 目录结构

```
houtai/
  README.md
  server/               # 后端
    src/
      config/db.js      # mysql2 连接池
      middleware/       # auth(JWT)、permRequired(菜单级权限)、error
      routes/           # auth scenic product pricing redeem order user recommend log system upload region
      services/         # opLog / stock / pricing / redeem / orderOps
      utils/            # helpers / constants / excel
      sql/
        schema.sql      # 建库建表（30 张表）
        migrate-v2.js   # 存量库增量迁移：围栏/试听必听/线路/内容位/渠道 APP→IOS（幂等）
        migrate-v3.js   # 存量库增量迁移：景点上下线状态（幂等，存量景点默认开启）
        migrate-v4.js   # 存量库增量迁移：商品关联景区 scenic_area_id（幂等，存量商品为通用卡）
        seed/init.js    # 建库 + 区划/菜单/角色/admin 种子（幂等）
        seed/demo.js    # 演示业务数据（可重复执行）
    uploads/            # 上传文件（images/、audio/），运行时生成
  web/                  # 前端
    src/
      api/              # 按模块封装
      router/ stores/ layout/ views/ components/
```

## 启动步骤

### 1. 启动 MySQL

服务名 `MySQL93`（默认安装）。以管理员身份运行 PowerShell：

```powershell
net start MySQL93
```

连接配置在 `server/.env`（默认 `root` / 空密码，端口 3306）。如你的 root 密码不同，请修改 `.env` 中的 `DB_PASS`。

收支概览对接分佣后台（guide-hub，默认 `http://localhost:7100`）：在 `server/.env` 配置 `GUIDE_HUB_URL`、`GUIDE_HUB_API_KEY`（与 guide-hub 的 `INTEGRATION_API_KEY` 一致，默认 `dev-integration-key`）；`INTERNAL_API_KEY` 为内部事件转发接口 `/api/v1/integration/order-paid`、`/order-refund` 的 X-Api-Key。未配置 `GUIDE_HUB_*` 时收支概览仍可使用，分佣列显示「未对接」。

### 2. 启动后端

```powershell
cd server
npm install
npm run init    # 建库建表 + 菜单/角色/初始管理员/行政区划（幂等）
npm run demo    # 可选：写入演示业务数据（可重复执行，会清空业务数据重建）
npm run dev     # 启动 http://localhost:3001
```

### 3. 启动前端

```powershell
cd web
npm install
npm run dev     # 打开 http://localhost:5173（/api、/uploads 已代理到 3001）
```

## 测试账号

| 账号 | 密码 | 角色 | 权限 |
|---|---|---|---|
| `admin` | `Admin@123456` | 管理员 | 全部菜单 |
| `operator` | `Oper@123456` | 运营员 | 景区 / 商品 / 定价 / 兑换码 / 订单 |

> `operator` 账号由 `npm run demo` 创建；如只跑 `npm run init`，只有 `admin`。

## 常用说明

- **金额单位**：数据库一律存"分"，前端展示为"元"。
- **待支付超时**：默认 30 分钟自动关闭（由 `sys_config` 表 `pay_expire_minutes` 配置），后端每 60 秒执行一次定时任务；demo 数据中包含一条 2 小时前的待支付订单，服务启动 1 分钟内会被自动关闭。
- **兑换码**：8 位，字符集为 `2-9 + A-Z 去掉 I/O`，全局唯一。
- **重新初始化**：`npm run init`（幂等，不会清角色配置）；`npm run demo` 会清空业务表（订单/商品/景区等）后重建演示数据。
- **存量库升级**：已初始化过的数据库直接跑增量迁移脚本（幂等，可重复执行）：`node src/sql/migrate-v2.js`、`node src/sql/migrate-v3.js`（景点上下线状态）、`node src/sql/migrate-v4.js`（商品关联景区）、`node src/sql/migrate-v5.js`（SKU 卡介绍）、`node src/sql/migrate-v6.js`（景区限时免费听）、`node src/sql/migrate-v7.js`（推荐/内容位适用城市）、`node src/sql/migrate-v8.js`（推荐/内容位适用平台）、`node src/sql/migrate-v9.js`（用户最近登录 IP/城市）、`node src/sql/migrate-v10.js`（支付渠道配置 + 订单支付渠道字段）、`node src/sql/migrate-v11.js`（虚拟商品 SKU↔平台商品映射表）、`node src/sql/migrate-v12.js`（对账结算批次/账单行表）、`node src/sql/migrate-v13.js`（对账大数据量索引）、`node src/sql/migrate-v14.js`（定价方案支付渠道维度 pay_channel）、`node src/sql/migrate-v15.js`（支付设置：合法支付入口矩阵 pay_route/phase）、`node src/sql/migrate-v16.js`（景区国家字段 country）、`node src/sql/migrate-v17.js`（景区/景点多语言翻译表 area_translations、spot_translations）、`node src/sql/migrate-v18.js`（景区翻译补齐展示字段 country/open_time/address/broadcast_audio）、`node src/sql/migrate-v19.js`（景区翻译省市改为下拉 code：province_code/city_code）、`node src/sql/migrate-v20.js`（收支概览：order_commission_snapshot 佣金快照表 + 菜单「收支概览」finance 仅管理员）。
