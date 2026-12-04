import { ExpenseCategory, TemplateType } from '@prisma/client';
export declare class CreateDocumentDto {
    templateType: TemplateType;
    category: ExpenseCategory;
    title: string;
    amount: string;
    invoiceIds?: string[];
    ccUserIds?: string[];
    formData?: Record<string, unknown>;
}
