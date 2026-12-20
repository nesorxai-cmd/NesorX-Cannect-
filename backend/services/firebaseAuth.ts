import fs from 'node:fs';
import path from 'node:path';
import { getApps, getApp, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';

interface FirebaseAppletConfig {
  projectId?: string;
}

const PLACEHOLDER_PROJECT_IDS = new Set([
  '',
  'remixed-project-id',
  'your-project-id',
  'MY_PROJECT_ID',
]);

let cachedConfig: FirebaseAppletConfig | null | undefined;
let cachedApp: App | null = null;

function readFirebaseConfig(): FirebaseAppletConfig | null {
  if (cachedConfig !== undefined) return cachedConfig;
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (!fs.existsSync(configPath)) {
    cachedConfig = null;
    return null;
  }
  try {
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf8')) as FirebaseAppletConfig;
    const projectId = typeof raw.projectId === 'string' ? raw.projectId.trim() : '';
    if (!projectId || PLACEHOLDER_PROJECT_IDS.has(projectId)) {
      cachedConfig = null;
      return null;
    }
    cachedConfig = { projectId };
    return cachedConfig;
  } catch {
    cachedConfig = null;
    return null;
  }
}

export function isGoogleAuthConfigured(): boolean {
  return readFirebaseConfig() !== null;
}

function getFirebaseAdminApp(): App | null {
  if (cachedApp) return cachedApp;
  const config = readFirebaseConfig();
  if (!config?.projectId) return null;
  // Initialize with projectId only — requires no IAM credentials for verifyIdToken(token)
  cachedApp = getApps().length ? getApp() : initializeApp({ projectId: config.projectId });
  return cachedApp;
}

export interface VerifiedGoogleIdentity {
  uid: string;
  email: string;
  emailVerified: boolean;
  name?: string;
  picture?: string;
}

export async function verifyGoogleIdToken(idToken: string): Promise<VerifiedGoogleIdentity> {
  const app = getFirebaseAdminApp();
  if (!app) {
    throw new Error('Google Sign-In is not configured on this server.');
  }
  // Never pass checkRevoked=true — that requires IAM/service account credentials
  const decoded: DecodedIdToken = await getAuth(app).verifyIdToken(idToken);
  const email = typeof decoded.email === 'string' ? decoded.email.trim().toLowerCase() : '';
  if (!decoded.uid || !email) {
    throw new Error('Google token is missing required email identity claims.');
  }
  if (decoded.email_verified !== true) {
    throw new Error('Your Google account email must be verified to sign in.');
  }
  return {
    uid: decoded.uid,
    email,
    emailVerified: true,
    name: typeof decoded.name === 'string' ? decoded.name.trim() : undefined,
    picture:
      typeof decoded.picture === 'string' && decoded.picture.startsWith('https://')
        ? decoded.picture
        : undefined,
  };
}
