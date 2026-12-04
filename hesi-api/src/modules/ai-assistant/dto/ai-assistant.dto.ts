import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsInt, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class ChatRequestDto {
  @ApiProperty({ description: '用户提问内容' })
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  message!: string;

  @ApiPropertyOptional({ description: '已有会话 ID，不传则自动新建会话' })
  @IsOptional()
  @IsString()
  conversationId?: string;

  @ApiPropertyOptional({ description: '附带的图片列表（Data URL 或 HTTP URL）', type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  images?: string[];
}

export class CreateFaqDto {
  @ApiProperty({ description: '标准问题' })
  @IsString()
  @MinLength(2)
  @MaxLength(500)
  question!: string;

  @ApiProperty({ description: '标准权威答案' })
  @IsString()
  @MinLength(2)
  @MaxLength(4000)
  answer!: string;

  @ApiPropertyOptional({ description: '所属系统标签，如 合思 / 北森 / 12306 / 通用' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  systemTag?: string;

  @ApiPropertyOptional({ description: '逗号分隔检索关键词' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  keywords?: string;

  @ApiPropertyOptional({ description: '优先级（默认 120）' })
  @IsOptional()
  @IsInt()
  priority?: number;
}

export class InternalKnowledgeSearchDto {
  @IsString()
  @MinLength(1)
  query!: string;

  @IsOptional()
  @IsString()
  systemTag?: string;
}
