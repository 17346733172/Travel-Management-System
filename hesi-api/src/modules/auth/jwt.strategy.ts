import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { AuthUserPayload } from '../../common/decorators/current-user.decorator';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(configService: ConfigService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>('JWT_SECRET') || 'hesi-app-jwt-secret-change-in-production',
    });
  }

  async validate(payload: {
    sub: string;
    username: string;
    role: 'EMPLOYEE' | 'MANAGER' | 'FINANCE';
    name: string;
    department: string;
  }): Promise<AuthUserPayload> {
    return {
      userId: payload.sub,
      username: payload.username,
      role: payload.role,
      name: payload.name,
      department: payload.department,
    };
  }
}
