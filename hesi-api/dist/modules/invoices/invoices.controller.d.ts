import { InvoiceStatus } from '@prisma/client';
import { AuthUserPayload } from '../../common/decorators/current-user.decorator';
import { CreateInvoiceDto, VerifyTaxNoDto } from './dto/create-invoice.dto';
import { InvoicesService } from './invoices.service';
export declare class InvoicesController {
    private readonly invoicesService;
    constructor(invoicesService: InvoicesService);
    list(user: AuthUserPayload, status?: InvoiceStatus): Promise<any[]>;
    create(user: AuthUserPayload, dto: CreateInvoiceDto): Promise<any>;
    scanMock(user: AuthUserPayload): Promise<any>;
    verifyTaxNo(dto: VerifyTaxNoDto): {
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
