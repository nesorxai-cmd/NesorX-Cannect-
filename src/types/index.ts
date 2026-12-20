export type UserRole = 'super_admin' | 'admin' | 'customer' | 'public';

export type PermissionKey =
  | 'customers.read'
  | 'customers.update'
  | 'customers.suspend'
  | 'cards.read'
  | 'cards.publish'
  | 'cards.archive'
  | 'products.read'
  | 'products.create'
  | 'products.update'
  | 'inventory.manage'
  | 'orders.read'
  | 'orders.update'
  | 'subscriptions.read'
  | 'subscriptions.manage'
  | 'payments.read'
  | 'payments.review'
  | 'payments.verify'
  | 'refunds.approve'
  | 'analytics.read'
  | 'reports.export'
  | 'admins.invite'
  | 'admins.manage'
  | 'settings.manage'
  | 'audit_logs.read';

export type AccountStatus = 'active' | 'suspended' | 'pending_verification';

export interface UserAccount {
  id: string;
  fullName: string;
  email: string;
  phone?: string;
  businessName?: string;
  role: UserRole;
  permissions: PermissionKey[];
  status: AccountStatus;
  emailVerified: boolean;
  mfaEnabled: boolean;
  preferredLanguage: 'en' | 'hi';
  authProvider?: 'password' | 'google' | 'both';
  googleUid?: string;
  avatarUrl?: string;
  createdAt: string;
  lastLoginAt?: string;
}

export type CardStatus = 'draft' | 'published' | 'unpublished' | 'expired' | 'archived';

export type TemplateId =
  | 'minimal-professional'
  | 'premium-black'
  | 'modern-white'
  | 'corporate-business'
  | 'luxury-gold'
  | 'creative-portfolio'
  | 'orange-tech'
  | 'gradient-modern'
  | 'elegant-glass'
  | 'minimal-profile'
  | 'startup-founder'
  | 'retail-business'
  | 'agency-professional'
  | 'freelancer-portfolio'
  | 'premium-nfc-identity';

export type IndustryCategory =
  | 'individual'
  | 'shop-owner'
  | 'restaurant'
  | 'real-estate'
  | 'consultant'
  | 'startup'
  | 'corporate'
  | 'creator';

export type SocialPlatform =
  | 'instagram'
  | 'youtube'
  | 'linkedin'
  | 'facebook'
  | 'x'
  | 'telegram'
  | 'pinterest'
  | 'website'
  | 'custom';

export interface SocialLink {
  id: string;
  platform: SocialPlatform;
  label: string;
  url: string;
  visible: boolean;
}

export interface CardSection {
  id: string;
  type: 'about' | 'services' | 'hours' | 'gallery' | 'custom';
  title: string;
  titleHi?: string;
  content: string;
  contentHi?: string;
  visible: boolean;
}

export interface CardTheme {
  backgroundColor: string;
  surfaceColor: string;
  textColor: string;
  accentColor: string;
  borderRadius: 'sm' | 'md' | 'lg' | 'xl';
  buttonStyle: 'solid' | 'outline' | 'glass';
  fontScale: 'compact' | 'standard' | 'editorial';
}

export interface CardProfile {
  fullName: string;
  fullNameHi?: string;
  jobTitle: string;
  jobTitleHi?: string;
  bio: string;
  bioHi?: string;
  profileImage?: string;
  coverImage?: string;
}

export interface BusinessInformation {
  businessName: string;
  businessNameHi?: string;
  businessLogo?: string;
  tagline?: string;
  category: IndustryCategory;
  address: string;
  addressHi?: string;
  businessHours?: string;
}

export interface ContactInformation {
  phone: string;
  whatsapp: string;
  email: string;
  website?: string;
}

export interface CardVersion {
  version: number;
  savedAt: string;
  summary: string;
  snapshot: {
    profile: CardProfile;
    business: BusinessInformation;
    contact: ContactInformation;
    socialLinks: SocialLink[];
    sections: CardSection[];
    templateId: TemplateId;
    theme: CardTheme;
  };
}

export interface CardAnalytics {
  views: number;
  qrScans: number;
  contactSaves: number;
  shares: number;
  whatsappClicks: number;
  callClicks: number;
  emailClicks: number;
  websiteClicks: number;
  socialClicks: number;
  aiQuestions: number;
  messagesSent?: number;
  lastEventAt?: string;
}

