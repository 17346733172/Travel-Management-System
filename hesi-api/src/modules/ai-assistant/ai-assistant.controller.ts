import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { AuthUserPayload, CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AiAssistantService } from './ai-assistant.service';
import { ChatRequestDto, CreateFaqDto } from './dto/ai-assistant.dto';

@ApiTags('AI 商旅助手')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('ai-assistant')
export class AiAssistantController {
  constructor(private readonly aiService: AiAssistantService) {}

  @Post('chat')
  @ApiOperation({ summary: '与精智商旅 AI 助手对话（SSE 流式返回）' })
  async chat(
    @CurrentUser() user: AuthUserPayload,
    @Body() dto: ChatRequestDto,
    @Res() res: Response,
  ) {
    await this.aiService.streamChat(user, dto, res);
  }

  @Get('conversations')
  @ApiOperation({ summary: '获取当前用户的 AI 对话历史列表' })
  async listConversations(@CurrentUser() user: AuthUserPayload) {
    return this.aiService.listConversations(user.userId);
  }

  @Get('conversations/:id')
  @ApiOperation({ summary: '获取单条 AI 会话详情与消息记录' })
  async getConversation(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    return this.aiService.getConversation(user.userId, id);
  }

  @Delete('conversations/:id')
  @ApiOperation({ summary: '删除 AI 会话' })
  async deleteConversation(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    return this.aiService.deleteConversation(user.userId, id);
  }

  @Get('faqs')
  @ApiOperation({ summary: '获取 L2 权威纠错 FAQ 列表' })
  async listFaqs() {
    return this.aiService.listFaqs();
  }

  @Post('faqs')
  @ApiOperation({ summary: '管理员新增权威纠错 FAQ（立即覆盖文档库）' })
  async createFaq(@CurrentUser() user: AuthUserPayload, @Body() dto: CreateFaqDto) {
    return this.aiService.createFaq(user, dto);
  }
}
