import { INVOICE_RULES } from './invoice-rules.js';

export interface InvoiceAmounts {
  subtotalCents: number;
  discountCents: number;
  feesCents: number;
  totalCents: number;
}

export interface InvoiceAmountsJson {
  subtotal: number;
  discount: number;
  fees: number;
  total: number;
}

export const priceToCents = (price: string): number => {
  const match = /^(0|[1-9]\d*)(?:\.(\d{1,2}))?$/.exec(price);
  if (!match) {
    throw new Error('Invalid persisted service price');
  }
  const fraction = (match[2] ?? '').padEnd(2, '0');
  return Number(match[1]) * 100 + Number(fraction);
};

export const calculateInvoice = (prices: string[]): InvoiceAmounts => {
  const subtotalCents = prices.reduce(
    (total, price) => total + priceToCents(price),
    0,
  );
  const discountCents =
    prices.length >= INVOICE_RULES.DISCOUNT_MINIMUM_SERVICES
      ? Math.round(
          (subtotalCents * INVOICE_RULES.DISCOUNT_BASIS_POINTS) / 10_000,
        )
      : 0;
  const feesCents = INVOICE_RULES.FEES_CENTS;

  return {
    subtotalCents,
    discountCents,
    feesCents,
    totalCents: subtotalCents - discountCents + feesCents,
  };
};

export const invoiceAmountsToJson = (
  amounts: InvoiceAmounts,
): InvoiceAmountsJson => ({
  subtotal: amounts.subtotalCents / 100,
  discount: amounts.discountCents / 100,
  fees: amounts.feesCents / 100,
  total: amounts.totalCents / 100,
});
