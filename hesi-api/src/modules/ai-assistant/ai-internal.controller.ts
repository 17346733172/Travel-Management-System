import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { AiAssistantService } from './ai-assistant.service';
import { CreateFaqDto, InternalKnowledgeSearchDto } from './dto/ai-assistant.dto';
import { InternalAgentGuard } from './guards/internal-agent.guard';

@ApiExcludeController()
@UseGuards(InternalAgentGuard)
@Controller('internal/ai')
export class AiInternalController {
  constructor(private readonly aiService: AiAssistantService) {}

  @Post('knowledge/search')
  async searchKnowledge(@Body() dto: InternalKnowledgeSearchDto) {
    return this.aiService.searchKnowledge(dto.query, dto.systemTag);
  }

  @Get('travel-standard')
  async getTravelStandard(@Query('userId') userId: string, @Query('city') city?: string) {
    return this.aiService.queryTravelStandard(userId, city);
  }

  @Get('corp-hotels')
  async getCorpHotels(@Query('city') city: string, @Query('maxPrice') maxPrice?: string) {
    const parsedMax = maxPrice ? Number(maxPrice) : undefined;
    return this.aiService.queryCorpHotels(city || '', Number.isFinite(parsedMax) ? parsedMax : undefined);
  }

  @Get('finance-summary')
  async getFinanceSummary(@Query('userId') userId: string) {
    return this.aiService.getUserFinanceSummary(userId);
  }

  @Post('faqs')
  async createFaq(@Body() dto: CreateFaqDto) {
    return this.aiService.createFaqInternal(dto, 'agent-admin');
  }
}
