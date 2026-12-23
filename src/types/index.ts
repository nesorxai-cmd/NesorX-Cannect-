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
  usedTrials?: PlanId[];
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
  | 'premium-nfc-identity'
  | 'doctor-clinic'
  | 'fitness-coach'
  | 'cafe-bistro'
  | 'real-estate-prime'
  | 'salon-beauty'
  | 'legal-counsel'
  | 'architect-studio'
  | 'auto-showroom'
  | 'event-planner'
  | 'tech-saas-founder'
  | 'obsidian-vip'
  | 'emerald-estate'
  | 'rose-gold-atelier'
  | 'royal-indigo'
  | 'carbon-executive';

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
  googleReviewUrl?: string;
  paytmLink?: string;
  upiId?: string;
  googleMapsUrl?: string;
  storeUrl?: string;
  bookingUrl?: string;
  catalogueUrl?: string;
  menuUrl?: string;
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

export interface CardServiceItem {
  id: string;
  title: string;
  titleHi?: string;
  description: string;
  descriptionHi?: string;
  price?: string;
  category?: string;
  imageUrl?: string;
  visible: boolean;
}

export interface CardGalleryItem {
  id: string;
  imageUrl: string;
  caption?: string;
  captionHi?: string;
  visible: boolean;
  createdAt: string;
}

export type AgentTone = 'friendly' | 'professional' | 'sales' | 'luxury';
export type AgentGoal = 'support' | 'lead_capture' | 'booking' | 'sales';

export interface CardAgentConfig {
  enabled: boolean;
  agentName?: string;
  greeting?: string;
  greetingHi?: string;
  tone?: AgentTone;
  goal?: AgentGoal;
  customInstructions?: string;
  leadCaptureEnabled?: boolean;
  bookingUrl?: string;
  quickReplies?: string[];
}

export interface DigitalCard {
  id: string;
  ownerId: string;
  ownerEmail?: string;
  ownerPlan?: PlanId;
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
  services?: CardServiceItem[];
  gallery?: CardGalleryItem[];
  agentConfig?: CardAgentConfig;
  theme: CardTheme;
  version: number;
  versions: CardVersion[];
  createdAt: string;
  updatedAt: string;
  expiresAt?: string;
  analytics?: CardAnalytics;
  analyticsDemo?: CardAnalyticsDemo;
  department?: string;
  cardType?: CardType;
  linkedCardId?: string;
  personalInfo?: PersonalCardInfo;
  nfcLanding?: {
    mode: NfcLandingMode;
    reviewUrl?: string;
    paymentUrl?: string;
    menuUrl?: string;
    catalogueUrl?: string;
    ctaLabel?: string;
  };
}

export type PlanId = 'free' | 'pro' | 'business' | 'premium';
export type BillingCycle = 'monthly' | 'yearly';

export interface SubscriptionPlan {
  id: PlanId;
  name: string;
  tagline: string;
  badge?: string;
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
  customerEmail?: string;
  planId: PlanId;
  billingCycle: BillingCycle;
  status: 'active' | 'pending' | 'expired' | 'cancelled';
  isTrial?: boolean;
  paymentMethod?: 'manual_upi' | 'whatsapp' | 'trial';
  paymentRef?: string;
  startedAt: string;
  expiresAt: string;
  updatedAt: string;
}

export type UpgradeRequestStatus = 'pending' | 'contacted' | 'activated' | 'cancelled';

export interface UpgradeRequest {
  id: string;
  customerId?: string;
  name: string;
  email: string;
  phone: string;
  planId: Exclude<PlanId, 'free'>;
  billingCycle: BillingCycle;
  amountInr: number;
  note?: string;
  status: UpgradeRequestStatus;
  paymentRef?: string;
  adminNote?: string;
  createdAt: string;
  updatedAt: string;
}

export type ProductCategory = 'printed' | 'nfc' | 'metal' | 'wooden' | 'stand' | 'custom';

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
  method: 'manual_upi' | 'whatsapp';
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

export type NfcLandingMode =
  | 'standard'
  | 'whatsapp'
  | 'google_review'
  | 'payment'
  | 'catalogue'
  | 'appointment'
  | 'menu';

export type LeadStage = 'new' | 'contacted' | 'qualified' | 'proposal' | 'won' | 'lost';
export type LeadTemperature = 'hot' | 'warm' | 'cold';
export type LeadSource = 'card_message' | 'callback' | 'ocr_scan' | 'manual' | 'whatsapp';

export interface LeadEnrichment {
  industry?: string;
  companySize?: string;
  summary?: string;
  talkingPoints?: string[];
  enrichedAt: string;
}

export interface CrmLead {
  id: string;
  ownerId: string;
  cardId?: string;
  cardSlug?: string;
  cardTitle?: string;
  source: LeadSource;
  name: string;
  company?: string;
  jobTitle?: string;
  phone: string;
  whatsapp?: string;
  email?: string;
  website?: string;
  address?: string;
  message?: string;
  category: string;
  tags: string[];
  stage: LeadStage;
  temperature: LeadTemperature;
  leadScore: number; // 0-100
  qualificationReason?: string;
  dealValueInr: number;
  notes?: string;
  followUpDueAt?: string;
  followUpDone?: boolean;
  whatsappClicks: number;
  lastWhatsappAt?: string;
  enrichment?: LeadEnrichment;
  syncedToCrmAt?: string;
  crmSyncStatus?: 'idle' | 'synced' | 'failed';
  createdAt: string;
  updatedAt: string;
}

