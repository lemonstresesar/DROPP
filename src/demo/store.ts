import type { UserSession } from '../types/dropp';
import { REFERRAL_BONUS_FCFA } from '../utils/commerce';
import { createInitialDemoDb, type DemoDatabase } from './seed';

export const DEMO_STORAGE_KEY = 'dropp-demo-v1';
export const DEMO_ACTIVE_UID_KEY = 'dropp-demo-active-uid';
export const DEMO_UPDATED_EVENT = 'dropp-demo-updated';

let memoryDb: DemoDatabase | null = null;
let memoryActiveUid: string | null = null;
let memoryFallbackActive = false;
let storageQuotaWarning: string | null = null;
const localListeners = new Set<() => void>();

function notifyAll(): void {
  for (const listener of localListeners) {
    try {
      listener();
    } catch {
      // Ignore individual subscriber errors
    }
  }
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent(DEMO_UPDATED_EVENT));
    } catch {
      // Ignore
    }
  }
}

function getSafeLocalStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
    if (typeof globalThis !== 'undefined' && (globalThis as { localStorage?: Storage }).localStorage) {
      return (globalThis as { localStorage: Storage }).localStorage;
    }
  } catch {
    // Ignore storage access errors
  }
  return null;
}

function getSafeSessionStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return window.sessionStorage;
    }
    if (typeof globalThis !== 'undefined' && (globalThis as { sessionStorage?: Storage }).sessionStorage) {
      return (globalThis as { sessionStorage: Storage }).sessionStorage;
    }
  } catch {
    // Ignore storage access errors
  }
  return null;
}

function isValidDemoDb(candidate: unknown): candidate is DemoDatabase {
  if (!candidate || typeof candidate !== 'object') return false;
  const obj = candidate as Partial<DemoDatabase>;
  return (
    obj.version === 1 &&
    Boolean(obj.users && typeof obj.users === 'object') &&
    Boolean(obj.wallets && typeof obj.wallets === 'object') &&
    Array.isArray(obj.shops) &&
    Array.isArray(obj.posts) &&
    Array.isArray(obj.orders)
  );
}

function persistDemoDb(db: DemoDatabase): void {
  memoryDb = db;
  const ls = getSafeLocalStorage();
  if (!ls) return;
  try {
    ls.setItem(DEMO_STORAGE_KEY, JSON.stringify(db));
    memoryFallbackActive = false;
    storageQuotaWarning = null;
  } catch {
    memoryFallbackActive = true;
    storageQuotaWarning =
      'Espace navigateur saturé (média volumineux) : les modifications restent actives en mémoire pour cette session.';
  }
}

export function getDemoStorageWarning(): string | null {
  return storageQuotaWarning;
}

export function readDemoDb(): DemoDatabase {
  if (memoryFallbackActive && memoryDb) {
    return memoryDb;
  }

  const ls = getSafeLocalStorage();
  if (ls) {
    try {
      const raw = ls.getItem(DEMO_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (isValidDemoDb(parsed)) {
          memoryDb = parsed;
          return parsed;
        }
      }
    } catch {
      // Corrupt or unreadable storage -> reseed below
    }
  } else if (memoryDb) {
    return memoryDb;
  }

  const seeded = createInitialDemoDb();
  persistDemoDb(seeded);
  return seeded;
}

export function mutateDemoDb<T>(mutator: (db: DemoDatabase) => T): T {
  const current = readDemoDb();
  const working: DemoDatabase = JSON.parse(JSON.stringify(current)) as DemoDatabase;
  const result = mutator(working);
  persistDemoDb(working);
  notifyAll();
  return result;
}

export function getActiveDemoUid(): string | null {
  const ss = getSafeSessionStorage();
  if (ss) {
    try {
      const val = ss.getItem(DEMO_ACTIVE_UID_KEY);
      memoryActiveUid = val ? val.trim() : null;
      return memoryActiveUid;
    } catch {
      return memoryActiveUid;
    }
  }
  return memoryActiveUid;
}

export function setActiveDemoUid(uid: string | null): void {
  memoryActiveUid = uid ? uid.trim() : null;
  const ss = getSafeSessionStorage();
  if (ss) {
    try {
      if (memoryActiveUid) {
        ss.setItem(DEMO_ACTIVE_UID_KEY, memoryActiveUid);
      } else {
        ss.removeItem(DEMO_ACTIVE_UID_KEY);
      }
    } catch {
      // Ignore sessionStorage errors
    }
  }
  notifyAll();
}

