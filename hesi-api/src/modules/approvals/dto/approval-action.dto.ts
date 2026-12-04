import { IsIn, IsOptional, IsString } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ApprovalActionDto {
  @ApiProperty({ enum: ['APPROVE', 'REJECT', 'PAY'], description: '审批动作' })
  @IsIn(['APPROVE', 'REJECT', 'PAY'])
  action!: 'APPROVE' | 'REJECT' | 'PAY';

  @ApiPropertyOptional({ example: '同意报销', description: '审批意见' })
  @IsOptional()
  @IsString()
  comment?: string;
}
