import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ApprovalAction,
  BudgetScope,
  DocumentStatus,
  InvoiceStatus,
  TemplateType,
  UserRole,
} from '@prisma/client';
import {
  ACTION_LABEL_MAP,
  STATUS_LABEL_MAP,
  TEMPLATE_LABEL_MAP,
  TEMPLATE_PREFIX_MAP,
} from '../../common/constants/document.constants';
import { addMoney, formatMoney, toDecimal } from '../../common/utils/money.util';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateDocumentDto } from './dto/create-document.dto';

export type DocumentListScope =
  | 'mine'
  | 'pending_approval'
  | 'requests'
  | 'to_print'
  | 'cc_me'
  | 'to_pay'
  | 'completed'
  | 'approved_by_me'
  | 'trash';

const REQUEST_TEMPLATES: TemplateType[] = [
  TemplateType.TRAVEL_REQUEST,
  TemplateType.PETTY_CASH,
  TemplateType.TEAM_BUILDING_REQUEST,
  TemplateType.PERSONAL_LOAN,
];

@Injectable()
export class DocumentsService {
  constructor(private readonly prisma: PrismaService) {}

  private serializeDoc(doc: any) {
    return {
      ...doc,
      amount: doc.amount?.toString?.() ?? '0.00',
      templateLabel: TEMPLATE_LABEL_MAP[doc.templateType as TemplateType] || doc.templateType,
      statusLabel: STATUS_LABEL_MAP[doc.status as DocumentStatus] || doc.status,
      invoices: Array.isArray(doc.invoices)
        ? doc.invoices.map((inv: any) => ({
            ...inv,
            amount: inv.amount?.toString?.() ?? '0.00',
          }))
        : undefined,
      approvalLogs: Array.isArray(doc.approvalLogs)
        ? doc.approvalLogs.map((log: any) => ({
            ...log,
            actionLabel: ACTION_LABEL_MAP[log.action as ApprovalAction] || log.action,
          }))
        : undefined,
    };
  }

  private async resolveInitialApprover(applicantId: string, department: string, role: UserRole) {
    if (role === UserRole.EMPLOYEE) {
      const deptManager = await this.prisma.user.findFirst({
        where: { role: UserRole.MANAGER, department },
      });
      if (deptManager) return deptManager.id;
      const anyManager = await this.prisma.user.findFirst({
        where: { role: UserRole.MANAGER },
      });
      if (anyManager) return anyManager.id;
    }

    const finance = await this.prisma.user.findFirst({
      where: { role: UserRole.FINANCE, id: { not: applicantId } },
    });
    if (finance) return finance.id;

    return applicantId;
  }

