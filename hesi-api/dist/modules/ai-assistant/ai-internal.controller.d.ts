import { AiAssistantService } from './ai-assistant.service';
import { CreateFaqDto, InternalKnowledgeSearchDto } from './dto/ai-assistant.dto';
export declare class AiInternalController {
    private readonly aiService;
    constructor(aiService: AiAssistantService);
    searchKnowledge(dto: InternalKnowledgeSearchDto): Promise<{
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
    getTravelStandard(userId: string, city?: string): Promise<{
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
    getCorpHotels(city: string, maxPrice?: string): Promise<{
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
    getFinanceSummary(userId: string): Promise<{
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
    createFaq(dto: CreateFaqDto): Promise<{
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
