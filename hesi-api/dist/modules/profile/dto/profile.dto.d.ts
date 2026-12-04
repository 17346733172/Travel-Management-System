export declare class ShortcutItemDto {
    key: string;
    label: string;
    enabled: boolean;
}
export declare class UpdateShortcutsDto {
    shortcuts: ShortcutItemDto[];
}
export declare class UpdateUserProfileDto {
    name?: string;
    phone?: string;
    email?: string;
    bankCardJson?: Record<string, unknown>;
}
export declare class UpdateUserConfigDto {
    invoiceTitleJson?: Record<string, unknown>;
    yishangCardJson?: Record<string, unknown>;
    delegationJson?: Record<string, unknown>;
    repaymentsJson?: unknown[];
}
