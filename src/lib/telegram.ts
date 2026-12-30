const SESSION_STORAGE_KEY = 'caraa_birrii_customer_session_v1';

interface TelegramUser {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
}

interface TelegramCloudStorage {
  getItem: (key: string, callback: (err: Error | null, value?: string) => void) => void;
  setItem: (key: string, value: string, callback?: (err: Error | null, stored?: boolean) => void) => void;
  removeItem: (key: string, callback?: (err: Error | null, removed?: boolean) => void) => void;
}

interface TelegramWebApp {
  version?: string;
  isVersionAtLeast?: (version: string) => boolean;
  initData?: string;
  initDataUnsafe?: {
    user?: TelegramUser;
  };
  colorScheme?: 'light' | 'dark';
  ready?: () => void;
  expand?: () => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  enableClosingConfirmation?: () => void;
  HapticFeedback?: {
    impactOccurred?: (style: 'light' | 'medium' | 'heavy') => void;
    notificationOccurred?: (type: 'error' | 'success' | 'warning') => void;
  };
  CloudStorage?: TelegramCloudStorage;
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebApp;
    };
  }
}

export interface SavedCustomerSession {
  token: string;
  fullName: string;
  phone: string;
}

export function getTelegramWebApp(): TelegramWebApp | null {
  if (typeof window === 'undefined') return null;
  return window.Telegram?.WebApp || null;
}

function supportsVersion(tg: TelegramWebApp | null, minVersion: string): boolean {
  if (!tg) return false;
  if (typeof tg.isVersionAtLeast === 'function') {
    return tg.isVersionAtLeast(minVersion);
  }
  const current = parseFloat(tg.version || '0');
  const required = parseFloat(minVersion);
  return Number.isFinite(current) && current >= required;
}

function getSupportedCloudStorage(): TelegramCloudStorage | null {
  const tg = getTelegramWebApp();
  if (!tg || !supportsVersion(tg, '6.9') || !tg.CloudStorage) {
    return null;
  }
  return tg.CloudStorage;
}

export function initTelegramApp(): void {
  const tg = getTelegramWebApp();
  if (!tg) return;
  try {
    tg.ready?.();
    tg.expand?.();
    if (supportsVersion(tg, '6.1')) {
      tg.setHeaderColor?.('#030F0A');
      tg.setBackgroundColor?.('#030F0A');
    }
  } catch {
    // Graceful no-op outside Telegram client
  }
}

export function getTelegramUser(): {
  id: string;
  suggestedName: string;
  username?: string;
  photoUrl?: string;
} | null {
  const user = getTelegramWebApp()?.initDataUnsafe?.user;
  if (!user || !user.id) return null;
  const full = [user.first_name, user.last_name].filter(Boolean).join(' ').trim();
  const safePhoto =
    typeof user.photo_url === 'string' && /^https:\/\//i.test(user.photo_url.trim())
      ? user.photo_url.trim()
      : undefined;
  return {
    id: String(user.id),
    suggestedName: full || user.username || '',
    username: typeof user.username === 'string' && user.username.trim() ? user.username.trim() : undefined,
    photoUrl: safePhoto,
  };
}

export function getTelegramInitData(): string {
  return getTelegramWebApp()?.initData || '';
}

export function hapticTap(): void {
  const tg = getTelegramWebApp();
  if (!supportsVersion(tg, '6.1')) return;
  try {
    tg?.HapticFeedback?.impactOccurred?.('light');
  } catch {
    // Ignore outside Telegram
  }
}

export function hapticSuccess(): void {
  const tg = getTelegramWebApp();
  if (!supportsVersion(tg, '6.1')) return;
  try {
    tg?.HapticFeedback?.notificationOccurred?.('success');
  } catch {
    // Ignore outside Telegram
  }
}

export function saveCustomerSession(session: SavedCustomerSession): void {
  const serialized = JSON.stringify(session);
  try {
    window.localStorage.setItem(SESSION_STORAGE_KEY, serialized);
  } catch {
    // Storage restricted
  }
  const cloud = getSupportedCloudStorage();
  if (cloud) {
    try {
      cloud.setItem(SESSION_STORAGE_KEY, serialized);
    } catch {
      // CloudStorage unavailable
    }
  }
}

export function peekCachedCustomerSession(): SavedCustomerSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedCustomerSession>;
    if (parsed && typeof parsed.token === 'string' && parsed.token.length > 10) {
      return {
        token: parsed.token,
        fullName: typeof parsed.fullName === 'string' ? parsed.fullName : '',
        phone: typeof parsed.phone === 'string' ? parsed.phone : '',
      };
    }
  } catch {
    // Ignore corrupted localStorage
  }
  return null;
}

export async function loadCustomerSession(): Promise<SavedCustomerSession | null> {
  // 1. Check fast localStorage first
  const cached = peekCachedCustomerSession();
  if (cached) return cached;
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SavedCustomerSession>;
      if (parsed && typeof parsed.token === 'string' && parsed.token.length > 10) {
        return {
          token: parsed.token,
          fullName: typeof parsed.fullName === 'string' ? parsed.fullName : '',
          phone: typeof parsed.phone === 'string' ? parsed.phone : '',
        };
      }
    }
  } catch {
    // Ignore corrupted localStorage
  }

  // 2. Fallback to Telegram CloudStorage only when supported (Bot API >= 6.9)
  const cloud = getSupportedCloudStorage();
  if (cloud) {
    return new Promise((resolve) => {
      try {
        cloud.getItem(SESSION_STORAGE_KEY, (err, value) => {
          if (err || !value) {
            resolve(null);
            return;
          }
          try {
            const parsed = JSON.parse(value) as Partial<SavedCustomerSession>;
            if (parsed && typeof parsed.token === 'string' && parsed.token.length > 10) {
              const session: SavedCustomerSession = {
                token: parsed.token,
                fullName: typeof parsed.fullName === 'string' ? parsed.fullName : '',
                phone: typeof parsed.phone === 'string' ? parsed.phone : '',
              };
              try {
                window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
              } catch {
                // Ignore
              }
              resolve(session);
              return;
            }
          } catch {
            // Ignore
          }
          resolve(null);
        });
      } catch {
        resolve(null);
      }
    });
  }

  return null;
}

export function clearCustomerSession(): void {
  try {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore
  }
  const cloud = getSupportedCloudStorage();
  if (cloud) {
    try {
      cloud.removeItem(SESSION_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }
}
