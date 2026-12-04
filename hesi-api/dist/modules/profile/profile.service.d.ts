import { PrismaService } from '../../prisma/prisma.service';
import { ShortcutItemDto, UpdateUserConfigDto, UpdateUserProfileDto } from './dto/profile.dto';
export declare class ProfileService {
    private readonly prisma;
    constructor(prisma: PrismaService);
    getOverview(userId: string): Promise<{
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
    updateUser(userId: string, dto: UpdateUserProfileDto): Promise<{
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
    updateShortcuts(userId: string, shortcuts: ShortcutItemDto[]): Promise<import("@prisma/client/runtime/library").JsonValue>;
    updateConfig(userId: string, dto: UpdateUserConfigDto): Promise<{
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
