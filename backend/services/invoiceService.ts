import crypto from 'node:crypto';
import type {
  InvoiceLineItem,
  InvoiceRecord,
  InvoiceSettings,
  InvoiceTemplateId,
  OrderRecord,
  PaymentRecord,
  PlanId,
  UpgradeRequest,
} from '../../src/types';
import { DEFAULT_INVOICE_SETTINGS } from '../../src/constants/invoiceTemplates';
import { SUBSCRIPTION_PLANS } from '../../src/constants/plans';
import {
  calculateInclusiveTaxTotals,
  formatInvoiceNumber,
  isValidInvoiceTemplateId,
} from '../../src/utils/invoiceLogic';
import type { StoreDatabase } from '../repositories/store';

export function ensureInvoiceState(draft: StoreDatabase): InvoiceSettings {
  if (!Array.isArray(draft.invoices)) {
    draft.invoices = [];
  }
  if (!draft.invoiceSettings || typeof draft.invoiceSettings !== 'object') {
    draft.invoiceSettings = { ...DEFAULT_INVOICE_SETTINGS };
  }
  if (!isValidInvoiceTemplateId(draft.invoiceSettings.defaultTemplateId)) {
    draft.invoiceSettings.defaultTemplateId = DEFAULT_INVOICE_SETTINGS.defaultTemplateId;
  }
  return draft.invoiceSettings;
}

function nextInvoiceNumber(draft: StoreDatabase, settings: InvoiceSettings, issuedIso: string): string {
  const year = new Date(issuedIso).getFullYear();
  let maxSeq = 0;
  for (const inv of draft.invoices) {
    const match = inv.invoiceNumber.match(/-(\d{4})-(\d+)$/);
    if (match && Number(match[1]) === year) {
      maxSeq = Math.max(maxSeq, Number(match[2]) || 0);
    }
  }
  return formatInvoiceNumber(settings.invoicePrefix, maxSeq + 1, issuedIso);
}

function planLabel(planId?: PlanId): string {
  const found = SUBSCRIPTION_PLANS.find((p) => p.id === planId);
  return found ? `NESORX ${found.name} Subscription` : 'NESORX Subscription Plan';
}

function planSubtext(planId?: PlanId, cycle?: string): string {
  if (planId === 'pro') return `Digital Business Cards · 15 Templates · AI Sales Agent (${cycle || 'monthly'})`;
  if (planId === 'business') return `10 Digital Cards · 24 Templates · Custom AI Rules & No Branding (${cycle || 'monthly'})`;
  if (planId === 'premium') return `Unlimited Cards · All 30 Luxury Templates · Autonomous VIP AI Agent (${cycle || 'monthly'})`;
  return `Digital Business Card Plan (${cycle || 'monthly'})`;
}

/**
 * Idempotently auto-creates an invoice for a verified payment record.
 * Never duplicates if an invoice already exists for paymentId / upgradeRequestId / orderId.
 */
