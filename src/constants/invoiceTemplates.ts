import type { InvoiceRecord, InvoiceSettings, InvoiceTemplateId } from '../types';

export interface InvoiceTemplateDefinition {
  id: InvoiceTemplateId;
  number: number;
  name: string;
  category: string;
  badge: string;
  description: string;
  primaryHex: string;
  secondaryHex: string;
  headerBgHex: string;
  headerTextHex: string;
  paperBgHex: string;
}

export const INVOICE_TEMPLATES: InvoiceTemplateDefinition[] = [
  {
    id: 'obsidian-executive',
    number: 1,
    name: 'Obsidian Executive',
    category: 'Executive Dark Header',
    badge: 'Recommended',
    description: 'Deep midnight monolith header with Royal Indigo accents and razor-sharp white billing table.',
    primaryHex: '#4F46E5',
    secondaryHex: '#0D9488',
    headerBgHex: '#090B12',
    headerTextHex: '#FFFFFF',
    paperBgHex: '#FFFFFF',
  },
  {
    id: 'royal-indigo-modern',
    number: 2,
    name: 'Royal Indigo Modern',
    category: 'Modern SaaS',
    badge: 'Popular',
    description: 'Indigo-to-Teal gradient hero strip with sleek soft KPI cards and crisp tabular totals.',
    primaryHex: '#4F46E5',
    secondaryHex: '#14B8A6',
    headerBgHex: '#3730A3',
    headerTextHex: '#FFFFFF',
    paperBgHex: '#FFFFFF',
  },
  {
    id: 'teal-minimalist',
    number: 3,
    name: 'Teal Minimalist',
    category: 'Clean Minimal',
    badge: 'Airy',
    description: 'Ultra-clean whitespace layout anchored by a refined Teal left edge and calm typography.',
    primaryHex: '#0D9488',
    secondaryHex: '#0F172A',
    headerBgHex: '#F0FDFA',
    headerTextHex: '#0F172A',
    paperBgHex: '#FFFFFF',
  },
  {
    id: 'emerald-gst',
    number: 4,
    name: 'Emerald GST Tax',
    category: 'GST / Indian Tax',
    badge: 'GST Ready',
    description: 'Structured Indian Tax Invoice with HSN/SAC column, CGST/SGST split, and Emerald totals box.',
    primaryHex: '#059669',
    secondaryHex: '#064E3B',
    headerBgHex: '#ECFDF5',
    headerTextHex: '#064E3B',
    paperBgHex: '#FFFFFF',
  },
  {
    id: 'classic-ledger',
    number: 5,
    name: 'Classic Corporate Ledger',
    category: 'Formal Corporate',
    badge: 'Classic',
    description: 'Authoritative double-ruled Navy corporate letterhead with bordered ledger grid and signature line.',
    primaryHex: '#1E3A8A',
    secondaryHex: '#334155',
    headerBgHex: '#FFFFFF',
    headerTextHex: '#1E3A8A',
    paperBgHex: '#FFFFFF',
  },
  {
    id: 'luxury-gold',
    number: 6,
    name: 'Luxury Gold Atelier',
    category: 'VIP / Premium',
    badge: 'Luxury',
    description: 'Velvet obsidian header paired with brushed champagne gold rules for VIP & Premium subscriptions.',
    primaryHex: '#B45309',
    secondaryHex: '#D4AF37',
    headerBgHex: '#0B0A09',
    headerTextHex: '#FAF7F2',
    paperBgHex: '#FFFDF8',
  },
  {
    id: 'midnight-split',
    number: 7,
    name: 'Midnight Split Header',
    category: 'Two-Column',
    badge: 'Bold',
    description: 'Asymmetric dark slate sidebar summary paired with a clean bright line-items workspace.',
    primaryHex: '#2563EB',
    secondaryHex: '#0F172A',
    headerBgHex: '#0F172A',
    headerTextHex: '#FFFFFF',
    paperBgHex: '#FFFFFF',
  },
  {
    id: 'swiss-grid',
    number: 8,
    name: 'Swiss Clean Grid',
    category: 'Architectural',
    badge: 'Sharp',
    description: 'High-contrast architectural hairline grid with bold uppercase labels and monospaced invoice numbers.',
    primaryHex: '#111827',
    secondaryHex: '#4F46E5',
    headerBgHex: '#FFFFFF',
    headerTextHex: '#111827',
    paperBgHex: '#FFFFFF',
  },
  {
    id: 'gradient-saas',
    number: 9,
    name: 'Gradient Tech SaaS',
    category: 'Digital First',
    badge: 'Fresh',
    description: 'Soft sky-indigo wash banner with rounded meta pills, vibrant total card, and clean footer.',
    primaryHex: '#6366F1',
    secondaryHex: '#0EA5E9',
    headerBgHex: '#EEF2FF',
    headerTextHex: '#1E1B4B',
    paperBgHex: '#FFFFFF',
  },
  {
    id: 'warm-editorial',
    number: 10,
    name: 'Warm Paper Editorial',
    category: 'Boutique Studio',
    badge: 'Elegant',
    description: 'Warm ivory stationery paper with refined espresso ink, copper accent hairlines, and thank-you note.',
    primaryHex: '#9A3412',
    secondaryHex: '#292524',
    headerBgHex: '#FAF7F2',
    headerTextHex: '#1C1917',
    paperBgHex: '#FFFDF9',
  },
];

