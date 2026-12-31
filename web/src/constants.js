// 枚举与展示文案（与后端 server/src/utils/constants.js 保持同步）

export const SCENIC_LEVEL_OPTIONS = [
  { value: '5A', label: '5A' },
  { value: '4A', label: '4A' },
  { value: 'OTHER', label: '其他' },
];
export const SCENIC_LEVEL_LABELS = { '5A': '5A', '4A': '4A', OTHER: '其他' };

export const CARD_TYPE_OPTIONS = [
  { value: 'DURATION', label: '时长卡' },
  { value: 'COUNT', label: '次卡' },
];
export const CARD_TYPE_LABELS = { DURATION: '时长卡', COUNT: '次卡' };

export const PRODUCT_STATUS_OPTIONS = [
  { value: 'ON', label: '上架' },
  { value: 'OFF', label: '下架' },
  { value: 'HALTED', label: '停售' },
];
export const PRODUCT_STATUS_LABELS = { ON: '上架', OFF: '下架', HALTED: '停售' };
export const PRODUCT_STATUS_TAG = { ON: 'success', OFF: 'info', HALTED: 'warning' };

export const EFFECTIVE_MODE_OPTIONS = [
  { value: 'IMMEDIATE', label: '买后立即生效' },
  { value: 'SPECIFIED', label: '指定时间生效' },
];
export const VALID_TYPE_OPTIONS = [
  { value: 'D30', label: '30 天' },
  { value: 'D365', label: '365 天' },
  { value: 'PERMANENT', label: '永久有效' },
];
export const VALID_TYPE_LABELS = { D30: '30天', D365: '365天', PERMANENT: '永久有效' };

export const PLAN_CHANNEL_OPTIONS = [
  { value: 'ALL', label: '全部渠道' },
  { value: 'MINI_PROGRAM', label: '小程序' },
  { value: 'IOS', label: 'iOS' },
  { value: 'ANDROID', label: '安卓' },
  { value: 'HARMONY', label: '鸿蒙' },
  { value: 'H5', label: 'H5' },
];
// 标签映射保留 APP / OFFLINE，用于展示历史数据
export const PLAN_CHANNEL_LABELS = { ALL: '全部渠道', MINI_PROGRAM: '小程序', IOS: 'iOS', ANDROID: '安卓', HARMONY: '鸿蒙', H5: 'H5', APP: 'APP(历史)', OFFLINE: '线下导购' };

// 定价适用人群（单选：全部用户 或 指定标签）
export const PLAN_AUDIENCE_OPTIONS = [
  { value: 'ALL', label: '全部用户' },
  { value: 'NEW', label: '新客' },
  { value: 'OLD', label: '老客' },
  { value: 'EXPIRED_MEMBER', label: '过期会员' },
  { value: 'AGENT', label: '代理商' },
];
export const PLAN_AUDIENCE_LABELS = { ALL: '全部用户', NEW: '新客', OLD: '老客', EXPIRED_MEMBER: '过期会员', AGENT: '代理商' };

export const PLAN_STATUS_OPTIONS = [
  { value: 'ENABLED', label: '启用中' },
  { value: 'DISABLED', label: '已停用' },
];
export const PLAN_STATUS_LABELS = { ENABLED: '启用中', DISABLED: '已停用' };

export const REDEEM_VALID_OPTIONS = [
  { value: 'M3', label: '3 个月' },
  { value: 'M6', label: '6 个月' },
  { value: 'Y1', label: '一年' },
  { value: 'PERMANENT', label: '无期限' },
];
export const REDEEM_VALID_LABELS = { M3: '3个月', M6: '6个月', Y1: '一年', PERMANENT: '无期限' };

export const REDEEM_BATCH_STATUS_OPTIONS = [
  { value: 'ACTIVE', label: '进行中' },
  { value: 'VOID', label: '已作废' },
];
export const REDEEM_BATCH_STATUS_LABELS = { ACTIVE: '进行中', VOID: '已作废' };

