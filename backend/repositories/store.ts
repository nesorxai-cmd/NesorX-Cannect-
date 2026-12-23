import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  AuditLogEntry,
  CardMessage,
  CrmIntegrationSettings,
  CrmLead,
  DigitalCard,
  InvoiceRecord,
  InvoiceSettings,
  NotificationItem,
  OrderRecord,
  PaymentRecord,
  ProductItem,
  SubscriptionRecord,
  SupportTicket,
  TeamTemplate,
  UpgradeRequest,
  UserAccount,
} from '../../src/types';
import { DEFAULT_INVOICE_SETTINGS } from '../../src/constants/invoiceTemplates';

export interface StoredUser extends UserAccount {
  passwordHash: string;
}

export interface PlatformSettings {
  platformName: string;
  companyName: string;
  supportEmail: string;
  supportWhatsApp: string;
  location: string;
  upiDisplayId: string;
  upiAccountName: string;
  maintenanceMode: boolean;
  defaultTrialDays: number;
}

export interface StoreDatabase {
  users: StoredUser[];
  cards: DigitalCard[];
  products: ProductItem[];
  orders: OrderRecord[];
  subscriptions: SubscriptionRecord[];
  payments: PaymentRecord[];
  notifications: NotificationItem[];
  supportTickets: SupportTicket[];
  auditLogs: AuditLogEntry[];
  contactInquiries: Array<{
    id: string;
    name: string;
    email: string;
    phone?: string;
    message: string;
    createdAt: string;
  }>;
  cardMessages: CardMessage[];
  upgradeRequests: UpgradeRequest[];
  leads: CrmLead[];
  teamTemplates: TeamTemplate[];
  crmIntegrations: CrmIntegrationSettings[];
  invoices: InvoiceRecord[];
  invoiceSettings: InvoiceSettings;
  idempotencyKeys: string[];
  settings: PlatformSettings;
}

export const DEFAULT_NFC_PRODUCTS: ProductItem[] = [
  {
    id: 'prod_nfc_whatsapp',
    sku: 'NX-NFC-WA',
    name: 'NFC WhatsApp Direct Card',
    category: 'nfc',
    purchaseType: 'one_time',
    priceMinor: 129900,
    currency: 'INR',
    description: 'One tap opens a pre-filled WhatsApp chat directly with your business number. Includes dynamic QR fallback.',
    imageUrl: '/assets/images/product_nfc_smart_card_1797510421636.jpg',
    stockAvailable: null,
    stockReserved: 0,
    active: true,
  },
  {
    id: 'prod_nfc_google_review',
    sku: 'NX-NFC-REV',
    name: 'Google Review NFC Card & Stand',
    category: 'stand',
    purchaseType: 'one_time',
    priceMinor: 119900,
    currency: 'INR',
    description: 'Smart counter card that opens your Google 5-star review link instantly on tap or scan. Built for clinics, cafes & shops.',
    imageUrl: '/assets/images/product_printed_card_1797510422197.jpg',
    stockAvailable: null,
    stockReserved: 0,
    active: true,
  },
  {
    id: 'prod_nfc_payment',
    sku: 'NX-NFC-PAY',
    name: 'NFC Payment Redirection Card',
    category: 'nfc',
    purchaseType: 'one_time',
    priceMinor: 159900,
    currency: 'INR',
    description: 'Tap to redirect customers straight to your UPI / Razorpay / payment gateway landing page cleanly and securely.',
    imageUrl: '/assets/images/product_nfc_smart_card_1797510421636.jpg',
    stockAvailable: null,
    stockReserved: 0,
    active: true,
  },
  {
    id: 'prod_nfc_catalogue',
    sku: 'NX-NFC-CAT',
    name: 'NFC Product Catalogue Card',
    category: 'nfc',
    purchaseType: 'one_time',
    priceMinor: 149900,
    currency: 'INR',
    description: 'Share your entire photo gallery, services, and prices with one tap — ideal for showrooms, wholesalers & sales reps.',
    imageUrl: '/assets/images/product_printed_card_1797510422197.jpg',
    stockAvailable: null,
    stockReserved: 0,
    active: true,
  },
  {
    id: 'prod_nfc_appointment',
    sku: 'NX-NFC-APT',
    name: 'NFC Appointment Booking Card',
    category: 'nfc',
    purchaseType: 'one_time',
    priceMinor: 139900,
    currency: 'INR',
    description: 'Redirects directly to your Calendly, Cal.com, or salon/clinic booking flow on a single phone tap.',
    imageUrl: '/assets/images/product_nfc_smart_card_1797510421636.jpg',
    stockAvailable: null,
    stockReserved: 0,
    active: true,
  },
  {
    id: 'prod_nfc_menu',
    sku: 'NX-NFC-MENU',
    name: 'NFC Restaurant Menu Table Stand',
    category: 'stand',
    purchaseType: 'one_time',
    priceMinor: 169900,
    currency: 'INR',
    description: 'Waterproof acrylic & smart NFC table stand opening your live bilingual digital menu with WhatsApp ordering.',
    imageUrl: '/assets/images/product_printed_card_1797510422197.jpg',
    stockAvailable: null,
    stockReserved: 0,
    active: true,
  },
  {
    id: 'prod_nfc_wooden',
    sku: 'NX-WOD-01',
    name: 'Eco Wooden NFC Business Card',
    category: 'wooden',
    purchaseType: 'one_time',
    priceMinor: 189900,
    currency: 'INR',
    description: 'Laser-engraved walnut & bamboo sustainable NFC smart card with high-contrast QR code on the reverse side.',
    imageUrl: '/assets/images/product_metal_edition_1797510422193.jpg',
    stockAvailable: null,
    stockReserved: 0,
    active: true,
  },
];

