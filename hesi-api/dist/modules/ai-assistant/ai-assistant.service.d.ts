import { ConfigService } from '@nestjs/config';
import { Response } from 'express';
import { AuthUserPayload } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../prisma/prisma.service';
import { ChatRequestDto, CreateFaqDto } from './dto/ai-assistant.dto';
export declare class AiAssistantService {
    private readonly prisma;
    private readonly configService;
    constructor(prisma: PrismaService, configService: ConfigService);
    private getAgentUrl;
    private getInternalSecret;
    private writeSseEvent;
    streamChat(authUser: AuthUserPayload, dto: ChatRequestDto, res: Response): Promise<void>;
    listConversations(userId: string): Promise<{
        title: string;
        id: string;
        createdAt: Date;
        updatedAt: Date;
    }[]>;
    getConversation(userId: string, id: string): Promise<{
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
    deleteConversation(userId: string, id: string): Promise<{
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
    createFaq(authUser: AuthUserPayload, dto: CreateFaqDto): Promise<{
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
    createFaqInternal(dto: CreateFaqDto, createdBy?: string): Promise<{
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
    private scoreText;
    searchKnowledge(query: string, systemTag?: string): Promise<{
        faqs: {
            id: string;
            source: string;
            title: string;
            content: string;
            systemTag: string;
            priority: number;
            sourceUrl: null;
            score: number;
        }[];
        docs: {
            id: string;
            source: string;
            title: string;
            content: string;
            systemTag: string;
            priority: number;
            sourceUrl: string | null;
            score: number;
        }[];
    }>;
    queryTravelStandard(userId: string, city?: string): Promise<{
        found: boolean;
        cityTier: string;
        user: {
            title: string;
            id: string;
            name: string;
            department: string;
            role: import(".prisma/client").$Enums.UserRole;
        };
        standard?: undefined;
    } | {
        found: boolean;
        user: {
            name: string;
            department: string;
            title: string;
            role: import(".prisma/client").$Enums.UserRole;
        };
        standard: {
            rankCode: string;
            rankLabel: string;
            cityTier: string;
            trainSeat: string;
            flightClass: string;
            hotelLimit: string;
            mealAllowance: string;
            remark: string | null;
        };
        cityTier?: undefined;
    }>;
    queryCorpHotels(city: string, maxPrice?: number): Promise<{
        city: string;
        count: number;
        items: {
            id: string;
            city: string;
            area: string;
            hotelName: string;
            roomType: string;
            corpPrice: string;
            breakfastIncluded: boolean;
            distanceNote: string;
            bookingChannel: string;
            remark: string | null;
        }[];
    }>;
    getUserFinanceSummary(userId: string): Promise<{
        period: string;
        user: {
            name: string;
            department: string;
            title: string;
        };
        budgets: {
            scopeType: import(".prisma/client").$Enums.BudgetScope;
            scopeLabel: string;
            scopeName: string;
            totalAmount: string;
            usedAmount: string;
            frozenAmount: string;
            remainingAmount: string;
        }[];
        unusedInvoices: {
            count: number;
            totalAmount: string;
            items: {
                id: string;
                invoiceNo: string;
                sellerName: string;
                amount: string;
                invoiceDate: string;
            }[];
        };
        pendingDocuments: {
            id: string;
            docNo: string;
            title: string;
            templateLabel: string;
            amount: string;
            statusLabel: string;
        }[];
    }>;
}
