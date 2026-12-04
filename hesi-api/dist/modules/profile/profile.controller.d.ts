import { AuthUserPayload } from '../../common/decorators/current-user.decorator';
import { UpdateShortcutsDto, UpdateUserConfigDto, UpdateUserProfileDto } from './dto/profile.dto';
import { ProfileService } from './profile.service';
export declare class ProfileController {
    private readonly profileService;
    constructor(profileService: ProfileService);
    getOverview(user: AuthUserPayload): Promise<{
        user: {
            walletBalance: string;
            title: string;
            id: string;
            createdAt: Date;
            updatedAt: Date;
            name: string;
            username: string;
            department: string;
            role: import(".prisma/client").$Enums.UserRole;
            phone: string | null;
            email: string | null;
            avatar: string | null;
            bankCardJson: import("@prisma/client/runtime/library").JsonValue | null;
        };
        config: {
            shortcuts: any;
            invoiceTitle: any;
            yishangCard: any;
            delegation: any;
            repayments: any;
        };
    }>;
    updateUser(user: AuthUserPayload, dto: UpdateUserProfileDto): Promise<{
        walletBalance: string;
        title: string;
        id: string;
        createdAt: Date;
        updatedAt: Date;
        name: string;
        username: string;
        department: string;
        role: import(".prisma/client").$Enums.UserRole;
        phone: string | null;
        email: string | null;
        avatar: string | null;
        bankCardJson: import("@prisma/client/runtime/library").JsonValue | null;
    }>;
    updateShortcuts(user: AuthUserPayload, dto: UpdateShortcutsDto): Promise<import("@prisma/client/runtime/library").JsonValue>;
    updateConfig(user: AuthUserPayload, dto: UpdateUserConfigDto): Promise<{
        id: string;
        updatedAt: Date;
        userId: string;
        invoiceTitleJson: import("@prisma/client/runtime/library").JsonValue;
        yishangCardJson: import("@prisma/client/runtime/library").JsonValue;
        delegationJson: import("@prisma/client/runtime/library").JsonValue;
        repaymentsJson: import("@prisma/client/runtime/library").JsonValue;
        shortcutsJson: import("@prisma/client/runtime/library").JsonValue;
    }>;
    getContacts(): Promise<{
        title: string;
        id: string;
        name: string;
        username: string;
        department: string;
        role: import(".prisma/client").$Enums.UserRole;
        phone: string | null;
        email: string | null;
    }[]>;
}
