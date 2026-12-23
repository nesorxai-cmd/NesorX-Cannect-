import crypto from 'node:crypto';
import type { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { store, type StoreDatabase, type StoredUser } from '../repositories/store';
import {
  ALL_PERMISSIONS,
  INITIAL_ADMIN_EMAIL,
  ROLE_DEFAULT_PERMISSIONS,
  hashPassword,
} from '../services/security';
import {
  enrichLeadWithAi,
  generateFollowUpWithAi,
  qualifyLeadWithAi,
  scanBusinessCardImage,
} from '../services/networkingAi';
import { leadsToCsv, qualifyLeadHeuristic } from '../../src/utils/crmLogic';
import { normalizeSlug, validateSafeUrl } from '../../src/utils/cardLogic';
import type {
  CardMessage,
  CrmIntegrationSettings,
  CrmLead,
  DigitalCard,
  LeadStage,
  PermissionKey,
  TeamTemplate,
  UserAccount,
  UserRole,
} from '../../src/types';

export interface GrowthAuthReq extends Request {
  currentUser?: StoredUser;
}

function isSafeWebhookUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.startsWith('172.')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function dispatchCrmWebhook(
  ownerId: string,
  leadsToSend: CrmLead[],
): Promise<{ ok: boolean; statusText: string }> {
  const db = store.read();
  const cfg = db.crmIntegrations.find((i) => i.ownerId === ownerId);
  if (!cfg || cfg.provider === 'none' || !cfg.webhookUrl || !isSafeWebhookUrl(cfg.webhookUrl)) {
    return { ok: false, statusText: 'No valid HTTPS CRM webhook configured.' };
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const res = await fetch(cfg.webhookUrl, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'X-NESORX-Provider': cfg.provider,
      },
      body: JSON.stringify({
        source: 'nesorx-connect-card',
        provider: cfg.provider,
        portalId: cfg.portalId || undefined,
        sentAt: new Date().toISOString(),
        leads: leadsToSend.map((l) => ({
          id: l.id,
          name: l.name,
          company: l.company || '',
          jobTitle: l.jobTitle || '',
          phone: l.phone,
          email: l.email || '',
          stage: l.stage,
          temperature: l.temperature,
          score: l.leadScore,
          category: l.category,
          tags: l.tags,
          dealValueInr: l.dealValueInr,
          message: l.message || '',
          cardSlug: l.cardSlug || '',
          createdAt: l.createdAt,
        })),
      }),
    });
    clearTimeout(timer);
    const now = new Date().toISOString();
    store.mutate((draft) => {
      const c = draft.crmIntegrations.find((i) => i.ownerId === ownerId);
      if (c) {
        c.lastSyncedAt = now;
        c.lastStatus = res.ok ? `Synced ${leadsToSend.length} lead(s) (HTTP ${res.status})` : `Failed (HTTP ${res.status})`;
        c.updatedAt = now;
      }
      const ids = new Set(leadsToSend.map((l) => l.id));
      for (const l of draft.leads) {
        if (ids.has(l.id)) {
          l.syncedToCrmAt = now;
          l.crmSyncStatus = res.ok ? 'synced' : 'failed';
        }
      }
    });
    return { ok: res.ok, statusText: res.ok ? `HTTP ${res.status}` : `HTTP ${res.status}` };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Network error';
    const now = new Date().toISOString();
    store.mutate((draft) => {
      const c = draft.crmIntegrations.find((i) => i.ownerId === ownerId);
      if (c) {
        c.lastStatus = `Failed: ${msg.slice(0, 80)}`;
        c.updatedAt = now;
      }
    });
    return { ok: false, statusText: msg.slice(0, 80) };
  }
}

