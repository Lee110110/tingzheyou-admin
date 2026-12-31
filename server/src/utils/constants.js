// 枚举与展示文案（后端日志 / 导出用；前端 web/src/constants.js 保持同步）

const SCENIC_LEVELS = ['5A', '4A', 'OTHER'];
const SCENIC_LEVEL_LABELS = { '5A': '5A', '4A': '4A', OTHER: '其他' };

const CARD_TYPE = { DURATION: 'DURATION', COUNT: 'COUNT' };
const CARD_TYPE_LABELS = { DURATION: '时长卡', COUNT: '次卡' };

const PRODUCT_STATUS = { ON: 'ON', OFF: 'OFF', HALTED: 'HALTED' };
const PRODUCT_STATUS_LABELS = { ON: '上架', OFF: '下架', HALTED: '停售' };

const EFFECTIVE_MODE = { IMMEDIATE: 'IMMEDIATE', SPECIFIED: 'SPECIFIED' };
const EFFECTIVE_MODE_LABELS = { IMMEDIATE: '买后立即生效', SPECIFIED: '指定时间生效' };

const VALID_TYPE = { D30: 'D30', D365: 'D365', PERMANENT: 'PERMANENT' };
const VALID_TYPE_LABELS = { D30: '30天', D365: '365天', PERMANENT: '永久有效' };

// 定价方案
const PLAN_STATUS = { ENABLED: 'ENABLED', DISABLED: 'DISABLED' };
const PLAN_STATUS_LABELS = { ENABLED: '启用中', DISABLED: '已停用' };
// 定价渠道（仅作价格匹配条件，不能超出 SKU 可售卖渠道）
// APP 已拆分为 IOS/ANDROID/HARMONY；APP 仅保留在标签映射中用于展示历史数据
const PLAN_CHANNELS = ['ALL', 'MINI_PROGRAM', 'IOS', 'ANDROID', 'HARMONY', 'H5'];
const PLAN_CHANNEL_LABELS = { ALL: '全部渠道', MINI_PROGRAM: '小程序', IOS: 'iOS', ANDROID: '安卓', HARMONY: '鸿蒙', H5: 'H5', APP: 'APP(历史)', OFFLINE: '线下导购' };
// 定价适用人群（单选：全部用户 或 指定标签）
const PLAN_AUDIENCES = ['ALL', 'NEW', 'OLD', 'EXPIRED_MEMBER', 'AGENT'];
const PLAN_AUDIENCE_LABELS = { ALL: '全部用户', NEW: '新客', OLD: '老客', EXPIRED_MEMBER: '过期会员', AGENT: '代理商' };

// 兑换码
const REDEEM_VALID = { M3: 'M3', M6: 'M6', Y1: 'Y1', PERMANENT: 'PERMANENT' };
const REDEEM_VALID_LABELS = { M3: '3个月', M6: '6个月', Y1: '一年', PERMANENT: '无期限' };
const REDEEM_BATCH_STATUS = { ACTIVE: 'ACTIVE', VOID: 'VOID' };
const REDEEM_BATCH_STATUS_LABELS = { ACTIVE: '进行中', VOID: '已作废' };
const CODE_STATUS = { UNUSED: 'UNUSED', USED: 'USED', VOID: 'VOID' };
const CODE_STATUS_LABELS = { UNUSED: '未使用', USED: '已使用', VOID: '已作废' };

// 订单（仅会员卡订单；系统不涉及实物订单与兑换单，标签映射保留用于展示历史数据）
const ORDER_TYPE = { MEMBER_CARD: 'MEMBER_CARD' };
const ORDER_TYPE_LABELS = { MEMBER_CARD: '会员卡购买', PHYSICAL: '实物订单', REDEEM: '兑换码兑换单' };
const PAY_STATUS = { UNPAID: 'UNPAID', PAID: 'PAID', PAY_FAILED: 'PAY_FAILED', REFUNDED: 'REFUNDED', PART_REFUNDED: 'PART_REFUNDED' };
const PAY_STATUS_LABELS = { UNPAID: '待支付', PAID: '已支付', PAY_FAILED: '支付失败', REFUNDED: '已退款', PART_REFUNDED: '部分退款' };
const FULFILL_STATUS = { NONE: 'NONE', WAIT_ACTIVATE: 'WAIT_ACTIVATE', ACTIVATED: 'ACTIVATED', EXCHANGED: 'EXCHANGED' };
const FULFILL_STATUS_LABELS = { NONE: '-', WAIT_ACTIVATE: '待开卡', ACTIVATED: '已开卡', EXCHANGED: '已兑换' };
const CLOSE_TYPE_LABELS = { USER_CANCEL: '用户取消', ADMIN_CANCEL: '后台取消', TIMEOUT: '超时关闭' };
// 支付渠道（orders.pay_channel / pay_channel_config.pay_channel）
const PAY_CHANNELS = ['WECHAT_PAY', 'WECHAT_VIRTUAL', 'APPLE_IAP', 'ALIPAY', 'GOOGLE_PLAY', 'HUAWEI_IAP'];
const PAY_CHANNEL_LABELS = {
  WECHAT_PAY: '微信支付', WECHAT_VIRTUAL: '微信虚拟支付', APPLE_IAP: '苹果支付',
  ALIPAY: '支付宝支付', GOOGLE_PLAY: 'Google Play 支付', HUAWEI_IAP: '华为内支付',
};
// 实际支付方式（orders.pay_method；WECHAT/REDEEM_CODE 为存量值）
const PAY_METHOD_LABELS = {
  WECHAT: '微信支付', REDEEM_CODE: '兑换码', APPLE_IAP: '苹果内购',
  ALIPAY: '支付宝支付', GOOGLE_PLAY: 'Google Play', HUAWEI_IAP: '华为内支付',
};

