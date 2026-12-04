import Decimal from 'decimal.js';

export function formatYuan(value: string | number | undefined | null): string {
  const num = new Decimal(value === undefined || value === null || value === '' ? 0 : value);
  return `¥${num.toFixed(2)}`;
}

export function sumMoney(values: Array<string | number>): string {
  return values
    .reduce((acc, cur) => acc.plus(new Decimal(cur || 0)), new Decimal(0))
    .toFixed(2);
}

export function formatDateShort(isoString: string): string {
  if (!isoString) return '';
  return isoString.slice(0, 10);
}
