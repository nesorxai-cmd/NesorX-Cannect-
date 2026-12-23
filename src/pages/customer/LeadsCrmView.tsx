import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  BellRing,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Kanban,
  List,
  Mail,
  MessageCircle,
  Phone,
  Plus,
  RefreshCw,
  ScanLine,
  Search,
  Send,
  Sparkles,
  Trash2,
  Webhook,
  X,
} from 'lucide-react';
import { api } from '../../api/client';
import { useApp } from '../../contexts/AppContext';
import type {
  CrmIntegrationSettings,
  CrmLead,
  LeadStage,
  LeadTemperature,
} from '../../types';
import { PageTransition } from '../../components/animations/PageTransition';

const STAGES: Array<{ id: LeadStage; label: string; color: string }> = [
  { id: 'new', label: 'New', color: 'border-t-sky-500' },
  { id: 'contacted', label: 'Contacted', color: 'border-t-indigo-500' },
  { id: 'qualified', label: 'Qualified', color: 'border-t-amber-500' },
  { id: 'proposal', label: 'Proposal', color: 'border-t-[#4F46E5]' },
  { id: 'won', label: 'Won', color: 'border-t-emerald-500' },
  { id: 'lost', label: 'Lost', color: 'border-t-zinc-500' },
];

const TEMP_BADGE: Record<LeadTemperature, string> = {
  hot: 'bg-red-500/15 text-red-600 dark:text-red-400 border-red-500/25',
  warm: 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/25',
  cold: 'bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/25',
};

const EMPTY_SUMMARY = {
  total: 0,
  hot: 0,
  warm: 0,
  cold: 0,
  overdue: 0,
  dueToday: 0,
  whatsappTotal: 0,
  pipelineValueInr: 0,
  wonValueInr: 0,
};

function cleanWaDigits(raw?: string) {
  const digits = (raw || '').replace(/[^\d]/g, '');
  if (!digits) return '';
  return digits.length === 10 ? `91${digits}` : digits;
}

function formatDueRelative(iso?: string, done?: boolean) {
  if (!iso) return 'No reminder';
  if (done) return 'Completed';
  const diffMs = Date.parse(iso) - Date.now();
  const absMins = Math.round(Math.abs(diffMs) / 60000);
  if (absMins < 60) {
    return diffMs < 0 ? `Overdue ${absMins}m` : `Due in ${absMins}m`;
  }
  const absHrs = Math.round(absMins / 60);
  if (absHrs < 48) {
    return diffMs < 0 ? `Overdue ${absHrs}h` : `Due in ${absHrs}h`;
  }
  const days = Math.round(absHrs / 24);
  return diffMs < 0 ? `Overdue ${days}d` : `Due in ${days}d`;
}