export function ensureInvoiceForPayment(
  draft: StoreDatabase,
  payment: PaymentRecord,
  options: { createdBy?: string; notifyCustomer?: boolean } = {},
): InvoiceRecord | null {
  if (payment.status !== 'verified') return null;
  const settings = ensureInvoiceState(draft);
  if (options.notifyCustomer !== false && settings.autoGenerateOnActivation === false) {
    return null;
  }

  const existing = draft.invoices.find(
    (inv) =>
      inv.paymentId === payment.id ||
      (payment.targetType === 'subscription' && payment.targetId && inv.upgradeRequestId === payment.targetId) ||
      (payment.targetType === 'order' && payment.targetId && inv.orderId === payment.targetId),
  );
  if (existing) return existing;

  const customer = draft.users.find((u) => u.id === payment.customerId);
  const now = payment.updatedAt || payment.createdAt || new Date().toISOString();
  const isOrder = payment.targetType === 'order';
  const order = isOrder ? draft.orders.find((o) => o.id === payment.targetId) : undefined;
  const upgrade = !isOrder
    ? draft.upgradeRequests.find(
        (u) =>
          u.id === payment.targetId ||
          (Boolean(payment.upiReference) && u.paymentRef === payment.upiReference),
      )
    : undefined;

  const tax = calculateInclusiveTaxTotals(
    payment.amountMinor,
    settings.taxEnabled,
    settings.taxRatePercent,
  );

  const items: InvoiceLineItem[] = isOrder && order
    ? [
        {
          description: order.productName,
          subtext: `Smart NFC / Printed Card Order (${order.id})`,
          hsnSac: '852352',
          qty: Math.max(1, order.quantity || 1),
          unitPriceMinor: Math.round(tax.subtotalMinor / Math.max(1, order.quantity || 1)),
          totalMinor: tax.subtotalMinor,
        },
      ]
    : [
        {
          description: `${planLabel(payment.planId)} (${payment.billingCycle === 'yearly' ? 'Yearly' : 'Monthly'})`,
          subtext: planSubtext(payment.planId, payment.billingCycle),
          hsnSac: '998314',
          qty: 1,
          unitPriceMinor: tax.subtotalMinor,
          totalMinor: tax.subtotalMinor,
        },
      ];

  const invoiceNumber = nextInvoiceNumber(draft, settings, now);
  const invoice: InvoiceRecord = {
    id: `inv_${crypto.randomUUID().slice(0, 10)}`,
    invoiceNumber,
    paymentId: payment.id,
    upgradeRequestId: upgrade?.id || (!isOrder && payment.targetId?.startsWith('upg') ? payment.targetId : undefined),
    orderId: order?.id || (isOrder ? payment.targetId : undefined),
    customerId: customer?.id || payment.customerId,
    customerName: customer?.fullName || upgrade?.name || payment.customerName || 'Customer',
    customerEmail: customer?.email || upgrade?.email || '',
    customerPhone: customer?.phone || upgrade?.phone || '',
    customerBusiness: customer?.businessName || '',
    customerAddress: order?.shippingAddress || '',
    sourceType: isOrder ? 'order' : 'subscription',
    planId: payment.planId,
    billingCycle: payment.billingCycle,
    items,
    subtotalMinor: tax.subtotalMinor,
    discountMinor: 0,
    taxRatePercent: tax.taxRatePercent,
    taxAmountMinor: tax.taxAmountMinor,
    totalMinor: tax.totalMinor,
    currency: 'INR',
    status: 'paid',
    paymentMethod: payment.method === 'whatsapp' ? 'whatsapp' : 'manual_upi',
    paymentRef: payment.upiReference || payment.id,
    templateId: settings.defaultTemplateId,
    issuedAt: now,
    dueAt: now,
    paidAt: now,
    notes: payment.reviewerNote || (payment.method === 'whatsapp'
      ? 'WhatsApp payment confirmed and subscription activated automatically.'
      : 'Payment verified and invoice generated automatically.'),
    createdBy: options.createdBy || 'system-auto',
    updatedAt: now,
  };

  draft.invoices.unshift(invoice);

  if (options.notifyCustomer !== false && invoice.customerId) {
    draft.notifications.unshift({
      id: `ntf_${crypto.randomUUID().slice(0, 8)}`,
      userId: invoice.customerId,
      category: 'payment',
      title: `Invoice ${invoiceNumber} Ready`,
      message: `Your official invoice for ${items[0].description} is ready to view, print, or download as PDF.`,
      read: false,
      link: '/dashboard/payments',
      createdAt: now,
    });
  }

  return invoice;
}

/** Ensures an activated upgrade request has an invoice even if restored before payment row existed. */
export function ensureInvoiceForUpgrade(
  draft: StoreDatabase,
  upgrade: UpgradeRequest,
  createdBy = 'system-auto',
): InvoiceRecord | null {
  if (upgrade.status !== 'activated') return null;
  const settings = ensureInvoiceState(draft);
  const existing = draft.invoices.find(
    (inv) =>
      inv.upgradeRequestId === upgrade.id ||
      (Boolean(upgrade.paymentRef) && inv.paymentRef === upgrade.paymentRef),
  );
  if (existing) return existing;

  const emailLower = upgrade.email.toLowerCase();
  const customer = draft.users.find(
    (u) => (upgrade.customerId && u.id === upgrade.customerId) || u.email.toLowerCase() === emailLower,
  );
  const linkedPayment = draft.payments.find(
    (p) => p.targetType === 'subscription' && p.targetId === upgrade.id,
  );
  if (linkedPayment && linkedPayment.status === 'verified') {
    return ensureInvoiceForPayment(draft, linkedPayment, { createdBy, notifyCustomer: false });
  }

  const now = upgrade.updatedAt || upgrade.createdAt || new Date().toISOString();
  const amountMinor = Math.max(0, Math.round((Number(upgrade.amountInr) || 0) * 100));
  const tax = calculateInclusiveTaxTotals(amountMinor, settings.taxEnabled, settings.taxRatePercent);
  const invoiceNumber = nextInvoiceNumber(draft, settings, now);

  const invoice: InvoiceRecord = {
    id: `inv_${crypto.randomUUID().slice(0, 10)}`,
    invoiceNumber,
    upgradeRequestId: upgrade.id,
    customerId: customer?.id || upgrade.customerId || `ext_${emailLower}`,
    customerName: customer?.fullName || upgrade.name || 'Customer',
    customerEmail: customer?.email || upgrade.email,
    customerPhone: customer?.phone || upgrade.phone || '',
    customerBusiness: customer?.businessName || '',
    sourceType: 'subscription',
    planId: upgrade.planId,
    billingCycle: upgrade.billingCycle,
    items: [
      {
        description: `${planLabel(upgrade.planId)} (${upgrade.billingCycle === 'yearly' ? 'Yearly' : 'Monthly'})`,
        subtext: planSubtext(upgrade.planId, upgrade.billingCycle),
        hsnSac: '998314',
        qty: 1,
        unitPriceMinor: tax.subtotalMinor,
        totalMinor: tax.subtotalMinor,
      },
    ],
    subtotalMinor: tax.subtotalMinor,
    discountMinor: 0,
    taxRatePercent: tax.taxRatePercent,
    taxAmountMinor: tax.taxAmountMinor,
    totalMinor: tax.totalMinor,
    currency: 'INR',
    status: 'paid',
    paymentMethod: 'whatsapp',
    paymentRef: upgrade.paymentRef || `WA-${upgrade.id}`,
    templateId: settings.defaultTemplateId,
    issuedAt: now,
    dueAt: now,
    paidAt: now,
    notes: upgrade.adminNote || 'WhatsApp payment confirmed and subscription activated.',
    createdBy,
    updatedAt: now,
  };
  draft.invoices.unshift(invoice);
  return invoice;
}

