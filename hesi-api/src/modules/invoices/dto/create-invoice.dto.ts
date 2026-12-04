import { IsEnum, IsOptional, IsString, Matches } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { InvoiceType } from '@prisma/client';

export class CreateInvoiceDto {
  @ApiProperty({ example: '26110099887766554499', description: '发票号码（全局唯一查重）' })
  @IsString()
  invoiceNo!: string;

  @ApiPropertyOptional({ example: '011002400111', description: '发票代码' })
  @IsOptional()
  @IsString()
  invoiceCode?: string;

  @ApiProperty({ enum: InvoiceType, description: '发票类型' })
  @IsEnum(InvoiceType)
  invoiceType!: InvoiceType;

  @ApiProperty({ example: '北京京东世纪信息技术有限公司', description: '销方名称' })
  @IsString()
  sellerName!: string;

  @ApiPropertyOptional({ example: '91110108MA01234567', description: '销方税号' })
  @IsOptional()
  @IsString()
  sellerTaxNo?: string;

  @ApiProperty({ example: '238.50', description: '含税金额' })
  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/, { message: '金额格式不正确' })
  amount!: string;

  @ApiProperty({ example: '2026-12-03', description: '开票日期' })
  @IsString()
  invoiceDate!: string;
}

export class VerifyTaxNoDto {
  @ApiProperty({ example: '91110108MA01TUXI88', description: '统一社会信用代码或纳税人识别号' })
  @IsString()
  taxNo!: string;
}
