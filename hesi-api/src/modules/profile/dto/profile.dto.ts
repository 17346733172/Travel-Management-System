import { IsArray, IsBoolean, IsObject, IsOptional, IsString } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ShortcutItemDto {
  @IsString()
  key!: string;

  @IsString()
  label!: string;

  @IsBoolean()
  enabled!: boolean;
}

export class UpdateShortcutsDto {
  @ApiProperty({ type: [ShortcutItemDto], description: '首页「我的常用」配置' })
  @IsArray()
  shortcuts!: ShortcutItemDto[];
}

export class UpdateUserProfileDto {
  @ApiPropertyOptional({ example: '刘金镛' })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({ example: '13800138001' })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional({ example: 'liujinyong@tuxi.example.com' })
  @IsOptional()
  @IsString()
  email?: string;

  @ApiPropertyOptional({ description: '收款银行卡信息' })
  @IsOptional()
  @IsObject()
  bankCardJson?: Record<string, unknown>;
}

export class UpdateUserConfigDto {
  @ApiPropertyOptional({ description: '开票信息' })
  @IsOptional()
  @IsObject()
  invoiceTitleJson?: Record<string, unknown>;

  @ApiPropertyOptional({ description: '易商卡信息' })
  @IsOptional()
  @IsObject()
  yishangCardJson?: Record<string, unknown>;

  @ApiPropertyOptional({ description: '委托授权设置' })
  @IsOptional()
  @IsObject()
  delegationJson?: Record<string, unknown>;

  @ApiPropertyOptional({ description: '还款记录列表' })
  @IsOptional()
  @IsArray()
  repaymentsJson?: unknown[];
}
