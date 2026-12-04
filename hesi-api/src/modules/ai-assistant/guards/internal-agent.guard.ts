import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/**
 * 校验来自独立 Python Agent 服务的内部调用密钥。
 */
@Injectable()
export class InternalAgentGuard implements CanActivate {
  constructor(private readonly configService: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    const incoming = req.headers['x-internal-secret'];
    const expected =
      this.configService.get<string>('AGENT_INTERNAL_SECRET') || 'hesi-agent-internal-secret-dev';
    if (!incoming || incoming !== expected) {
      throw new UnauthorizedException('内部 Agent 调用鉴权失败');
    }
    return true;
  }
}
