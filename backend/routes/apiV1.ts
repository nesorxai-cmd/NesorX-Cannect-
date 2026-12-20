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
  normalizeSlug,
  validateSafeUrl,
  validateSlug,
} from '../../src/utils/cardLogic';
import type {
  CardMessage,
  DigitalCard,
  OrderStatus,
  PermissionKey,
  PlanId,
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
    const hasSuperAdmin = db.users.some((u) => u.role === 'super_admin');
    const googleAuthEnabled = isGoogleAuthConfigured();
    const { token } = extractSessionToken(req);
    const payload = verifySessionToken(token);
    if (!payload) {
      res.json({ user: null, hasSuperAdmin, googleAuthEnabled });
      return;
    }
    const user = db.users.find((u) => u.id === payload.uid);
    res.json({
      user: user && user.status !== 'suspended' ? sanitizeUser(user) : null,
      hasSuperAdmin,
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
      if (target.email.toLowerCase() === INITIAL_ADMIN_EMAIL && target.role !== 'super_admin') {
        target.role = 'super_admin';
        target.permissions = [...ALL_PERMISSIONS];
      }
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
    });

    recordAudit(userId, newUser.role, 'auth.google_signup', 'user', userId, 'success');
    const token = setSessionCookie(req, res, newUser);
    res.status(201).json({ user: sanitizeUser(newUser), token });
  });

  router.post('/auth/bootstrap-admin', (req, res) => {
    const db = store.read();
    const alreadyHasSuperAdmin = db.users.some((u) => u.role === 'super_admin');
    if (alreadyHasSuperAdmin) {
      res.status(403).json({ error: 'Super Admin bootstrap is locked because an administrator already exists.' });
      return;
    }

    const configuredToken = process.env.ADMIN_BOOTSTRAP_TOKEN;
    if (configuredToken && configuredToken !== 'replace-with-one-time-admin-bootstrap-token') {
      if (req.body?.bootstrapToken !== configuredToken) {
        res.status(403).json({ error: 'Invalid bootstrap token.' });
        return;
      }
    }

    const schema = z.object({
      fullName: z.string().trim().min(2).max(100),
      email: z.string().trim().email().max(120),
      password: z.string().min(8).max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid Super Admin details.' });
      return;
    }

    const now = new Date().toISOString();
    const adminId = `adm_${crypto.randomUUID().slice(0, 8)}`;
    const adminUser: StoredUser = {
      id: adminId,
      fullName: parsed.data.fullName,
      email: parsed.data.email.toLowerCase(),
      businessName: 'NesorX AI',
      role: 'super_admin',
      permissions: ALL_PERMISSIONS,
      status: 'active',
      emailVerified: true,
      mfaEnabled: false,
      preferredLanguage: 'en',
      authProvider: 'password',
      createdAt: now,
      lastLoginAt: now,
      passwordHash: hashPassword(parsed.data.password),
    };

    store.mutate((draft) => {
      draft.users.push(adminUser);
    });
    recordAudit(adminId, 'super_admin', 'admin.bootstrapped', 'user', adminId, 'success');
    const token = setSessionCookie(req, res, adminUser);
    res.status(201).json({ user: sanitizeUser(adminUser), token });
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
      }));
    res.json({ cards });
  });

  router.get('/public/cards/:slug', (req, res) => {
    const slug = normalizeSlug(req.params.slug || '');
    const card = store.read().cards.find((c) => c.slug === slug);
    if (!card) {
      res.status(404).json({ error: 'Digital business card not found.' });
      return;
    }
    if (card.status !== 'published' || !card.isPublic) {
      res.status(404).json({ error: 'This digital business card is currently private or unpublished.' });
      return;
    }
    if (card.expiresAt && new Date(card.expiresAt).getTime() < Date.now()) {
      res.status(410).json({ error: 'This trial card has expired.' });
      return;
    }

    // Filter out private owner fields and internal analytics from public view
    const { ownerId: _, versions: __, analytics: ___, ...publicCard } = card;
    res.json({ card: publicCard });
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
      res.status(404).json({ error: 'Published card not found.' });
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
      return entry;
    });

    if (!saved) {
      res.status(404).json({ error: 'Published card not found.' });
      return;
    }
    res.status(201).json({ ok: true, id: saved.id });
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
      const reply = await runGeminiAssistant({
        systemInstruction: buildCardAssistantPrompt(card),
        message: parsed.data.message,
        history: parsed.data.history || [],
      });
      store.mutate((draft) => {
        const target = draft.cards.find((c) => c.id === card.id);
        if (target) target.analytics = applyTrackEvent(target.analytics, 'ai_question');
      });
      res.json({ reply });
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

    store.mutate((draft) => {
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
            link: '/admin/support',
            createdAt: now,
          });
        });
    });

    res.status(201).json({ ok: true, referenceId: id });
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
    const userId = req.currentUser!.id;
    const cards = store.read().cards.filter((c) => c.ownerId === userId);
    res.json({ cards });
  });

  router.get('/cards/check-slug/:slug', requireAuth, (req: AuthenticatedRequest, res) => {
    const normalized = normalizeSlug(req.params.slug || '');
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
    const rawSlug = normalizeSlug(req.body?.slug || req.body?.title || `card-${Date.now()}`);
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
        profileImage: req.body?.profile?.profileImage || '',
        coverImage: req.body?.profile?.coverImage || '',
      },
      business: {
        businessName: String(req.body?.business?.businessName || user.businessName || 'My Business').slice(0, 120),
        businessNameHi: req.body?.business?.businessNameHi || '',
        businessLogo: req.body?.business?.businessLogo || '',
        tagline: String(req.body?.business?.tagline || '').slice(0, 200),
        category: req.body?.business?.category || 'startup',
        address: String(req.body?.business?.address || '').slice(0, 240),
        addressHi: req.body?.business?.addressHi || '',
        businessHours: String(req.body?.business?.businessHours || '').slice(0, 120),
      },
      contact: {
        phone: String(req.body?.contact?.phone || user.phone || '').slice(0, 32),
        whatsapp: String(req.body?.contact?.whatsapp || user.phone || '').slice(0, 32),
        email: String(req.body?.contact?.email || user.email).slice(0, 120),
        website: req.body?.contact?.website && validateSafeUrl(req.body.contact.website) ? req.body.contact.website : '',
      },
      socialLinks: Array.isArray(req.body?.socialLinks)
        ? req.body.socialLinks.filter((l: { url?: string }) => !l?.url || validateSafeUrl(l.url))
        : [],
      sections: Array.isArray(req.body?.sections) ? req.body.sections : [],
      theme: req.body?.theme || {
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
    };

    store.mutate((draft) => {
      draft.cards.unshift(card);
    });
    recordAudit(user.id, user.role, 'card.created', 'digital_card', card.id, 'success');
    res.status(201).json({ card });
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
    if (existing.ownerId !== user.id) {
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

    const nextSlug = req.body?.slug ? normalizeSlug(req.body.slug) : existing.slug;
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
        slug: nextSlug,
        title: req.body?.title ? String(req.body.title).slice(0, 120) : curr.title,
        status: nextStatus,
        isPublic: nextStatus === 'published',
        templateId: req.body?.templateId || curr.templateId,
        language: req.body?.language || curr.language,
        profile: req.body?.profile || curr.profile,
        business: req.body?.business || curr.business,
        contact: req.body?.contact || curr.contact,
        socialLinks: Array.isArray(req.body?.socialLinks)
          ? req.body.socialLinks.filter((l: { url?: string }) => !l?.url || validateSafeUrl(l.url))
          : curr.socialLinks,
        sections: Array.isArray(req.body?.sections) ? req.body.sections : curr.sections,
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
    res.json({ card: updated });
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
    if (existing.ownerId !== user.id) {
      res.status(403).json({ error: 'You do not have permission to update this card.' });
      return;
    }

    const updated = store.mutate((draft) => {
      const target = draft.cards.find((c) => c.id === cardId);
      if (!target) return null;
      target.status = parsed.data.status;
      target.isPublic = parsed.data.status === 'published';
      target.updatedAt = new Date().toISOString();
      target.version += 1;
      return target;
    });

    recordAudit(user.id, user.role, `card.status_${parsed.data.status}`, 'digital_card', cardId, 'success');
    res.json({ card: updated });
  });

  router.delete('/cards/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.currentUser!;
    const cardId = req.params.id;
    const existing = store.read().cards.find((c) => c.id === cardId);
    if (!existing) {
      res.status(404).json({ error: 'Card not found.' });
      return;
    }
    if (existing.ownerId !== user.id) {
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
    const isAdminUser = user.role === 'admin' || user.role === 'super_admin';
    const incomingList = Array.isArray(req.body?.cards) ? (req.body.cards as DigitalCard[]).slice(0, 100) : [];
    if (incomingList.length === 0) {
      res.json({ synced: 0, cards: store.read().cards.filter((c) => isAdminUser || c.ownerId === user.id) });
      return;
    }

    let synced = 0;
    store.mutate((draft) => {
      for (const raw of incomingList) {
        if (!raw || typeof raw.id !== 'string' || typeof raw.slug !== 'string') continue;
        const cleanId = raw.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
        const cleanSlug = normalizeSlug(raw.slug);
        if (!cleanId || cleanSlug.length < 3) continue;

        const existingById = draft.cards.find((c) => c.id === cleanId);
        if (existingById) {
          if (existingById.ownerId !== user.id && !isAdminUser) continue;
          const incomingMs = Date.parse(raw.updatedAt || '') || 0;
          const existingMs = Date.parse(existingById.updatedAt || '') || 0;
          if (incomingMs >= existingMs) {
            const status = ['draft', 'published', 'unpublished', 'expired', 'archived'].includes(raw.status)
              ? raw.status
              : existingById.status;
            Object.assign(existingById, {
              ...existingById,
              slug: cleanSlug,
              title: (raw.title || existingById.title).slice(0, 160),
              status,
              isPublic: status === 'published',
              templateId: raw.templateId || existingById.templateId,
              language: raw.language || existingById.language,
              profile: raw.profile
                ? {
                    ...existingById.profile,
                    ...raw.profile,
                    profileImage: raw.profile.profileImage || existingById.profile.profileImage,
                    coverImage: raw.profile.coverImage || existingById.profile.coverImage,
                  }
                : existingById.profile,
              business: raw.business
                ? {
                    ...existingById.business,
                    ...raw.business,
                    businessLogo: raw.business.businessLogo || existingById.business.businessLogo,
                  }
                : existingById.business,
              contact: raw.contact || existingById.contact,
              socialLinks: Array.isArray(raw.socialLinks) ? raw.socialLinks.slice(0, 30) : existingById.socialLinks,
              sections: Array.isArray(raw.sections) ? raw.sections.slice(0, 30) : existingById.sections,
              theme: raw.theme || existingById.theme,
              version: Math.max(existingById.version, Number(raw.version) || 1),
              updatedAt: raw.updatedAt || new Date().toISOString(),
            });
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
        const restoredCard: DigitalCard = {
          id: cleanId,
          ownerId: isAdminUser && raw.ownerId ? String(raw.ownerId).slice(0, 128) : user.id,
          ownerEmail: raw.ownerEmail ? String(raw.ownerEmail).slice(0, 120) : user.email,
          slug: finalSlug,
          title: (raw.title || raw.profile?.fullName || 'Digital Card').slice(0, 160),
          status,
          isPublic: status === 'published',
          templateId: raw.templateId || 'orange-tech',
          language: raw.language || 'en',
          profile: raw.profile || { fullName: 'Card Owner', jobTitle: '', bio: '' },
          business: raw.business || { businessName: '', category: 'individual', address: '' },
          contact: raw.contact || { phone: '', whatsapp: '', email: user.email },
          socialLinks: Array.isArray(raw.socialLinks) ? raw.socialLinks.slice(0, 30) : [],
          sections: Array.isArray(raw.sections) ? raw.sections.slice(0, 30) : [],
          theme: raw.theme || {
            backgroundColor: '#0C0C0D',
            surfaceColor: '#151518',
            textColor: '#FFFFFF',
            accentColor: '#FF4D00',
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

    const visibleCards = store.read().cards.filter((c) => isAdminUser || c.ownerId === user.id);
    res.json({ synced, cards: visibleCards });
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
    const subs = store.read().subscriptions.filter((s) => s.customerId === req.currentUser!.id);
    res.json({ subscriptions: subs, current: subs[0] || null });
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

    const verifiedRevenueMinor = verifiedPayments.reduce((sum, p) => sum + p.amountMinor, 0);
    const refundedMinor = refundedPayments.reduce((sum, p) => sum + p.amountMinor, 0);
    const pendingValueMinor = pendingPayments.reduce((sum, p) => sum + p.amountMinor, 0);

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
        verifiedRevenueMinor,
        refundedMinor,
        netRecordedRevenueMinor: Math.max(0, verifiedRevenueMinor - refundedMinor),
        pendingPaymentValueMinor: pendingValueMinor,
        pendingReviewCount: pendingPayments.length,
      },
      recentAuditLogs: db.auditLogs.slice(0, 12),
    });
  });

  router.get('/admin/customers', requireAuth, requireAdmin('customers.read'), (_req, res) => {
    const customers = store.read().users.filter((u) => u.role === 'customer').map(sanitizeUser);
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
      ...c,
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

  // Admin Inquiries & Full-Platform AI Copilot
  router.get('/admin/inquiries', requireAuth, requireAdmin('customers.read'), (_req, res) => {
    res.json({ inquiries: store.read().contactInquiries });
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

  return router;
}
