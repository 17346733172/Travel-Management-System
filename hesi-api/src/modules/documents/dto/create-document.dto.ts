import {
  IsArray,
  IsEnum,
  IsObject,
  IsOptional,
  IsString,
  Matches,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ExpenseCategory, TemplateType } from '@prisma/client';

export class CreateDocumentDto {
  @ApiProperty({ enum: TemplateType, description: '单据模板类型' })
  @IsEnum(TemplateType)
  templateType!: TemplateType;

  @ApiProperty({ enum: ExpenseCategory, description: '费用分类（个人费用/部门费用）' })
  @IsEnum(ExpenseCategory)
  category!: ExpenseCategory;

  @ApiProperty({ example: '深圳客户拜访差旅报销', description: '单据标题' })
  @IsString()
  title!: string;

  @ApiProperty({ example: '1280.50', description: '单据金额（精确到两位小数字符串）' })
  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/, { message: '金额格式不正确，最多保留两位小数' })
  amount!: string;

  @ApiPropertyOptional({ type: [String], description: '关联发票 ID 列表' })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  invoiceIds?: string[];

  @ApiPropertyOptional({ type: [String], description: '抄送人 ID 列表' })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  ccUserIds?: string[];

  @ApiPropertyOptional({ description: '表单扩展字段（事由、城市、起止时间、明细等）' })
  @IsOptional()
  @IsObject()
  formData?: Record<string, unknown>;
}