function toDatetimeLocal(iso?: string) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function LeadsCrmView() {
  const { notify } = useApp();
  const [tab, setTab] = useState<'list' | 'pipeline' | 'integrations'>('list');
  const [leads, setLeads] = useState<CrmLead[]>([]);
  const [summary, setSummary] = useState(EMPTY_SUMMARY);
  const [integration, setIntegration] = useState<CrmIntegrationSettings | null>(null);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [tempFilter, setTempFilter] = useState<'all' | LeadTemperature>('all');
  const [catFilter, setCatFilter] = useState('all');

  // Add Lead modal
  const [addOpen, setAddOpen] = useState(false);
  const [newLead, setNewLead] = useState({
    name: '',
    phone: '',
    email: '',
    company: '',
    jobTitle: '',
    category: '',
    dealValueInr: '',
    message: '',
  });
  const [adding, setAdding] = useState(false);

  // Detail Drawer
  const [selectedLead, setSelectedLead] = useState<CrmLead | null>(null);
  const [detailDraft, setDetailDraft] = useState({
    stage: 'new' as LeadStage,
    dealValueInr: 0,
    category: '',
    tagsText: '',
    notes: '',
    followUpDueLocal: '',
    followUpDone: false,
  });
  const [savingDetail, setSavingDetail] = useState(false);
  const [aiBusy, setAiBusy] = useState<'enrich' | 'qualify' | 'followup' | null>(null);
  const [fuChannel, setFuChannel] = useState<'whatsapp' | 'email' | 'sms'>('whatsapp');
  const [fuLang, setFuLang] = useState<'en' | 'hi' | 'hinglish'>('hinglish');
  const [fuDraft, setFuDraft] = useState<{ subject?: string; body: string; engine: string } | null>(null);

  // Integration form
  const [intForm, setIntForm] = useState({
    provider: 'none' as 'none' | 'zoho' | 'hubspot' | 'webhook',
    webhookUrl: '',
    portalId: '',
    autoSync: true,
  });
  const [savingInt, setSavingInt] = useState(false);
  const [syncingInt, setSyncingInt] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [leadRes, intRes] = await Promise.all([
        api.getLeads(),
        api.getCrmIntegration().catch(() => null),
      ]);
      setLeads(leadRes.leads);
      setSummary(leadRes.summary);
      if (intRes?.integration) {
        setIntegration(intRes.integration);
        setIntForm({
          provider: intRes.integration.provider,
          webhookUrl: intRes.integration.webhookUrl || '',
          portalId: intRes.integration.portalId || '',
          autoSync: Boolean(intRes.integration.autoSync),
        });
      }
      setSelectedLead((prev) =>
        prev ? leadRes.leads.find((l) => l.id === prev.id) || null : null,
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not load CRM leads.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openLead = (lead: CrmLead) => {
    setSelectedLead(lead);
    setDetailDraft({
      stage: lead.stage,
      dealValueInr: lead.dealValueInr || 0,
      category: lead.category || '',
      tagsText: (lead.tags || []).join(', '),
      notes: lead.notes || '',
      followUpDueLocal: toDatetimeLocal(lead.followUpDueAt),
      followUpDone: Boolean(lead.followUpDone),
    });
    setFuDraft(null);
  };

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const l of leads) {
      if (l.category) set.add(l.category);
    }
    return Array.from(set).sort();
  }, [leads]);

  const filteredLeads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leads.filter((l) => {
      if (tempFilter !== 'all' && l.temperature !== tempFilter) return false;
      if (catFilter !== 'all' && l.category !== catFilter) return false;
      if (!q) return true;
      return (
        l.name.toLowerCase().includes(q) ||
        l.phone.toLowerCase().includes(q) ||
        (l.company || '').toLowerCase().includes(q) ||
        (l.email || '').toLowerCase().includes(q) ||
        (l.category || '').toLowerCase().includes(q) ||
        (l.message || '').toLowerCase().includes(q)
      );
    });
  }, [leads, search, tempFilter, catFilter]);

  const dueReminders = useMemo(() => {
    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);
    return leads
      .filter(
        (l) =>
          !l.followUpDone &&
          l.stage !== 'won' &&
          l.stage !== 'lost' &&
          l.followUpDueAt &&
          Date.parse(l.followUpDueAt) <= endOfToday.getTime(),
      )
      .sort((a, b) => Date.parse(a.followUpDueAt || '') - Date.parse(b.followUpDueAt || ''));
  }, [leads]);

  const handleAddLead = async (e: FormEvent) => {
    e.preventDefault();
    if (!newLead.name.trim() || !newLead.phone.trim()) {
      notify('Lead name and phone number are required.', 'error');
      return;
    }
    setAdding(true);
    try {
      const res = await api.createLead({
        name: newLead.name.trim(),
        phone: newLead.phone.trim(),
        email: newLead.email.trim() || undefined,
        company: newLead.company.trim() || undefined,
        jobTitle: newLead.jobTitle.trim() || undefined,
        category: newLead.category.trim() || undefined,
        dealValueInr: Number(newLead.dealValueInr) || 0,
        message: newLead.message.trim() || undefined,
        source: 'manual',
      });
      notify(`Lead added & auto-qualified as ${res.lead.temperature.toUpperCase()} (${res.lead.leadScore}/100)!`, 'success');
      setAddOpen(false);
      setNewLead({ name: '', phone: '', email: '', company: '', jobTitle: '', category: '', dealValueInr: '', message: '' });
      await loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to create lead.', 'error');
    } finally {
      setAdding(false);
    }
  };

  const handleQuickStage = async (leadId: string, stage: LeadStage) => {
    try {
      await api.updateLead(leadId, { stage });
      setLeads((prev) => prev.map((l) => (l.id === leadId ? { ...l, stage } : l)));
      if (selectedLead?.id === leadId) {
        setDetailDraft((d) => ({ ...d, stage }));
      }
      await loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Stage update failed.', 'error');
    }
  };

  const handleMarkFollowUpDone = async (leadId: string) => {
    try {
      await api.updateLead(leadId, { followUpDone: true });
      notify('Follow-up marked complete.', 'success');
      await loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to update reminder.', 'error');
    }
  };

  const handleWhatsAppTracked = async (lead: CrmLead, customText?: string) => {
    const digits = cleanWaDigits(lead.whatsapp || lead.phone);
    if (!digits) {
      notify('No WhatsApp/phone number saved on this lead.', 'error');
      return;
    }
    const text =
      customText ||
      `Hi ${lead.name}, following up on your enquiry. Let us know when you'd like to connect!`;
    const url = `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
    // Record click BEFORE navigating in a new tab/link click
    try {
      const res = await api.trackLeadWhatsApp(lead.id);
      setLeads((prev) => prev.map((l) => (l.id === lead.id ? res.lead : l)));
      setSummary((s) => ({ ...s, whatsappTotal: s.whatsappTotal + 1 }));
    } catch {
      // non-blocking
    }
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.click();
  };

  const handleSaveDetail = async () => {
    if (!selectedLead) return;
    setSavingDetail(true);
    try {
      const tags = detailDraft.tagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      await api.updateLead(selectedLead.id, {
        stage: detailDraft.stage,
        dealValueInr: Number(detailDraft.dealValueInr) || 0,
        category: detailDraft.category.trim() || selectedLead.category,
        tags,
        notes: detailDraft.notes,
        followUpDueAt: detailDraft.followUpDueLocal
          ? new Date(detailDraft.followUpDueLocal).toISOString()
          : undefined,
        followUpDone: detailDraft.followUpDone,
      });
      notify('Lead updated.', 'success');
      await loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save lead changes.', 'error');
    } finally {
      setSavingDetail(false);
    }
  };

  const handleDeleteLead = async (id: string) => {
    try {
      await api.deleteLead(id);
      setSelectedLead(null);
      notify('Lead deleted.', 'success');
      await loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to delete lead.', 'error');
    }
  };

  const handleAiEnrich = async () => {
    if (!selectedLead) return;
    setAiBusy('enrich');
    try {
      const res = await api.enrichLead(selectedLead.id);
      setSelectedLead(res.lead);
      setLeads((prev) => prev.map((l) => (l.id === res.lead.id ? res.lead : l)));
      notify('AI enrichment complete.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Enrichment failed.', 'error');
    } finally {
      setAiBusy(null);
    }
  };

  const handleAiQualify = async () => {
    if (!selectedLead) return;
    setAiBusy('qualify');
    try {
      const res = await api.qualifyLead(selectedLead.id);
      setSelectedLead(res.lead);
      setLeads((prev) => prev.map((l) => (l.id === res.lead.id ? res.lead : l)));
      setDetailDraft((d) => ({
        ...d,
        category: res.lead.category,
        tagsText: (res.lead.tags || []).join(', '),
        followUpDueLocal: toDatetimeLocal(res.lead.followUpDueAt),
      }));
      notify(`Re-qualified: ${res.lead.temperature.toUpperCase()} (${res.lead.leadScore}/100)`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Qualification failed.', 'error');
    } finally {
      setAiBusy(null);
    }
  };

  const handleAiFollowUp = async () => {
    if (!selectedLead) return;
    setAiBusy('followup');
    try {
      const res = await api.generateLeadFollowUp(selectedLead.id, {
        channel: fuChannel,
        lang: fuLang,
      });
      setFuDraft(res.draft);
      notify('Follow-up draft generated!', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not generate follow-up.', 'error');
    } finally {
      setAiBusy(null);
    }
  };

  const handleExportCsv = async () => {
    try {
      const res = await fetch('/api/v1/leads/export.csv', {
        credentials: 'include',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `nesorx-leads-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      notify('Excel-ready CSV exported!', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'CSV export failed.', 'error');
    }
  };

  const handleSaveIntegration = async (e: FormEvent) => {
    e.preventDefault();
    setSavingInt(true);
    try {
      const res = await api.saveCrmIntegration({
        provider: intForm.provider,
        webhookUrl: intForm.webhookUrl.trim(),
        portalId: intForm.portalId.trim() || undefined,
        autoSync: intForm.autoSync,
      });
      setIntegration(res.integration);
      notify('CRM integration settings saved.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save CRM settings.', 'error');
    } finally {
      setSavingInt(false);
    }
  };

  const handleSyncAll = async (leadIds?: string[]) => {
    setSyncingInt(true);
    try {
      const res = await api.syncCrmIntegration(leadIds);
      notify(res.status || `Synced ${res.synced} lead(s).`, res.ok ? 'success' : 'error');
      await loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'CRM sync failed.', 'error');
    } finally {
      setSyncingInt(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[35vh] items-center justify-center rounded-2xl border border-black/10 bg-white dark:border-white/10 dark:bg-[#111524]">
        <div className="h-7 w-7 animate-spin rounded-full border-2 border-[#4F46E5] border-t-transparent" />
      </div>
    );
  }

  return (
    <PageTransition>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-zinc-900 dark:text-white">Leads &amp; AI CRM</h1>
            <p className="mt-1 text-xs text-zinc-500">
              Auto-qualified leads from your digital cards, AI follow-up messages, sales pipeline, WhatsApp tracking, and Zoho/HubSpot sync.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/dashboard/tools"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-black/15 bg-white px-3.5 text-xs font-semibold text-zinc-800 hover:border-[#4F46E5] dark:border-white/15 dark:bg-[#111524] dark:text-zinc-200"
            >
              <ScanLine className="h-3.5 w-3.5 text-[#4F46E5] dark:text-[#818CF8]" />
              <span>Scan Card (OCR)</span>
            </Link>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-black/15 bg-white px-3.5 text-xs font-semibold text-zinc-800 hover:border-[#4F46E5] dark:border-white/15 dark:bg-[#111524] dark:text-zinc-200"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#4F46E5] px-4 text-xs font-semibold text-white hover:bg-[#4338CA]"
            >
              <Plus className="h-4 w-4" />
              <span>Add Lead</span>
            </button>
          </div>
        </div>

        {/* KPI Row */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <div className="rounded-2xl border border-black/10 bg-white p-4 dark:border-white/10 dark:bg-[#141417]">
            <p className="text-[11px] text-zinc-500">Total Leads</p>
            <p className="mt-1 text-2xl font-extrabold tabular-nums">{summary.total}</p>
            <p className="mt-0.5 text-[11px] text-zinc-500 tabular-nums">
              {summary.warm} warm · {summary.cold} cold
            </p>
          </div>
          <div className="rounded-2xl border border-black/10 bg-white p-4 dark:border-white/10 dark:bg-[#141417]">
            <p className="text-[11px] text-zinc-500">Hot Leads</p>
            <p className="mt-1 text-2xl font-extrabold tabular-nums text-red-500">{summary.hot}</p>
            <p className="mt-0.5 text-[11px] text-zinc-500">Priority follow-up</p>
          </div>
          <div className="rounded-2xl border border-black/10 bg-white p-4 dark:border-white/10 dark:bg-[#141417]">
            <p className="text-[11px] text-zinc-500">Reminders Due</p>
            <p className="mt-1 text-2xl font-extrabold tabular-nums text-amber-500">
              {summary.overdue + summary.dueToday}
            </p>
            <p className="mt-0.5 text-[11px] text-zinc-500 tabular-nums">
              {summary.overdue} overdue · {summary.dueToday} today
            </p>
          </div>
          <div className="rounded-2xl border border-black/10 bg-white p-4 dark:border-white/10 dark:bg-[#141417]">
            <p className="text-[11px] text-zinc-500">Pipeline Value</p>
            <p className="mt-1 text-2xl font-extrabold tabular-nums text-[#4F46E5] dark:text-[#818CF8]">
              ₹{Number(summary.pipelineValueInr || 0).toLocaleString('en-IN')}
            </p>
            <p className="mt-0.5 text-[11px] text-emerald-500 tabular-nums">
              Won: ₹{Number(summary.wonValueInr || 0).toLocaleString('en-IN')}
            </p>
          </div>
          <div className="rounded-2xl border border-black/10 bg-white p-4 dark:border-white/10 dark:bg-[#141417]">
            <p className="text-[11px] text-zinc-500">WhatsApp Clicks</p>
            <p className="mt-1 text-2xl font-extrabold tabular-nums text-emerald-500">
              {summary.whatsappTotal}
            </p>
            <p className="mt-0.5 text-[11px] text-zinc-500">Tracked enquiries</p>
          </div>
        </div>

        {/* Automation Reminders Banner */}
        {dueReminders.length > 0 && (
          <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                <BellRing className="h-4 w-4" />
                <span>Automatic Follow-up Reminders ({dueReminders.length} due)</span>
              </p>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {dueReminders.slice(0, 4).map((lead) => (
                <div
                  key={lead.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/20 bg-white/90 px-3 py-2.5 text-xs dark:bg-[#141417]"
                >
                  <button
                    type="button"
                    onClick={() => openLead(lead)}
                    className="min-w-0 text-left"
                  >
                    <p className="truncate font-semibold text-zinc-900 dark:text-white">{lead.name}</p>
                    <p className="text-[11px] text-amber-600 dark:text-amber-400">
                      {formatDueRelative(lead.followUpDueAt, lead.followUpDone)} · {lead.temperature.toUpperCase()}
                    </p>
                  </button>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleWhatsAppTracked(lead)}
                      className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700"
                    >
                      WhatsApp
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMarkFollowUpDone(lead.id)}
                      aria-label={`Mark follow-up done for ${lead.name}`}
                      className="rounded-lg border border-black/15 p-1.5 hover:border-emerald-500 hover:text-emerald-500 dark:border-white/15"
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* View Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-xl border border-black/10 bg-white p-1 dark:border-white/10 dark:bg-[#141417]">
            <button
              type="button"
              onClick={() => setTab('list')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                tab === 'list' ? 'bg-[#4F46E5] text-white' : 'text-zinc-500'
              }`}
            >
              <List className="h-3.5 w-3.5" /> Leads List
            </button>
            <button
              type="button"
              onClick={() => setTab('pipeline')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                tab === 'pipeline' ? 'bg-[#4F46E5] text-white' : 'text-zinc-500'
              }`}
            >
              <Kanban className="h-3.5 w-3.5" /> Sales Pipeline
            </button>
            <button
              type="button"
              onClick={() => setTab('integrations')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                tab === 'integrations' ? 'bg-[#4F46E5] text-white' : 'text-zinc-500'
              }`}
            >
              <Webhook className="h-3.5 w-3.5" /> Zoho / HubSpot
            </button>
          </div>

          {tab !== 'integrations' && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
                <input
                  type="search"
                  placeholder="Search leads…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="h-9 w-48 rounded-xl border border-black/15 bg-white pl-8 pr-3 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15 dark:bg-[#141417]"
                />
              </div>
              <select
                value={tempFilter}
                onChange={(e) => setTempFilter(e.target.value as 'all' | LeadTemperature)}
                aria-label="Filter by lead temperature"
                className="h-9 rounded-xl border border-black/15 bg-white px-2.5 text-xs dark:border-white/15 dark:bg-[#141417]"
              >
                <option value="all">All Temp</option>
                <option value="hot">Hot</option>
                <option value="warm">Warm</option>
                <option value="cold">Cold</option>
              </select>
              {categories.length > 0 && (
                <select
                  value={catFilter}
                  onChange={(e) => setCatFilter(e.target.value)}
                  aria-label="Filter by category"
                  className="h-9 rounded-xl border border-black/15 bg-white px-2.5 text-xs dark:border-white/15 dark:bg-[#141417]"
                >
                  <option value="all">All Categories</option>
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}
        </div>

        {/* LIST VIEW */}
        {tab === 'list' && (
          <div className="rounded-2xl border border-black/10 bg-white dark:border-white/10 dark:bg-[#141417] overflow-hidden">
            {filteredLeads.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <Sparkles className="mx-auto h-7 w-7 text-zinc-400" />
                <p className="text-sm font-semibold">No leads yet</p>
                <p className="text-xs text-zinc-500">
                  Every inquiry from your digital card, callback request, or OCR card scan automatically lands here with an AI score and follow-up reminder.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-black/10 bg-zinc-50 text-zinc-500 dark:border-white/10 dark:bg-white/[0.02]">
                      <th className="px-4 py-3 font-semibold">Contact</th>
                      <th className="px-3 py-3 font-semibold">Score / Temp</th>
                      <th className="px-3 py-3 font-semibold">Category</th>
                      <th className="px-3 py-3 font-semibold">Stage</th>
                      <th className="px-3 py-3 text-right font-semibold">Deal (₹)</th>
                      <th className="px-3 py-3 font-semibold">Reminder</th>
                      <th className="px-4 py-3 text-right font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/10 dark:divide-white/10">
                    {filteredLeads.map((lead) => (
                      <tr
                        key={lead.id}
                        className="hover:bg-zinc-50 dark:hover:bg-white/[0.02] transition-colors"
                      >
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => openLead(lead)}
                            className="text-left group"
                          >
                            <p className="font-semibold text-zinc-900 group-hover:text-[#4F46E5] dark:text-white">
                              {lead.name}
                            </p>
                            <p className="text-[11px] text-zinc-500">
                              {lead.company ? `${lead.company} · ` : ''}
                              <span className="tabular-nums">{lead.phone}</span>
                            </p>
                          </button>
                        </td>
                        <td className="px-3 py-3">
                          <span
                            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono-data text-[10px] font-bold uppercase ${TEMP_BADGE[lead.temperature]}`}
                          >
                            {lead.temperature} · {lead.leadScore}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-zinc-600 dark:text-zinc-300">
                          {lead.category}
                        </td>
                        <td className="px-3 py-3">
                          <select
                            value={lead.stage}
                            onChange={(e) => handleQuickStage(lead.id, e.target.value as LeadStage)}
                            aria-label={`Stage for ${lead.name}`}
                            className="rounded-lg border border-black/15 bg-white px-2 py-1 text-[11px] font-medium dark:border-white/15 dark:bg-[#090B12]"
                          >
                            {STAGES.map((st) => (
                              <option key={st.id} value={st.id}>
                                {st.label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3 py-3 text-right font-semibold tabular-nums">
                          {lead.dealValueInr ? `₹${lead.dealValueInr.toLocaleString('en-IN')}` : '—'}
                        </td>
                        <td className="px-3 py-3">
                          <span
                            className={`inline-flex items-center gap-1 text-[11px] ${
                              lead.followUpDone
                                ? 'text-emerald-500'
                                : lead.followUpDueAt && Date.parse(lead.followUpDueAt) < Date.now()
                                  ? 'font-semibold text-red-500'
                                  : 'text-zinc-500'
                            }`}
                          >
                            <Clock className="h-3 w-3" />
                            {formatDueRelative(lead.followUpDueAt, lead.followUpDone)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleWhatsAppTracked(lead)}
                              title="Send on WhatsApp (tracked)"
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/10 px-2 py-1 text-[11px] font-semibold text-emerald-600 hover:bg-emerald-500/20 dark:text-emerald-400"
                            >
                              <MessageCircle className="h-3 w-3" />
                              <span className="tabular-nums">{lead.whatsappClicks}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openLead(lead)}
                              className="rounded-lg border border-black/15 px-2.5 py-1 text-[11px] font-semibold hover:border-[#4F46E5] dark:border-white/15"
                            >
                              AI &amp; Edit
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
        )}

        {/* KANBAN PIPELINE VIEW */}
        {tab === 'pipeline' && (
          <div className="overflow-x-auto pb-2">
            <div className="grid min-w-[1080px] grid-cols-6 gap-3">
              {STAGES.map((stage) => {
                const items = filteredLeads.filter((l) => l.stage === stage.id);
                const stageTotal = items.reduce((s, l) => s + (l.dealValueInr || 0), 0);
                return (
                  <div
                    key={stage.id}
                    className={`rounded-2xl border border-black/10 border-t-4 ${stage.color} bg-zinc-50 p-3 dark:border-white/10 dark:bg-[#141417]`}
                  >
                    <div className="mb-3 flex items-center justify-between gap-1">
                      <span className="text-xs font-bold text-zinc-900 dark:text-white">
                        {stage.label} ({items.length})
                      </span>
                      <span className="font-mono-data text-[10px] text-zinc-500 tabular-nums">
                        ₹{stageTotal.toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div className="space-y-2.5">
                      {items.length === 0 ? (
                        <p className="rounded-xl border border-dashed border-black/10 p-3 text-center text-[11px] text-zinc-400 dark:border-white/10">
                          Empty
                        </p>
                      ) : (
                        items.map((lead) => (
                          <div
                            key={lead.id}
                            className="rounded-xl border border-black/10 bg-white p-3 space-y-2 dark:border-white/10 dark:bg-[#090B12]"
                          >
                            <button
                              type="button"
                              onClick={() => openLead(lead)}
                              className="w-full text-left"
                            >
                              <p className="truncate text-xs font-bold text-zinc-900 hover:text-[#4F46E5] dark:text-white">
                                {lead.name}
                              </p>
                              <p className="truncate text-[11px] text-zinc-500">
                                {lead.company || lead.phone}
                              </p>
                            </button>
                            <div className="flex items-center justify-between gap-1">
                              <span
                                className={`rounded border px-1.5 py-0.5 font-mono-data text-[9px] font-bold uppercase ${TEMP_BADGE[lead.temperature]}`}
                              >
                                {lead.temperature} {lead.leadScore}
                              </span>
                              <span className="text-[11px] font-semibold tabular-nums">
                                ₹{(lead.dealValueInr || 0).toLocaleString('en-IN')}
                              </span>
                            </div>
                            <select
                              value={lead.stage}
                              onChange={(e) => handleQuickStage(lead.id, e.target.value as LeadStage)}
                              aria-label={`Move ${lead.name} stage`}
                              className="h-7 w-full rounded-lg border border-black/10 bg-zinc-50 px-1.5 text-[10px] font-medium dark:border-white/10 dark:bg-[#141417]"
                            >
                              {STAGES.map((st) => (
                                <option key={st.id} value={st.id}>
                                  Move → {st.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ZOHO / HUBSPOT / WEBHOOK TAB */}
        {tab === 'integrations' && (
          <form
            onSubmit={handleSaveIntegration}
            className="rounded-2xl border border-black/10 bg-white p-6 space-y-5 dark:border-white/10 dark:bg-[#141417]"
          >
            <div>
              <h2 className="text-base font-bold text-zinc-900 dark:text-white">
                Zoho CRM, HubSpot &amp; Webhook Automation
              </h2>
              <p className="mt-1 text-xs text-zinc-500">
                Connect your HTTPS Zoho Flow, HubSpot Workflow Webhook, or Make/Zapier endpoint. New digital card enquiries automatically push into your external CRM.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {(
                [
                  { id: 'none', label: 'Disabled', desc: 'Store in NESORX only' },
                  { id: 'zoho', label: 'Zoho CRM', desc: 'Zoho Flow / Deluge URL' },
                  { id: 'hubspot', label: 'HubSpot', desc: 'HubSpot Workflow Webhook' },
                  { id: 'webhook', label: 'Custom Webhook', desc: 'Zapier / Make / n8n HTTPS' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setIntForm((f) => ({ ...f, provider: opt.id }))}
                  className={`rounded-xl border p-3.5 text-left transition-colors ${
                    intForm.provider === opt.id
                      ? 'border-[#4F46E5] bg-[#4F46E5]/10'
                      : 'border-black/10 hover:border-zinc-400 dark:border-white/10'
                  }`}
                >
                  <p className="text-xs font-bold text-zinc-900 dark:text-white">{opt.label}</p>
                  <p className="mt-0.5 text-[11px] text-zinc-500">{opt.desc}</p>
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="crm-webhook-url" className="block text-xs font-semibold">
                  HTTPS Webhook URL
                </label>
                <input
                  id="crm-webhook-url"
                  type="url"
                  placeholder="https://flow.zoho.in/..."
                  value={intForm.webhookUrl}
                  onChange={(e) => setIntForm((f) => ({ ...f, webhookUrl: e.target.value }))}
                  className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15"
                />
                <p className="mt-1 text-[11px] text-zinc-500">
                  HTTPS only — local/private network addresses are blocked for security.
                </p>
              </div>
              <div>
                <label htmlFor="crm-portal-id" className="block text-xs font-semibold">
                  Portal / Org ID (Optional)
                </label>
                <input
                  id="crm-portal-id"
                  type="text"
                  placeholder="e.g. Zoho Org ID or HubSpot Portal ID"
                  value={intForm.portalId}
                  onChange={(e) => setIntForm((f) => ({ ...f, portalId: e.target.value }))}
                  className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15"
                />
              </div>
            </div>

            <label className="flex items-center gap-2.5 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={intForm.autoSync}
                onChange={(e) => setIntForm((f) => ({ ...f, autoSync: e.target.checked }))}
                className="h-4 w-4 rounded accent-[#4F46E5]"
              />
              <span>Automatically push every new card enquiry &amp; callback lead in real time</span>
            </label>

            {integration?.lastStatus && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-black/10 bg-zinc-50 px-3.5 py-2.5 text-xs dark:border-white/10 dark:bg-white/[0.03]">
                {integration.lastStatus.toLowerCase().includes('error') ||
                integration.lastStatus.toLowerCase().includes('fail') ? (
                  <AlertTriangle className="h-4 w-4 text-amber-500" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                )}
                <span>{integration.lastStatus}</span>
                {integration.lastSyncedAt && (
                  <span className="text-zinc-500">
                    · {new Date(integration.lastSyncedAt).toLocaleString()}
                  </span>
                )}
              </div>
            )}

            <div className="flex flex-wrap gap-3 pt-1">
              <button
                type="submit"
                disabled={savingInt}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#4F46E5] px-5 text-xs font-semibold text-white hover:bg-[#4338CA] disabled:opacity-60"
              >
                {savingInt ? 'Saving…' : 'Save Integration'}
              </button>
              <button
                type="button"
                disabled={syncingInt || intForm.provider === 'none' || !intForm.webhookUrl.trim()}
                onClick={() => handleSyncAll()}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-black/15 px-4 text-xs font-semibold hover:border-[#4F46E5] disabled:opacity-50 dark:border-white/15"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncingInt ? 'animate-spin' : ''}`} />
                <span>Sync All Leads Now</span>
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Add Lead Modal */}
      {addOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleAddLead}
            className="w-full max-w-lg rounded-2xl border border-black/10 bg-white p-6 space-y-4 dark:border-white/10 dark:bg-[#141417]"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">Add CRM Lead</h2>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                aria-label="Close add lead dialog"
                className="rounded-lg p-1.5 hover:bg-black/5 dark:hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                required
                placeholder="Full Name *"
                value={newLead.name}
                onChange={(e) => setNewLead((p) => ({ ...p, name: e.target.value }))}
                className="h-10 rounded-xl border border-black/15 bg-transparent px-3 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15"
              />
              <input
                required
                placeholder="Phone / WhatsApp *"
                value={newLead.phone}
                onChange={(e) => setNewLead((p) => ({ ...p, phone: e.target.value }))}
                className="h-10 rounded-xl border border-black/15 bg-transparent px-3 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15"
              />
              <input
                type="email"
                placeholder="Email"
                value={newLead.email}
                onChange={(e) => setNewLead((p) => ({ ...p, email: e.target.value }))}
                className="h-10 rounded-xl border border-black/15 bg-transparent px-3 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15"
              />
              <input
                placeholder="Company"
                value={newLead.company}
                onChange={(e) => setNewLead((p) => ({ ...p, company: e.target.value }))}
                className="h-10 rounded-xl border border-black/15 bg-transparent px-3 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15"
              />
              <input
                placeholder="Category (auto if blank)"
                value={newLead.category}
                onChange={(e) => setNewLead((p) => ({ ...p, category: e.target.value }))}
                className="h-10 rounded-xl border border-black/15 bg-transparent px-3 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15"
              />
              <input
                type="number"
                min={0}
                placeholder="Estimated Deal Value (₹)"
                value={newLead.dealValueInr}
                onChange={(e) => setNewLead((p) => ({ ...p, dealValueInr: e.target.value }))}
                className="h-10 rounded-xl border border-black/15 bg-transparent px-3 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15"
              />
            </div>
            <textarea
              rows={3}
              placeholder="Requirement / enquiry message (used by AI lead scorer)…"
              value={newLead.message}
              onChange={(e) => setNewLead((p) => ({ ...p, message: e.target.value }))}
              className="w-full rounded-xl border border-black/15 bg-transparent p-3 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="rounded-xl border border-black/15 px-4 py-2 text-xs font-semibold dark:border-white/15"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={adding}
                className="rounded-xl bg-[#4F46E5] px-5 py-2 text-xs font-semibold text-white hover:bg-[#4338CA] disabled:opacity-60"
              >
                {adding ? 'Adding…' : 'Save & Auto-Qualify'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Lead Detail & AI Networking Drawer */}
      {selectedLead && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex h-full w-full max-w-xl flex-col overflow-y-auto border-l border-black/10 bg-white p-6 space-y-5 dark:border-white/10 dark:bg-[#111114]">
            <div className="flex items-start justify-between gap-3 border-b border-black/10 pb-4 dark:border-white/10">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="truncate text-lg font-bold">{selectedLead.name}</h2>
                  <span
                    className={`rounded-md border px-2 py-0.5 font-mono-data text-[10px] font-bold uppercase ${TEMP_BADGE[selectedLead.temperature]}`}
                  >
                    {selectedLead.temperature} · {selectedLead.leadScore}/100
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-zinc-500">
                  {selectedLead.company ? `${selectedLead.company} · ` : ''}
                  {selectedLead.source.replace(/_/g, ' ')}
                  {selectedLead.cardSlug ? ` · /card/${selectedLead.cardSlug}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLead(null)}
                aria-label="Close lead details"
                className="rounded-lg p-1.5 hover:bg-black/5 dark:hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Quick Contact Bar */}
            <div className="flex flex-wrap gap-2">
              <a
                href={`tel:${selectedLead.phone.replace(/[^\d+]/g, '')}`}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-black/15 px-3 text-xs font-medium hover:border-[#4F46E5] dark:border-white/15"
              >
                <Phone className="h-3.5 w-3.5 text-[#4F46E5] dark:text-[#818CF8]" />
                <span className="tabular-nums">{selectedLead.phone}</span>
              </a>
              <button
                type="button"
                onClick={() => handleWhatsAppTracked(selectedLead)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                <span>WhatsApp ({selectedLead.whatsappClicks})</span>
              </button>
              {selectedLead.email && (
                <a
                  href={`mailto:${selectedLead.email}`}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-black/15 px-3 text-xs font-medium dark:border-white/15"
                >
                  <Mail className="h-3.5 w-3.5" />
                  <span className="truncate max-w-[180px]">{selectedLead.email}</span>
                </a>
              )}
            </div>

            {selectedLead.qualificationReason && (
              <div className="rounded-xl border border-[#4F46E5]/25 bg-[#4F46E5]/5 p-3 text-xs">
                <p className="font-semibold text-[#4F46E5] dark:text-[#818CF8]">AI Qualification Insight</p>
                <p className="mt-0.5 text-zinc-700 dark:text-zinc-300">
                  {selectedLead.qualificationReason}
                </p>
              </div>
            )}

            {/* AI Action Row */}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={aiBusy !== null}
                onClick={handleAiEnrich}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#4F46E5]/40 bg-[#4F46E5]/10 px-3 py-2 text-xs font-semibold text-[#4F46E5] dark:text-[#818CF8] hover:bg-[#4F46E5]/20 disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {aiBusy === 'enrich' ? 'Enriching…' : 'AI Enrich'}
              </button>
              <button
                type="button"
                disabled={aiBusy !== null}
                onClick={handleAiQualify}
                className="inline-flex items-center gap-1.5 rounded-xl border border-black/15 px-3 py-2 text-xs font-semibold hover:border-[#4F46E5] disabled:opacity-50 dark:border-white/15"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${aiBusy === 'qualify' ? 'animate-spin' : ''}`} />
                {aiBusy === 'qualify' ? 'Scoring…' : 'AI Re-Qualify'}
              </button>
              {integration?.provider && integration.provider !== 'none' && integration.webhookUrl && (
                <button
                  type="button"
                  disabled={syncingInt}
                  onClick={() => handleSyncAll([selectedLead.id])}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-black/15 px-3 py-2 text-xs font-semibold hover:border-[#4F46E5] disabled:opacity-50 dark:border-white/15"
                >
                  <Send className="h-3.5 w-3.5" />
                  Push to {integration.provider.toUpperCase()}
                </button>
              )}
            </div>

            {/* Enrichment Result */}
            {selectedLead.enrichment && (
              <div className="rounded-xl border border-black/10 bg-zinc-50 p-3.5 text-xs space-y-2 dark:border-white/10 dark:bg-white/[0.03]">
                <p className="font-bold text-zinc-900 dark:text-white">
                  AI Contact Enrichment ({selectedLead.enrichment.industry || 'Business'})
                </p>
                {selectedLead.enrichment.summary && (
                  <p className="text-zinc-600 dark:text-zinc-300">{selectedLead.enrichment.summary}</p>
                )}
                {selectedLead.enrichment.talkingPoints && selectedLead.enrichment.talkingPoints.length > 0 && (
                  <ul className="list-disc pl-4 space-y-1 text-zinc-600 dark:text-zinc-300">
                    {selectedLead.enrichment.talkingPoints.map((pt, i) => (
                      <li key={i}>{pt}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {/* AI Follow-up Generator */}
            <div className="rounded-2xl border border-black/10 p-4 space-y-3 dark:border-white/10">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold">AI Follow-up Message Generator</p>
                <div className="flex gap-1.5">
                  <select
                    value={fuChannel}
                    onChange={(e) => setFuChannel(e.target.value as 'whatsapp' | 'email' | 'sms')}
                    className="h-8 rounded-lg border border-black/15 bg-white px-2 text-[11px] dark:border-white/15 dark:bg-[#090B12]"
                  >
                    <option value="whatsapp">WhatsApp</option>
                    <option value="email">Email</option>
                    <option value="sms">SMS</option>
                  </select>
                  <select
                    value={fuLang}
                    onChange={(e) => setFuLang(e.target.value as 'en' | 'hi' | 'hinglish')}
                    className="h-8 rounded-lg border border-black/15 bg-white px-2 text-[11px] dark:border-white/15 dark:bg-[#090B12]"
                  >
                    <option value="hinglish">Hinglish</option>
                    <option value="en">English</option>
                    <option value="hi">Hindi</option>
                  </select>
                </div>
              </div>
              <button
                type="button"
                disabled={aiBusy !== null}
                onClick={handleAiFollowUp}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#4F46E5] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#4338CA] disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {aiBusy === 'followup' ? 'Generating…' : 'Generate Follow-up Draft'}
              </button>
              {fuDraft && (
                <div className="space-y-2.5 rounded-xl border border-black/10 bg-zinc-50 p-3 dark:border-white/10 dark:bg-white/[0.03]">
                  {fuDraft.subject && (
                    <p className="text-[11px] font-semibold">Subject: {fuDraft.subject}</p>
                  )}
                  <textarea
                    rows={4}
                    value={fuDraft.body}
                    onChange={(e) => setFuDraft((p) => (p ? { ...p, body: e.target.value } : p))}
                    className="w-full rounded-lg border border-black/10 bg-white p-2 text-xs dark:border-white/10 dark:bg-[#090B12]"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(fuDraft.body);
                        notify('Draft copied!', 'success');
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-black/15 px-3 py-1.5 text-[11px] font-semibold dark:border-white/15"
                    >
                      <Copy className="h-3 w-3" /> Copy
                    </button>
                    {fuChannel === 'whatsapp' && (
                      <button
                        type="button"
                        onClick={() => handleWhatsAppTracked(selectedLead, fuDraft.body)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white"
                      >
                        <MessageCircle className="h-3 w-3" /> Send on WhatsApp
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Editable CRM Fields */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-[11px] font-semibold text-zinc-500">Pipeline Stage</label>
                <select
                  value={detailDraft.stage}
                  onChange={(e) => setDetailDraft((d) => ({ ...d, stage: e.target.value as LeadStage }))}
                  className="mt-1 h-9 w-full rounded-xl border border-black/15 bg-white px-2.5 text-xs dark:border-white/15 dark:bg-[#090B12]"
                >
                  {STAGES.map((st) => (
                    <option key={st.id} value={st.id}>{st.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-zinc-500">Deal Value (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={detailDraft.dealValueInr}
                  onChange={(e) => setDetailDraft((d) => ({ ...d, dealValueInr: Number(e.target.value) || 0 }))}
                  className="mt-1 h-9 w-full rounded-xl border border-black/15 bg-transparent px-3 text-xs tabular-nums dark:border-white/15"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-zinc-500">Category</label>
                <input
                  type="text"
                  value={detailDraft.category}
                  onChange={(e) => setDetailDraft((d) => ({ ...d, category: e.target.value }))}
                  className="mt-1 h-9 w-full rounded-xl border border-black/15 bg-transparent px-3 text-xs dark:border-white/15"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-zinc-500">Tags (comma separated)</label>
                <input
                  type="text"
                  value={detailDraft.tagsText}
                  onChange={(e) => setDetailDraft((d) => ({ ...d, tagsText: e.target.value }))}
                  className="mt-1 h-9 w-full rounded-xl border border-black/15 bg-transparent px-3 text-xs dark:border-white/15"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-zinc-500">Follow-up Reminder</label>
                <div className="mt-1 flex flex-wrap items-center gap-3">
                  <input
                    type="datetime-local"
                    value={detailDraft.followUpDueLocal}
                    onChange={(e) => setDetailDraft((d) => ({ ...d, followUpDueLocal: e.target.value }))}
                    className="h-9 flex-1 rounded-xl border border-black/15 bg-transparent px-3 text-xs dark:border-white/15"
                  />
                  <label className="flex items-center gap-1.5 text-xs">
                    <input
                      type="checkbox"
                      checked={detailDraft.followUpDone}
                      onChange={(e) => setDetailDraft((d) => ({ ...d, followUpDone: e.target.checked }))}
                      className="h-4 w-4 rounded accent-[#4F46E5]"
                    />
                    Done
                  </label>
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-zinc-500">Notes</label>
                <textarea
                  rows={3}
                  value={detailDraft.notes}
                  onChange={(e) => setDetailDraft((d) => ({ ...d, notes: e.target.value }))}
                  className="mt-1 w-full rounded-xl border border-black/15 bg-transparent p-2.5 text-xs dark:border-white/15"
                />
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-black/10 pt-4 dark:border-white/10">
              <button
                type="button"
                onClick={() => handleDeleteLead(selectedLead.id)}
                className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-red-500 hover:bg-red-500/10"
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete Lead
              </button>
              <button
                type="button"
                disabled={savingDetail}
                onClick={handleSaveDetail}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#4F46E5] px-5 text-xs font-semibold text-white hover:bg-[#4338CA] disabled:opacity-60"
              >
                {savingDetail ? 'Saving…' : 'Save Changes'}
              </button>
            </div>
          </div>
        </div>
      )}
    </PageTransition>
  );
}
