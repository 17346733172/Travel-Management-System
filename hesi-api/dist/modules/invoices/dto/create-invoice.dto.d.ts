import { InvoiceType } from '@prisma/client';
export declare class CreateInvoiceDto {
    invoiceNo: string;
    invoiceCode?: string;
    invoiceType: InvoiceType;
    sellerName: string;
    sellerTaxNo?: string;
    amount: string;
    invoiceDate: string;
}
export declare class VerifyTaxNoDto {
    taxNo: string;
}
