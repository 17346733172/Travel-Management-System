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
exports.ApprovalsService = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const decimal_js_1 = __importDefault(require("decimal.js"));
const money_util_1 = require("../../common/utils/money.util");
const prisma_service_1 = require("../../prisma/prisma.service");
let ApprovalsService = class ApprovalsService {
    prisma;
    constructor(prisma) {
        this.prisma = prisma;
    }
    async handleAction(documentId, operatorId, operatorRole, dto) {
        const doc = await this.prisma.document.findUnique({
            where: { id: documentId },
            include: {
                applicant: true,
            },
        });
        if (!doc || doc.deletedAt) {
            throw new common_1.NotFoundException('单据不存在或已被移入回收站');
        }
        const period = `${doc.createdAt.getFullYear()}-${String(doc.createdAt.getMonth() + 1).padStart(2, '0')}`;
        return this.prisma.$transaction(async (tx) => {
            const deptBudget = await tx.budget.findUnique({
                where: {
                    scopeType_scopeName_period: {
                        scopeType: client_1.BudgetScope.DEPARTMENT,
                        scopeName: doc.applicant.department,
                        period,
                    },
                },
            });
            if (dto.action === 'APPROVE') {
                if (doc.status !== client_1.DocumentStatus.PENDING_APPROVAL) {
                    throw new common_1.BadRequestException('当前单据不在审批中状态');
                }
                if (doc.currentApproverId !== operatorId &&
                    operatorRole === client_1.UserRole.EMPLOYEE) {
                    throw new common_1.ForbiddenException('您不是当前审批人，无权执行同意操作');
                }
                const finance = await tx.user.findFirst({
                    where: { role: client_1.UserRole.FINANCE },
                });
                await tx.approvalLog.create({
                    data: {
                        documentId: doc.id,
                        approverId: operatorId,
                        action: client_1.ApprovalAction.APPROVE,
                        comment: dto.comment?.trim() || '审批通过，转财务待支付',
                    },
                });
                return tx.document.update({
                    where: { id: doc.id },
                    data: {
                        status: client_1.DocumentStatus.PENDING_PAYMENT,
                        currentApproverId: finance?.id ?? null,
                    },
                });
            }
            if (dto.action === 'REJECT') {
                if (doc.status !== client_1.DocumentStatus.PENDING_APPROVAL &&
                    doc.status !== client_1.DocumentStatus.PENDING_PAYMENT) {
                    throw new common_1.BadRequestException('当前单据状态不可驳回');
                }
                if (doc.currentApproverId !== operatorId &&
                    operatorRole === client_1.UserRole.EMPLOYEE) {
                    throw new common_1.ForbiddenException('您无权驳回该单据');
                }
                await tx.approvalLog.create({
                    data: {
                        documentId: doc.id,
                        approverId: operatorId,
                        action: client_1.ApprovalAction.REJECT,
                        comment: dto.comment?.trim() || '单据信息有误，已驳回',
                    },
                });
                await tx.invoice.updateMany({
                    where: { documentId: doc.id },
                    data: {
                        status: client_1.InvoiceStatus.UNUSED,
                        documentId: null,
                    },
                });
                if (deptBudget) {
                    const nextFrozen = decimal_js_1.default.max(0, (0, money_util_1.toDecimal)((0, money_util_1.subMoney)(deptBudget.frozenAmount, doc.amount))).toFixed(2);
                    await tx.budget.update({
                        where: { id: deptBudget.id },
                        data: { frozenAmount: nextFrozen },
                    });
                }
                return tx.document.update({
                    where: { id: doc.id },
                    data: {
                        status: client_1.DocumentStatus.REJECTED,
                        currentApproverId: null,
                    },
                });
            }
            if (doc.status !== client_1.DocumentStatus.PENDING_PAYMENT) {
                throw new common_1.BadRequestException('仅待支付状态单据可确认支付');
            }
            if (operatorRole !== client_1.UserRole.FINANCE && doc.currentApproverId !== operatorId) {
                throw new common_1.ForbiddenException('仅财务人员或当前处理人可执行付款');
            }
            const paySerial = `PAY${Date.now().toString().slice(-8)}`;
            await tx.approvalLog.create({
                data: {
                    documentId: doc.id,
                    approverId: operatorId,
                    action: client_1.ApprovalAction.PAY,
                    comment: dto.comment?.trim() || `已完成支付打款，流水号 ${paySerial}`,
                },
            });
            await tx.invoice.updateMany({
                where: { documentId: doc.id },
                data: { status: client_1.InvoiceStatus.REIMBURSED },
            });
            if (deptBudget) {
                const nextFrozen = decimal_js_1.default.max(0, (0, money_util_1.toDecimal)((0, money_util_1.subMoney)(deptBudget.frozenAmount, doc.amount))).toFixed(2);
                const nextUsed = (0, money_util_1.addMoney)(deptBudget.usedAmount, doc.amount);
                await tx.budget.update({
                    where: { id: deptBudget.id },
                    data: {
                        frozenAmount: nextFrozen,
                        usedAmount: nextUsed,
                    },
                });
            }
            return tx.document.update({
                where: { id: doc.id },
                data: {
                    status: client_1.DocumentStatus.COMPLETED,
                    currentApproverId: null,
                },
            });
        });
    }
};
exports.ApprovalsService = ApprovalsService;
exports.ApprovalsService = ApprovalsService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], ApprovalsService);
//# sourceMappingURL=approvals.service.js.map