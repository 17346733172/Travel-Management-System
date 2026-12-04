import { TravelOrderType } from '@prisma/client';
export declare class CreateConsultationDto {
    companyName: string;
    contactName: string;
    contactPhone: string;
    remark?: string;
}
export declare class CreateTravelOrderDto {
    orderType: TravelOrderType;
    title: string;
    amount: string;
    detailJson?: Record<string, unknown>;
}
