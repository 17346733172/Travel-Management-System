import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ExpenseCategory, TemplateType } from '@prisma/client';
import { formatMoney, toDecimal } from '../../common/utils/money.util';
import { PrismaService } from '../../prisma/prisma.service';
import { DocumentsService } from '../documents/documents.service';
import { CreateQuickNoteDto } from './dto/create-quick-note.dto';

@Injectable()
export class QuickNotesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly documentsService: DocumentsService,
  ) {}

  private serialize(note: any) {
    return {
      ...note,
      amount: note.amount?.toString?.() ?? '0.00',
    };
  }

  async list(userId: string) {
    const notes = await this.prisma.quickNote.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
    return notes.map((n) => this.serialize(n));
  }

  async create(userId: string, dto: CreateQuickNoteDto) {
    const amountDec = toDecimal(dto.amount);
    if (amountDec.lte(0)) {
      throw new BadRequestException('记账金额必须大于 0');
    }

    const note = await this.prisma.quickNote.create({
      data: {
        userId,
        expenseType: dto.expenseType.trim(),
        amount: formatMoney(amountDec),
        occurredAt: new Date(dto.occurredAt),
        remark: dto.remark?.trim() || null,
      },
    });
    return this.serialize(note);
  }

  async remove(id: string, userId: string) {
    const note = await this.prisma.quickNote.findUnique({ where: { id } });
    if (!note || note.userId !== userId) {
      throw new NotFoundException('随手记记录不存在');
    }
    await this.prisma.quickNote.delete({ where: { id } });
    return { success: true };
  }

  async convertToDocument(id: string, userId: string) {
    const note = await this.prisma.quickNote.findUnique({ where: { id } });
    if (!note || note.userId !== userId) {
      throw new NotFoundException('随手记记录不存在');
    }
    if (note.convertedDocId) {
      throw new BadRequestException('该随手记已转为报销单，请勿重复转换');
    }

    const doc = await this.documentsService.create(userId, {
      templateType: TemplateType.DAILY_EXPENSE,
      category: ExpenseCategory.PERSONAL,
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
}
