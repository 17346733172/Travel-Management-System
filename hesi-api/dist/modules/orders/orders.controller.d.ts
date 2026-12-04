import { AuthUserPayload } from '../../common/decorators/current-user.decorator';
import { CreateConsultationDto, CreateTravelOrderDto } from './dto/create-order.dto';
import { OrdersService } from './orders.service';
export declare class OrdersController {
    private readonly ordersService;
    constructor(ordersService: OrdersService);
    list(user: AuthUserPayload): Promise<any[]>;
    createConsultation(user: AuthUserPayload, dto: CreateConsultationDto): Promise<any>;
    createOrder(user: AuthUserPayload, dto: CreateTravelOrderDto): Promise<any>;
}