// 虚拟商品渠道（sku_pay_item.pay_channel）：
// ACTIVE=已接入同步流程；RESERVED=预留（表结构/接口已就绪，待平台 API 对接后启用）
// terminal：该渠道在定价方案「适用渠道（终端）」维度下对应的终端，用于解析该渠道的虚拟商品售价
const VIRTUAL_ITEM_CHANNELS = [
  { pay_channel: 'WECHAT_VIRTUAL', label: '微信虚拟支付', status: 'ACTIVE', terminal: 'MINI_PROGRAM', note: '本期已接入：小程序虚拟商品（安卓微信支付 / iOS 苹果内购）' },
  { pay_channel: 'APPLE_IAP', label: '苹果支付', status: 'RESERVED', terminal: 'IOS', note: '预留：独立 iOS App 的 App Store Connect 内购商品' },
  { pay_channel: 'GOOGLE_PLAY', label: 'Google Play 支付', status: 'RESERVED', terminal: 'ANDROID', note: '预留：海外安卓 App 的 Google Play 一次性内购商品' },
  { pay_channel: 'HUAWEI_IAP', label: '华为内支付', status: 'RESERVED', terminal: 'HARMONY', note: '预留：鸿蒙 App 内支付' },
];
const VIRTUAL_ITEM_CHANNEL_LABELS = Object.fromEntries(VIRTUAL_ITEM_CHANNELS.map(c => [c.pay_channel, c.label]));

// 定价方案适用支付渠道（ALL=全部支付渠道）
const PLAN_PAY_CHANNELS = ['ALL', ...PAY_CHANNELS];

// 支付设置：合法支付入口清单（终端 × 支付渠道 × 分流；受平台规则约束的受限组合）
// phase：ACTIVE=本期已接入（可配置平台开通状态与业务启停）；RESERVED=预留（页面展示、暂不可配置）
// pay_route：分流方式，仅小程序虚拟支付用于区分设备（WECHAT=安卓等 / APPLE_IAP=iOS）；其余入口为 ALL
const PAY_ENTRIES = [
  { terminal: 'MINI_PROGRAM', pay_channel: 'WECHAT_VIRTUAL', pay_route: 'WECHAT', terminal_desc: '安卓及其他支持终端', phase: 'ACTIVE', sort: 1 },
  { terminal: 'MINI_PROGRAM', pay_channel: 'WECHAT_VIRTUAL', pay_route: 'APPLE_IAP', terminal_desc: 'iOS', phase: 'ACTIVE', sort: 2 },
  { terminal: 'IOS', pay_channel: 'APPLE_IAP', pay_route: 'ALL', terminal_desc: '全部设备', phase: 'RESERVED', sort: 11 },
  { terminal: 'ANDROID', pay_channel: 'WECHAT_PAY', pay_route: 'ALL', terminal_desc: '全部设备', phase: 'RESERVED', sort: 21 },
  { terminal: 'ANDROID', pay_channel: 'ALIPAY', pay_route: 'ALL', terminal_desc: '全部设备', phase: 'RESERVED', sort: 22 },
  { terminal: 'ANDROID', pay_channel: 'HUAWEI_IAP', pay_route: 'ALL', terminal_desc: '华为设备', phase: 'RESERVED', sort: 23 },
  { terminal: 'ANDROID', pay_channel: 'GOOGLE_PLAY', pay_route: 'ALL', terminal_desc: '海外', phase: 'RESERVED', sort: 24 },
  { terminal: 'HARMONY', pay_channel: 'HUAWEI_IAP', pay_route: 'ALL', terminal_desc: '全部设备', phase: 'RESERVED', sort: 31 },
  { terminal: 'HARMONY', pay_channel: 'WECHAT_PAY', pay_route: 'ALL', terminal_desc: '待验证', phase: 'RESERVED', sort: 32 },
  { terminal: 'H5', pay_channel: 'WECHAT_PAY', pay_route: 'ALL', terminal_desc: '微信内浏览器', phase: 'RESERVED', sort: 41 },
  { terminal: 'H5', pay_channel: 'ALIPAY', pay_route: 'ALL', terminal_desc: '外部浏览器', phase: 'RESERVED', sort: 42 },
];

