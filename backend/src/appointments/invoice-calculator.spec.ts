import {
  calculateInvoice,
  invoiceAmountsToJson,
} from './invoice-calculator.js';

describe('calculateInvoice', () => {
  it('adds fees and no discount for one service', () => {
    const amounts = calculateInvoice(['12.34']);
    expect(invoiceAmountsToJson(amounts)).toEqual({
      subtotal: 12.34,
      discount: 0,
      fees: 5,
      total: 17.34,
    });
  });

  it('discounts multiple services using integer-cent rounding', () => {
    const amounts = calculateInvoice(['0.05', '0.05']);
    expect(invoiceAmountsToJson(amounts)).toEqual({
      subtotal: 0.1,
      discount: 0.01,
      fees: 5,
      total: 5.09,
    });
  });

  it('calculates the full discount on multiple services', () => {
    expect(invoiceAmountsToJson(calculateInvoice(['20.00', '10.00']))).toEqual({
      subtotal: 30,
      discount: 3,
      fees: 5,
      total: 32,
    });
  });
});
