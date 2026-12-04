import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, AuthUserPayload } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AuthService } from './auth.service';
import { LoginDto, SwitchDemoDto } from './dto/login.dto';

@ApiTags('认证与演示账号')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  @ApiOperation({ summary: '账号密码登录' })
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto.username, dto.password);
  }

  @Get('demo-accounts')
  @ApiOperation({ summary: '获取可切换的演示账号列表' })
  getDemoAccounts() {
    return this.authService.getDemoAccounts();
  }

  @Post('switch-demo')
  @ApiOperation({ summary: '一键切换演示账号（无需重输密码）' })
  switchDemo(@Body() dto: SwitchDemoDto) {
    return this.authService.switchDemoAccount(dto.username);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '获取当前登录用户信息' })
  me(@CurrentUser() user: AuthUserPayload) {
    return this.authService.getMe(user.userId);
  }
}
