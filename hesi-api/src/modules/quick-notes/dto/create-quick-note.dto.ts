import { IsOptional, IsString, Matches } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateQuickNoteDto {
  @ApiProperty({ example: '市内交通', description: '费用类型' })
  @IsString()
  expenseType!: string;

  @ApiProperty({ example: '48.00', description: '金额' })
  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/, { message: '金额格式不正确' })
  amount!: string;

  @ApiProperty({ example: '2026-12-04', description: '发生日期' })
  @IsString()
  occurredAt!: string;

  @ApiPropertyOptional({ example: '去客户现场打车', description: '备注说明' })
  @IsOptional()
  @IsString()
  remark?: string;
}
