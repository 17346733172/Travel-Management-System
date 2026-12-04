import { PrismaService } from '../../prisma/prisma.service';
export type ReportRange = 'month' | 'quarter' | 'year' | 'last_year' | 'custom';
export declare class ReportsService {
    private readonly prisma;
    constructor(prisma: PrismaService);
    private resolveDateWindow;
    getPersonalReport(userId: string, range?: ReportRange, startDate?: string, endDate?: string): Promise<{
        range: ReportRange;
        startDate: string;
        endDate: string;
        trend: {
            label: string;
            inProgress: number;
            completed: number;
        }[];
        distribution: {
            totalAmount: string;
            totalCount: number;
            items: {
                type: import(".prisma/client").$Enums.TemplateType;
                label: string;
                amount: string;
                numericAmount: number;
                count: number;
                percentage: number;
            }[];
        };
        details: {
            id: string;
            docNo: string;
            title: string;
            templateLabel: string;
            amount: string;
            status: import(".prisma/client").$Enums.DocumentStatus;
            createdAt: Date;
        }[];
    }>;
    getBudgetReport(range?: ReportRange): Promise<{
        range: ReportRange;
        items: {
            id: string;
            scopeType: import(".prisma/client").$Enums.BudgetScope;
            scopeLabel: string;
            scopeName: string;
            period: string;
            totalAmount: string;
            usedAmount: string;
            frozenAmount: string;
            remainingAmount: string;
            usageRate: number;
        }[];
    }>;
}
