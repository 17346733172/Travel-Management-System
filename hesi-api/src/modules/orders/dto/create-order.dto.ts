import { IsEnum, IsObject, IsOptional, IsString, Matches } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { TravelOrderType } from '@prisma/client';

export class CreateConsultationDto {
  @ApiProperty({ example: '土溪科技有限公司', description: '企业名称' })
  @IsString()
  companyName!: string;

  @ApiProperty({ example: '刘金镛', description: '联系人姓名' })
  @IsString()
  contactName!: string;

  @ApiProperty({ example: '13800138001', description: '联系电话' })
  @IsString()
  contactPhone!: string;

  @ApiPropertyOptional({ example: '50-200人，需要机票与酒店月结', description: '需求备注' })
  @IsOptional()
  @IsString()
  remark?: string;
}

export class CreateTravelOrderDto {
  @ApiProperty({ enum: TravelOrderType, description: '订单类型' })
  @IsEnum(TravelOrderType)
  orderType!: TravelOrderType;

  @ApiProperty({ example: 'CA1501 北京首都 → 上海虹桥', description: '订单标题' })
  @IsString()
  title!: string;

  @ApiProperty({ example: '980.00', description: '订单金额' })
  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/, { message: '金额格式不正确' })
  amount!: string;

  @ApiPropertyOptional({ description: '行程扩展信息' })
  @IsOptional()
  @IsObject()
  detailJson?: Record<string, unknown>;
}
