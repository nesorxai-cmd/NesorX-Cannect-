import crypto from 'node:crypto';
import type { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { store, type StoredUser } from '../repositories/store';
import {
  applyTemplateToAllInvoices,
  backfillMissingInvoices,
  ensureInvoiceState,
} from '../services/invoiceService';
import { INVOICE_TEMPLATES } from '../../src/constants/invoiceTemplates';
import {
  calculateInvoiceTotals,
  formatInvoiceNumber,
  isValidInvoiceTemplateId,
} from '../../src/utils/invoiceLogic';
import type { InvoiceRecord, PermissionKey, UserRole } from '../../src/types';

interface InvoiceAuthReq extends Request {
  currentUser?: StoredUser;
}

export function registerInvoiceRoutes(
  router: Router,
  deps: {
    requireAuth: (req: InvoiceAuthReq, res: Response, next: NextFunction) => void;
    requireAdmin: (perm?: PermissionKey) => (req: InvoiceAuthReq, res: Response, next: NextFunction) => void;
    recordAudit: (
      actorId: string,
      actorRole: UserRole,
      action: string,
      resourceType: string,
      resourceId: string,
      outcome?: 'success' | 'denied' | 'error',
    ) => void;
  },
) {
  const { requireAuth, requireAdmin, recordAudit } = deps;

  // Public template catalog & active branding defaults (no private customer data)
  router.get('/public/invoice-settings', (_req, res) => {
    const db = store.read();
    const settings = db.invoiceSettings || ensureInvoiceState(db);
    res.json({
      settings,
      templates: INVOICE_TEMPLATES,
    });
  });

  // Customer: list all invoices belonging to the signed-in customer (auto-backfills missing ones)
  router.get('/invoices/me', requireAuth, (req: InvoiceAuthReq, res) => {
    const user = req.currentUser!;
    const emailLower = user.email.toLowerCase();

    store.mutate((draft) => {
      backfillMissingInvoices(draft);
    });

    const db = store.read();
    const invoices = (db.invoices || [])
      .filter(
        (inv) =>
          inv.customerId === user.id ||
          (Boolean(inv.customerEmail) && inv.customerEmail.toLowerCase() === emailLower),
      )
      .sort((a, b) => (Date.parse(b.issuedAt) || 0) - (Date.parse(a.issuedAt) || 0));

    res.json({
      invoices,
      settings: db.invoiceSettings,
    });
  });

  // Admin: list all invoices across the platform + active template settings (auto-backfills missing ones)
  router.get('/admin/invoices', requireAuth, requireAdmin('payments.read'), (_req, res) => {
    const backfilled = store.mutate((draft) => backfillMissingInvoices(draft));
    const db = store.read();
    const invoices = [...(db.invoices || [])].sort(
      (a, b) => (Date.parse(b.issuedAt) || 0) - (Date.parse(a.issuedAt) || 0),
    );
    res.json({
      invoices,
      settings: db.invoiceSettings,
      templates: INVOICE_TEMPLATES,
      backfilled,
    });
  });

  // Admin: confirm & save default invoice design + automation/tax settings (optionally apply to all existing)
  router.put('/admin/invoice-settings', requireAuth, requireAdmin('settings.manage'), (req: InvoiceAuthReq, res) => {
    const schema = z.object({
      defaultTemplateId: z.string().optional(),
      invoicePrefix: z.string().trim().min(2).max(16).optional(),
      companyLegalName: z.string().trim().min(2).max(160).optional(),
      companyAddress: z.string().trim().min(4).max(300).optional(),
      companyEmail: z.string().trim().email().max(120).optional(),
      companyPhone: z.string().trim().min(6).max(32).optional(),
      gstin: z.string().trim().max(32).optional(),
      taxEnabled: z.boolean().optional(),
      taxRatePercent: z.number().min(0).max(50).optional(),
      bankOrUpiInfo: z.string().trim().max(240).optional(),
      footerNote: z.string().trim().max(300).optional(),
      termsNote: z.string().trim().max(400).optional(),
      autoGenerateOnActivation: z.boolean().optional(),
      applyToExisting: z.boolean().optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid invoice settings.' });
      return;
    }

    if (parsed.data.defaultTemplateId && !isValidInvoiceTemplateId(parsed.data.defaultTemplateId)) {
      res.status(400).json({ error: 'Selected invoice template does not exist.' });
      return;
    }

    let appliedCount = 0;
    const updated = store.mutate((draft) => {
      const s = ensureInvoiceState(draft);
      if (parsed.data.defaultTemplateId && isValidInvoiceTemplateId(parsed.data.defaultTemplateId)) {
        s.defaultTemplateId = parsed.data.defaultTemplateId;
      }
      if (parsed.data.invoicePrefix !== undefined) {
        s.invoicePrefix = parsed.data.invoicePrefix.toUpperCase().replace(/[^A-Z0-9-]/g, '') || 'NX-INV';
      }
      if (parsed.data.companyLegalName !== undefined) s.companyLegalName = parsed.data.companyLegalName;
      if (parsed.data.companyAddress !== undefined) s.companyAddress = parsed.data.companyAddress;
      if (parsed.data.companyEmail !== undefined) s.companyEmail = parsed.data.companyEmail;
      if (parsed.data.companyPhone !== undefined) s.companyPhone = parsed.data.companyPhone;
      if (parsed.data.gstin !== undefined) s.gstin = parsed.data.gstin;
      if (parsed.data.taxEnabled !== undefined) s.taxEnabled = parsed.data.taxEnabled;
      if (parsed.data.taxRatePercent !== undefined) s.taxRatePercent = parsed.data.taxRatePercent;
      if (parsed.data.bankOrUpiInfo !== undefined) s.bankOrUpiInfo = parsed.data.bankOrUpiInfo;
      if (parsed.data.footerNote !== undefined) s.footerNote = parsed.data.footerNote;
      if (parsed.data.termsNote !== undefined) s.termsNote = parsed.data.termsNote;
      if (parsed.data.autoGenerateOnActivation !== undefined) {
        s.autoGenerateOnActivation = parsed.data.autoGenerateOnActivation;
      }

      if (parsed.data.applyToExisting !== false && parsed.data.defaultTemplateId && isValidInvoiceTemplateId(parsed.data.defaultTemplateId)) {
        appliedCount = applyTemplateToAllInvoices(draft, parsed.data.defaultTemplateId);
      }
      return { ...s };
    });

    recordAudit(req.currentUser!.id, req.currentUser!.role, 'invoice_settings.updated', 'invoice_settings', updated.defaultTemplateId, 'success');
    res.json({ settings: updated, appliedCount });
  });

  // Admin: manually issue a custom invoice for a customer
  router.post('/admin/invoices/generate', requireAuth, requireAdmin('payments.verify'), (req: InvoiceAuthReq, res) => {
    const schema = z.object({
      customerEmail: z.string().trim().email().max(120),
      customerName: z.string().trim().min(2).max(120),
      customerPhone: z.string().trim().max(32).optional(),
      customerBusiness: z.string().trim().max(120).optional(),
      customerAddress: z.string().trim().max(300).optional(),
      customerGstin: z.string().trim().max(32).optional(),
      itemDescription: z.string().trim().min(2).max(180),
      itemSubtext: z.string().trim().max(240).optional(),
      qty: z.number().int().min(1).max(1000).default(1),
      unitPriceInr: z.number().min(0).max(10000000),
      discountInr: z.number().min(0).max(10000000).optional(),
      paymentMethod: z.enum(['whatsapp', 'manual_upi', 'bank_transfer']).default('whatsapp'),
      paymentRef: z.string().trim().max(80).optional(),
      notes: z.string().trim().max(400).optional(),
      templateId: z.string().optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid invoice details.' });
      return;
    }

    const now = new Date().toISOString();
    const invoice = store.mutate((draft) => {
      const settings = ensureInvoiceState(draft);
      const emailLower = parsed.data.customerEmail.toLowerCase();
      const customer = draft.users.find((u) => u.email.toLowerCase() === emailLower);
      const unitPriceMinor = Math.round(parsed.data.unitPriceInr * 100);
      const itemTotalMinor = unitPriceMinor * parsed.data.qty;
      const items = [
        {
          description: parsed.data.itemDescription,
          subtext: parsed.data.itemSubtext,
          hsnSac: '998314',
          qty: parsed.data.qty,
          unitPriceMinor,
          totalMinor: itemTotalMinor,
        },
      ];
      const discountMinor = Math.round((parsed.data.discountInr || 0) * 100);
      const totals = calculateInvoiceTotals(items, settings.taxEnabled, settings.taxRatePercent, discountMinor);

      const year = new Date(now).getFullYear();
      let maxSeq = 0;
      for (const inv of draft.invoices) {
        const match = inv.invoiceNumber.match(/-(\d{4})-(\d+)$/);
        if (match && Number(match[1]) === year) {
          maxSeq = Math.max(maxSeq, Number(match[2]) || 0);
        }
      }
      const invoiceNumber = formatInvoiceNumber(settings.invoicePrefix, maxSeq + 1, now);
      const chosenTemplate =
        parsed.data.templateId && isValidInvoiceTemplateId(parsed.data.templateId)
          ? parsed.data.templateId
          : settings.defaultTemplateId;

      const created: InvoiceRecord = {
        id: `inv_${crypto.randomUUID().slice(0, 10)}`,
        invoiceNumber,
        customerId: customer?.id || `ext_${emailLower}`,
        customerName: parsed.data.customerName,
        customerEmail: parsed.data.customerEmail,
        customerPhone: parsed.data.customerPhone || customer?.phone || '',
        customerBusiness: parsed.data.customerBusiness || customer?.businessName || '',
        customerAddress: parsed.data.customerAddress || '',
        customerGstin: parsed.data.customerGstin || '',
        sourceType: 'subscription',
        items,
        subtotalMinor: totals.subtotalMinor,
        discountMinor: totals.discountMinor,
        taxRatePercent: totals.taxRatePercent,
        taxAmountMinor: totals.taxAmountMinor,
        totalMinor: totals.totalMinor,
        currency: 'INR',
        status: 'paid',
        paymentMethod: parsed.data.paymentMethod,
        paymentRef: parsed.data.paymentRef || `MAN-${invoiceNumber}`,
        templateId: chosenTemplate,
        issuedAt: now,
        dueAt: now,
        paidAt: now,
        notes: parsed.data.notes || 'Official invoice issued by NesorX AI Billing Desk.',
        createdBy: req.currentUser!.email,
        updatedAt: now,
      };
      draft.invoices.unshift(created);

      if (customer) {
        draft.notifications.unshift({
          id: `ntf_${crypto.randomUUID().slice(0, 8)}`,
          userId: customer.id,
          category: 'payment',
          title: `Invoice ${invoiceNumber} Ready`,
          message: `A new official invoice (${invoiceNumber}) is available to view, print, or download as PDF.`,
          read: false,
          link: '/dashboard/payments',
          createdAt: now,
        });
      }
      return created;
    });

    recordAudit(req.currentUser!.id, req.currentUser!.role, 'invoice.created_manual', 'invoice', invoice.id, 'success');
    res.status(201).json({ invoice });
  });
}
