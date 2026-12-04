import { Response } from 'express';
import { AuthUserPayload } from '../../common/decorators/current-user.decorator';
import { AiAssistantService } from './ai-assistant.service';
import { ChatRequestDto, CreateFaqDto } from './dto/ai-assistant.dto';
export declare class AiAssistantController {
    private readonly aiService;
    constructor(aiService: AiAssistantService);
    chat(user: AuthUserPayload, dto: ChatRequestDto, res: Response): Promise<void>;
    listConversations(user: AuthUserPayload): Promise<{
        title: string;
        id: string;
        createdAt: Date;
        updatedAt: Date;
    }[]>;
    getConversation(user: AuthUserPayload, id: string): Promise<{
        messages: {
            id: string;
            createdAt: Date;
            role: string;
            content: string;
            conversationId: string;
            imagesJson: import("@prisma/client/runtime/library").JsonValue;
            cardsJson: import("@prisma/client/runtime/library").JsonValue;
            citationsJson: import("@prisma/client/runtime/library").JsonValue;
            traceMetaJson: import("@prisma/client/runtime/library").JsonValue;
        }[];
    } & {
        title: string;
        id: string;
        createdAt: Date;
        updatedAt: Date;
        userId: string;
    }>;
    deleteConversation(user: AuthUserPayload, id: string): Promise<{
        deleted: boolean;
    }>;
    listFaqs(): Promise<{
        id: string;
        createdAt: Date;
        updatedAt: Date;
        question: string;
        answer: string;
        systemTag: string;
        keywords: string;
        priority: number;
        isActive: boolean;
        createdBy: string;
    }[]>;
    createFaq(user: AuthUserPayload, dto: CreateFaqDto): Promise<{
        id: string;
        createdAt: Date;
        updatedAt: Date;
        question: string;
        answer: string;
        systemTag: string;
        keywords: string;
        priority: number;
        isActive: boolean;
        createdBy: string;
    }>;
}