const DEFAULT_STORE_PATH = process.env.STORE_DATA_PATH || path.resolve(process.cwd(), '.data', 'nesorx-store.json');

function createSeedDatabase(): StoreDatabase {
  const now = new Date().toISOString();
  const sixtyDaysLater = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000).toISOString();

  const flagshipOwnerId = 'usr_nesorx_founder';
  const sampleOwnerId = 'usr_sample_showcase';

  const flagshipCard: DigitalCard = {
    id: 'card_nesorx_flagship',
    ownerId: flagshipOwnerId,
    slug: 'nesorx-ai',
    title: 'NesorX AI — Official Connect Card',
    status: 'published',
    isPublic: true,
    templateId: 'orange-tech',
    language: 'bilingual',
    profile: {
      fullName: 'Bhaskar Rajput / Bhopendra Rajput',
      fullNameHi: 'भास्कर राजपूत / भूपेंद्र राजपूत',
      jobTitle: 'Founders · NesorX AI',
      jobTitleHi: 'संस्थापक · NesorX AI',
      bio: 'Building intelligent digital business cards, NFC smart identity hardware, and modern AI workflows for Indian businesses and professionals.',
      bioHi: 'भारतीय व्यवसायों और प्रोफेशनल्स के लिए स्मार्ट NFC और 3D डिजिटल बिज़नेस कार्ड प्लेटफॉर्म।',
      profileImage: '/assets/images/founder_studio_portrait_1797510421149.jpg',
      coverImage: '/assets/images/hero_nfc_metal_card_1797510420137.jpg',
    },
    business: {
      businessName: 'NesorX AI',
      businessNameHi: 'NesorX AI',
      tagline: 'One Tap. One Scan. Your Complete Business Identity.',
      category: 'startup',
      address: 'D-245 Karampura, New Delhi, India',
      addressHi: 'D-245 करमपुरा, नई दिल्ली, भारत',
      businessHours: 'Mon – Sat · 10:00 AM – 7:00 PM IST',
    },
    contact: {
      phone: '+91 7303587948',
      whatsapp: '917303587948',
      email: 'nesorx@zohomail.in',
      website: 'https://nesorx.ai',
    },
    socialLinks: [
      {
        id: 'soc_ig',
        platform: 'instagram',
        label: 'Instagram (@nesorx-offisal)',
        url: 'https://www.instagram.com/nesorx-offisal',
        visible: true,
      },
      {
        id: 'soc_yt',
        platform: 'youtube',
        label: 'YouTube (@nesorx-offisal)',
        url: 'https://www.youtube.com/@nesorx-offisal',
        visible: true,
      },
    ],
    sections: [
      {
        id: 'sec_about',
        type: 'about',
        title: 'Digital Identity & NFC Hardware',
        titleHi: 'डिजिटल पहचान और NFC हार्डवेयर',
        content: 'Instant contact sharing via NFC tap, high-contrast QR codes, and downloadable vCards with real-time updates.',
        contentHi: 'NFC टैप, QR कोड और vCard डाउनलोड के साथ तुरंत बिज़नेस प्रोफाइल शेयर करें।',
        visible: true,
      },
      {
        id: 'sec_services',
        type: 'services',
        title: 'What We Deliver',
        titleHi: 'हमारी सेवाएं',
        content: 'Custom 3D Digital Business Cards · Printed PVC Cards · Smart NFC Cards · Laser-Engraved Metal Cards',
        contentHi: '3D डिजिटल बिज़नेस कार्ड · प्रिंटेड कार्ड · स्मार्ट NFC कार्ड · प्रीमियम मेटल कार्ड',
        visible: true,
      },
    ],
    theme: {
      backgroundColor: '#090B12',
      surfaceColor: '#111524',
      textColor: '#FFFFFF',
      accentColor: '#4F46E5',
      borderRadius: 'lg',
      buttonStyle: 'solid',
      fontScale: 'standard',
    },
    version: 1,
    versions: [],
    createdAt: now,
    updatedAt: now,
    analyticsDemo: {
      isDemo: true,
      views: 1240,
      qrScans: 382,
      contactSaves: 215,
      whatsappClicks: 194,
      websiteClicks: 148,
      socialClicks: 162,
      shares: 88,
    },
  };

  const sampleCards: DigitalCard[] = [
    {
      ...flagshipCard,
      id: 'card_sample_consultant',
      ownerId: sampleOwnerId,
      slug: 'sample-consultant',
      title: 'Sample · Strategy Consultant',
      templateId: 'modern-white',
      language: 'en',
      profile: {
        fullName: 'Rohan Malhotra (Sample)',
        jobTitle: 'Principal Tax & Advisory Consultant',
        bio: 'Demo sample profile showing daylight editorial card layout for financial and legal consultants.',
      },
      business: {
        businessName: 'Malhotra Advisory LLP (Demo)',
        tagline: 'Structured Wealth & Corporate Compliance',
        category: 'consultant',
        address: 'Connaught Place, New Delhi, India',
        businessHours: 'Mon – Fri · 9:30 AM – 6:30 PM',
      },
      contact: {
        phone: '+91 9800000001',
        whatsapp: '919800000001',
        email: 'sample-consultant@example.invalid',
      },
      socialLinks: [
        { id: 's1', platform: 'linkedin', label: 'LinkedIn (Demo)', url: 'https://linkedin.com', visible: true },
      ],
      theme: {
        backgroundColor: '#F6F6F7',
        surfaceColor: '#FFFFFF',
        textColor: '#0C0C0D',
        accentColor: '#4F46E5',
        borderRadius: 'lg',
        buttonStyle: 'solid',
        fontScale: 'editorial',
      },
    },
    {
      ...flagshipCard,
      id: 'card_sample_realestate',
      ownerId: sampleOwnerId,
      slug: 'sample-estates',
      title: 'Sample · Luxury Real Estate',
      templateId: 'luxury-gold',
      language: 'en',
      profile: {
        fullName: 'Ananya Verma (Sample)',
        jobTitle: 'Luxury Property Advisor',
        bio: 'Demo sample card tailored for real estate brokers with instant WhatsApp property brochure sharing.',
      },
      business: {
        businessName: 'Verve Estates Delhi (Demo)',
        tagline: 'Curated Residences & Commercial Spaces',
        category: 'real-estate',
        address: 'South Extension, New Delhi, India',
        businessHours: 'Tue – Sun · 10:00 AM – 7:30 PM',
      },
      contact: {
        phone: '+91 9800000002',
        whatsapp: '919800000002',
        email: 'sample-estates@example.invalid',
      },
      socialLinks: [
        { id: 's2', platform: 'instagram', label: 'Instagram (Demo)', url: 'https://instagram.com', visible: true },
      ],
      theme: {
        backgroundColor: '#0B0A09',
        surfaceColor: '#171411',
        textColor: '#FAF7F2',
        accentColor: '#D4AF37',
        borderRadius: 'lg',
        buttonStyle: 'outline',
        fontScale: 'standard',
      },
    },
    {
      ...flagshipCard,
      id: 'card_sample_retail',
      ownerId: sampleOwnerId,
      slug: 'sample-bistro',
      title: 'Sample · Retail & Cafe Storefront',
      templateId: 'retail-business',
      language: 'bilingual',
      profile: {
        fullName: 'Vikram Kapoor (Sample)',
        fullNameHi: 'विक्रम कपूर (सैंपल)',
        jobTitle: 'Owner · Artisanal Coffee & Roastery',
        jobTitleHi: 'संचालक · कॉफी और बेकरी',
        bio: 'Demo storefront layout displaying opening hours, location pin, and direct WhatsApp table/order contact.',
        bioHi: 'दुकान और रेस्टोरेंट के लिए हिंदी और अंग्रेजी सपोर्ट वाला डेमो कार्ड।',
      },
      business: {
        businessName: 'Karampura Roasters (Demo)',
        businessNameHi: 'करमपुरा रोस्टर्स (डेमो)',
        tagline: 'Freshly Roasted Every Morning',
        category: 'restaurant',
        address: 'Karampura Market, New Delhi, India',
        businessHours: 'Daily · 8:00 AM – 11:00 PM',
      },
      contact: {
        phone: '+91 9800000003',
        whatsapp: '919800000003',
        email: 'sample-cafe@example.invalid',
      },
      socialLinks: [
        { id: 's3', platform: 'instagram', label: 'Instagram (Demo)', url: 'https://instagram.com', visible: true },
      ],
      theme: {
        backgroundColor: '#FFFFFF',
        surfaceColor: '#F4F4F5',
        textColor: '#111827',
        accentColor: '#EA580C',
        borderRadius: 'md',
        buttonStyle: 'solid',
        fontScale: 'standard',
      },
    },
  ];

  const products: ProductItem[] = [
    {
      id: 'prod_printed_matte',
      sku: 'NX-PRT-01',
      name: 'Printed Business Cards (Pack of 100)',
      category: 'printed',
      purchaseType: 'one_time',
      priceMinor: 49900,
      currency: 'INR',
      description: '400gsm velvet matte finish printed cards synced with your dynamic QR code. One-time purchase.',
      imageUrl: '/assets/images/product_printed_card_1797510422197.jpg',
      stockAvailable: null, // Unconfigured until admin sets stock
      stockReserved: 0,
      active: true,
    },
    {
      id: 'prod_nfc_obsidian',
      sku: 'NX-NFC-01',
      name: 'NesorX Smart NFC Card — Obsidian',
      category: 'nfc',
      purchaseType: 'one_time',
      priceMinor: 149900,
      currency: 'INR',
      description: 'Matte obsidian PVC smart card with embedded NTAG215 chip and laser-printed QR fallback. One-time purchase.',
      imageUrl: '/assets/images/product_nfc_smart_card_1797510421636.jpg',
      stockAvailable: null,
      stockReserved: 0,
      active: true,
    },
    {
      id: 'prod_metal_titanium',
      sku: 'NX-MTL-01',
      name: 'NesorX Signature Metal NFC Card',
      category: 'metal',
      purchaseType: 'one_time',
      priceMinor: 299900,
      currency: 'INR',
      description: 'CNC-finished brushed stainless steel hybrid NFC + QR card with precision engraving. One-time purchase.',
      imageUrl: '/assets/images/product_metal_edition_1797510422193.jpg',
      stockAvailable: null,
      stockReserved: 0,
      active: true,
    },
    ...DEFAULT_NFC_PRODUCTS,
  ];

  return {
    users: [
      {
        id: flagshipOwnerId,
        fullName: 'Bhaskar Rajput / Bhopendra Rajput',
        email: 'nesorx@zohomail.in',
        phone: '7303587948',
        businessName: 'NesorX AI',
        role: 'customer',
        permissions: [],
        status: 'active',
        emailVerified: true,
        mfaEnabled: false,
        preferredLanguage: 'en',
        createdAt: now,
        passwordHash: '', // Not used for login; owner claims Super Admin via bootstrap or signs up
      },
    ],
    cards: [flagshipCard, ...sampleCards],
    products,
    orders: [],
    subscriptions: [
      {
        id: 'sub_flagship',
        customerId: flagshipOwnerId,
        planId: 'free',
        billingCycle: 'monthly',
        status: 'active',
        startedAt: now,
        expiresAt: sixtyDaysLater,
        updatedAt: now,
      },
    ],
    payments: [],
    notifications: [],
    supportTickets: [],
    auditLogs: [
      {
        id: 'aud_init',
        actorId: 'system',
        actorRole: 'super_admin',
        action: 'platform.initialized',
        resourceType: 'system',
        resourceId: 'store',
        outcome: 'success',
        createdAt: now,
      },
    ],
    contactInquiries: [],
    cardMessages: [],
    upgradeRequests: [],
    leads: [],
    teamTemplates: [],
    crmIntegrations: [],
    invoices: [],
    invoiceSettings: { ...DEFAULT_INVOICE_SETTINGS },
    idempotencyKeys: [],
    settings: {
      platformName: 'NESORX Connect Card',
      companyName: 'NesorX AI',
      supportEmail: 'nesorx@zohomail.in',
      supportWhatsApp: '7303587948',
      location: 'D-245 Karampura, New Delhi, India',
      upiDisplayId: 'Configured by Admin in Platform Settings',
      upiAccountName: 'NesorX AI',
      maintenanceMode: false,
      defaultTrialDays: 60,
    },
  };
}

