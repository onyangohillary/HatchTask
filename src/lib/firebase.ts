import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import type { UserProfile } from '../types.ts';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();

let inMemorySessionToken: string | null = null;

export function setInMemorySessionToken(token: string | null): void {
  inMemorySessionToken = token;
}

export const signInWithGoogle = async () => {
  inMemorySessionToken = null;
  return signInWithPopup(auth, googleAuthProvider);
};

export async function parseJsonResponse<T>(res: Response): Promise<T> {
  const contentType = res.headers.get('content-type') || '';
  const text = await res.text();
  if (!contentType.includes('application/json')) {
    if (text.trimStart().startsWith('<')) {
      throw new Error(
        'The server returned an HTML page instead of JSON. Please refresh the page and try again.',
      );
    }
    throw new Error(text.trim() || `Unexpected response from server (HTTP ${res.status}).`);
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`Invalid JSON response from server (HTTP ${res.status}).`);
  }
}

export async function signInWithEmail(email: string, password: string): Promise<UserProfile> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'HatchTask',
    },
    body: JSON.stringify({ email: email.trim(), password }),
  });

  const data = await parseJsonResponse<{
    token?: string;
    user?: UserProfile;
    error?: string;
  }>(res);
  if (!res.ok || !data.token || !data.user) {
    throw new Error(data.error || 'Unable to sign in. Please try again.');
  }

  inMemorySessionToken = data.token;
  return data.user;
}

export async function registerWithEmail(
  email: string,
  password: string,
  displayName?: string,
): Promise<UserProfile> {
  const res = await fetch('/api/auth/register', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'HatchTask',
    },
    body: JSON.stringify({
      email: email.trim(),
      password,
      displayName: displayName?.trim() || null,
    }),
  });

  const data = await parseJsonResponse<{
    token?: string;
    user?: UserProfile;
    error?: string;
  }>(res);
  if (!res.ok || !data.token || !data.user) {
    throw new Error(data.error || 'Unable to register account. Please try again.');
  }

  inMemorySessionToken = data.token;
  return data.user;
}

export async function restoreLocalSession(): Promise<UserProfile | null> {
  try {
    const res = await fetch('/api/auth/session', {
      method: 'GET',
      credentials: 'include',
    });
    if (!res.ok) {
      inMemorySessionToken = null;
      return null;
    }
    const data = await parseJsonResponse<{
      authenticated?: boolean;
      token?: string;
      user?: UserProfile | null;
    }>(res);
    if (data.authenticated && data.token && data.user) {
      inMemorySessionToken = data.token;
      return data.user;
    }
    inMemorySessionToken = null;
    return null;
  } catch {
    inMemorySessionToken = null;
    return null;
  }
}

export async function signInWithTestAccount(): Promise<UserProfile> {
  const res = await fetch('/api/auth/demo', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'HatchTask',
    },
  });

  const data = await parseJsonResponse<{
    token?: string;
    user?: UserProfile;
    error?: string;
  }>(res);
  if (!res.ok || !data.token || !data.user) {
    throw new Error(data.error || 'Unable to sign in to guest account. Please try again.');
  }

  inMemorySessionToken = data.token;
  return data.user;
}

export async function logOut(): Promise<void> {
  inMemorySessionToken = null;
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'X-Requested-With': 'HatchTask',
      },
    });
  } catch {
    // Best-effort server cookie clear
  }
  if (auth.currentUser) {
    await signOut(auth);
  }
}

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  let token = inMemorySessionToken;
  if (!token) {
    await auth.authStateReady();
    const user = auth.currentUser;
    if (!user) {
      throw new Error('User must be signed in.');
    }
    token = await user.getIdToken();
  }

  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}

export function mapAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';

  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. Please check your credentials and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/weak-password':
      return 'Password is too weak. Please use at least 8 characters.';
    case 'auth/too-many-requests':
      return 'Too many unsuccessful attempts. Please wait a moment before trying again.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in window was closed before completing.';
    case 'auth/popup-blocked':
      return 'Pop-up was blocked by your browser. Allow pop-ups for this site and try again.';
    case 'auth/operation-not-allowed':
      return 'This sign-in provider is not enabled. Use Google Sign-In or email and password.';
    case 'auth/network-request-failed':
      return 'Network error while contacting authentication service. Check your connection and retry.';
    default:
      if (error instanceof Error && error.message) {
        return error.message;
      }
      return 'Authentication failed. Please try again.';
  }
}
