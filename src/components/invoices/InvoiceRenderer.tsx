import { CheckCircle2, Download, Printer, X } from 'lucide-react';
import type { InvoiceRecord, InvoiceSettings, InvoiceTemplateId } from '../../types';
import { getInvoiceTemplate } from '../../constants/invoiceTemplates';
import { formatInrFromMinor } from '../../utils/cardLogic';
import {
  formatInvoiceDate,
  formatPaymentMethodLabel,
  inrMinorToWords,
} from '../../utils/invoiceLogic';
import { downloadInvoicePdf } from '../../utils/invoicePdf';

interface InvoiceRendererProps {
  invoice: InvoiceRecord;
  templateId?: InvoiceTemplateId;
  settings: InvoiceSettings;
  compact?: boolean;
}

function StatusPill({ status, dark = false }: { status: InvoiceRecord['status']; dark?: boolean }) {
  const styles: Record<InvoiceRecord['status'], string> = {
    paid: dark
      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
      : 'bg-emerald-50 text-emerald-700 border border-emerald-200',
    issued: dark
      ? 'bg-indigo-500/20 text-indigo-200 border border-indigo-400/30'
      : 'bg-indigo-50 text-indigo-700 border border-indigo-200',
    refunded: dark
      ? 'bg-amber-500/20 text-amber-200 border border-amber-400/30'
      : 'bg-amber-50 text-amber-700 border border-amber-200',
    cancelled: dark
      ? 'bg-red-500/20 text-red-200 border border-red-400/30'
      : 'bg-red-50 text-red-700 border border-red-200',
  };
  return (
    <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${styles[status]}`}>
      {status}
    </span>
  );
}

export function InvoiceRenderer({
  invoice,
  templateId,
  settings,
  compact = false,
}: InvoiceRendererProps) {
  const tpl = getInvoiceTemplate(templateId || invoice.templateId || settings.defaultTemplateId);
  const companyShort = settings.companyLegalName.split('(')[0].trim();
  const showHsn = tpl.id === 'emerald-gst' || settings.taxEnabled;
  const cgstMinor = Math.round(invoice.taxAmountMinor / 2);
  const sgstMinor = invoice.taxAmountMinor - cgstMinor;
  const halfRate = invoice.taxRatePercent / 2;

  const wrapperPad = compact ? 'text-[10px]' : 'text-xs sm:text-[13px]';

  // Template 7: Asymmetric Two-Column Dark Sidebar Split
  if (tpl.id === 'midnight-split') {
    return (
      <div className={`grid overflow-hidden rounded-lg border border-zinc-200 bg-white text-zinc-900 shadow-sm sm:grid-cols-[31%_69%] ${wrapperPad}`}>
        <aside className="flex flex-col justify-between bg-[#0F172A] p-5 text-white border-t-4 border-[#2563EB]">
          <div className="space-y-4">
            <div>
              <p className="text-sm font-bold tracking-tight">{companyShort}</p>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-300">{settings.companyAddress}</p>
              <p className="mt-1 text-[11px] text-slate-300">{settings.companyEmail}</p>
              <p className="text-[11px] text-slate-300">{settings.companyPhone}</p>
              {settings.gstin && <p className="mt-1 font-mono-data text-[10px] text-slate-400">GSTIN: {settings.gstin}</p>}
            </div>

            <div className="space-y-3 border-t border-slate-700 pt-4 text-[11px]">
              <div>
                <p className="text-[9px] font-semibold uppercase tracking-widest text-slate-400">Invoice #</p>
                <p className="font-mono-data mt-0.5 font-bold">{invoice.invoiceNumber}</p>
              </div>
              <div>
                <p className="text-[9px] font-semibold uppercase tracking-widest text-slate-400">Issued Date</p>
                <p className="mt-0.5">{formatInvoiceDate(invoice.issuedAt)}</p>
              </div>
              <div>
                <p className="text-[9px] font-semibold uppercase tracking-widest text-slate-400">Payment Ref</p>
                <p className="font-mono-data mt-0.5 break-all text-slate-200">{invoice.paymentRef}</p>
              </div>
              <div>
                <p className="text-[9px] font-semibold uppercase tracking-widest text-slate-400 mb-1">Status</p>
                <StatusPill status={invoice.status} dark />
              </div>
            </div>
          </div>

          <div className="mt-6 rounded-lg bg-[#2563EB] p-3.5 text-white">
            <p className="text-[9px] font-semibold uppercase tracking-widest text-blue-100">
              {invoice.status === 'paid' ? 'Total Paid' : 'Total Due'}
            </p>
            <p className="mt-0.5 text-xl font-bold tabular-nums">{formatInrFromMinor(invoice.totalMinor)}</p>
          </div>
        </aside>

        <div className="flex flex-col justify-between p-6">
          <div className="space-y-5">
            <div className="flex items-start justify-between border-b border-zinc-200 pb-3">
              <div>
                <h2 className="text-xl font-bold tracking-tight text-slate-900">TAX INVOICE</h2>
                <p className="text-[11px] text-slate-500">{formatPaymentMethodLabel(invoice.paymentMethod)}</p>
              </div>
              <span className="font-mono-data text-[11px] font-semibold text-blue-600">{invoice.invoiceNumber}</span>
            </div>

            <div>
              <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Billed To</p>
              <p className="mt-1 text-sm font-bold text-slate-900">{invoice.customerName}</p>
              {invoice.customerBusiness && <p className="text-slate-600">{invoice.customerBusiness}</p>}
              <p className="text-slate-600">{invoice.customerEmail}</p>
              {invoice.customerPhone && <p className="text-slate-600">{invoice.customerPhone}</p>}
              {invoice.customerGstin && <p className="font-mono-data text-[11px] text-slate-500">GSTIN: {invoice.customerGstin}</p>}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="bg-slate-100 text-[10px] font-bold uppercase tracking-wider text-slate-600">
                    <th className="px-3 py-2">Description</th>
                    <th className="px-2 py-2 text-right">Qty</th>
                    <th className="px-2 py-2 text-right">Rate</th>
                    <th className="px-3 py-2 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {invoice.items.map((item, idx) => (
                    <tr key={idx}>
                      <td className="px-3 py-2.5">
                        <p className="font-semibold text-slate-900">{item.description}</p>
                        {item.subtext && <p className="text-[11px] text-slate-500">{item.subtext}</p>}
                      </td>
                      <td className="px-2 py-2.5 text-right tabular-nums">{item.qty}</td>
                      <td className="px-2 py-2.5 text-right tabular-nums">{formatInrFromMinor(item.unitPriceMinor)}</td>
                      <td className="px-3 py-2.5 text-right font-semibold tabular-nums">{formatInrFromMinor(item.totalMinor)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="ml-auto max-w-xs space-y-1.5 border-t border-slate-200 pt-3">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="tabular-nums">{formatInrFromMinor(invoice.subtotalMinor)}</span>
              </div>
              {invoice.taxAmountMinor > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>GST ({invoice.taxRatePercent}%)</span>
                  <span className="tabular-nums">{formatInrFromMinor(invoice.taxAmountMinor)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-blue-600 pt-2 text-sm font-bold text-slate-900">
                <span>Grand Total</span>
                <span className="tabular-nums text-blue-700">{formatInrFromMinor(invoice.totalMinor)}</span>
              </div>
            </div>
          </div>

          <div className="mt-6 border-t border-slate-200 pt-3 text-[10px] text-slate-500">
            <p className="italic text-slate-600">Amount in words: {inrMinorToWords(invoice.totalMinor)}</p>
            <p className="mt-2 font-medium text-slate-700">{settings.footerNote}</p>
          </div>
        </div>
      </div>
    );
  }

  // Distinct Header / Container Styling for the remaining 9 templates
  const isObsidian = tpl.id === 'obsidian-executive';
  const isRoyal = tpl.id === 'royal-indigo-modern';
  const isTeal = tpl.id === 'teal-minimalist';
  const isGst = tpl.id === 'emerald-gst';
  const isClassic = tpl.id === 'classic-ledger';
  const isGold = tpl.id === 'luxury-gold';
  const isSwiss = tpl.id === 'swiss-grid';
  const isSaaS = tpl.id === 'gradient-saas';
  const isEditorial = tpl.id === 'warm-editorial';

  const headerClass = isObsidian
    ? 'bg-[#090B12] text-white border-b-4 border-[#4F46E5]'
    : isRoyal
      ? 'bg-gradient-to-r from-[#3730A3] via-[#4F46E5] to-[#0D9488] text-white'
      : isTeal
        ? 'bg-[#F0FDFA] text-slate-900 border-b border-teal-200'
        : isGst
          ? 'bg-[#ECFDF5] text-emerald-950 border-b-2 border-emerald-600'
          : isClassic
            ? 'bg-white text-[#1E3A8A] border-b-2 border-[#1E3A8A]'
            : isGold
              ? 'bg-[#0B0A09] text-[#FAF7F2] border-b-4 border-[#D4AF37]'
              : isSwiss
                ? 'bg-white text-zinc-950 border-b-2 border-zinc-950'
                : isSaaS
                  ? 'bg-gradient-to-br from-[#EEF2FF] via-white to-[#E0F2FE] text-indigo-950 border-b border-indigo-200'
                  : 'bg-[#FAF7F2] text-[#1C1917] border-b border-[#D6CCC2]';

  const darkHeader = isObsidian || isRoyal || isGold;
  const containerClass = isClassic
    ? 'border-4 border-double border-[#1E3A8A] bg-white'
    : isTeal
      ? 'border border-zinc-200 border-l-[6px] border-l-[#0D9488] bg-white'
      : isGold
        ? 'border border-[#D4AF37]/50 bg-[#FFFDF8]'
        : isEditorial
          ? 'border border-[#D6CCC2] bg-[#FFFDF9]'
          : isSwiss
            ? 'border-2 border-zinc-950 bg-white'
            : 'border border-zinc-200 bg-white';

  const tableHeadStyle = isClassic
    ? 'bg-blue-50 text-[#1E3A8A] border-y border-[#1E3A8A]'
    : isSwiss
      ? 'bg-zinc-950 text-white'
      : isGold
        ? 'bg-[#171411] text-[#D4AF37]'
        : isGst
          ? 'bg-[#059669] text-white'
          : isTeal
            ? 'bg-[#0D9488] text-white'
            : isEditorial
              ? 'bg-[#292524] text-[#FAF7F2]'
              : isSaaS
                ? 'bg-[#4F46E5]/10 text-[#3730A3] border-y border-indigo-200'
                : 'bg-[#4F46E5] text-white';

  const totalCardClass = isGold
    ? 'bg-[#0B0A09] text-[#FAF7F2] border border-[#D4AF37]/60'
    : isGst
      ? 'bg-[#059669] text-white'
      : isTeal
        ? 'bg-[#0D9488] text-white'
        : isClassic
          ? 'bg-[#1E3A8A] text-white'
          : isSwiss
            ? 'bg-zinc-950 text-white'
            : isEditorial
              ? 'bg-[#9A3412] text-white'
              : isRoyal
                ? 'bg-gradient-to-r from-[#4F46E5] to-[#0D9488] text-white'
                : 'bg-[#4F46E5] text-white';

  return (
    <div className={`overflow-hidden rounded-lg text-zinc-900 shadow-sm ${containerClass} ${wrapperPad}`}>
      {/* Header */}
      <div className={`flex flex-wrap items-start justify-between gap-4 px-6 py-5 ${headerClass}`}>
        <div>
          <p className={`text-lg font-bold tracking-tight ${isEditorial ? 'font-serif' : ''}`}>
            {companyShort}
          </p>
          <p className={`mt-1 max-w-xs text-[11px] leading-relaxed ${darkHeader ? 'text-slate-300' : 'text-slate-600'}`}>
            {settings.companyAddress}
          </p>
          <p className={`mt-0.5 text-[11px] ${darkHeader ? 'text-slate-300' : 'text-slate-600'}`}>
            {settings.companyEmail} · {settings.companyPhone}
          </p>
          {settings.gstin && (
            <p className={`font-mono-data mt-1 text-[10px] font-semibold ${darkHeader ? 'text-amber-300' : 'text-emerald-700'}`}>
              GSTIN: {settings.gstin}
            </p>
          )}
        </div>

        <div className="text-right">
          <p className={`text-2xl font-bold tracking-tight ${isGold ? 'text-[#D4AF37]' : ''} ${isEditorial ? 'font-serif' : ''}`}>
            {isGst ? 'TAX INVOICE' : 'INVOICE'}
          </p>
          <p className={`font-mono-data mt-0.5 text-xs font-semibold ${darkHeader ? 'text-slate-200' : 'text-slate-700'}`}>
            {invoice.invoiceNumber}
          </p>
          <div className="mt-2 flex justify-end">
            <StatusPill status={invoice.status} dark={darkHeader} />
          </div>
        </div>
      </div>

      {/* Body */}
      <div className="space-y-6 p-6">
        {/* Bill To + Invoice Metadata */}
        <div className={`grid gap-4 sm:grid-cols-2 ${isSwiss ? 'border-b border-zinc-900 pb-5' : ''}`}>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Billed To</p>
            <p className="mt-1 text-sm font-bold text-slate-900">{invoice.customerName}</p>
            {invoice.customerBusiness && <p className="font-medium text-slate-700">{invoice.customerBusiness}</p>}
            <p className="text-slate-600">{invoice.customerEmail}</p>
            {invoice.customerPhone && <p className="text-slate-600">{invoice.customerPhone}</p>}
            {invoice.customerAddress && <p className="mt-0.5 text-slate-500">{invoice.customerAddress}</p>}
            {invoice.customerGstin && (
              <p className="font-mono-data mt-1 text-[11px] font-medium text-slate-600">
                GSTIN: {invoice.customerGstin}
              </p>
            )}
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 text-[11px] space-y-1.5">
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Issued Date</span>
              <span className="font-semibold text-slate-900">{formatInvoiceDate(invoice.issuedAt)}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Payment Date</span>
              <span className="font-semibold text-slate-900">{formatInvoiceDate(invoice.paidAt || invoice.issuedAt)}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Method</span>
              <span className="font-semibold text-slate-900">{formatPaymentMethodLabel(invoice.paymentMethod)}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Reference</span>
              <span className="font-mono-data font-semibold text-slate-900 break-all text-right">{invoice.paymentRef}</span>
            </div>
          </div>
        </div>

        {/* Line Items */}
        <div className="overflow-x-auto">
          <table className={`w-full text-left ${isClassic || isSwiss ? 'border border-slate-300' : ''}`}>
            <thead>
              <tr className={`text-[10px] font-bold uppercase tracking-wider ${tableHeadStyle}`}>
                <th className="px-3 py-2.5">Item / Description</th>
                {showHsn && <th className="px-2 py-2.5 text-right">HSN/SAC</th>}
                <th className="px-2 py-2.5 text-right">Qty</th>
                <th className="px-2 py-2.5 text-right">Rate</th>
                <th className="px-3 py-2.5 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {invoice.items.map((item, idx) => (
                <tr key={idx} className={isClassic || isSwiss ? 'divide-x divide-slate-200' : ''}>
                  <td className="px-3 py-3">
                    <p className="font-semibold text-slate-900">{item.description}</p>
                    {item.subtext && <p className="mt-0.5 text-[11px] text-slate-500">{item.subtext}</p>}
                  </td>
                  {showHsn && (
                    <td className="font-mono-data px-2 py-3 text-right text-[11px] text-slate-600">
                      {item.hsnSac || '998314'}
                    </td>
                  )}
                  <td className="px-2 py-3 text-right tabular-nums text-slate-700">{item.qty}</td>
                  <td className="px-2 py-3 text-right tabular-nums text-slate-700">{formatInrFromMinor(item.unitPriceMinor)}</td>
                  <td className="px-3 py-3 text-right font-bold tabular-nums text-slate-900">{formatInrFromMinor(item.totalMinor)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Totals + Amount in Words */}
        <div className="grid gap-4 sm:grid-cols-[1.2fr_1fr] items-start">
          <div className="space-y-3">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Amount in Words</p>
              <p className="mt-1 text-[11px] italic font-medium text-slate-700">
                {inrMinorToWords(invoice.totalMinor)}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-[11px]">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Payment Info</p>
              <p className="mt-1 text-slate-700">{settings.bankOrUpiInfo}</p>
              {invoice.notes && <p className="mt-1 text-slate-500">{invoice.notes}</p>}
            </div>
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex justify-between text-slate-600">
              <span>Subtotal</span>
              <span className="tabular-nums font-medium text-slate-900">{formatInrFromMinor(invoice.subtotalMinor)}</span>
            </div>
            {invoice.discountMinor > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>Discount</span>
                <span className="tabular-nums">- {formatInrFromMinor(invoice.discountMinor)}</span>
              </div>
            )}
            {invoice.taxAmountMinor > 0 && (
              isGst ? (
                <>
                  <div className="flex justify-between text-slate-600">
                    <span>CGST ({halfRate}%)</span>
                    <span className="tabular-nums font-medium text-slate-900">{formatInrFromMinor(cgstMinor)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>SGST ({halfRate}%)</span>
                    <span className="tabular-nums font-medium text-slate-900">{formatInrFromMinor(sgstMinor)}</span>
                  </div>
                </>
              ) : (
                <div className="flex justify-between text-slate-600">
                  <span>GST ({invoice.taxRatePercent}%)</span>
                  <span className="tabular-nums font-medium text-slate-900">{formatInrFromMinor(invoice.taxAmountMinor)}</span>
                </div>
              )
            )}
            <div className={`mt-2 flex items-center justify-between rounded-lg px-4 py-3 ${totalCardClass}`}>
              <span className="text-[11px] font-bold uppercase tracking-wider">
                {invoice.status === 'paid' ? 'Total Paid' : 'Total Due'}
              </span>
              <span className="text-lg font-bold tabular-nums">{formatInrFromMinor(invoice.totalMinor)}</span>
            </div>
          </div>
        </div>

        {/* Signature & Footer */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-t border-slate-200 pt-4">
          <div className="max-w-md space-y-1 text-[10px] text-slate-500">
            <p className="font-semibold text-slate-700">{settings.footerNote}</p>
            <p>{settings.termsNote}</p>
          </div>
          <div className="text-right">
            <div className="ml-auto w-36 border-b border-slate-400 pb-1 text-[10px] italic text-slate-400">
              {invoice.status === 'paid' ? 'Digitally Verified' : ''}
            </div>
            <p className="mt-1 text-[11px] font-bold text-slate-800">Authorized Signatory</p>
            <p className="text-[10px] text-slate-500">{companyShort}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

interface InvoicePreviewModalProps {
  invoice: InvoiceRecord;
  templateId?: InvoiceTemplateId;
  settings: InvoiceSettings;
  isTemplateDefault?: boolean;
  onConfirmDefault?: (templateId: InvoiceTemplateId) => Promise<void> | void;
  confirming?: boolean;
  onClose: () => void;
}

export function InvoicePreviewModal({
  invoice,
  templateId,
  settings,
  isTemplateDefault,
  onConfirmDefault,
  confirming,
  onClose,
}: InvoicePreviewModalProps) {
  const effectiveTemplateId = templateId || invoice.templateId || settings.defaultTemplateId;
  const tpl = getInvoiceTemplate(effectiveTemplateId);

  const handlePrint = () => {
    document.body.classList.add('printing-invoice');
    const cleanup = () => {
      document.body.classList.remove('printing-invoice');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    window.setTimeout(cleanup, 1200);
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-start justify-center overflow-y-auto bg-black/75 p-4 backdrop-blur-sm sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={`Invoice ${invoice.invoiceNumber}`}
    >
      <div className="relative my-4 w-full max-w-4xl rounded-2xl border border-white/10 bg-[#111524] shadow-2xl">
        {/* Toolbar */}
        <div className="no-print sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-t-2xl border-b border-white/10 bg-[#111524]/95 px-5 py-3.5 backdrop-blur">
          <div>
            <p className="font-mono-data text-xs font-bold text-[#818CF8]">
              {invoice.invoiceNumber} · {tpl.name}
            </p>
            <p className="text-[11px] text-zinc-400">
              {invoice.customerName} ({invoice.customerEmail})
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onConfirmDefault && (
              <button
                type="button"
                disabled={confirming || isTemplateDefault}
                onClick={() => onConfirmDefault(effectiveTemplateId)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                  isTemplateDefault
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                    : 'bg-[#0D9488] text-white hover:bg-[#0F766E]'
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {isTemplateDefault
                  ? 'Active Default'
                  : confirming
                    ? 'Activating…'
                    : 'Confirm & Set Default'}
              </button>
            )}
            <button
              type="button"
              onClick={() => downloadInvoicePdf(invoice, effectiveTemplateId, settings)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#4F46E5] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#4338CA]"
            >
              <Download className="h-3.5 w-3.5" /> Download PDF
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium text-white hover:bg-white/10"
            >
              <Printer className="h-3.5 w-3.5" /> Print
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close invoice preview"
              className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-white/15 text-zinc-300 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Printable A4 Sheet */}
        <div className="p-4 sm:p-8 bg-zinc-900/60 rounded-b-2xl">
          <div className="print-invoice-area mx-auto max-w-[794px]">
            <InvoiceRenderer
              invoice={invoice}
              templateId={effectiveTemplateId}
              settings={settings}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
