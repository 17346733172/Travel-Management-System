import { Body, Controller, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, AuthUserPayload } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { ApprovalsService } from './approvals.service';
import { ApprovalActionDto } from './dto/approval-action.dto';

@ApiTags('审批与打款')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('approvals')
export class ApprovalsController {
  constructor(private readonly approvalsService: ApprovalsService) {}

  @Post(':documentId/action')
  @ApiOperation({ summary: '执行单据审批（同意/驳回/支付）' })
  handleAction(
    @Param('documentId') documentId: string,
    @CurrentUser() user: AuthUserPayload,
    @Body() dto: ApprovalActionDto,
  ) {
    return this.approvalsService.handleAction(documentId, user.userId, user.role, dto);
  }
}