export function resetDemoDatabase(): DemoDatabase {
  memoryFallbackActive = false;
  storageQuotaWarning = null;
  memoryActiveUid = null;

  const ls = getSafeLocalStorage();
  if (ls) {
    try {
      ls.removeItem(DEMO_STORAGE_KEY);
      const keysToRemove: string[] = [];
      for (let i = 0; i < ls.length; i++) {
        const key = ls.key(i);
        if (
          key &&
          (key.startsWith('dropp_cart_') ||
            key.startsWith('dropp_queue_') ||
            key.startsWith('dropp_recent_'))
        ) {
          keysToRemove.push(key);
        }
      }
      for (const k of keysToRemove) {
        ls.removeItem(k);
      }
    } catch {
      // Ignore
    }
  }

  const ss = getSafeSessionStorage();
  if (ss) {
    try {
      ss.removeItem(DEMO_ACTIVE_UID_KEY);
    } catch {
      // Ignore
    }
  }

  const fresh = createInitialDemoDb();
  persistDemoDb(fresh);
  notifyAll();
  return fresh;
}

export function subscribeDemoStore(listener: () => void): () => void {
  localListeners.add(listener);

  const onStorage = (ev: StorageEvent) => {
    if (
      ev.key === null ||
      ev.key === DEMO_STORAGE_KEY ||
      ev.key === DEMO_ACTIVE_UID_KEY
    ) {
      if (ev.key === DEMO_STORAGE_KEY) {
        memoryFallbackActive = false;
      }
      listener();
    }
  };

  const onUpdated = () => {
    listener();
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('storage', onStorage);
    window.addEventListener(DEMO_UPDATED_EVENT, onUpdated);
  }

  return () => {
    localListeners.delete(listener);
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(DEMO_UPDATED_EVENT, onUpdated);
    }
  };
}

export function buildUserSessionFromDb(
  db: DemoDatabase,
  uid: string | null
): UserSession | null {
  if (!uid) return null;
  const u = db.users[uid];
  if (!u) return null;
  const w = db.wallets[uid];

  const referrals = Object.values(db.users)
    .filter((other) => other.uid !== uid && other.referredByCode === u.referralCode)
    .map((other) => ({
      uid: other.uid,
      displayName: other.displayName,
      hasCompletedFirstOrder: Boolean(other.hasCompletedFirstOrder),
      bonusFcfa: other.hasCompletedFirstOrder ? REFERRAL_BONUS_FCFA : 0,
      status: other.hasCompletedFirstOrder ? ('rewarded' as const) : ('pending' as const),
    }));

  return {
    uid: u.uid,
    email: u.email,
    displayName: u.displayName,
    role: u.role,
    vendorStatus: u.vendorStatus,
    isCertified: u.isCertified,
    city: u.city,
    neighborhood: u.neighborhood,
    ...(u.shopId ? { shopId: u.shopId } : {}),
    walletBalanceFcfa: Number(w?.availableFcfa ?? u.walletBalanceFcfa ?? 0),
    pendingEscrowFcfa: Number(w?.pendingFcfa ?? u.pendingEscrowFcfa ?? 0),
    referralBonusEarnedFcfa: Number(w?.referralFcfa ?? 0),
    ...(u.referredByCode ? { referredByCode: u.referredByCode } : {}),
    hasCompletedFirstOrder: Boolean(u.hasCompletedFirstOrder),
    referralCode: u.referralCode,
    referrals,
    ...(u.avatarUrl ? { avatarUrl: u.avatarUrl } : {}),
    ...(u.bio ? { bio: u.bio } : {}),
    hasEscrowPin: Boolean(db.escrowPins[uid] || u.hasEscrowPin),
    ...(Array.isArray(u.deliveryHubs) ? { deliveryHubs: u.deliveryHubs } : {}),
    ...(Array.isArray(u.savedMoMoAccounts) ? { savedMoMoAccounts: u.savedMoMoAccounts } : {}),
    emailVerified: true,
    disabled: Boolean(u.disabled),
  };
}
