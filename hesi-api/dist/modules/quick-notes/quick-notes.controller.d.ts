import { AuthUserPayload } from '../../common/decorators/current-user.decorator';
import { CreateQuickNoteDto } from './dto/create-quick-note.dto';
import { QuickNotesService } from './quick-notes.service';
export declare class QuickNotesController {
    private readonly quickNotesService;
    constructor(quickNotesService: QuickNotesService);
    list(user: AuthUserPayload): Promise<any[]>;
    create(user: AuthUserPayload, dto: CreateQuickNoteDto): Promise<any>;
    remove(id: string, user: AuthUserPayload): Promise<{
        success: boolean;
    }>;
    convert(id: string, user: AuthUserPayload): Promise<any>;
}
