import Decimal from 'decimal.js';
export type MoneyInput = string | number | Decimal | {
    toString(): string;
} | null | undefined;
export declare function toDecimal(value: MoneyInput): Decimal;
export declare function addMoney(...values: MoneyInput[]): string;
export declare function subMoney(a: MoneyInput, b: MoneyInput): string;
export declare function formatMoney(value: MoneyInput): string;
