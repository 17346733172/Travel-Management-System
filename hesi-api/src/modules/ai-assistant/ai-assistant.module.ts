import { Module } from '@nestjs/common';
import { AiAssistantController } from './ai-assistant.controller';
import { AiAssistantService } from './ai-assistant.service';
import { AiInternalController } from './ai-internal.controller';
import { InternalAgentGuard } from './guards/internal-agent.guard';

@Module({
  controllers: [AiAssistantController, AiInternalController],
  providers: [AiAssistantService, InternalAgentGuard],
})
export class AiAssistantModule {}
