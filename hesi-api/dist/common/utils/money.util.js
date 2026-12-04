"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.toDecimal = toDecimal;
exports.addMoney = addMoney;
exports.subMoney = subMoney;
exports.formatMoney = formatMoney;
const decimal_js_1 = __importDefault(require("decimal.js"));
function toDecimal(value) {
    if (value === null || value === undefined || value === '') {
        return new decimal_js_1.default(0);
    }
    return new decimal_js_1.default(value.toString());
}
function addMoney(...values) {
    return values
        .reduce((acc, val) => acc.plus(toDecimal(val)), new decimal_js_1.default(0))
        .toFixed(2);
}
function subMoney(a, b) {
    return toDecimal(a).minus(toDecimal(b)).toFixed(2);
}
function formatMoney(value) {
    return toDecimal(value).toFixed(2);
}
//# sourceMappingURL=money.util.js.map