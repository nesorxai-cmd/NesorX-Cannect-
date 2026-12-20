import type { SubscriptionPlan, TemplateId, IndustryCategory } from '../types';

export const BRAND_CONTACT = {
  brandName: 'NESORX Connect Card',
  companyName: 'NesorX AI',
  founders: 'Bhaskar Rajput & Bhopendra Rajput',
  email: 'nesorx@zohomail.in',
  whatsappRaw: '7303587948',
  whatsappFormatted: '+91 73035 87948',
  location: 'D-245 Karampura, New Delhi, India',
  instagramHandle: 'nesorx-offisal',
  youtubeHandle: 'nesorx-offisal',
  instagramUrl: 'https://www.instagram.com/nesorx-offisal',
  youtubeUrl: 'https://www.youtube.com/@nesorx-offisal',
  tagline: 'One Tap. One Scan. Your Complete Business Identity.',
  upiNote: 'Manual UPI verification managed by NesorX AI billing desk',
};

export const SUBSCRIPTION_PLANS: SubscriptionPlan[] = [
  {
    id: 'free',
    name: 'Free',
    tagline: 'Digital card trial for individuals getting started.',
    monthlyPriceInr: 0,
    yearlyPriceInr: 0,
    trialDays: 60,
    features: [
      'Digital card trial',
      '60-day public card access',
      'Basic profile & QR code',
      'vCard Save Contact download',
    ],
  },
  {
    id: 'pro',
    name: 'Pro',
    tagline: 'Built for professionals, creators, and growing founders.',
    monthlyPriceInr: 999,
    yearlyPriceInr: 9990,
    aiImagesPerMonth: 20,
    aiVideosPerMonth: 10,
    highlighted: true,
    features: [
      'Dedicated digital card URL (/card/your-slug)',
      '20 AI images per customer per month',
      '10 AI videos per customer per month',
      'All 15 interactive card templates',
      'Hindi & English bilingual card rendering',
    ],
  },
  {
    id: 'business',
    name: 'Business',
    tagline: 'Advanced digital business card features for teams and storefronts.',
    monthlyPriceInr: 1999,
    yearlyPriceInr: 19990,
    limitsConfigurable: true,
    features: [
      'Advanced digital business card features',
      'Configurable service limits (team-adjustable)',
      'Multi-card workspace & version snapshots',
      'Priority direct onboarding & activation',
    ],
  },
  {
    id: 'premium',
    name: 'Premium',
    tagline: 'Flagship identity suite with highest configurable service limits.',
    monthlyPriceInr: 2999,
    yearlyPriceInr: 29990,
    limitsConfigurable: true,
    features: [
      'Premium digital identity features',
      'Highest configurable service limits',
      'Dedicated onboarding & custom brand consultation',
      'Priority support & invoice management',
    ],
  },
];

export interface CardTemplateDefinition {
  id: TemplateId;
  name: string;
  category: IndustryCategory | 'all';
  layoutMode: 'monolith' | 'split' | 'editorial' | 'bento' | 'minimal' | 'glass' | 'executive' | 'storefront';
  description: string;
  defaults: {
    backgroundColor: string;
    surfaceColor: string;
    textColor: string;
    accentColor: string;
  };
}

