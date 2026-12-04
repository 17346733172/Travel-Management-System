import { InvoiceStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateInvoiceDto } from './dto/create-invoice.dto';
export declare class InvoicesService {
    private readonly prisma;
    constructor(prisma: PrismaService);
    private serializeInvoice;
    list(userId: string, status?: InvoiceStatus): Promise<any[]>;
    create(userId: string, dto: CreateInvoiceDto): Promise<any>;
    scanMock(userId: string): Promise<any>;
    verifyTaxNo(taxNo: string): {
        valid: boolean;
        taxNo: string;
        message: string;
        companyName?: undefined;
        taxpayerType?: undefined;
        registrationStatus?: undefined;
    } | {
        valid: boolean;
        taxNo: string;
        companyName: string;
        taxpayerType: string;
        registrationStatus: string;
        message: string;
    };
}
