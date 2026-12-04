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
  UserRole,
} from '@prisma/client';
import Decimal from 'decimal.js';
import { addMoney, subMoney, toDecimal } from '../../common/utils/money.util';
import { PrismaService } from '../../prisma/prisma.service';
import { ApprovalActionDto } from './dto/approval-action.dto';

@Injectable()
export class ApprovalsService {
  constructor(private readonly prisma: PrismaService) {}

  async handleAction(
    documentId: string,
    operatorId: string,
    operatorRole: UserRole,
    dto: ApprovalActionDto,
  ) {
    const doc = await this.prisma.document.findUnique({
      where: { id: documentId },
      include: {
        applicant: true,
      },
    });

    if (!doc || doc.deletedAt) {
      throw new NotFoundException('单据不存在或已被移入回收站');
    }

    const period = `${doc.createdAt.getFullYear()}-${String(doc.createdAt.getMonth() + 1).padStart(
      2,
      '0',
    )}`;

    return this.prisma.$transaction(async (tx) => {
      const deptBudget = await tx.budget.findUnique({
        where: {
          scopeType_scopeName_period: {
            scopeType: BudgetScope.DEPARTMENT,
            scopeName: doc.applicant.department,
            period,
          },
        },
      });

      if (dto.action === 'APPROVE') {
        if (doc.status !== DocumentStatus.PENDING_APPROVAL) {
          throw new BadRequestException('当前单据不在审批中状态');
        }
        if (
          doc.currentApproverId !== operatorId &&
          operatorRole === UserRole.EMPLOYEE
        ) {
          throw new ForbiddenException('您不是当前审批人，无权执行同意操作');
        }

        const finance = await tx.user.findFirst({
          where: { role: UserRole.FINANCE },
        });

        await tx.approvalLog.create({
          data: {
            documentId: doc.id,
            approverId: operatorId,
            action: ApprovalAction.APPROVE,
            comment: dto.comment?.trim() || '审批通过，转财务待支付',
          },
        });

        return tx.document.update({
          where: { id: doc.id },
          data: {
            status: DocumentStatus.PENDING_PAYMENT,
            currentApproverId: finance?.id ?? null,
          },
        });
      }

      if (dto.action === 'REJECT') {
        if (
          doc.status !== DocumentStatus.PENDING_APPROVAL &&
          doc.status !== DocumentStatus.PENDING_PAYMENT
        ) {
          throw new BadRequestException('当前单据状态不可驳回');
        }
        if (
          doc.currentApproverId !== operatorId &&
          operatorRole === UserRole.EMPLOYEE
        ) {
          throw new ForbiddenException('您无权驳回该单据');
        }

        await tx.approvalLog.create({
          data: {
            documentId: doc.id,
            approverId: operatorId,
            action: ApprovalAction.REJECT,
            comment: dto.comment?.trim() || '单据信息有误，已驳回',
          },
        });

        // 释放关联发票
        await tx.invoice.updateMany({
          where: { documentId: doc.id },
          data: {
            status: InvoiceStatus.UNUSED,
            documentId: null,
          },
        });

        // 退回冻结预算
        if (deptBudget) {
          const nextFrozen = Decimal.max(
            0,
            toDecimal(subMoney(deptBudget.frozenAmount, doc.amount)),
          ).toFixed(2);
          await tx.budget.update({
            where: { id: deptBudget.id },
            data: { frozenAmount: nextFrozen },
          });
        }

        return tx.document.update({
          where: { id: doc.id },
          data: {
            status: DocumentStatus.REJECTED,
            currentApproverId: null,
          },
        });
      }

      // PAY 确认打款
      if (doc.status !== DocumentStatus.PENDING_PAYMENT) {
        throw new BadRequestException('仅待支付状态单据可确认支付');
      }
      if (operatorRole !== UserRole.FINANCE && doc.currentApproverId !== operatorId) {
        throw new ForbiddenException('仅财务人员或当前处理人可执行付款');
      }

      const paySerial = `PAY${Date.now().toString().slice(-8)}`;
      await tx.approvalLog.create({
        data: {
          documentId: doc.id,
          approverId: operatorId,
          action: ApprovalAction.PAY,
          comment: dto.comment?.trim() || `已完成支付打款，流水号 ${paySerial}`,
        },
      });

      await tx.invoice.updateMany({
        where: { documentId: doc.id },
        data: { status: InvoiceStatus.REIMBURSED },
      });

      if (deptBudget) {
        const nextFrozen = Decimal.max(
          0,
          toDecimal(subMoney(deptBudget.frozenAmount, doc.amount)),
        ).toFixed(2);
        const nextUsed = addMoney(deptBudget.usedAmount, doc.amount);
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
          status: DocumentStatus.COMPLETED,
          currentApproverId: null,
        },
      });
    });
  }
}
