import { Injectable } from '@nestjs/common';
import { DocumentStatus, TemplateType } from '@prisma/client';
import Decimal from 'decimal.js';
import { TEMPLATE_LABEL_MAP } from '../../common/constants/document.constants';
import { addMoney, subMoney, toDecimal } from '../../common/utils/money.util';
import { PrismaService } from '../../prisma/prisma.service';

export type ReportRange = 'month' | 'quarter' | 'year' | 'last_year' | 'custom';

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  private resolveDateWindow(range: ReportRange, startDate?: string, endDate?: string) {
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

    // 默认本月
    return {
      start: new Date(y, m, 1, 0, 0, 0),
      end: new Date(y, m + 1, 0, 23, 59, 59),
    };
  }

  async getPersonalReport(
    userId: string,
    range: ReportRange = 'month',
    startDate?: string,
    endDate?: string,
  ) {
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

    // 构建时间趋势桶
    const buckets: { label: string; match: (d: Date) => boolean }[] = [];
    if (range === 'month') {
      buckets.push(
        { label: '1-7日', match: (d) => d.getDate() <= 7 },
        { label: '8-14日', match: (d) => d.getDate() >= 8 && d.getDate() <= 14 },
        { label: '15-21日', match: (d) => d.getDate() >= 15 && d.getDate() <= 21 },
        { label: '22-31日', match: (d) => d.getDate() >= 22 },
      );
    } else if (range === 'quarter') {
      const startM = start.getMonth();
      for (let i = 0; i < 3; i++) {
        const targetM = startM + i;
        buckets.push({
          label: `${targetM + 1}月`,
          match: (d) => d.getMonth() === targetM,
        });
      }
    } else {
      for (let q = 0; q < 4; q++) {
        buckets.push({
          label: `Q${q + 1}`,
          match: (d) => Math.floor(d.getMonth() / 3) === q,
        });
      }
    }

    const trend = buckets.map((bucket) => {
      let inProgress = new Decimal(0);
      let completed = new Decimal(0);

      for (const doc of docs) {
        if (!bucket.match(doc.createdAt)) continue;
        if (
          doc.status === DocumentStatus.PENDING_APPROVAL ||
          doc.status === DocumentStatus.PENDING_PAYMENT
        ) {
          inProgress = inProgress.plus(toDecimal(doc.amount));
        } else if (doc.status === DocumentStatus.COMPLETED) {
          completed = completed.plus(toDecimal(doc.amount));
        }
      }

      return {
        label: bucket.label,
        inProgress: Number(inProgress.toFixed(2)),
        completed: Number(completed.toFixed(2)),
      };
    });

    // 构建经手单据分布环形图
    const map = new Map<TemplateType, { amount: Decimal; count: number }>();
    let totalAmountDec = new Decimal(0);

    for (const doc of docs) {
      if (doc.status === DocumentStatus.REJECTED) continue;
      const amt = toDecimal(doc.amount);
      totalAmountDec = totalAmountDec.plus(amt);
      const prev = map.get(doc.templateType) || { amount: new Decimal(0), count: 0 };
      map.set(doc.templateType, {
        amount: prev.amount.plus(amt),
        count: prev.count + 1,
      });
    }

    const distributionItems = Array.from(map.entries()).map(([type, stat]) => ({
      type,
      label: TEMPLATE_LABEL_MAP[type],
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
        totalCount: docs.filter((d) => d.status !== DocumentStatus.REJECTED).length,
        items: distributionItems,
      },
      details: docs.map((d) => ({
        id: d.id,
        docNo: d.docNo,
        title: d.title,
        templateLabel: TEMPLATE_LABEL_MAP[d.templateType],
        amount: d.amount.toString(),
        status: d.status,
        createdAt: d.createdAt,
      })),
    };
  }

  async getBudgetReport(range: ReportRange = 'month') {
    const budgets = await this.prisma.budget.findMany({
      orderBy: [{ scopeType: 'asc' }, { period: 'desc' }],
    });

    const filtered = budgets.filter((b) => {
      if (range === 'quarter') return b.period.includes('-Q');
      if (range === 'year' || range === 'last_year') return true;
      return !b.period.includes('-Q');
    });

    const list = (filtered.length > 0 ? filtered : budgets).map((b) => {
      const total = toDecimal(b.totalAmount);
      const used = toDecimal(b.usedAmount);
      const frozen = toDecimal(b.frozenAmount);
      const occupied = addMoney(used, frozen);
      const remaining = Decimal.max(0, toDecimal(subMoney(total, occupied))).toFixed(2);
      const usageRate = total.gt(0)
        ? Number(toDecimal(occupied).div(total).mul(100).toFixed(1))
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
}
