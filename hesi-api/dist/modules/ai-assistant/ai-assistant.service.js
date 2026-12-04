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
exports.AiAssistantService = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const client_1 = require("@prisma/client");
const document_constants_1 = require("../../common/constants/document.constants");
const money_util_1 = require("../../common/utils/money.util");
const prisma_service_1 = require("../../prisma/prisma.service");
const TIER1_CITIES = ['北京', '上海', '广州', '深圳', '杭州'];
let AiAssistantService = class AiAssistantService {
    prisma;
    configService;
    constructor(prisma, configService) {
        this.prisma = prisma;
        this.configService = configService;
    }
    getAgentUrl() {
        return (this.configService.get('AGENT_SERVICE_URL') || 'http://localhost:8010').replace(/\/+$/, '');
    }
    getInternalSecret() {
        return (this.configService.get('AGENT_INTERNAL_SECRET') ||
            'hesi-agent-internal-secret-dev');
    }
    writeSseEvent(res, event, data) {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    }
    async streamChat(authUser, dto, res) {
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
        const collectedCards = [];
        let collectedCitations = [];
        let traceMeta = {};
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
                if (done)
                    break;
                buffer += decoder.decode(value, { stream: true });
                const blocks = buffer.split(/\r?\n\r?\n/);
                buffer = blocks.pop() ?? '';
                for (const block of blocks) {
                    if (!block.trim())
                        continue;
                    let eventName = 'message';
                    const dataLines = [];
                    for (const line of block.split(/\r?\n/)) {
                        if (line.startsWith('event:')) {
                            eventName = line.slice(6).trim();
                        }
                        else if (line.startsWith('data:')) {
                            dataLines.push(line.slice(5).trim());
                        }
                    }
                    if (dataLines.length === 0)
                        continue;
                    const rawData = dataLines.join('\n');
                    let parsed = rawData;
                    try {
                        parsed = JSON.parse(rawData);
                    }
                    catch {
                        parsed = { raw: rawData };
                    }
                    if (eventName === 'token' && typeof parsed?.delta === 'string') {
                        fullContent += parsed.delta;
                    }
                    else if (eventName === 'card' && parsed) {
                        collectedCards.push(parsed);
                    }
                    else if (eventName === 'citation' && Array.isArray(parsed?.items)) {
                        collectedCitations = parsed.items;
                    }
                    else if (eventName === 'done' && parsed) {
                        traceMeta = parsed;
                        if (!fullContent && typeof parsed.full_text === 'string') {
                            fullContent = parsed.full_text;
                        }
                    }
                    this.writeSseEvent(res, eventName, parsed);
                }
            }
        }
        catch (error) {
            const msg = `AI Agent 服务暂时不可用（请确认独立 Python 服务 hesi-agent 已在 ${this.getAgentUrl()} 启动）。`;
            fullContent = fullContent || msg;
            this.writeSseEvent(res, 'token', { delta: msg });
            this.writeSseEvent(res, 'done', {
                conversation_id: conversationId,
                degraded: true,
                error: error.message,
            });
        }
        if (fullContent.trim() || collectedCards.length > 0) {
            await this.prisma.aiMessage.create({
                data: {
                    conversationId,
                    role: 'assistant',
                    content: fullContent.trim() || '已为您生成结构化结果。',
                    cardsJson: collectedCards,
                    citationsJson: collectedCitations,
                    traceMetaJson: traceMeta,
                },
            });
        }
        res.end();
    }
    async listConversations(userId) {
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
    async getConversation(userId, id) {
        const conv = await this.prisma.aiConversation.findFirst({
            where: { id, userId },
            include: {
                messages: {
                    orderBy: { createdAt: 'asc' },
                },
            },
        });
        if (!conv) {
            throw new common_1.NotFoundException('会话不存在');
        }
        return conv;
    }
    async deleteConversation(userId, id) {
        const conv = await this.prisma.aiConversation.findFirst({
            where: { id, userId },
        });
        if (!conv) {
            throw new common_1.NotFoundException('会话不存在');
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
    async createFaq(authUser, dto) {
        if (authUser.role !== 'MANAGER' && authUser.role !== 'FINANCE') {
            throw new common_1.ForbiddenException('仅部门主管或财务管理员可直接写入权威纠错库');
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
    async createFaqInternal(dto, createdBy = 'admin') {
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
    scoreText(query, fields) {
        const cleanQuery = query.toLowerCase().replace(/[\s，。？！、：；""''（）()【】]/g, '');
        if (!cleanQuery)
            return 0;
        const corpus = fields.join(' ').toLowerCase();
        const tokens = new Set();
        const words = query
            .toLowerCase()
            .split(/[\s,，。？！、：；/]+/)
            .filter((w) => w.length >= 2);
        for (const w of words)
            tokens.add(w);
        for (let i = 0; i < cleanQuery.length - 1; i++) {
            tokens.add(cleanQuery.slice(i, i + 2));
            if (i < cleanQuery.length - 2) {
                tokens.add(cleanQuery.slice(i, i + 3));
            }
        }
        if (tokens.size === 0)
            return 0;
        let hits = 0;
        for (const tk of tokens) {
            if (corpus.includes(tk))
                hits += tk.length >= 3 ? 1.5 : 1;
        }
        return Math.min(1, Number((hits / Math.max(4, Math.min(tokens.size, 12))).toFixed(3)));
    }
    async searchKnowledge(query, systemTag) {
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
            const tagBonus = systemTag && systemTag !== '未知' && item.systemTag === systemTag ? 0.15 : 0;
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
            const tagBonus = systemTag && systemTag !== '未知' && doc.systemTag === systemTag ? 0.12 : 0;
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
    async queryTravelStandard(userId, city) {
        const user = await this.prisma.user.findUnique({
            where: { id: userId },
            select: { id: true, name: true, role: true, title: true, department: true },
        });
        if (!user) {
            throw new common_1.NotFoundException('用户不存在');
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
    async queryCorpHotels(city, maxPrice) {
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
    async getUserFinanceSummary(userId) {
        const user = await this.prisma.user.findUnique({
            where: { id: userId },
            select: { id: true, name: true, department: true, title: true, role: true },
        });
        if (!user) {
            throw new common_1.NotFoundException('用户不存在');
        }
        const now = new Date();
        const monthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        const [budgets, unusedInvoices, pendingDocs] = await Promise.all([
            this.prisma.budget.findMany({
                where: {
                    period: monthStr,
                    OR: [
                        { scopeType: client_1.BudgetScope.DEPARTMENT, scopeName: user.department },
                        { scopeType: client_1.BudgetScope.PERSONAL, scopeName: user.name },
                    ],
                },
            }),
            this.prisma.invoice.findMany({
                where: { userId, status: client_1.InvoiceStatus.UNUSED },
                orderBy: { invoiceDate: 'desc' },
            }),
            this.prisma.document.findMany({
                where: {
                    applicantId: userId,
                    deletedAt: null,
                    status: { in: [client_1.DocumentStatus.PENDING_APPROVAL, client_1.DocumentStatus.PENDING_PAYMENT] },
                },
                orderBy: { createdAt: 'desc' },
                take: 5,
            }),
        ]);
        const unusedTotal = unusedInvoices.reduce((acc, inv) => acc.plus((0, money_util_1.toDecimal)(inv.amount.toString())), (0, money_util_1.toDecimal)(0));
        return {
            period: monthStr,
            user: { name: user.name, department: user.department, title: user.title },
            budgets: budgets.map((b) => {
                const total = (0, money_util_1.toDecimal)(b.totalAmount.toString());
                const used = (0, money_util_1.toDecimal)(b.usedAmount.toString());
                const frozen = (0, money_util_1.toDecimal)(b.frozenAmount.toString());
                const remaining = total.minus(used).minus(frozen);
                return {
                    scopeType: b.scopeType,
                    scopeLabel: b.scopeType === client_1.BudgetScope.DEPARTMENT ? '部门月度预算' : '个人月度预算',
                    scopeName: b.scopeName,
                    totalAmount: (0, money_util_1.formatMoney)(total),
                    usedAmount: (0, money_util_1.formatMoney)(used),
                    frozenAmount: (0, money_util_1.formatMoney)(frozen),
                    remainingAmount: (0, money_util_1.formatMoney)(remaining),
                };
            }),
            unusedInvoices: {
                count: unusedInvoices.length,
                totalAmount: (0, money_util_1.formatMoney)(unusedTotal),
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
                templateLabel: document_constants_1.TEMPLATE_LABEL_MAP[d.templateType],
                amount: d.amount.toString(),
                statusLabel: document_constants_1.STATUS_LABEL_MAP[d.status],
            })),
        };
    }
};
exports.AiAssistantService = AiAssistantService;
exports.AiAssistantService = AiAssistantService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        config_1.ConfigService])
], AiAssistantService);
//# sourceMappingURL=ai-assistant.service.js.map