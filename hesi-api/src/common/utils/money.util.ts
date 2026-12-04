import Decimal from 'decimal.js';

export type MoneyInput = string | number | Decimal | { toString(): string } | null | undefined;

export function toDecimal(value: MoneyInput): Decimal {
  if (value === null || value === undefined || value === '') {
    return new Decimal(0);
  }
  return new Decimal(value.toString());
}

export function addMoney(...values: MoneyInput[]): string {
  return values
    .reduce<Decimal>((acc, val) => acc.plus(toDecimal(val)), new Decimal(0))
    .toFixed(2);
}

export function subMoney(a: MoneyInput, b: MoneyInput): string {
  return toDecimal(a).minus(toDecimal(b)).toFixed(2);
}

export function formatMoney(value: MoneyInput): string {
  return toDecimal(value).toFixed(2);
}
