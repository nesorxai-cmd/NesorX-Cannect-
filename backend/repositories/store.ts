import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  AuditLogEntry,
  CardMessage,
  DigitalCard,
  NotificationItem,
  OrderRecord,
  PaymentRecord,
  ProductItem,
  SubscriptionRecord,
  SupportTicket,
  UserAccount,
} from '../../src/types';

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
  idempotencyKeys: string[];
  settings: PlatformSettings;
}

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
      profileImage: '/src/assets/images/founder_studio_portrait_1797510421149.jpg',
      coverImage: '/src/assets/images/hero_nfc_metal_card_1797510420137.jpg',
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
      backgroundColor: '#0C0C0D',
      surfaceColor: '#151518',
      textColor: '#FFFFFF',
      accentColor: '#FF4D00',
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
        accentColor: '#FF4D00',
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
      imageUrl: '/src/assets/images/product_printed_card_1797510422197.jpg',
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
      imageUrl: '/src/assets/images/product_nfc_smart_card_1797510421636.jpg',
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
      imageUrl: '/src/assets/images/product_metal_edition_1797510422193.jpg',
      stockAvailable: null,
      stockReserved: 0,
      active: true,
    },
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

  private load(): StoreDatabase {
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf8');
        const parsed = JSON.parse(raw) as StoreDatabase;
        if (!Array.isArray(parsed.cardMessages)) {
          parsed.cardMessages = [];
        }
        return parsed;
      }
    } catch {
      // Fallback to fresh seed if corrupted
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
    const tmpPath = `${this.filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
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
