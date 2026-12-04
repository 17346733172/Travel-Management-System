export declare class ChatRequestDto {
    message: string;
    conversationId?: string;
    images?: string[];
}
export declare class CreateFaqDto {
    question: string;
    answer: string;
    systemTag?: string;
    keywords?: string;
    priority?: number;
}
export declare class InternalKnowledgeSearchDto {
    query: string;
    systemTag?: string;
}
