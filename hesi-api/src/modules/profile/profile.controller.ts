import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, AuthUserPayload } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import {
  UpdateShortcutsDto,
  UpdateUserConfigDto,
  UpdateUserProfileDto,
} from './dto/profile.dto';
import { ProfileService } from './profile.service';

@ApiTags('个人中心与配置')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('profile')
export class ProfileController {
  constructor(private readonly profileService: ProfileService) {}

  @Get('overview')
  @ApiOperation({ summary: '获取个人资料与钱包/易商卡/开票信息/常用配置' })
  getOverview(@CurrentUser() user: AuthUserPayload) {
    return this.profileService.getOverview(user.userId);
  }

  @Patch('user')
  @ApiOperation({ summary: '更新个人资料与银行卡信息' })
  updateUser(@CurrentUser() user: AuthUserPayload, @Body() dto: UpdateUserProfileDto) {
    return this.profileService.updateUser(user.userId, dto);
  }

  @Patch('shortcuts')
  @ApiOperation({ summary: '更新首页我的常用排序与显隐' })
  updateShortcuts(@CurrentUser() user: AuthUserPayload, @Body() dto: UpdateShortcutsDto) {
    return this.profileService.updateShortcuts(user.userId, dto.shortcuts);
  }

  @Patch('config')
  @ApiOperation({ summary: '更新开票信息、易商卡、委托授权或还款记录' })
  updateConfig(@CurrentUser() user: AuthUserPayload, @Body() dto: UpdateUserConfigDto) {
    return this.profileService.updateConfig(user.userId, dto);
  }

  @Get('contacts')
  @ApiOperation({ summary: '获取企业通讯录' })
  getContacts() {
    return this.profileService.getContacts();
  }
}
