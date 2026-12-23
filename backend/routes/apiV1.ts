import { Router, type Request, type Response, type NextFunction } from 'express';
import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { z } from 'zod';
import { store, type StoredUser } from '../repositories/store';
import {
  ALL_PERMISSIONS,
  INITIAL_ADMIN_EMAIL,
  ROLE_DEFAULT_PERMISSIONS,
  canTransitionOrderStatus,
  canTransitionPaymentStatus,
  checkRateLimit,
  hasPermission,
  hashPassword,
  resolveGoogleSignupRole,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from '../services/security';
import { isGoogleAuthConfigured, verifyGoogleIdToken } from '../services/firebaseAuth';
import {
  buildAdminAssistantPrompt,
  buildCardAssistantPrompt,
  buildCustomerAssistantPrompt,
  buildWebsiteAssistantPrompt,
  runGeminiAssistant,
} from '../services/assistant';
import { BioAiConfigError, analyzeAndGenerateBio } from '../services/bioAi';
import {
  autoCreateLeadFromCardMessage,
  dispatchCrmWebhook,
  registerGrowthRoutes,
} from './growthRoutes';
import { registerInvoiceRoutes } from './invoiceRoutes';
import {
  backfillMissingInvoices,
  ensureInvoiceForPayment,
  ensureInvoiceForUpgrade,
} from '../services/invoiceService';
import {
  aggregateCardAnalytics,
  applyTrackEvent,
  isValidCardTrackEvent,
  normalizeCardAnalytics,
} from '../../src/utils/analyticsLogic';
import { SUBSCRIPTION_PLANS, CARD_TEMPLATES } from '../../src/constants/plans';
import {
  buildCanonicalCardUrl,
  calculatePlanPrice,
  generateVCardString,
  isValidUpiId,
  normalizeSlug,
  validatePaymentUrl,
  validateSafeUrl,
  validateSlug,
} from '../../src/utils/cardLogic';
import {
  mergeCardSafely,
  normalizeImageDataUrlPrefix,
} from '../../src/utils/cardMergeLogic';
import { isDuplicateCardMessage, parseAiMessageCaptureTag } from '../../src/utils/aiMessageCapture';
import {
  getTrialDurationMs,
  isTrialPlanEligible,
  resolveEffectivePlan,
} from '../../src/utils/planEntitlements';
import {
  PERSONAL_STRING_FIELDS,
  ensurePersonalCardSlug,
  projectPersonalInfoForPublic,
  stripPersonalPinHash,
  stripPersonalSlugSuffix,
} from '../../src/utils/personalCardLogic';
import type {
  CardAgentConfig,
  CardGalleryItem,
  CardMessage,
  CardServiceItem,
  CardType,
  ContactInformation,
  DigitalCard,
  OrderRecord,
  OrderStatus,
  PersonalCardInfo,
  PersonalDocumentPhoto,
  PersonalEmergencyContact,
  PersonalFieldVisibility,
  PermissionKey,
  PlanId,
  SupportTicket,
  UpgradeRequest,
  UserAccount,
  UserRole,
} from '../../src/types';

export const SESSION_COOKIE_NAME = 'nx_session';

interface AuthenticatedRequest extends Request {
  currentUser?: StoredUser;
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      result[k] = decodeURIComponent(v);
    }
  }
  return result;
}

function sanitizeUser(u: StoredUser): UserAccount {
  const { passwordHash: _, ...safe } = u;
  return safe;
}

const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

function isSecureRequest(req: Request): boolean {
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim() === 'https') return true;
  if (Array.isArray(proto) && proto[0]?.trim() === 'https') return true;
  return req.secure === true;
}

function getSessionCookieOptions(req: Request) {
  const secure = isSecureRequest(req);
  if (secure) {
    return {
      httpOnly: true,
      secure: true,
      sameSite: 'none' as const,
      partitioned: true,
      path: '/',
    };
  }
  return {
    httpOnly: true,
    secure: false,
    sameSite: 'lax' as const,
    path: '/',
  };
}

function setSessionCookie(req: Request, res: Response, user: StoredUser): string {
  const token = signSessionToken({
    uid: user.id,
    role: user.role,
    exp: Date.now() + SESSION_MAX_AGE_MS,
  });
  res.cookie(SESSION_COOKIE_NAME, token, {
    ...getSessionCookieOptions(req),
    maxAge: SESSION_MAX_AGE_MS,
  });
  return token;
}

function clearSessionCookie(req: Request, res: Response) {
  res.clearCookie(SESSION_COOKIE_NAME, getSessionCookieOptions(req));
}

function extractSessionToken(req: Request): { token?: string; source?: 'bearer' | 'cookie' } {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return { token: bearer, source: 'bearer' };
  }
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken) return { token: cookieToken, source: 'cookie' };
  return {};
}

function verifyCsrfIfCookieAuth(req: Request, res: Response, next: NextFunction) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    next();
    return;
  }
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    next();
    return;
  }
  const cookies = parseCookies(req.headers.cookie);
  if (!cookies[SESSION_COOKIE_NAME]) {
    next();
    return;
  }
  if (req.headers['x-requested-with'] === 'XMLHttpRequest') {
    next();
    return;
  }
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '').toString().split(',')[0].trim();
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) {
        next();
        return;
      }
    } catch {
      // fall through to reject
    }
  }
  res.status(403).json({ error: 'Cross-site request blocked.' });
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const { token } = extractSessionToken(req);
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const user = store.read().users.find((u) => u.id === payload.uid);
  if (!user) {
    res.status(401).json({ error: 'Session is no longer valid.' });
    return;
  }
  if (user.status === 'suspended') {
    res.status(403).json({ error: 'This account is currently suspended.' });
    return;
  }
  req.currentUser = user;
  next();
}

function requireAdmin(requiredPerm?: PermissionKey) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const user = req.currentUser;
    if (!user || (user.role !== 'admin' && user.role !== 'super_admin')) {
      store.mutate((db) => {
        db.auditLogs.unshift({
          id: `aud_${crypto.randomUUID().slice(0, 8)}`,
          actorId: user?.id || 'anonymous',
          actorRole: user?.role || 'public',
          action: `unauthorized.${requiredPerm || 'admin'}`,
          resourceType: 'admin_endpoint',
          resourceId: req.path,
          outcome: 'denied',
          createdAt: new Date().toISOString(),
        });
      });
      res.status(403).json({ error: 'Administrator access required.' });
      return;
    }
    if (requiredPerm && !hasPermission(user.role, user.permissions, requiredPerm)) {
      res.status(403).json({ error: `Missing required permission: ${requiredPerm}` });
      return;
    }
    next();
  };
}

function recordAudit(
  actorId: string,
  actorRole: UserRole,
  action: string,
  resourceType: string,
  resourceId: string,
  outcome: 'success' | 'denied' | 'error' = 'success',
  metadata?: Record<string, string | number | boolean>,
) {
  store.mutate((db) => {
    db.auditLogs.unshift({
      id: `aud_${crypto.randomUUID().slice(0, 8)}`,
      actorId,
      actorRole,
      action,
      resourceType,
      resourceId,
      outcome,
      metadata,
      createdAt: new Date().toISOString(),
    });
    if (db.auditLogs.length > 500) {
      db.auditLogs = db.auditLogs.slice(0, 500);
    }
  });
}

function sanitizeAssetKey(raw: unknown, fallbackPrefix: string): string {
  const str = typeof raw === 'string' ? raw : '';
  const cleaned = str.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48);
  return cleaned.length >= 2 ? cleaned : `${fallbackPrefix}_${crypto.randomUUID().slice(0, 8)}`;
}

function isSafeCardImageUrl(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  const trimmed = normalizeImageDataUrlPrefix(val);
  if (!trimmed) return false;
  if (trimmed.startsWith('data:image/')) {
    return (
      trimmed.length <= 2_500_000 &&
      /^data:image\/(jpeg|jpg|png|webp|avif);base64,/i.test(trimmed)
    );
  }
  if (trimmed.startsWith('/assets/') && !trimmed.includes('..') && trimmed.length <= 512) {
    return true;
  }
  return validateSafeUrl(trimmed);
}

function normalizeOptionalSafeImage(val: unknown, fallback?: string): string {
  if (val === undefined) return fallback || '';
  if (typeof val !== 'string') return fallback || '';
  const trimmed = normalizeImageDataUrlPrefix(val);
  if (!trimmed) return '';
  return isSafeCardImageUrl(trimmed) ? trimmed : fallback || '';
}

function sanitizeCardServices(input: unknown): CardServiceItem[] {
  if (!Array.isArray(input)) return [];
  const out: CardServiceItem[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const title = typeof item.title === 'string' ? item.title.trim().slice(0, 120) : '';
    if (!title) continue;
    const titleHi = typeof item.titleHi === 'string' ? item.titleHi.trim().slice(0, 120) : undefined;
    const description = typeof item.description === 'string' ? item.description.trim().slice(0, 500) : '';
    const descriptionHi =
      typeof item.descriptionHi === 'string' ? item.descriptionHi.trim().slice(0, 500) : undefined;
    const price = typeof item.price === 'string' ? item.price.trim().slice(0, 60) : undefined;
    const category = typeof item.category === 'string' ? item.category.trim().slice(0, 60) : undefined;
    const normalizedImg = normalizeImageDataUrlPrefix(typeof item.imageUrl === 'string' ? item.imageUrl : '');
    const imageUrl = isSafeCardImageUrl(normalizedImg) ? normalizedImg : undefined;
    out.push({
      id: sanitizeAssetKey(item.id, 'svc'),
      title,
      ...(titleHi ? { titleHi } : {}),
      description,
      ...(descriptionHi ? { descriptionHi } : {}),
      ...(price ? { price } : {}),
      ...(category ? { category } : {}),
      ...(imageUrl ? { imageUrl } : {}),
      visible: item.visible !== false,
    });
    if (out.length >= 30) break;
  }
  return out;
}

function sanitizeCardGallery(input: unknown): CardGalleryItem[] {
  if (!Array.isArray(input)) return [];
  const out: CardGalleryItem[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const normalizedImg = normalizeImageDataUrlPrefix(typeof item.imageUrl === 'string' ? item.imageUrl : '');
    if (!isSafeCardImageUrl(normalizedImg)) continue;
    const caption = typeof item.caption === 'string' ? item.caption.trim().slice(0, 160) : undefined;
    const captionHi = typeof item.captionHi === 'string' ? item.captionHi.trim().slice(0, 160) : undefined;
    const createdAt =
      typeof item.createdAt === 'string' && item.createdAt.trim()
        ? item.createdAt.trim().slice(0, 64)
        : new Date().toISOString();
    out.push({
      id: sanitizeAssetKey(item.id, 'img'),
      imageUrl: normalizedImg,
      ...(caption ? { caption } : {}),
      ...(captionHi ? { captionHi } : {}),
      visible: item.visible !== false,
      createdAt,
    });
    if (out.length >= 24) break;
  }
  return out;
}

function sanitizeAgentConfig(input: unknown): CardAgentConfig | undefined {
  if (!input || typeof input !== 'object') return undefined;
  const raw = input as Record<string, unknown>;
  const tone = ['friendly', 'professional', 'sales', 'luxury'].includes(String(raw.tone))
    ? (String(raw.tone) as CardAgentConfig['tone'])
    : 'friendly';
  const goal = ['support', 'lead_capture', 'booking', 'sales'].includes(String(raw.goal))
    ? (String(raw.goal) as CardAgentConfig['goal'])
    : 'support';
  const agentName = typeof raw.agentName === 'string' ? raw.agentName.trim().slice(0, 60) : undefined;
  const greeting = typeof raw.greeting === 'string' ? raw.greeting.trim().slice(0, 320) : undefined;
  const greetingHi = typeof raw.greetingHi === 'string' ? raw.greetingHi.trim().slice(0, 320) : undefined;
  const customInstructions =
    typeof raw.customInstructions === 'string' ? raw.customInstructions.trim().slice(0, 1200) : undefined;
  const bookingUrl =
    typeof raw.bookingUrl === 'string' && raw.bookingUrl.trim() && validateSafeUrl(raw.bookingUrl.trim())
      ? raw.bookingUrl.trim().slice(0, 512)
      : undefined;
  const quickReplies = Array.isArray(raw.quickReplies)
    ? raw.quickReplies
        .filter((q): q is string => typeof q === 'string')
        .map((q) => q.trim().slice(0, 80))
        .filter(Boolean)
        .slice(0, 4)
    : undefined;

  return {
    enabled: raw.enabled !== false,
    ...(agentName ? { agentName } : {}),
    ...(greeting ? { greeting } : {}),
    ...(greetingHi ? { greetingHi } : {}),
    tone,
    goal,
    ...(customInstructions ? { customInstructions } : {}),
    leadCaptureEnabled: Boolean(raw.leadCaptureEnabled),
    ...(bookingUrl ? { bookingUrl } : {}),
    ...(quickReplies && quickReplies.length > 0 ? { quickReplies } : {}),
  };
}

function resolveCardOwnerPlan(ownerId: string, ownerEmail?: string): PlanId {
  const dbSnap = store.read();
  const lowerEmail = ownerEmail?.toLowerCase();
  const subs = dbSnap.subscriptions
    .filter(
      (s) =>
        s.customerId === ownerId ||
        (lowerEmail && s.customerEmail && s.customerEmail.toLowerCase() === lowerEmail),
    )
    .sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0));
  return resolveEffectivePlan(subs[0]);
}

