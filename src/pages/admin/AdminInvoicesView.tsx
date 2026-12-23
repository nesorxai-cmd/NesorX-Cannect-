import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Download,
  Eye,
  FilePlus2,
  FileText,
  Printer,
  RefreshCw,
  Search,
  Settings2,
  Sparkles,
  X,
} from 'lucide-react';
import { api } from '../../api/client';
import { useApp } from '../../contexts/AppContext';
import {
  DEFAULT_INVOICE_SETTINGS,
  INVOICE_TEMPLATES,
  SAMPLE_PREVIEW_INVOICE,
  getInvoiceTemplate,
} from '../../constants/invoiceTemplates';
import { formatInrFromMinor } from '../../utils/cardLogic';
import { formatInvoiceDate, formatPaymentMethodLabel } from '../../utils/invoiceLogic';
import { downloadInvoicePdf } from '../../utils/invoicePdf';
import { InvoicePreviewModal, InvoiceRenderer } from '../../components/invoices/InvoiceRenderer';
import { PageTransition } from '../../components/animations/PageTransition';
import type { InvoiceRecord, InvoiceSettings, InvoiceTemplateId } from '../../types';

export function AdminInvoicesView() {
  const { notify } = useApp();
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [settings, setSettings] = useState<InvoiceSettings>(DEFAULT_INVOICE_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'templates' | 'invoices' | 'settings'>('templates');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'subscription' | 'order'>('all');
  const [confirmingId, setConfirmingId] = useState<InvoiceTemplateId | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  // Preview Modal
  const [previewInvoice, setPreviewInvoice] = useState<InvoiceRecord | null>(null);
  const [previewTemplateId, setPreviewTemplateId] = useState<InvoiceTemplateId | undefined>(undefined);

  // Manual Invoice Creation Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState({
    customerName: '',
    customerEmail: '',
    customerPhone: '',
    customerBusiness: '',
    itemDescription: 'NESORX Pro Subscription (Monthly)',
    itemSubtext: '3 Digital Cards · 15 Templates · AI Sales Agent',
    qty: '1',
    unitPriceInr: '999',
    discountInr: '0',
    paymentMethod: 'whatsapp' as 'whatsapp' | 'manual_upi' | 'bank_transfer',
    paymentRef: '',
    notes: '',
  });

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.getAdminInvoices();
      setInvoices(res.invoices);
      setSettings(res.settings);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load invoices.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleConfirmTemplate = async (templateId: InvoiceTemplateId) => {
    setConfirmingId(templateId);
    try {
      const res = await api.updateInvoiceSettings({
        defaultTemplateId: templateId,
        applyToExisting: true,
      });
      setSettings(res.settings);
      setInvoices((prev) => prev.map((inv) => ({ ...inv, templateId })));
      const tpl = getInvoiceTemplate(templateId);
      notify(
        `${tpl.name} confirmed as default invoice template for all automated & existing billing.`,
        'success',
      );
      if (previewInvoice?.id === SAMPLE_PREVIEW_INVOICE.id) {
        setPreviewTemplateId(templateId);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to update default template.', 'error');
    } finally {
      setConfirmingId(null);
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await api.updateInvoiceSettings({
        ...settings,
        applyToExisting: false,
      });
      setSettings(res.settings);
      notify('Invoice automation & billing settings saved.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save billing settings.', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleCreateInvoice = async (e: FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await api.generateManualInvoice({
        customerName: draft.customerName,
        customerEmail: draft.customerEmail,
        customerPhone: draft.customerPhone || undefined,
        customerBusiness: draft.customerBusiness || undefined,
        itemDescription: draft.itemDescription,
        itemSubtext: draft.itemSubtext || undefined,
        qty: Math.max(1, Number(draft.qty) || 1),
        unitPriceInr: Math.max(0, Number(draft.unitPriceInr) || 0),
        discountInr: Math.max(0, Number(draft.discountInr) || 0),
        paymentMethod: draft.paymentMethod,
        paymentRef: draft.paymentRef || undefined,
        notes: draft.notes || undefined,
        templateId: settings.defaultTemplateId,
      });
      setInvoices((prev) => [res.invoice, ...prev]);
      setShowCreateModal(false);
      setDraft({
        customerName: '',
        customerEmail: '',
        customerPhone: '',
        customerBusiness: '',
        itemDescription: 'NESORX Pro Subscription (Monthly)',
        itemSubtext: '3 Digital Cards · 15 Templates · AI Sales Agent',
        qty: '1',
        unitPriceInr: '999',
        discountInr: '0',
        paymentMethod: 'whatsapp',
        paymentRef: '',
        notes: '',
      });
      notify(`Invoice ${res.invoice.invoiceNumber} created & delivered to customer dashboard.`, 'success');
      setPreviewInvoice(res.invoice);
      setPreviewTemplateId(settings.defaultTemplateId);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not create invoice.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const filteredInvoices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (typeFilter !== 'all' && inv.sourceType !== typeFilter) return false;
      if (!q) return true;
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.customerName.toLowerCase().includes(q) ||
        inv.customerEmail.toLowerCase().includes(q) ||
        (inv.paymentRef || '').toLowerCase().includes(q)
      );
    });
  }, [invoices, search, typeFilter]);

  const activeTemplate = getInvoiceTemplate(settings.defaultTemplateId);
  const totalBilledMinor = useMemo(
    () => invoices.reduce((sum, inv) => sum + (inv.status === 'paid' ? inv.totalMinor : 0), 0),
    [invoices],
  );

  return (
    <PageTransition>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="font-mono-data text-xs font-semibold uppercase tracking-widest text-[#4F46E5] dark:text-[#818CF8]">
              Automated Billing & PDF Engine
            </p>
            <h1 className="mt-1 text-2xl font-bold">Invoices & 10 Design Templates</h1>
            <p className="mt-1 text-xs text-zinc-500">
              Preview all 10 invoice designs, confirm your default once, and every subscription activation automatically generates a customer invoice with PDF download & print.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadData()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-black/15 px-3.5 py-2 text-xs font-medium hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/5"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Sync Invoices
            </button>
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#4F46E5] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4338CA]"
            >
              <FilePlus2 className="h-3.5 w-3.5" />
              Create Invoice
            </button>
          </div>
        </div>

        {/* Summary Strip */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-black/10 bg-white p-4 dark:border-white/10 dark:bg-[#111524]">
            <p className="text-[11px] font-medium text-zinc-500">Active Invoice Design</p>
            <p className="mt-1 text-sm font-bold text-[#4F46E5] dark:text-[#818CF8]">
              #{activeTemplate.number} {activeTemplate.name}
            </p>
            <p className="mt-0.5 text-[10px] text-zinc-500">{activeTemplate.category}</p>
          </div>
          <div className="rounded-2xl border border-black/10 bg-white p-4 dark:border-white/10 dark:bg-[#111524]">
            <p className="text-[11px] font-medium text-zinc-500">Auto-Generation</p>
            <p className={`mt-1 text-sm font-bold ${settings.autoGenerateOnActivation ? 'text-emerald-500' : 'text-amber-500'}`}>
              {settings.autoGenerateOnActivation ? 'Enabled (Instant)' : 'Paused'}
            </p>
            <p className="mt-0.5 text-[10px] text-zinc-500">On subscription confirmation</p>
          </div>
          <div className="rounded-2xl border border-black/10 bg-white p-4 dark:border-white/10 dark:bg-[#111524]">
            <p className="text-[11px] font-medium text-zinc-500">Invoices Issued</p>
            <p className="mt-1 text-xl font-bold tabular-nums">{invoices.length}</p>
            <p className="mt-0.5 text-[10px] text-zinc-500">PDF & Print ready</p>
          </div>
          <div className="rounded-2xl border border-black/10 bg-white p-4 dark:border-white/10 dark:bg-[#111524]">
            <p className="text-[11px] font-medium text-zinc-500">Total Billed (Paid)</p>
            <p className="mt-1 text-xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
              {formatInrFromMinor(totalBilledMinor)}
            </p>
            <p className="mt-0.5 text-[10px] text-zinc-500">Prefix: {settings.invoicePrefix}</p>
          </div>
        </div>

        {/* Sub-Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-black/10 pb-3 dark:border-white/10">
          <button
            type="button"
            onClick={() => setActiveTab('templates')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
              activeTab === 'templates'
                ? 'bg-[#4F46E5] text-white'
                : 'border border-black/10 text-zinc-600 hover:bg-black/5 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/5'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" /> 10 Invoice Designs
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('invoices')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
              activeTab === 'invoices'
                ? 'bg-[#4F46E5] text-white'
                : 'border border-black/10 text-zinc-600 hover:bg-black/5 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/5'
            }`}
          >
            <FileText className="h-3.5 w-3.5" /> Issued Invoices ({invoices.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
              activeTab === 'settings'
                ? 'bg-[#4F46E5] text-white'
                : 'border border-black/10 text-zinc-600 hover:bg-black/5 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/5'
            }`}
          >
            <Settings2 className="h-3.5 w-3.5" /> Auto-Billing & GST Settings
          </button>
        </div>

        {/* TAB 1: 10 INVOICE DESIGN TEMPLATES GALLERY */}
        {activeTab === 'templates' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-zinc-500">
                Click any invoice below to inspect it full-size, download a sample PDF, or click <strong className="text-zinc-900 dark:text-white">Confirm & Activate</strong> to use it for every automatic customer invoice.
              </p>
            </div>

            <div className="grid gap-5 md:grid-cols-2">
              {INVOICE_TEMPLATES.map((tpl) => {
                const isActive = settings.defaultTemplateId === tpl.id;
                const isConfirming = confirmingId === tpl.id;
                return (
                  <div
                    key={tpl.id}
                    className={`group flex flex-col overflow-hidden rounded-2xl border bg-white transition dark:bg-[#111524] ${
                      isActive
                        ? 'border-[#0D9488] ring-2 ring-[#0D9488]/30 shadow-lg'
                        : 'border-black/10 hover:border-[#4F46E5]/50 dark:border-white/10'
                    }`}
                  >
                    {/* Live Mini Invoice Thumbnail */}
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewInvoice(SAMPLE_PREVIEW_INVOICE);
                        setPreviewTemplateId(tpl.id);
                      }}
                      className="relative h-64 w-full overflow-hidden border-b border-black/10 bg-zinc-100 text-left dark:border-white/10 dark:bg-zinc-900/70"
                    >
                      <div className="pointer-events-none origin-top-left scale-[0.52] sm:scale-[0.56] md:scale-[0.44] xl:scale-[0.54] w-[760px] p-4">
                        <InvoiceRenderer
                          invoice={SAMPLE_PREVIEW_INVOICE}
                          templateId={tpl.id}
                          settings={settings}
                          compact
                        />
                      </div>
                      <div className="absolute inset-0 flex items-center justify-center bg-black/0 opacity-0 transition group-hover:bg-black/45 group-hover:opacity-100">
                        <span className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-bold text-zinc-900 shadow-lg">
                          <Eye className="h-3.5 w-3.5" /> Full Preview & Test PDF
                        </span>
                      </div>
                      {isActive && (
                        <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-[#0D9488] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white shadow">
                          <CheckCircle2 className="h-3 w-3" /> Active Default
                        </span>
                      )}
                      <span className="absolute left-3 top-3 rounded-md bg-black/75 px-2 py-0.5 font-mono-data text-[10px] font-bold text-white">
                        #{tpl.number}
                      </span>
                    </button>

                    {/* Card Metadata & Actions */}
                    <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-sm font-bold text-zinc-900 dark:text-white">
                            {tpl.name}
                          </h3>
                          <span
                            className="rounded-md px-2 py-0.5 text-[10px] font-semibold"
                            style={{ backgroundColor: `${tpl.primaryHex}1A`, color: tpl.primaryHex }}
                          >
                            {tpl.badge}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-zinc-500">{tpl.description}</p>
                        <div className="mt-2.5 flex items-center gap-1.5">
                          <span className="h-3.5 w-3.5 rounded-full border border-black/10" style={{ backgroundColor: tpl.headerBgHex }} title="Header" />
                          <span className="h-3.5 w-3.5 rounded-full border border-black/10" style={{ backgroundColor: tpl.primaryHex }} title="Primary" />
                          <span className="h-3.5 w-3.5 rounded-full border border-black/10" style={{ backgroundColor: tpl.secondaryHex }} title="Secondary" />
                          <span className="ml-1 text-[10px] text-zinc-400">{tpl.category}</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-black/5 dark:border-white/5">
                        <button
                          type="button"
                          disabled={isActive || isConfirming}
                          onClick={() => void handleConfirmTemplate(tpl.id)}
                          className={`inline-flex flex-1 min-w-[140px] items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                            isActive
                              ? 'bg-[#0D9488]/15 text-[#0D9488] dark:text-[#2DD4BF] cursor-default'
                              : 'bg-[#4F46E5] text-white hover:bg-[#4338CA]'
                          }`}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {isActive ? 'Selected & Automated' : isConfirming ? 'Activating…' : 'Confirm & Activate'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPreviewInvoice(SAMPLE_PREVIEW_INVOICE);
                            setPreviewTemplateId(tpl.id);
                          }}
                          className="inline-flex items-center gap-1 rounded-xl border border-black/15 px-3 py-2 text-xs font-medium hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/5"
                        >
                          <Eye className="h-3.5 w-3.5" /> View
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadInvoicePdf(SAMPLE_PREVIEW_INVOICE, tpl.id, settings)}
                          className="inline-flex items-center gap-1 rounded-xl border border-black/15 px-3 py-2 text-xs font-medium hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/5"
                          title="Download sample PDF"
                        >
                          <Download className="h-3.5 w-3.5" /> PDF
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 2: ISSUED INVOICES LEDGER */}
        {activeTab === 'invoices' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search invoice #, customer name, email, or payment ref…"
                  className="h-10 w-full rounded-xl border border-black/15 bg-white pl-9 pr-3 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15 dark:bg-[#111524]"
                />
              </div>
              <div className="flex gap-1.5">
                {(['all', 'subscription', 'order'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTypeFilter(t)}
                    className={`rounded-xl px-3 py-2 text-xs font-medium capitalize ${
                      typeFilter === t
                        ? 'bg-[#4F46E5] text-white'
                        : 'border border-black/10 text-zinc-500 dark:border-white/10'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-black/10 bg-white overflow-hidden dark:border-white/10 dark:bg-[#111524]">
              {filteredInvoices.length === 0 ? (
                <div className="p-8 text-center">
                  <FileText className="mx-auto h-8 w-8 text-zinc-400" />
                  <p className="mt-2 text-sm font-semibold">No invoices yet</p>
                  <p className="mt-1 text-xs text-zinc-500">
                    When you confirm a customer subscription or verify a payment, their official invoice is generated automatically and delivered to their dashboard.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-black/10 bg-black/[0.02] text-[10px] uppercase tracking-wider text-zinc-500 dark:border-white/10 dark:bg-white/[0.02]">
                      <tr>
                        <th className="px-4 py-3">Invoice #</th>
                        <th className="px-4 py-3">Customer</th>
                        <th className="px-4 py-3">Item</th>
                        <th className="px-4 py-3">Method</th>
                        <th className="px-4 py-3 text-right">Amount</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-black/5 dark:divide-white/5">
                      {filteredInvoices.map((inv) => (
                        <tr key={inv.id} className="hover:bg-black/[0.015] dark:hover:bg-white/[0.015]">
                          <td className="px-4 py-3">
                            <p className="font-mono-data font-bold text-[#4F46E5] dark:text-[#818CF8]">
                              {inv.invoiceNumber}
                            </p>
                            <p className="text-[10px] text-zinc-500">{formatInvoiceDate(inv.issuedAt)}</p>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-semibold">{inv.customerName}</p>
                            <p className="text-[11px] text-zinc-500">{inv.customerEmail}</p>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium max-w-[240px] truncate">{inv.items[0]?.description || 'Subscription'}</p>
                            <p className="font-mono-data text-[10px] text-zinc-500">Ref: {inv.paymentRef}</p>
                          </td>
                          <td className="px-4 py-3">
                            <span className="inline-flex rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                              {formatPaymentMethodLabel(inv.paymentMethod)}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right font-bold tabular-nums">
                            {formatInrFromMinor(inv.totalMinor)}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setPreviewInvoice(inv);
                                  setPreviewTemplateId(settings.defaultTemplateId);
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-black/15 px-2.5 py-1.5 text-[11px] font-medium hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/5"
                              >
                                <Eye className="h-3 w-3" /> View
                              </button>
                              <button
                                type="button"
                                onClick={() => downloadInvoicePdf(inv, settings.defaultTemplateId, settings)}
                                className="inline-flex items-center gap-1 rounded-lg bg-[#4F46E5] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#4338CA]"
                              >
                                <Download className="h-3 w-3" /> PDF
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setPreviewInvoice(inv);
                                  setPreviewTemplateId(settings.defaultTemplateId);
                                  window.setTimeout(() => {
                                    document.body.classList.add('printing-invoice');
                                    window.print();
                                    window.setTimeout(() => document.body.classList.remove('printing-invoice'), 800);
                                  }, 180);
                                }}
                                className="inline-flex items-center rounded-lg border border-black/15 px-2 py-1.5 text-[11px] hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/5"
                                title="Print invoice"
                              >
                                <Printer className="h-3 w-3" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: AUTO-BILLING & GST SETTINGS */}
        {activeTab === 'settings' && (
          <form
            onSubmit={handleSaveSettings}
            className="max-w-3xl space-y-5 rounded-2xl border border-black/10 bg-white p-6 dark:border-white/10 dark:bg-[#111524]"
          >
            <div className="flex items-center justify-between gap-4 border-b border-black/10 pb-4 dark:border-white/10">
              <div>
                <h2 className="text-base font-bold">Automatic Invoice Generation</h2>
                <p className="text-xs text-zinc-500">
                  When ON, every confirmed subscription upgrade and verified payment automatically creates an invoice in the customer&apos;s dashboard.
                </p>
              </div>
              <label className="relative inline-flex cursor-pointer items-center">
                <input
                  type="checkbox"
                  checked={settings.autoGenerateOnActivation}
                  onChange={(e) => setSettings((s) => ({ ...s, autoGenerateOnActivation: e.target.checked }))}
                  className="sr-only peer"
                />
                <div className="h-6 w-11 rounded-full bg-zinc-300 peer-checked:bg-[#0D9488] after:content-[''] after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-all peer-checked:after:translate-x-5 dark:bg-zinc-700" />
              </label>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium">Company Legal Name</label>
                <input
                  type="text"
                  required
                  value={settings.companyLegalName}
                  onChange={(e) => setSettings((s) => ({ ...s, companyLegalName: e.target.value }))}
                  className="mt-1 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">Invoice Prefix</label>
                <input
                  type="text"
                  required
                  value={settings.invoicePrefix}
                  onChange={(e) => setSettings((s) => ({ ...s, invoicePrefix: e.target.value.toUpperCase() }))}
                  placeholder="NX-INV"
                  className="mt-1 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 font-mono-data text-xs outline-none focus:border-[#4F46E5] dark:border-white/15"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">Billing Email</label>
                <input
                  type="email"
                  required
                  value={settings.companyEmail}
                  onChange={(e) => setSettings((s) => ({ ...s, companyEmail: e.target.value }))}
                  className="mt-1 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">Billing Phone / WhatsApp</label>
                <input
                  type="text"
                  required
                  value={settings.companyPhone}
                  onChange={(e) => setSettings((s) => ({ ...s, companyPhone: e.target.value }))}
                  className="mt-1 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium">Business Address</label>
                <input
                  type="text"
                  required
                  value={settings.companyAddress}
                  onChange={(e) => setSettings((s) => ({ ...s, companyAddress: e.target.value }))}
                  className="mt-1 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">GSTIN (optional)</label>
                <input
                  type="text"
                  value={settings.gstin || ''}
                  onChange={(e) => setSettings((s) => ({ ...s, gstin: e.target.value.toUpperCase() }))}
                  placeholder="07ABCDE1234F1Z5"
                  className="mt-1 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 font-mono-data text-xs outline-none focus:border-[#4F46E5] dark:border-white/15"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">GST Rate (%) & Breakdown</label>
                <div className="mt-1 flex items-center gap-3">
                  <label className="inline-flex items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={settings.taxEnabled}
                      onChange={(e) => setSettings((s) => ({ ...s, taxEnabled: e.target.checked }))}
                    />
                    Show GST
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    disabled={!settings.taxEnabled}
                    value={settings.taxRatePercent}
                    onChange={(e) => setSettings((s) => ({ ...s, taxRatePercent: Number(e.target.value) || 0 }))}
                    className="h-10 w-24 rounded-xl border border-black/15 bg-transparent px-3 text-xs outline-none disabled:opacity-50 dark:border-white/15"
                  />
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium">Payment / UPI Info Line</label>
                <input
                  type="text"
                  value={settings.bankOrUpiInfo}
                  onChange={(e) => setSettings((s) => ({ ...s, bankOrUpiInfo: e.target.value }))}
                  className="mt-1 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium">Footer Thank-You Note</label>
                <input
                  type="text"
                  value={settings.footerNote}
                  onChange={(e) => setSettings((s) => ({ ...s, footerNote: e.target.value }))}
                  className="mt-1 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium">Terms Note</label>
                <textarea
                  rows={2}
                  value={settings.termsNote}
                  onChange={(e) => setSettings((s) => ({ ...s, termsNote: e.target.value }))}
                  className="mt-1 w-full rounded-xl border border-black/15 bg-transparent px-3 py-2 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={savingSettings}
              className="rounded-xl bg-[#4F46E5] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#4338CA] disabled:opacity-60"
            >
              {savingSettings ? 'Saving…' : 'Save Billing Settings'}
            </button>
          </form>
        )}

        {/* Full Invoice Preview Modal */}
        {previewInvoice && (
          <InvoicePreviewModal
            invoice={previewInvoice}
            templateId={previewTemplateId || settings.defaultTemplateId}
            settings={settings}
            isTemplateDefault={(previewTemplateId || settings.defaultTemplateId) === settings.defaultTemplateId}
            onConfirmDefault={handleConfirmTemplate}
            confirming={confirmingId !== null}
            onClose={() => setPreviewInvoice(null)}
          />
        )}

        {/* Create Manual Invoice Modal */}
        {showCreateModal && (
          <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
            <form
              onSubmit={handleCreateInvoice}
              className="w-full max-w-lg rounded-2xl border border-white/10 bg-white p-6 shadow-2xl dark:bg-[#111524] space-y-4"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold">Issue Official Invoice</h2>
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="rounded-lg p-1 hover:bg-black/5 dark:hover:bg-white/10"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] font-medium">Customer Name *</label>
                  <input
                    required
                    value={draft.customerName}
                    onChange={(e) => setDraft((d) => ({ ...d, customerName: e.target.value }))}
                    className="mt-1 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-xs dark:border-white/15"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium">Customer Email *</label>
                  <input
                    type="email"
                    required
                    value={draft.customerEmail}
                    onChange={(e) => setDraft((d) => ({ ...d, customerEmail: e.target.value }))}
                    className="mt-1 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-xs dark:border-white/15"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium">Phone / WhatsApp</label>
                  <input
                    value={draft.customerPhone}
                    onChange={(e) => setDraft((d) => ({ ...d, customerPhone: e.target.value }))}
                    className="mt-1 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-xs dark:border-white/15"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium">Business Name</label>
                  <input
                    value={draft.customerBusiness}
                    onChange={(e) => setDraft((d) => ({ ...d, customerBusiness: e.target.value }))}
                    className="mt-1 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-xs dark:border-white/15"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-medium">Plan / Item Description *</label>
                  <input
                    required
                    value={draft.itemDescription}
                    onChange={(e) => setDraft((d) => ({ ...d, itemDescription: e.target.value }))}
                    className="mt-1 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-xs dark:border-white/15"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium">Qty *</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={draft.qty}
                    onChange={(e) => setDraft((d) => ({ ...d, qty: e.target.value }))}
                    className="mt-1 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-xs dark:border-white/15"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium">Unit Price (INR) *</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={draft.unitPriceInr}
                    onChange={(e) => setDraft((d) => ({ ...d, unitPriceInr: e.target.value }))}
                    className="mt-1 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-xs dark:border-white/15"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium">Payment Method</label>
                  <select
                    value={draft.paymentMethod}
                    onChange={(e) => setDraft((d) => ({ ...d, paymentMethod: e.target.value as 'whatsapp' | 'manual_upi' | 'bank_transfer' }))}
                    className="mt-1 h-10 w-full rounded-xl border border-black/15 bg-white px-3 text-xs dark:border-white/15 dark:bg-[#111524]"
                  >
                    <option value="whatsapp">WhatsApp Confirmed</option>
                    <option value="manual_upi">UPI Transfer</option>
                    <option value="bank_transfer">Bank Transfer</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium">Payment Ref</label>
                  <input
                    value={draft.paymentRef}
                    onChange={(e) => setDraft((d) => ({ ...d, paymentRef: e.target.value }))}
                    placeholder="Optional UTR / WA ref"
                    className="mt-1 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-xs dark:border-white/15"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="rounded-xl border border-black/15 px-4 py-2 text-xs font-medium dark:border-white/15"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="rounded-xl bg-[#4F46E5] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4338CA] disabled:opacity-60"
                >
                  {creating ? 'Generating…' : 'Generate & Send Invoice'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </PageTransition>
  );
}