// 多语言内容语言（景区/景点翻译子表 locale；中文为主表源数据，不在翻译表内）
// 新增语言：在此字典加一行即可，表结构 / 接口 / 页面无需改动
const CONTENT_LOCALES = [
  { code: 'en', label: 'English', short: 'EN' },
  { code: 'ru', label: 'Русский', short: 'RU' },
];
const CONTENT_LOCALE_CODES = CONTENT_LOCALES.map(l => l.code);

// 用户渠道（小程序/iOS/安卓/鸿蒙/H5；APP 已拆分为 IOS/ANDROID/HARMONY，标签保留 APP 用于展示历史数据）
const USER_CHANNELS = ['MINI_PROGRAM', 'IOS', 'ANDROID', 'HARMONY', 'H5'];
const USER_CHANNEL_LABELS = { MINI_PROGRAM: '小程序', IOS: 'iOS', ANDROID: '安卓', HARMONY: '鸿蒙', H5: 'H5', APP: 'APP(历史)' };

// 内容位（广告 / 首页轮播图统一表）
const CONTENT_TYPES = ['AD', 'BANNER'];
const CONTENT_TYPE_LABELS = { AD: '广告', BANNER: '首页轮播图' };
const LINK_TYPES = ['H5', 'MINI_PROGRAM'];
const LINK_TYPE_LABELS = { H5: 'H5链接', MINI_PROGRAM: '小程序链接' };

// 会员
const MEMBERSHIP_STATUS = { ACTIVE: 'ACTIVE', EXPIRED: 'EXPIRED', REFUNDED: 'REFUNDED' };
const MEMBERSHIP_STATUS_LABELS = { ACTIVE: '生效中', EXPIRED: '已过期', REFUNDED: '已退卡' };

// 收支概览 · 订单佣金状态（分佣后台佣金结果的订单级合并状态）
const COMMISSION_STATUS = {
  NONE: 'NONE', PENDING: 'PENDING', SETTLING: 'SETTLING', SETTLED: 'SETTLED',
  FAILED: 'FAILED', FROZEN: 'FROZEN', REVOKED: 'REVOKED', OFFSET: 'OFFSET',
};
const COMMISSION_STATUS_LABELS = {
  NONE: '无归属', PENDING: '待结算', SETTLING: '分账中', SETTLED: '已分账',
  FAILED: '分账失败', FROZEN: '冻结', REVOKED: '已撤销', OFFSET: '待抵扣',
};

module.exports = {
  SCENIC_LEVELS, SCENIC_LEVEL_LABELS,
  CARD_TYPE, CARD_TYPE_LABELS,
  PRODUCT_STATUS, PRODUCT_STATUS_LABELS,
  EFFECTIVE_MODE, EFFECTIVE_MODE_LABELS,
  VALID_TYPE, VALID_TYPE_LABELS,
  PLAN_STATUS, PLAN_STATUS_LABELS, PLAN_CHANNELS, PLAN_CHANNEL_LABELS, PLAN_AUDIENCES, PLAN_AUDIENCE_LABELS,
  REDEEM_VALID, REDEEM_VALID_LABELS, REDEEM_BATCH_STATUS, REDEEM_BATCH_STATUS_LABELS, CODE_STATUS, CODE_STATUS_LABELS,
  ORDER_TYPE, ORDER_TYPE_LABELS, PAY_STATUS, PAY_STATUS_LABELS, FULFILL_STATUS, FULFILL_STATUS_LABELS, CLOSE_TYPE_LABELS,
  PAY_CHANNELS, PAY_CHANNEL_LABELS, PAY_METHOD_LABELS,
  VIRTUAL_ITEM_CHANNELS, VIRTUAL_ITEM_CHANNEL_LABELS, PLAN_PAY_CHANNELS, PAY_ENTRIES,
  CONTENT_LOCALES, CONTENT_LOCALE_CODES,
  USER_CHANNELS, USER_CHANNEL_LABELS,
  MEMBERSHIP_STATUS, MEMBERSHIP_STATUS_LABELS,
  COMMISSION_STATUS, COMMISSION_STATUS_LABELS,
  CONTENT_TYPES, CONTENT_TYPE_LABELS, LINK_TYPES, LINK_TYPE_LABELS,
};
