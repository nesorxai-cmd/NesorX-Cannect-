import { jsPDF } from 'jspdf';
import type { InvoiceRecord, InvoiceSettings, InvoiceTemplateId } from '../types';
import { getInvoiceTemplate } from '../constants/invoiceTemplates';
import {
  buildInvoicePdfFilename,
  formatInvoiceDate,
  formatPaymentMethodLabel,
  inrMinorToWords,
} from './invoiceLogic';

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [15, 23, 42];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function pdfMoney(minor: number): string {
  const rupees = (Number(minor) || 0) / 100;
  return `Rs. ${rupees.toLocaleString('en-IN', {
    minimumFractionDigits: rupees % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function downloadInvoicePdf(
  invoice: InvoiceRecord,
  templateId: InvoiceTemplateId | undefined,
  settings: InvoiceSettings,
): void {
  const tpl = getInvoiceTemplate(templateId || invoice.templateId || settings.defaultTemplateId);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210;
  const pageH = 297;
  const margin = 16;
  const contentW = pageW - margin * 2;

  const primary = hexToRgb(tpl.primaryHex);
  const secondary = hexToRgb(tpl.secondaryHex);
  const headerBg = hexToRgb(tpl.headerBgHex);
  const headerText = hexToRgb(tpl.headerTextHex);
  const paperBg = hexToRgb(tpl.paperBgHex);

  const isDarkHeader =
    tpl.id === 'obsidian-executive' ||
    tpl.id === 'royal-indigo-modern' ||
    tpl.id === 'luxury-gold' ||
    tpl.id === 'midnight-split';

  // Paper background
  doc.setFillColor(...paperBg);
  doc.rect(0, 0, pageW, pageH, 'F');

  let y = 0;

  // ── Distinct Header Layouts by Template ──────────────────────────────
  if (tpl.id === 'midnight-split') {
    // Full dark left sidebar strip on top-left
    doc.setFillColor(...headerBg);
    doc.rect(0, 0, 62, pageH, 'F');
    doc.setFillColor(...primary);
    doc.rect(0, 0, 62, 5, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text(settings.companyLegalName.split('(')[0].trim().slice(0, 18), 10, 22);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(203, 213, 225);
    doc.text(doc.splitTextToSize(settings.companyAddress, 44), 10, 30);
    doc.text(settings.companyEmail, 10, 44);
    doc.text(settings.companyPhone, 10, 50);
    if (settings.gstin) doc.text(`GSTIN: ${settings.gstin}`, 10, 57);

    // Sidebar Meta
    doc.setDrawColor(51, 65, 85);
    doc.line(10, 68, 52, 68);
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text('INVOICE NUMBER', 10, 77);
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text(invoice.invoiceNumber, 10, 83);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text('ISSUED DATE', 10, 95);
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(9);
    doc.text(formatInvoiceDate(invoice.issuedAt), 10, 101);

    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text('PAYMENT REF', 10, 113);
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(8.5);
    doc.text(doc.splitTextToSize(invoice.paymentRef || '—', 44), 10, 119);

    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text('STATUS', 10, 134);
    doc.setFillColor(16, 185, 129);
    doc.roundedRect(10, 138, 28, 7, 2, 2, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text(invoice.status.toUpperCase(), 14, 143);

    // Sidebar bottom total highlight
    doc.setFillColor(...primary);
    doc.roundedRect(8, 232, 46, 26, 2.5, 2.5, 'F');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(219, 234, 254);
    doc.text('TOTAL PAID', 13, 241);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(255, 255, 255);
    doc.text(pdfMoney(invoice.totalMinor), 13, 251);

    // Right content column
    const rx = 74;
    const rw = pageW - rx - 14;
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(22);
    doc.text('TAX INVOICE', rx, 26);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text('BILLED TO', rx, 44);
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(invoice.customerName, rx, 51);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    let cy = 57;
    if (invoice.customerBusiness) { doc.text(invoice.customerBusiness, rx, cy); cy += 5; }
    doc.text(invoice.customerEmail, rx, cy); cy += 5;
    if (invoice.customerPhone) { doc.text(invoice.customerPhone, rx, cy); cy += 5; }
    if (invoice.customerGstin) { doc.text(`GSTIN: ${invoice.customerGstin}`, rx, cy); cy += 5; }

    y = 84;
    // Table Header
    doc.setFillColor(241, 245, 249);
    doc.rect(rx, y, rw, 9, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(51, 65, 85);
    doc.text('DESCRIPTION', rx + 3, y + 6);
    doc.text('QTY', rx + rw - 44, y + 6, { align: 'right' });
    doc.text('RATE', rx + rw - 24, y + 6, { align: 'right' });
    doc.text('AMOUNT', rx + rw - 3, y + 6, { align: 'right' });
    y += 10;

    for (const item of invoice.items) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(15, 23, 42);
      doc.text(doc.splitTextToSize(item.description, rw - 52), rx + 3, y + 5);
      doc.setFont('helvetica', 'normal');
      doc.text(String(item.qty), rx + rw - 44, y + 5, { align: 'right' });
      doc.text(pdfMoney(item.unitPriceMinor), rx + rw - 24, y + 5, { align: 'right' });
      doc.setFont('helvetica', 'bold');
      doc.text(pdfMoney(item.totalMinor), rx + rw - 3, y + 5, { align: 'right' });
      if (item.subtext) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(100, 116, 139);
        doc.text(doc.splitTextToSize(item.subtext, rw - 52), rx + 3, y + 10);
        y += 6;
      }
      y += 9;
      doc.setDrawColor(226, 232, 240);
      doc.line(rx, y, rx + rw, y);
      y += 3;
    }

    y += 6;
    const sumX = rx + rw - 64;
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text('Subtotal', sumX, y);
    doc.text(pdfMoney(invoice.subtotalMinor), rx + rw - 3, y, { align: 'right' });
    y += 6;
    if (invoice.taxAmountMinor > 0) {
      doc.text(`Tax / GST (${invoice.taxRatePercent}%)`, sumX, y);
      doc.text(pdfMoney(invoice.taxAmountMinor), rx + rw - 3, y, { align: 'right' });
      y += 6;
    }
    doc.setDrawColor(...primary);
    doc.setLineWidth(0.5);
    doc.line(sumX, y, rx + rw, y);
    y += 7;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text('Total', sumX, y);
    doc.text(pdfMoney(invoice.totalMinor), rx + rw - 3, y, { align: 'right' });

    y += 14;
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(doc.splitTextToSize(`Amount in words: ${inrMinorToWords(invoice.totalMinor)}`, rw), rx, y);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.text(doc.splitTextToSize(settings.footerNote, rw), rx, pageH - 22);
    doc.text(doc.splitTextToSize(settings.termsNote, rw), rx, pageH - 14);
    doc.save(buildInvoicePdfFilename(invoice.invoiceNumber));
    return;
  }

  // Standard Full-Width Header Templates (9 layouts with distinct visual styling)
  if (isDarkHeader) {
    doc.setFillColor(...headerBg);
    doc.rect(0, 0, pageW, 48, 'F');
    doc.setFillColor(...(tpl.id === 'luxury-gold' ? secondary : primary));
    doc.rect(0, 48, pageW, 2.2, 'F');
  } else if (tpl.id === 'teal-minimalist') {
    doc.setFillColor(...primary);
    doc.rect(0, 0, 5, pageH, 'F');
    doc.setFillColor(...headerBg);
    doc.rect(5, 0, pageW - 5, 42, 'F');
  } else if (tpl.id === 'emerald-gst' || tpl.id === 'gradient-saas' || tpl.id === 'warm-editorial') {
    doc.setFillColor(...headerBg);
    doc.rect(0, 0, pageW, 46, 'F');
    doc.setFillColor(...primary);
    doc.rect(0, 46, pageW, 1.5, 'F');
  } else if (tpl.id === 'classic-ledger') {
    doc.setDrawColor(...primary);
    doc.setLineWidth(0.8);
    doc.rect(8, 8, pageW - 16, pageH - 16);
    doc.setLineWidth(0.25);
    doc.rect(10, 10, pageW - 20, pageH - 20);
  } else if (tpl.id === 'swiss-grid') {
    doc.setFillColor(...primary);
    doc.rect(0, 0, pageW, 4, 'F');
    doc.setDrawColor(17, 24, 39);
    doc.setLineWidth(0.6);
    doc.line(margin, 44, pageW - margin, 44);
  }

  // Header brand + invoice title
  doc.setTextColor(...headerText);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text(settings.companyLegalName.split('(')[0].trim(), margin, 22);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  if (isDarkHeader) {
    doc.setTextColor(226, 232, 240);
  } else {
    doc.setTextColor(71, 85, 105);
  }
  doc.text(settings.companyAddress, margin, 29);
  doc.text(`${settings.companyEmail}  |  ${settings.companyPhone}`, margin, 35);
  if (settings.gstin) {
    doc.text(`GSTIN: ${settings.gstin}`, margin, 41);
  }

  doc.setTextColor(...headerText);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.text(tpl.id === 'emerald-gst' ? 'TAX INVOICE' : 'INVOICE', pageW - margin, 23, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(invoice.invoiceNumber, pageW - margin, 31, { align: 'right' });

  // Paid Badge
  const badgeColor: [number, number, number] =
    invoice.status === 'paid'
      ? [5, 150, 105]
      : invoice.status === 'refunded'
        ? [217, 119, 6]
        : [79, 70, 229];
  doc.setFillColor(...badgeColor);
  doc.roundedRect(pageW - margin - 26, 35, 26, 6.5, 2, 2, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text(invoice.status.toUpperCase(), pageW - margin - 13, 39.5, { align: 'center' });

  y = 60;

  // Bill To + Invoice Meta 2-column block
  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text('BILLED TO', margin, y);
  doc.text('INVOICE DETAILS', pageW - margin - 64, y);

  y += 6;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(invoice.customerName, margin, y);

  const metaRows: Array<[string, string]> = [
    ['Issued Date:', formatInvoiceDate(invoice.issuedAt)],
    ['Payment Date:', formatInvoiceDate(invoice.paidAt || invoice.issuedAt)],
    ['Method:', formatPaymentMethodLabel(invoice.paymentMethod)],
    ['Reference:', invoice.paymentRef || '—'],
  ];

  doc.setFontSize(8.5);
  let my = y;
  for (const [label, val] of metaRows) {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(label, pageW - margin - 64, my);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(val.slice(0, 28), pageW - margin, my, { align: 'right' });
    my += 5.5;
  }

  let cy = y + 5.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  if (invoice.customerBusiness) { doc.text(invoice.customerBusiness, margin, cy); cy += 5; }
  doc.text(invoice.customerEmail, margin, cy); cy += 5;
  if (invoice.customerPhone) { doc.text(invoice.customerPhone, margin, cy); cy += 5; }
  if (invoice.customerAddress) {
    const addrLines = doc.splitTextToSize(invoice.customerAddress, 88);
    doc.text(addrLines, margin, cy);
    cy += addrLines.length * 4.5;
  }
  if (invoice.customerGstin) { doc.text(`GSTIN: ${invoice.customerGstin}`, margin, cy); cy += 5; }

  y = Math.max(cy, my) + 10;

  // Line Items Table Header
  if (tpl.id === 'classic-ledger' || tpl.id === 'swiss-grid') {
    doc.setDrawColor(...primary);
    doc.setLineWidth(0.4);
    doc.rect(margin, y, contentW, 9.5);
  } else {
    doc.setFillColor(...primary);
    doc.roundedRect(margin, y, contentW, 9.5, 1.5, 1.5, 'F');
  }
  const tableHeaderTextColor: [number, number, number] =
    tpl.id === 'classic-ledger' || tpl.id === 'swiss-grid' ? primary : [255, 255, 255];
  doc.setTextColor(...tableHeaderTextColor);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  const showHsn = tpl.id === 'emerald-gst' || settings.taxEnabled;
  doc.text('ITEM / DESCRIPTION', margin + 4, y + 6.2);
  if (showHsn) doc.text('HSN/SAC', margin + contentW - 72, y + 6.2, { align: 'right' });
  doc.text('QTY', margin + contentW - 50, y + 6.2, { align: 'right' });
  doc.text('RATE', margin + contentW - 28, y + 6.2, { align: 'right' });
  doc.text('AMOUNT', margin + contentW - 4, y + 6.2, { align: 'right' });

  y += 11;

  for (const item of invoice.items) {
    const descLines = doc.splitTextToSize(item.description, showHsn ? 92 : 112);
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text(descLines, margin + 4, y + 5.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    if (showHsn) doc.text(item.hsnSac || '998314', margin + contentW - 72, y + 5.5, { align: 'right' });
    doc.text(String(item.qty), margin + contentW - 50, y + 5.5, { align: 'right' });
    doc.text(pdfMoney(item.unitPriceMinor), margin + contentW - 28, y + 5.5, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.text(pdfMoney(item.totalMinor), margin + contentW - 4, y + 5.5, { align: 'right' });

    let rowH = Math.max(8, descLines.length * 4.5 + 3);
    if (item.subtext) {
      const subLines = doc.splitTextToSize(item.subtext, showHsn ? 92 : 112);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(subLines, margin + 4, y + 5.5 + descLines.length * 4.5);
      rowH += subLines.length * 4;
    }

    y += rowH + 3;
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(margin, y, pageW - margin, y);
    y += 2.5;
  }

  // Totals Section
  y += 8;
  const totalsW = 74;
  const totalsX = pageW - margin - totalsW;

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text('Subtotal', totalsX, y);
  doc.setTextColor(15, 23, 42);
  doc.text(pdfMoney(invoice.subtotalMinor), pageW - margin, y, { align: 'right' });
  y += 6;

  if (invoice.discountMinor > 0) {
    doc.setTextColor(5, 150, 105);
    doc.text('Discount', totalsX, y);
    doc.text(`- ${pdfMoney(invoice.discountMinor)}`, pageW - margin, y, { align: 'right' });
    y += 6;
  }

  if (invoice.taxAmountMinor > 0) {
    if (tpl.id === 'emerald-gst') {
      const half = Math.round(invoice.taxAmountMinor / 2);
      const other = invoice.taxAmountMinor - half;
      const halfRate = invoice.taxRatePercent / 2;
      doc.setTextColor(71, 85, 105);
      doc.text(`CGST (${halfRate}%)`, totalsX, y);
      doc.text(pdfMoney(half), pageW - margin, y, { align: 'right' });
      y += 5.5;
      doc.text(`SGST (${halfRate}%)`, totalsX, y);
      doc.text(pdfMoney(other), pageW - margin, y, { align: 'right' });
      y += 6;
    } else {
      doc.setTextColor(71, 85, 105);
      doc.text(`GST (${invoice.taxRatePercent}%)`, totalsX, y);
      doc.text(pdfMoney(invoice.taxAmountMinor), pageW - margin, y, { align: 'right' });
      y += 6;
    }
  }

  // Highlighted Grand Total Box
  doc.setFillColor(...(tpl.id === 'luxury-gold' ? headerBg : primary));
  doc.roundedRect(totalsX - 4, y + 1, totalsW + 4, 12, 2, 2, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(invoice.status === 'paid' ? 'TOTAL PAID' : 'TOTAL DUE', totalsX, y + 8.5);
  doc.setFontSize(12.5);
  doc.text(pdfMoney(invoice.totalMinor), pageW - margin - 2, y + 8.5, { align: 'right' });

  // Amount in Words on left side
  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text('AMOUNT IN WORDS', margin, y - 6);
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8.5);
  doc.setTextColor(30, 41, 59);
  doc.text(doc.splitTextToSize(inrMinorToWords(invoice.totalMinor), 92), margin, y);

  y += 26;

  // Notes & Payment Info Box
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, contentW, 24, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...primary);
  doc.text('PAYMENT & BILLING INFORMATION', margin + 4, y + 6);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text(settings.bankOrUpiInfo, margin + 4, y + 12);
  if (invoice.notes) {
    doc.text(doc.splitTextToSize(invoice.notes, contentW - 8), margin + 4, y + 18);
  }

  // Authorized Signature line
  const sigY = pageH - 42;
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.3);
  doc.line(pageW - margin - 52, sigY, pageW - margin, sigY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Authorized Signatory', pageW - margin, sigY + 5, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(settings.companyLegalName.split('(')[0].trim(), pageW - margin, sigY + 9.5, { align: 'right' });

  // Footer
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, pageH - 25, pageW - margin, pageH - 25);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...primary);
  doc.text(doc.splitTextToSize(settings.footerNote, contentW), pageW / 2, pageH - 19, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(100, 116, 139);
  doc.text(doc.splitTextToSize(settings.termsNote, contentW), pageW / 2, pageH - 13, { align: 'center' });

  doc.save(buildInvoicePdfFilename(invoice.invoiceNumber));
}
