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
exports.QuickNotesService = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const money_util_1 = require("../../common/utils/money.util");
const prisma_service_1 = require("../../prisma/prisma.service");
const documents_service_1 = require("../documents/documents.service");
let QuickNotesService = class QuickNotesService {
    prisma;
    documentsService;
    constructor(prisma, documentsService) {
        this.prisma = prisma;
        this.documentsService = documentsService;
    }
    serialize(note) {
        return {
            ...note,
            amount: note.amount?.toString?.() ?? '0.00',
        };
    }
    async list(userId) {
        const notes = await this.prisma.quickNote.findMany({
            where: { userId },
            orderBy: { createdAt: 'desc' },
        });
        return notes.map((n) => this.serialize(n));
    }
    async create(userId, dto) {
        const amountDec = (0, money_util_1.toDecimal)(dto.amount);
        if (amountDec.lte(0)) {
            throw new common_1.BadRequestException('记账金额必须大于 0');
        }
        const note = await this.prisma.quickNote.create({
            data: {
                userId,
                expenseType: dto.expenseType.trim(),
                amount: (0, money_util_1.formatMoney)(amountDec),
                occurredAt: new Date(dto.occurredAt),
                remark: dto.remark?.trim() || null,
            },
        });
        return this.serialize(note);
    }
    async remove(id, userId) {
        const note = await this.prisma.quickNote.findUnique({ where: { id } });
        if (!note || note.userId !== userId) {
            throw new common_1.NotFoundException('随手记记录不存在');
        }
        await this.prisma.quickNote.delete({ where: { id } });
        return { success: true };
    }
    async convertToDocument(id, userId) {
        const note = await this.prisma.quickNote.findUnique({ where: { id } });
        if (!note || note.userId !== userId) {
            throw new common_1.NotFoundException('随手记记录不存在');
        }
        if (note.convertedDocId) {
            throw new common_1.BadRequestException('该随手记已转为报销单，请勿重复转换');
        }
        const doc = await this.documentsService.create(userId, {
            templateType: client_1.TemplateType.DAILY_EXPENSE,
            category: client_1.ExpenseCategory.PERSONAL,
            title: `${note.expenseType}${note.remark ? ' - ' + note.remark : ''}`,
            amount: note.amount.toString(),
            formData: {
                expenseType: note.expenseType,
                occurredAt: note.occurredAt.toISOString().slice(0, 10),
                reason: note.remark || '随手记转日常报销',
                fromQuickNoteId: note.id,
            },
        });
        await this.prisma.quickNote.update({
            where: { id: note.id },
            data: { convertedDocId: doc.id },
        });
        return doc;
    }
};
exports.QuickNotesService = QuickNotesService;
exports.QuickNotesService = QuickNotesService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        documents_service_1.DocumentsService])
], QuickNotesService);
//# sourceMappingURL=quick-notes.service.js.map