class StoreRepository {
  private db: StoreDatabase;
  private filePath: string;

  constructor(filePath = DEFAULT_STORE_PATH) {
    this.filePath = filePath;
    this.db = this.load();
  }

  private get backupPath(): string {
    return `${this.filePath}.bak`;
  }

  private normalizeLoadedStore(parsed: StoreDatabase): StoreDatabase {
    if (!Array.isArray(parsed.cardMessages)) parsed.cardMessages = [];
    if (!Array.isArray(parsed.upgradeRequests)) parsed.upgradeRequests = [];
    if (!Array.isArray(parsed.leads)) parsed.leads = [];
    if (!Array.isArray(parsed.teamTemplates)) parsed.teamTemplates = [];
    if (!Array.isArray(parsed.crmIntegrations)) parsed.crmIntegrations = [];
    if (!Array.isArray(parsed.invoices)) parsed.invoices = [];
    if (!parsed.invoiceSettings || typeof parsed.invoiceSettings !== 'object') {
      parsed.invoiceSettings = { ...DEFAULT_INVOICE_SETTINGS };
    } else {
      parsed.invoiceSettings = { ...DEFAULT_INVOICE_SETTINGS, ...parsed.invoiceSettings };
    }

    const fixAssetPath = (url: string): string =>
      url.startsWith('/src/assets/images/')
        ? url.replace('/src/assets/images/', '/assets/images/')
        : url;

    // Non-destructively ensure full Smart NFC product catalog and production asset paths
    if (Array.isArray(parsed.products)) {
      for (const p of parsed.products) {
        if (typeof p.imageUrl === 'string' && p.imageUrl) {
          p.imageUrl = fixAssetPath(p.imageUrl);
        }
      }
      const existingIds = new Set(parsed.products.map((p) => p.id));
      for (const item of DEFAULT_NFC_PRODUCTS) {
        if (!existingIds.has(item.id)) {
          parsed.products.push(item);
        }
      }
    }

    if (Array.isArray(parsed.cards)) {
      for (const card of parsed.cards) {
        if (typeof card.profile?.profileImage === 'string' && card.profile.profileImage) {
          card.profile.profileImage = fixAssetPath(card.profile.profileImage);
        }
        if (typeof card.profile?.coverImage === 'string' && card.profile.coverImage) {
          card.profile.coverImage = fixAssetPath(card.profile.coverImage);
        }
        if (typeof card.business?.businessLogo === 'string' && card.business.businessLogo) {
          card.business.businessLogo = fixAssetPath(card.business.businessLogo);
        }
        if (Array.isArray(card.services)) {
          for (const svc of card.services) {
            if (typeof svc.imageUrl === 'string' && svc.imageUrl) {
              svc.imageUrl = fixAssetPath(svc.imageUrl);
            }
          }
        }
        if (Array.isArray(card.gallery)) {
          for (const item of card.gallery) {
            if (typeof item.imageUrl === 'string' && item.imageUrl) {
              item.imageUrl = fixAssetPath(item.imageUrl);
            }
          }
        }
        if (Array.isArray(card.personalInfo?.documents)) {
          for (const docItem of card.personalInfo.documents) {
            if (typeof docItem.imageUrl === 'string' && docItem.imageUrl) {
              docItem.imageUrl = fixAssetPath(docItem.imageUrl);
            }
          }
        }
      }
    }
    return parsed;
  }

