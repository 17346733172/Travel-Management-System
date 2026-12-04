import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  private signUserToken(user: {
    id: string;
    username: string;
    role: string;
    name: string;
    department: string;
  }) {
    const payload = {
      sub: user.id,
      username: user.username,
      role: user.role,
      name: user.name,
      department: user.department,
    };
    return this.jwtService.sign(payload);
  }

  private sanitizeUser(user: any) {
    const { passwordHash: _removed, ...rest } = user;
    return {
      ...rest,
      walletBalance: user.walletBalance?.toString?.() ?? '0.00',
    };
  }

  async login(username: string, password: string) {
    const user = await this.prisma.user.findUnique({ where: { username } });
    if (!user) {
      throw new UnauthorizedException('账号或密码错误');
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('账号或密码错误');
    }

    return {
      accessToken: this.signUserToken(user),
      user: this.sanitizeUser(user),
    };
  }

  async getDemoAccounts() {
    const users = await this.prisma.user.findMany({
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        username: true,
        name: true,
        department: true,
        title: true,
        role: true,
      },
    });
    return users;
  }

  async switchDemoAccount(username: string) {
    const user = await this.prisma.user.findUnique({ where: { username } });
    if (!user) {
      throw new UnauthorizedException('演示账号不存在');
    }
    return {
      accessToken: this.signUserToken(user),
      user: this.sanitizeUser(user),
    };
  }

  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new UnauthorizedException('用户不存在');
    }
    return this.sanitizeUser(user);
  }
}
