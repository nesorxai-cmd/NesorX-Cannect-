import test from 'node:test';
import assert from 'node:assert/strict';
import {
  inrMinorToWords,
  formatInvoiceNumber,
  calculateInvoiceTotals,
  calculateInclusiveTaxTotals,
  buildInvoicePdfFilename,
  isValidInvoiceTemplateId,
} from './invoiceLogic';
import { INVOICE_TEMPLATES } from '../constants/invoiceTemplates';

test('catalog defines exactly 10 unique invoice design templates', () => {
  assert.equal(INVOICE_TEMPLATES.length, 10);
  const ids = new Set(INVOICE_TEMPLATES.map((t) => t.id));
  assert.equal(ids.size, 10);
  assert.equal(isValidInvoiceTemplateId('obsidian-executive'), true);
  assert.equal(isValidInvoiceTemplateId('warm-editorial'), true);
  assert.equal(isValidInvoiceTemplateId('not-a-template'), false);
});

test('inrMinorToWords formats Indian Rupees and Paise accurately', () => {
  assert.equal(inrMinorToWords(0), 'Zero Rupees Only');
  assert.equal(inrMinorToWords(99900), 'Rupees Nine Hundred Ninety Nine Only');
  assert.equal(inrMinorToWords(299900), 'Rupees Two Thousand Nine Hundred Ninety Nine Only');
  assert.equal(inrMinorToWords(12500050), 'Rupees One Lakh Twenty Five Thousand and Fifty Paise Only');
});

test('formatInvoiceNumber creates clean padded sequential invoice numbers', () => {
  assert.equal(formatInvoiceNumber('nx-inv', 1, '2026-12-22T00:00:00Z'), 'NX-INV-2026-0001');
  assert.equal(formatInvoiceNumber('NX/BILL', 42, '2026-05-01T00:00:00Z'), 'NXBILL-2026-0042');
});

test('calculateInvoiceTotals and calculateInclusiveTaxTotals preserve exact paise math', () => {
  const exclusive = calculateInvoiceTotals(
    [{ description: 'Pro Plan', qty: 1, unitPriceMinor: 100000, totalMinor: 100000 }],
    true,
    18,
  );
  assert.equal(exclusive.subtotalMinor, 100000);
  assert.equal(exclusive.taxAmountMinor, 18000);
  assert.equal(exclusive.totalMinor, 118000);

  const inclusive = calculateInclusiveTaxTotals(118000, true, 18);
  assert.equal(inclusive.subtotalMinor, 100000);
  assert.equal(inclusive.taxAmountMinor, 18000);
  assert.equal(inclusive.totalMinor, 118000);

  const noTax = calculateInclusiveTaxTotals(99900, false, 18);
  assert.equal(noTax.subtotalMinor, 99900);
  assert.equal(noTax.taxAmountMinor, 0);
  assert.equal(noTax.totalMinor, 99900);
});

test('buildInvoicePdfFilename sanitizes unsafe characters', () => {
  assert.equal(buildInvoicePdfFilename('NX-INV-2026-0001'), 'NX-INV-2026-0001.pdf');
  assert.equal(buildInvoicePdfFilename('../bad/name'), '___bad_name.pdf');
});