export function createApiV1Router(): Router {
  const router = Router();

  // Security Headers & CSRF protection for API
  router.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  router.use(verifyCsrfIfCookieAuth);

  // ---------------------------------------------------------------------------
  // HEALTH & METADATA
  // ---------------------------------------------------------------------------
  router.get('/health', (_req, res) => {
    const db = store.read();
    res.json({
      status: 'healthy',
      version: 'v1',
      timestamp: new Date().toISOString(),
      services: {
        datastore: 'healthy',
        authSessions: 'healthy',
        qrGenerator: 'healthy',
        emailDelivery: 'not_configured',
        whatsappDelivery: 'not_configured',
        paymentGateway: 'manual_upi_only',
      },
      counts: {
        cards: db.cards.length,
        products: db.products.length,
      },
    });
  });

  // ---------------------------------------------------------------------------
  // AUTHENTICATION
  // ---------------------------------------------------------------------------
  router.get('/auth/me', (req: AuthenticatedRequest, res) => {
    const db = store.read();
    const googleAuthEnabled = isGoogleAuthConfigured();
    const { token } = extractSessionToken(req);
    const payload = verifySessionToken(token);
    if (!payload) {
      res.json({ user: null, hasSuperAdmin: true, googleAuthEnabled });
      return;
    }
    const user = db.users.find((u) => u.id === payload.uid);
    res.json({
      user: user && user.status !== 'suspended' ? sanitizeUser(user) : null,
      hasSuperAdmin: true,
      googleAuthEnabled,
    });
  });

  router.post('/auth/signup', (req, res) => {
    const ip = req.ip || 'local';
    if (!checkRateLimit(`signup:${ip}`, 15, 60_000)) {
      res.status(429).json({ error: 'Too many signup attempts. Please wait a minute.' });
      return;
    }

    const schema = z.object({
      fullName: z.string().trim().min(2).max(100),
      email: z.string().trim().email().max(120),
      password: z.string().min(8).max(128),
      phone: z.string().trim().max(24).optional(),
      businessName: z.string().trim().max(120).optional(),
      acceptTerms: z.literal(true),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid signup details.' });
      return;
    }

    const emailLower = parsed.data.email.toLowerCase();
    if (emailLower === INITIAL_ADMIN_EMAIL) {
      res.status(403).json({
        error: 'This administrator account can only sign in using "Continue with Google".',
      });
      return;
    }
    const db = store.read();
    const existingAccount = db.users.find(
      (u) => u.email.toLowerCase() === emailLower && (u.passwordHash || u.googleUid || u.authProvider === 'google'),
    );
    if (existingAccount) {
      res.status(409).json({
        error:
          !existingAccount.passwordHash && (existingAccount.googleUid || existingAccount.authProvider === 'google')
            ? 'This email is already registered with Google Sign-In. Please click "Continue with Google".'
            : 'An account with this email already exists.',
      });
      return;
    }

    const now = new Date().toISOString();
    const trialEnds = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000).toISOString();
    const userId = `usr_${crypto.randomUUID().slice(0, 10)}`;

    const newUser: StoredUser = {
      id: userId,
      fullName: parsed.data.fullName,
      email: emailLower,
      phone: parsed.data.phone || '',
      businessName: parsed.data.businessName || '',
      role: 'customer', // Strictly forced server-side
      permissions: [],
      status: 'active',
      emailVerified: true, // In local runtime without SMTP; production SMTP requires verification link
      mfaEnabled: false,
      preferredLanguage: 'en',
      authProvider: 'password',
      createdAt: now,
      lastLoginAt: now,
      passwordHash: hashPassword(parsed.data.password),
    };

    store.mutate((draft) => {
      draft.users.push(newUser);
      draft.subscriptions.push({
        id: `sub_${crypto.randomUUID().slice(0, 8)}`,
        customerId: userId,
        planId: 'free',
        billingCycle: 'monthly',
        status: 'active',
        startedAt: now,
        expiresAt: trialEnds,
        updatedAt: now,
      });
      draft.notifications.unshift({
        id: `ntf_${crypto.randomUUID().slice(0, 8)}`,
        userId,
        category: 'subscription',
        title: 'Welcome to NESORX Connect Card',
        message: 'Your 60-day Free digital card trial is active. Create your first card in Card Studio.',
        read: false,
        link: '/dashboard/cards/new',
        createdAt: now,
      });
    });

    recordAudit(userId, 'customer', 'auth.signup', 'user', userId, 'success');
    const token = setSessionCookie(req, res, newUser);
    res.status(201).json({ user: sanitizeUser(newUser), token });
  });

  router.post('/auth/login', (req, res) => {
    const ip = req.ip || 'local';
    if (!checkRateLimit(`login:${ip}`, 20, 60_000)) {
      res.status(429).json({ error: 'Too many login attempts. Please wait a minute.' });
      return;
    }

    const schema = z.object({
      email: z.string().trim().email(),
      password: z.string().min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid email and password.' });
      return;
    }

    const emailLower = parsed.data.email.toLowerCase();
    const db = store.read();
    const user = db.users.find((u) => u.email.toLowerCase() === emailLower);

    if (!user) {
      recordAudit('anonymous', 'public', 'auth.login_failed', 'user', emailLower, 'denied');
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    if (!user.passwordHash) {
      if (user.authProvider === 'google' || user.googleUid) {
        res.status(400).json({
          error: 'This account uses Google Sign-In. Please click "Continue with Google".',
        });
        return;
      }
      recordAudit('anonymous', 'public', 'auth.login_failed', 'user', emailLower, 'denied');
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    if (!verifyPassword(parsed.data.password, user.passwordHash)) {
      recordAudit('anonymous', 'public', 'auth.login_failed', 'user', emailLower, 'denied');
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    if (user.status === 'suspended') {
      res.status(403).json({ error: 'This account is suspended. Contact NesorX AI support.' });
      return;
    }

    let loginUser: StoredUser = user;
    store.mutate((draft) => {
      const target = draft.users.find((u) => u.id === user.id);
      if (!target) return;
      target.lastLoginAt = new Date().toISOString();
      loginUser = { ...target };
    });

    recordAudit(loginUser.id, loginUser.role, 'auth.login', 'user', loginUser.id, 'success');
    const token = setSessionCookie(req, res, loginUser);
    res.json({ user: sanitizeUser(loginUser), token });
  });

  router.post('/auth/google', async (req, res) => {
    const ip = req.ip || 'local';
    if (!checkRateLimit(`google-auth:${ip}`, 20, 60_000)) {
      res.status(429).json({ error: 'Too many sign-in attempts. Please wait a minute.' });
      return;
    }

    const schema = z.object({
      idToken: z.string().min(20).max(8192),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Missing or invalid Google authentication token.' });
      return;
    }

    let identity;
    try {
      identity = await verifyGoogleIdToken(parsed.data.idToken);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invalid Google authentication token.';
      recordAudit('anonymous', 'public', 'auth.google_failed', 'user', 'unknown', 'denied');
      res.status(401).json({
        error: msg.includes('not configured')
          ? msg
          : msg.includes('must be verified')
            ? msg
            : 'Google Sign-In verification failed. Please try again.',
      });
      return;
    }

    const now = new Date().toISOString();
    const db = store.read();
    const existing = db.users.find(
      (u) => u.googleUid === identity.uid || u.email.toLowerCase() === identity.email,
    );

    if (existing) {
      if (existing.status === 'suspended') {
        res.status(403).json({ error: 'This account is suspended. Contact NesorX AI support.' });
        return;
      }

      let updatedUser: StoredUser = existing;
      store.mutate((draft) => {
        const target = draft.users.find((u) => u.id === existing.id);
        if (!target) return;
        target.googleUid = identity.uid;
        target.emailVerified = true;
        target.lastLoginAt = now;
        if (!target.avatarUrl && identity.picture) target.avatarUrl = identity.picture;
        if (!target.fullName && identity.name) target.fullName = identity.name;
        if (target.passwordHash) {
          target.authProvider = 'both';
        } else {
          target.authProvider = 'google';
        }
        if (identity.emailVerified && target.email.toLowerCase() === INITIAL_ADMIN_EMAIL && target.role !== 'super_admin') {
          target.role = 'super_admin';
          target.permissions = [...ALL_PERMISSIONS];
        }
        // Automatically re-bind any cards/upgrades created under this verified email after server updates
        const lowerEmail = target.email.toLowerCase();
        for (const c of draft.cards) {
          if (c.ownerEmail && c.ownerEmail.toLowerCase() === lowerEmail && c.ownerId !== target.id) {
            c.ownerId = target.id;
            c.ownerEmail = target.email;
          }
        }
        for (const u of draft.upgradeRequests) {
          if (u.email.toLowerCase() === lowerEmail && u.customerId !== target.id) {
            u.customerId = target.id;
          }
        }
        updatedUser = { ...target };
      });

      recordAudit(updatedUser.id, updatedUser.role, 'auth.google_login', 'user', updatedUser.id, 'success');
      const token = setSessionCookie(req, res, updatedUser);
      res.json({ user: sanitizeUser(updatedUser), token });
      return;
    }

    // Create new account via verified Google identity
    const hasSuperAdmin = db.users.some((u) => u.role === 'super_admin');
    const assigned = resolveGoogleSignupRole(identity.email, identity.emailVerified, hasSuperAdmin);
    const trialEnds = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000).toISOString();
    const userId = assigned.role === 'super_admin'
      ? `adm_${crypto.randomUUID().slice(0, 8)}`
      : `usr_${crypto.randomUUID().slice(0, 10)}`;

    const newUser: StoredUser = {
      id: userId,
      fullName: identity.name || identity.email.split('@')[0],
      email: identity.email,
      phone: '',
      businessName: assigned.role === 'super_admin' ? 'NesorX AI' : '',
      role: assigned.role,
      permissions: assigned.permissions,
      status: 'active',
      emailVerified: true,
      mfaEnabled: false,
      preferredLanguage: 'en',
      authProvider: 'google',
      googleUid: identity.uid,
      avatarUrl: identity.picture,
      createdAt: now,
      lastLoginAt: now,
      passwordHash: '',
    };

    store.mutate((draft) => {
      draft.users.push(newUser);
      draft.subscriptions.push({
        id: `sub_${crypto.randomUUID().slice(0, 8)}`,
        customerId: userId,
        planId: 'free',
        billingCycle: 'monthly',
        status: 'active',
        startedAt: now,
        expiresAt: trialEnds,
        updatedAt: now,
      });
      draft.notifications.unshift({
        id: `ntf_${crypto.randomUUID().slice(0, 8)}`,
        userId,
        category: 'subscription',
        title: 'Welcome to NESORX Connect Card',
        message: 'Signed in with Google. Your 60-day Free digital card trial is active.',
        read: false,
        link: '/dashboard/cards/new',
        createdAt: now,
      });
      // Automatically reclaim any cards/upgrade requests previously backed up under this verified Google email
      const lowerEmail = identity.email.toLowerCase();
      for (const c of draft.cards) {
        if (c.ownerEmail && c.ownerEmail.toLowerCase() === lowerEmail && c.ownerId !== userId) {
          c.ownerId = userId;
          c.ownerEmail = identity.email;
        }
      }
      for (const u of draft.upgradeRequests) {
        if (u.email.toLowerCase() === lowerEmail && u.customerId !== userId) {
          u.customerId = userId;
        }
      }
    });

    recordAudit(userId, newUser.role, 'auth.google_signup', 'user', userId, 'success');
    const token = setSessionCookie(req, res, newUser);
    res.status(201).json({ user: sanitizeUser(newUser), token });
  });

  router.post('/auth/bootstrap-admin', (_req, res) => {
    recordAudit('anonymous', 'public', 'admin.bootstrap_blocked', 'user', 'bootstrap', 'denied');
    res.status(403).json({
      error: 'First-run Super Admin setup is permanently disabled. Sign in with the authorized Google administrator account.',
    });
  });

  router.post('/auth/logout', (req, res) => {
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  router.post('/auth/change-password', requireAuth, (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      currentPassword: z.string().min(1),
      newPassword: z.string().min(8).max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Password must be at least 8 characters.' });
      return;
    }
    const user = req.currentUser!;
    if (!user.passwordHash) {
      res.status(400).json({
        error: 'This account uses Google Sign-In. Manage your password in your Google Account settings.',
      });
      return;
    }
    if (!verifyPassword(parsed.data.currentPassword, user.passwordHash)) {
      res.status(400).json({ error: 'Current password is incorrect.' });
      return;
    }
    store.mutate((draft) => {
      const target = draft.users.find((u) => u.id === user.id);
      if (target) {
        target.passwordHash = hashPassword(parsed.data.newPassword);
        target.authProvider = target.googleUid ? 'both' : 'password';
      }
    });
    recordAudit(user.id, user.role, 'auth.password_changed', 'user', user.id, 'success');
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------------------
  // PUBLIC ENDPOINTS
  // ---------------------------------------------------------------------------
  router.get('/public/plans', (_req, res) => {
    res.json({ plans: SUBSCRIPTION_PLANS });
  });

  router.get('/public/templates', (_req, res) => {
    res.json({ templates: CARD_TEMPLATES });
  });

  router.get('/public/products', (_req, res) => {
    const products = store.read().products.filter((p) => p.active);
    res.json({ products });
  });

  router.get('/public/samples', (_req, res) => {
    const cards = store
      .read()
      .cards.filter((c) => c.status === 'published' && c.isPublic)
      .map((c) => ({
        ...c,
        ownerId: undefined, // Never leak owner ID on public endpoints
        personalInfo: projectPersonalInfoForPublic(c.personalInfo)?.cardPersonal,
      }));
    res.json({ cards });
  });

  router.get('/public/cards/:slug', (req, res) => {
    const slug = normalizeSlug(req.params.slug || '');
    const soft = req.query.soft === '1' || req.query.soft === 'true';
    const card = store.read().cards.find((c) => c.slug === slug);
    if (!card) {
      if (soft) {
        res.json({ card: null, found: false, reason: 'not_found' });
        return;
      }
      res.status(404).json({ error: 'Digital business card not found.' });
      return;
    }
    if (card.status !== 'published' || !card.isPublic) {
      if (soft) {
        res.json({ card: null, found: false, reason: 'private' });
        return;
      }
      res.status(404).json({ error: 'This digital business card is currently private or unpublished.' });
      return;
    }
    if (card.expiresAt && new Date(card.expiresAt).getTime() < Date.now()) {
      if (soft) {
        res.json({ card: null, found: false, reason: 'expired' });
        return;
      }
      res.status(410).json({ error: 'This trial card has expired.' });
      return;
    }

    // Filter out private owner fields, internal analytics, and hidden/PIN-locked personal details
    const ownerPlan = resolveCardOwnerPlan(card.ownerId, card.ownerEmail);
    const { ownerId: _, versions: __, analytics: ___, linkedCardId: ____, personalInfo: rawPersonal, ...publicCard } = card;
    const projectedPersonal = projectPersonalInfoForPublic(rawPersonal);
    res.json({
      card: {
        ...publicCard,
        ownerPlan,
        personalInfo: projectedPersonal?.cardPersonal,
      },
    });
  });

  // Rate-limited Emergency / Police PIN unlock for PIN-protected personal card fields
  router.post('/public/cards/:slug/unlock-personal', (req, res) => {
    const ip = req.ip || 'local';
    const slug = normalizeSlug(req.params.slug || '');
    if (!checkRateLimit(`unlock_pin:${ip}:${slug}`, 5, 15 * 60_000)) {
      res.status(429).json({ error: 'Too many PIN attempts. Please wait 15 minutes and try again.' });
      return;
    }
    const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
    if (!/^\d{4,6}$/.test(pin)) {
      res.status(400).json({ error: 'Enter a valid 4 to 6 digit numeric PIN.' });
      return;
    }
    const card = store.read().cards.find((c) => c.slug === slug && c.status === 'published' && c.isPublic);
    if (!card || !card.personalInfo?.emergencyPinHash) {
      res.status(404).json({ error: 'No PIN-protected details found for this card.' });
      return;
    }
    if (!verifyPassword(pin, card.personalInfo.emergencyPinHash)) {
      res.status(401).json({ error: 'Incorrect Emergency / Verification PIN.' });
      return;
    }
    const unlocked = projectPersonalInfoForPublic(card.personalInfo, { unlocked: true });
    res.json({ ok: true, personalInfo: unlocked?.cardPersonal });
  });

  // Real persistent analytics tracking for public cards
  router.post('/public/cards/:slug/track', (req, res) => {
    const ip = req.ip || 'local';
    if (!checkRateLimit(`track:${ip}`, 120, 60_000)) {
      res.status(429).json({ error: 'Too many tracking requests.' });
      return;
    }
    const slug = normalizeSlug(req.params.slug || '');
    const event = req.body?.event;
    if (!isValidCardTrackEvent(event)) {
      res.status(400).json({ error: 'Invalid analytics event.' });
      return;
    }
    const updated = store.mutate((draft) => {
      const target = draft.cards.find((c) => c.slug === slug && c.status === 'published' && c.isPublic);
      if (!target) return null;
      target.analytics = applyTrackEvent(target.analytics, event);
      return target.analytics;
    });
    if (!updated) {
      // Best-effort telemetry: avoid noisy 404 failed-request metrics for cloud-only or draft cards
      res.json({ ok: false, skipped: true });
      return;
    }
    res.json({ ok: true });
  });

  // Public visitor message sent directly from a Digital Business Card
  router.post('/public/cards/:slug/messages', (req, res) => {
    const ip = req.ip || 'local';
    if (!checkRateLimit(`card-msg:${ip}`, 15, 60_000)) {
      res.status(429).json({ error: 'Too many messages sent. Please wait a minute.' });
      return;
    }
    const slug = normalizeSlug(req.params.slug || '');
    const schema = z.object({
      senderName: z.string().trim().min(2, 'Please enter your name.').max(100),
      senderPhone: z.string().trim().min(6, 'Please enter a valid phone or WhatsApp number.').max(25),
      senderEmail: z.string().trim().email('Please enter a valid email address.').max(120).optional().or(z.literal('')),
      message: z.string().trim().min(3, 'Please write a short message.').max(1000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Please check your message details.' });
      return;
    }

    const saved = store.mutate((draft) => {
      const target = draft.cards.find((c) => c.slug === slug && c.status === 'published' && c.isPublic);
      if (!target) return null;
      if (!Array.isArray(draft.cardMessages)) {
        draft.cardMessages = [];
      }
      const existingDup = isDuplicateCardMessage(draft.cardMessages, {
        cardId: target.id,
        senderPhone: parsed.data.senderPhone,
        message: parsed.data.message,
      });
      if (existingDup) {
        return { entry: existingDup, autoLead: null, ownerId: target.ownerId, deduped: true as const };
      }
      const now = new Date().toISOString();
      const entry: CardMessage = {
        id: `msg_${crypto.randomBytes(4).toString('hex')}`,
        cardId: target.id,
        cardSlug: target.slug,
        cardTitle: target.title || target.business.businessName,
        ownerId: target.ownerId,
        senderName: parsed.data.senderName,
        senderPhone: parsed.data.senderPhone,
        senderEmail: parsed.data.senderEmail || undefined,
        message: parsed.data.message,
        read: false,
        createdAt: now,
      };
      draft.cardMessages.unshift(entry);
      target.analytics = applyTrackEvent(target.analytics, 'message_sent', now);
      draft.notifications.unshift({
        id: `ntf_${crypto.randomBytes(4).toString('hex')}`,
        userId: target.ownerId,
        category: 'card',
        title: `New message on ${target.business.businessName}`,
        message: `${entry.senderName} (${entry.senderPhone}): ${entry.message.slice(0, 100)}`,
        read: false,
        link: '/dashboard/messages',
        createdAt: now,
      });
      const autoLead = autoCreateLeadFromCardMessage(draft, target, entry);
      return { entry, autoLead, ownerId: target.ownerId, deduped: false as const };
    });

    if (!saved) {
      res.status(404).json({ error: 'Published card not found.' });
      return;
    }
    if (!saved.deduped && saved.autoLead) {
      const crmCfg = (store.read().crmIntegrations || []).find((i) => i.ownerId === saved.ownerId);
      if (crmCfg && crmCfg.autoSync && crmCfg.provider !== 'none' && crmCfg.webhookUrl) {
        void dispatchCrmWebhook(saved.ownerId, [saved.autoLead]);
      }
    }
    res.status(saved.deduped ? 200 : 201).json({
      ok: true,
      id: saved.entry.id,
      ...(saved.autoLead ? { leadId: saved.autoLead.id } : {}),
      ...(saved.deduped ? { deduplicated: true } : {}),
    });
  });

  // Scoped AI Assistant inside each public Digital Card (ONLY answers about that card's owner)
  router.post('/public/cards/:slug/assistant', async (req, res) => {
    const ip = req.ip || 'local';
    if (!checkRateLimit(`card-ai:${ip}`, 30, 60_000)) {
      res.status(429).json({ error: 'Too many messages. Please wait a minute.' });
      return;
    }
    const slug = normalizeSlug(req.params.slug || '');
    const schema = z.object({
      message: z.string().trim().min(1).max(600),
      history: z
        .array(
          z.object({
            role: z.enum(['user', 'assistant']),
            text: z.string().max(1200),
          }),
        )
        .max(10)
        .optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please type a short question.' });
      return;
    }

    const card = store.read().cards.find((c) => c.slug === slug && c.status === 'published' && c.isPublic);
    if (!card) {
      res.status(404).json({ error: 'Digital business card not found.' });
      return;
    }

    try {
      const ownerPlan = resolveCardOwnerPlan(card.ownerId, card.ownerEmail);
      const rawReply = await runGeminiAssistant({
        systemInstruction: buildCardAssistantPrompt(card, ownerPlan),
        message: parsed.data.message,
        history: parsed.data.history || [],
      });
      const { cleanReply, captured } = parseAiMessageCaptureTag(rawReply);

      let savedMessage: {
        id: string;
        cardId: string;
        cardSlug: string;
        cardTitle: string;
        senderName: string;
        senderPhone: string;
        senderEmail?: string;
        message: string;
      } | undefined;
      let autoLeadToSync: { ownerId: string; lead: ReturnType<typeof autoCreateLeadFromCardMessage> } | undefined;

      store.mutate((draft) => {
        const target = draft.cards.find((c) => c.id === card.id);
        if (!target) return;
        target.analytics = applyTrackEvent(target.analytics, 'ai_question');

        if (captured) {
          const now = new Date().toISOString();
          if (!Array.isArray(draft.cardMessages)) {
            draft.cardMessages = [];
          }
          const formattedMsg = captured.message.startsWith('[Via Card AI]')
            ? captured.message
            : `[Via Card AI] ${captured.message}`;
          const existingDup = isDuplicateCardMessage(draft.cardMessages, {
            cardId: target.id,
            senderPhone: captured.senderPhone,
            message: formattedMsg,
          });
          if (existingDup) {
            return;
          }
          const entry: CardMessage = {
            id: `msg_${crypto.randomBytes(4).toString('hex')}`,
            cardId: target.id,
            cardSlug: target.slug,
            cardTitle: target.title || target.business.businessName || target.profile.fullName,
            ownerId: target.ownerId,
            senderName: captured.senderName,
            senderPhone: captured.senderPhone,
            senderEmail: captured.senderEmail,
            message: formattedMsg,
            read: false,
            createdAt: now,
          };
          draft.cardMessages.unshift(entry);
          target.analytics = applyTrackEvent(target.analytics, 'message_sent', now);
          draft.notifications.unshift({
            id: `ntf_${crypto.randomBytes(4).toString('hex')}`,
            userId: target.ownerId,
            category: 'card',
            title: `New AI Message on ${target.business.businessName || target.profile.fullName}`,
            message: `${entry.senderName} (${entry.senderPhone}): ${captured.message.slice(0, 100)}`,
            read: false,
            link: '/dashboard/messages',
            createdAt: now,
          });
          const autoLead = autoCreateLeadFromCardMessage(draft, target, entry);
          autoLeadToSync = { ownerId: target.ownerId, lead: autoLead };
          savedMessage = {
            id: entry.id,
            cardId: entry.cardId,
            cardSlug: entry.cardSlug,
            cardTitle: entry.cardTitle,
            senderName: entry.senderName,
            senderPhone: entry.senderPhone,
            senderEmail: entry.senderEmail,
            message: entry.message,
          };
        }
      });

      if (autoLeadToSync) {
        const crmCfg = (store.read().crmIntegrations || []).find((i) => i.ownerId === autoLeadToSync!.ownerId);
        if (crmCfg && crmCfg.autoSync && crmCfg.provider !== 'none' && crmCfg.webhookUrl) {
          void dispatchCrmWebhook(autoLeadToSync.ownerId, [autoLeadToSync.lead]);
        }
      }

      const fallbackReply = savedMessage
        ? `Thank you ${savedMessage.senderName}! I have sent your message directly to ${card.profile.fullName}'s dashboard.`
        : 'How can I help you with this card?';

      res.json({
        reply: cleanReply || fallbackReply,
        messageSent: Boolean(savedMessage),
        ...(savedMessage ? { savedMessage } : {}),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach AI Assistant right now.';
      res.status(503).json({ error: msg });
    }
  });

  // Public Website AI Assistant (answers questions about NESORX Connect Card platform, plans, NFC cards, demos)
  router.post('/public/assistant', async (req, res) => {
    const ip = req.ip || 'local';
    if (!checkRateLimit(`web-ai:${ip}`, 30, 60_000)) {
      res.status(429).json({ error: 'Too many messages. Please wait a minute.' });
      return;
    }
    const schema = z.object({
      message: z.string().trim().min(1).max(600),
      history: z
        .array(
          z.object({
            role: z.enum(['user', 'assistant']),
            text: z.string().max(1200),
          }),
        )
        .max(10)
        .optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please type a short question.' });
      return;
    }

    try {
      const reply = await runGeminiAssistant({
        systemInstruction: buildWebsiteAssistantPrompt(store.read()),
        message: parsed.data.message,
        history: parsed.data.history || [],
      });
      res.json({ reply });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach AI Assistant right now.';
      res.status(503).json({ error: msg });
    }
  });

  // Direct Pro / Plan Upgrade Inquiry (replaces manual UPI checkout for upgrades)
  router.post('/public/upgrade-inquiry', (req, res) => {
    const ip = req.ip || 'local';
    if (!checkRateLimit(`upgrade-inq:${ip}`, 15, 60_000)) {
      res.status(429).json({ error: 'Too many requests. Please wait a minute or WhatsApp us directly.' });
      return;
    }
    const schema = z.object({
      name: z.string().trim().min(2).max(100),
      email: z.string().trim().email().max(120),
      phone: z.string().trim().min(7).max(24),
      planId: z.enum(['pro', 'business', 'premium']),
      billingCycle: z.enum(['monthly', 'yearly']),
      note: z.string().trim().max(500).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Please complete all required fields.' });
      return;
    }

    const now = new Date().toISOString();
    const id = `upg_${crypto.randomUUID().slice(0, 8)}`;
    const priceInr = calculatePlanPrice(parsed.data.planId, parsed.data.billingCycle);
    const message = `[PLAN UPGRADE: ${parsed.data.planId.toUpperCase()} / ${parsed.data.billingCycle} · ₹${priceInr.toLocaleString('en-IN')}] ${parsed.data.note || 'Requested callback for plan activation.'}`;

    let createdRequest: UpgradeRequest | null = null;
    store.mutate((draft) => {
      if (!Array.isArray(draft.upgradeRequests)) {
        draft.upgradeRequests = [];
      }
      const matchedUser = draft.users.find(
        (u) => u.email.toLowerCase() === parsed.data.email.toLowerCase(),
      );
      createdRequest = {
        id,
        customerId: matchedUser?.id,
        name: parsed.data.name,
        email: parsed.data.email,
        phone: parsed.data.phone,
        planId: parsed.data.planId,
        billingCycle: parsed.data.billingCycle,
        amountInr: priceInr,
        note: parsed.data.note || undefined,
        status: 'pending',
        createdAt: now,
        updatedAt: now,
      };
      draft.upgradeRequests.unshift(createdRequest);
      draft.contactInquiries.unshift({
        id,
        name: parsed.data.name,
        email: parsed.data.email,
        phone: parsed.data.phone,
        message,
        createdAt: now,
      });
      // Notify all admins so they can reach out right away
      draft.users
        .filter((u) => u.role === 'admin' || u.role === 'super_admin')
        .forEach((adm) => {
          draft.notifications.unshift({
            id: `ntf_${crypto.randomUUID().slice(0, 8)}`,
            userId: adm.id,
            category: 'subscription',
            title: `Upgrade Request: ${parsed.data.planId.toUpperCase()} (${parsed.data.name})`,
            message: `${parsed.data.phone} · ${parsed.data.email} requested ${parsed.data.planId} (${parsed.data.billingCycle}).`,
            read: false,
            link: '/admin/upgrades',
            createdAt: now,
          });
        });
    });

    res.status(201).json({ ok: true, referenceId: id, request: createdRequest });
  });

  router.get('/public/qr/:slug', async (req, res) => {
    const slug = normalizeSlug(req.params.slug || '');
    if (!validateSlug(slug).valid) {
      res.status(400).json({ error: 'Invalid card slug for QR generation.' });
      return;
    }
    const url = `${buildCanonicalCardUrl(slug, `${req.protocol}://${req.get('host')}`)}?src=qr`;
    try {
      const dataUrl = await QRCode.toDataURL(url, {
        width: 512,
        margin: 2,
        color: { dark: '#0C0C0D', light: '#FFFFFF' },
      });
      res.json({ slug, url, dataUrl });
    } catch {
      res.status(500).json({ error: 'Unable to generate QR code.' });
    }
  });

  router.get('/public/vcard/:slug', (req, res) => {
    const slug = normalizeSlug(req.params.slug || '');
    const card = store.read().cards.find((c) => c.slug === slug && c.status === 'published' && c.isPublic);
    if (!card) {
      res.status(404).json({ error: 'Published card not found.' });
      return;
    }
    const vcf = generateVCardString(card);
    res.setHeader('Content-Type', 'text/vcard; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${card.slug}.vcf"`);
    res.send(vcf);
  });

  router.post('/public/contact', (req, res) => {
    const schema = z.object({
      name: z.string().trim().min(2).max(100),
      email: z.string().trim().email().max(120),
      phone: z.string().trim().max(24).optional(),
      message: z.string().trim().min(10).max(2000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Please complete all required fields.' });
      return;
    }
    const id = `inq_${crypto.randomUUID().slice(0, 8)}`;
    store.mutate((draft) => {
      draft.contactInquiries.unshift({
        id,
        ...parsed.data,
        createdAt: new Date().toISOString(),
      });
    });
    res.status(201).json({ ok: true, referenceId: id });
  });

  // ---------------------------------------------------------------------------
  // CUSTOMER PROTECTED ENDPOINTS (OWNERSHIP ENFORCED)
  // ---------------------------------------------------------------------------
  router.get('/cards', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.currentUser!;
    const lowerEmail = user.email.toLowerCase();
    const cards = store.read().cards
      .filter(
        (c) =>
          c.ownerId === user.id ||
          (user.emailVerified && c.ownerEmail && c.ownerEmail.toLowerCase() === lowerEmail),
      )
      .map(formatOwnerCard);
    res.json({ cards });
  });

  router.get('/cards/check-slug/:slug', requireAuth, (req: AuthenticatedRequest, res) => {
    const requestedType = req.query.cardType === 'personal' ? 'personal' : 'business';
    const baseNormalized = normalizeSlug(req.params.slug || '');
    const normalized =
      requestedType === 'personal'
        ? ensurePersonalCardSlug(baseNormalized)
        : baseNormalized;
    const check = validateSlug(normalized);
    if (!check.valid) {
      res.json({ available: false, normalized, reason: check.reason });
      return;
    }
    const excludeId = typeof req.query.excludeId === 'string' ? req.query.excludeId : undefined;
    const taken = store.read().cards.some((c) => c.slug === normalized && c.id !== excludeId);
    res.json({
      available: !taken,
      normalized,
      reason: taken ? 'This slug is already claimed by another card.' : undefined,
    });
  });

  router.post('/cards', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.currentUser!;
    const cardType = sanitizeCardType(req.body?.cardType);
    const inputSlug = normalizeSlug(req.body?.slug || req.body?.title || `card-${Date.now()}`);
    const rawSlug =
      cardType === 'personal'
        ? ensurePersonalCardSlug(inputSlug, req.body?.profile?.fullName || user.fullName)
        : inputSlug;
    const slugCheck = validateSlug(rawSlug);
    if (!slugCheck.valid) {
      res.status(400).json({ error: slugCheck.reason });
      return;
    }
    const db = store.read();
    if (db.cards.some((c) => c.slug === rawSlug)) {
      res.status(409).json({ error: `Slug "${rawSlug}" is already in use.` });
      return;
    }

    const now = new Date().toISOString();
    const card: DigitalCard = {
      id: `card_${crypto.randomUUID().slice(0, 10)}`,
      ownerId: user.id,
      ownerEmail: user.email,
      slug: rawSlug,
      title: String(req.body?.title || `${user.fullName} Card`).slice(0, 120),
      status: req.body?.status === 'published' ? 'published' : 'draft',
      isPublic: req.body?.status === 'published',
      templateId: req.body?.templateId || 'orange-tech',
      language: req.body?.language || 'en',
      profile: {
        fullName: String(req.body?.profile?.fullName || user.fullName).slice(0, 120),
        fullNameHi: req.body?.profile?.fullNameHi || '',
        jobTitle: String(req.body?.profile?.jobTitle || 'Founder / Professional').slice(0, 120),
        jobTitleHi: req.body?.profile?.jobTitleHi || '',
        bio: String(req.body?.profile?.bio || '').slice(0, 600),
        bioHi: req.body?.profile?.bioHi || '',
        profileImage: normalizeOptionalSafeImage(req.body?.profile?.profileImage),
        coverImage: normalizeOptionalSafeImage(req.body?.profile?.coverImage),
      },
      business: {
        businessName: String(req.body?.business?.businessName || user.businessName || 'My Business').slice(0, 120),
        businessNameHi: req.body?.business?.businessNameHi || '',
        businessLogo: normalizeOptionalSafeImage(req.body?.business?.businessLogo),
        tagline: String(req.body?.business?.tagline || '').slice(0, 200),
        category: req.body?.business?.category || 'startup',
        address: String(req.body?.business?.address || '').slice(0, 240),
        addressHi: req.body?.business?.addressHi || '',
        businessHours: String(req.body?.business?.businessHours || '').slice(0, 120),
      },
      contact: sanitizeContactInfo(req.body?.contact, {
        phone: user.phone || '',
        whatsapp: user.phone || '',
        email: user.email,
        website: '',
      }),
      socialLinks: Array.isArray(req.body?.socialLinks)
        ? req.body.socialLinks.filter((l: { url?: string }) => !l?.url || validateSafeUrl(l.url))
        : [],
      sections: Array.isArray(req.body?.sections) ? req.body.sections : [],
      services: sanitizeCardServices(req.body?.services),
      gallery: sanitizeCardGallery(req.body?.gallery),
      agentConfig: sanitizeAgentConfig(req.body?.agentConfig),
      department: typeof req.body?.department === 'string' ? req.body.department.trim().slice(0, 60) : undefined,
      cardType,
      linkedCardId:
        typeof req.body?.linkedCardId === 'string' &&
        db.cards.some(
          (c) =>
            c.id === req.body.linkedCardId &&
            (c.ownerId === user.id ||
              (user.emailVerified && c.ownerEmail?.toLowerCase() === user.email.toLowerCase())),
        )
          ? req.body.linkedCardId
          : undefined,
      personalInfo: sanitizePersonalInfo(req.body?.personalInfo),
      nfcLanding: sanitizeNfcLanding(req.body?.nfcLanding),
      theme: req.body?.theme || {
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
    };

    store.mutate((draft) => {
      draft.cards.unshift(card);
    });
    recordAudit(user.id, user.role, 'card.created', 'digital_card', card.id, 'success');
    res.status(201).json({ card: formatOwnerCard(card) });
  });

  router.put('/cards/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.currentUser!;
    const cardId = req.params.id;
    const db = store.read();
    const existing = db.cards.find((c) => c.id === cardId);
    if (!existing) {
      res.status(404).json({ error: 'Card not found.' });
      return;
    }
    const ownsByEmail =
      user.emailVerified &&
      Boolean(existing.ownerEmail) &&
      existing.ownerEmail!.toLowerCase() === user.email.toLowerCase();
    if (existing.ownerId !== user.id && !ownsByEmail) {
      res.status(403).json({ error: 'You do not have permission to edit this card.' });
      return;
    }

    // Optimistic concurrency check
    if (typeof req.body?.expectedVersion === 'number' && req.body.expectedVersion !== existing.version) {
      res.status(409).json({
        error: 'Version conflict: this card was updated elsewhere. Reload the latest version before saving.',
        latestVersion: existing.version,
      });
      return;
    }

    const nextCardType = req.body?.cardType !== undefined ? sanitizeCardType(req.body.cardType) : (existing.cardType || 'business');
    const candidateSlug = req.body?.slug ? normalizeSlug(req.body.slug) : existing.slug;
    const nextSlug =
      nextCardType === 'personal'
        ? ensurePersonalCardSlug(candidateSlug, req.body?.profile?.fullName || existing.profile.fullName)
        : candidateSlug;
    if (nextSlug !== existing.slug) {
      const slugCheck = validateSlug(nextSlug);
      if (!slugCheck.valid) {
        res.status(400).json({ error: slugCheck.reason });
        return;
      }
      if (db.cards.some((c) => c.slug === nextSlug && c.id !== cardId)) {
        res.status(409).json({ error: `Slug "${nextSlug}" is already taken.` });
        return;
      }
    }

    const now = new Date().toISOString();
    const stripLargeDataUrl = (val?: string) =>
      val && val.startsWith('data:image/') && val.length > 2048 ? '' : val || '';
    const snapshot = {
      profile: {
        ...existing.profile,
        profileImage: stripLargeDataUrl(existing.profile.profileImage),
        coverImage: stripLargeDataUrl(existing.profile.coverImage),
      },
      business: {
        ...existing.business,
        businessLogo: stripLargeDataUrl(existing.business.businessLogo),
      },
      contact: existing.contact,
      socialLinks: existing.socialLinks,
      sections: existing.sections,
      templateId: existing.templateId,
      theme: existing.theme,
    };

    const allowedStatuses = new Set(['draft', 'published', 'unpublished', 'archived']);
    const updated = store.mutate((draft) => {
      const idx = draft.cards.findIndex((c) => c.id === cardId);
      const curr = draft.cards[idx];
      const requestedStatus = req.body?.status;
      const nextStatus: DigitalCard['status'] = allowedStatuses.has(requestedStatus)
        ? requestedStatus
        : curr.status;
      const nextCard: DigitalCard = {
        ...curr,
        ownerId: user.id,
        ownerEmail: curr.ownerEmail || user.email,
        slug: nextSlug,
        title: req.body?.title ? String(req.body.title).slice(0, 120) : curr.title,
        status: nextStatus,
        isPublic: nextStatus === 'published',
        templateId: req.body?.templateId || curr.templateId,
        language: req.body?.language || curr.language,
        profile: req.body?.profile
          ? {
              ...curr.profile,
              ...req.body.profile,
              profileImage: normalizeOptionalSafeImage(req.body.profile.profileImage, curr.profile.profileImage),
              coverImage: normalizeOptionalSafeImage(req.body.profile.coverImage, curr.profile.coverImage),
            }
          : curr.profile,
        business: req.body?.business
          ? {
              ...curr.business,
              ...req.body.business,
              businessLogo: normalizeOptionalSafeImage(req.body.business.businessLogo, curr.business.businessLogo),
            }
          : curr.business,
        contact: req.body?.contact !== undefined ? sanitizeContactInfo(req.body.contact, curr.contact) : curr.contact,
        socialLinks: Array.isArray(req.body?.socialLinks)
          ? req.body.socialLinks.filter((l: { url?: string }) => !l?.url || validateSafeUrl(l.url))
          : curr.socialLinks,
        sections: Array.isArray(req.body?.sections) ? req.body.sections : curr.sections,
        services: Array.isArray(req.body?.services) ? sanitizeCardServices(req.body.services) : curr.services,
        gallery: Array.isArray(req.body?.gallery) ? sanitizeCardGallery(req.body.gallery) : curr.gallery,
        agentConfig: req.body?.agentConfig !== undefined ? sanitizeAgentConfig(req.body.agentConfig) : curr.agentConfig,
        department: typeof req.body?.department === 'string' ? req.body.department.trim().slice(0, 60) : curr.department,
        cardType: nextCardType,
        linkedCardId:
          typeof req.body?.linkedCardId === 'string' &&
          req.body.linkedCardId !== cardId &&
          draft.cards.some(
            (c) =>
              c.id === req.body.linkedCardId &&
              (c.ownerId === user.id ||
                (user.emailVerified && c.ownerEmail?.toLowerCase() === user.email.toLowerCase())),
          )
            ? req.body.linkedCardId
            : curr.linkedCardId,
        personalInfo: req.body?.personalInfo !== undefined ? sanitizePersonalInfo(req.body.personalInfo, curr.personalInfo) : curr.personalInfo,
        nfcLanding: req.body?.nfcLanding !== undefined ? sanitizeNfcLanding(req.body.nfcLanding) : curr.nfcLanding,
        theme: req.body?.theme || curr.theme,
        version: curr.version + 1,
        versions: [
          {
            version: curr.version,
            savedAt: curr.updatedAt,
            summary: `Version ${curr.version}`,
            snapshot,
          },
          ...curr.versions,
        ].slice(0, 10),
        updatedAt: now,
      };
      draft.cards[idx] = nextCard;
      return nextCard;
    });

    recordAudit(user.id, user.role, 'card.updated', 'digital_card', cardId, 'success');
    res.json({ card: formatOwnerCard(updated) });
  });

  // One-click separate companion card creator (Business <-> Personal on the same account)
  router.post('/cards/:id/create-paired', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.currentUser!;
    const sourceId = req.params.id;
    const db = store.read();
    const source = db.cards.find((c) => c.id === sourceId);
    if (!source) {
      res.status(404).json({ error: 'Source card not found.' });
      return;
    }
    const ownsSource =
      source.ownerId === user.id ||
      (user.emailVerified &&
        Boolean(source.ownerEmail) &&
        source.ownerEmail!.toLowerCase() === user.email.toLowerCase());
    if (!ownsSource) {
      res.status(403).json({ error: 'You do not have permission to pair this card.' });
      return;
    }

    const sourceType: CardType = source.cardType === 'personal' ? 'personal' : 'business';
    const targetType: CardType = sourceType === 'personal' ? 'business' : 'personal';

    // If already linked to an existing card owned by the same user, return it directly
    if (source.linkedCardId) {
      const existingPaired = db.cards.find(
        (c) =>
          c.id === source.linkedCardId &&
          (c.ownerId === user.id ||
            (user.emailVerified && c.ownerEmail?.toLowerCase() === user.email.toLowerCase())),
      );
      if (existingPaired) {
        res.json({ card: formatOwnerCard(existingPaired), alreadyExists: true });
        return;
      }
    }

    const baseName = source.profile.fullName || user.fullName || 'my-card';
    const baseSlug = stripPersonalSlugSuffix(source.slug || baseName);
    let candidateSlug =
      targetType === 'personal' ? ensurePersonalCardSlug(baseSlug, baseName) : baseSlug;
    let attempt = 0;
    while (db.cards.some((c) => c.slug === candidateSlug) && attempt < 10) {
      const rand = Math.random().toString(36).slice(2, 5);
      candidateSlug =
        targetType === 'personal'
          ? ensurePersonalCardSlug(`${baseSlug.slice(0, 32)}-${rand}`, baseName)
          : `${baseSlug.slice(0, 38)}-${rand}`;
      attempt += 1;
    }
    if (db.cards.some((c) => c.slug === candidateSlug)) {
      res.status(409).json({ error: 'Could not allocate a unique slug. Please try again.' });
      return;
    }

    const now = new Date().toISOString();
    const pairedCard: DigitalCard = {
      id: `card_${crypto.randomUUID().slice(0, 10)}`,
      ownerId: user.id,
      ownerEmail: user.email,
      slug: candidateSlug,
      title:
        targetType === 'personal'
          ? `${source.profile.fullName || user.fullName} — Personal Card`
          : `${user.businessName || source.profile.fullName || user.fullName} — Business Card`,
      status: 'draft',
      isPublic: false,
      templateId: source.templateId || 'orange-tech',
      language: source.language || 'bilingual',
      cardType: targetType,
      linkedCardId: source.id,
      profile: {
        fullName: source.profile.fullName || user.fullName,
        fullNameHi: source.profile.fullNameHi || '',
        jobTitle:
          targetType === 'personal'
            ? source.profile.jobTitle || 'Personal Identity Card'
            : source.profile.jobTitle || 'Founder / Professional',
        jobTitleHi: source.profile.jobTitleHi || '',
        bio: '',
        bioHi: '',
        profileImage: source.profile.profileImage || '',
        coverImage: '',
      },
      business: {
        businessName:
          targetType === 'personal'
            ? 'Personal ID'
            : user.businessName || source.profile.fullName || 'My Business',
        businessNameHi: '',
        businessLogo: '',
        tagline: '',
        category: targetType === 'personal' ? 'individual' : source.business.category || 'startup',
        address: '',
        addressHi: '',
        businessHours: targetType === 'personal' ? '' : 'Mon – Sat · 10:00 AM – 7:00 PM',
      },
      contact: {
        phone: source.contact.phone || user.phone || '',
        whatsapp: source.contact.whatsapp || source.contact.phone || user.phone || '',
        email: source.contact.email || user.email,
        website: targetType === 'personal' ? '' : source.contact.website || '',
      },
      socialLinks: [],
      sections: [],
      services: [],
      gallery: [],
      personalInfo:
        targetType === 'personal'
          ? {
              hideAllSensitive: false,
              visibility: {},
              documents: [],
            }
          : undefined,
      theme: { ...source.theme },
      version: 1,
      versions: [],
      createdAt: now,
      updatedAt: now,
    };

    store.mutate((draft) => {
      draft.cards.unshift(pairedCard);
      const srcTarget = draft.cards.find((c) => c.id === source.id);
      if (srcTarget) {
        srcTarget.linkedCardId = pairedCard.id;
        srcTarget.updatedAt = now;
      }
    });

    recordAudit(user.id, user.role, 'card.paired_created', 'digital_card', pairedCard.id, 'success');
    res.status(201).json({ card: formatOwnerCard(pairedCard), alreadyExists: false });
  });

  // One-click owner status toggle (publish / unpublish / draft) without full-payload version race
  router.patch('/cards/:id/status', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.currentUser!;
    const cardId = req.params.id;
    const schema = z.object({
      status: z.enum(['draft', 'published', 'unpublished', 'archived']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid card status.' });
      return;
    }

    const existing = store.read().cards.find((c) => c.id === cardId);
    if (!existing) {
      res.status(404).json({ error: 'Card not found.' });
      return;
    }
    const ownsByEmail =
      user.emailVerified &&
      Boolean(existing.ownerEmail) &&
      existing.ownerEmail!.toLowerCase() === user.email.toLowerCase();
    if (existing.ownerId !== user.id && !ownsByEmail) {
      res.status(403).json({ error: 'You do not have permission to update this card.' });
      return;
    }

    const updated = store.mutate((draft) => {
      const target = draft.cards.find((c) => c.id === cardId);
      if (!target) return null;
      target.ownerId = user.id;
      target.ownerEmail = target.ownerEmail || user.email;
      target.status = parsed.data.status;
      target.isPublic = parsed.data.status === 'published';
      target.updatedAt = new Date().toISOString();
      target.version += 1;
      return target;
    });

    recordAudit(user.id, user.role, `card.status_${parsed.data.status}`, 'digital_card', cardId, 'success');
    res.json({ card: updated ? formatOwnerCard(updated) : null });
  });

  router.delete('/cards/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.currentUser!;
    const cardId = req.params.id;
    const existing = store.read().cards.find((c) => c.id === cardId);
    if (!existing) {
      res.status(404).json({ error: 'Card not found.' });
      return;
    }
    const ownsByEmail =
      user.emailVerified &&
      Boolean(existing.ownerEmail) &&
      existing.ownerEmail!.toLowerCase() === user.email.toLowerCase();
    if (existing.ownerId !== user.id && !ownsByEmail) {
      res.status(403).json({ error: 'You cannot delete another customer’s card.' });
      return;
    }
    store.mutate((draft) => {
      draft.cards = draft.cards.filter((c) => c.id !== cardId);
    });
    recordAudit(user.id, user.role, 'card.deleted', 'digital_card', cardId, 'success');
    res.json({ ok: true });
  });

  // Restore/hydrate cards from persistent Firestore cloud backup back into server store after app updates
  router.post('/cards/sync', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.currentUser!;
    const userEmailLower = user.email.toLowerCase();
    const isAdminUser = user.role === 'admin' || user.role === 'super_admin';
    const incomingList = Array.isArray(req.body?.cards) ? (req.body.cards as DigitalCard[]).slice(0, 100) : [];
    if (incomingList.length === 0) {
      res.json({
        synced: 0,
        cards: store.read().cards.filter(
          (c) =>
            isAdminUser ||
            c.ownerId === user.id ||
            (user.emailVerified && c.ownerEmail && c.ownerEmail.toLowerCase() === userEmailLower),
        ),
      });
      return;
    }

    let synced = 0;
    store.mutate((draft) => {
      for (const raw of incomingList) {
        if (!raw || typeof raw.id !== 'string' || typeof raw.slug !== 'string') continue;
        const cleanId = raw.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
        const cleanSlug = normalizeSlug(raw.slug);
        if (!cleanId || cleanSlug.length < 3) continue;

        const rawEmail = raw.ownerEmail ? String(raw.ownerEmail).trim().slice(0, 120) : '';
        const rawEmailLower = rawEmail.toLowerCase();

        const existingById = draft.cards.find((c) => c.id === cleanId);
        if (existingById) {
          const emailMatchesVerified =
            user.emailVerified &&
            Boolean(existingById.ownerEmail) &&
            existingById.ownerEmail!.toLowerCase() === userEmailLower;
          if (existingById.ownerId !== user.id && !isAdminUser && !emailMatchesVerified) continue;

          // Re-bind card back to this verified owner ID when matched by email after an update
          if (emailMatchesVerified && existingById.ownerId !== user.id) {
            existingById.ownerId = user.id;
            existingById.ownerEmail = user.email;
          }

          const incomingMs = Date.parse(raw.updatedAt || '') || 0;
          const existingMs = Date.parse(existingById.updatedAt || '') || 0;
          const sanitizedIncoming: DigitalCard = {
            ...existingById,
            ...raw,
            slug: cleanSlug,
            title: (raw.title || existingById.title).slice(0, 160),
            status: ['draft', 'published', 'unpublished', 'expired', 'archived'].includes(raw.status)
              ? raw.status
              : existingById.status,
            isPublic:
              (['draft', 'published', 'unpublished', 'expired', 'archived'].includes(raw.status)
                ? raw.status
                : existingById.status) === 'published',
            templateId: raw.templateId || existingById.templateId,
            language: raw.language || existingById.language,
            profile: raw.profile
              ? {
                  ...raw.profile,
                  profileImage: normalizeOptionalSafeImage(raw.profile.profileImage),
                  coverImage: normalizeOptionalSafeImage(raw.profile.coverImage),
                }
              : existingById.profile,
            business: raw.business
              ? {
                  ...raw.business,
                  businessLogo: normalizeOptionalSafeImage(raw.business.businessLogo),
                }
              : existingById.business,
            contact: raw.contact || existingById.contact,
            socialLinks: Array.isArray(raw.socialLinks) ? raw.socialLinks.slice(0, 30) : existingById.socialLinks,
            sections: Array.isArray(raw.sections) ? raw.sections.slice(0, 30) : existingById.sections,
            services: Array.isArray(raw.services) ? sanitizeCardServices(raw.services) : undefined,
            gallery: Array.isArray(raw.gallery) ? sanitizeCardGallery(raw.gallery) : undefined,
            agentConfig: raw.agentConfig !== undefined ? sanitizeAgentConfig(raw.agentConfig) : existingById.agentConfig,
            cardType: raw.cardType !== undefined ? sanitizeCardType(raw.cardType) : existingById.cardType,
            linkedCardId:
              typeof raw.linkedCardId === 'string' && raw.linkedCardId.trim()
                ? raw.linkedCardId.trim().slice(0, 128)
                : existingById.linkedCardId,
            department:
              typeof raw.department === 'string' ? raw.department.trim().slice(0, 60) : existingById.department,
            nfcLanding: raw.nfcLanding !== undefined ? sanitizeNfcLanding(raw.nfcLanding) : existingById.nfcLanding,
            personalInfo:
              raw.personalInfo !== undefined
                ? sanitizePersonalInfo(raw.personalInfo, existingById.personalInfo)
                : existingById.personalInfo,
            theme: raw.theme || existingById.theme,
            version: Math.max(existingById.version, Number(raw.version) || 1),
            updatedAt: raw.updatedAt || existingById.updatedAt,
          };

          if (incomingMs >= existingMs) {
            Object.assign(existingById, mergeCardSafely(existingById, sanitizedIncoming));
            synced += 1;
          } else {
            // Backfill any missing images/personal fields from incoming without reverting newer server state
            const backfilled = mergeCardSafely(sanitizedIncoming, existingById);
            Object.assign(existingById, backfilled);
            synced += 1;
          }
          continue;
        }

        const slugConflict = draft.cards.find((c) => c.slug === cleanSlug);
        const finalSlug =
          slugConflict && slugConflict.ownerId !== user.id && !isAdminUser
            ? `${cleanSlug.slice(0, 50)}-${cleanId.slice(-4).toLowerCase()}`
            : cleanSlug;
        const status = ['draft', 'published', 'unpublished', 'expired', 'archived'].includes(raw.status)
          ? raw.status
          : 'draft';

        // Match real registered account by email when admin restores another user's card
        const matchedUser =
          isAdminUser && rawEmailLower
            ? draft.users.find((u) => u.email.toLowerCase() === rawEmailLower)
            : undefined;
        const resolvedOwnerId = isAdminUser
          ? matchedUser?.id || (raw.ownerId ? String(raw.ownerId).slice(0, 128) : user.id)
          : user.id;

        const restoredCard: DigitalCard = {
          id: cleanId,
          ownerId: resolvedOwnerId,
          ownerEmail: rawEmail || user.email,
          slug: finalSlug,
          title: (raw.title || raw.profile?.fullName || 'Digital Card').slice(0, 160),
          status,
          isPublic: status === 'published',
          templateId: raw.templateId || 'orange-tech',
          language: raw.language || 'en',
          profile: raw.profile
            ? {
                ...raw.profile,
                profileImage: normalizeOptionalSafeImage(raw.profile.profileImage),
                coverImage: normalizeOptionalSafeImage(raw.profile.coverImage),
              }
            : { fullName: 'Card Owner', jobTitle: '', bio: '' },
          business: raw.business
            ? {
                ...raw.business,
                businessLogo: normalizeOptionalSafeImage(raw.business.businessLogo),
              }
            : { businessName: '', category: 'individual', address: '' },
          contact: raw.contact || { phone: '', whatsapp: '', email: rawEmail || user.email },
          socialLinks: Array.isArray(raw.socialLinks) ? raw.socialLinks.slice(0, 30) : [],
          sections: Array.isArray(raw.sections) ? raw.sections.slice(0, 30) : [],
          services: sanitizeCardServices(raw.services),
          gallery: sanitizeCardGallery(raw.gallery),
          agentConfig: sanitizeAgentConfig(raw.agentConfig),
          cardType: sanitizeCardType(raw.cardType),
          linkedCardId:
            typeof raw.linkedCardId === 'string' && raw.linkedCardId.trim()
              ? raw.linkedCardId.trim().slice(0, 128)
              : undefined,
          department: typeof raw.department === 'string' ? raw.department.trim().slice(0, 60) : undefined,
          personalInfo: sanitizePersonalInfo(raw.personalInfo),
          nfcLanding: sanitizeNfcLanding(raw.nfcLanding),
          theme: raw.theme || {
            backgroundColor: '#090B12',
            surfaceColor: '#111524',
            textColor: '#FFFFFF',
            accentColor: '#4F46E5',
            borderRadius: 'lg',
            buttonStyle: 'solid',
            fontScale: 'standard',
          },
          version: Math.max(1, Number(raw.version) || 1),
          versions: [],
          createdAt: raw.createdAt || new Date().toISOString(),
          updatedAt: raw.updatedAt || new Date().toISOString(),
          analytics: raw.analytics,
        };
        draft.cards.push(restoredCard);
        synced += 1;
      }
    });

    const visibleCards = store.read().cards.filter(
      (c) =>
        isAdminUser ||
        c.ownerId === user.id ||
        (user.emailVerified && c.ownerEmail && c.ownerEmail.toLowerCase() === userEmailLower),
    );
    res.json({ synced, cards: visibleCards });
  });

  // Unified full-backup hydration endpoint (cards, messages, orders, support tickets, upgrade requests)
  router.post('/sync/restore', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.currentUser!;
    const userEmailLower = user.email.toLowerCase();
    const isAdminUser = user.role === 'admin' || user.role === 'super_admin';

    const incomingCards = Array.isArray(req.body?.cards) ? (req.body.cards as DigitalCard[]).slice(0, 150) : [];
    const incomingMessages = Array.isArray(req.body?.cardMessages)
      ? (req.body.cardMessages as CardMessage[]).slice(0, 300)
      : [];
    const incomingOrders = Array.isArray(req.body?.orders) ? (req.body.orders as OrderRecord[]).slice(0, 200) : [];
    const incomingTickets = Array.isArray(req.body?.supportTickets)
      ? (req.body.supportTickets as SupportTicket[]).slice(0, 200)
      : [];
    const incomingUpgrades =
      isAdminUser && Array.isArray(req.body?.upgradeRequests)
        ? (req.body.upgradeRequests as UpgradeRequest[]).slice(0, 200)
        : [];
    const incomingUsers =
      isAdminUser && Array.isArray(req.body?.users)
        ? (req.body.users as Array<Partial<UserAccount> & { uid?: string }>).slice(0, 500)
        : [];
    const incomingGrants =
      isAdminUser && Array.isArray(req.body?.subscriptionGrants)
        ? (req.body.subscriptionGrants as Array<{
            id: string;
            customerEmail: string;
            planId: PlanId;
            billingCycle: 'monthly' | 'yearly';
            status: 'active' | 'expired' | 'cancelled';
            paymentMethod?: 'whatsapp' | 'manual_upi';
            paymentRef?: string;
            amountInr?: number;
            startedAt?: string;
            expiresAt?: string;
            activatedBy?: string;
            updatedAt?: string;
          }>).slice(0, 300)
        : [];

    const counts = { cards: 0, messages: 0, orders: 0, tickets: 0, upgrades: 0, users: 0, payments: 0 };

    store.mutate((draft) => {
      // 1. Cards (with verified email re-binding so cards stay on the exact owner account)
      for (const raw of incomingCards) {
        if (!raw || typeof raw.id !== 'string' || typeof raw.slug !== 'string') continue;
        const cleanId = raw.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
        const cleanSlug = normalizeSlug(raw.slug);
        if (!cleanId || cleanSlug.length < 3) continue;

        const rawEmail = raw.ownerEmail ? String(raw.ownerEmail).trim().slice(0, 120) : '';
        const rawEmailLower = rawEmail.toLowerCase();
        const existing = draft.cards.find((c) => c.id === cleanId);

        if (existing) {
          const emailMatchesVerified =
            user.emailVerified &&
            Boolean(existing.ownerEmail) &&
            existing.ownerEmail!.toLowerCase() === userEmailLower;
          if (existing.ownerId !== user.id && !isAdminUser && !emailMatchesVerified) continue;
          if (emailMatchesVerified && existing.ownerId !== user.id) {
            existing.ownerId = user.id;
            existing.ownerEmail = user.email;
          }
          const incomingMs = Date.parse(raw.updatedAt || '') || 0;
          const existingMs = Date.parse(existing.updatedAt || '') || 0;
          const sanitizedIncoming: DigitalCard = {
            ...existing,
            ...raw,
            slug: cleanSlug,
            title: (raw.title || existing.title).slice(0, 160),
            status: ['draft', 'published', 'unpublished', 'expired', 'archived'].includes(raw.status)
              ? raw.status
              : existing.status,
            isPublic:
              (['draft', 'published', 'unpublished', 'expired', 'archived'].includes(raw.status)
                ? raw.status
                : existing.status) === 'published',
            templateId: raw.templateId || existing.templateId,
            language: raw.language || existing.language,
            profile: raw.profile
              ? {
                  ...raw.profile,
                  profileImage: normalizeOptionalSafeImage(raw.profile.profileImage),
                  coverImage: normalizeOptionalSafeImage(raw.profile.coverImage),
                }
              : existing.profile,
            business: raw.business
              ? {
                  ...raw.business,
                  businessLogo: normalizeOptionalSafeImage(raw.business.businessLogo),
                }
              : existing.business,
            contact: raw.contact || existing.contact,
            socialLinks: Array.isArray(raw.socialLinks) ? raw.socialLinks.slice(0, 30) : existing.socialLinks,
            sections: Array.isArray(raw.sections) ? raw.sections.slice(0, 30) : existing.sections,
            services: Array.isArray(raw.services) ? sanitizeCardServices(raw.services) : undefined,
            gallery: Array.isArray(raw.gallery) ? sanitizeCardGallery(raw.gallery) : undefined,
            agentConfig: raw.agentConfig !== undefined ? sanitizeAgentConfig(raw.agentConfig) : existing.agentConfig,
            cardType: raw.cardType !== undefined ? sanitizeCardType(raw.cardType) : existing.cardType,
            linkedCardId:
              typeof raw.linkedCardId === 'string' && raw.linkedCardId.trim()
                ? raw.linkedCardId.trim().slice(0, 128)
                : existing.linkedCardId,
            department:
              typeof raw.department === 'string' ? raw.department.trim().slice(0, 60) : existing.department,
            nfcLanding: raw.nfcLanding !== undefined ? sanitizeNfcLanding(raw.nfcLanding) : existing.nfcLanding,
            personalInfo:
              raw.personalInfo !== undefined
                ? sanitizePersonalInfo(raw.personalInfo, existing.personalInfo)
                : existing.personalInfo,
            theme: raw.theme || existing.theme,
            version: Math.max(existing.version, Number(raw.version) || 1),
            updatedAt: raw.updatedAt || existing.updatedAt,
          };

          if (incomingMs > existingMs) {
            Object.assign(existing, mergeCardSafely(existing, sanitizedIncoming));
            counts.cards += 1;
          } else {
            // Backfill missing images/personal fields even when server copy is newer
            Object.assign(existing, mergeCardSafely(sanitizedIncoming, existing));
          }
          continue;
        }

        const matchedUser =
          isAdminUser && rawEmailLower
            ? draft.users.find((u) => u.email.toLowerCase() === rawEmailLower)
            : undefined;
        const resolvedOwnerId = isAdminUser
          ? matchedUser?.id || (raw.ownerId ? String(raw.ownerId).slice(0, 128) : user.id)
          : user.id;
        const slugConflict = draft.cards.find((c) => c.slug === cleanSlug);
        const finalSlug =
          slugConflict && slugConflict.ownerId !== resolvedOwnerId && !isAdminUser
            ? `${cleanSlug.slice(0, 50)}-${cleanId.slice(-4).toLowerCase()}`
            : cleanSlug;
        const status = ['draft', 'published', 'unpublished', 'expired', 'archived'].includes(raw.status)
          ? raw.status
          : 'draft';

        draft.cards.push({
          id: cleanId,
          ownerId: resolvedOwnerId,
          ownerEmail: rawEmail || user.email,
          slug: finalSlug,
          title: (raw.title || raw.profile?.fullName || 'Digital Card').slice(0, 160),
          status,
          isPublic: status === 'published',
          templateId: raw.templateId || 'orange-tech',
          language: raw.language || 'en',
          profile: raw.profile
            ? {
                ...raw.profile,
                profileImage: normalizeOptionalSafeImage(raw.profile.profileImage),
                coverImage: normalizeOptionalSafeImage(raw.profile.coverImage),
              }
            : { fullName: 'Card Owner', jobTitle: '', bio: '' },
          business: raw.business
            ? {
                ...raw.business,
                businessLogo: normalizeOptionalSafeImage(raw.business.businessLogo),
              }
            : { businessName: '', category: 'individual', address: '' },
          contact: raw.contact || { phone: '', whatsapp: '', email: rawEmail || user.email },
          socialLinks: Array.isArray(raw.socialLinks) ? raw.socialLinks.slice(0, 30) : [],
          sections: Array.isArray(raw.sections) ? raw.sections.slice(0, 30) : [],
          services: sanitizeCardServices(raw.services),
          gallery: sanitizeCardGallery(raw.gallery),
          agentConfig: sanitizeAgentConfig(raw.agentConfig),
          cardType: sanitizeCardType(raw.cardType),
          linkedCardId:
            typeof raw.linkedCardId === 'string' && raw.linkedCardId.trim()
              ? raw.linkedCardId.trim().slice(0, 128)
              : undefined,
          department: typeof raw.department === 'string' ? raw.department.trim().slice(0, 60) : undefined,
          personalInfo: sanitizePersonalInfo(raw.personalInfo),
          nfcLanding: sanitizeNfcLanding(raw.nfcLanding),
          theme: raw.theme || {
            backgroundColor: '#090B12',
            surfaceColor: '#111524',
            textColor: '#FFFFFF',
            accentColor: '#4F46E5',
            borderRadius: 'lg',
            buttonStyle: 'solid',
            fontScale: 'standard',
          },
          version: Math.max(1, Number(raw.version) || 1),
          versions: [],
          createdAt: raw.createdAt || new Date().toISOString(),
          updatedAt: raw.updatedAt || new Date().toISOString(),
          analytics: raw.analytics,
        });
        counts.cards += 1;
      }

      // 2. Card Messages (strictly tied to owned cards or admin)
      for (const msg of incomingMessages) {
        if (!msg || typeof msg.id !== 'string' || typeof msg.cardId !== 'string') continue;
        const cleanMsgId = msg.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
        const card = draft.cards.find((c) => c.id === msg.cardId);
        if (!card) continue;
        const ownsCard =
          isAdminUser ||
          card.ownerId === user.id ||
          (user.emailVerified && card.ownerEmail && card.ownerEmail.toLowerCase() === userEmailLower);
        if (!ownsCard) continue;

        const existingMsg = draft.cardMessages.find((m) => m.id === cleanMsgId);
        if (existingMsg) {
          if (msg.read && !existingMsg.read) existingMsg.read = true;
          continue;
        }
        draft.cardMessages.push({
          id: cleanMsgId,
          cardId: card.id,
          cardSlug: card.slug,
          cardTitle: (msg.cardTitle || card.title).slice(0, 160),
          ownerId: card.ownerId,
          senderName: String(msg.senderName || '').slice(0, 100),
          senderPhone: String(msg.senderPhone || '').slice(0, 30),
          senderEmail: msg.senderEmail ? String(msg.senderEmail).slice(0, 120) : undefined,
          message: String(msg.message || '').slice(0, 2000),
          read: Boolean(msg.read),
          createdAt: msg.createdAt || new Date().toISOString(),
        });
        counts.messages += 1;
      }

      // 3. Orders
      for (const ord of incomingOrders) {
        if (!ord || typeof ord.id !== 'string' || typeof ord.productName !== 'string') continue;
        const cleanId = ord.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
        const existing = draft.orders.find((o) => o.id === cleanId);
        if (existing) {
          if (!isAdminUser && existing.customerId !== user.id) continue;
          const incMs = Date.parse(ord.updatedAt || '') || 0;
          const extMs = Date.parse(existing.updatedAt || '') || 0;
          if (incMs > extMs) {
            existing.status = ord.status || existing.status;
            existing.paymentStatus = ord.paymentStatus || existing.paymentStatus;
            if (Array.isArray(ord.history) && ord.history.length >= existing.history.length) {
              existing.history = ord.history.slice(0, 50);
            }
            existing.updatedAt = ord.updatedAt || existing.updatedAt;
            counts.orders += 1;
          }
          continue;
        }
        const resolvedCustomerId = isAdminUser ? String(ord.customerId || user.id).slice(0, 128) : user.id;
        draft.orders.push({
          id: cleanId,
          customerId: resolvedCustomerId,
          customerName: String(ord.customerName || user.fullName).slice(0, 120),
          productId: String(ord.productId || 'custom').slice(0, 128),
          productName: String(ord.productName).slice(0, 160),
          quantity: Math.max(1, Math.min(1000, Number(ord.quantity) || 1)),
          unitPriceMinor: Math.max(0, Number(ord.unitPriceMinor) || 0),
          totalPriceMinor: Math.max(0, Number(ord.totalPriceMinor) || 0),
          currency: 'INR',
          status: ord.status || 'pending',
          paymentStatus: ord.paymentStatus || 'unpaid',
          shippingAddress: String(ord.shippingAddress || '').slice(0, 500),
          notes: ord.notes ? String(ord.notes).slice(0, 500) : undefined,
          history: Array.isArray(ord.history) ? ord.history.slice(0, 50) : [],
          createdAt: ord.createdAt || new Date().toISOString(),
          updatedAt: ord.updatedAt || new Date().toISOString(),
        });
        counts.orders += 1;
      }

      // 4. Support Tickets
      for (const tkt of incomingTickets) {
        if (!tkt || typeof tkt.id !== 'string' || typeof tkt.subject !== 'string') continue;
        const cleanId = tkt.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
        const existing = draft.supportTickets.find((t) => t.id === cleanId);
        if (existing) {
          if (!isAdminUser && existing.customerId !== user.id) continue;
          const incMs = Date.parse(tkt.updatedAt || '') || 0;
          const extMs = Date.parse(existing.updatedAt || '') || 0;
          if (incMs > extMs) {
            existing.status = tkt.status || existing.status;
            if (Array.isArray(tkt.replies) && tkt.replies.length >= existing.replies.length) {
              existing.replies = tkt.replies.slice(0, 100);
            }
            existing.updatedAt = tkt.updatedAt || existing.updatedAt;
            counts.tickets += 1;
          }
          continue;
        }
        const resolvedCustomerId = isAdminUser ? String(tkt.customerId || user.id).slice(0, 128) : user.id;
        draft.supportTickets.push({
          id: cleanId,
          customerId: resolvedCustomerId,
          customerName: String(tkt.customerName || user.fullName).slice(0, 120),
          category: tkt.category || 'general',
          priority: ['low', 'medium', 'high'].includes(tkt.priority) ? tkt.priority : 'medium',
          subject: String(tkt.subject).slice(0, 200),
          description: String(tkt.description || '').slice(0, 3000),
          status: tkt.status || 'open',
          replies: Array.isArray(tkt.replies) ? tkt.replies.slice(0, 100) : [],
          createdAt: tkt.createdAt || new Date().toISOString(),
          updatedAt: tkt.updatedAt || new Date().toISOString(),
        });
        counts.tickets += 1;
      }

      // 5. Plan Upgrade Requests (admin-only restore)
      for (const upg of incomingUpgrades) {
        if (!upg || typeof upg.id !== 'string' || typeof upg.email !== 'string') continue;
        const cleanId = upg.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
        const existing = draft.upgradeRequests.find((u) => u.id === cleanId);
        if (existing) {
          const incMs = Date.parse(upg.updatedAt || '') || 0;
          const extMs = Date.parse(existing.updatedAt || '') || 0;
          if (incMs > extMs) {
            existing.status = upg.status || existing.status;
            if (upg.adminNote !== undefined) existing.adminNote = String(upg.adminNote).slice(0, 500);
            existing.updatedAt = upg.updatedAt || existing.updatedAt;
            counts.upgrades += 1;
          }
          continue;
        }
        const matchedUser = draft.users.find((u) => u.email.toLowerCase() === upg.email.toLowerCase());
        draft.upgradeRequests.push({
          id: cleanId,
          customerId: matchedUser?.id || (upg.customerId ? String(upg.customerId).slice(0, 128) : undefined),
          name: String(upg.name || '').slice(0, 100),
          email: String(upg.email).slice(0, 120),
          phone: String(upg.phone || '').slice(0, 24),
          planId: ['pro', 'business', 'premium'].includes(upg.planId) ? upg.planId : 'pro',
          billingCycle: upg.billingCycle === 'yearly' ? 'yearly' : 'monthly',
          amountInr: Math.max(0, Number(upg.amountInr) || 0),
          note: upg.note ? String(upg.note).slice(0, 500) : undefined,
          status: ['pending', 'contacted', 'activated', 'cancelled'].includes(upg.status) ? upg.status : 'pending',
          adminNote: upg.adminNote ? String(upg.adminNote).slice(0, 500) : undefined,
          createdAt: upg.createdAt || new Date().toISOString(),
          updatedAt: upg.updatedAt || new Date().toISOString(),
        });
        counts.upgrades += 1;
      }

      // 6. Registered Customer Profiles (admin-only restore from cloud users)
      for (const usr of incomingUsers) {
        if (!usr || typeof usr.email !== 'string') continue;
        const emailLower = usr.email.trim().toLowerCase();
        if (!emailLower || !emailLower.includes('@') || emailLower.length > 120) continue;
        if (emailLower === INITIAL_ADMIN_EMAIL) continue;

        const existing = draft.users.find(
          (u) =>
            u.email.toLowerCase() === emailLower ||
            (typeof usr.uid === 'string' && usr.uid && u.googleUid === usr.uid),
        );
        const safeFullName = String(usr.fullName || emailLower.split('@')[0]).trim().slice(0, 100);
        const safePhone = usr.phone ? String(usr.phone).trim().slice(0, 32) : undefined;
        const safeBusiness = usr.businessName ? String(usr.businessName).trim().slice(0, 120) : undefined;
        const safeAvatar =
          usr.avatarUrl && String(usr.avatarUrl).startsWith('https://')
            ? String(usr.avatarUrl).slice(0, 512)
            : undefined;
        const safeLang: 'en' | 'hi' = usr.preferredLanguage === 'hi' ? 'hi' : 'en';
        const nowIso = new Date().toISOString();

        if (existing) {
          let changed = false;
          if ((!existing.fullName || existing.fullName.trim().length < 2) && safeFullName) {
            existing.fullName = safeFullName;
            changed = true;
          }
          if (!existing.phone && safePhone) {
            existing.phone = safePhone;
            changed = true;
          }
          if (!existing.businessName && safeBusiness) {
            existing.businessName = safeBusiness;
            changed = true;
          }
          if (!existing.avatarUrl && safeAvatar) {
            existing.avatarUrl = safeAvatar;
            changed = true;
          }
          if (typeof usr.uid === 'string' && usr.uid && !existing.googleUid) {
            existing.googleUid = usr.uid.slice(0, 128);
            existing.authProvider = existing.passwordHash ? 'both' : 'google';
            existing.emailVerified = true;
            changed = true;
          }
          if (usr.lastLoginAt && (!existing.lastLoginAt || (Date.parse(usr.lastLoginAt) || 0) > (Date.parse(existing.lastLoginAt) || 0))) {
            existing.lastLoginAt = usr.lastLoginAt;
            changed = true;
          }
          if (changed) counts.users += 1;
          continue;
        }

        const newId =
          typeof usr.id === 'string' && usr.id.startsWith('usr_')
            ? usr.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64)
            : `usr_${crypto.randomUUID().slice(0, 10)}`;
        draft.users.push({
          id: newId,
          role: 'customer',
          permissions: [],
          fullName: safeFullName,
          email: usr.email.trim().slice(0, 120),
          phone: safePhone || '',
          businessName: safeBusiness,
          preferredLanguage: safeLang,
          avatarUrl: safeAvatar,
          googleUid: typeof usr.uid === 'string' && usr.uid ? usr.uid.slice(0, 128) : undefined,
          authProvider: usr.uid ? 'google' : 'password',
          emailVerified: Boolean(usr.uid || usr.emailVerified),
          passwordHash: '',
          mfaEnabled: false,
          status: 'active',
          createdAt: usr.createdAt || nowIso,
          lastLoginAt: usr.lastLoginAt || usr.createdAt || nowIso,
        });
        counts.users += 1;
      }

      // 7. Verified Cloud Subscription Grants & Revenue Ledger Auto-Sync (admin-only)
      for (const grant of incomingGrants) {
        if (!grant || typeof grant.id !== 'string' || typeof grant.customerEmail !== 'string') continue;
        const emailLower = grant.customerEmail.trim().toLowerCase();
        if (!emailLower || !emailLower.includes('@')) continue;
        const planId: PlanId = ['free', 'pro', 'business', 'premium'].includes(grant.planId)
          ? grant.planId
          : 'pro';
        const billingCycle: 'monthly' | 'yearly' = grant.billingCycle === 'yearly' ? 'yearly' : 'monthly';
        const nowIso = new Date().toISOString();
        const startedAt = grant.startedAt || nowIso;
        const expiresAt = grant.expiresAt || nowIso;
        const paymentRef = (grant.paymentRef || `CLOUD-${grant.id}`).trim().slice(0, 80);
        const amountInr =
          typeof grant.amountInr === 'number' && grant.amountInr >= 0
            ? grant.amountInr
            : calculatePlanPrice(planId, billingCycle);
        const amountMinor = Math.max(0, Math.round(amountInr * 100));

        const matchedUser = draft.users.find((u) => u.email.toLowerCase() === emailLower);
        if (matchedUser && grant.status === 'active') {
          const existingSub = draft.subscriptions.find((s) => s.id === grant.id);
          if (!existingSub) {
            draft.subscriptions.unshift({
              id: grant.id,
              customerId: matchedUser.id,
              planId,
              billingCycle,
              status: 'active',
              startedAt,
              expiresAt,
              updatedAt: grant.updatedAt || nowIso,
            });
          } else if ((Date.parse(grant.updatedAt || '') || 0) > (Date.parse(existingSub.updatedAt || '') || 0)) {
            existingSub.planId = planId;
            existingSub.billingCycle = billingCycle;
            existingSub.status = 'active';
            existingSub.expiresAt = expiresAt;
            existingSub.updatedAt = grant.updatedAt || nowIso;
          }
        }

        if (planId !== 'free' && amountMinor > 0 && grant.status !== 'cancelled') {
          const existingPay = draft.payments.find(
            (p) =>
              p.targetType === 'subscription' &&
              (p.targetId === grant.id ||
                (Boolean(grant.paymentRef) && p.upiReference.toLowerCase() === paymentRef.toLowerCase())),
          );
          if (!existingPay) {
            draft.payments.unshift({
              id: `pay_cld_${grant.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 24)}`,
              customerId: matchedUser?.id || `cloud_${emailLower}`,
              customerName: matchedUser?.fullName || emailLower,
              targetType: 'subscription',
              targetId: grant.id,
              planId,
              billingCycle,
              amountMinor,
              currency: 'INR',
              method: grant.paymentMethod === 'manual_upi' ? 'manual_upi' : 'whatsapp',
              upiReference: paymentRef,
              proofNote: 'Auto-synced from Cloud Firestore subscription grant',
              status: 'verified',
              reviewerId: user.id,
              reviewerNote: 'Auto-synced confirmed cloud subscription payment',
              history: [
                {
                  status: 'verified',
                  at: startedAt,
                  actor: grant.activatedBy || INITIAL_ADMIN_EMAIL,
                  note: `Synced from cloud (${paymentRef})`,
                },
              ],
              createdAt: startedAt,
              updatedAt: grant.updatedAt || nowIso,
            });
            counts.payments += 1;
          }
        }
      }

      // Also ensure any activated upgrade request restored from cloud appears in payments ledger
      for (const upg of incomingUpgrades) {
        if (!upg || upg.status !== 'activated') continue;
        const amountMinor = Math.max(0, Math.round((Number(upg.amountInr) || 0) * 100));
        if (amountMinor <= 0) continue;
        const hasPay = draft.payments.some(
          (p) =>
            p.targetType === 'subscription' &&
            (p.targetId === upg.id ||
              (Boolean(upg.paymentRef) && p.upiReference.toLowerCase() === String(upg.paymentRef).toLowerCase())),
        );
        if (!hasPay) {
          const matchedUser = draft.users.find((u) => u.email.toLowerCase() === upg.email.toLowerCase());
          const nowIso = new Date().toISOString();
          draft.payments.unshift({
            id: `pay_upg_${upg.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 24)}`,
            customerId: matchedUser?.id || upg.customerId || upg.email,
            customerName: matchedUser?.fullName || upg.name || upg.email,
            targetType: 'subscription',
            targetId: upg.id,
            planId: ['pro', 'business', 'premium'].includes(upg.planId) ? upg.planId : 'pro',
            billingCycle: upg.billingCycle === 'yearly' ? 'yearly' : 'monthly',
            amountMinor,
            currency: 'INR',
            method: 'whatsapp',
            upiReference: (upg.paymentRef || `UPG-${upg.id}`).slice(0, 80),
            proofNote: 'Auto-synced from confirmed Cloud upgrade request',
            status: 'verified',
            reviewerId: user.id,
            reviewerNote: upg.adminNote || 'Auto-synced activated upgrade',
            history: [
              {
                status: 'verified',
                at: upg.updatedAt || nowIso,
                actor: INITIAL_ADMIN_EMAIL,
                note: 'Restored from cloud upgrade request',
              },
            ],
            createdAt: upg.createdAt || nowIso,
            updatedAt: upg.updatedAt || nowIso,
          });
          counts.payments += 1;
        }
      }
      // Auto-generate any missing official invoices after restoring cloud subscriptions/payments
      backfillMissingInvoices(draft);
    });

    res.json({ ok: true, restored: counts });
  });

  // Customer Orders (Physical cards are one-time purchases)
  router.get('/orders', requireAuth, (req: AuthenticatedRequest, res) => {
    const orders = store.read().orders.filter((o) => o.customerId === req.currentUser!.id);
    res.json({ orders });
  });

  router.post('/orders', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.currentUser!;
    const schema = z.object({
      productId: z.string().min(1),
      quantity: z.number().int().min(1).max(100),
      shippingAddress: z.string().trim().min(6).max(300),
      notes: z.string().trim().max(400).optional(),
      idempotencyKey: z.string().max(80).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid order details.' });
      return;
    }

    const db = store.read();
    if (parsed.data.idempotencyKey && db.idempotencyKeys.includes(`order:${user.id}:${parsed.data.idempotencyKey}`)) {
      res.status(409).json({ error: 'Duplicate order request prevented.' });
      return;
    }

    const product = db.products.find((p) => p.id === parsed.data.productId && p.active);
    if (!product) {
      res.status(404).json({ error: 'Product not found or unavailable.' });
      return;
    }

    // Server-side authoritative price calculation (never trust client total)
    const unitPriceMinor = product.priceMinor;
    const totalPriceMinor = unitPriceMinor * parsed.data.quantity;
    const now = new Date().toISOString();
    const orderId = `ord_${crypto.randomUUID().slice(0, 8)}`;

    const order = store.mutate((draft) => {
      if (parsed.data.idempotencyKey) {
        draft.idempotencyKeys.push(`order:${user.id}:${parsed.data.idempotencyKey}`);
      }
      const record = {
        id: orderId,
        customerId: user.id,
        customerName: user.fullName,
        productId: product.id,
        productName: product.name,
        quantity: parsed.data.quantity,
        unitPriceMinor,
        totalPriceMinor,
        currency: 'INR' as const,
        status: 'pending' as const,
        paymentStatus: 'pending' as const,
        shippingAddress: parsed.data.shippingAddress,
        notes: parsed.data.notes,
        history: [{ status: 'pending' as const, at: now, actor: user.email, note: 'Order created' }],
        createdAt: now,
        updatedAt: now,
      };
      draft.orders.unshift(record);
      draft.notifications.unshift({
        id: `ntf_${crypto.randomUUID().slice(0, 8)}`,
        userId: user.id,
        category: 'order',
        title: `Order ${orderId} placed`,
        message: `Submit your manual UPI payment reference to confirm ${product.name}.`,
        read: false,
        link: '/dashboard/payments',
        createdAt: now,
      });
      return record;
    });

    recordAudit(user.id, user.role, 'order.created', 'order', orderId, 'success');
    res.status(201).json({ order });
  });

  // Customer Subscription & Manual UPI Payment Submission
  router.get('/subscriptions/me', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.currentUser!;
    const lowerEmail = user.email.toLowerCase();
    const subs = store
      .read()
      .subscriptions.filter(
        (s) =>
          s.customerId === user.id ||
          (user.emailVerified && s.customerEmail && s.customerEmail.toLowerCase() === lowerEmail),
      )
      .sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0));
    res.json({ subscriptions: subs, current: subs[0] || null });
  });

  // Restore verified Cloud Firestore subscription grant into server store (e.g. after app updates)
  router.post('/subscriptions/sync', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.currentUser!;
    const lowerEmail = user.email.toLowerCase();
    const grant = req.body?.grant;
    if (!grant || typeof grant !== 'object') {
      res.status(400).json({ error: 'Missing subscription grant.' });
      return;
    }
    const grantEmail = String(grant.customerEmail || '').trim().toLowerCase();
    const isAdminUser = user.role === 'admin' || user.role === 'super_admin';
    if (!isAdminUser && (!user.emailVerified || grantEmail !== lowerEmail)) {
      res.status(403).json({ error: 'Cannot sync a subscription belonging to another email.' });
      return;
    }
    const validPlan = (['free', 'pro', 'business', 'premium'].includes(grant.planId) ? grant.planId : 'pro') as
      | 'free'
      | 'pro'
      | 'business'
      | 'premium';
    const validCycle: 'monthly' | 'yearly' = grant.billingCycle === 'yearly' ? 'yearly' : 'monthly';
    const now = new Date().toISOString();
    const expiresAt = typeof grant.expiresAt === 'string' && grant.expiresAt ? grant.expiresAt : new Date(Date.now() + 30 * 86400_000).toISOString();

    const syncedSub = store.mutate((draft) => {
      const existing = draft.subscriptions.find(
        (s) => s.customerId === user.id || (s.customerEmail && s.customerEmail.toLowerCase() === grantEmail),
      );
      if (existing) {
        const grantTime = Date.parse(String(grant.updatedAt || '')) || Date.now();
        const existingTime = Date.parse(existing.updatedAt || '') || 0;
        if (grantTime >= existingTime || (existing.planId === 'free' && validPlan !== 'free')) {
          existing.customerId = user.id;
          existing.customerEmail = user.email;
          existing.planId = validPlan;
          existing.billingCycle = validCycle;
          existing.status = grant.status === 'active' ? 'active' : 'expired';
          existing.paymentMethod = grant.paymentMethod === 'whatsapp' ? 'whatsapp' : 'manual_upi';
          existing.paymentRef = grant.paymentRef ? String(grant.paymentRef).slice(0, 80) : existing.paymentRef;
          existing.startedAt = typeof grant.startedAt === 'string' ? grant.startedAt : existing.startedAt;
          existing.expiresAt = expiresAt;
          existing.updatedAt = typeof grant.updatedAt === 'string' ? grant.updatedAt : now;
        }
        return existing;
      }
      const created = {
        id: String(grant.id || `sub_${crypto.randomUUID().slice(0, 8)}`).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128),
        customerId: user.id,
        customerEmail: user.email,
        planId: validPlan,
        billingCycle: validCycle,
        status: (grant.status === 'active' ? 'active' : 'expired') as 'active' | 'expired',
        paymentMethod: (grant.paymentMethod === 'whatsapp' ? 'whatsapp' : 'manual_upi') as 'whatsapp' | 'manual_upi',
        paymentRef: grant.paymentRef ? String(grant.paymentRef).slice(0, 80) : undefined,
        startedAt: typeof grant.startedAt === 'string' ? grant.startedAt : now,
        expiresAt,
        updatedAt: typeof grant.updatedAt === 'string' ? grant.updatedAt : now,
      };
      draft.subscriptions.unshift(created);
      return created;
    });
    res.json({ subscription: syncedSub });
  });

  // Activate a one-time 2-day free trial for Pro, Business, or Premium
  router.post('/subscriptions/trial', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.currentUser!;
    const planId = String(req.body?.planId || '').toLowerCase() as PlanId;
    if (!['pro', 'business', 'premium'].includes(planId)) {
      res.status(400).json({ error: 'Select Pro, Business, or Premium to start a 2-day free trial.' });
      return;
    }

    const dbRead = store.read();
    const freshUser = dbRead.users.find((u) => u.id === user.id);
    if (!freshUser) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }

    const currentSubs = dbRead.subscriptions
      .filter(
        (s) =>
          s.customerId === user.id ||
          (user.emailVerified && s.customerEmail && s.customerEmail.toLowerCase() === user.email.toLowerCase()),
      )
      .sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0));
    const effectiveActivePlan = resolveEffectivePlan(currentSubs[0]);
    const usedTrials = freshUser.usedTrials || [];

    if (!isTrialPlanEligible(planId, usedTrials, effectiveActivePlan)) {
      res.status(409).json({
        error: usedTrials.includes(planId)
          ? `You have already used your 2-day free trial for ${planId.toUpperCase()}. Contact WhatsApp to activate the full plan.`
          : `Your current plan (${effectiveActivePlan.toUpperCase()}) is already equal or higher than ${planId.toUpperCase()}.`,
      });
      return;
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const expiresAt = new Date(now.getTime() + getTrialDurationMs(planId)).toISOString();

    const result = store.mutate((draft) => {
      const targetUser = draft.users.find((u) => u.id === user.id);
      if (targetUser) {
        targetUser.usedTrials = Array.from(new Set([...(targetUser.usedTrials || []), planId]));
      }

      const existingSub = draft.subscriptions.find(
        (s) =>
          s.customerId === user.id ||
          (user.emailVerified && s.customerEmail && s.customerEmail.toLowerCase() === user.email.toLowerCase()),
      );

      let subscription;
      if (existingSub) {
        existingSub.customerId = user.id;
        existingSub.customerEmail = user.email;
        existingSub.planId = planId;
        existingSub.billingCycle = 'monthly';
        existingSub.status = 'active';
        existingSub.isTrial = true;
        existingSub.paymentMethod = 'trial';
        existingSub.paymentRef = `TRIAL_2D_${planId.toUpperCase()}`;
        existingSub.startedAt = nowIso;
        existingSub.expiresAt = expiresAt;
        existingSub.updatedAt = nowIso;
        subscription = existingSub;
      } else {
        subscription = {
          id: `sub_${crypto.randomUUID().slice(0, 8)}`,
          customerId: user.id,
          customerEmail: user.email,
          planId,
          billingCycle: 'monthly' as const,
          status: 'active' as const,
          isTrial: true,
          paymentMethod: 'trial' as const,
          paymentRef: `TRIAL_2D_${planId.toUpperCase()}`,
          startedAt: nowIso,
          expiresAt,
          updatedAt: nowIso,
        };
        draft.subscriptions.unshift(subscription);
      }

      draft.notifications.unshift({
        id: `ntf_${crypto.randomUUID().slice(0, 8)}`,
        userId: user.id,
        category: 'subscription',
        title: `2-Day ${planId.toUpperCase()} Trial Activated`,
        message: `Your 2-day free trial of ${planId.toUpperCase()} is live until ${new Date(expiresAt).toLocaleString()}. Explore unlocked templates and the upgraded AI Agent!`,
        read: false,
        link: '/dashboard/subscription',
        createdAt: nowIso,
      });

      return { subscription, user: targetUser ? sanitizeUser(targetUser) : sanitizeUser(user) };
    });

    recordAudit(user.id, user.role, 'subscription.trial_started', 'subscription', result.subscription.id, 'success', {
      planId,
      expiresAt,
    });
    res.status(201).json(result);
  });

  // Customer's own upgrade requests & live status
  router.get('/upgrades/me', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.currentUser!;
    const lowerEmail = user.email.toLowerCase();
    const list = (store.read().upgradeRequests || [])
      .filter(
        (u) =>
          (u.customerId && u.customerId === user.id) ||
          (user.emailVerified && u.email.toLowerCase() === lowerEmail),
      )
      .sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));
    res.json({ upgrades: list });
  });

  router.get('/payments', requireAuth, (req: AuthenticatedRequest, res) => {
    const payments = store.read().payments.filter((p) => p.customerId === req.currentUser!.id);
    res.json({ payments });
  });

  router.post('/payments/manual-upi', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.currentUser!;
    const ip = req.ip || 'local';
    if (!checkRateLimit(`upi:${ip}`, 15, 60_000)) {
      res.status(429).json({ error: 'Too many payment submissions. Wait briefly before retrying.' });
      return;
    }

    const schema = z.object({
      targetType: z.enum(['subscription', 'order']),
      targetId: z.string().min(1),
      planId: z.enum(['free', 'pro', 'business', 'premium']).optional(),
      billingCycle: z.enum(['monthly', 'yearly']).optional(),
      upiReference: z.string().trim().min(6).max(60),
      proofNote: z.string().trim().max(300).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid UPI payment reference.' });
      return;
    }

    const db = store.read();
    if (db.payments.some((p) => p.upiReference.toLowerCase() === parsed.data.upiReference.toLowerCase())) {
      res.status(409).json({ error: 'This UPI transaction reference has already been submitted.' });
      return;
    }

    let amountMinor = 0;
    if (parsed.data.targetType === 'subscription') {
      const planId = (parsed.data.planId || 'pro') as PlanId;
      if (planId === 'free') {
        res.status(400).json({ error: 'Free trial does not require UPI payment.' });
        return;
      }
      const cycle = parsed.data.billingCycle || 'monthly';
      amountMinor = calculatePlanPrice(planId, cycle) * 100;
    } else {
      const order = db.orders.find((o) => o.id === parsed.data.targetId);
      if (!order || order.customerId !== user.id) {
        res.status(404).json({ error: 'Order not found for your account.' });
        return;
      }
      amountMinor = order.totalPriceMinor;
    }

    const now = new Date().toISOString();
    const paymentId = `pay_${crypto.randomUUID().slice(0, 8)}`;

    const payment = store.mutate((draft) => {
      const record = {
        id: paymentId,
        customerId: user.id,
        customerName: user.fullName,
        targetType: parsed.data.targetType,
        targetId: parsed.data.targetId,
        planId: parsed.data.planId,
        billingCycle: parsed.data.billingCycle,
        amountMinor,
        currency: 'INR' as const,
        method: 'manual_upi' as const,
        upiReference: parsed.data.upiReference,
        proofNote: parsed.data.proofNote,
        status: 'under_review' as const, // Never activated on submission!
        history: [
          {
            status: 'under_review' as const,
            at: now,
            actor: user.email,
            note: 'Customer submitted UPI reference for manual admin verification.',
          },
        ],
        createdAt: now,
        updatedAt: now,
      };
      draft.payments.unshift(record);
      if (parsed.data.targetType === 'order') {
        const ord = draft.orders.find((o) => o.id === parsed.data.targetId);
        if (ord) ord.paymentStatus = 'under_review';
      }
      draft.notifications.unshift({
        id: `ntf_${crypto.randomUUID().slice(0, 8)}`,
        userId: user.id,
        category: 'payment',
        title: 'UPI Reference Submitted',
        message: `Reference ${parsed.data.upiReference} is under admin review. Paid features activate after verification.`,
        read: false,
        link: '/dashboard/payments',
        createdAt: now,
      });
      return record;
    });

    recordAudit(user.id, user.role, 'payment.submitted', 'payment', paymentId, 'success');
    res.status(201).json({ payment });
  });

  // Notifications, Support & Account Management
  router.get('/notifications', requireAuth, (req: AuthenticatedRequest, res) => {
    const list = store.read().notifications.filter((n) => n.userId === req.currentUser!.id);
    res.json({ notifications: list });
  });

  router.post('/notifications/:id/read', requireAuth, (req: AuthenticatedRequest, res) => {
    store.mutate((draft) => {
      const n = draft.notifications.find((item) => item.id === req.params.id && item.userId === req.currentUser!.id);
      if (n) n.read = true;
    });
    res.json({ ok: true });
  });

  router.get('/support', requireAuth, (req: AuthenticatedRequest, res) => {
    const tickets = store.read().supportTickets.filter((t) => t.customerId === req.currentUser!.id);
    res.json({ tickets });
  });

  router.post('/support', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.currentUser!;
    const schema = z.object({
      category: z.enum(['digital_card', 'qr_code', 'account', 'payment', 'subscription', 'physical_card', 'technical', 'other']),
      priority: z.enum(['low', 'medium', 'high']).default('medium'),
      subject: z.string().trim().min(4).max(160),
      description: z.string().trim().min(10).max(2000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid support request.' });
      return;
    }
    const now = new Date().toISOString();
    const ticket = store.mutate((draft) => {
      const item = {
        id: `tkt_${crypto.randomUUID().slice(0, 8)}`,
        customerId: user.id,
        customerName: user.fullName,
        ...parsed.data,
        status: 'open' as const,
        replies: [],
        createdAt: now,
        updatedAt: now,
      };
      draft.supportTickets.unshift(item);
      return item;
    });
    res.status(201).json({ ticket });
  });

  router.patch('/account/profile', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.currentUser!;
    const schema = z.object({
      fullName: z.string().trim().min(2).max(100).optional(),
      phone: z.string().trim().max(24).optional(),
      businessName: z.string().trim().max(120).optional(),
      preferredLanguage: z.enum(['en', 'hi']).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid profile update.' });
      return;
    }
    // Strictly ignore any attempt to pass role or permissions in request body
    const updated = store.mutate((draft) => {
      const target = draft.users.find((u) => u.id === user.id)!;
      if (parsed.data.fullName !== undefined) target.fullName = parsed.data.fullName;
      if (parsed.data.phone !== undefined) target.phone = parsed.data.phone;
      if (parsed.data.businessName !== undefined) target.businessName = parsed.data.businessName;
      if (parsed.data.preferredLanguage !== undefined) target.preferredLanguage = parsed.data.preferredLanguage;
      return sanitizeUser(target);
    });
    res.json({ user: updated });
  });

  router.get('/account/export', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.currentUser!;
    const db = store.read();
    const exportBundle = {
      exportedAt: new Date().toISOString(),
      account: sanitizeUser(user),
      cards: db.cards.filter((c) => c.ownerId === user.id),
      orders: db.orders.filter((o) => o.customerId === user.id),
      subscriptions: db.subscriptions.filter((s) => s.customerId === user.id),
      payments: db.payments.filter((p) => p.customerId === user.id),
    };
    recordAudit(user.id, user.role, 'account.exported', 'user', user.id, 'success');
    res.json(exportBundle);
  });

  // ---------------------------------------------------------------------------
  // ADMIN PROTECTED ENDPOINTS (SERVER-SIDE RBAC)
  // ---------------------------------------------------------------------------
  router.get('/admin/overview', requireAuth, requireAdmin('analytics.read'), (_req, res) => {
    const db = store.read();
    const customers = db.users.filter((u) => u.role === 'customer');
    const verifiedPayments = db.payments.filter((p) => p.status === 'verified');
    const refundedPayments = db.payments.filter((p) => p.status === 'refunded');
    const pendingPayments = db.payments.filter((p) => p.status === 'pending' || p.status === 'under_review');

    const verifiedSubPaymentsMinor = verifiedPayments
      .filter((p) => p.targetType === 'subscription')
      .reduce((sum, p) => sum + p.amountMinor, 0);
    const verifiedOrderPaymentsMinor = verifiedPayments
      .filter((p) => p.targetType === 'order')
      .reduce((sum, p) => sum + p.amountMinor, 0);

    // Automatically include any activated upgrades or paid orders not already linked in db.payments (zero double-counting)
    const unlinkedActivatedUpgradesMinor = db.upgradeRequests
      .filter(
        (u) =>
          u.status === 'activated' &&
          !verifiedPayments.some(
            (p) =>
              p.targetType === 'subscription' &&
              (p.targetId === u.id ||
                (Boolean(u.paymentRef) && p.upiReference.toLowerCase() === String(u.paymentRef).toLowerCase())),
          ),
      )
      .reduce((sum, u) => sum + Math.max(0, Math.round((Number(u.amountInr) || 0) * 100)), 0);

    const unlinkedPaidOrdersMinor = db.orders
      .filter(
        (o) =>
          o.paymentStatus === 'verified' &&
          !verifiedPayments.some((p) => p.targetType === 'order' && p.targetId === o.id),
      )
      .reduce((sum, o) => sum + Math.max(0, o.totalPriceMinor || 0), 0);

    const subscriptionRevenueMinor = verifiedSubPaymentsMinor + unlinkedActivatedUpgradesMinor;
    const orderRevenueMinor = verifiedOrderPaymentsMinor + unlinkedPaidOrdersMinor;
    const verifiedRevenueMinor = subscriptionRevenueMinor + orderRevenueMinor;
    const refundedMinor = refundedPayments.reduce((sum, p) => sum + p.amountMinor, 0);
    const pendingPaymentValueMinor = pendingPayments.reduce((sum, p) => sum + p.amountMinor, 0);
    const pendingUpgrades = db.upgradeRequests.filter(
      (u) => u.status === 'pending' || u.status === 'contacted',
    );
    const pendingUpgradeValueMinor = pendingUpgrades.reduce(
      (sum, u) => sum + Math.max(0, Math.round((Number(u.amountInr) || 0) * 100)),
      0,
    );

    res.json({
      customers: {
        total: customers.length,
        active: customers.filter((c) => c.status === 'active').length,
        suspended: customers.filter((c) => c.status === 'suspended').length,
      },
      cards: {
        total: db.cards.length,
        published: db.cards.filter((c) => c.status === 'published').length,
        draft: db.cards.filter((c) => c.status === 'draft').length,
        archived: db.cards.filter((c) => c.status === 'archived').length,
      },
      orders: {
        total: db.orders.length,
        pending: db.orders.filter((o) => o.status === 'pending').length,
        delivered: db.orders.filter((o) => o.status === 'delivered').length,
      },
      subscriptions: {
        active: db.subscriptions.filter((s) => s.status === 'active').length,
        expired: db.subscriptions.filter((s) => s.status === 'expired').length,
      },
      financials: {
        subscriptionRevenueMinor,
        orderRevenueMinor,
        verifiedRevenueMinor,
        refundedMinor,
        netRecordedRevenueMinor: Math.max(0, verifiedRevenueMinor - refundedMinor),
        pendingPaymentValueMinor,
        pendingUpgradeValueMinor,
        pendingReviewCount: pendingPayments.length,
        pendingUpgradesCount: pendingUpgrades.length,
        lastSyncedAt: new Date().toISOString(),
      },
      recentAuditLogs: db.auditLogs.slice(0, 12),
    });
  });

  router.get('/admin/customers', requireAuth, requireAdmin('customers.read'), (_req, res) => {
    const db = store.read();
    const customers = db.users
      .filter((u) => u.role === 'customer')
      .map((u) => {
        const lowerEmail = u.email.toLowerCase();
        const userCards = db.cards.filter(
          (c) => c.ownerId === u.id || (c.ownerEmail && c.ownerEmail.toLowerCase() === lowerEmail),
        );
        const userOrders = db.orders.filter((o) => o.customerId === u.id);
        const userUpgrades = db.upgradeRequests.filter(
          (up) => up.customerId === u.id || up.email.toLowerCase() === lowerEmail,
        );
        const userSubs = db.subscriptions
          .filter((s) => s.customerId === u.id)
          .sort((a, b) => (Date.parse(b.expiresAt || b.startedAt) || 0) - (Date.parse(a.expiresAt || a.startedAt) || 0));
        const activeSub = userSubs.find((s) => s.status === 'active') || userSubs[0];
        return {
          ...sanitizeUser(u),
          cardCount: userCards.length,
          publishedCardCount: userCards.filter((c) => c.status === 'published').length,
          orderCount: userOrders.length,
          upgradeCount: userUpgrades.length,
          planId: activeSub?.planId || 'free',
          subscriptionStatus: activeSub?.status || 'none',
          subscriptionExpiresAt: activeSub?.expiresAt || undefined,
        };
      })
      .sort(
        (a, b) =>
          (Date.parse(b.lastLoginAt || b.createdAt) || 0) -
          (Date.parse(a.lastLoginAt || a.createdAt) || 0),
      );
    res.json({ customers });
  });

  router.patch('/admin/customers/:id/status', requireAuth, requireAdmin('customers.suspend'), (req: AuthenticatedRequest, res) => {
    const status = req.body?.status === 'suspended' ? 'suspended' : 'active';
    const target = store.mutate((draft) => {
      const u = draft.users.find((item) => item.id === req.params.id && item.role === 'customer');
      if (!u) return null;
      u.status = status;
      return sanitizeUser(u);
    });
    if (!target) {
      res.status(404).json({ error: 'Customer not found.' });
      return;
    }
    recordAudit(req.currentUser!.id, req.currentUser!.role, `customer.${status}`, 'user', target.id, 'success');
    res.json({ customer: target });
  });

  router.get('/admin/cards', requireAuth, requireAdmin('cards.read'), (_req, res) => {
    const db = store.read();
    const userEmailById = new Map(db.users.map((u) => [u.id, u.email]));
    const cardsWithOwner = db.cards.map((c) => ({
      ...formatOwnerCard(c),
      ownerEmail: c.ownerEmail || userEmailById.get(c.ownerId) || undefined,
    }));
    res.json({ cards: cardsWithOwner });
  });

  router.patch('/admin/cards/:id/status', requireAuth, requireAdmin('cards.publish'), (req: AuthenticatedRequest, res) => {
    const status = req.body?.status;
    if (!['published', 'unpublished', 'archived', 'draft'].includes(status)) {
      res.status(400).json({ error: 'Invalid card status.' });
      return;
    }
    const card = store.mutate((draft) => {
      const c = draft.cards.find((item) => item.id === req.params.id);
      if (!c) return null;
      c.status = status;
      c.isPublic = status === 'published';
      c.updatedAt = new Date().toISOString();
      return c;
    });
    if (!card) {
      res.status(404).json({ error: 'Card not found.' });
      return;
    }
    recordAudit(req.currentUser!.id, req.currentUser!.role, `card.${status}`, 'digital_card', card.id, 'success');
    res.json({ card });
  });

  router.get('/admin/products', requireAuth, requireAdmin('products.read'), (_req, res) => {
    res.json({ products: store.read().products });
  });

  router.patch('/admin/products/:id', requireAuth, requireAdmin('products.update'), (req: AuthenticatedRequest, res) => {
    const updated = store.mutate((draft) => {
      const p = draft.products.find((item) => item.id === req.params.id);
      if (!p) return null;
      if (typeof req.body?.priceMinor === 'number' && req.body.priceMinor >= 0) {
        p.priceMinor = Math.round(req.body.priceMinor);
      }
      if (typeof req.body?.stockAvailable === 'number' || req.body?.stockAvailable === null) {
        p.stockAvailable = req.body.stockAvailable === null ? null : Math.max(0, Math.round(req.body.stockAvailable));
      }
      if (typeof req.body?.active === 'boolean') {
        p.active = req.body.active;
      }
      return p;
    });
    if (!updated) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    recordAudit(req.currentUser!.id, req.currentUser!.role, 'product.updated', 'product', updated.id, 'success');
    res.json({ product: updated });
  });

  router.get('/admin/orders', requireAuth, requireAdmin('orders.read'), (_req, res) => {
    res.json({ orders: store.read().orders });
  });

  router.patch('/admin/orders/:id/status', requireAuth, requireAdmin('orders.update'), (req: AuthenticatedRequest, res) => {
    const nextStatus = req.body?.status as OrderStatus;
    const db = store.read();
    const order = db.orders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (!canTransitionOrderStatus(order.status, nextStatus)) {
      res.status(400).json({ error: `Cannot transition order from ${order.status} to ${nextStatus}.` });
      return;
    }
    const now = new Date().toISOString();
    const updated = store.mutate((draft) => {
      const o = draft.orders.find((item) => item.id === req.params.id)!;
      o.status = nextStatus;
      o.updatedAt = now;
      o.history.push({ status: nextStatus, at: now, actor: req.currentUser!.email, note: req.body?.note });
      return o;
    });
    recordAudit(req.currentUser!.id, req.currentUser!.role, `order.${nextStatus}`, 'order', updated.id, 'success');
    res.json({ order: updated });
  });

  router.get('/admin/payments', requireAuth, requireAdmin('payments.read'), (_req, res) => {
    res.json({ payments: store.read().payments });
  });

  router.post('/admin/payments/:id/verify', requireAuth, requireAdmin('payments.verify'), (req: AuthenticatedRequest, res) => {
    const db = store.read();
    const payment = db.payments.find((p) => p.id === req.params.id);
    if (!payment) {
      res.status(404).json({ error: 'Payment not found.' });
      return;
    }
    if (!canTransitionPaymentStatus(payment.status, 'verified')) {
      res.status(409).json({ error: `Payment in "${payment.status}" state cannot be verified.` });
      return;
    }

    const now = new Date().toISOString();
    const verified = store.mutate((draft) => {
      const p = draft.payments.find((item) => item.id === req.params.id)!;
      p.status = 'verified';
      p.reviewerId = req.currentUser!.id;
      p.reviewerNote = req.body?.note || 'Verified via manual UPI inspection';
      p.updatedAt = now;
      p.history.push({ status: 'verified', at: now, actor: req.currentUser!.email, note: p.reviewerNote });

      if (p.targetType === 'subscription' && p.planId) {
        const sub = draft.subscriptions.find((s) => s.customerId === p.customerId);
        const days = p.billingCycle === 'yearly' ? 365 : 30;
        const expiry = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
        if (sub) {
          sub.planId = p.planId;
          sub.billingCycle = p.billingCycle || 'monthly';
          sub.status = 'active';
          sub.startedAt = now;
          sub.expiresAt = expiry;
          sub.updatedAt = now;
        }
      } else if (p.targetType === 'order') {
        const ord = draft.orders.find((o) => o.id === p.targetId);
        if (ord) {
          ord.paymentStatus = 'verified';
          if (ord.status === 'pending') {
            ord.status = 'confirmed';
            ord.history.push({ status: 'confirmed', at: now, actor: req.currentUser!.email, note: 'UPI Payment verified' });
          }
          ord.updatedAt = now;
        }
      }

      draft.notifications.unshift({
        id: `ntf_${crypto.randomUUID().slice(0, 8)}`,
        userId: p.customerId,
        category: 'payment',
        title: 'Payment Verified',
        message: `Your UPI reference ${p.upiReference} has been verified.`,
        read: false,
        link: '/dashboard/payments',
        createdAt: now,
      });

      // Automatically generate official invoice for verified payment
      ensureInvoiceForPayment(draft, p, { createdBy: req.currentUser!.email, notifyCustomer: true });

      return p;
    });

    recordAudit(req.currentUser!.id, req.currentUser!.role, 'payment.verified', 'payment', verified.id, 'success');
    res.json({ payment: verified });
  });

  router.post('/admin/payments/:id/reject', requireAuth, requireAdmin('payments.verify'), (req: AuthenticatedRequest, res) => {
    const reason = String(req.body?.reason || '').trim();
    if (reason.length < 4) {
      res.status(400).json({ error: 'Provide a clear rejection reason.' });
      return;
    }
    const db = store.read();
    const payment = db.payments.find((p) => p.id === req.params.id);
    if (!payment || !canTransitionPaymentStatus(payment.status, 'rejected')) {
      res.status(400).json({ error: 'Payment cannot be rejected from its current state.' });
      return;
    }
    const now = new Date().toISOString();
    const rejected = store.mutate((draft) => {
      const p = draft.payments.find((item) => item.id === req.params.id)!;
      p.status = 'rejected';
      p.reviewerId = req.currentUser!.id;
      p.rejectionReason = reason;
      p.updatedAt = now;
      p.history.push({ status: 'rejected', at: now, actor: req.currentUser!.email, note: reason });
      return p;
    });
    recordAudit(req.currentUser!.id, req.currentUser!.role, 'payment.rejected', 'payment', rejected.id, 'success');
    res.json({ payment: rejected });
  });

  router.get('/admin/support', requireAuth, requireAdmin('customers.read'), (_req, res) => {
    res.json({ tickets: store.read().supportTickets });
  });

  router.post('/admin/support/:id/reply', requireAuth, requireAdmin('customers.update'), (req: AuthenticatedRequest, res) => {
    const msg = String(req.body?.message || '').trim();
    if (!msg) {
      res.status(400).json({ error: 'Reply message is required.' });
      return;
    }
    const now = new Date().toISOString();
    const ticket = store.mutate((draft) => {
      const t = draft.supportTickets.find((item) => item.id === req.params.id);
      if (!t) return null;
      t.replies.push({
        id: `rep_${crypto.randomUUID().slice(0, 6)}`,
        senderRole: req.currentUser!.role,
        senderName: req.currentUser!.fullName,
        message: msg,
        at: now,
      });
      t.status = req.body?.status || 'in_progress';
      t.updatedAt = now;
      return t;
    });
    if (!ticket) {
      res.status(404).json({ error: 'Support ticket not found.' });
      return;
    }
    res.json({ ticket });
  });

  router.get('/admin/audit-logs', requireAuth, requireAdmin('audit_logs.read'), (_req, res) => {
    res.json({ logs: store.read().auditLogs });
  });

  router.get('/admin/settings', requireAuth, requireAdmin('settings.manage'), (_req, res) => {
    res.json({ settings: store.read().settings });
  });

  router.put('/admin/settings', requireAuth, requireAdmin('settings.manage'), (req: AuthenticatedRequest, res) => {
    const updated = store.mutate((draft) => {
      draft.settings = {
        ...draft.settings,
        upiDisplayId: typeof req.body?.upiDisplayId === 'string' ? req.body.upiDisplayId.slice(0, 120) : draft.settings.upiDisplayId,
        upiAccountName: typeof req.body?.upiAccountName === 'string' ? req.body.upiAccountName.slice(0, 120) : draft.settings.upiAccountName,
        maintenanceMode: typeof req.body?.maintenanceMode === 'boolean' ? req.body.maintenanceMode : draft.settings.maintenanceMode,
      };
      return draft.settings;
    });
    recordAudit(req.currentUser!.id, req.currentUser!.role, 'settings.updated', 'platform_settings', 'global', 'success');
    res.json({ settings: updated });
  });

  // Customer Real Analytics Summary & Scoped AI Assistant
  router.get('/analytics/me', requireAuth, (req: AuthenticatedRequest, res) => {
    const myCards = store.read().cards.filter((c) => c.ownerId === req.currentUser!.id);
    const totals = aggregateCardAnalytics(myCards);
    const perCard = myCards.map((c) => ({
      cardId: c.id,
      title: c.title,
      slug: c.slug,
      status: c.status,
      analytics: normalizeCardAnalytics(c.analytics),
    }));
    res.json({ totals, perCard });
  });

  // Authenticated Customer Messages Inbox (strictly scoped to owned cards)
  router.get('/messages/me', requireAuth, (req: AuthenticatedRequest, res) => {
    const all = Array.isArray(store.read().cardMessages) ? store.read().cardMessages : [];
    const mine = all.filter((m) => m.ownerId === req.currentUser!.id);
    res.json({ messages: mine });
  });

  router.patch('/messages/:id/read', requireAuth, (req: AuthenticatedRequest, res) => {
    const msgId = req.params.id;
    const found = store.mutate((draft) => {
      if (!Array.isArray(draft.cardMessages)) return null;
      const target = draft.cardMessages.find((m) => m.id === msgId && m.ownerId === req.currentUser!.id);
      if (!target) return null;
      target.read = true;
      return target;
    });
    if (!found) {
      res.status(404).json({ error: 'Message not found.' });
      return;
    }
    res.json({ ok: true, message: found });
  });

  router.delete('/messages/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const msgId = req.params.id;
    const removed = store.mutate((draft) => {
      if (!Array.isArray(draft.cardMessages)) return false;
      const idx = draft.cardMessages.findIndex((m) => m.id === msgId && m.ownerId === req.currentUser!.id);
      if (idx === -1) return false;
      draft.cardMessages.splice(idx, 1);
      return true;
    });
    if (!removed) {
      res.status(404).json({ error: 'Message not found.' });
      return;
    }
    res.json({ ok: true });
  });

  router.post('/ai/analyze-bio', requireAuth, async (req: AuthenticatedRequest, res) => {
    const user = req.currentUser!;
    if (!checkRateLimit(`ai-bio:${user.id}`, 12, 60_000)) {
      res.status(429).json({ error: 'Too many AI Bio requests. Please wait a minute and try again.' });
      return;
    }

    const schema = z.object({
      cardType: z.enum(['business', 'personal']).default('business'),
      fullName: z.string().trim().max(120).optional(),
      jobTitle: z.string().trim().max(120).optional(),
      businessName: z.string().trim().max(120).optional(),
      tagline: z.string().trim().max(200).optional(),
      category: z.string().trim().max(60).optional(),
      services: z.array(z.string().trim().max(80)).max(15).optional(),
      location: z.string().trim().max(200).optional(),
      currentBio: z.string().trim().max(600).optional(),
      currentBioHi: z.string().trim().max(600).optional(),
      tone: z.enum(['professional', 'friendly', 'crisp', 'executive']).default('professional'),
      language: z.enum(['en', 'hi', 'bilingual', 'hinglish']).default('bilingual'),
      focusNotes: z.string().trim().max(300).optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid bio analysis input.' });
      return;
    }

    try {
      const result = await analyzeAndGenerateBio({
        ...parsed.data,
        fullName: parsed.data.fullName || user.fullName || '',
      });
      res.json(result);
    } catch (err) {
      if (err instanceof BioAiConfigError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      const msg = err instanceof Error ? err.message : 'AI Bio Writer encountered an error. Please try again.';
      const status = msg.includes('429') || msg.toLowerCase().includes('quota') ? 429 : 502;
      res.status(status).json({ error: msg });
    }
  });

  router.post('/assistant/customer', requireAuth, async (req: AuthenticatedRequest, res) => {
    const user = req.currentUser!;
    if (!checkRateLimit(`cust-ai:${user.id}`, 40, 60_000)) {
      res.status(429).json({ error: 'Too many messages. Please wait a minute.' });
      return;
    }
    const schema = z.object({
      message: z.string().trim().min(1).max(1200),
      history: z
        .array(
          z.object({
            role: z.enum(['user', 'assistant']),
            text: z.string().max(1200),
          }),
        )
        .max(10)
        .optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please type a question for your assistant.' });
      return;
    }

    const db = store.read();
    const myCards = db.cards.filter((c) => c.ownerId === user.id);
    const myOrders = db.orders.filter((o) => o.customerId === user.id);
    const mySubs = db.subscriptions.filter((s) => s.customerId === user.id);
    const myTickets = db.supportTickets.filter((t) => t.customerId === user.id);
    const myMessages = (db.cardMessages || []).filter((m) => m.ownerId === user.id);

    try {
      const reply = await runGeminiAssistant({
        systemInstruction: buildCustomerAssistantPrompt(user, myCards, myOrders, mySubs, myTickets, myMessages),
        message: parsed.data.message,
        history: parsed.data.history || [],
      });
      res.json({ reply });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach AI Assistant right now.';
      res.status(503).json({ error: msg });
    }
  });

  // Admin Inquiries, Plan Upgrade Requests & Full-Platform AI Copilot
  router.get('/admin/inquiries', requireAuth, requireAdmin('customers.read'), (_req, res) => {
    res.json({ inquiries: store.read().contactInquiries });
  });

  router.get('/admin/upgrades', requireAuth, requireAdmin('subscriptions.read'), (_req, res) => {
    res.json({ upgrades: store.read().upgradeRequests || [] });
  });

  router.patch('/admin/upgrades/:id/status', requireAuth, requireAdmin('subscriptions.manage'), (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      status: z.enum(['pending', 'contacted', 'activated', 'cancelled']),
      adminNote: z.string().trim().max(500).optional(),
      paymentRef: z.string().trim().max(80).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid upgrade status.' });
      return;
    }

    const now = new Date().toISOString();
    let activatedForUser: string | null = null;
    let subscriptionGrant: {
      id: string;
      customerEmail: string;
      planId: PlanId;
      billingCycle: 'monthly' | 'yearly';
      status: 'active';
      paymentMethod: 'whatsapp';
      paymentRef?: string;
      amountInr: number;
      startedAt: string;
      expiresAt: string;
      updatedAt: string;
      activatedBy: string;
    } | null = null;

    const updated = store.mutate((draft) => {
      if (!Array.isArray(draft.upgradeRequests)) draft.upgradeRequests = [];
      const target = draft.upgradeRequests.find((u) => u.id === req.params.id);
      if (!target) return null;
      target.status = parsed.data.status;
      if (parsed.data.adminNote !== undefined) {
        target.adminNote = parsed.data.adminNote || undefined;
      }
      if (parsed.data.paymentRef !== undefined) {
        target.paymentRef = parsed.data.paymentRef || undefined;
      }
      target.updatedAt = now;

      // Confirm WhatsApp payment & activate customer subscription permanently
      if (parsed.data.status === 'activated') {
        const days = target.billingCycle === 'yearly' ? 365 : 30;
        const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
        const emailLower = target.email.toLowerCase();
        const paymentRef = (parsed.data.paymentRef || target.paymentRef || `WA-${target.id}`).slice(0, 80);
        target.paymentRef = paymentRef;

        const customer = draft.users.find(
          (u) =>
            (target.customerId && u.id === target.customerId) ||
            u.email.toLowerCase() === emailLower,
        );

        const grantId = `sub_${crypto.createHash('sha256').update(emailLower).digest('hex').slice(0, 20)}`;
        subscriptionGrant = {
          id: grantId,
          customerEmail: emailLower,
          planId: target.planId,
          billingCycle: target.billingCycle,
          status: 'active',
          paymentMethod: 'whatsapp',
          paymentRef,
          amountInr: target.amountInr,
          startedAt: now,
          expiresAt,
          updatedAt: now,
          activatedBy: req.currentUser!.email,
        };

        if (customer) {
          activatedForUser = customer.email;
          const existingSub = draft.subscriptions.find(
            (s) => s.customerId === customer.id || (s.customerEmail && s.customerEmail.toLowerCase() === emailLower),
          );
          if (existingSub) {
            existingSub.customerId = customer.id;
            existingSub.customerEmail = customer.email;
            existingSub.planId = target.planId;
            existingSub.billingCycle = target.billingCycle;
            existingSub.status = 'active';
            existingSub.paymentMethod = 'whatsapp';
            existingSub.paymentRef = paymentRef;
            existingSub.startedAt = now;
            existingSub.expiresAt = expiresAt;
            existingSub.updatedAt = now;
          } else {
            draft.subscriptions.unshift({
              id: grantId,
              customerId: customer.id,
              customerEmail: customer.email,
              planId: target.planId,
              billingCycle: target.billingCycle,
              status: 'active',
              paymentMethod: 'whatsapp',
              paymentRef,
              startedAt: now,
              expiresAt,
              updatedAt: now,
            });
          }

          // Record verified WhatsApp payment in ledger if not already recorded for this upgrade
          const existingPay = draft.payments.find(
            (p) => p.targetType === 'subscription' && p.targetId === target.id,
          );
          if (!existingPay) {
            draft.payments.unshift({
              id: `pay_${crypto.randomUUID().slice(0, 8)}`,
              customerId: customer.id,
              customerName: customer.fullName,
              targetType: 'subscription',
              targetId: target.id,
              planId: target.planId,
              billingCycle: target.billingCycle,
              amountMinor: Math.max(0, Math.round(target.amountInr * 100)),
              currency: 'INR',
              method: 'whatsapp',
              upiReference: paymentRef,
              proofNote: parsed.data.adminNote || 'WhatsApp payment confirmed by admin',
              status: 'verified',
              reviewerId: req.currentUser!.id,
              reviewerNote: parsed.data.adminNote || 'WhatsApp payment confirmed & plan activated',
              history: [
                {
                  status: 'verified',
                  at: now,
                  actor: req.currentUser!.email,
                  note: `WhatsApp payment confirmed (${paymentRef})`,
                },
              ],
              createdAt: now,
              updatedAt: now,
            });
          }

          draft.notifications.unshift({
            id: `ntf_${crypto.randomUUID().slice(0, 8)}`,
            userId: customer.id,
            category: 'subscription',
            title: `${target.planId.toUpperCase()} Plan Activated`,
            message: `Your WhatsApp payment (${paymentRef}) is confirmed. ${target.planId.toUpperCase()} (${target.billingCycle}) is now active.`,
            read: false,
            link: '/dashboard/subscription',
            createdAt: now,
          });

          // Automatically generate customer invoice upon subscription activation
          const payForInv = draft.payments.find(
            (p) => p.targetType === 'subscription' && p.targetId === target.id,
          );
          if (payForInv) {
            ensureInvoiceForPayment(draft, payForInv, { createdBy: req.currentUser!.email, notifyCustomer: true });
          } else {
            ensureInvoiceForUpgrade(draft, target, req.currentUser!.email);
          }
        } else {
          ensureInvoiceForUpgrade(draft, target, req.currentUser!.email);
        }
      }
      return target;
    });

    if (!updated) {
      res.status(404).json({ error: 'Upgrade request not found.' });
      return;
    }

    recordAudit(
      req.currentUser!.id,
      req.currentUser!.role,
      `upgrade.${parsed.data.status}`,
      'upgrade_request',
      updated.id,
      'success',
      activatedForUser ? { activatedEmail: activatedForUser } : undefined,
    );
    res.json({ upgrade: updated, activatedForUser, subscriptionGrant });
  });

  router.post('/assistant/admin', requireAuth, requireAdmin(), async (req: AuthenticatedRequest, res) => {
    const user = req.currentUser!;
    if (!checkRateLimit(`admin-ai:${user.id}`, 60, 60_000)) {
      res.status(429).json({ error: 'Too many messages. Please wait a minute.' });
      return;
    }
    const schema = z.object({
      message: z.string().trim().min(1).max(1500),
      history: z
        .array(
          z.object({
            role: z.enum(['user', 'assistant']),
            text: z.string().max(1200),
          }),
        )
        .max(10)
        .optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please type a question for the Admin AI Assistant.' });
      return;
    }

    try {
      const reply = await runGeminiAssistant({
        systemInstruction: buildAdminAssistantPrompt(store.read()),
        message: parsed.data.message,
        history: parsed.data.history || [],
      });
      res.json({ reply });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach Admin AI Assistant right now.';
      res.status(503).json({ error: msg });
    }
  });

  router.get('/admin/admins', requireAuth, requireAdmin('admins.manage'), (_req, res) => {
    const admins = store
      .read()
      .users.filter((u) => u.role === 'admin' || u.role === 'super_admin')
      .map(sanitizeUser);
    res.json({ admins, availablePermissions: ALL_PERMISSIONS, defaultAdminPerms: ROLE_DEFAULT_PERMISSIONS.admin });
  });

  registerGrowthRoutes(router, {
    requireAuth,
    requireAdmin,
    sanitizeUser,
    recordAudit,
  });

  registerInvoiceRoutes(router, {
    requireAuth,
    requireAdmin,
    recordAudit,
  });

  return router;
}

function sanitizeNfcLanding(input: unknown): DigitalCard['nfcLanding'] {
  if (!input || typeof input !== 'object') return undefined;
  const obj = input as Record<string, unknown>;
  const allowedModes = new Set([
    'standard',
    'whatsapp',
    'google_review',
    'payment',
    'catalogue',
    'appointment',
    'menu',
  ]);
  const mode = typeof obj.mode === 'string' && allowedModes.has(obj.mode)
    ? (obj.mode as NonNullable<DigitalCard['nfcLanding']>['mode'])
    : 'standard';
  const cleanUrl = (v: unknown) =>
    typeof v === 'string' && v.trim() && validateSafeUrl(v.trim()) ? v.trim().slice(0, 320) : undefined;
  const cleanPaymentUrl = (v: unknown) =>
    typeof v === 'string' && v.trim() && validatePaymentUrl(v.trim()) ? v.trim().slice(0, 320) : undefined;
  return {
    mode,
    reviewUrl: cleanUrl(obj.reviewUrl),
    paymentUrl: cleanPaymentUrl(obj.paymentUrl),
    menuUrl: cleanUrl(obj.menuUrl),
    catalogueUrl: cleanUrl(obj.catalogueUrl),
    ctaLabel: typeof obj.ctaLabel === 'string' ? obj.ctaLabel.trim().slice(0, 48) : undefined,
  };
}

function sanitizeContactInfo(
  input: unknown,
  fallback: ContactInformation,
): ContactInformation {
  const obj = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
  const hasKey = (key: string) => Object.prototype.hasOwnProperty.call(obj, key);
  const cleanStr = (key: string, prev: string, maxLen: number) => {
    if (!hasKey(key)) return prev;
    return typeof obj[key] === 'string' ? obj[key].trim().slice(0, maxLen) : '';
  };
  const cleanUrl = (key: string, prev?: string) => {
    if (!hasKey(key)) return prev || '';
    const raw = typeof obj[key] === 'string' ? obj[key].trim().slice(0, 320) : '';
    return raw && validateSafeUrl(raw) ? raw : '';
  };
  const cleanPayment = (key: string, prev?: string) => {
    if (!hasKey(key)) return prev || '';
    const raw = typeof obj[key] === 'string' ? obj[key].trim().slice(0, 320) : '';
    return raw && validatePaymentUrl(raw) ? raw : '';
  };
  const cleanUpi = (key: string, prev?: string) => {
    if (!hasKey(key)) return prev || '';
    const raw = typeof obj[key] === 'string' ? obj[key].trim().slice(0, 96) : '';
    return raw && isValidUpiId(raw) ? raw : '';
  };
  return {
    phone: cleanStr('phone', fallback.phone || '', 32),
    whatsapp: cleanStr('whatsapp', fallback.whatsapp || '', 32),
    email: cleanStr('email', fallback.email || '', 120),
    website: cleanUrl('website', fallback.website),
    googleReviewUrl: cleanUrl('googleReviewUrl', fallback.googleReviewUrl),
    paytmLink: cleanPayment('paytmLink', fallback.paytmLink),
    upiId: cleanUpi('upiId', fallback.upiId),
    googleMapsUrl: cleanUrl('googleMapsUrl', fallback.googleMapsUrl),
    storeUrl: cleanUrl('storeUrl', fallback.storeUrl),
    bookingUrl: cleanUrl('bookingUrl', fallback.bookingUrl),
    catalogueUrl: cleanUrl('catalogueUrl', fallback.catalogueUrl),
    menuUrl: cleanUrl('menuUrl', fallback.menuUrl),
  };
}

function sanitizeCardType(input: unknown): CardType {
  return input === 'personal' ? 'personal' : 'business';
}

function sanitizeVisibility(val: unknown, fallback: PersonalFieldVisibility = 'public'): PersonalFieldVisibility {
  return val === 'public' || val === 'masked' || val === 'pin_locked' || val === 'hidden'
    ? val
    : fallback;
}

function isAllowedDocImageUrl(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  const trimmed = normalizeImageDataUrlPrefix(val);
  if (!trimmed) return false;
  if (trimmed.startsWith('data:image/') && trimmed.length <= 28 * 1024 * 1024) return true;
  if (trimmed.startsWith('/assets/') && !trimmed.includes('..') && trimmed.length <= 512) return true;
  return validateSafeUrl(trimmed);
}

function sanitizePersonalInfo(
  input: unknown,
  existing?: PersonalCardInfo,
): PersonalCardInfo | undefined {
  if (!input || typeof input !== 'object') return existing;
  const obj = input as Record<string, unknown>;
  const out: PersonalCardInfo = {
    hideAllSensitive: Boolean(obj.hideAllSensitive),
    organDonor: typeof obj.organDonor === 'boolean' ? obj.organDonor : existing?.organDonor,
    visibility: {},
  };

  for (const field of PERSONAL_STRING_FIELDS) {
    const raw = obj[field];
    if (typeof raw === 'string') {
      const maxLen = field === 'homeAddress' || field === 'homeAddressHi' || field === 'allergies' || field === 'medicalConditions' || field === 'medications'
        ? 300
        : 80;
      const trimmed = raw.trim().slice(0, maxLen);
      if (trimmed) out[field] = trimmed;
    }
  }

  if (obj.visibility && typeof obj.visibility === 'object') {
    for (const [k, v] of Object.entries(obj.visibility as Record<string, unknown>)) {
      if (k.length <= 48) {
        out.visibility![k] = sanitizeVisibility(v);
      }
    }
  }

  if (Array.isArray(obj.emergencyContacts)) {
    const contacts: PersonalEmergencyContact[] = [];
    for (const item of obj.emergencyContacts.slice(0, 6)) {
      if (!item || typeof item !== 'object') continue;
      const c = item as Record<string, unknown>;
      const phone = typeof c.phone === 'string' ? c.phone.trim().slice(0, 24) : '';
      const name = typeof c.name === 'string' ? c.name.trim().slice(0, 60) : '';
      if (!phone && !name) continue;
      contacts.push({
        id: typeof c.id === 'string' && c.id.trim() ? c.id.trim().slice(0, 40) : `ec_${crypto.randomUUID().slice(0, 8)}`,
        name: name || 'Emergency Contact',
        relation: typeof c.relation === 'string' ? c.relation.trim().slice(0, 40) : 'Family',
        phone,
        visible: c.visible !== false,
      });
    }
    out.emergencyContacts = contacts;
  }

  if (Array.isArray(obj.documents)) {
    const docs: PersonalDocumentPhoto[] = [];
    for (const item of obj.documents.slice(0, 8)) {
      if (!item || typeof item !== 'object') continue;
      const d = item as Record<string, unknown>;
      const normalizedDocUrl = normalizeImageDataUrlPrefix(typeof d.imageUrl === 'string' ? d.imageUrl : '');
      if (!isAllowedDocImageUrl(normalizedDocUrl)) continue;
      docs.push({
        id: typeof d.id === 'string' && d.id.trim() ? d.id.trim().slice(0, 40) : `doc_${crypto.randomUUID().slice(0, 8)}`,
        label: typeof d.label === 'string' ? d.label.trim().slice(0, 60) : 'ID Document',
        imageUrl: normalizedDocUrl,
        visibility: sanitizeVisibility(d.visibility, 'pin_locked'),
      });
    }
    out.documents = docs;
  }

  // Handle Emergency / Verification PIN securely (scrypt-hashed, never stored plaintext)
  if (obj.clearEmergencyPin === true) {
    out.emergencyPinHash = undefined;
    out.hasEmergencyPin = false;
  } else if (typeof obj.newEmergencyPin === 'string' && /^\d{4,6}$/.test(obj.newEmergencyPin.trim())) {
    out.emergencyPinHash = hashPassword(obj.newEmergencyPin.trim());
    out.hasEmergencyPin = true;
  } else if (existing?.emergencyPinHash) {
    out.emergencyPinHash = existing.emergencyPinHash;
    out.hasEmergencyPin = true;
  } else {
    out.hasEmergencyPin = false;
  }

  return out;
}

function formatOwnerCard(card: DigitalCard): DigitalCard {
  if (!card.personalInfo) return card;
  return {
    ...card,
    personalInfo: stripPersonalPinHash(card.personalInfo),
  };
}

