import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, AuthUserPayload } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CreateConsultationDto, CreateTravelOrderDto } from './dto/create-order.dto';
import { OrdersService } from './orders.service';

@ApiTags('合思商旅与订购')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Get()
  @ApiOperation({ summary: '获取我的商旅订单与开通咨询列表' })
  list(@CurrentUser() user: AuthUserPayload) {
    return this.ordersService.list(user.userId);
  }

  @Post('consultation')
  @ApiOperation({ summary: '提交合思商旅开通咨询' })
  createConsultation(
    @CurrentUser() user: AuthUserPayload,
    @Body() dto: CreateConsultationDto,
  ) {
    return this.ordersService.createConsultation(user.userId, dto);
  }

  @Post()
  @ApiOperation({ summary: '创建商旅免报销体验订单' })
  createOrder(@CurrentUser() user: AuthUserPayload, @Body() dto: CreateTravelOrderDto) {
    return this.ordersService.createTravelOrder(user.userId, dto);
  }
}
