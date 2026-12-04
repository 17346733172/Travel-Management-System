import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { InvoiceStatus } from '@prisma/client';
import { CurrentUser, AuthUserPayload } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CreateInvoiceDto, VerifyTaxNoDto } from './dto/create-invoice.dto';
import { InvoicesService } from './invoices.service';

@ApiTags('发票夹与税号校验')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('invoices')
export class InvoicesController {
  constructor(private readonly invoicesService: InvoicesService) {}

  @Get()
  @ApiOperation({ summary: '查询我的发票列表' })
  @ApiQuery({ name: 'status', required: false, enum: InvoiceStatus })
  list(@CurrentUser() user: AuthUserPayload, @Query('status') status?: InvoiceStatus) {
    return this.invoicesService.list(user.userId, status);
  }

  @Post()
  @ApiOperation({ summary: '手录发票（含唯一号码防重校验）' })
  create(@CurrentUser() user: AuthUserPayload, @Body() dto: CreateInvoiceDto) {
    return this.invoicesService.create(user.userId, dto);
  }

  @Post('scan-mock')
  @ApiOperation({ summary: '扫一扫模拟录入发票' })
  scanMock(@CurrentUser() user: AuthUserPayload) {
    return this.invoicesService.scanMock(user.userId);
  }

  @Post('verify-tax-no')
  @ApiOperation({ summary: '校验企业税号/统一社会信用代码' })
  verifyTaxNo(@Body() dto: VerifyTaxNoDto) {
    return this.invoicesService.verifyTaxNo(dto.taxNo);
  }
}