export function autoCreateLeadFromCardMessage(
  draft: StoreDatabase,
  card: DigitalCard,
  msg: CardMessage,
): CrmLead {
  if (!Array.isArray(draft.leads)) draft.leads = [];
  const isCallback = /\[Callback Request/i.test(msg.message);
  const source = isCallback ? 'callback' : 'card_message';
  const qual = qualifyLeadHeuristic({
    name: msg.senderName,
    phone: msg.senderPhone,
    email: msg.senderEmail,
    message: msg.message,
    source,
  });
  const now = new Date().toISOString();
  const lead: CrmLead = {
    id: `lead_${crypto.randomBytes(4).toString('hex')}`,
    ownerId: card.ownerId,
    cardId: card.id,
    cardSlug: card.slug,
    cardTitle: card.title || card.business.businessName,
    source,
    name: msg.senderName,
    phone: msg.senderPhone,
    whatsapp: msg.senderPhone,
    email: msg.senderEmail,
    message: msg.message,
    category: qual.category,
    tags: qual.tags,
    stage: 'new',
    temperature: qual.temperature,
    leadScore: qual.leadScore,
    qualificationReason: qual.qualificationReason,
    dealValueInr: 0,
    followUpDueAt: qual.followUpDueAt,
    followUpDone: false,
    whatsappClicks: 0,
    crmSyncStatus: 'idle',
    createdAt: now,
    updatedAt: now,
  };
  draft.leads.unshift(lead);
  return lead;
}

export function registerGrowthRoutes(
  router: Router,
  deps: {
    requireAuth: (req: GrowthAuthReq, res: Response, next: NextFunction) => void;
    requireAdmin: (perm: PermissionKey) => (req: GrowthAuthReq, res: Response, next: NextFunction) => void;
    sanitizeUser: (u: StoredUser) => UserAccount;
    recordAudit: (actorId: string, actorRole: UserRole, action: string, resourceType: string, resourceId: string, outcome: 'success' | 'denied' | 'error') => void;
  },
) {
  const { requireAuth, requireAdmin, sanitizeUser, recordAudit } = deps;

  // ── 1. CRM LEADS & AI NETWORKING ──────────────────────────────────────────

  router.get('/leads', requireAuth, (req: GrowthAuthReq, res) => {
    const user = req.currentUser!;
    const db = store.read();
    const myLeads = (db.leads || []).filter((l) => l.ownerId === user.id);

    const nowMs = Date.now();
    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);
    const endTodayMs = endOfToday.getTime();

    const summary = {
      total: myLeads.length,
      hot: myLeads.filter((l) => l.temperature === 'hot').length,
      warm: myLeads.filter((l) => l.temperature === 'warm').length,
      cold: myLeads.filter((l) => l.temperature === 'cold').length,
      overdue: myLeads.filter(
        (l) => !l.followUpDone && l.followUpDueAt && Date.parse(l.followUpDueAt) < nowMs,
      ).length,
      dueToday: myLeads.filter(
        (l) =>
          !l.followUpDone &&
          l.followUpDueAt &&
          Date.parse(l.followUpDueAt) >= nowMs &&
          Date.parse(l.followUpDueAt) <= endTodayMs,
      ).length,
      whatsappTotal: myLeads.reduce((s, l) => s + (l.whatsappClicks || 0), 0),
      pipelineValueInr: myLeads
        .filter((l) => l.stage !== 'lost')
        .reduce((s, l) => s + (l.dealValueInr || 0), 0),
      wonValueInr: myLeads
        .filter((l) => l.stage === 'won')
        .reduce((s, l) => s + (l.dealValueInr || 0), 0),
    };

    res.json({ leads: myLeads, summary });
  });

  router.post('/leads', requireAuth, (req: GrowthAuthReq, res) => {
    const user = req.currentUser!;
    const schema = z.object({
      name: z.string().trim().min(2).max(120),
      company: z.string().trim().max(120).optional(),
      jobTitle: z.string().trim().max(120).optional(),
      phone: z.string().trim().min(5).max(32),
      whatsapp: z.string().trim().max(32).optional(),
      email: z.string().trim().email().max(120).optional().or(z.literal('')),
      website: z.string().trim().max(240).optional(),
      address: z.string().trim().max(240).optional(),
      message: z.string().trim().max(1000).optional(),
      notes: z.string().trim().max(1000).optional(),
      category: z.string().trim().max(40).optional(),
      tags: z.array(z.string().trim().max(30)).max(8).optional(),
      dealValueInr: z.number().min(0).max(100_000_000).optional(),
      source: z.enum(['card_message', 'callback', 'ocr_scan', 'manual', 'whatsapp']).optional(),
      cardId: z.string().max(80).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid lead details.' });
      return;
    }

    const d = parsed.data;
    const safeWeb = d.website && validateSafeUrl(d.website) ? d.website : undefined;
    const qual = qualifyLeadHeuristic({
      name: d.name,
      company: d.company,
      jobTitle: d.jobTitle,
      email: d.email || undefined,
      phone: d.phone,
      website: safeWeb,
      message: `${d.message || ''} ${d.notes || ''}`,
      source: d.source || 'manual',
    });

    const now = new Date().toISOString();
    const lead: CrmLead = {
      id: `lead_${crypto.randomBytes(4).toString('hex')}`,
      ownerId: user.id,
      cardId: d.cardId,
      source: d.source || 'manual',
      name: d.name,
      company: d.company,
      jobTitle: d.jobTitle,
      phone: d.phone,
      whatsapp: d.whatsapp || d.phone,
      email: d.email || undefined,
      website: safeWeb,
      address: d.address,
      message: d.message,
      notes: d.notes,
      category: d.category || qual.category,
      tags: Array.from(new Set([...(d.tags || []), ...qual.tags])).slice(0, 6),
      stage: 'new',
      temperature: qual.temperature,
      leadScore: qual.leadScore,
      qualificationReason: qual.qualificationReason,
      dealValueInr: Math.round(d.dealValueInr || 0),
      followUpDueAt: qual.followUpDueAt,
      followUpDone: false,
      whatsappClicks: 0,
      crmSyncStatus: 'idle',
      createdAt: now,
      updatedAt: now,
    };

    store.mutate((draft) => {
      if (!Array.isArray(draft.leads)) draft.leads = [];
      draft.leads.unshift(lead);
    });

    // Fire-and-forget auto-sync to Zoho/HubSpot if configured
    const cfg = store.read().crmIntegrations.find((i) => i.ownerId === user.id);
    if (cfg && cfg.autoSync && cfg.provider !== 'none' && cfg.webhookUrl) {
      void dispatchCrmWebhook(user.id, [lead]);
    }

    res.status(201).json({ lead });
  });

  router.patch('/leads/:id', requireAuth, (req: GrowthAuthReq, res) => {
    const user = req.currentUser!;
    const leadId = req.params.id;
    const allowedStages: LeadStage[] = ['new', 'contacted', 'qualified', 'proposal', 'won', 'lost'];

    const updated = store.mutate((draft) => {
      const idx = (draft.leads || []).findIndex((l) => l.id === leadId && l.ownerId === user.id);
      if (idx === -1) return null;
      const curr = draft.leads[idx];
      const nextStage: LeadStage = allowedStages.includes(req.body?.stage) ? req.body.stage : curr.stage;
      const next: CrmLead = {
        ...curr,
        name: typeof req.body?.name === 'string' && req.body.name.trim() ? req.body.name.trim().slice(0, 120) : curr.name,
        company: typeof req.body?.company === 'string' ? req.body.company.trim().slice(0, 120) : curr.company,
        jobTitle: typeof req.body?.jobTitle === 'string' ? req.body.jobTitle.trim().slice(0, 120) : curr.jobTitle,
        category: typeof req.body?.category === 'string' && req.body.category.trim() ? req.body.category.trim().slice(0, 40) : curr.category,
        tags: Array.isArray(req.body?.tags)
          ? req.body.tags.map((t: unknown) => String(t).trim().slice(0, 30)).filter(Boolean).slice(0, 8)
          : curr.tags,
        stage: nextStage,
        dealValueInr:
          typeof req.body?.dealValueInr === 'number' && Number.isFinite(req.body.dealValueInr)
            ? Math.max(0, Math.round(req.body.dealValueInr))
            : curr.dealValueInr,
        notes: typeof req.body?.notes === 'string' ? req.body.notes.slice(0, 1500) : curr.notes,
        followUpDueAt: typeof req.body?.followUpDueAt === 'string' ? req.body.followUpDueAt : curr.followUpDueAt,
        followUpDone: typeof req.body?.followUpDone === 'boolean' ? req.body.followUpDone : curr.followUpDone,
        updatedAt: new Date().toISOString(),
      };
      draft.leads[idx] = next;
      return next;
    });

    if (!updated) {
      res.status(404).json({ error: 'Lead not found.' });
      return;
    }
    res.json({ lead: updated });
  });

  router.post('/leads/:id/track-whatsapp', requireAuth, (req: GrowthAuthReq, res) => {
    const user = req.currentUser!;
    const leadId = req.params.id;
    const updated = store.mutate((draft) => {
      const target = (draft.leads || []).find((l) => l.id === leadId && l.ownerId === user.id);
      if (!target) return null;
      const now = new Date().toISOString();
      target.whatsappClicks = (target.whatsappClicks || 0) + 1;
      target.lastWhatsappAt = now;
      if (target.stage === 'new') target.stage = 'contacted';
      target.updatedAt = now;
      return target;
    });
    if (!updated) {
      res.status(404).json({ error: 'Lead not found.' });
      return;
    }
    res.json({ lead: updated });
  });

  router.delete('/leads/:id', requireAuth, (req: GrowthAuthReq, res) => {
    const user = req.currentUser!;
    const leadId = req.params.id;
    const removed = store.mutate((draft) => {
      const before = (draft.leads || []).length;
      draft.leads = (draft.leads || []).filter((l) => !(l.id === leadId && l.ownerId === user.id));
      return draft.leads.length < before;
    });
    if (!removed) {
      res.status(404).json({ error: 'Lead not found.' });
      return;
    }
    res.json({ ok: true });
  });

  router.get('/leads/export.csv', requireAuth, (req: GrowthAuthReq, res) => {
    const user = req.currentUser!;
    const myLeads = (store.read().leads || []).filter((l) => l.ownerId === user.id);
    const csv = leadsToCsv(myLeads);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="nesorx-leads-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.send(csv);
  });

  // AI Business Card OCR Scanner
  router.post('/leads/ai/scan-card', requireAuth, async (req: GrowthAuthReq, res) => {
    const imageDataUrl = typeof req.body?.imageDataUrl === 'string' ? req.body.imageDataUrl : '';
    const hintText = typeof req.body?.hintText === 'string' ? req.body.hintText.slice(0, 1000) : '';
    if (!imageDataUrl && !hintText) {
      res.status(400).json({ error: 'Please upload a business card photo or paste card text.' });
      return;
    }
    const result = await scanBusinessCardImage(imageDataUrl, hintText);
    res.json({ scanned: result });
  });

  // AI Contact Enrichment
  router.post('/leads/:id/ai/enrich', requireAuth, async (req: GrowthAuthReq, res) => {
    const user = req.currentUser!;
    const lead = (store.read().leads || []).find((l) => l.id === req.params.id && l.ownerId === user.id);
    if (!lead) {
      res.status(404).json({ error: 'Lead not found.' });
      return;
    }
    const enriched = await enrichLeadWithAi(lead);
    const updated = store.mutate((draft) => {
      const target = draft.leads.find((l) => l.id === lead.id && l.ownerId === user.id);
      if (!target) return null;
      target.enrichment = enriched.enrichment;
      if (enriched.category) target.category = enriched.category;
      target.tags = Array.from(new Set([...(target.tags || []), ...enriched.suggestedTags])).slice(0, 7);
      target.updatedAt = new Date().toISOString();
      return target;
    });
    res.json({ lead: updated });
  });

  // AI Lead Qualification
  router.post('/leads/:id/ai/qualify', requireAuth, async (req: GrowthAuthReq, res) => {
    const user = req.currentUser!;
    const lead = (store.read().leads || []).find((l) => l.id === req.params.id && l.ownerId === user.id);
    if (!lead) {
      res.status(404).json({ error: 'Lead not found.' });
      return;
    }
    const qual = await qualifyLeadWithAi(lead);
    const updated = store.mutate((draft) => {
      const target = draft.leads.find((l) => l.id === lead.id && l.ownerId === user.id);
      if (!target) return null;
      target.leadScore = qual.leadScore;
      target.temperature = qual.temperature;
      target.category = qual.category;
      target.qualificationReason = qual.qualificationReason;
      if (!target.followUpDueAt) target.followUpDueAt = qual.followUpDueAt;
      target.updatedAt = new Date().toISOString();
      return target;
    });
    res.json({ lead: updated });
  });

  // AI Follow-up Message Generator
  router.post('/leads/:id/ai/followup', requireAuth, async (req: GrowthAuthReq, res) => {
    const user = req.currentUser!;
    const lead = (store.read().leads || []).find((l) => l.id === req.params.id && l.ownerId === user.id);
    if (!lead) {
      res.status(404).json({ error: 'Lead not found.' });
      return;
    }
    const channel = ['whatsapp', 'email', 'sms'].includes(req.body?.channel) ? req.body.channel : 'whatsapp';
    const lang = ['en', 'hi', 'hinglish'].includes(req.body?.lang) ? req.body.lang : 'hinglish';
    const draft = await generateFollowUpWithAi(lead, user.businessName || user.fullName, channel, lang);
    res.json({ draft });
  });

  // ── 2. ZOHO / HUBSPOT / WEBHOOK INTEGRATIONS ──────────────────────────────

  router.get('/integrations/crm', requireAuth, (req: GrowthAuthReq, res) => {
    const user = req.currentUser!;
    const cfg = (store.read().crmIntegrations || []).find((i) => i.ownerId === user.id) || {
      ownerId: user.id,
      provider: 'none' as const,
      webhookUrl: '',
      autoSync: false,
      portalId: '',
      updatedAt: '',
    };
    res.json({ integration: cfg });
  });

  router.put('/integrations/crm', requireAuth, (req: GrowthAuthReq, res) => {
    const user = req.currentUser!;
    const provider = ['none', 'zoho', 'hubspot', 'webhook'].includes(req.body?.provider)
      ? req.body.provider
      : 'none';
    const webhookUrl = String(req.body?.webhookUrl || '').trim();
    if (provider !== 'none' && webhookUrl && !isSafeWebhookUrl(webhookUrl)) {
      res.status(400).json({ error: 'Webhook URL must be a valid public HTTPS endpoint (no localhost or private IPs).' });
      return;
    }
    const saved: CrmIntegrationSettings = {
      ownerId: user.id,
      provider,
      webhookUrl,
      autoSync: Boolean(req.body?.autoSync),
      portalId: String(req.body?.portalId || '').trim().slice(0, 80),
      updatedAt: new Date().toISOString(),
    };
    store.mutate((draft) => {
      if (!Array.isArray(draft.crmIntegrations)) draft.crmIntegrations = [];
      const idx = draft.crmIntegrations.findIndex((i) => i.ownerId === user.id);
      if (idx === -1) draft.crmIntegrations.push(saved);
      else draft.crmIntegrations[idx] = { ...draft.crmIntegrations[idx], ...saved };
    });
    res.json({ integration: saved });
  });

  router.post('/integrations/crm/sync', requireAuth, async (req: GrowthAuthReq, res) => {
    const user = req.currentUser!;
    const leadIds = Array.isArray(req.body?.leadIds) ? req.body.leadIds.map(String) : null;
    const myLeads = (store.read().leads || []).filter((l) => l.ownerId === user.id);
    const subset = leadIds ? myLeads.filter((l) => leadIds.includes(l.id)) : myLeads;
    if (subset.length === 0) {
      res.status(400).json({ error: 'No leads available to sync yet.' });
      return;
    }
    const result = await dispatchCrmWebhook(user.id, subset);
    if (!result.ok) {
      res.status(400).json({ error: result.statusText });
      return;
    }
    res.json({ ok: true, synced: subset.length, status: result.statusText });
  });

  // ── 3. ENTERPRISE SYSTEM (Directory, Multi-Admin RBAC, Bulk Cards, Team Templates) ──

  router.get('/admin/enterprise/overview', requireAuth, requireAdmin('cards.read'), (_req, res) => {
    const db = store.read();
    const admins = db.users
      .filter((u) => u.role === 'admin' || u.role === 'super_admin')
      .map(sanitizeUser);
    const directory = db.cards.map((c) => ({
      cardId: c.id,
      slug: c.slug,
      fullName: c.profile.fullName,
      jobTitle: c.profile.jobTitle,
      department: c.department || 'General',
      businessName: c.business.businessName,
      email: c.contact.email,
      phone: c.contact.phone,
      status: c.status,
      templateId: c.templateId,
      ownerEmail: c.ownerEmail || '',
      updatedAt: c.updatedAt,
    }));
    res.json({
      admins,
      directory,
      teamTemplates: db.teamTemplates || [],
      availablePermissions: ALL_PERMISSIONS,
      defaultAdminPermissions: ROLE_DEFAULT_PERMISSIONS.admin,
    });
  });

  router.post('/admin/enterprise/admins', requireAuth, requireAdmin('admins.invite'), (req: GrowthAuthReq, res) => {
    const actor = req.currentUser!;
    const schema = z.object({
      fullName: z.string().trim().min(2).max(120),
      email: z.string().trim().email().max(120),
      password: z.string().min(8).max(100),
      permissions: z.array(z.string()).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid admin details.' });
      return;
    }

    const emailLower = parsed.data.email.toLowerCase();
    if (emailLower === INITIAL_ADMIN_EMAIL) {
      res.status(403).json({ error: 'The primary Super Admin account cannot be modified here.' });
      return;
    }
    const validPerms = (parsed.data.permissions || ROLE_DEFAULT_PERMISSIONS.admin).filter((p): p is PermissionKey =>
      ALL_PERMISSIONS.includes(p as PermissionKey),
    );

    const existing = store.read().users.find((u) => u.email.toLowerCase() === emailLower);
    const now = new Date().toISOString();

    const saved = store.mutate((draft) => {
      if (existing) {
        const target = draft.users.find((u) => u.id === existing.id)!;
        if (target.role !== 'super_admin') {
          target.role = 'admin';
          target.permissions = validPerms;
        }
        return target;
      }
      const created: StoredUser = {
        id: `usr_adm_${crypto.randomBytes(4).toString('hex')}`,
        fullName: parsed.data.fullName,
        email: emailLower,
        role: 'admin',
        permissions: validPerms,
        status: 'active',
        emailVerified: true,
        mfaEnabled: false,
        preferredLanguage: 'en',
        authProvider: 'password',
        createdAt: now,
        passwordHash: hashPassword(parsed.data.password),
      };
      draft.users.unshift(created);
      return created;
    });

    recordAudit(actor.id, actor.role, 'enterprise.admin_added', 'user', saved.id, 'success');
    res.status(201).json({ admin: sanitizeUser(saved) });
  });

  router.patch('/admin/enterprise/admins/:id/permissions', requireAuth, requireAdmin('admins.manage'), (req: GrowthAuthReq, res) => {
    const actor = req.currentUser!;
    const targetId = req.params.id;
    const perms = Array.isArray(req.body?.permissions)
      ? req.body.permissions.filter((p: unknown): p is PermissionKey => ALL_PERMISSIONS.includes(p as PermissionKey))
      : [];

    const updated = store.mutate((draft) => {
      const target = draft.users.find((u) => u.id === targetId);
      if (!target || target.role === 'super_admin') return null;
      target.permissions = perms;
      return target;
    });

    if (!updated) {
      res.status(404).json({ error: 'Editable admin account not found (Super Admin permissions are immutable).' });
      return;
    }
    recordAudit(actor.id, actor.role, 'enterprise.admin_perms_updated', 'user', updated.id, 'success');
    res.json({ admin: sanitizeUser(updated) });
  });

  router.get('/admin/team-templates', requireAuth, requireAdmin('cards.read'), (_req, res) => {
    res.json({ templates: store.read().teamTemplates || [] });
  });

  router.post('/admin/team-templates', requireAuth, requireAdmin('cards.publish'), (req: GrowthAuthReq, res) => {
    const actor = req.currentUser!;
    const schema = z.object({
      name: z.string().trim().min(2).max(80),
      businessName: z.string().trim().min(2).max(120),
      tagline: z.string().trim().max(160).optional(),
      category: z.enum(['individual', 'shop-owner', 'restaurant', 'real-estate', 'consultant', 'startup', 'corporate', 'creator']).default('corporate'),
      templateId: z.string().min(2).max(60).default('corporate-business'),
      accentColor: z.string().regex(/^#[0-9a-fA-F]{3,8}$/).default('#4F46E5'),
      backgroundColor: z.string().regex(/^#[0-9a-fA-F]{3,8}$/).default('#0C0C0D'),
      surfaceColor: z.string().regex(/^#[0-9a-fA-F]{3,8}$/).default('#151518'),
      textColor: z.string().regex(/^#[0-9a-fA-F]{3,8}$/).default('#FFFFFF'),
      address: z.string().trim().max(240).optional(),
      businessHours: z.string().trim().max(120).optional(),
      website: z.string().trim().max(200).optional(),
      defaultAgentName: z.string().trim().max(60).optional(),
      defaultAgentGoal: z.enum(['support', 'lead_capture', 'booking', 'sales']).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid team template.' });
      return;
    }

    const tpl: TeamTemplate = {
      id: `ttpl_${crypto.randomBytes(4).toString('hex')}`,
      ...parsed.data,
      templateId: parsed.data.templateId as TeamTemplate['templateId'],
      website: parsed.data.website && validateSafeUrl(parsed.data.website) ? parsed.data.website : undefined,
      createdBy: actor.id,
      createdAt: new Date().toISOString(),
    };
    store.mutate((draft) => {
      if (!Array.isArray(draft.teamTemplates)) draft.teamTemplates = [];
      draft.teamTemplates.unshift(tpl);
    });
    res.status(201).json({ template: tpl });
  });

  router.delete('/admin/team-templates/:id', requireAuth, requireAdmin('cards.publish'), (req: GrowthAuthReq, res) => {
    const id = req.params.id;
    store.mutate((draft) => {
      draft.teamTemplates = (draft.teamTemplates || []).filter((t) => t.id !== id);
    });
    res.json({ ok: true });
  });

  // Bulk Employee Card Creation from parsed CSV rows
  router.post('/admin/cards/bulk', requireAuth, requireAdmin('cards.publish'), (req: GrowthAuthReq, res) => {
    const actor = req.currentUser!;
    const rows = Array.isArray(req.body?.rows) ? req.body.rows.slice(0, 100) : [];
    const teamTemplateId = typeof req.body?.teamTemplateId === 'string' ? req.body.teamTemplateId : '';
    const publishImmediately = req.body?.publishImmediately !== false;

    if (rows.length === 0) {
      res.status(400).json({ error: 'Provide at least one employee row to create cards.' });
      return;
    }

    const db = store.read();
    const tpl = (db.teamTemplates || []).find((t) => t.id === teamTemplateId);
    const now = new Date().toISOString();
    const created: DigitalCard[] = [];

    store.mutate((draft) => {
      const usedSlugs = new Set(draft.cards.map((c) => c.slug));
      for (const raw of rows) {
        const fullName = String(raw?.fullName || '').trim();
        if (!fullName) continue;
        const bizName = String(raw?.businessName || tpl?.businessName || 'Enterprise Team').trim();
        let slug = normalizeSlug(raw?.slug || `${fullName}-${bizName.split(' ')[0] || 'team'}`);
        if (slug.length < 3) slug = `emp-${crypto.randomBytes(3).toString('hex')}`;
        let suffix = 1;
        let candidate = slug;
        while (usedSlugs.has(candidate)) {
          candidate = `${slug}-${suffix++}`;
        }
        usedSlugs.add(candidate);

        const phone = String(raw?.phone || '').trim().slice(0, 32);
        const card: DigitalCard = {
          id: `card_bulk_${crypto.randomBytes(4).toString('hex')}`,
          ownerId: actor.id,
          ownerEmail: String(raw?.email || actor.email).trim().toLowerCase(),
          slug: candidate,
          title: `${fullName} — ${bizName}`.slice(0, 120),
          status: publishImmediately ? 'published' : 'draft',
          isPublic: publishImmediately,
          templateId: tpl?.templateId || 'corporate-business',
          language: 'bilingual',
          department: String(raw?.department || 'General').trim().slice(0, 60),
          profile: {
            fullName: fullName.slice(0, 120),
            jobTitle: String(raw?.jobTitle || 'Team Member').trim().slice(0, 120),
            bio: `${fullName} · ${String(raw?.jobTitle || 'Team Member')} at ${bizName}.`,
          },
          business: {
            businessName: bizName.slice(0, 120),
            tagline: tpl?.tagline || '',
            category: tpl?.category || 'corporate',
            address: tpl?.address || '',
            businessHours: tpl?.businessHours || 'Mon – Sat · 10:00 AM – 7:00 PM',
            businessLogo: tpl?.businessLogo || '',
          },
          contact: {
            phone,
            whatsapp: String(raw?.whatsapp || phone).trim().slice(0, 32),
            email: String(raw?.email || '').trim().slice(0, 120),
            website: tpl?.website || '',
          },
          socialLinks: [],
          sections: [],
          agentConfig: {
            enabled: true,
            agentName: tpl?.defaultAgentName || `${fullName.split(' ')[0]} Assistant`,
            goal: tpl?.defaultAgentGoal || 'lead_capture',
            tone: 'professional',
            leadCaptureEnabled: true,
          },
          theme: {
            backgroundColor: tpl?.backgroundColor || '#0C0C0D',
            surfaceColor: tpl?.surfaceColor || '#151518',
            textColor: tpl?.textColor || '#FFFFFF',
            accentColor: tpl?.accentColor || '#4F46E5',
            borderRadius: 'lg',
            buttonStyle: 'solid',
            fontScale: 'standard',
          },
          version: 1,
          versions: [],
          createdAt: now,
          updatedAt: now,
        };
        draft.cards.unshift(card);
        created.push(card);
      }
    });

    recordAudit(actor.id, actor.role, 'enterprise.bulk_cards_created', 'digital_card', `${created.length}_cards`, 'success');
    res.status(201).json({ createdCount: created.length, cards: created });
  });
}
