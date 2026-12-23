import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2,
  Copy,
  Download,
  ExternalLink,
  Layers,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { api } from '../../api/client';
import { useApp } from '../../contexts/AppContext';
import { CARD_TEMPLATES } from '../../constants/plans';
import type {
  DigitalCard,
  IndustryCategory,
  PermissionKey,
  TeamTemplate,
  TemplateId,
  UserAccount,
} from '../../types';
import { parseBulkCardsCsv } from '../../utils/crmLogic';
import { PageTransition } from '../../components/animations/PageTransition';

type DirectoryEntry = {
  cardId: string;
  slug: string;
  fullName: string;
  jobTitle: string;
  department: string;
  businessName: string;
  email: string;
  phone: string;
  status: DigitalCard['status'];
  templateId: DigitalCard['templateId'];
  ownerEmail: string;
  updatedAt: string;
};

const SAMPLE_CSV = `fullName,jobTitle,department,phone,whatsapp,email,businessName,slug
Aarav Sharma,Sales Manager,Sales,9876543210,9876543210,aarav@acme.in,Acme India,aarav-sharma
Priya Verma,HR Lead,People,9876543211,9876543211,priya@acme.in,Acme India,priya-verma`;

export function EnterpriseConsoleView() {
  const { notify } = useApp();
  const [tab, setTab] = useState<'directory' | 'admins' | 'bulk' | 'templates'>('directory');
  const [loading, setLoading] = useState(true);

  const [admins, setAdmins] = useState<UserAccount[]>([]);
  const [directory, setDirectory] = useState<DirectoryEntry[]>([]);
  const [teamTemplates, setTeamTemplates] = useState<TeamTemplate[]>([]);
  const [availablePermissions, setAvailablePermissions] = useState<PermissionKey[]>([]);
  const [defaultAdminPermissions, setDefaultAdminPermissions] = useState<PermissionKey[]>([]);

  // Directory filters
  const [dirSearch, setDirSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('all');

  // Add Admin modal
  const [addAdminOpen, setAddAdminOpen] = useState(false);
  const [adminForm, setAdminForm] = useState({ fullName: '', email: '', password: '' });
  const [addingAdmin, setAddingAdmin] = useState(false);
  const [permBusyId, setPermBusyId] = useState<string | null>(null);

  // Bulk Creation
  const csvRef = useRef<HTMLInputElement>(null);
  const [csvText, setCsvText] = useState(SAMPLE_CSV);
  const [bulkTemplateId, setBulkTemplateId] = useState('');
  const [publishNow, setPublishNow] = useState(true);
  const [creatingBulk, setCreatingBulk] = useState(false);
  const [bulkCreatedCount, setBulkCreatedCount] = useState<number | null>(null);

  // Team Templates
  const [tplForm, setTplForm] = useState({
    name: '',
    businessName: '',
    tagline: '',
    category: 'corporate' as IndustryCategory,
    templateId: 'corporate-business' as TemplateId,
    accentColor: '#4F46E5',
    backgroundColor: '#0C0C0D',
    surfaceColor: '#16161A',
    textColor: '#FFFFFF',
    address: '',
    businessHours: 'Mon – Sat · 9:30 AM – 6:30 PM',
    website: '',
  });
  const [savingTpl, setSavingTpl] = useState(false);

  const loadEnterprise = useCallback(async () => {
    try {
      const res = await api.getEnterpriseOverview();
      setAdmins(res.admins);
      setDirectory(res.directory);
      setTeamTemplates(res.teamTemplates);
      setAvailablePermissions(res.availablePermissions);
      setDefaultAdminPermissions(res.defaultAdminPermissions);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load enterprise console.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadEnterprise();
  }, [loadEnterprise]);

  const departments = useMemo(() => {
    const set = new Set<string>();
    for (const d of directory) {
      if (d.department) set.add(d.department);
    }
    return Array.from(set).sort();
  }, [directory]);

  const filteredDir = useMemo(() => {
    const q = dirSearch.trim().toLowerCase();
    return directory.filter((d) => {
      if (deptFilter !== 'all' && d.department !== deptFilter) return false;
      if (!q) return true;
      return (
        d.fullName.toLowerCase().includes(q) ||
        d.businessName.toLowerCase().includes(q) ||
        d.department.toLowerCase().includes(q) ||
        d.slug.toLowerCase().includes(q) ||
        d.email.toLowerCase().includes(q)
      );
    });
  }, [directory, dirSearch, deptFilter]);

  const parsedBulkRows = useMemo(() => parseBulkCardsCsv(csvText), [csvText]);

  const handleTogglePerm = async (admin: UserAccount, perm: PermissionKey) => {
    if (admin.role === 'super_admin') return;
    const has = admin.permissions.includes(perm);
    const next = has ? admin.permissions.filter((p) => p !== perm) : [...admin.permissions, perm];
    setPermBusyId(admin.id);
    try {
      const res = await api.updateEnterpriseAdminPermissions(admin.id, next);
      setAdmins((prev) => prev.map((a) => (a.id === admin.id ? res.admin : a)));
      notify('Permissions updated.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not update permissions.', 'error');
    } finally {
      setPermBusyId(null);
    }
  };

  const handleAddAdmin = async (e: FormEvent) => {
    e.preventDefault();
    setAddingAdmin(true);
    try {
      await api.addEnterpriseAdmin({
        fullName: adminForm.fullName.trim(),
        email: adminForm.email.trim(),
        password: adminForm.password,
        permissions: defaultAdminPermissions,
      });
      notify('New admin account added!', 'success');
      setAddAdminOpen(false);
      setAdminForm({ fullName: '', email: '', password: '' });
      await loadEnterprise();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to create admin.', 'error');
    } finally {
      setAddingAdmin(false);
    }
  };

  const handleCsvUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCsvText(reader.result);
        setBulkCreatedCount(null);
      }
    };
    reader.readAsText(file);
  };

  const handleDownloadSample = () => {
    const blob = new Blob([SAMPLE_CSV], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'nesorx-bulk-cards-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleBulkCreate = async () => {
    if (parsedBulkRows.length === 0) {
      notify('No valid rows found in CSV.', 'error');
      return;
    }
    setCreatingBulk(true);
    try {
      const res = await api.bulkCreateCards({
        rows: parsedBulkRows,
        teamTemplateId: bulkTemplateId || undefined,
        publishImmediately: publishNow,
      });
      setBulkCreatedCount(res.createdCount);
      notify(`Created ${res.createdCount} employee card(s)!`, 'success');
      await loadEnterprise();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Bulk creation failed.', 'error');
    } finally {
      setCreatingBulk(false);
    }
  };

  const handleCreateTemplate = async (e: FormEvent) => {
    e.preventDefault();
    if (!tplForm.name.trim() || !tplForm.businessName.trim()) {
      notify('Template name and business name are required.', 'error');
      return;
    }
    setSavingTpl(true);
    try {
      await api.createTeamTemplate({
        name: tplForm.name.trim(),
        businessName: tplForm.businessName.trim(),
        tagline: tplForm.tagline.trim() || undefined,
        category: tplForm.category,
        templateId: tplForm.templateId,
        accentColor: tplForm.accentColor,
        backgroundColor: tplForm.backgroundColor,
        surfaceColor: tplForm.surfaceColor,
        textColor: tplForm.textColor,
        address: tplForm.address.trim() || undefined,
        businessHours: tplForm.businessHours.trim() || undefined,
        website: tplForm.website.trim() || undefined,
      });
      notify('Team template created!', 'success');
      setTplForm((f) => ({ ...f, name: '', tagline: '' }));
      await loadEnterprise();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not save template.', 'error');
    } finally {
      setSavingTpl(false);
    }
  };

  const handleDeleteTemplate = async (id: string) => {
    try {
      await api.deleteTeamTemplate(id);
      notify('Team template deleted.', 'success');
      await loadEnterprise();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Delete failed.', 'error');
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
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">Enterprise Command System</h1>
            <p className="mt-1 text-xs text-zinc-500">
              Manage employee digital directories, multiple admin accounts with role-based permissions, bulk CSV card creation, and reusable team templates.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl border border-black/10 bg-white px-3 py-2 dark:border-white/10 dark:bg-[#111524]">
              <p className="text-lg font-extrabold tabular-nums">{directory.length}</p>
              <p className="text-[10px] text-zinc-500">Directory</p>
            </div>
            <div className="rounded-xl border border-black/10 bg-white px-3 py-2 dark:border-white/10 dark:bg-[#111524]">
              <p className="text-lg font-extrabold tabular-nums text-[#4F46E5] dark:text-[#818CF8]">{admins.length}</p>
              <p className="text-[10px] text-zinc-500">Admins</p>
            </div>
            <div className="rounded-xl border border-black/10 bg-white px-3 py-2 dark:border-white/10 dark:bg-[#111524]">
              <p className="text-lg font-extrabold tabular-nums">{teamTemplates.length}</p>
              <p className="text-[10px] text-zinc-500">Templates</p>
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'directory', label: 'Employee Directory', icon: Building2 },
              { id: 'admins', label: 'Admins & Permissions', icon: ShieldCheck },
              { id: 'bulk', label: 'Bulk Card Creation', icon: Users },
              { id: 'templates', label: 'Team Templates', icon: Layers },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                  tab === item.id
                    ? 'bg-[#4F46E5] text-white'
                    : 'border border-black/10 bg-white text-zinc-700 hover:border-[#4F46E5] dark:border-white/10 dark:bg-[#111524] dark:text-zinc-300'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* TAB 1: EMPLOYEE DIRECTORY */}
        {tab === 'directory' && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <div className="relative flex-1 min-w-[200px] max-w-md">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
                <input
                  type="search"
                  placeholder="Search name, department, company, or slug…"
                  value={dirSearch}
                  onChange={(e) => setDirSearch(e.target.value)}
                  className="h-10 w-full rounded-xl border border-black/15 bg-white pl-9 pr-3 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15 dark:bg-[#111524]"
                />
              </div>
              <select
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                className="h-10 rounded-xl border border-black/15 bg-white px-3 text-xs dark:border-white/15 dark:bg-[#111524]"
              >
                <option value="all">All Departments</option>
                {departments.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {filteredDir.length === 0 ? (
                <div className="col-span-full rounded-2xl border border-dashed border-black/15 bg-white p-8 text-center text-xs text-zinc-500 dark:border-white/15 dark:bg-[#111524]">
                  No employees match your filter. Use Bulk Card Creation to onboard a team quickly.
                </div>
              ) : (
                filteredDir.map((entry) => {
                  const fullUrl = `${window.location.origin}/card/${entry.slug}`;
                  return (
                    <div
                      key={entry.cardId}
                      className="flex flex-col justify-between rounded-2xl border border-black/10 bg-white p-4 space-y-3 dark:border-white/10 dark:bg-[#111524]"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold text-zinc-900 dark:text-white">
                              {entry.fullName}
                            </p>
                            <p className="truncate text-xs text-zinc-500">{entry.jobTitle}</p>
                          </div>
                          <span className="shrink-0 rounded-md bg-black/5 px-2 py-0.5 font-mono-data text-[10px] font-semibold uppercase dark:bg-white/10">
                            {entry.status}
                          </span>
                        </div>
                        <p className="mt-2 text-xs font-medium text-[#4F46E5] dark:text-[#818CF8]">
                          {entry.department || 'General'} · {entry.businessName}
                        </p>
                        {entry.email && <p className="truncate text-[11px] text-zinc-500">{entry.email}</p>}
                        {entry.phone && <p className="text-[11px] text-zinc-500 tabular-nums">{entry.phone}</p>}
                      </div>
                      <div className="flex items-center gap-2 border-t border-black/10 pt-2.5 dark:border-white/10">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(fullUrl);
                            notify('Card URL copied!', 'success');
                          }}
                          className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-black/15 py-1.5 text-[11px] font-semibold hover:border-[#4F46E5] dark:border-white/15"
                        >
                          <Copy className="h-3 w-3" /> Copy Link
                        </button>
                        <Link
                          to={`/card/${entry.slug}`}
                          target="_blank"
                          className="inline-flex items-center gap-1 rounded-lg bg-[#4F46E5]/10 px-3 py-1.5 text-[11px] font-semibold text-[#4F46E5] dark:text-[#818CF8]"
                        >
                          <ExternalLink className="h-3 w-3" /> Open
                        </Link>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* TAB 2: ADMINS & RBAC PERMISSIONS */}
        {tab === 'admins' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-zinc-500">
                Grant granular RBAC permissions to sub-admins. Super Admin privileges are immutable.
              </p>
              <button
                type="button"
                onClick={() => setAddAdminOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#4F46E5] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4338CA]"
              >
                <UserPlus className="h-3.5 w-3.5" /> Add Admin
              </button>
            </div>

            <div className="space-y-4">
              {admins.map((admin) => (
                <div
                  key={admin.id}
                  className="rounded-2xl border border-black/10 bg-white p-5 space-y-4 dark:border-white/10 dark:bg-[#111524]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-bold">{admin.fullName}</p>
                        <span
                          className={`rounded-md px-2 py-0.5 font-mono-data text-[10px] font-bold uppercase ${
                            admin.role === 'super_admin'
                              ? 'bg-[#4F46E5]/15 text-[#4F46E5] dark:text-[#818CF8]'
                              : 'bg-sky-500/15 text-sky-600 dark:text-sky-400'
                          }`}
                        >
                          {admin.role === 'super_admin' ? 'Super Admin (Locked)' : 'Sub-Admin'}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-500">{admin.email}</p>
                    </div>
                    <span className="font-mono-data text-[11px] text-zinc-500 tabular-nums">
                      {admin.permissions.length} permissions
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                    {availablePermissions.map((perm) => {
                      const checked = admin.permissions.includes(perm);
                      const disabled = admin.role === 'super_admin' || permBusyId === admin.id;
                      return (
                        <label
                          key={perm}
                          className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-[11px] ${
                            checked
                              ? 'border-[#4F46E5]/40 bg-[#4F46E5]/5 text-zinc-900 dark:text-white'
                              : 'border-black/10 text-zinc-500 dark:border-white/10'
                          } ${disabled ? 'opacity-70' : 'cursor-pointer'}`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={disabled}
                            onChange={() => handleTogglePerm(admin, perm)}
                            className="h-3.5 w-3.5 accent-[#4F46E5]"
                          />
                          <span className="truncate font-mono-data">{perm}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 3: BULK CARD CREATION */}
        {tab === 'bulk' && (
          <div className="rounded-2xl border border-black/10 bg-white p-6 space-y-5 dark:border-white/10 dark:bg-[#111524]">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold">Bulk Employee Card Creation (CSV)</h2>
                <p className="text-xs text-zinc-500">
                  Upload or paste up to 100 employees to generate live branded digital cards in one click.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleDownloadSample}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-black/15 px-3 py-2 text-xs font-semibold hover:border-[#4F46E5] dark:border-white/15"
                >
                  <Download className="h-3.5 w-3.5" /> Sample CSV
                </button>
                <button
                  type="button"
                  onClick={() => csvRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-black/15 px-3 py-2 text-xs font-semibold hover:border-[#4F46E5] dark:border-white/15"
                >
                  <Upload className="h-3.5 w-3.5" /> Upload CSV
                </button>
                <input
                  ref={csvRef}
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleCsvUpload}
                  className="hidden"
                />
              </div>
            </div>

            <textarea
              rows={6}
              value={csvText}
              onChange={(e) => {
                setCsvText(e.target.value);
                setBulkCreatedCount(null);
              }}
              className="w-full rounded-xl border border-black/15 bg-zinc-50 p-3 font-mono-data text-xs outline-none focus:border-[#4F46E5] dark:border-white/15 dark:bg-[#090B12]"
            />

            <div className="flex flex-wrap items-center gap-4">
              <div>
                <label className="block text-[11px] font-semibold text-zinc-500">
                  Apply Team Template (Optional)
                </label>
                <select
                  value={bulkTemplateId}
                  onChange={(e) => setBulkTemplateId(e.target.value)}
                  className="mt-1 h-9 rounded-xl border border-black/15 bg-white px-3 text-xs dark:border-white/15 dark:bg-[#090B12]"
                >
                  <option value="">Default Corporate Styling</option>
                  {teamTemplates.map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.name} ({tpl.businessName})
                    </option>
                  ))}
                </select>
              </div>
              <label className="flex items-center gap-2 pt-4 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={publishNow}
                  onChange={(e) => setPublishNow(e.target.checked)}
                  className="h-4 w-4 accent-[#4F46E5]"
                />
                <span>Publish cards live immediately</span>
              </label>
            </div>

            {/* Preview Table */}
            <div className="overflow-x-auto rounded-xl border border-black/10 dark:border-white/10">
              <table className="w-full min-w-[600px] text-left text-xs">
                <thead>
                  <tr className="border-b border-black/10 bg-zinc-50 text-zinc-500 dark:border-white/10 dark:bg-white/[0.03]">
                    <th className="px-3 py-2 font-semibold">Name</th>
                    <th className="px-3 py-2 font-semibold">Role</th>
                    <th className="px-3 py-2 font-semibold">Dept</th>
                    <th className="px-3 py-2 font-semibold">Phone</th>
                    <th className="px-3 py-2 font-semibold">Slug</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/10 dark:divide-white/10">
                  {parsedBulkRows.slice(0, 10).map((row, i) => (
                    <tr key={i}>
                      <td className="px-3 py-2 font-semibold">{row.fullName}</td>
                      <td className="px-3 py-2 text-zinc-500">{row.jobTitle || '—'}</td>
                      <td className="px-3 py-2">{row.department || '—'}</td>
                      <td className="px-3 py-2 tabular-nums">{row.phone || '—'}</td>
                      <td className="px-3 py-2 font-mono-data text-[11px]">{row.slug || 'auto'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-zinc-500">
                {parsedBulkRows.length} valid row(s) ready to import
                {bulkCreatedCount !== null && (
                  <span className="ml-2 font-semibold text-emerald-500">
                    · Last batch created {bulkCreatedCount} card(s)!
                  </span>
                )}
              </p>
              <button
                type="button"
                disabled={creatingBulk || parsedBulkRows.length === 0}
                onClick={handleBulkCreate}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#4F46E5] px-5 text-xs font-semibold text-white hover:bg-[#4338CA] disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                {creatingBulk ? 'Creating Cards…' : `Create ${parsedBulkRows.length} Card(s)`}
              </button>
            </div>
          </div>
        )}

        {/* TAB 4: TEAM TEMPLATES */}
        {tab === 'templates' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <form
              onSubmit={handleCreateTemplate}
              className="lg:col-span-5 rounded-2xl border border-black/10 bg-white p-5 space-y-3.5 dark:border-white/10 dark:bg-[#111524]"
            >
              <h2 className="text-base font-bold">New Team Template</h2>
              <input
                required
                placeholder="Template Name (e.g. Sales Team 2026) *"
                value={tplForm.name}
                onChange={(e) => setTplForm((f) => ({ ...f, name: e.target.value }))}
                className="h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15"
              />
              <input
                required
                placeholder="Company / Brand Name *"
                value={tplForm.businessName}
                onChange={(e) => setTplForm((f) => ({ ...f, businessName: e.target.value }))}
                className="h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15"
              />
              <input
                placeholder="Company Tagline"
                value={tplForm.tagline}
                onChange={(e) => setTplForm((f) => ({ ...f, tagline: e.target.value }))}
                className="h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15"
              />
              <div className="grid grid-cols-2 gap-2.5">
                <select
                  value={tplForm.templateId}
                  onChange={(e) => setTplForm((f) => ({ ...f, templateId: e.target.value as TemplateId }))}
                  className="h-10 rounded-xl border border-black/15 bg-white px-2.5 text-xs dark:border-white/15 dark:bg-[#090B12]"
                >
                  {CARD_TEMPLATES.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
                <div className="flex items-center gap-2 rounded-xl border border-black/15 px-2.5 dark:border-white/15">
                  <input
                    type="color"
                    value={tplForm.accentColor}
                    onChange={(e) => setTplForm((f) => ({ ...f, accentColor: e.target.value }))}
                    className="h-6 w-6 rounded cursor-pointer"
                  />
                  <span className="font-mono-data text-[11px]">{tplForm.accentColor}</span>
                </div>
              </div>
              <input
                placeholder="Company Website (https://...)"
                value={tplForm.website}
                onChange={(e) => setTplForm((f) => ({ ...f, website: e.target.value }))}
                className="h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15"
              />
              <button
                type="submit"
                disabled={savingTpl}
                className="w-full min-h-[42px] rounded-xl bg-[#4F46E5] text-xs font-semibold text-white hover:bg-[#4338CA] disabled:opacity-60"
              >
                {savingTpl ? 'Saving…' : 'Save Team Template'}
              </button>
            </form>

            <div className="lg:col-span-7 space-y-3">
              {teamTemplates.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-black/15 bg-white p-8 text-center text-xs text-zinc-500 dark:border-white/15 dark:bg-[#111524]">
                  No team templates saved yet. Create one to keep every employee card visually uniform during bulk creation.
                </div>
              ) : (
                teamTemplates.map((tpl) => (
                  <div
                    key={tpl.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-black/10 bg-white p-4 dark:border-white/10 dark:bg-[#111524]"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="h-10 w-10 shrink-0 rounded-xl border border-black/10"
                        style={{ backgroundColor: tpl.accentColor }}
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold">{tpl.name}</p>
                        <p className="truncate text-xs text-zinc-500">
                          {tpl.businessName} · {tpl.templateId}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteTemplate(tpl.id)}
                      aria-label={`Delete ${tpl.name}`}
                      className="rounded-lg p-2 text-zinc-400 hover:bg-red-500/10 hover:text-red-500"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>

      {/* Add Admin Modal */}
      {addAdminOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleAddAdmin}
            className="w-full max-w-md rounded-2xl border border-black/10 bg-white p-6 space-y-4 dark:border-white/10 dark:bg-[#111524]"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">Add Sub-Admin Account</h2>
              <button
                type="button"
                onClick={() => setAddAdminOpen(false)}
                className="rounded-lg p-1.5 hover:bg-black/5 dark:hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              required
              placeholder="Full Name *"
              value={adminForm.fullName}
              onChange={(e) => setAdminForm((f) => ({ ...f, fullName: e.target.value }))}
              className="h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15"
            />
            <input
              required
              type="email"
              placeholder="Email Address *"
              value={adminForm.email}
              onChange={(e) => setAdminForm((f) => ({ ...f, email: e.target.value }))}
              className="h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15"
            />
            <input
              required
              type="password"
              minLength={8}
              placeholder="Temporary Password (min 8 chars) *"
              value={adminForm.password}
              onChange={(e) => setAdminForm((f) => ({ ...f, password: e.target.value }))}
              className="h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAddAdminOpen(false)}
                className="rounded-xl border border-black/15 px-4 py-2 text-xs font-semibold dark:border-white/15"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={addingAdmin}
                className="rounded-xl bg-[#4F46E5] px-5 py-2 text-xs font-semibold text-white hover:bg-[#4338CA] disabled:opacity-60"
              >
                {addingAdmin ? 'Creating…' : 'Create Admin'}
              </button>
            </div>
          </form>
        </div>
      )}
    </PageTransition>
  );
}
