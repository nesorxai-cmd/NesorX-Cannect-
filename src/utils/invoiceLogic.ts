import type { InvoiceLineItem, InvoiceTemplateId } from '../types';
import { INVOICE_TEMPLATE_MAP } from '../constants/invoiceTemplates';

const ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
  'Seventeen', 'Eighteen', 'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function twoDigitsToWords(n: number): string {
  if (n === 0) return '';
  if (n < 20) return ONES[n];
  const t = Math.floor(n / 10);
  const o = n % 10;
  return o ? `${TENS[t]} ${ONES[o]}` : TENS[t];
}

function threeDigitsToWords(n: number): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  if (h && r) return `${ONES[h]} Hundred ${twoDigitsToWords(r)}`;
  if (h) return `${ONES[h]} Hundred`;
  return twoDigitsToWords(r);
}

/** Converts an amount in minor units (paise) into Indian Rupee words. */
export function inrMinorToWords(amountMinor: number): string {
  const safeMinor = Math.max(0, Math.round(Number(amountMinor) || 0));
  const rupees = Math.floor(safeMinor / 100);
  const paise = safeMinor % 100;

  if (rupees === 0 && paise === 0) return 'Zero Rupees Only';

  const crore = Math.floor(rupees / 10000000);
  const lakh = Math.floor((rupees % 10000000) / 100000);
  const thousand = Math.floor((rupees % 100000) / 1000);
  const rest = rupees % 1000;

  const parts: string[] = [];
  if (crore) parts.push(`${threeDigitsToWords(crore)} Crore`);
  if (lakh) parts.push(`${twoDigitsToWords(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigitsToWords(thousand)} Thousand`);
  if (rest) parts.push(threeDigitsToWords(rest));

  let result = parts.length ? `Rupees ${parts.join(' ')}` : '';
  if (paise) {
    result += `${result ? ' and ' : ''}${twoDigitsToWords(paise)} Paise`;
  }
  return `${result} Only`;
}

export function formatInvoiceNumber(prefix: string, seq: number, dateIso?: string): string {
  const cleanPrefix = (prefix || 'NX-INV').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 14) || 'NX-INV';
  const year = dateIso ? new Date(dateIso).getFullYear() : new Date().getFullYear();
  const safeSeq = Math.max(1, Math.floor(seq));
  return `${cleanPrefix}-${Number.isFinite(year) ? year : 2026}-${String(safeSeq).padStart(4, '0')}`;
}

export function calculateInvoiceTotals(
  items: InvoiceLineItem[],
  taxEnabled: boolean,
  taxRatePercent: number,
  discountMinor = 0,
): {
  subtotalMinor: number;
  discountMinor: number;
  taxRatePercent: number;
  taxAmountMinor: number;
  totalMinor: number;
} {
  const subtotalMinor = items.reduce(
    (sum, item) => sum + Math.max(0, Math.round(item.totalMinor || item.qty * item.unitPriceMinor || 0)),
    0,
  );
  const safeDiscount = Math.min(subtotalMinor, Math.max(0, Math.round(discountMinor || 0)));
  const taxable = Math.max(0, subtotalMinor - safeDiscount);
  const effectiveRate = taxEnabled ? Math.min(50, Math.max(0, Number(taxRatePercent) || 0)) : 0;
  // GST-inclusive or exclusive: we compute tax cleanly on top when enabled so totalMinor matches tax breakdown exactly
  const taxAmountMinor = effectiveRate > 0 ? Math.round((taxable * effectiveRate) / 100) : 0;
  return {
    subtotalMinor,
    discountMinor: safeDiscount,
    taxRatePercent: effectiveRate,
    taxAmountMinor,
    totalMinor: taxable + taxAmountMinor,
  };
}

/** Extracts tax breakdown when the paid amount is already GST-inclusive. */
export function calculateInclusiveTaxTotals(
  paidTotalMinor: number,
  taxEnabled: boolean,
  taxRatePercent: number,
): {
  subtotalMinor: number;
  taxRatePercent: number;
  taxAmountMinor: number;
  totalMinor: number;
} {
  const totalMinor = Math.max(0, Math.round(paidTotalMinor || 0));
  const effectiveRate = taxEnabled ? Math.min(50, Math.max(0, Number(taxRatePercent) || 0)) : 0;
  if (effectiveRate <= 0) {
    return { subtotalMinor: totalMinor, taxRatePercent: 0, taxAmountMinor: 0, totalMinor };
  }
  const subtotalMinor = Math.round((totalMinor * 100) / (100 + effectiveRate));
  const taxAmountMinor = totalMinor - subtotalMinor;
  return { subtotalMinor, taxRatePercent: effectiveRate, taxAmountMinor, totalMinor };
}

export function isValidInvoiceTemplateId(id: unknown): id is InvoiceTemplateId {
  return typeof id === 'string' && id in INVOICE_TEMPLATE_MAP;
}

export function buildInvoicePdfFilename(invoiceNumber: string): string {
  const safe = (invoiceNumber || 'invoice').replace(/[^a-zA-Z0-9_-]/g, '_');
  return `${safe}.pdf`;
}

export function formatInvoiceDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatPaymentMethodLabel(method: string): string {
  switch (method) {
    case 'whatsapp':
      return 'WhatsApp Confirmed';
    case 'manual_upi':
      return 'UPI Transfer';
    case 'bank_transfer':
      return 'Bank Transfer';
    case 'trial':
      return 'Free Trial';
    default:
      return method;
  }
}
