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
exports.ProfileService = void 0;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../../prisma/prisma.service");
let ProfileService = class ProfileService {
    prisma;
    constructor(prisma) {
        this.prisma = prisma;
    }
    async getOverview(userId) {
        const user = await this.prisma.user.findUnique({
            where: { id: userId },
            include: { userConfig: true },
        });
        if (!user)
            throw new common_1.NotFoundException('用户不存在');
        const { passwordHash: _removed, userConfig, ...userRest } = user;
        const defaultShortcuts = [
            { key: 'requests', label: '申请事项', enabled: true },
            { key: 'to_print', label: '待我打印', enabled: true },
            { key: 'cc_me', label: '抄送我的', enabled: true },
            { key: 'to_pay', label: '待我支付', enabled: true },
        ];
        return {
            user: {
                ...userRest,
                walletBalance: user.walletBalance.toString(),
            },
            config: {
                shortcuts: userConfig?.shortcutsJson ?? defaultShortcuts,
                invoiceTitle: userConfig?.invoiceTitleJson ?? {},
                yishangCard: userConfig?.yishangCardJson ?? {},
                delegation: userConfig?.delegationJson ?? {},
                repayments: userConfig?.repaymentsJson ?? [],
            },
        };
    }
    async updateUser(userId, dto) {
        const updated = await this.prisma.user.update({
            where: { id: userId },
            data: {
                ...(dto.name ? { name: dto.name.trim() } : {}),
                ...(dto.phone !== undefined ? { phone: dto.phone.trim() } : {}),
                ...(dto.email !== undefined ? { email: dto.email.trim() } : {}),
                ...(dto.bankCardJson ? { bankCardJson: dto.bankCardJson } : {}),
            },
        });
        const { passwordHash: _removed, ...rest } = updated;
        return {
            ...rest,
            walletBalance: updated.walletBalance.toString(),
        };
    }
    async updateShortcuts(userId, shortcuts) {
        const config = await this.prisma.userConfig.upsert({
            where: { userId },
            update: { shortcutsJson: shortcuts },
            create: {
                userId,
                shortcutsJson: shortcuts,
            },
        });
        return config.shortcutsJson;
    }
    async updateConfig(userId, dto) {
        const data = {};
        if (dto.invoiceTitleJson)
            data.invoiceTitleJson = dto.invoiceTitleJson;
        if (dto.yishangCardJson)
            data.yishangCardJson = dto.yishangCardJson;
        if (dto.delegationJson)
            data.delegationJson = dto.delegationJson;
        if (dto.repaymentsJson)
            data.repaymentsJson = dto.repaymentsJson;
        const config = await this.prisma.userConfig.upsert({
            where: { userId },
            update: data,
            create: {
                userId,
                ...data,
            },
        });
        return config;
    }
    async getContacts() {
        return this.prisma.user.findMany({
            orderBy: [{ department: 'asc' }, { role: 'asc' }],
            select: {
                id: true,
                username: true,
                name: true,
                department: true,
                title: true,
                role: true,
                phone: true,
                email: true,
            },
        });
    }
};
exports.ProfileService = ProfileService;
exports.ProfileService = ProfileService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], ProfileService);
//# sourceMappingURL=profile.service.js.map