export const CODE_STATUS_OPTIONS = [
  { value: 'UNUSED', label: '未使用' },
  { value: 'USED', label: '已使用' },
  { value: 'VOID', label: '已作废' },
];
export const CODE_STATUS_LABELS = { UNUSED: '未使用', USED: '已使用', VOID: '已作废' };
export const CODE_STATUS_TAG = { UNUSED: 'success', USED: 'info', VOID: 'danger' };

// 订单仅会员卡一种类型；标签映射保留 PHYSICAL/REDEEM，用于展示历史数据
export const ORDER_TYPE_OPTIONS = [
  { value: 'MEMBER_CARD', label: '会员卡购买' },
];
export const ORDER_TYPE_LABELS = { MEMBER_CARD: '会员卡购买', PHYSICAL: '实物订单', REDEEM: '兑换码兑换单' };

// 部分退款不作为筛选项；标签/颜色映射保留 PART_REFUNDED，用于展示历史数据
export const PAY_STATUS_OPTIONS = [
  { value: 'UNPAID', label: '待支付' },
  { value: 'PAID', label: '已支付' },
  { value: 'PAY_FAILED', label: '支付失败' },
  { value: 'REFUNDED', label: '已退款' },
];
export const PAY_STATUS_LABELS = { UNPAID: '待支付', PAID: '已支付', PAY_FAILED: '支付失败', REFUNDED: '已退款', PART_REFUNDED: '部分退款' };
export const PAY_STATUS_TAG = { UNPAID: 'warning', PAID: 'success', PAY_FAILED: 'info', REFUNDED: 'danger', PART_REFUNDED: 'warning' };

export const FULFILL_STATUS_LABELS = { NONE: '-', WAIT_ACTIVATE: '待开卡', ACTIVATED: '已开卡', EXCHANGED: '已兑换' };
export const CLOSE_TYPE_LABELS = { USER_CANCEL: '用户取消', ADMIN_CANCEL: '后台取消', TIMEOUT: '超时关闭' };
export const PAY_METHOD_LABELS = { WECHAT: '微信支付', REDEEM_CODE: '兑换码', APPLE_IAP: '苹果内购', ALIPAY: '支付宝支付', GOOGLE_PLAY: 'Google Play', HUAWEI_IAP: '华为内支付' };

// 支付渠道（orders.pay_channel / 支付设置）
export const PAY_CHANNEL_OPTIONS = [
  { value: 'WECHAT_PAY', label: '微信支付' },
  { value: 'WECHAT_VIRTUAL', label: '微信虚拟支付' },
  { value: 'APPLE_IAP', label: '苹果支付' },
  { value: 'ALIPAY', label: '支付宝支付' },
  { value: 'GOOGLE_PLAY', label: 'Google Play 支付' },
  { value: 'HUAWEI_IAP', label: '华为内支付' },
];
export const PAY_CHANNEL_LABELS = {
  WECHAT_PAY: '微信支付', WECHAT_VIRTUAL: '微信虚拟支付', APPLE_IAP: '苹果支付',
  ALIPAY: '支付宝支付', GOOGLE_PLAY: 'Google Play 支付', HUAWEI_IAP: '华为内支付',
};

export const USER_CHANNEL_OPTIONS = [
  { value: 'MINI_PROGRAM', label: '小程序' },
  { value: 'IOS', label: 'iOS' },
  { value: 'ANDROID', label: '安卓' },
  { value: 'HARMONY', label: '鸿蒙' },
  { value: 'H5', label: 'H5' },
];
// 标签映射保留 APP，用于展示历史数据
export const USER_CHANNEL_LABELS = { MINI_PROGRAM: '小程序', IOS: 'iOS', ANDROID: '安卓', HARMONY: '鸿蒙', H5: 'H5', APP: 'APP(历史)' };

