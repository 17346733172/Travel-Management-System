"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ReportsService = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const decimal_js_1 = __importDefault(require("decimal.js"));
const document_constants_1 = require("../../common/constants/document.constants");
const money_util_1 = require("../../common/utils/money.util");
const prisma_service_1 = require("../../prisma/prisma.service");
let ReportsService = class ReportsService {
    prisma;
    constructor(prisma) {
        this.prisma = prisma;
    }
    resolveDateWindow(range, startDate, endDate) {
        const now = new Date();
        const y = now.getFullYear();
        const m = now.getMonth();
        if (range === 'custom' && startDate && endDate) {
            return {
                start: new Date(`${startDate}T00:00:00`),
                end: new Date(`${endDate}T23:59:59`),
            };
        }
        if (range === 'quarter') {
            const qStartMonth = Math.floor(m / 3) * 3;
            return {
                start: new Date(y, qStartMonth, 1, 0, 0, 0),
                end: new Date(y, qStartMonth + 3, 0, 23, 59, 59),
            };
        }
        if (range === 'year') {
            return {
                start: new Date(y, 0, 1, 0, 0, 0),
                end: new Date(y, 11, 31, 23, 59, 59),
            };
        }
        if (range === 'last_year') {
            return {
                start: new Date(y - 1, 0, 1, 0, 0, 0),
                end: new Date(y - 1, 11, 31, 23, 59, 59),
            };
        }
        return {
            start: new Date(y, m, 1, 0, 0, 0),
            end: new Date(y, m + 1, 0, 23, 59, 59),
        };
    }
    async getPersonalReport(userId, range = 'month', startDate, endDate) {
        const { start, end } = this.resolveDateWindow(range, startDate, endDate);
        const docs = await this.prisma.document.findMany({
            where: {
                deletedAt: null,
                createdAt: { gte: start, lte: end },
                OR: [
                    { applicantId: userId },
                    { currentApproverId: userId },
                    { approvalLogs: { some: { approverId: userId } } },
                ],
            },
            orderBy: { createdAt: 'asc' },
        });
        const buckets = [];
        if (range === 'month') {
            buckets.push({ label: '1-7日', match: (d) => d.getDate() <= 7 }, { label: '8-14日', match: (d) => d.getDate() >= 8 && d.getDate() <= 14 }, { label: '15-21日', match: (d) => d.getDate() >= 15 && d.getDate() <= 21 }, { label: '22-31日', match: (d) => d.getDate() >= 22 });
        }
        else if (range === 'quarter') {
            const startM = start.getMonth();
            for (let i = 0; i < 3; i++) {
                const targetM = startM + i;
                buckets.push({
                    label: `${targetM + 1}月`,
                    match: (d) => d.getMonth() === targetM,
                });
            }
        }
        else {
            for (let q = 0; q < 4; q++) {
                buckets.push({
                    label: `Q${q + 1}`,
                    match: (d) => Math.floor(d.getMonth() / 3) === q,
                });
            }
        }
        const trend = buckets.map((bucket) => {
            let inProgress = new decimal_js_1.default(0);
            let completed = new decimal_js_1.default(0);
            for (const doc of docs) {
                if (!bucket.match(doc.createdAt))
                    continue;
                if (doc.status === client_1.DocumentStatus.PENDING_APPROVAL ||
                    doc.status === client_1.DocumentStatus.PENDING_PAYMENT) {
                    inProgress = inProgress.plus((0, money_util_1.toDecimal)(doc.amount));
                }
                else if (doc.status === client_1.DocumentStatus.COMPLETED) {
                    completed = completed.plus((0, money_util_1.toDecimal)(doc.amount));
                }
            }
            return {
                label: bucket.label,
                inProgress: Number(inProgress.toFixed(2)),
                completed: Number(completed.toFixed(2)),
            };
        });
        const map = new Map();
        let totalAmountDec = new decimal_js_1.default(0);
        for (const doc of docs) {
            if (doc.status === client_1.DocumentStatus.REJECTED)
                continue;
            const amt = (0, money_util_1.toDecimal)(doc.amount);
            totalAmountDec = totalAmountDec.plus(amt);
            const prev = map.get(doc.templateType) || { amount: new decimal_js_1.default(0), count: 0 };
            map.set(doc.templateType, {
                amount: prev.amount.plus(amt),
                count: prev.count + 1,
            });
        }
        const distributionItems = Array.from(map.entries()).map(([type, stat]) => ({
            type,
            label: document_constants_1.TEMPLATE_LABEL_MAP[type],
            amount: stat.amount.toFixed(2),
            numericAmount: Number(stat.amount.toFixed(2)),
            count: stat.count,
            percentage: totalAmountDec.gt(0)
                ? Number(stat.amount.div(totalAmountDec).mul(100).toFixed(1))
                : 0,
        }));
        return {
            range,
            startDate: start.toISOString().slice(0, 10),
            endDate: end.toISOString().slice(0, 10),
            trend,
            distribution: {
                totalAmount: totalAmountDec.toFixed(2),
                totalCount: docs.filter((d) => d.status !== client_1.DocumentStatus.REJECTED).length,
                items: distributionItems,
            },
            details: docs.map((d) => ({
                id: d.id,
                docNo: d.docNo,
                title: d.title,
                templateLabel: document_constants_1.TEMPLATE_LABEL_MAP[d.templateType],
                amount: d.amount.toString(),
                status: d.status,
                createdAt: d.createdAt,
            })),
        };
    }
    async getBudgetReport(range = 'month') {
        const budgets = await this.prisma.budget.findMany({
            orderBy: [{ scopeType: 'asc' }, { period: 'desc' }],
        });
        const filtered = budgets.filter((b) => {
            if (range === 'quarter')
                return b.period.includes('-Q');
            if (range === 'year' || range === 'last_year')
                return true;
            return !b.period.includes('-Q');
        });
        const list = (filtered.length > 0 ? filtered : budgets).map((b) => {
            const total = (0, money_util_1.toDecimal)(b.totalAmount);
            const used = (0, money_util_1.toDecimal)(b.usedAmount);
            const frozen = (0, money_util_1.toDecimal)(b.frozenAmount);
            const occupied = (0, money_util_1.addMoney)(used, frozen);
            const remaining = decimal_js_1.default.max(0, (0, money_util_1.toDecimal)((0, money_util_1.subMoney)(total, occupied))).toFixed(2);
            const usageRate = total.gt(0)
                ? Number((0, money_util_1.toDecimal)(occupied).div(total).mul(100).toFixed(1))
                : 0;
            return {
                id: b.id,
                scopeType: b.scopeType,
                scopeLabel: b.scopeType === 'DEPARTMENT' ? '部门预算' : '个人预算',
                scopeName: b.scopeName,
                period: b.period,
                totalAmount: total.toFixed(2),
                usedAmount: used.toFixed(2),
                frozenAmount: frozen.toFixed(2),
                remainingAmount: remaining,
                usageRate,
            };
        });
        return {
            range,
            items: list,
        };
    }
};
exports.ReportsService = ReportsService;
exports.ReportsService = ReportsService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], ReportsService);
//# sourceMappingURL=reports.service.js.map