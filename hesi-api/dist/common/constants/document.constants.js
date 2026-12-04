"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.INVOICE_STATUS_LABEL_MAP = exports.INVOICE_TYPE_LABEL_MAP = exports.ACTION_LABEL_MAP = exports.STATUS_LABEL_MAP = exports.TEMPLATE_PREFIX_MAP = exports.TEMPLATE_LABEL_MAP = void 0;
exports.TEMPLATE_LABEL_MAP = {
    TRAVEL_EXPENSE: '差旅报销单',
    TRAVEL_REQUEST: '差旅申请单',
    PERSONAL_LOAN: '个人借款单',
    DAILY_EXPENSE: '日常报销单',
    PETTY_CASH: '备用金申请',
    TEAM_BUILDING_EXPENSE: '团建报销',
    TEAM_BUILDING_REQUEST: '团建申请',
};
exports.TEMPLATE_PREFIX_MAP = {
    TRAVEL_EXPENSE: 'CLB',
    TRAVEL_REQUEST: 'CLS',
    PERSONAL_LOAN: 'JK',
    DAILY_EXPENSE: 'RC',
    PETTY_CASH: 'BYJ',
    TEAM_BUILDING_EXPENSE: 'TJB',
    TEAM_BUILDING_REQUEST: 'TJS',
};
exports.STATUS_LABEL_MAP = {
    DRAFT: '草稿',
    PENDING_APPROVAL: '审批中',
    PENDING_PAYMENT: '待支付',
    COMPLETED: '已完成',
    REJECTED: '已驳回',
};
exports.ACTION_LABEL_MAP = {
    SUBMIT: '提交单据',
    APPROVE: '审批同意',
    REJECT: '驳回单据',
    PAY: '确认支付',
};
exports.INVOICE_TYPE_LABEL_MAP = {
    E_VAT_NORMAL: '电子普通发票',
    E_VAT_SPECIAL: '电子专用发票',
    TRAIN_TICKET: '铁路电子客票',
    RIDE_ITINERARY: '网约车行程单',
};
exports.INVOICE_STATUS_LABEL_MAP = {
    UNUSED: '未使用',
    IN_USE: '报销中',
    REIMBURSED: '已报销',
};
//# sourceMappingURL=document.constants.js.map