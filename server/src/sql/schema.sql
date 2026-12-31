-- 听着游管理后台 数据库结构（金额一律存分）
CREATE DATABASE IF NOT EXISTS tingzheyou_admin DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE tingzheyou_admin;

-- ---------- 系统 ----------

CREATE TABLE IF NOT EXISTS admin_user (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(50) NOT NULL UNIQUE COMMENT '登录账号',
  password_hash VARCHAR(100) NOT NULL,
  real_name VARCHAR(50) NOT NULL DEFAULT '' COMMENT '姓名',
  role_id INT UNSIGNED NOT NULL COMMENT '单角色',
  status TINYINT NOT NULL DEFAULT 1 COMMENT '1启用 0禁用',
  last_login_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='后台账号';

CREATE TABLE IF NOT EXISTS role (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(50) NOT NULL UNIQUE COMMENT '角色名称',
  remark VARCHAR(200) NOT NULL DEFAULT '' COMMENT '备注',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='角色';

CREATE TABLE IF NOT EXISTS menu (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  parent_id INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '0为一级',
  title VARCHAR(50) NOT NULL COMMENT '菜单名',
  path VARCHAR(100) NOT NULL DEFAULT '' COMMENT '前端路由',
  icon VARCHAR(50) NOT NULL DEFAULT '' COMMENT '图标名',
  sort INT NOT NULL DEFAULT 0,
  perm_code VARCHAR(50) NULL COMMENT '模块标识，接口鉴权用；目录为 NULL'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='菜单';

CREATE TABLE IF NOT EXISTS role_menu (
  role_id INT UNSIGNED NOT NULL,
  menu_id INT UNSIGNED NOT NULL,
  PRIMARY KEY (role_id, menu_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='角色-菜单';

CREATE TABLE IF NOT EXISTS op_log (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  admin_user_id INT UNSIGNED NULL,
  username VARCHAR(50) NOT NULL DEFAULT '',
  module VARCHAR(50) NOT NULL COMMENT '模块：scenic/product/pricing/redeem/order/user/recommend/content/system/auth',
  action VARCHAR(50) NOT NULL,
  target VARCHAR(200) NOT NULL DEFAULT '' COMMENT '操作对象',
  before_json JSON NULL COMMENT '变更前',
  after_json JSON NULL COMMENT '变更后',
  ip VARCHAR(50) NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_module (module),
  KEY idx_username (username),
  KEY idx_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='操作日志';

CREATE TABLE IF NOT EXISTS sys_config (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  config_key VARCHAR(50) NOT NULL UNIQUE,
  config_value VARCHAR(500) NOT NULL DEFAULT '',
  remark VARCHAR(200) NOT NULL DEFAULT '',
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='系统配置';

CREATE TABLE IF NOT EXISTS region (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(20) NOT NULL UNIQUE COMMENT '行政区划代码',
  parent_code VARCHAR(20) NOT NULL DEFAULT '',
  name VARCHAR(50) NOT NULL,
  level TINYINT NOT NULL COMMENT '1省 2市',
  KEY idx_parent (parent_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='行政区划（省市两级）';

-- ---------- 景区 ----------

CREATE TABLE IF NOT EXISTS scenic_area (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL COMMENT '景区名称',
  description TEXT NULL COMMENT '景区描述',
  cover_image VARCHAR(500) NOT NULL DEFAULT '' COMMENT '封面图',
  broadcast_audio VARCHAR(500) NOT NULL DEFAULT '' COMMENT '播报内容（音频）',
  level VARCHAR(10) NOT NULL DEFAULT 'OTHER' COMMENT '5A/4A/OTHER',
  open_time VARCHAR(100) NOT NULL DEFAULT '' COMMENT '开门时间（文本）',
  province_code VARCHAR(20) NOT NULL DEFAULT '',
  city_code VARCHAR(20) NOT NULL DEFAULT '',
  country VARCHAR(100) NOT NULL DEFAULT '' COMMENT '国家（必填）',
  address VARCHAR(200) NOT NULL DEFAULT '' COMMENT '景区地点',
  fence JSON NULL COMMENT '围栏：{type:"FREE",points:[{lng,lat}×4]} 或 {type:"RADIUS",center:{lng,lat},radius:米}，NULL=未设置',
  status TINYINT NOT NULL DEFAULT 1 COMMENT '1上架 0下架',
  free_listen TINYINT NOT NULL DEFAULT 0 COMMENT '限时免费听：1=本景区全部景点免费听（C 端判定覆盖景点级试听开关），0=按景点自身配置',
  is_deleted TINYINT NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_level (level),
  KEY idx_province (province_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='景区';

CREATE TABLE IF NOT EXISTS scenic_spot (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  scenic_area_id INT UNSIGNED NOT NULL,
  name VARCHAR(100) NOT NULL COMMENT '景点名称',
  description TEXT NULL COMMENT '景点描述',
  image VARCHAR(500) NOT NULL DEFAULT '' COMMENT '景点图片',
  audio VARCHAR(500) NOT NULL DEFAULT '' COMMENT '讲解音频',
  narration TEXT NULL COMMENT '讲解词',
  fence JSON NULL COMMENT '围栏：{type:"FREE",points:[{lng,lat}×4]} 或 {type:"RADIUS",center:{lng,lat},radius:米}，NULL=未设置',
  is_audition TINYINT NOT NULL DEFAULT 0 COMMENT '试听：1是 0否',
  is_must_listen TINYINT NOT NULL DEFAULT 0 COMMENT '必听：1是 0否',
  status TINYINT NOT NULL DEFAULT 1 COMMENT '1开启 0关闭（关闭后不展示、不可加入线路）',
  is_deleted TINYINT NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_area (scenic_area_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='景点';

-- ---------- 多语言内容（景区 / 景点翻译；中文为主表源数据，同一对象跨语言共用同一 id） ----------

CREATE TABLE IF NOT EXISTS area_translations (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  scenic_area_id INT UNSIGNED NOT NULL,
  locale VARCHAR(10) NOT NULL COMMENT '语言：en / ru（字典可扩展；中文为主表源数据）',
  name VARCHAR(100) NOT NULL DEFAULT '' COMMENT '景区名称（该语言）',
  country VARCHAR(100) NOT NULL DEFAULT '' COMMENT '国家（该语言）',
  province_code VARCHAR(20) NOT NULL DEFAULT '' COMMENT '省 code（与主表省市一致，下拉选择）',
  city_code VARCHAR(20) NOT NULL DEFAULT '' COMMENT '市 code（与主表省市一致，下拉选择）',
  open_time VARCHAR(100) NOT NULL DEFAULT '' COMMENT '开门时间（该语言）',
  address VARCHAR(200) NOT NULL DEFAULT '' COMMENT '景区地点（该语言）',
  description TEXT NULL COMMENT '景区描述（该语言）',
  broadcast_audio VARCHAR(500) NOT NULL DEFAULT '' COMMENT '播报内容音频（该语言）',
  updated_by VARCHAR(50) NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uk_area_locale (scenic_area_id, locale)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='景区多语言内容';

CREATE TABLE IF NOT EXISTS spot_translations (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  scenic_spot_id INT UNSIGNED NOT NULL,
  locale VARCHAR(10) NOT NULL COMMENT '语言：en / ru（字典可扩展；中文为主表源数据）',
  name VARCHAR(100) NOT NULL DEFAULT '' COMMENT '景点名称（该语言）',
  description TEXT NULL COMMENT '景点描述（该语言）',
  narration TEXT NULL COMMENT '讲解词（该语言）',
  audio VARCHAR(500) NOT NULL DEFAULT '' COMMENT '讲解音频（该语言）',
  updated_by VARCHAR(50) NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uk_spot_locale (scenic_spot_id, locale)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='景点多语言内容';

-- ---------- 商品 ----------

-- 商品仅承载基础对外展示信息；卡类型/有效期/库存/权益范围等履约配置在 SKU 维度
CREATE TABLE IF NOT EXISTS product (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL COMMENT '卡名称',
  subtitle VARCHAR(200) NOT NULL DEFAULT '' COMMENT '卡副标题',
  detail_images JSON NULL COMMENT '详情图',
  purchase_notice TEXT NULL COMMENT '购买须知',
  agreement TEXT NULL COMMENT '协议文本',
  scenic_area_id INT UNSIGNED NULL COMMENT '所属景区，NULL=通用卡（跨景区/按级别）',
  status VARCHAR(20) NOT NULL DEFAULT 'OFF' COMMENT 'ON上架 OFF下架 HALTED停售',
  is_deleted TINYINT NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_status (status),
  KEY idx_scenic_area (scenic_area_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='商品（会员卡展示载体）';

CREATE TABLE IF NOT EXISTS product_sku (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  product_id INT UNSIGNED NOT NULL,
  card_type VARCHAR(20) NOT NULL DEFAULT 'DURATION' COMMENT 'DURATION时长卡 COUNT次卡',
  name VARCHAR(100) NOT NULL COMMENT '季卡/半年卡/年卡/永久卡/10次卡',
  description TEXT NULL COMMENT '卡介绍（SKU 维度介绍文案，C 端展示用）',
  duration_months INT NULL COMMENT '时长卡：3/6/12，0=永久（历史数据可能有1）',
  use_count INT NULL COMMENT '次卡：次数',
  valid_type VARCHAR(20) NOT NULL DEFAULT 'D365' COMMENT '次卡时间窗 D30/D365/PERMANENT',
  effective_mode VARCHAR(20) NOT NULL DEFAULT 'IMMEDIATE' COMMENT 'IMMEDIATE买后立即生效 SPECIFIED指定时间生效',
  effective_at DATETIME NULL COMMENT '指定时间生效时的时间点',
  auto_invalid TINYINT NOT NULL DEFAULT 1 COMMENT '过期自动失效',
  regions JSON NULL COMMENT '地理使用范围：["NATIONWIDE"] 或省市code数组',
  scope_type VARCHAR(20) NOT NULL DEFAULT 'LEVEL' COMMENT 'LEVEL按级别 SCENIC按景区（二选一）',
  scope_levels JSON NULL COMMENT '["5A","4A"]',
  scope_scenic_ids JSON NULL COMMENT '指定可用景区',
  platforms JSON NULL COMMENT '归属渠道：["MINI_PROGRAM","IOS","ANDROID","HARMONY","H5"]（历史数据可能含 APP，已迁移为 IOS）',
  discount INT NULL COMMENT '范围外折扣%（80=8折），NULL无',
  base_price INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '基础售价（分）',
  original_price INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '原价/划线价（分）',
  stock INT NULL COMMENT 'NULL=不限量',
  locked_count INT NOT NULL DEFAULT 0 COMMENT '下单锁定',
  sales_count INT NOT NULL DEFAULT 0 COMMENT '已售',
  is_deleted TINYINT NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_product (product_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='商品SKU（履约配置载体）';

-- ---------- 定价 ----------

CREATE TABLE IF NOT EXISTS price_plan (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL COMMENT '方案名称',
  priority INT NOT NULL DEFAULT 0 COMMENT '优先级（数值越大，命中优先级越高）',
  channel VARCHAR(20) NOT NULL DEFAULT 'ALL' COMMENT '适用渠道：ALL/MINI_PROGRAM/IOS/ANDROID/HARMONY/H5（仅作价格匹配条件，不能超出 SKU 可售卖渠道）',
  pay_channel VARCHAR(30) NOT NULL DEFAULT 'ALL' COMMENT '适用支付渠道：ALL/WECHAT_PAY/WECHAT_VIRTUAL/APPLE_IAP/ALIPAY/GOOGLE_PLAY/HUAWEI_IAP（仅作价格匹配条件）',
  audience VARCHAR(30) NOT NULL DEFAULT 'ALL' COMMENT '适用人群：ALL=全部用户，NEW=新客，OLD=老客，EXPIRED_MEMBER=过期会员，AGENT=代理商',
  start_at DATETIME NOT NULL COMMENT '上线时间',
  end_at DATETIME NULL COMMENT '失效时间（NULL=长期有效）',
  status VARCHAR(20) NOT NULL DEFAULT 'DISABLED' COMMENT 'ENABLED/DISABLED（新建默认停用，手动启用后参与价格匹配）',
  created_by VARCHAR(50) NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='定价方案（可跨商品绑定多SKU）';

CREATE TABLE IF NOT EXISTS price_plan_sku (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  plan_id INT UNSIGNED NOT NULL,
  sku_id INT UNSIGNED NOT NULL,
  original_price INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '原价（分）',
  sale_price INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '售价（分）',
  UNIQUE KEY uk_plan_sku (plan_id, sku_id),
  KEY idx_sku (sku_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='方案-SKU 绑定';

-- ---------- 兑换码 ----------

CREATE TABLE IF NOT EXISTS redeem_batch (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL COMMENT '批次名称',
  sku_id INT UNSIGNED NULL COMMENT '关联SKU，NULL=权益码（权益来自批次自身）',
  quantity INT UNSIGNED NOT NULL COMMENT '生成数量',
  valid_type VARCHAR(20) NOT NULL COMMENT 'M3/M6/Y1/PERMANENT',
  expire_at DATETIME NULL COMMENT 'NULL=无期限',
  regions JSON NULL COMMENT '["NATIONWIDE"]或省市code',
  levels JSON NULL COMMENT '["ALL"]/["5A","4A"]，指定景区模式为空',
  scenic_ids JSON NULL COMMENT '指定景区id数组（使用范围=指定景区时）',
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' COMMENT 'ACTIVE/VOID',
  used_count INT UNSIGNED NOT NULL DEFAULT 0,
  created_by VARCHAR(50) NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='兑换码批次';

CREATE TABLE IF NOT EXISTS redeem_code (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  batch_id INT UNSIGNED NOT NULL,
  code VARCHAR(10) NOT NULL UNIQUE COMMENT '8位，数字+大写字母（排除0/O/1/I）',
  status VARCHAR(20) NOT NULL DEFAULT 'UNUSED' COMMENT 'UNUSED/USED/VOID',
  used_by INT UNSIGNED NULL COMMENT '使用人（一人一码）',
  used_at DATETIME NULL,
  order_id BIGINT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_batch (batch_id),
  KEY idx_status (status),
  KEY idx_used_by (used_by)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='兑换码';

-- ---------- 用户 / 会员 / 订单 ----------

CREATE TABLE IF NOT EXISTS user (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  nickname VARCHAR(50) NOT NULL DEFAULT '',
  phone VARCHAR(20) NOT NULL DEFAULT '',
  avatar VARCHAR(500) NOT NULL DEFAULT '',
  channel VARCHAR(20) NOT NULL DEFAULT 'MINI_PROGRAM' COMMENT '注册渠道：MINI_PROGRAM/IOS/ANDROID/HARMONY/H5（历史数据可能含 APP，已迁移为 IOS）',
  registered_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_login_at DATETIME NULL,
  last_login_ip VARCHAR(45) NULL COMMENT '最近登录 IP（C 端登录时写入）',
  last_login_city VARCHAR(50) NULL COMMENT '最近登录 IP 所在城市（C 端解析后写入）',
  KEY idx_phone (phone),
  KEY idx_last_login_ip (last_login_ip)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='C端用户';

CREATE TABLE IF NOT EXISTS membership (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  product_id INT UNSIGNED NULL COMMENT '权益码兑换的会员无关联商品',
  sku_id INT UNSIGNED NULL COMMENT '权益码兑换的会员无关联SKU',
  source VARCHAR(20) NOT NULL DEFAULT 'PURCHASE' COMMENT 'PURCHASE购买/REDEEM兑换',
  order_id BIGINT UNSIGNED NULL,
  start_at DATETIME NOT NULL COMMENT '开卡生效时间',
  end_at DATETIME NULL COMMENT 'NULL=永久',
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' COMMENT 'ACTIVE/EXPIRED/REFUNDED',
  remaining_count INT NULL COMMENT '次卡剩余次数',
  activated_at DATETIME NULL,
  scope_regions JSON NULL COMMENT '权益范围快照（商品权益∪批次范围）',
  scope_levels JSON NULL,
  scope_scenic_ids JSON NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_user (user_id),
  KEY idx_status (status),
  KEY idx_order (order_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='会员记录';

CREATE TABLE IF NOT EXISTS orders (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_no VARCHAR(32) NOT NULL UNIQUE,
  user_id INT UNSIGNED NOT NULL,
  type VARCHAR(20) NOT NULL COMMENT 'MEMBER_CARD 会员卡购买（仅此一种；历史数据可能存在 PHYSICAL/REDEEM）',
  channel VARCHAR(20) NOT NULL DEFAULT 'MINI_PROGRAM',
  pay_channel VARCHAR(30) NULL COMMENT '支付渠道：WECHAT_PAY/WECHAT_VIRTUAL/APPLE_IAP/ALIPAY/GOOGLE_PLAY/HUAWEI_IAP（历史非兑换码订单为 WECHAT_PAY）',
  product_id INT UNSIGNED NULL,
  sku_id INT UNSIGNED NULL,
  sku_name VARCHAR(100) NOT NULL DEFAULT '' COMMENT '订单项快照',
  sku_snapshot JSON NULL COMMENT '下单时SKU权益配置快照（会员开卡以此为准，SKU后续变更不影响）',
  original_price INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '原价（分）',
  pay_amount INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '实付（分）',
  pay_status VARCHAR(20) NOT NULL DEFAULT 'UNPAID' COMMENT 'UNPAID/PAID/PAY_FAILED/REFUNDED/PART_REFUNDED',
  fulfill_status VARCHAR(20) NOT NULL DEFAULT 'NONE' COMMENT 'NONE/WAIT_ACTIVATE/ACTIVATED/EXCHANGED',
  pay_method VARCHAR(20) NOT NULL DEFAULT '' COMMENT '实际支付方式：WECHAT/REDEEM_CODE/APPLE_IAP/ALIPAY/GOOGLE_PLAY/HUAWEI_IAP',
  platform_product_id VARCHAR(100) NULL COMMENT '平台商品ID快照（如微信虚拟支付道具ID）',
  platform_trade_no VARCHAR(100) NULL COMMENT '平台交易单号（对账/退款凭据）',
  paid_at DATETIME NULL,
  close_type VARCHAR(20) NULL COMMENT 'USER_CANCEL/ADMIN_CANCEL/TIMEOUT',
  cancel_reason VARCHAR(200) NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_user (user_id),
  KEY idx_pay (pay_status),
  KEY idx_type (type),
  KEY idx_created (created_at),
  KEY idx_pay_channel (pay_channel),
  KEY idx_trade_no (platform_trade_no),
  KEY idx_channel_paid (pay_channel, paid_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='订单';

CREATE TABLE IF NOT EXISTS order_refund (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_id BIGINT UNSIGNED NOT NULL,
  admin_user_id INT UNSIGNED NULL,
  amount INT UNSIGNED NOT NULL COMMENT '退款金额（分）',
  reason VARCHAR(200) NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_order (order_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='退款记录';

-- ---------- 支付设置 ----------

CREATE TABLE IF NOT EXISTS pay_channel_config (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  pay_channel VARCHAR(30) NOT NULL COMMENT '支付渠道：WECHAT_PAY/WECHAT_VIRTUAL/APPLE_IAP/ALIPAY/GOOGLE_PLAY/HUAWEI_IAP',
  pay_route VARCHAR(30) NOT NULL DEFAULT 'ALL' COMMENT '分流方式：仅小程序虚拟支付用于区分设备（WECHAT/APPLE_IAP）；其余入口为 ALL',
  terminal VARCHAR(20) NOT NULL COMMENT '适用终端：MINI_PROGRAM/IOS/ANDROID/HARMONY/H5',
  terminal_desc VARCHAR(100) NOT NULL DEFAULT '' COMMENT '适用设备展示文案（如：安卓及其他支持终端 / iOS）',
  phase VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' COMMENT '接入阶段：ACTIVE已接入 / RESERVED预留未接入',
  platform_status TINYINT NOT NULL DEFAULT 0 COMMENT '平台开通状态：1已开通 0未开通（运营手动标记）',
  business_enabled TINYINT NOT NULL DEFAULT 0 COMMENT '业务启停：1启用 0停用（关闭后停止新下单，已支付订单继续履约退款）',
  sort INT NOT NULL DEFAULT 0,
  updated_by VARCHAR(50) NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uk_channel_route_terminal (pay_channel, pay_route, terminal)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='支付入口配置（终端 × 支付渠道 × 分流）';

-- ---------- 虚拟商品（SKU ↔ 平台商品映射） ----------

CREATE TABLE IF NOT EXISTS sku_pay_item (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  sku_id INT UNSIGNED NOT NULL,
  pay_channel VARCHAR(30) NOT NULL DEFAULT 'WECHAT_VIRTUAL' COMMENT '支付渠道：本期 WECHAT_VIRTUAL（预留 APPLE_IAP/GOOGLE_PLAY 等）',
  platform_product_id VARCHAR(100) NULL COMMENT '平台已生效商品ID（如微信虚拟支付道具ID）',
  price INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '已生效售价（分）',
  currency VARCHAR(10) NOT NULL DEFAULT 'CNY' COMMENT '币种（预留）',
  enabled TINYINT NOT NULL DEFAULT 1 COMMENT '上下架：1启用 0停用',
  sync_status VARCHAR(20) NOT NULL DEFAULT 'PENDING' COMMENT 'UNSET待定价/PENDING同步中/EFFECTIVE已生效/FAILED同步失败',
  pending_product_id VARCHAR(100) NULL COMMENT '新建/调价中的新道具ID（生效后切换为 platform_product_id）',
  pending_price INT UNSIGNED NULL COMMENT '同步中的新售价（分）',
  sync_error VARCHAR(500) NULL COMMENT '同步失败原因',
  sync_started_at DATETIME NULL COMMENT '本次同步开始时间（轮询同步结果的判断依据）',
  updated_by VARCHAR(50) NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uk_sku_channel (sku_id, pay_channel),
  KEY idx_sync_status (sync_status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='SKU ↔ 平台虚拟商品映射';

CREATE TABLE IF NOT EXISTS sku_pay_item_history (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  sku_id INT UNSIGNED NOT NULL,
  pay_channel VARCHAR(30) NOT NULL,
  platform_product_id VARCHAR(100) NOT NULL COMMENT '被替换的旧道具ID',
  price INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '旧道具售价（分）',
  new_product_id VARCHAR(100) NULL COMMENT '替换后的新道具ID',
  replaced_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_sku (sku_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='平台虚拟商品旧道具ID映射（调价切换历史）';

-- ---------- 对账结算 ----------

CREATE TABLE IF NOT EXISTS settle_batch (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  pay_channel VARCHAR(30) NOT NULL COMMENT '支付渠道（按订单实际支付渠道对账）',
  bill_date DATE NOT NULL COMMENT '账期日期',
  file_name VARCHAR(200) NOT NULL DEFAULT '' COMMENT '导入文件名',
  total_lines INT NOT NULL DEFAULT 0 COMMENT '账单笔数',
  total_amount INT NOT NULL DEFAULT 0 COMMENT '账单成交总额（分）',
  total_fee INT NOT NULL DEFAULT 0 COMMENT '手续费合计（分）',
  total_net INT NOT NULL DEFAULT 0 COMMENT '实收合计（分）',
  matched_count INT NOT NULL DEFAULT 0 COMMENT '平账笔数',
  diff_count INT NOT NULL DEFAULT 0 COMMENT '差异笔数（金额不一致 + 有账无单）',
  missing_count INT NOT NULL DEFAULT 0 COMMENT '有单无账笔数（系统已支付订单但账单无记录）',
  status VARCHAR(20) NOT NULL DEFAULT 'CLEAN' COMMENT 'CLEAN已对账 / DIFF有差异',
  created_by VARCHAR(50) NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uk_channel_date (pay_channel, bill_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='对账批次（渠道 × 账期）';

CREATE TABLE IF NOT EXISTS settle_bill_line (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  batch_id INT UNSIGNED NOT NULL,
  trade_no VARCHAR(100) NOT NULL COMMENT '平台交易单号',
  amount INT NOT NULL DEFAULT 0 COMMENT '成交金额（分）',
  fee INT NOT NULL DEFAULT 0 COMMENT '手续费（分）',
  net_amount INT NOT NULL DEFAULT 0 COMMENT '实收金额（分）',
  diff_type VARCHAR(20) NOT NULL DEFAULT 'MATCH' COMMENT 'MATCH平账 / AMOUNT_DIFF金额不一致 / NO_ORDER有账无单',
  order_id BIGINT UNSIGNED NULL COMMENT '匹配到的系统订单ID',
  order_pay_amount INT NULL COMMENT '匹配到的系统订单实付金额（分）',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_batch (batch_id),
  KEY idx_trade_no (trade_no),
  KEY idx_batch_trade (batch_id, trade_no),
  KEY idx_batch_diff (batch_id, diff_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='对账账单行';

-- ---------- 收支概览（分佣后台只读缓存） ----------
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='订单佣金快照（分佣后台只读缓存）';

-- ---------- 推荐管理 ----------

CREATE TABLE IF NOT EXISTS recommendation (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  spot_id INT UNSIGNED NOT NULL COMMENT '景点id（必填）',
  title VARCHAR(100) NOT NULL DEFAULT '' COMMENT '为空时从景点回填',
  summary VARCHAR(500) NOT NULL DEFAULT '',
  cover VARCHAR(500) NOT NULL DEFAULT '',
  weight INT NOT NULL DEFAULT 0 COMMENT '越大越靠前',
  region_codes JSON NULL COMMENT '适用城市：行政区划 code 数组（地级市，勾省=含全省下级市），NULL/空=全国通用；C 端判定：用户城市命中 或 全国通用',
  platforms JSON NULL COMMENT '适用平台：MINI_PROGRAM/IOS/ANDROID/HARMONY/H5 数组，NULL/空=全部平台；C 端判定：用户平台命中 或 全部平台',
  is_deleted TINYINT NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_weight (weight)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='精选免费听推荐位';

-- ---------- 线路管理 ----------

CREATE TABLE IF NOT EXISTS scenic_route (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  scenic_area_id INT UNSIGNED NOT NULL COMMENT '所属景区',
  name VARCHAR(100) NOT NULL COMMENT '线路名称',
  is_deleted TINYINT NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_area (scenic_area_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='景区线路';

CREATE TABLE IF NOT EXISTS scenic_route_spot (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  route_id INT UNSIGNED NOT NULL COMMENT '所属线路',
  scenic_spot_id INT UNSIGNED NOT NULL COMMENT '景点',
  sort_order INT NOT NULL DEFAULT 0 COMMENT '景点顺序（数值越小越靠前）',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_route_spot (route_id, scenic_spot_id),
  KEY idx_route (route_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='线路-景点（有序，不影响景区景点本身）';

-- ---------- 内容位（广告 / 首页轮播图） ----------

CREATE TABLE IF NOT EXISTS content_slot (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  type VARCHAR(20) NOT NULL COMMENT 'AD广告 / BANNER首页轮播图',
  title VARCHAR(100) NOT NULL COMMENT '标题',
  image VARCHAR(500) NOT NULL DEFAULT '' COMMENT '图片',
  link_type VARCHAR(20) NOT NULL DEFAULT 'H5' COMMENT 'H5链接 / MINI_PROGRAM小程序链接',
  link_url VARCHAR(500) NOT NULL DEFAULT '' COMMENT '对应链接',
  weight INT NOT NULL DEFAULT 0 COMMENT '排序权重（越大越靠前）',
  region_codes JSON NULL COMMENT '适用城市：行政区划 code 数组（地级市，勾省=含全省下级市），NULL/空=全国通用；C 端判定：用户城市命中 或 全国通用',
  platforms JSON NULL COMMENT '适用平台：MINI_PROGRAM/IOS/ANDROID/HARMONY/H5 数组，NULL/空=全部平台；C 端判定：用户平台命中 或 全部平台',
  is_deleted TINYINT NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_type (type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='内容位（广告与首页轮播图统一表）';