export const INVOICE_TEMPLATE_MAP: Record<InvoiceTemplateId, InvoiceTemplateDefinition> =
  Object.fromEntries(INVOICE_TEMPLATES.map((t) => [t.id, t])) as Record<
    InvoiceTemplateId,
    InvoiceTemplateDefinition
  >;

export const DEFAULT_INVOICE_SETTINGS: InvoiceSettings = {
  defaultTemplateId: 'obsidian-executive',
  invoicePrefix: 'NX-INV',
  companyLegalName: 'NesorX AI (NESORX Connect Card)',
  companyAddress: 'D-245 Karampura, New Delhi, India',
  companyEmail: 'nesorx@zohomail.in',
  companyPhone: '+91 73035 87948',
  gstin: '',
  taxEnabled: false,
  taxRatePercent: 18,
  bankOrUpiInfo: 'WhatsApp & UPI Billing Desk · +91 73035 87948',
  footerNote: 'Thank you for choosing NESORX Connect Card! Your digital identity is live and ready to share.',
  termsNote: 'This is a computer-generated invoice issued automatically upon payment confirmation. No physical signature required.',
  autoGenerateOnActivation: true,
};

export const SAMPLE_PREVIEW_INVOICE: InvoiceRecord = {
  id: 'inv_sample_preview',
  invoiceNumber: 'NX-INV-2026-0042',
  customerId: 'usr_sample',
  customerName: 'Aarav Sharma',
  customerEmail: 'aarav.sharma@example.com',
  customerPhone: '+91 98765 43210',
  customerBusiness: 'Apex Realty & Design Studio',
  customerAddress: 'Connaught Place, New Delhi 110001',
  customerGstin: '07ABCDE1234F1Z5',
  sourceType: 'subscription',
  planId: 'pro',
  billingCycle: 'monthly',
  items: [
    {
      description: 'NESORX Pro Subscription (Monthly)',
      subtext: '3 Digital Cards · 15 Templates · AI Sales Agent & Lead Capture',
      hsnSac: '998314',
      qty: 1,
      unitPriceMinor: 99900,
      totalMinor: 99900,
    },
    {
      description: 'Smart Metal NFC Card Add-on',
      subtext: 'Laser-engraved matte black NFC + QR card',
      hsnSac: '852352',
      qty: 1,
      unitPriceMinor: 149900,
      totalMinor: 149900,
    },
  ],
  subtotalMinor: 249800,
  discountMinor: 0,
  taxRatePercent: 0,
  taxAmountMinor: 0,
  totalMinor: 249800,
  currency: 'INR',
  status: 'paid',
  paymentMethod: 'whatsapp',
  paymentRef: 'WA-PAY-982341',
  issuedAt: '2026-12-22T10:30:00.000Z',
  dueAt: '2026-12-22T10:30:00.000Z',
  paidAt: '2026-12-22T10:30:00.000Z',
  notes: 'WhatsApp payment confirmed and subscription activated instantly.',
  createdBy: 'nesorx.ai@gmail.com',
  updatedAt: '2026-12-22T10:30:00.000Z',
};

export function getInvoiceTemplate(id?: string): InvoiceTemplateDefinition {
  if (id && id in INVOICE_TEMPLATE_MAP) {
    return INVOICE_TEMPLATE_MAP[id as InvoiceTemplateId];
  }
  return INVOICE_TEMPLATE_MAP['obsidian-executive'];
}
