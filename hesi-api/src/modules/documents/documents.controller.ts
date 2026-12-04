import {
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Res,
  Body,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentUser, AuthUserPayload } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CreateDocumentDto } from './dto/create-document.dto';
import { DocumentListScope, DocumentsService } from './documents.service';

@ApiTags('单据管理')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('documents')
export class DocumentsController {
  constructor(private readonly documentsService: DocumentsService) {}

  @Get()
  @ApiOperation({ summary: '按业务场景筛选单据列表' })
  @ApiQuery({
    name: 'scope',
    required: false,
    enum: [
      'mine',
      'pending_approval',
      'requests',
      'to_print',
      'cc_me',
      'to_pay',
      'completed',
      'approved_by_me',
      'trash',
    ],
  })
  @ApiQuery({ name: 'keyword', required: false })
  list(
    @CurrentUser() user: AuthUserPayload,
    @Query('scope') scope?: DocumentListScope,
    @Query('keyword') keyword?: string,
  ) {
    return this.documentsService.list(user.userId, user.role, scope || 'mine', keyword);
  }

  @Get('export/csv')
  @ApiOperation({ summary: '导出报销台账 CSV 文件' })
  async exportCsv(@CurrentUser() user: AuthUserPayload, @Res() res: Response) {
    const csv = await this.documentsService.exportCsv(user.userId, user.role);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="hesi-documents.csv"');
    res.send(csv);
  }

  @Post()
  @ApiOperation({ summary: '新建单据并提交审批' })
  create(@CurrentUser() user: AuthUserPayload, @Body() dto: CreateDocumentDto) {
    return this.documentsService.create(user.userId, dto);
  }

  @Get(':id')
  @ApiOperation({ summary: '获取单据详情、关联发票与审批流转记录' })
  findOne(@Param('id') id: string) {
    return this.documentsService.findOne(id);
  }

  @Patch(':id/print')
  @ApiOperation({ summary: '标记单据已打印' })
  markPrinted(@Param('id') id: string) {
    return this.documentsService.markPrinted(id);
  }

  @Delete(':id')
  @ApiOperation({ summary: '移入回收站（软删除）' })
  softDelete(@Param('id') id: string, @CurrentUser() user: AuthUserPayload) {
    return this.documentsService.softDelete(id, user.userId);
  }

  @Post(':id/restore')
  @ApiOperation({ summary: '从回收站恢复单据' })
  restore(@Param('id') id: string, @CurrentUser() user: AuthUserPayload) {
    return this.documentsService.restore(id, user.userId);
  }

  @Delete(':id/permanent')
  @ApiOperation({ summary: '彻底删除回收站单据' })
  permanentDelete(@Param('id') id: string, @CurrentUser() user: AuthUserPayload) {
    return this.documentsService.permanentDelete(id, user.userId);
  }
}
