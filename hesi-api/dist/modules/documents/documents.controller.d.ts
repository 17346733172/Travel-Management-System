import type { Response } from 'express';
import { AuthUserPayload } from '../../common/decorators/current-user.decorator';
import { CreateDocumentDto } from './dto/create-document.dto';
import { DocumentListScope, DocumentsService } from './documents.service';
export declare class DocumentsController {
    private readonly documentsService;
    constructor(documentsService: DocumentsService);
    list(user: AuthUserPayload, scope?: DocumentListScope, keyword?: string): Promise<any[]>;
    exportCsv(user: AuthUserPayload, res: Response): Promise<void>;
    create(user: AuthUserPayload, dto: CreateDocumentDto): Promise<any>;
    findOne(id: string): Promise<any>;
    markPrinted(id: string): Promise<any>;
    softDelete(id: string, user: AuthUserPayload): Promise<any>;
    restore(id: string, user: AuthUserPayload): Promise<any>;
    permanentDelete(id: string, user: AuthUserPayload): Promise<{
        success: boolean;
    }>;
}