// SKU 可售卖渠道
export const SKU_PLATFORM_OPTIONS = [
  { value: 'MINI_PROGRAM', label: '小程序' },
  { value: 'IOS', label: 'iOS' },
  { value: 'ANDROID', label: '安卓' },
  { value: 'HARMONY', label: '鸿蒙' },
  { value: 'H5', label: 'H5' },
];

export const USER_TAG_OPTIONS = [
  { value: 'MEMBER', label: '会员用户' },
  { value: 'EXPIRED_MEMBER', label: '过期会员' },
  { value: 'NORMAL', label: '普通用户' },
];

export const MEMBERSHIP_STATUS_LABELS = { ACTIVE: '生效中', EXPIRED: '已过期', REFUNDED: '已退卡' };
export const MEMBERSHIP_STATUS_TAG = { ACTIVE: 'success', EXPIRED: 'info', REFUNDED: 'danger' };
export const MEMBERSHIP_SOURCE_LABELS = { PURCHASE: '购买', REDEEM: '兑换' };

export const LOG_MODULE_OPTIONS = [
  { value: 'scenic', label: '景区管理' },
  { value: 'product', label: '商品管理' },
  { value: 'pricing', label: '定价管理' },
  { value: 'redeem', label: '兑换码管理' },
  { value: 'recommend', label: '推荐管理' },
  { value: 'content', label: '内容位管理' },
  { value: 'order', label: '订单管理' },
  { value: 'payment', label: '支付设置' },
  { value: 'virtual_item', label: '虚拟商品' },
  { value: 'settle', label: '对账结算' },
  { value: 'finance', label: '收支概览' },
  { value: 'user', label: '用户管理' },
  { value: 'system', label: '权限管理' },
  { value: 'auth', label: '登录' },
];
export const LOG_MODULE_LABELS = {
  scenic: '景区管理', product: '商品管理', pricing: '定价管理', redeem: '兑换码管理',
  recommend: '推荐管理', content: '内容位管理', order: '订单管理', payment: '支付设置', virtual_item: '虚拟商品', settle: '对账结算', finance: '收支概览', user: '用户管理',
  system: '权限管理', auth: '登录', settings: '系统设置',
};

// 内容位类型（合并广告与首页轮播图）
export const CONTENT_TYPE_OPTIONS = [
  { value: 'AD', label: '广告' },
  { value: 'BANNER', label: '首页轮播图' },
];
export const CONTENT_TYPE_LABELS = { AD: '广告', BANNER: '首页轮播图' };
export const CONTENT_TYPE_TAG = { AD: 'warning', BANNER: 'success' };

// 内容位跳转链接类型
export const LINK_TYPE_OPTIONS = [
  { value: 'H5', label: 'H5 链接' },
  { value: 'MINI_PROGRAM', label: '小程序链接' },
];
export const LINK_TYPE_LABELS = { H5: 'H5 链接', MINI_PROGRAM: '小程序链接' };

// 内容位 / 推荐位的地域范围筛选（列表用）
export const REGION_SCOPE_OPTIONS = [
  { value: 'NATIONAL', label: '仅全国通用' },
  { value: 'TARGETED', label: '仅城市定向' },
];

export const PAGE_SIZE = 20;

// 虚拟商品同步状态（sku_pay_item.sync_status）
export const VIRTUAL_SYNC_STATUS_OPTIONS = [
  { value: 'UNSET', label: '待定价' },
  { value: 'PENDING', label: '同步中' },
  { value: 'EFFECTIVE', label: '已生效' },
  { value: 'FAILED', label: '同步失败' },
];
export const VIRTUAL_SYNC_STATUS_LABELS = { UNSET: '待定价', PENDING: '同步中', EFFECTIVE: '已生效', FAILED: '同步失败' };
export const VIRTUAL_SYNC_STATUS_TAG = { UNSET: 'info', PENDING: 'warning', EFFECTIVE: 'success', FAILED: 'danger' };