export interface CrmIntegrationSettings {
  ownerId: string;
  provider: 'none' | 'zoho' | 'hubspot' | 'webhook';
  webhookUrl: string;
  autoSync: boolean;
  portalId?: string;
  lastSyncedAt?: string;
  lastStatus?: string;
  updatedAt: string;
}

export interface TeamTemplate {
  id: string;
  name: string;
  businessName: string;
  tagline?: string;
  category: IndustryCategory;
  templateId: TemplateId;
  accentColor: string;
  backgroundColor: string;
  surfaceColor: string;
  textColor: string;
  address?: string;
  businessHours?: string;
  website?: string;
  businessLogo?: string;
  defaultAgentName?: string;
  defaultAgentGoal?: AgentGoal;
  createdBy: string;
  createdAt: string;
}

export type CardType = 'business' | 'personal';

export type PersonalFieldVisibility = 'public' | 'masked' | 'pin_locked' | 'hidden';

export interface PersonalEmergencyContact {
  id: string;
  name: string;
  relation: string;
  phone: string;
  visible: boolean;
}

export interface PersonalDocumentPhoto {
  id: string;
  label: string;
  imageUrl: string;
  visibility: PersonalFieldVisibility;
}

export interface PersonalCardInfo {
  dateOfBirth?: string;
  gender?: string;
  nationality?: string;
  fatherOrSpouseName?: string;
  homeAddress?: string;
  homeAddressHi?: string;

  bloodGroup?: string;
  allergies?: string;
  medicalConditions?: string;
  medications?: string;
  organDonor?: boolean;
  doctorOrHospital?: string;
  healthInsuranceProvider?: string;
  healthInsurancePolicy?: string;
  emergencyContacts?: PersonalEmergencyContact[];

  aadhaarNumber?: string;
  drivingLicenseNumber?: string;
  drivingLicenseExpiry?: string;
  drivingLicenseClass?: string;
  panNumber?: string;
  voterIdNumber?: string;
  passportNumber?: string;
  passportExpiry?: string;
  vehicleRcNumber?: string;
  vehicleMakeModel?: string;
  vehicleInsuranceNumber?: string;
  vehicleInsuranceExpiry?: string;
  pucExpiry?: string;

  documents?: PersonalDocumentPhoto[];

  hideAllSensitive?: boolean;
  hasEmergencyPin?: boolean;
  hasLockedFields?: boolean;
  emergencyPinHash?: string;
  newEmergencyPin?: string;
  clearEmergencyPin?: boolean;
  visibility?: Record<string, PersonalFieldVisibility>;
}

export interface AiBioSuggestion {
  label: string;
  bio: string;
  bioHi?: string;
}

export interface AiBioAnalysisResult {
  analysis: {
    score: number;
    verdict: string;
    strengths: string[];
    improvements: string[];
  };
  bios: AiBioSuggestion[];
  suggestedTaglines: string[];
  suggestedJobTitle?: string;
}

export type InvoiceTemplateId =
  | 'obsidian-executive'
  | 'royal-indigo-modern'
  | 'teal-minimalist'
  | 'emerald-gst'
  | 'classic-ledger'
  | 'luxury-gold'
  | 'midnight-split'
  | 'swiss-grid'
  | 'gradient-saas'
  | 'warm-editorial';

export interface InvoiceLineItem {
  description: string;
  subtext?: string;
  hsnSac?: string;
  qty: number;
  unitPriceMinor: number;
  totalMinor: number;
}

export type InvoiceStatus = 'paid' | 'issued' | 'refunded' | 'cancelled';

export interface InvoiceRecord {
  id: string;
  invoiceNumber: string;
  paymentId?: string;
  upgradeRequestId?: string;
  orderId?: string;
  subscriptionId?: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
  customerBusiness?: string;
  customerAddress?: string;
  customerGstin?: string;
  sourceType: 'subscription' | 'order';
  planId?: PlanId;
  billingCycle?: BillingCycle;
  items: InvoiceLineItem[];
  subtotalMinor: number;
  discountMinor: number;
  taxRatePercent: number;
  taxAmountMinor: number;
  totalMinor: number;
  currency: 'INR';
  status: InvoiceStatus;
  paymentMethod: 'whatsapp' | 'manual_upi' | 'bank_transfer' | 'trial';
  paymentRef: string;
  templateId?: InvoiceTemplateId;
  issuedAt: string;
  dueAt: string;
  paidAt?: string;
  notes?: string;
  createdBy?: string;
  updatedAt: string;
}

export interface InvoiceSettings {
  defaultTemplateId: InvoiceTemplateId;
  invoicePrefix: string;
  companyLegalName: string;
  companyAddress: string;
  companyEmail: string;
  companyPhone: string;
  gstin?: string;
  taxEnabled: boolean;
  taxRatePercent: number;
  bankOrUpiInfo: string;
  footerNote: string;
  termsNote: string;
  autoGenerateOnActivation: boolean;
}

