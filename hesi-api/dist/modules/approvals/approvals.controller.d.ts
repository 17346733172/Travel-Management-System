import { AuthUserPayload } from '../../common/decorators/current-user.decorator';
import { ApprovalsService } from './approvals.service';
import { ApprovalActionDto } from './dto/approval-action.dto';
export declare class ApprovalsController {
    private readonly approvalsService;
    constructor(approvalsService: ApprovalsService);
    handleAction(documentId: string, user: AuthUserPayload, dto: ApprovalActionDto): Promise<{
        title: string;
        id: string;
        docNo: string;
        templateType: import(".prisma/client").$Enums.TemplateType;
        category: import(".prisma/client").$Enums.ExpenseCategory;
        amount: import("@prisma/client/runtime/library").Decimal;
        status: import(".prisma/client").$Enums.DocumentStatus;
        applicantId: string;
        currentApproverId: string | null;
        ccUserIds: import("@prisma/client/runtime/library").JsonValue;
        formData: import("@prisma/client/runtime/library").JsonValue;
        isPrinted: boolean;
        deletedAt: Date | null;
        createdAt: Date;
        updatedAt: Date;
    }>;
}
