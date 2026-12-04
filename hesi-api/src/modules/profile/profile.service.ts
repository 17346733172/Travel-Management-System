import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import {
  ShortcutItemDto,
  UpdateUserConfigDto,
  UpdateUserProfileDto,
} from './dto/profile.dto';

@Injectable()
export class ProfileService {
  constructor(private readonly prisma: PrismaService) {}

  async getOverview(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { userConfig: true },
    });
    if (!user) throw new NotFoundException('用户不存在');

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
        shortcuts: (userConfig?.shortcutsJson as any) ?? defaultShortcuts,
        invoiceTitle: (userConfig?.invoiceTitleJson as any) ?? {},
        yishangCard: (userConfig?.yishangCardJson as any) ?? {},
        delegation: (userConfig?.delegationJson as any) ?? {},
        repayments: (userConfig?.repaymentsJson as any) ?? [],
      },
    };
  }

  async updateUser(userId: string, dto: UpdateUserProfileDto) {
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(dto.name ? { name: dto.name.trim() } : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone.trim() } : {}),
        ...(dto.email !== undefined ? { email: dto.email.trim() } : {}),
        ...(dto.bankCardJson ? { bankCardJson: dto.bankCardJson as any } : {}),
      },
    });
    const { passwordHash: _removed, ...rest } = updated;
    return {
      ...rest,
      walletBalance: updated.walletBalance.toString(),
    };
  }

  async updateShortcuts(userId: string, shortcuts: ShortcutItemDto[]) {
    const config = await this.prisma.userConfig.upsert({
      where: { userId },
      update: { shortcutsJson: shortcuts as any },
      create: {
        userId,
        shortcutsJson: shortcuts as any,
      },
    });
    return config.shortcutsJson;
  }

  async updateConfig(userId: string, dto: UpdateUserConfigDto) {
    const data: any = {};
    if (dto.invoiceTitleJson) data.invoiceTitleJson = dto.invoiceTitleJson;
    if (dto.yishangCardJson) data.yishangCardJson = dto.yishangCardJson;
    if (dto.delegationJson) data.delegationJson = dto.delegationJson;
    if (dto.repaymentsJson) data.repaymentsJson = dto.repaymentsJson;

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
}
