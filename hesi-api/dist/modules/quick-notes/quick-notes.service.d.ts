import { PrismaService } from '../../prisma/prisma.service';
import { DocumentsService } from '../documents/documents.service';
import { CreateQuickNoteDto } from './dto/create-quick-note.dto';
export declare class QuickNotesService {
    private readonly prisma;
    private readonly documentsService;
    constructor(prisma: PrismaService, documentsService: DocumentsService);
    private serialize;
    list(userId: string): Promise<any[]>;
    create(userId: string, dto: CreateQuickNoteDto): Promise<any>;
    remove(id: string, userId: string): Promise<{
        success: boolean;
    }>;
    convertToDocument(id: string, userId: string): Promise<any>;
}