export interface CardMessage {
  id: string;
  cardId: string;
  cardSlug: string;
  cardTitle: string;
  ownerId: string;
  senderName: string;
  senderPhone: string;
  senderEmail?: string;
  message: string;
  read: boolean;
  createdAt: string;
}

export interface CardAnalyticsDemo {
  isDemo: true;
  views: number;
  qrScans: number;
  contactSaves: number;
  whatsappClicks: number;
  websiteClicks: number;
  socialClicks: number;
  shares: number;
}

export interface DigitalCard {
  id: string;
  ownerId: string;
  ownerEmail?: string;
  slug: string;
  title: string;
  status: CardStatus;
  isPublic: boolean;
  templateId: TemplateId;
  language: 'en' | 'hi' | 'bilingual';
  profile: CardProfile;
  business: BusinessInformation;
  contact: ContactInformation;
  socialLinks: SocialLink[];
  sections: CardSection[];
  theme: CardTheme;
  version: number;
  versions: CardVersion[];
  createdAt: string;
  updatedAt: string;
  expiresAt?: string;
  analytics?: CardAnalytics;
  analyticsDemo?: CardAnalyticsDemo;
}

export type PlanId = 'free' | 'pro' | 'business' | 'premium';
export type BillingCycle = 'monthly' | 'yearly';

export interface SubscriptionPlan {
  id: PlanId;
  name: string;
  tagline: string;
  monthlyPriceInr: number;
  yearlyPriceInr: number;
  trialDays?: number;
  aiImagesPerMonth?: number;
  aiVideosPerMonth?: number;
  limitsConfigurable?: boolean;
  highlighted?: boolean;
  features: string[];
}

export interface SubscriptionRecord {
  id: string;
  customerId: string;
  planId: PlanId;
  billingCycle: BillingCycle;
  status: 'active' | 'pending' | 'expired' | 'cancelled';
  startedAt: string;
  expiresAt: string;
  updatedAt: string;
}

export type ProductCategory = 'printed' | 'nfc' | 'metal' | 'custom';

export interface ProductItem {
  id: string;
  sku: string;
  name: string;
  category: ProductCategory;
  purchaseType: 'one_time';
  priceMinor: number; // paise
  currency: 'INR';
  description: string;
  imageUrl: string;
  stockAvailable: number | null; // null = unconfigured
  stockReserved: number;
  active: boolean;
}

export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'processing'
  | 'ready_for_dispatch'
  | 'shipped'
  | 'delivered'
  | 'cancelled'
  | 'refunded';

export type PaymentStatus = 'pending' | 'under_review' | 'verified' | 'rejected' | 'refunded';

export interface OrderRecord {
  id: string;
  customerId: string;
  customerName: string;
  productId: string;
  productName: string;
  quantity: number;
  unitPriceMinor: number;
  totalPriceMinor: number;
  currency: 'INR';
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  shippingAddress: string;
  notes?: string;
  history: Array<{ status: OrderStatus; at: string; actor: string; note?: string }>;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentRecord {
  id: string;
  customerId: string;
  customerName: string;
  targetType: 'subscription' | 'order';
  targetId: string;
  planId?: PlanId;
  billingCycle?: BillingCycle;
  amountMinor: number;
  currency: 'INR';
  method: 'manual_upi';
  upiReference: string;
  proofNote?: string;
  status: PaymentStatus;
  reviewerId?: string;
  reviewerNote?: string;
  rejectionReason?: string;
  history: Array<{ status: PaymentStatus; at: string; actor: string; note?: string }>;
  createdAt: string;
  updatedAt: string;
}

export interface SupportTicket {
  id: string;
  customerId: string;
  customerName: string;
  category: 'digital_card' | 'qr_code' | 'account' | 'payment' | 'subscription' | 'physical_card' | 'technical' | 'other';
  priority: 'low' | 'medium' | 'high';
  subject: string;
  description: string;
  status: 'open' | 'in_progress' | 'waiting_for_customer' | 'resolved' | 'closed';
  replies: Array<{ id: string; senderRole: string; senderName: string; message: string; at: string }>;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationItem {
  id: string;
  userId: string;
  category: 'card' | 'order' | 'payment' | 'subscription' | 'security' | 'system';
  title: string;
  message: string;
  read: boolean;
  link?: string;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorId: string;
  actorRole: UserRole;
  action: string;
  resourceType: string;
  resourceId: string;
  outcome: 'success' | 'denied' | 'error';
  metadata?: Record<string, string | number | boolean>;
  createdAt: string;
}