  private load(): StoreDatabase {
    for (const candidate of [this.filePath, this.backupPath]) {
      try {
        if (fs.existsSync(candidate)) {
          const raw = fs.readFileSync(candidate, 'utf8');
          const parsed = JSON.parse(raw) as StoreDatabase;
          const normalized = this.normalizeLoadedStore(parsed);
          if (candidate === this.backupPath) {
            console.warn('Store recovered from backup file:', this.backupPath);
            this.persist(normalized);
          }
          return normalized;
        }
      } catch (err) {
        console.warn(`Store load failed for ${candidate}:`, err instanceof Error ? err.message : String(err));
      }
    }
    const seeded = createSeedDatabase();
    this.persist(seeded);
    return seeded;
  }

  private persist(data: StoreDatabase): void {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const serialized = JSON.stringify(data, null, 2);
    const tmpPath = `${this.filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.writeFileSync(tmpPath, serialized, 'utf8');
    if (fs.existsSync(this.filePath)) {
      try {
        fs.copyFileSync(this.filePath, this.backupPath);
      } catch {
        // Non-fatal if backup copy cannot be updated
      }
    }
    fs.renameSync(tmpPath, this.filePath);
  }

  read(): StoreDatabase {
    return this.db;
  }

  mutate<T>(fn: (draft: StoreDatabase) => T): T {
    const result = fn(this.db);
    this.persist(this.db);
    return result;
  }
}

export const store = new StoreRepository();