/** Ensures a verified order has an invoice. */
export function ensureInvoiceForOrder(
  draft: StoreDatabase,
  order: OrderRecord,
  createdBy = 'system-auto',
): InvoiceRecord | null {
  if (order.paymentStatus !== 'verified') return null;
  const settings = ensureInvoiceState(draft);
  const existing = draft.invoices.find((inv) => inv.orderId === order.id);
  if (existing) return existing;

  const customer = draft.users.find((u) => u.id === order.customerId);
  const now = order.updatedAt || order.createdAt || new Date().toISOString();
  const tax = calculateInclusiveTaxTotals(
    order.totalPriceMinor,
    settings.taxEnabled,
    settings.taxRatePercent,
  );
  const qty = Math.max(1, order.quantity || 1);
  const invoiceNumber = nextInvoiceNumber(draft, settings, now);

  const invoice: InvoiceRecord = {
    id: `inv_${crypto.randomUUID().slice(0, 10)}`,
    invoiceNumber,
    orderId: order.id,
    customerId: order.customerId,
    customerName: customer?.fullName || order.customerName || 'Customer',
    customerEmail: customer?.email || '',
    customerPhone: customer?.phone || '',
    customerBusiness: customer?.businessName || '',
    customerAddress: order.shippingAddress || '',
    sourceType: 'order',
    items: [
      {
        description: order.productName,
        subtext: `Smart NFC / Printed Card Order (${order.id})`,
        hsnSac: '852352',
        qty,
        unitPriceMinor: Math.round(tax.subtotalMinor / qty),
        totalMinor: tax.subtotalMinor,
      },
    ],
    subtotalMinor: tax.subtotalMinor,
    discountMinor: 0,
    taxRatePercent: tax.taxRatePercent,
    taxAmountMinor: tax.taxAmountMinor,
    totalMinor: tax.totalMinor,
    currency: 'INR',
    status: 'paid',
    paymentMethod: 'manual_upi',
    paymentRef: `ORD-${order.id}`,
    templateId: settings.defaultTemplateId,
    issuedAt: now,
    dueAt: now,
    paidAt: now,
    notes: order.notes || 'Order payment verified.',
    createdBy,
    updatedAt: now,
  };
  draft.invoices.unshift(invoice);
  return invoice;
}

/** Backfills missing invoices for all existing verified payments, activated upgrades, and verified orders. */
export function backfillMissingInvoices(draft: StoreDatabase): number {
  ensureInvoiceState(draft);
  let created = 0;

  for (const pay of draft.payments) {
    if (pay.status === 'verified') {
      const before = draft.invoices.length;
      ensureInvoiceForPayment(draft, pay, { createdBy: 'system-backfill', notifyCustomer: false });
      if (draft.invoices.length > before) created += 1;
    }
  }
  for (const upg of draft.upgradeRequests) {
    if (upg.status === 'activated') {
      const before = draft.invoices.length;
      ensureInvoiceForUpgrade(draft, upg, 'system-backfill');
      if (draft.invoices.length > before) created += 1;
    }
  }
  for (const ord of draft.orders) {
    if (ord.paymentStatus === 'verified') {
      const before = draft.invoices.length;
      ensureInvoiceForOrder(draft, ord, 'system-backfill');
      if (draft.invoices.length > before) created += 1;
    }
  }
  return created;
}

export function applyTemplateToAllInvoices(
  draft: StoreDatabase,
  templateId: InvoiceTemplateId,
): number {
  ensureInvoiceState(draft);
  let count = 0;
  for (const inv of draft.invoices) {
    if (inv.templateId !== templateId) {
      inv.templateId = templateId;
      inv.updatedAt = new Date().toISOString();
      count += 1;
    }
  }
  return count;
}