  async list(userId: string, role: UserRole, scope: DocumentListScope = 'mine', keyword?: string) {
    const searchFilter = keyword?.trim()
      ? {
          OR: [
            { title: { contains: keyword.trim(), mode: 'insensitive' as const } },
            { docNo: { contains: keyword.trim(), mode: 'insensitive' as const } },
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

    let where: any = { deletedAt: null, ...searchFilter };

    switch (scope) {
      case 'mine':
        where.applicantId = userId;
        break;
      case 'pending_approval':
        where.currentApproverId = userId;
        where.status = DocumentStatus.PENDING_APPROVAL;
        break;
      case 'requests':
        where.applicantId = userId;
        where.templateType = { in: REQUEST_TEMPLATES };
        break;
      case 'to_print':
        where.applicantId = userId;
        where.isPrinted = false;
        where.status = { in: [DocumentStatus.PENDING_PAYMENT, DocumentStatus.COMPLETED] };
        break;
      case 'to_pay':
        where.status = DocumentStatus.PENDING_PAYMENT;
        if (role !== UserRole.FINANCE) {
          where.OR = [{ currentApproverId: userId }, { applicantId: userId }];
        }
        break;
      case 'completed':
        where.status = DocumentStatus.COMPLETED;
        where.OR = [
          { applicantId: userId },
          ...(role === UserRole.FINANCE ? [{}] : [{ currentApproverId: userId }]),
        ];
        if (role === UserRole.FINANCE) {
          delete where.OR;
        }
        break;
      case 'approved_by_me':
        where.approvalLogs = {
          some: {
            approverId: userId,
            action: { in: [ApprovalAction.APPROVE, ApprovalAction.REJECT, ApprovalAction.PAY] },
          },
        };
        break;
      case 'cc_me':
        // 使用 JSONB 数组包含查询（PostgreSQL）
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

  async create(userId: string, dto: CreateDocumentDto) {
    const applicant = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!applicant) {
      throw new NotFoundException('用户不存在');
    }

    const amountDec = toDecimal(dto.amount);
    if (amountDec.lte(0)) {
      throw new BadRequestException('单据金额必须大于 0');
    }

    const prefix = TEMPLATE_PREFIX_MAP[dto.templateType] || 'DOC';
    const now = new Date();
    const datePart = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
      now.getDate(),
    ).padStart(2, '0')}`;
    const randomPart = String(Math.floor(1000 + Math.random() * 9000));
    const docNo = `${prefix}${datePart}${randomPart}`;

    const nextApproverId = await this.resolveInitialApprover(
      applicant.id,
      applicant.department,
      applicant.role,
    );

    const period = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    const created = await this.prisma.$transaction(async (tx) => {
      let computedAmount = formatMoney(amountDec);

      if (dto.invoiceIds && dto.invoiceIds.length > 0) {
        const invoices = await tx.invoice.findMany({
          where: {
            id: { in: dto.invoiceIds },
            userId: applicant.id,
          },
        });
        if (invoices.length !== dto.invoiceIds.length) {
          throw new BadRequestException('存在无效或不属于当前用户的发票');
        }
        const alreadyUsed = invoices.find((inv) => inv.status !== InvoiceStatus.UNUSED);
        if (alreadyUsed) {
          throw new BadRequestException(`发票 ${alreadyUsed.invoiceNo} 已被占用或已报销，不能重复关联`);
        }

        const invoiceSum = addMoney(...invoices.map((i) => i.amount));
        if (toDecimal(invoiceSum).gt(amountDec)) {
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
          status: DocumentStatus.PENDING_APPROVAL,
          applicantId: applicant.id,
          currentApproverId: nextApproverId,
          ccUserIds: dto.ccUserIds ?? [],
          formData: (dto.formData ?? {}) as any,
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
            status: InvoiceStatus.IN_USE,
            documentId: doc.id,
          },
        });
      }

      await tx.approvalLog.create({
        data: {
          documentId: doc.id,
          approverId: applicant.id,
          action: ApprovalAction.SUBMIT,
          comment: `提交${TEMPLATE_LABEL_MAP[dto.templateType]}`,
        },
      });

      // 冻结部门月度预算
      const deptBudget = await tx.budget.findUnique({
        where: {
          scopeType_scopeName_period: {
            scopeType: BudgetScope.DEPARTMENT,
            scopeName: applicant.department,
            period,
          },
        },
      });
      if (deptBudget) {
        await tx.budget.update({
          where: { id: deptBudget.id },
          data: {
            frozenAmount: addMoney(deptBudget.frozenAmount, computedAmount),
          },
        });
      }

      return doc;
    });

    return this.serializeDoc(created);
  }

  async findOne(id: string) {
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
      throw new NotFoundException('单据不存在');
    }
    return this.serializeDoc(doc);
  }

  async markPrinted(id: string) {
    const doc = await this.prisma.document.findUnique({ where: { id } });
    if (!doc) throw new NotFoundException('单据不存在');

    const updated = await this.prisma.document.update({
      where: { id },
      data: { isPrinted: true },
    });
    return this.serializeDoc(updated);
  }

  async softDelete(id: string, userId: string) {
    const doc = await this.prisma.document.findUnique({ where: { id } });
    if (!doc) throw new NotFoundException('单据不存在');
    if (doc.applicantId !== userId) {
      throw new ForbiddenException('仅发起人可将单据移入回收站');
    }

    const updated = await this.prisma.document.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
    return this.serializeDoc(updated);
  }

  async restore(id: string, userId: string) {
    const doc = await this.prisma.document.findUnique({ where: { id } });
    if (!doc) throw new NotFoundException('单据不存在');
    if (doc.applicantId !== userId) {
      throw new ForbiddenException('仅发起人可恢复单据');
    }

    const updated = await this.prisma.document.update({
      where: { id },
      data: { deletedAt: null },
    });
    return this.serializeDoc(updated);
  }

  async permanentDelete(id: string, userId: string) {
    const doc = await this.prisma.document.findUnique({ where: { id } });
    if (!doc) throw new NotFoundException('单据不存在');
    if (doc.applicantId !== userId) {
      throw new ForbiddenException('仅发起人可彻底删除单据');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.invoice.updateMany({
        where: { documentId: id },
        data: { documentId: null, status: InvoiceStatus.UNUSED },
      });
      await tx.document.delete({ where: { id } });
    });

    return { success: true };
  }

  async exportCsv(userId: string, role: UserRole): Promise<string> {
    const where: any = { deletedAt: null };
    if (role !== UserRole.FINANCE) {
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
      TEMPLATE_LABEL_MAP[d.templateType],
      `"${String(d.title).replace(/"/g, '""')}"`,
      d.amount.toString(),
      STATUS_LABEL_MAP[d.status],
      d.applicant.name,
      d.applicant.department,
      d.isPrinted ? '是' : '否',
      d.createdAt.toISOString().slice(0, 19).replace('T', ' '),
    ]);

    return '\uFEFF' + [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
  }
}
