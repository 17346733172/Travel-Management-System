import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BudgetScope, DocumentStatus, InvoiceStatus } from '@prisma/client';
import { Response } from 'express';
import { AuthUserPayload } from '../../common/decorators/current-user.decorator';
import { STATUS_LABEL_MAP, TEMPLATE_LABEL_MAP } from '../../common/constants/document.constants';
import { formatMoney, toDecimal } from '../../common/utils/money.util';
import { PrismaService } from '../../prisma/prisma.service';
import { ChatRequestDto, CreateFaqDto } from './dto/ai-assistant.dto';

const TIER1_CITIES = ['北京', '上海', '广州', '深圳', '杭州'];

@Injectable()
export class AiAssistantService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {}

  private getAgentUrl(): string {
    return (
      this.configService.get<string>('AGENT_SERVICE_URL') || 'http://localhost:8010'
    ).replace(/\/+$/, '');
  }

  private getInternalSecret(): string {
    return (
      this.configService.get<string>('AGENT_INTERNAL_SECRET') ||
      'hesi-agent-internal-secret-dev'
    );
  }

  private writeSseEvent(res: Response, event: string, data: unknown) {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  }

  /**
   * 面向前端的 SSE 流式对话代理：负责 JWT 用户上下文注入、会话持久化与流透传。
   */
  async streamChat(authUser: AuthUserPayload, dto: ChatRequestDto, res: Response) {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const dbUser = await this.prisma.user.findUnique({
      where: { id: authUser.userId },
      select: {
        id: true,
        username: true,
        name: true,
        department: true,
        title: true,
        role: true,
      },
    });

    if (!dbUser) {
      this.writeSseEvent(res, 'error', { message: '当前用户不存在' });
      res.end();
      return;
    }

    let conversationId = dto.conversationId;
    if (conversationId) {
      const existing = await this.prisma.aiConversation.findFirst({
        where: { id: conversationId, userId: dbUser.id },
      });
      if (!existing) {
        conversationId = undefined;
      }
    }

    if (!conversationId) {
      const title = dto.message.trim().slice(0, 28) || '商旅助手对话';
      const created = await this.prisma.aiConversation.create({
        data: {
          userId: dbUser.id,
          title,
        },
      });
      conversationId = created.id;
    }

    const recentMessages = await this.prisma.aiMessage.findMany({
      where: { conversationId },
      orderBy: { createdAt: 'desc' },
      take: 8,
    });

    await this.prisma.aiMessage.create({
      data: {
        conversationId,
        role: 'user',
        content: dto.message.trim(),
        imagesJson: dto.images ?? [],
      },
    });

    await this.prisma.aiConversation.update({
      where: { id: conversationId },
      data: { updatedAt: new Date() },
    });

    this.writeSseEvent(res, 'meta', { conversationId });

    const history = recentMessages
      .reverse()
      .map((m) => ({ role: m.role, content: m.content }));

    const nowText = new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    })
      .format(new Date())
      .replace(/\//g, '-');

    const agentPayload = {
      conversation_id: conversationId,
      message: dto.message.trim(),
      images: dto.images ?? [],
      history,
      user_context: {
        user_id: dbUser.id,
        username: dbUser.username,
        name: dbUser.name,
        department: dbUser.department,
        title: dbUser.title,
        role: dbUser.role,
        base_city: '上海',
        current_time: nowText,
      },
    };

    let fullContent = '';
    const collectedCards: unknown[] = [];
    let collectedCitations: unknown[] = [];
    let traceMeta: Record<string, unknown> = {};

    try {
      const response = await fetch(`${this.getAgentUrl()}/agent/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-agent-secret': this.getInternalSecret(),
        },
        body: JSON.stringify(agentPayload),
      });

      if (!response.ok || !response.body) {
        const errText = await response.text().catch(() => '');
        throw new Error(`Agent 服务响应异常 (${response.status}): ${errText}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const blocks = buffer.split(/\r?\n\r?\n/);
        buffer = blocks.pop() ?? '';

        for (const block of blocks) {
          if (!block.trim()) continue;
          let eventName = 'message';
          const dataLines: string[] = [];

          for (const line of block.split(/\r?\n/)) {
            if (line.startsWith('event:')) {
              eventName = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              dataLines.push(line.slice(5).trim());
            }
          }

          if (dataLines.length === 0) continue;
          const rawData = dataLines.join('\n');
          let parsed: any = rawData;
          try {
            parsed = JSON.parse(rawData);
          } catch {
            parsed = { raw: rawData };
          }

          if (eventName === 'token' && typeof parsed?.delta === 'string') {
            fullContent += parsed.delta;
          } else if (eventName === 'card' && parsed) {
            collectedCards.push(parsed);
          } else if (eventName === 'citation' && Array.isArray(parsed?.items)) {
            collectedCitations = parsed.items;
          } else if (eventName === 'done' && parsed) {
            traceMeta = parsed;
            if (!fullContent && typeof parsed.full_text === 'string') {
              fullContent = parsed.full_text;
            }
          }

          this.writeSseEvent(res, eventName, parsed);
        }
      }
    } catch (error) {
      const msg = `AI Agent 服务暂时不可用（请确认独立 Python 服务 hesi-agent 已在 ${this.getAgentUrl()} 启动）。`;
      fullContent = fullContent || msg;
      this.writeSseEvent(res, 'token', { delta: msg });
      this.writeSseEvent(res, 'done', {
        conversation_id: conversationId,
        degraded: true,
        error: (error as Error).message,
      });
    }

    if (fullContent.trim() || collectedCards.length > 0) {
      await this.prisma.aiMessage.create({
        data: {
          conversationId,
          role: 'assistant',
          content: fullContent.trim() || '已为您生成结构化结果。',
          cardsJson: collectedCards as any,
          citationsJson: collectedCitations as any,
          traceMetaJson: traceMeta as any,
        },
      });
    }

    res.end();
  }

  async listConversations(userId: string) {
    return this.prisma.aiConversation.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
      take: 20,
      select: {
        id: true,
        title: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  async getConversation(userId: string, id: string) {
    const conv = await this.prisma.aiConversation.findFirst({
      where: { id, userId },
      include: {
        messages: {
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!conv) {
      throw new NotFoundException('会话不存在');
    }
    return conv;
  }

  async deleteConversation(userId: string, id: string) {
    const conv = await this.prisma.aiConversation.findFirst({
      where: { id, userId },
    });
    if (!conv) {
      throw new NotFoundException('会话不存在');
    }
    await this.prisma.aiConversation.delete({ where: { id } });
    return { deleted: true };
  }

  async listFaqs() {
    return this.prisma.aiFaq.findMany({
      where: { isActive: true },
      orderBy: [{ priority: 'desc' }, { updatedAt: 'desc' }],
    });
  }

  async createFaq(authUser: AuthUserPayload, dto: CreateFaqDto) {
    if (authUser.role !== 'MANAGER' && authUser.role !== 'FINANCE') {
      throw new ForbiddenException('仅部门主管或财务管理员可直接写入权威纠错库');
    }
    return this.prisma.aiFaq.create({
      data: {
        question: dto.question.trim(),
        answer: dto.answer.trim(),
        systemTag: dto.systemTag?.trim() || '通用',
        keywords: dto.keywords?.trim() || dto.question.trim(),
        priority: dto.priority ?? 130,
        createdBy: authUser.username,
      },
    });
  }

  async createFaqInternal(dto: CreateFaqDto, createdBy = 'admin') {
    return this.prisma.aiFaq.create({
      data: {
        question: dto.question.trim(),
        answer: dto.answer.trim(),
        systemTag: dto.systemTag?.trim() || '通用',
        keywords: dto.keywords?.trim() || dto.question.trim(),
        priority: dto.priority ?? 130,
        createdBy,
      },
    });
  }

  /**
   * 计算中文与关键词检索重合得分，L2 FAQ 优先于 L3 文档库。
   */
  private scoreText(query: string, fields: string[]): number {
    const cleanQuery = query.toLowerCase().replace(/[\s，。？！、：；""''（）()【】]/g, '');
    if (!cleanQuery) return 0;
    const corpus = fields.join(' ').toLowerCase();

    const tokens = new Set<string>();
    const words = query
      .toLowerCase()
      .split(/[\s,，。？！、：；/]+/)
      .filter((w) => w.length >= 2);
    for (const w of words) tokens.add(w);

    // 2-gram 与 3-gram 切分保证中文短语召回稳定
    for (let i = 0; i < cleanQuery.length - 1; i++) {
      tokens.add(cleanQuery.slice(i, i + 2));
      if (i < cleanQuery.length - 2) {
        tokens.add(cleanQuery.slice(i, i + 3));
      }
    }

    if (tokens.size === 0) return 0;
    let hits = 0;
    for (const tk of tokens) {
      if (corpus.includes(tk)) hits += tk.length >= 3 ? 1.5 : 1;
    }
    return Math.min(1, Number((hits / Math.max(4, Math.min(tokens.size, 12))).toFixed(3)));
  }

  async searchKnowledge(query: string, systemTag?: string) {
    const [faqs, docs] = await Promise.all([
      this.prisma.aiFaq.findMany({
        where: { isActive: true },
        orderBy: [{ priority: 'desc' }, { updatedAt: 'desc' }],
      }),
      this.prisma.aiKnowledgeDoc.findMany({
        where: { isActive: true },
        orderBy: { updatedAt: 'desc' },
      }),
    ]);

    const scoredFaqs = faqs
      .map((item) => {
        const keywordList = item.keywords
          .split(/[,，\s]+/)
          .map((k) => k.trim().toLowerCase())
          .filter(Boolean);
        const queryLower = query.toLowerCase();
        const kwHitCount = keywordList.filter((k) => queryLower.includes(k)).length;
        const baseScore = this.scoreText(query, [
          item.question,
          item.keywords,
          item.systemTag,
          item.answer,
        ]);
        const tagBonus =
          systemTag && systemTag !== '未知' && item.systemTag === systemTag ? 0.15 : 0;
        const kwBonus = Math.min(0.45, kwHitCount * 0.22);
        const score = Math.min(1, Number((baseScore + kwBonus + tagBonus).toFixed(3)));
        return {
          id: item.id,
          source: 'L2_FAQ',
          title: item.question,
          content: item.answer,
          systemTag: item.systemTag,
          priority: item.priority,
          sourceUrl: null,
          score,
        };
      })
      .filter((x) => x.score >= 0.25)
      .sort((a, b) => b.score - a.score || b.priority - a.priority)
      .slice(0, 4);

    const scoredDocs = docs
      .map((doc) => {
        const keywordList = doc.keywords
          .split(/[,，\s]+/)
          .map((k) => k.trim().toLowerCase())
          .filter(Boolean);
        const queryLower = query.toLowerCase();
        const kwHitCount = keywordList.filter((k) => queryLower.includes(k)).length;
        const baseScore = this.scoreText(query, [
          doc.docTitle,
          doc.sectionTitle,
          doc.keywords,
          doc.content,
        ]);
        const tagBonus =
          systemTag && systemTag !== '未知' && doc.systemTag === systemTag ? 0.12 : 0;
        const kwBonus = Math.min(0.35, kwHitCount * 0.18);
        const score = Math.min(1, Number((baseScore + kwBonus + tagBonus).toFixed(3)));
        return {
          id: doc.id,
          source: 'L3_DOC',
          title: `${doc.docTitle} · ${doc.sectionTitle}`,
          content: doc.content,
          systemTag: doc.systemTag,
          priority: 50,
          sourceUrl: doc.sourceUrl,
          score,
        };
      })
      .filter((x) => x.score >= 0.2)
      .sort((a, b) => b.score - a.score)
      .slice(0, 4);

    return {
      faqs: scoredFaqs,
      docs: scoredDocs,
    };
  }

  async queryTravelStandard(userId: string, city?: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, name: true, role: true, title: true, department: true },
    });
    if (!user) {
      throw new NotFoundException('用户不存在');
    }

    const cleanCity = (city || '').replace(/市$/, '');
    const cityTier = TIER1_CITIES.some((c) => cleanCity.includes(c))
      ? '一线城市'
      : '二线及其他城市';

    const standard = await this.prisma.travelStandard.findUnique({
      where: {
        rankCode_cityTier: {
          rankCode: user.role,
          cityTier,
        },
      },
    });

    if (!standard) {
      return { found: false, cityTier, user };
    }

    return {
      found: true,
      user: {
        name: user.name,
        department: user.department,
        title: user.title,
        role: user.role,
      },
      standard: {
        rankCode: standard.rankCode,
        rankLabel: standard.rankLabel,
        cityTier: standard.cityTier,
        trainSeat: standard.trainSeat,
        flightClass: standard.flightClass,
        hotelLimit: standard.hotelLimit.toString(),
        mealAllowance: standard.mealAllowance.toString(),
        remark: standard.remark,
      },
    };
  }

  async queryCorpHotels(city: string, maxPrice?: number) {
    const cleanCity = city.replace(/市$/, '').trim();
    const hotels = await this.prisma.corpHotel.findMany({
      where: {
        isActive: true,
        ...(cleanCity ? { city: { contains: cleanCity } } : {}),
      },
      orderBy: { corpPrice: 'asc' },
    });

    const filtered = maxPrice
      ? hotels.filter((h) => Number(h.corpPrice.toString()) <= maxPrice)
      : hotels;

    return {
      city: cleanCity,
      count: filtered.length,
      items: filtered.map((h) => ({
        id: h.id,
        city: h.city,
        area: h.area,
        hotelName: h.hotelName,
        roomType: h.roomType,
        corpPrice: h.corpPrice.toString(),
        breakfastIncluded: h.breakfastIncluded,
        distanceNote: h.distanceNote,
        bookingChannel: h.bookingChannel,
        remark: h.remark,
      })),
    };
  }

  async getUserFinanceSummary(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, name: true, department: true, title: true, role: true },
    });
    if (!user) {
      throw new NotFoundException('用户不存在');
    }

    const now = new Date();
    const monthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    const [budgets, unusedInvoices, pendingDocs] = await Promise.all([
      this.prisma.budget.findMany({
        where: {
          period: monthStr,
          OR: [
            { scopeType: BudgetScope.DEPARTMENT, scopeName: user.department },
            { scopeType: BudgetScope.PERSONAL, scopeName: user.name },
          ],
        },
      }),
      this.prisma.invoice.findMany({
        where: { userId, status: InvoiceStatus.UNUSED },
        orderBy: { invoiceDate: 'desc' },
      }),
      this.prisma.document.findMany({
        where: {
          applicantId: userId,
          deletedAt: null,
          status: { in: [DocumentStatus.PENDING_APPROVAL, DocumentStatus.PENDING_PAYMENT] },
        },
        orderBy: { createdAt: 'desc' },
        take: 5,
      }),
    ]);

    const unusedTotal = unusedInvoices.reduce(
      (acc, inv) => acc.plus(toDecimal(inv.amount.toString())),
      toDecimal(0),
    );

    return {
      period: monthStr,
      user: { name: user.name, department: user.department, title: user.title },
      budgets: budgets.map((b) => {
        const total = toDecimal(b.totalAmount.toString());
        const used = toDecimal(b.usedAmount.toString());
        const frozen = toDecimal(b.frozenAmount.toString());
        const remaining = total.minus(used).minus(frozen);
        return {
          scopeType: b.scopeType,
          scopeLabel: b.scopeType === BudgetScope.DEPARTMENT ? '部门月度预算' : '个人月度预算',
          scopeName: b.scopeName,
          totalAmount: formatMoney(total),
          usedAmount: formatMoney(used),
          frozenAmount: formatMoney(frozen),
          remainingAmount: formatMoney(remaining),
        };
      }),
      unusedInvoices: {
        count: unusedInvoices.length,
        totalAmount: formatMoney(unusedTotal),
        items: unusedInvoices.map((inv) => ({
          id: inv.id,
          invoiceNo: inv.invoiceNo,
          sellerName: inv.sellerName,
          amount: inv.amount.toString(),
          invoiceDate: inv.invoiceDate.toISOString().slice(0, 10),
        })),
      },
      pendingDocuments: pendingDocs.map((d) => ({
        id: d.id,
        docNo: d.docNo,
        title: d.title,
        templateLabel: TEMPLATE_LABEL_MAP[d.templateType],
        amount: d.amount.toString(),
        statusLabel: STATUS_LABEL_MAP[d.status],
      })),
    };
  }
}
