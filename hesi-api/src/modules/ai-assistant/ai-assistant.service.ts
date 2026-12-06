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
const OVERSEAS_KEYWORDS = [
  '日本', '东京', '大阪', '京都', '横滨', '名古屋',
  '韩国', '首尔', '釜山', '新加坡',
  '美国', '纽约', '旧金山', '洛杉矶', '华盛顿', '西雅图', '波士顿', '芝加哥',
  '英国', '伦敦', '曼彻斯特', '德国', '法兰克福', '慕尼黑', '柏林',
  '法国', '巴黎', '意大利', '罗马', '米兰', '瑞士', '苏黎世', '荷兰', '阿姆斯特丹',
  '澳大利亚', '悉尼', '墨尔本', '加拿大', '多伦多', '温哥华',
  '泰国', '曼谷', '越南', '河内', '胡志明', '马来西亚', '吉隆坡', '印尼', '雅加达', '菲律宾', '马尼拉',
  '阿联酋', '迪拜', '香港', '澳门', '台湾', '台北', '高雄',
  '海外', '境外', '出国', '国外', '欧洲', '美洲', '东南亚',
];
const GENERIC_KEYWORDS = new Set(['报销', '出差', '住宿', '订购', '预算', '状态']);
const GENERIC_STEMS = new Set([
  '报销', '出差', '住宿', '订购', '预算', '状态',
  '个人', '企业', '公司', '电子', '自动', '差旅', '单据', '费用', '系统', '未写', '待我',
]);
const SPECIFIC_SYSTEM_TAGS = new Set(['费控', '北森', '12306']);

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
   * 剔除纯对话填充词（保留提交/审批/报销等业务动词），避免通用问法虚高重合分。
   */
  private sanitizeQueryText(query: string): string {
    return query
      .replace(/请问一下|请问|有哪些|有什么|哪些人|哪些|经过|需要|可以|要求|怎么办|怎么|什么|如何|为什么|一直|吗|呢|呀|吧/g, ' ')
      .trim();
  }

  private scoreSingleSegment(segment: string, corpus: string): number {
    const cleanQuery = segment.toLowerCase().replace(/[\s，。？！、：；""''（）()【】]/g, '');
    if (!cleanQuery) return 0;

    const tokens = new Set<string>();
    const words = segment
      .toLowerCase()
      .split(/[\s,，。？！、：；/]+/)
      .filter((w) => w.length >= 2);
    for (const w of words) tokens.add(w);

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
    return Math.min(1, Number((hits / Math.max(4, Math.min(tokens.size, 24))).toFixed(3)));
  }

  /**
   * 计算中文与关键词检索重合得分，支持复合问句按子句取最高相关性，避免子问题被稀释。
   */
  private scoreText(query: string, fields: string[]): number {
    const sanitized = this.sanitizeQueryText(query);
    if (!sanitized) return 0;
    const corpus = fields.join(' ').toLowerCase();

    const fullScore = this.scoreSingleSegment(sanitized, corpus);
    const clauses = sanitized
      .split(/[？?，,。；;\n]+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 3);

    let maxClauseScore = 0;
    for (const clause of clauses) {
      const s = this.scoreSingleSegment(clause, corpus);
      if (s > maxClauseScore) maxClauseScore = s;
    }

    return Math.min(1, Number(Math.max(fullScore, maxClauseScore * 0.95).toFixed(3)));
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

    const hasSpecificTargetTag = Boolean(systemTag && SPECIFIC_SYSTEM_TAGS.has(systemTag));
    const queryLower = query.toLowerCase();

    const calcKeywordBonus = (rawKeywords: string) => {
      const keywordList = rawKeywords
        .split(/[,，\s]+/)
        .map((k) => k.trim().toLowerCase())
        .filter(Boolean);
      let bonus = 0;
      const matchedStems = new Set<string>();
      for (const kw of keywordList) {
        if (queryLower.includes(kw)) {
          bonus += GENERIC_KEYWORDS.has(kw) ? 0.06 : 0.16;
        } else if (kw.length >= 4) {
          const stem = kw.slice(0, 2);
          if (!GENERIC_STEMS.has(stem) && !matchedStems.has(stem) && queryLower.includes(stem)) {
            matchedStems.add(stem);
            bonus += 0.18;
          }
        }
      }
      return Math.min(0.38, bonus);
    };

    const scoredFaqs = faqs
      .map((item) => {
        const headerScore = this.scoreText(query, [item.question, item.keywords]);
        const bodyScore = this.scoreText(query, [item.answer]);
        const baseScore = 0.7 * headerScore + 0.3 * bodyScore;
        const kwBonus = calcKeywordBonus(item.keywords);
        let tagAdjust = 0;
        if (hasSpecificTargetTag) {
          if (item.systemTag === systemTag) {
            tagAdjust = 0.15;
          } else if (SPECIFIC_SYSTEM_TAGS.has(item.systemTag)) {
            tagAdjust = -0.38;
          }
        }
        const score = Math.max(0, Math.min(1, Number((baseScore + kwBonus + tagAdjust).toFixed(3))));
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
      .filter((x) => x.score >= 0.34)
      .sort((a, b) => b.score - a.score || b.priority - a.priority)
      .slice(0, 4);

    const scoredDocs = docs
      .map((doc) => {
        const headerScore = this.scoreText(query, [doc.docTitle, doc.sectionTitle, doc.keywords]);
        const bodyScore = this.scoreText(query, [doc.content]);
        const baseScore = 0.65 * headerScore + 0.35 * bodyScore;
        const kwBonus = calcKeywordBonus(doc.keywords);
        let tagAdjust = 0;
        if (hasSpecificTargetTag) {
          if (doc.systemTag === systemTag) {
            tagAdjust = 0.12;
          } else if (SPECIFIC_SYSTEM_TAGS.has(doc.systemTag)) {
            tagAdjust = -0.38;
          }
        }
        const score = Math.max(0, Math.min(1, Number((baseScore + kwBonus + tagAdjust).toFixed(3))));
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
      .filter((x) => x.score >= 0.24)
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

    const cleanCity = (city || '').replace(/市$/, '').trim();
    if (cleanCity && OVERSEAS_KEYWORDS.some((kw) => cleanCity.includes(kw))) {
      return {
        found: false,
        isOverseas: true,
        cityTier: '境外/港澳台',
        reason: `系统当前仅维护中国内地差旅标准，暂未收录境外/港澳台地区（${cleanCity}）差标，请联系财务或行政确认境外差标。`,
        user: {
          name: user.name,
          department: user.department,
          title: user.title,
          role: user.role,
        },
      };
    }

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
