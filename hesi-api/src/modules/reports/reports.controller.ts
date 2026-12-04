import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { CurrentUser, AuthUserPayload } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { ReportRange, ReportsService } from './reports.service';

@ApiTags('报表统计')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('personal')
  @ApiOperation({ summary: '获取个人费用趋势报表与经手单据分布报表' })
  @ApiQuery({ name: 'range', required: false, enum: ['month', 'quarter', 'year', 'last_year', 'custom'] })
  @ApiQuery({ name: 'startDate', required: false })
  @ApiQuery({ name: 'endDate', required: false })
  getPersonalReport(
    @CurrentUser() user: AuthUserPayload,
    @Query('range') range?: ReportRange,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
  ) {
    return this.reportsService.getPersonalReport(
      user.userId,
      range || 'month',
      startDate,
      endDate,
    );
  }

  @Get('budget')
  @ApiOperation({ summary: '获取部门/个人预算执行报表' })
  @ApiQuery({ name: 'range', required: false, enum: ['month', 'quarter', 'year', 'last_year', 'custom'] })
  getBudgetReport(@Query('range') range?: ReportRange) {
    return this.reportsService.getBudgetReport(range || 'month');
  }
}
