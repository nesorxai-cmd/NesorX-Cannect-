import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { OrderStatus, PaymentStatus, PermissionKey, UserRole } from '../../src/types';

export const ALL_PERMISSIONS: PermissionKey[] = [
  'customers.read',
  'customers.update',
  'customers.suspend',
  'cards.read',
  'cards.publish',
  'cards.archive',
  'products.read',
  'products.create',
  'products.update',
  'inventory.manage',
  'orders.read',
  'orders.update',
  'subscriptions.read',
  'subscriptions.manage',
  'payments.read',
  'payments.review',
  'payments.verify',
  'refunds.approve',
  'analytics.read',
  'reports.export',
  'admins.invite',
  'admins.manage',
  'settings.manage',
  'audit_logs.read',
];

export const ROLE_DEFAULT_PERMISSIONS: Record<UserRole, PermissionKey[]> = {
  super_admin: ALL_PERMISSIONS,
  admin: [
    'customers.read',
    'customers.update',
    'cards.read',
    'cards.publish',
    'products.read',
    'orders.read',
    'orders.update',
    'subscriptions.read',
    'payments.read',
    'payments.review',
    'analytics.read',
  ],
  customer: [],
  public: [],
};

export function hasPermission(
  role: UserRole,
  grantedPermissions: PermissionKey[],
  required: PermissionKey,
): boolean {
  if (role === 'super_admin') return true;
  if (role !== 'admin') return false;
  return grantedPermissions.includes(required);
}

export const INITIAL_ADMIN_EMAIL = 'nesorx.ai@gmail.com';

export function resolveGoogleSignupRole(
  email: string,
  emailVerified: boolean,
  hasSuperAdmin: boolean,
): { role: UserRole; permissions: PermissionKey[] } {
  const normalized = email.trim().toLowerCase();
  if (emailVerified && !hasSuperAdmin && normalized === INITIAL_ADMIN_EMAIL) {
    return { role: 'super_admin', permissions: [...ALL_PERMISSIONS] };
  }
  return { role: 'customer', permissions: [] };
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, key] = storedHash.split(':');
  if (!salt || !key) return false;
  const keyBuf = Buffer.from(key, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

const SECRET_FILE_PATH = path.resolve(process.cwd(), '.data', '.session-secret');

function loadOrCreatePersistentSecret(): string {
  try {
    if (fs.existsSync(SECRET_FILE_PATH)) {
      const existing = fs.readFileSync(SECRET_FILE_PATH, 'utf8').trim();
      if (existing.length >= 32) return existing;
    }
    const dir = path.dirname(SECRET_FILE_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(SECRET_FILE_PATH, generated, { encoding: 'utf8', mode: 0o600 });
    return generated;
  } catch {
    return crypto.randomBytes(32).toString('hex');
  }
}

const RUNTIME_FALLBACK_SECRET = loadOrCreatePersistentSecret();

function getSessionSecret(): string {
  return process.env.SESSION_SECRET || RUNTIME_FALLBACK_SECRET;
}

export interface SessionTokenPayload {
  uid: string;
  role: UserRole;
  exp: number;
}

export function signSessionToken(payload: SessionTokenPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string | undefined): SessionTokenPayload | null {
  if (!token) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionTokenPayload;
    if (!parsed.uid || !parsed.role || typeof parsed.exp !== 'number') return null;
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export const ORDER_STATUS_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['processing', 'cancelled'],
  processing: ['ready_for_dispatch', 'cancelled'],
  ready_for_dispatch: ['shipped', 'cancelled'],
  shipped: ['delivered'],
  delivered: ['refunded'],
  cancelled: ['refunded'],
  refunded: [],
};

export function canTransitionOrderStatus(from: OrderStatus, to: OrderStatus): boolean {
  if (from === to) return false;
  return ORDER_STATUS_TRANSITIONS[from]?.includes(to) ?? false;
}

export const PAYMENT_STATUS_TRANSITIONS: Record<PaymentStatus, PaymentStatus[]> = {
  pending: ['under_review', 'verified', 'rejected'],
  under_review: ['verified', 'rejected'],
  verified: ['refunded'],
  rejected: [],
  refunded: [],
};

export function canTransitionPaymentStatus(from: PaymentStatus, to: PaymentStatus): boolean {
  if (from === to) return false;
  return PAYMENT_STATUS_TRANSITIONS[from]?.includes(to) ?? false;
}

// Simple sliding-window in-memory rate limiter
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const entry = rateBuckets.get(key);
  if (!entry || now > entry.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxRequests) {
    return false;
  }
  entry.count += 1;
  return true;
}
