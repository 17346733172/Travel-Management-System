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
Object.defineProperty(exports, "__esModule", { value: true });
exports.DocumentsService = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const document_constants_1 = require("../../common/constants/document.constants");
const money_util_1 = require("../../common/utils/money.util");
const prisma_service_1 = require("../../prisma/prisma.service");
const REQUEST_TEMPLATES = [
    client_1.TemplateType.TRAVEL_REQUEST,
    client_1.TemplateType.PETTY_CASH,
    client_1.TemplateType.TEAM_BUILDING_REQUEST,
    client_1.TemplateType.PERSONAL_LOAN,
];
let DocumentsService = class DocumentsService {
    prisma;
    constructor(prisma) {
        this.prisma = prisma;
    }
    serializeDoc(doc) {
        return {
            ...doc,
            amount: doc.amount?.toString?.() ?? '0.00',
            templateLabel: document_constants_1.TEMPLATE_LABEL_MAP[doc.templateType] || doc.templateType,
            statusLabel: document_constants_1.STATUS_LABEL_MAP[doc.status] || doc.status,
            invoices: Array.isArray(doc.invoices)
                ? doc.invoices.map((inv) => ({
                    ...inv,
                    amount: inv.amount?.toString?.() ?? '0.00',
                }))
                : undefined,
            approvalLogs: Array.isArray(doc.approvalLogs)
                ? doc.approvalLogs.map((log) => ({
                    ...log,
                    actionLabel: document_constants_1.ACTION_LABEL_MAP[log.action] || log.action,
                }))
                : undefined,
        };
    }
    async resolveInitialApprover(applicantId, department, role) {
        if (role === client_1.UserRole.EMPLOYEE) {
            const deptManager = await this.prisma.user.findFirst({
                where: { role: client_1.UserRole.MANAGER, department },
            });
            if (deptManager)
                return deptManager.id;
            const anyManager = await this.prisma.user.findFirst({
                where: { role: client_1.UserRole.MANAGER },
            });
            if (anyManager)
                return anyManager.id;
        }
        const finance = await this.prisma.user.findFirst({
            where: { role: client_1.UserRole.FINANCE, id: { not: applicantId } },
        });
        if (finance)
            return finance.id;
        return applicantId;
    }
    async list(userId, role, scope = 'mine', keyword) {
        const searchFilter = keyword?.trim()
            ? {
                OR: [
                    { title: { contains: keyword.trim(), mode: 'insensitive' } },
                    { docNo: { contains: keyword.trim(), mode: 'insensitive' } },
                ],
            }
            : {};
        if (scope === 'trash') {
            const docs = await this.prisma.document.findMany({
                where: {
                    applicantId: userId,
                    deletedAt: { not: null },
                    ...searchFilter,
                },
                include: {
                    applicant: { select: { id: true, name: true, department: true, title: true } },
                    currentApprover: { select: { id: true, name: true, role: true } },
                },
                orderBy: { deletedAt: 'desc' },
            });
            return docs.map((d) => this.serializeDoc(d));
        }
        let where = { deletedAt: null, ...searchFilter };
        switch (scope) {
            case 'mine':
                where.applicantId = userId;
                break;
            case 'pending_approval':
                where.currentApproverId = userId;
                where.status = client_1.DocumentStatus.PENDING_APPROVAL;
                break;
            case 'requests':
                where.applicantId = userId;
                where.templateType = { in: REQUEST_TEMPLATES };
                break;
            case 'to_print':
                where.applicantId = userId;
                where.isPrinted = false;
                where.status = { in: [client_1.DocumentStatus.PENDING_PAYMENT, client_1.DocumentStatus.COMPLETED] };
                break;
            case 'to_pay':
                where.status = client_1.DocumentStatus.PENDING_PAYMENT;
                if (role !== client_1.UserRole.FINANCE) {
                    where.OR = [{ currentApproverId: userId }, { applicantId: userId }];
                }
                break;
            case 'completed':
                where.status = client_1.DocumentStatus.COMPLETED;
                where.OR = [
                    { applicantId: userId },
                    ...(role === client_1.UserRole.FINANCE ? [{}] : [{ currentApproverId: userId }]),
                ];
                if (role === client_1.UserRole.FINANCE) {
                    delete where.OR;
                }
                break;
            case 'approved_by_me':
                where.approvalLogs = {
                    some: {
                        approverId: userId,
                        action: { in: [client_1.ApprovalAction.APPROVE, client_1.ApprovalAction.REJECT, client_1.ApprovalAction.PAY] },
                    },
                };
                break;
            case 'cc_me':
                where.ccUserIds = { array_contains: [userId] };
                break;
        }
        const docs = await this.prisma.document.findMany({
            where,
            include: {
                applicant: { select: { id: true, name: true, department: true, title: true } },
                currentApprover: { select: { id: true, name: true, role: true } },
            },
            orderBy: { createdAt: 'desc' },
        });
        return docs.map((d) => this.serializeDoc(d));
    }
    async create(userId, dto) {
        const applicant = await this.prisma.user.findUnique({ where: { id: userId } });
        if (!applicant) {
            throw new common_1.NotFoundException('用户不存在');
        }
        const amountDec = (0, money_util_1.toDecimal)(dto.amount);
        if (amountDec.lte(0)) {
            throw new common_1.BadRequestException('单据金额必须大于 0');
        }
        const prefix = document_constants_1.TEMPLATE_PREFIX_MAP[dto.templateType] || 'DOC';
        const now = new Date();
        const datePart = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
        const randomPart = String(Math.floor(1000 + Math.random() * 9000));
        const docNo = `${prefix}${datePart}${randomPart}`;
        const nextApproverId = await this.resolveInitialApprover(applicant.id, applicant.department, applicant.role);
        const period = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        const created = await this.prisma.$transaction(async (tx) => {
            let computedAmount = (0, money_util_1.formatMoney)(amountDec);
            if (dto.invoiceIds && dto.invoiceIds.length > 0) {
                const invoices = await tx.invoice.findMany({
                    where: {
                        id: { in: dto.invoiceIds },
                        userId: applicant.id,
                    },
                });
                if (invoices.length !== dto.invoiceIds.length) {
                    throw new common_1.BadRequestException('存在无效或不属于当前用户的发票');
                }
                const alreadyUsed = invoices.find((inv) => inv.status !== client_1.InvoiceStatus.UNUSED);
                if (alreadyUsed) {
                    throw new common_1.BadRequestException(`发票 ${alreadyUsed.invoiceNo} 已被占用或已报销，不能重复关联`);
                }
                const invoiceSum = (0, money_util_1.addMoney)(...invoices.map((i) => i.amount));
                if ((0, money_util_1.toDecimal)(invoiceSum).gt(amountDec)) {
                    computedAmount = invoiceSum;
                }
            }
            const doc = await tx.document.create({
                data: {
                    docNo,
                    templateType: dto.templateType,
                    category: dto.category,
                    title: dto.title.trim(),
                    amount: computedAmount,
                    status: client_1.DocumentStatus.PENDING_APPROVAL,
                    applicantId: applicant.id,
                    currentApproverId: nextApproverId,
                    ccUserIds: dto.ccUserIds ?? [],
                    formData: (dto.formData ?? {}),
                    isPrinted: false,
                },
                include: {
                    applicant: { select: { id: true, name: true, department: true, title: true } },
                    currentApprover: { select: { id: true, name: true, role: true } },
                },
            });
            if (dto.invoiceIds && dto.invoiceIds.length > 0) {
                await tx.invoice.updateMany({
                    where: { id: { in: dto.invoiceIds } },
                    data: {
                        status: client_1.InvoiceStatus.IN_USE,
                        documentId: doc.id,
                    },
                });
            }
            await tx.approvalLog.create({
                data: {
                    documentId: doc.id,
                    approverId: applicant.id,
                    action: client_1.ApprovalAction.SUBMIT,
                    comment: `提交${document_constants_1.TEMPLATE_LABEL_MAP[dto.templateType]}`,
                },
            });
            const deptBudget = await tx.budget.findUnique({
                where: {
                    scopeType_scopeName_period: {
                        scopeType: client_1.BudgetScope.DEPARTMENT,
                        scopeName: applicant.department,
                        period,
                    },
                },
            });
            if (deptBudget) {
                await tx.budget.update({
                    where: { id: deptBudget.id },
                    data: {
                        frozenAmount: (0, money_util_1.addMoney)(deptBudget.frozenAmount, computedAmount),
                    },
                });
            }
            return doc;
        });
        return this.serializeDoc(created);
    }
    async findOne(id) {
        const doc = await this.prisma.document.findUnique({
            where: { id },
            include: {
                applicant: { select: { id: true, name: true, department: true, title: true } },
                currentApprover: { select: { id: true, name: true, role: true } },
                invoices: true,
                approvalLogs: {
                    include: {
                        approver: { select: { id: true, name: true, role: true, title: true } },
                    },
                    orderBy: { createdAt: 'asc' },
                },
            },
        });
        if (!doc) {
            throw new common_1.NotFoundException('单据不存在');
        }
        return this.serializeDoc(doc);
    }
    async markPrinted(id) {
        const doc = await this.prisma.document.findUnique({ where: { id } });
        if (!doc)
            throw new common_1.NotFoundException('单据不存在');
        const updated = await this.prisma.document.update({
            where: { id },
            data: { isPrinted: true },
        });
        return this.serializeDoc(updated);
    }
    async softDelete(id, userId) {
        const doc = await this.prisma.document.findUnique({ where: { id } });
        if (!doc)
            throw new common_1.NotFoundException('单据不存在');
        if (doc.applicantId !== userId) {
            throw new common_1.ForbiddenException('仅发起人可将单据移入回收站');
        }
        const updated = await this.prisma.document.update({
            where: { id },
            data: { deletedAt: new Date() },
        });
        return this.serializeDoc(updated);
    }
    async restore(id, userId) {
        const doc = await this.prisma.document.findUnique({ where: { id } });
        if (!doc)
            throw new common_1.NotFoundException('单据不存在');
        if (doc.applicantId !== userId) {
            throw new common_1.ForbiddenException('仅发起人可恢复单据');
        }
        const updated = await this.prisma.document.update({
            where: { id },
            data: { deletedAt: null },
        });
        return this.serializeDoc(updated);
    }
    async permanentDelete(id, userId) {
        const doc = await this.prisma.document.findUnique({ where: { id } });
        if (!doc)
            throw new common_1.NotFoundException('单据不存在');
        if (doc.applicantId !== userId) {
            throw new common_1.ForbiddenException('仅发起人可彻底删除单据');
        }
        await this.prisma.$transaction(async (tx) => {
            await tx.invoice.updateMany({
                where: { documentId: id },
                data: { documentId: null, status: client_1.InvoiceStatus.UNUSED },
            });
            await tx.document.delete({ where: { id } });
        });
        return { success: true };
    }
    async exportCsv(userId, role) {
        const where = { deletedAt: null };
        if (role !== client_1.UserRole.FINANCE) {
            where.applicantId = userId;
        }
        const docs = await this.prisma.document.findMany({
            where,
            include: {
                applicant: { select: { name: true, department: true } },
            },
            orderBy: { createdAt: 'desc' },
        });
        const header = ['单据编号', '单据类型', '标题', '金额(元)', '状态', '申请人', '所属部门', '是否已打印', '创建时间'];
        const rows = docs.map((d) => [
            d.docNo,
            document_constants_1.TEMPLATE_LABEL_MAP[d.templateType],
            `"${String(d.title).replace(/"/g, '""')}"`,
            d.amount.toString(),
            document_constants_1.STATUS_LABEL_MAP[d.status],
            d.applicant.name,
            d.applicant.department,
            d.isPrinted ? '是' : '否',
            d.createdAt.toISOString().slice(0, 19).replace('T', ' '),
        ]);
        return '\uFEFF' + [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    }
};
exports.DocumentsService = DocumentsService;
exports.DocumentsService = DocumentsService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], DocumentsService);
//# sourceMappingURL=documents.service.js.map