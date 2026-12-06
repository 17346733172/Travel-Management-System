import { Injectable } from '@nestjs/common';
import { TravelOrderType } from '@prisma/client';
import { formatMoney, toDecimal } from '../../common/utils/money.util';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateConsultationDto, CreateTravelOrderDto } from './dto/create-order.dto';

@Injectable()
export class OrdersService {
  constructor(private readonly prisma: PrismaService) {}

  private serialize(order: any) {
    return {
      ...order,
      amount: order.amount?.toString?.() ?? '0.00',
    };
  }

  async list(userId: string) {
    const list = await this.prisma.travelOrder.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
    return list.map((item) => this.serialize(item));
  }

  async createConsultation(userId: string, dto: CreateConsultationDto) {
    const order = await this.prisma.travelOrder.create({
      data: {
        userId,
        orderType: TravelOrderType.CONSULTATION,
        title: `企业商旅开通咨询 - ${dto.companyName.trim()}`,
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

  async createTravelOrder(userId: string, dto: CreateTravelOrderDto) {
    const order = await this.prisma.travelOrder.create({
      data: {
        userId,
        orderType: dto.orderType,
        title: dto.title.trim(),
        amount: formatMoney(toDecimal(dto.amount)),
        status: '已出票（无需报销 · 企业直结）',
        detailJson: (dto.detailJson ?? {}) as any,
      },
    });
    return this.serialize(order);
  }
}
