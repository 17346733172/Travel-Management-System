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
exports.OrdersService = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const money_util_1 = require("../../common/utils/money.util");
const prisma_service_1 = require("../../prisma/prisma.service");
let OrdersService = class OrdersService {
    prisma;
    constructor(prisma) {
        this.prisma = prisma;
    }
    serialize(order) {
        return {
            ...order,
            amount: order.amount?.toString?.() ?? '0.00',
        };
    }
    async list(userId) {
        const list = await this.prisma.travelOrder.findMany({
            where: { userId },
            orderBy: { createdAt: 'desc' },
        });
        return list.map((item) => this.serialize(item));
    }
    async createConsultation(userId, dto) {
        const order = await this.prisma.travelOrder.create({
            data: {
                userId,
                orderType: client_1.TravelOrderType.CONSULTATION,
                title: `合思商旅开通咨询 - ${dto.companyName.trim()}`,
                amount: '0.00',
                status: '顾问跟进中',
                detailJson: {
                    companyName: dto.companyName.trim(),
                    contactName: dto.contactName.trim(),
                    contactPhone: dto.contactPhone.trim(),
                    remark: dto.remark?.trim() || '',
                },
            },
        });
        return this.serialize(order);
    }
    async createTravelOrder(userId, dto) {
        const order = await this.prisma.travelOrder.create({
            data: {
                userId,
                orderType: dto.orderType,
                title: dto.title.trim(),
                amount: (0, money_util_1.formatMoney)((0, money_util_1.toDecimal)(dto.amount)),
                status: '已出票（无需报销 · 企业直结）',
                detailJson: (dto.detailJson ?? {}),
            },
        });
        return this.serialize(order);
    }
};
exports.OrdersService = OrdersService;
exports.OrdersService = OrdersService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], OrdersService);
//# sourceMappingURL=orders.service.js.map