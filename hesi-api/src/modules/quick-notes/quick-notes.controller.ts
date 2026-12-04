import { Body, Controller, Delete, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, AuthUserPayload } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CreateQuickNoteDto } from './dto/create-quick-note.dto';
import { QuickNotesService } from './quick-notes.service';

@ApiTags('随手记')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('quick-notes')
export class QuickNotesController {
  constructor(private readonly quickNotesService: QuickNotesService) {}

  @Get()
  @ApiOperation({ summary: '获取我的随手记列表' })
  list(@CurrentUser() user: AuthUserPayload) {
    return this.quickNotesService.list(user.userId);
  }

  @Post()
  @ApiOperation({ summary: '新增一条随手记' })
  create(@CurrentUser() user: AuthUserPayload, @Body() dto: CreateQuickNoteDto) {
    return this.quickNotesService.create(user.userId, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: '删除随手记' })
  remove(@Param('id') id: string, @CurrentUser() user: AuthUserPayload) {
    return this.quickNotesService.remove(id, user.userId);
  }

  @Post(':id/convert')
  @ApiOperation({ summary: '将随手记一键转为日常报销单' })
  convert(@Param('id') id: string, @CurrentUser() user: AuthUserPayload) {
    return this.quickNotesService.convertToDocument(id, user.userId);
  }
}