export const CARD_TEMPLATES: CardTemplateDefinition[] = [
  {
    id: 'minimal-professional',
    name: 'Minimal Professional',
    category: 'individual',
    layoutMode: 'minimal',
    description: 'Clean single-column obsidian layout focused on fast reading and instant contact.',
    defaults: { backgroundColor: '#0C0C0D', surfaceColor: '#151518', textColor: '#FFFFFF', accentColor: '#FF4D00' },
  },
  {
    id: 'premium-black',
    name: 'Premium Black',
    category: 'corporate',
    layoutMode: 'monolith',
    description: 'Deep obsidian monolith with crisp white hairline framing and metallic highlights.',
    defaults: { backgroundColor: '#080809', surfaceColor: '#121215', textColor: '#FFFFFF', accentColor: '#FF4D00' },
  },
  {
    id: 'modern-white',
    name: 'Modern White',
    category: 'consultant',
    layoutMode: 'editorial',
    description: 'High-contrast daylight paper surface with sharp obsidian ink and editorial spacing.',
    defaults: { backgroundColor: '#F6F6F7', surfaceColor: '#FFFFFF', textColor: '#0C0C0D', accentColor: '#FF4D00' },
  },
  {
    id: 'corporate-business',
    name: 'Corporate Business',
    category: 'corporate',
    layoutMode: 'executive',
    description: 'Structured two-tier corporate header with dedicated company credential block.',
    defaults: { backgroundColor: '#0F172A', surfaceColor: '#1E293B', textColor: '#F8FAFC', accentColor: '#38BDF8' },
  },
  {
    id: 'luxury-gold',
    name: 'Luxury Gold',
    category: 'real-estate',
    layoutMode: 'monolith',
    description: 'Warm brushed champagne accent against velvet obsidian for luxury estates.',
    defaults: { backgroundColor: '#0B0A09', surfaceColor: '#171411', textColor: '#FAF7F2', accentColor: '#D4AF37' },
  },
  {
    id: 'creative-portfolio',
    name: 'Creative Portfolio',
    category: 'creator',
    layoutMode: 'bento',
    description: 'Asymmetric bento grid putting visual work and social channels upfront.',
    defaults: { backgroundColor: '#111113', surfaceColor: '#1A1A1F', textColor: '#FFFFFF', accentColor: '#FB923C' },
  },
  {
    id: 'orange-tech',
    name: 'Orange Tech',
    category: 'startup',
    layoutMode: 'split',
    description: 'Signature NesorX hardware-inspired split layout with bold orange action strip.',
    defaults: { backgroundColor: '#0C0C0D', surfaceColor: '#16161A', textColor: '#FFFFFF', accentColor: '#FF4D00' },
  },
  {
    id: 'gradient-modern',
    name: 'Gradient Modern',
    category: 'creator',
    layoutMode: 'editorial',
    description: 'Subtle deep slate radial backdrop with crisp geometric action tiles.',
    defaults: { backgroundColor: '#11131C', surfaceColor: '#1A1E2E', textColor: '#FFFFFF', accentColor: '#F97316' },
  },
  {
    id: 'elegant-glass',
    name: 'Elegant Glass',
    category: 'consultant',
    layoutMode: 'glass',
    description: 'Frosted translucent panels with soft rim borders and balanced whitespace.',
    defaults: { backgroundColor: '#0E1015', surfaceColor: '#181B24', textColor: '#F4F4F5', accentColor: '#FF4D00' },
  },
  {
    id: 'minimal-profile',
    name: 'Minimal Profile',
    category: 'individual',
    layoutMode: 'minimal',
    description: 'Compact mobile-first directory card designed for one-handed tap interactions.',
    defaults: { backgroundColor: '#FAFAFA', surfaceColor: '#FFFFFF', textColor: '#18181B', accentColor: '#0C0C0D' },
  },
  {
    id: 'startup-founder',
    name: 'Startup Founder',
    category: 'startup',
    layoutMode: 'split',
    description: 'Founder-first layout highlighting mission, product pitch, and direct booking.',
    defaults: { backgroundColor: '#0C0C0D', surfaceColor: '#151518', textColor: '#FFFFFF', accentColor: '#FF4D00' },
  },
  {
    id: 'retail-business',
    name: 'Retail Business',
    category: 'shop-owner',
    layoutMode: 'storefront',
    description: 'Storefront layout featuring opening hours, physical address, and WhatsApp order CTA.',
    defaults: { backgroundColor: '#FFFFFF', surfaceColor: '#F4F4F5', textColor: '#111827', accentColor: '#EA580C' },
  },
  {
    id: 'agency-professional',
    name: 'Agency Professional',
    category: 'corporate',
    layoutMode: 'bento',
    description: 'Service-led agency layout with structured capabilities and direct inquiry links.',
    defaults: { backgroundColor: '#09090B', surfaceColor: '#18181B', textColor: '#FAFAFA', accentColor: '#FF4D00' },
  },
  {
    id: 'freelancer-portfolio',
    name: 'Freelancer Portfolio',
    category: 'creator',
    layoutMode: 'editorial',
    description: 'Independent specialist card pairing bio clarity with quick-save contact actions.',
    defaults: { backgroundColor: '#141416', surfaceColor: '#1F1F23', textColor: '#FFFFFF', accentColor: '#F59E0B' },
  },
  {
    id: 'premium-nfc-identity',
    name: 'Premium NFC Identity',
    category: 'startup',
    layoutMode: 'executive',
    description: 'Hardware-synced NFC card companion featuring brushed metallic accents and QR deck.',
    defaults: { backgroundColor: '#0A0A0B', surfaceColor: '#141417', textColor: '#FFFFFF', accentColor: '#FF4D00' },
  },
];
