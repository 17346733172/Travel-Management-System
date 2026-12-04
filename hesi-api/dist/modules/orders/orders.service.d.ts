import { PrismaService } from '../../prisma/prisma.service';
import { CreateConsultationDto, CreateTravelOrderDto } from './dto/create-order.dto';
export declare class OrdersService {
    private readonly prisma;
    constructor(prisma: PrismaService);
    private serialize;
    list(userId: string): Promise<any[]>;
    createConsultation(userId: string, dto: CreateConsultationDto): Promise<any>;
    createTravelOrder(userId: string, dto: CreateTravelOrderDto): Promise<any>;
}