// 虚拟商品渠道（多支付平台预留：ACTIVE 已接入同步流程 / RESERVED 预留未接入）
// terminal：该渠道在定价方案「适用渠道（终端）」维度下对应的终端
export const VIRTUAL_ITEM_CHANNELS = [
  { pay_channel: 'WECHAT_VIRTUAL', label: '微信虚拟支付', status: 'ACTIVE', terminal: 'MINI_PROGRAM', note: '本期已接入：小程序虚拟商品（安卓微信支付 / iOS 苹果内购）' },
  { pay_channel: 'APPLE_IAP', label: '苹果支付', status: 'RESERVED', terminal: 'IOS', note: '预留：独立 iOS App 的 App Store Connect 内购商品' },
  { pay_channel: 'GOOGLE_PLAY', label: 'Google Play 支付', status: 'RESERVED', terminal: 'ANDROID', note: '预留：海外安卓 App 的 Google Play 一次性内购商品' },
  { pay_channel: 'HUAWEI_IAP', label: '华为内支付', status: 'RESERVED', terminal: 'HARMONY', note: '预留：鸿蒙 App 内支付' },
];

// 多语言内容语言（景区/景点翻译子表 locale；中文为主表源数据）——新增语言在此加一行
export const CONTENT_LOCALES = [
  { code: 'en', label: 'English', short: 'EN' },
  { code: 'ru', label: 'Русский', short: 'RU' },
];

// 定价方案适用支付渠道（ALL=全部支付渠道）
export const PLAN_PAY_CHANNEL_OPTIONS = [
  { value: 'ALL', label: '全部支付渠道' },
  { value: 'WECHAT_PAY', label: '微信支付' },
  { value: 'WECHAT_VIRTUAL', label: '微信虚拟支付' },
  { value: 'APPLE_IAP', label: '苹果支付' },
  { value: 'ALIPAY', label: '支付宝支付' },
  { value: 'GOOGLE_PLAY', label: 'Google Play 支付' },
  { value: 'HUAWEI_IAP', label: '华为内支付' },
];
export const PLAN_PAY_CHANNEL_LABELS = Object.fromEntries(PLAN_PAY_CHANNEL_OPTIONS.map(o => [o.value, o.label]));

// 对账结算
export const SETTLE_STATUS_OPTIONS = [
  { value: 'CLEAN', label: '已对账' },
  { value: 'DIFF', label: '有差异' },
];
export const SETTLE_STATUS_LABELS = { CLEAN: '已对账', DIFF: '有差异' };
export const SETTLE_STATUS_TAG = { CLEAN: 'success', DIFF: 'danger' };
export const SETTLE_DIFF_OPTIONS = [
  { value: 'MATCH', label: '平账' },
  { value: 'AMOUNT_DIFF', label: '金额不一致' },
  { value: 'NO_ORDER', label: '有账无单' },
];
export const SETTLE_DIFF_LABELS = { MATCH: '平账', AMOUNT_DIFF: '金额不一致', NO_ORDER: '有账无单' };
export const SETTLE_DIFF_TAG = { MATCH: 'success', AMOUNT_DIFF: 'warning', NO_ORDER: 'danger' };

// 收支概览 · 订单佣金状态（与分佣后台佣金结果一致）
export const COMMISSION_STATUS_OPTIONS = [
  { value: 'NONE', label: '无归属' },
  { value: 'PENDING', label: '待结算' },
  { value: 'SETTLING', label: '分账中' },
  { value: 'SETTLED', label: '已分账' },
  { value: 'FAILED', label: '分账失败' },
  { value: 'FROZEN', label: '冻结' },
  { value: 'REVOKED', label: '已撤销' },
  { value: 'OFFSET', label: '待抵扣' },
];
export const COMMISSION_STATUS_LABELS = Object.fromEntries(COMMISSION_STATUS_OPTIONS.map(o => [o.value, o.label]));
export const COMMISSION_STATUS_TAG = {
  NONE: 'info', PENDING: 'warning', SETTLING: 'warning', SETTLED: 'success',
  FAILED: 'danger', FROZEN: 'danger', REVOKED: 'info', OFFSET: 'danger',
};
