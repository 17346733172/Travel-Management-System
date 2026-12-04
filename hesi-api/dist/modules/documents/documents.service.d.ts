import { UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateDocumentDto } from './dto/create-document.dto';
export type DocumentListScope = 'mine' | 'pending_approval' | 'requests' | 'to_print' | 'cc_me' | 'to_pay' | 'completed' | 'approved_by_me' | 'trash';
export declare class DocumentsService {
    private readonly prisma;
    constructor(prisma: PrismaService);
    private serializeDoc;
    private resolveInitialApprover;
    list(userId: string, role: UserRole, scope?: DocumentListScope, keyword?: string): Promise<any[]>;
    create(userId: string, dto: CreateDocumentDto): Promise<any>;
    findOne(id: string): Promise<any>;
    markPrinted(id: string): Promise<any>;
    softDelete(id: string, userId: string): Promise<any>;
    restore(id: string, userId: string): Promise<any>;
    permanentDelete(id: string, userId: string): Promise<{
        success: boolean;
    }>;
    exportCsv(userId: string, role: UserRole): Promise<string>;
}
