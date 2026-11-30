import type {
  AdminUserRecord,
  AppNotification,
  AuditLogEntry,
  ChatMessage,
  ContainerArrival,
  Conversation,
  DealOfferCard,
  DirectoryEntry,
  DisputeRecord,
  FeedPost,
  MarketplaceCategory,
  OrderRecord,
  PlatformSettings,
  PostComment,
  ProductReview,
  QueuedAction,
  RfqOffer,
  RfqRequest,
  ShopProfile,
  UserSession,
  VendorKycApplication,
  VendorPromo,
  WalletTransaction,
  WithdrawalRequestRecord,
} from '../types/dropp';
import {
  POST_TOMBSTONE_MS,
  REFERRAL_BONUS_FCFA,
  calculateVendorShippingFcfa,
  canBuyerDisputeOrder,
  canReducePostPrice,
  computeCommissionSplit,
  computePostEffectiveUnitPrice,
  computeReducedTiers,
  computeReferralDiscountFcfa,
  qualifiesForReferralReward,
  resolveEscrowOnDispute,
  resolveOrderDeliveryMode,
  resolveShopCommissionPercent,
} from '../utils/commerce';
import {
  canBuy,
  canCreateRfq,
  canLikeAndComment,
  canPublishPostOrStory,
  canRequestVendorKyc,
  canRespondToRfq,
  canSendMessage,
} from '../utils/permissions';
import { DEMO_ACCOUNTS, DEMO_PASSWORD, type DemoDatabase } from './seed';
import {
  buildUserSessionFromDb,
  getActiveDemoUid,
  mutateDemoDb,
  readDemoDb,
  setActiveDemoUid,
} from './store';

const ALL_CATEGORIES: MarketplaceCategory[] = [
  'Mode',
  'Électronique',
  'Beauté',
  'Alimentation',
  'Maison',
  'Autre',
];

const VALID_CARRIERS = new Set([
  'coursier',
  'finexs',
  'danay',
  'touristique',
  'retrait_depot',
]);

function addNotification(
  db: DemoDatabase,
  params: Omit<AppNotification, 'notifId' | 'read' | 'createdAt'>
): void {
  const notif: AppNotification = {
    notifId: `N-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    read: false,
    createdAt: new Date().toISOString(),
    ...params,
  };
  db.notifications.unshift(notif);
  if (db.notifications.length > 200) {
    db.notifications = db.notifications.slice(0, 200);
  }
}

function addAuditLog(
  db: DemoDatabase,
  actorId: string,
  actorName: string,
  entry: {
    action: string;
    targetType: AuditLogEntry['targetType'];
    targetId: string;
    details: string;
  }
): void {
  db.auditLogs.unshift({
    logId: `LOG-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    actorId,
    actorName,
    ...entry,
    createdAt: new Date().toISOString(),
  });
}

function ensureWallet(db: DemoDatabase, uid: string) {
  if (!db.wallets[uid]) {
    db.wallets[uid] = {
      userId: uid,
      availableFcfa: 0,
      pendingFcfa: 0,
      referralFcfa: 0,
    };
  }
  return db.wallets[uid];
}

function syncUserWalletMirror(db: DemoDatabase, uid: string): void {
  const user = db.users[uid];
  const wallet = db.wallets[uid];
  if (user && wallet) {
    user.walletBalanceFcfa = wallet.availableFcfa;
    user.pendingEscrowFcfa = wallet.pendingFcfa;
  }
}

let demoSeq = 0;
function nextDemoSeq(): string {
  demoSeq = (demoSeq + 1) % 10000;
  return String(demoSeq).padStart(2, '0');
}

function randomProofCode(): string {
  return String(1000 + Math.floor(Math.random() * 9000));
}

export function demoHealth(): { ok: true; paymentMode: 'sandbox'; demoMode: true } {
  return { ok: true, paymentMode: 'sandbox', demoMode: true };
}

export function demoSignInQuick(uid: string): UserSession | null {
  const valid = DEMO_ACCOUNTS.some((a) => a.uid === uid);
  if (!valid) return null;
  const db = readDemoDb();
  const session = buildUserSessionFromDb(db, uid);
  if (!session) return null;
  setActiveDemoUid(uid);
  return session;
}

export function demoSignInCredentials(
  email: string,
  password: string
): { ok: true; session: UserSession } | { ok: false; error: string } {
  const cleanEmail = email.trim().toLowerCase();
  const match = DEMO_ACCOUNTS.find((a) => a.email.toLowerCase() === cleanEmail);
  if (!match || password !== DEMO_PASSWORD) {
    return { ok: false, error: 'Identifiants de démonstration incorrects' };
  }
  const db = readDemoDb();
  const session = buildUserSessionFromDb(db, match.uid);
  if (!session) {
    return { ok: false, error: 'Identifiants de démonstration incorrects' };
  }
  setActiveDemoUid(match.uid);
  return { ok: true, session };
}

export function demoSignOut(): void {
  setActiveDemoUid(null);
}

export function demoGetSession(): UserSession | null {
  const uid = getActiveDemoUid();
  if (!uid) return null;
  const db = readDemoDb();
  return buildUserSessionFromDb(db, uid);
}

export function demoDirectory(q: string): DirectoryEntry[] {
  const needle = q.trim().toLowerCase();
  if (!needle) return [];
  const db = readDemoDb();
  const entries: DirectoryEntry[] = [];
  const seenHandles = new Set<string>();

  for (const s of db.shops) {
    if (s.vendorStatus !== 'approved') continue;
    const handle = s.handle.startsWith('@') ? s.handle.slice(1) : s.handle;
    if (
      handle.toLowerCase().includes(needle) ||
      s.name.toLowerCase().includes(needle)
    ) {
      if (!seenHandles.has(handle.toLowerCase())) {
        seenHandles.add(handle.toLowerCase());
        entries.push({
          uid: s.ownerId,
          handle,
          displayName: s.name,
          kind: 'shop',
          isCertified: s.isCertified,
          shopId: s.shopId,
        });
      }
    }
  }

  for (const u of Object.values(db.users)) {
    const rawHandle = u.email.split('@')[0] || u.uid;
    if (
      rawHandle.toLowerCase().includes(needle) ||
      u.displayName.toLowerCase().includes(needle)
    ) {
      if (!seenHandles.has(rawHandle.toLowerCase())) {
        seenHandles.add(rawHandle.toLowerCase());
        entries.push({
          uid: u.uid,
          handle: rawHandle,
          displayName: u.displayName,
          kind: 'user',
          isCertified: u.isCertified,
          ...(u.shopId ? { shopId: u.shopId } : {}),
        });
      }
    }
  }

  return entries.slice(0, 10);
}

export interface DemoScopedSnapshot {
  session: UserSession | null;
  platformSettings: PlatformSettings;
  containerArrivals: ContainerArrival[];
  promos: VendorPromo[];
  shops: ShopProfile[];
  posts: FeedPost[];
  likedIds: string[];
  bookmarkedIds: string[];
  followedShopIds: string[];
  orders: OrderRecord[];
  disputes: DisputeRecord[];
  transactions: WalletTransaction[];
  withdrawalRequests: WithdrawalRequestRecord[];
  notifications: AppNotification[];
  conversations: Conversation[];
  rfqs: RfqRequest[];
  kycApplications: VendorKycApplication[];
  commentsByPost: Record<string, PostComment[]>;
  reviewsByPost: Record<string, ProductReview[]>;
  adminUsers: AdminUserRecord[];
  auditLogs: AuditLogEntry[];
}

export function getScopedDemoSnapshot(uid: string | null): DemoScopedSnapshot {
  const db = readDemoDb();
  const session = buildUserSessionFromDb(db, uid);
  const isAdmin = session?.role === 'admin';
  const isCourier = session?.role === 'courier';
  const isVendorOrPending = Boolean(session && (session.role === 'vendor' || session.shopId));

  const shops = isAdmin
    ? db.shops
    : db.shops.filter(
        (s) => s.vendorStatus === 'approved' || (session?.uid && s.ownerId === session.uid)
      );

  const posts = (isAdmin
    ? db.posts
    : db.posts.filter(
        (p) =>
          p.status === 'published' ||
          (session?.uid && session.role === 'vendor' && p.ownerId === session.uid)
      )
  )
    .slice()
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const promos = isAdmin ? db.promos : db.promos.filter((p) => p.active);

  if (!session) {
    return {
      session: null,
      platformSettings: db.platformSettings,
      containerArrivals: db.containerArrivals,
      promos,
      shops,
      posts,
      likedIds: [],
      bookmarkedIds: [],
      followedShopIds: [],
      orders: [],
      disputes: [],
      transactions: [],
      withdrawalRequests: [],
      notifications: [],
      conversations: [],
      rfqs: [],
      kycApplications: [],
      commentsByPost: db.commentsByPost,
      reviewsByPost: db.reviewsByPost,
      adminUsers: [],
      auditLogs: [],
    };
  }

  const orders = (isAdmin
    ? db.orders
    : isCourier
      ? db.orders.filter(
          (o) =>
            o.courierId === session.uid ||
            ((o.status === 'confirmed' || o.status === 'delivering') && !o.courierId) ||
            o.buyerId === session.uid
        )
      : db.orders.filter(
          (o) => o.buyerId === session.uid || (isVendorOrPending && o.vendorOwnerId === session.uid)
        )
  )
    .slice()
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const disputes = (isAdmin
    ? db.disputes
    : db.disputes.filter(
        (d) => d.buyerId === session.uid || (isVendorOrPending && d.vendorOwnerId === session.uid)
      )
  )
    .slice()
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const transactions = isAdmin
    ? []
    : db.walletTransactions
        .filter((tx) => tx.userId === session.uid)
        .slice()
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const withdrawalRequests = (isAdmin
    ? db.withdrawalRequests
    : db.withdrawalRequests.filter((w) => w.userId === session.uid)
  )
    .slice()
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const notifications = db.notifications
    .filter((n) => n.userId === session.uid)
    .slice()
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 40);

  const conversations = (isAdmin
    ? db.conversations
    : db.conversations.filter(
        (c) => c.buyerId === session.uid || (isVendorOrPending && c.vendorOwnerId === session.uid)
      )
  )
    .slice()
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

  const rfqs = (isAdmin
    ? db.rfqs
    : db.rfqs.filter((r) => r.status === 'open' || r.buyerId === session.uid)
  )
    .slice()
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const kycApplications = (isAdmin
    ? db.kycApplications
    : db.kycApplications.filter((k) => k.userId === session.uid)
  )
    .slice()
    .sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());

  const adminUsers: AdminUserRecord[] = isAdmin
    ? Object.values(db.users).map((u) => {
        const w = db.wallets[u.uid];
        return {
          uid: u.uid,
          email: u.email,
          displayName: u.displayName,
          role: u.role,
          vendorStatus: u.vendorStatus,
          isCertified: u.isCertified,
          disabled: Boolean(u.disabled),
          emailVerified: true,
          city: u.city,
          neighborhood: u.neighborhood,
          ...(u.shopId ? { shopId: u.shopId } : {}),
          walletBalanceFcfa: Number(w?.availableFcfa ?? u.walletBalanceFcfa ?? 0),
          pendingEscrowFcfa: Number(w?.pendingFcfa ?? u.pendingEscrowFcfa ?? 0),
          createdAt: u.createdAt,
        };
      })
    : [];

  return {
    session,
    platformSettings: db.platformSettings,
    containerArrivals: db.containerArrivals,
    promos,
    shops,
    posts,
    likedIds: isAdmin ? [] : db.likesByUser[session.uid] || [],
    bookmarkedIds: isAdmin ? [] : db.bookmarksByUser[session.uid] || [],
    followedShopIds: isAdmin ? [] : db.followingByUser[session.uid] || [],
    orders,
    disputes,
    transactions,
    withdrawalRequests,
    notifications,
    conversations,
    rfqs,
    kycApplications,
    commentsByPost: db.commentsByPost,
    reviewsByPost: db.reviewsByPost,
    adminUsers,
    auditLogs: isAdmin ? db.auditLogs : [],
  };
}

export async function demoCallApi<T = Record<string, unknown>>(
  url: string,
  init: RequestInit = {}
): Promise<{ ok: boolean; status: number; data?: T; error?: string }> {
  const pathname = url.split('?')[0];
  let body: Record<string, unknown> = {};
  if (typeof init.body === 'string' && init.body.trim()) {
    try {
      body = JSON.parse(init.body) as Record<string, unknown>;
    } catch {
      body = {};
    }
  }

  const activeUid = getActiveDemoUid();

  if (pathname === '/api/admin/overview') {
    const db = readDemoDb();
    const session = buildUserSessionFromDb(db, activeUid);
    if (!session || session.role !== 'admin') {
      return { ok: false, status: 403, error: 'Accès Super Admin requis.' };
    }
    const snap = getScopedDemoSnapshot(activeUid);
    return {
      ok: true,
      status: 200,
      data: {
        users: snap.adminUsers,
        withdrawalRequests: snap.withdrawalRequests,
        auditLogs: snap.auditLogs,
        containerArrivals: snap.containerArrivals,
        platformSettings: snap.platformSettings,
      } as unknown as T,
    };
  }

  if (pathname === '/api/payments/momo') {
    const db = readDemoDb();
    const session = buildUserSessionFromDb(db, activeUid);
    if (!session) return { ok: false, status: 401, error: 'Authentification requise.' };
    if (session.role === 'admin') {
      return { ok: false, status: 403, error: 'Le Super Admin n’effectue pas de paiements.' };
    }
    const method = body.method === 'orange_money' ? 'orange_money' : 'mtn_momo';
    const phone = String(body.phone || '').trim();
    if (phone.length < 8) {
      return { ok: false, status: 400, error: 'Numéro Mobile Money valide (≥ 8 chiffres) requis.' };
    }
    const rawOrderRef = String(body.orderRef || '').trim();
    const rawPurpose = String(body.purpose || '').trim();
    let amountFcfa = 0;
    if (rawPurpose === 'order' || rawOrderRef.startsWith('CMD-') || rawOrderRef.startsWith('GLB-')) {
      const matched = db.orders.filter(
        (o) =>
          o.buyerId === session.uid &&
          o.status === 'awaiting_payment' &&
          (o.orderId === rawOrderRef || o.globalOrderId === rawOrderRef)
      );
      if (matched.length === 0) {
        return { ok: false, status: 404, error: 'Aucune commande en attente trouvée.' };
      }
      amountFcfa = matched.reduce((s, o) => s + o.totalFcfa, 0);
    } else if (rawPurpose === 'premium') {
      const plan =
        body.plan === 'annual' ? 'annual' : body.plan === 'semiannual' ? 'semiannual' : 'monthly';
      amountFcfa = plan === 'annual' ? 210000 : plan === 'semiannual' ? 120000 : 25000;
    } else {
      amountFcfa = Math.round(Number(body.amountFcfa ?? 0));
      if (amountFcfa < 500 || amountFcfa > 5000000) {
        return { ok: false, status: 400, error: 'Montant invalide (500 - 5 000 000 FCFA).' };
      }
    }

    return {
      ok: true,
      status: 200,
      data: {
        ok: true,
        mode: 'sandbox',
        provider: 'sandbox',
        transactionId: `DROPP-DEMO-${Date.now()}`,
        amountFcfa,
        ussdPrompt: method === 'mtn_momo' ? '*126#' : '#150#',
        message: `Mode démo actif (${method === 'mtn_momo' ? 'MTN MoMo *126#' : 'Orange Money #150#'}).`,
      } as unknown as T,
    };
  }

  if (pathname === '/api/commerce/action') {
    const action = String(body.action || '');
    return mutateDemoDb((db) => {
      const nowIso = new Date().toISOString();
      const nowMs = Date.now();

      if (action === 'record_post_engagement') {
        const postId = String(body.postId || '').trim();
        const kind = body.kind === 'share' ? 'share' : 'view';
        const post = db.posts.find((p) => p.postId === postId && p.status === 'published');
        if (!post) return { ok: false, status: 404, error: 'Publication introuvable.' };
        if (kind === 'share') {
          post.sharesCount = (post.sharesCount || 0) + 1;
        } else {
          post.viewsCount = (post.viewsCount || 0) + 1;
        }
        return { ok: true, status: 200, data: { ok: true, postId, kind } as unknown as T };
      }

      const session = buildUserSessionFromDb(db, activeUid);
      if (!session) return { ok: false, status: 401, error: 'Authentification requise.' };
      const userRecord = db.users[session.uid];
      if (!userRecord) return { ok: false, status: 401, error: 'Compte introuvable.' };

      if (action === 'apply_referral') {
        if (session.role === 'admin' || session.vendorStatus === 'suspended') {
          return { ok: false, status: 403, error: 'Votre compte ne peut pas appliquer de parrainage.' };
        }
        const code = String(body.referralCode || '').trim().toUpperCase();
        if (!code.startsWith('DROPP-') || code.length < 7) {
          return { ok: false, status: 400, error: 'Code parrain invalide (format DROPP-XXXX).' };
        }
        if (code === session.referralCode) {
          return { ok: false, status: 400, error: 'Vous ne pouvez pas utiliser votre propre code parrain.' };
        }
        const referrer = Object.values(db.users).find((u) => u.referralCode === code);
        if (!referrer) {
          return { ok: false, status: 404, error: 'Code parrain introuvable.' };
        }
        userRecord.referredByCode = code;
        return { ok: true, status: 200, data: { ok: true, referredByCode: code } as unknown as T };
      }

      if (action === 'save_delivery_hubs') {
        const rawHubs = Array.isArray(body.deliveryHubs) ? body.deliveryHubs : [];
        const sanitized = rawHubs.slice(0, 10).map((h: any, idx: number) => ({
          id: String(h?.id || `hub-${Date.now()}-${idx}`).slice(0, 60),
          label: String(h?.label || 'Point de réception').trim().slice(0, 80),
          city: (h?.city === 'Yaoundé' || h?.city === 'Bafoussam' ? h.city : 'Douala') as
            | 'Douala'
            | 'Yaoundé'
            | 'Bafoussam',
          neighborhood: String(h?.neighborhood || 'Akwa').trim().slice(0, 80),
          details: String(h?.details || '').trim().slice(0, 160),
          isDefault: Boolean(h?.isDefault),
        }));
        userRecord.deliveryHubs = sanitized;
        return { ok: true, status: 200, data: { ok: true, deliveryHubs: sanitized } as unknown as T };
      }

      if (action === 'save_momo_accounts') {
        const rawAccounts = Array.isArray(body.savedMoMoAccounts) ? body.savedMoMoAccounts : [];
        const sanitized = rawAccounts.slice(0, 6).map((a: any, idx: number) => ({
          id: String(a?.id || `momo-${Date.now()}-${idx}`).slice(0, 60),
          provider: (a?.provider === 'orange_money' ? 'orange_money' : 'mtn_momo') as
            | 'mtn_momo'
            | 'orange_money',
          phone: String(a?.phone || '').trim().slice(0, 24),
          holderName: String(a?.holderName || session.displayName).trim().slice(0, 80),
          verified: true,
        }));
        userRecord.savedMoMoAccounts = sanitized;
        return {
          ok: true,
          status: 200,
          data: { ok: true, savedMoMoAccounts: sanitized } as unknown as T,
        };
      }

      if (action === 'set_escrow_pin') {
        const pin = String(body.pin || '').trim();
        const currentPin = String(body.currentPin || '').trim();
        if (db.escrowPins[session.uid] && currentPin !== db.escrowPins[session.uid]) {
          return { ok: false, status: 403, error: 'Code PIN Escrow incorrect.' };
        }
        if (body.clearPin === true) {
          delete db.escrowPins[session.uid];
          userRecord.hasEscrowPin = false;
          return { ok: true, status: 200, data: { ok: true, hasEscrowPin: false } as unknown as T };
        }
        if (!/^\d{4}$/.test(pin)) {
          return {
            ok: false,
            status: 400,
            error: 'Le code PIN Escrow doit comporter exactement 4 chiffres.',
          };
        }
        db.escrowPins[session.uid] = pin;
        userRecord.hasEscrowPin = true;
        return { ok: true, status: 200, data: { ok: true, hasEscrowPin: true } as unknown as T };
      }

      if (session.vendorStatus === 'suspended' && action !== 'vendor_order_status') {
        return { ok: false, status: 403, error: 'Compte vendeur suspendu : action bloquée.' };
      }

      if (action === 'wallet_deposit') {
        if (session.role === 'admin') {
          return { ok: false, status: 403, error: 'Le Super Admin n’a pas de portefeuille personnel.' };
        }
        const idempotencyKey = String(body.idempotencyKey || '').trim();
        const amountFcfa = Math.round(Number(body.amountFcfa ?? 0));
        const method = body.method === 'orange_money' ? 'orange_money' : 'mtn_momo';
        const phone = String(body.phone || '').trim();
        if (!idempotencyKey || amountFcfa < 500 || amountFcfa > 5000000 || phone.length < 8) {
          return {
            ok: false,
            status: 400,
            error: 'Montant (min. 500 FCFA) ou numéro Mobile Money invalide.',
          };
        }
        const scopedKey = `${session.uid}_${idempotencyKey}`;
        if (db.idempotencyKeys.includes(scopedKey)) {
          return { ok: false, status: 409, error: 'Opération déjà traitée (anti-doublon).' };
        }
        db.idempotencyKeys.push(scopedKey);
        const wallet = ensureWallet(db, session.uid);
        wallet.availableFcfa += amountFcfa;
        syncUserWalletMirror(db, session.uid);

        const txId = `TX-DEP-${Date.now()}-${nextDemoSeq()}`;
        db.walletTransactions.unshift({
          txId,
          userId: session.uid,
          type: 'deposit',
          amountFcfa,
          methodLabel: `${method === 'mtn_momo' ? 'MTN MoMo' : 'Orange Money'} (${phone})`,
          referenceId: idempotencyKey,
          status: 'completed',
          isSimulated: true,
          createdAt: nowIso,
        });

        return {
          ok: true,
          status: 200,
          data: { ok: true, availableFcfa: wallet.availableFcfa, txId } as unknown as T,
        };
      }

      if (action === 'wallet_withdraw') {
        if (session.role === 'admin') {
          return { ok: false, status: 403, error: 'Le Super Admin n’a pas de portefeuille personnel.' };
        }
        if (db.escrowPins[session.uid] && String(body.pin || '').trim() !== db.escrowPins[session.uid]) {
          return { ok: false, status: 403, error: 'Code PIN Escrow incorrect.' };
        }
        const idempotencyKey = String(body.idempotencyKey || '').trim();
        const amountFcfa = Math.round(Number(body.amountFcfa ?? 0));
        const method = body.method === 'orange_money' ? 'orange_money' : 'mtn_momo';
        const phone = String(body.phone || '').trim();
        if (!idempotencyKey || amountFcfa < 1000 || phone.length < 8) {
          return {
            ok: false,
            status: 400,
            error: 'Retrait minimum 1 000 FCFA avec numéro valide requis.',
          };
        }
        const scopedKey = `${session.uid}_${idempotencyKey}`;
        if (db.idempotencyKeys.includes(scopedKey)) {
          return { ok: false, status: 409, error: 'Demande de retrait déjà enregistrée (anti-doublon).' };
        }
        const wallet = ensureWallet(db, session.uid);
        if (wallet.availableFcfa < amountFcfa) {
          return { ok: false, status: 400, error: 'Solde disponible insuffisant pour ce retrait.' };
        }
        const shop = session.shopId ? db.shops.find((s) => s.shopId === session.shopId) : undefined;
        const isPremium = Boolean(shop?.isPremium);
        const feeFcfa = isPremium ? 0 : Math.min(2500, Math.round(amountFcfa * 0.005));
        const netFcfa = Math.max(0, amountFcfa - feeFcfa);

        db.idempotencyKeys.push(scopedKey);
        wallet.availableFcfa -= amountFcfa;
        syncUserWalletMirror(db, session.uid);

        const requestId = `WDR-${Date.now().toString().slice(-6)}${nextDemoSeq()}`;
        db.withdrawalRequests.unshift({
          requestId,
          userId: session.uid,
          userName: session.displayName,
          userEmail: session.email,
          amountFcfa,
          feeFcfa,
          netFcfa,
          method,
          phone,
          status: 'pending',
          createdAt: nowIso,
        });
        db.walletTransactions.unshift({
          txId: `TX-WDR-${Date.now()}-${nextDemoSeq()}`,
          userId: session.uid,
          type: 'withdrawal',
          amountFcfa: -amountFcfa,
          methodLabel: `${method === 'mtn_momo' ? 'MTN MoMo' : 'Orange Money'} (${phone})`,
          referenceId: requestId,
          status: 'completed',
          isSimulated: true,
          createdAt: nowIso,
        });
        return {
          ok: true,
          status: 200,
          data: { ok: true, requestId, availableFcfa: wallet.availableFcfa, feeFcfa, netFcfa } as unknown as T,
        };
      }

      if (action === 'checkout') {
        if (session.role === 'admin' || session.role === 'courier') {
          return {
            ok: false,
            status: 403,
            error:
              session.role === 'courier'
                ? 'Un compte livreur ne peut pas passer de commande acheteur.'
                : 'Le Super Admin modère la plateforme et ne passe pas de commande.',
          };
        }
        const idempotencyKey = String(body.idempotencyKey || '').trim();
        const rawItems = Array.isArray(body.items) ? (body.items as Array<Record<string, unknown>>) : [];
        const paymentMethod =
          body.paymentMethod === 'wallet'
            ? 'wallet'
            : body.paymentMethod === 'orange_money'
              ? 'orange_money'
              : 'mtn_momo';
        const simulateMobileSuccess = body.simulateMobileSuccess !== false;
        const deliveryCity = String(body.deliveryCity || '').trim();
        const deliveryNeighborhood = String(body.deliveryNeighborhood || '').trim() || deliveryCity;
        const deliveryPhone = String(body.deliveryPhone || '').trim();
        const carrierMapRaw =
          body.carrierMap && typeof body.carrierMap === 'object'
            ? (body.carrierMap as Record<string, string>)
            : {};

        if (!idempotencyKey || rawItems.length === 0) {
          return { ok: false, status: 400, error: 'Panier vide ou clé anti-doublon manquante.' };
        }
        if (!deliveryCity || deliveryPhone.length < 8) {
          return {
            ok: false,
            status: 400,
            error: 'Ville et téléphone de livraison (≥ 8 chiffres) requis.',
          };
        }
        const scopedKey = `${session.uid}_${idempotencyKey}`;
        if (db.idempotencyKeys.includes(scopedKey)) {
          return { ok: false, status: 409, error: 'Commande déjà enregistrée (protection anti-doublon).' };
        }

        const combinedQtyByPostId = new Map<string, number>();
        for (const rawItem of rawItems) {
          if (rawItem.isSample || rawItem.acceptedOfferId) continue;
          const pid = String(rawItem.postId || '');
          if (!pid) continue;
          const q = Math.max(1, Math.round(Number(rawItem.qty || 1)));
          combinedQtyByPostId.set(pid, (combinedQtyByPostId.get(pid) || 0) + q);
        }

        const groupedByShop = new Map<
          string,
          { shop: ShopProfile; items: OrderRecord['items'] }
        >();
        const postSalesDelta = new Map<string, number>();

        for (const rawItem of rawItems) {
          const qty = Math.max(1, Math.round(Number(rawItem.qty || 1)));
          const isSample = Boolean(rawItem.isSample);
          const rawPostId = String(rawItem.postId || '');

          if (rawItem.acceptedOfferId && rawItem.conversationId) {
            const conv = db.conversations.find(
              (c) => c.conversationId === String(rawItem.conversationId)
            );
            const msg = conv?.messages.find((m) => m.messageId === String(rawItem.acceptedOfferId));
            if (
              !conv ||
              !msg?.offer ||
              conv.buyerId !== session.uid ||
              msg.offer.status !== 'accepted' ||
              msg.offer.unitPriceFcfa <= 0
            ) {
              return { ok: false, status: 400, error: 'Offre négociée invalide ou non acceptée.' };
            }
            const offerShop = db.shops.find((s) => s.shopId === msg.offer!.shopId);
            if (!offerShop || offerShop.vendorStatus !== 'approved') {
              return {
                ok: false,
                status: 403,
                error: `Boutique suspendue ou non approuvée (${msg.offer.shopName}).`,
              };
            }
            const group = groupedByShop.get(offerShop.shopId) || { shop: offerShop, items: [] };
            group.items.push({
              postId: rawPostId || `offer-${rawItem.acceptedOfferId}`,
              shopId: offerShop.shopId,
              shopName: offerShop.name,
              shopCity: offerShop.city,
              title: msg.offer.productTitle || 'Offre négociée',
              variantId: String(rawItem.variantId || msg.offer.offerId),
              variantLabel: `Lot négocié · ${qty} pcs`,
              qty,
              isSample: false,
              unitPriceFcfa: Math.round(msg.offer.unitPriceFcfa),
              posterUrl: offerShop.avatarUrl || '',
            });
            groupedByShop.set(offerShop.shopId, group);
            continue;
          }

          if (rawItem.acceptedOfferId && rawItem.rfqId) {
            const rfq = db.rfqs.find((r) => r.rfqId === String(rawItem.rfqId));
            const offer = rfq?.offers.find((o) => o.offerId === String(rawItem.acceptedOfferId));
            if (
              !rfq ||
              !offer ||
              rfq.buyerId !== session.uid ||
              offer.status !== 'accepted' ||
              offer.unitPriceFcfa <= 0
            ) {
              return { ok: false, status: 400, error: 'Offre de devis (RFQ) invalide ou non acceptée.' };
            }
            const offerShop = db.shops.find((s) => s.shopId === offer.shopId);
            if (!offerShop || offerShop.vendorStatus !== 'approved') {
              return {
                ok: false,
                status: 403,
                error: `Boutique suspendue ou non approuvée (${offer.shopName}).`,
              };
            }
            const group = groupedByShop.get(offerShop.shopId) || { shop: offerShop, items: [] };
            group.items.push({
              postId: rawPostId || `rfq-${rawItem.rfqId}`,
              shopId: offerShop.shopId,
              shopName: offerShop.name,
              shopCity: offerShop.city,
              title: rfq.title,
              variantId: offer.offerId,
              variantLabel: `Devis accepté · ${qty} pcs`,
              qty,
              isSample: false,
              unitPriceFcfa: Math.round(offer.unitPriceFcfa),
              posterUrl: rfq.photoUrl || offerShop.avatarUrl || '',
            });
            groupedByShop.set(offerShop.shopId, group);
            continue;
          }

          const post = db.posts.find((p) => p.postId === rawPostId);
          if (!post || post.status !== 'published' || post.deletedAt || post.tombstoneUntil || post.isAvailable === false) {
            return {
              ok: false,
              status: 400,
              error: `Produit indisponible ou supprimé (${rawPostId}).`,
            };
          }
          const shop = db.shops.find((s) => s.shopId === post.shopId);
          if (!shop || shop.vendorStatus !== 'approved') {
            return {
              ok: false,
              status: 403,
              error: `Boutique suspendue ou non approuvée (${post.shopName}).`,
            };
          }

          const moq = Math.max(1, Number(post.moq ?? 1));
          const combinedPostQty = isSample ? qty : combinedQtyByPostId.get(rawPostId) || qty;
          if (!isSample && combinedPostQty < moq) {
            return {
              ok: false,
              status: 400,
              error: `Quantité totale inférieure au MOQ (${moq}) pour ${post.title}.`,
            };
          }

          const variant =
            post.variants.find((v) => v.id === rawItem.variantId) ||
            post.variants[0] || { id: 'default', label: 'Standard', priceDeltaFcfa: 0 };
          const unitPriceFcfa = computePostEffectiveUnitPrice(
            post,
            Number(variant.priceDeltaFcfa ?? 0),
            combinedPostQty,
            isSample,
            nowMs
          );
          if (unitPriceFcfa <= 0) {
            return { ok: false, status: 400, error: `Prix invalide sur ${post.title}.` };
          }
          postSalesDelta.set(post.postId, (postSalesDelta.get(post.postId) || 0) + qty);

          const group = groupedByShop.get(shop.shopId) || { shop, items: [] };
          group.items.push({
            postId: post.postId,
            shopId: shop.shopId,
            shopName: shop.name,
            shopCity: shop.city,
            title: post.title,
            variantId: variant.id,
            variantLabel: variant.label,
            qty,
            isSample,
            unitPriceFcfa,
            posterUrl: post.posterUrl,
          });
          groupedByShop.set(shop.shopId, group);
        }

        const globalOrderId = `GLB-${Date.now().toString().slice(-6)}${nextDemoSeq()}`;
        let orderIdx = 1;
        let grandTotal = 0;
        let firstOrderDiscountApplied = false;

        const preparedOrders: OrderRecord[] = [];
        const holdForMobile = paymentMethod !== 'wallet' && !simulateMobileSuccess;

        for (const [shopId, group] of groupedByShop.entries()) {
          const subtotalFcfa = group.items.reduce((s, i) => s + i.unitPriceFcfa * i.qty, 0);
          const rawCarrier = carrierMapRaw[shopId];
          const carrierId = VALID_CARRIERS.has(rawCarrier)
            ? (rawCarrier as OrderRecord['carrierName'] & string)
            : undefined;
          const deliveryMode = resolveOrderDeliveryMode(carrierId, group.shop.city, deliveryCity);
          const shippingFeeFcfa = calculateVendorShippingFcfa(
            subtotalFcfa,
            group.shop.city,
            deliveryCity,
            carrierId ? { carrierId: carrierId as any } : undefined
          );
          const referralDiscountFcfa = !firstOrderDiscountApplied
            ? computeReferralDiscountFcfa(
                subtotalFcfa,
                userRecord.referredByCode,
                userRecord.hasCompletedFirstOrder
              )
            : 0;
          if (referralDiscountFcfa > 0) firstOrderDiscountApplied = true;

          const totalFcfa = Math.max(0, subtotalFcfa + shippingFeeFcfa - referralDiscountFcfa);
          const rate = resolveShopCommissionPercent(group.shop, db.platformSettings, nowMs);
          const split = computeCommissionSplit(subtotalFcfa, shippingFeeFcfa, rate);
          const needsProofCode =
            !holdForMobile && (deliveryMode === 'intra_city' || deliveryMode === 'pickup');

          grandTotal += totalFcfa;
          preparedOrders.push({
            orderId: `CMD-${Date.now().toString().slice(-5)}${nextDemoSeq()}-${orderIdx++}`,
            globalOrderId,
            buyerId: session.uid,
            buyerName: session.displayName,
            shopId,
            shopName: group.shop.name,
            vendorOwnerId: group.shop.ownerId,
            items: group.items,
            subtotalFcfa,
            shippingFeeFcfa,
            ...(referralDiscountFcfa > 0 ? { referralDiscountFcfa } : {}),
            totalFcfa,
            ...(carrierId ? { carrierName: carrierId } : {}),
            deliveryMode,
            ...(needsProofCode ? { deliveryProofCode: randomProofCode() } : {}),
            commissionRatePercent: split.commissionRatePercent,
            commissionFcfa: split.commissionFcfa,
            netVendorFcfa: split.netVendorFcfa,
            paymentMethod,
            isSimulatedPayment: true,
            escrowStatus: 'held',
            status: holdForMobile ? 'awaiting_payment' : 'pending',
            deliveryCity,
            deliveryNeighborhood,
            deliveryPhone,
            idempotencyKey,
            createdAt: nowIso,
          });
        }

        const buyerWallet = ensureWallet(db, session.uid);
        if (paymentMethod === 'wallet' && buyerWallet.availableFcfa < grandTotal) {
          return { ok: false, status: 400, error: 'Solde du portefeuille DROPP insuffisant.' };
        }

        db.idempotencyKeys.push(scopedKey);
        for (const ord of preparedOrders) {
          db.orders.unshift(ord);
          if (!holdForMobile && ord.vendorOwnerId && db.wallets[ord.vendorOwnerId]) {
            db.wallets[ord.vendorOwnerId].pendingFcfa += ord.totalFcfa;
            syncUserWalletMirror(db, ord.vendorOwnerId);
          }
        }

        if (holdForMobile) {
          return {
            ok: false,
            status: 402,
            data: {
              ok: false,
              globalOrderId,
              grandTotal,
              orderCount: preparedOrders.length,
              message:
                'Paiement Mobile Money refusé. Vos sous-commandes sont enregistrées en attente de règlement.',
            } as unknown as T,
            error:
              'Paiement Mobile Money refusé. Vos sous-commandes sont enregistrées en attente de règlement.',
          };
        }

        for (const [pid, delta] of postSalesDelta.entries()) {
          const p = db.posts.find((x) => x.postId === pid);
          if (p) p.salesCount = (p.salesCount || 0) + delta;
        }

        if (paymentMethod === 'wallet') {
          buyerWallet.availableFcfa -= grandTotal;
          syncUserWalletMirror(db, session.uid);
        }

        db.walletTransactions.unshift({
          txId: `TX-ESC-${Date.now()}`,
          userId: session.uid,
          type: 'escrow_hold',
          amountFcfa: -grandTotal,
          methodLabel:
            paymentMethod === 'wallet'
              ? `Portefeuille DROPP · ${globalOrderId}`
              : `${paymentMethod === 'mtn_momo' ? 'MTN MoMo' : 'Orange Money'} · ${globalOrderId}`,
          referenceId: globalOrderId,
          status: 'completed',
          isSimulated: true,
          createdAt: nowIso,
        });

        for (const ord of preparedOrders) {
          if (ord.vendorOwnerId) {
            addNotification(db, {
              userId: ord.vendorOwnerId,
              category: 'orders',
              title: 'Nouvelle commande B2B reçue',
              body: `${session.displayName} a commandé ${ord.items.length} article(s) (${ord.totalFcfa} FCFA sous séquestre).`,
              linkRoute: 'vendor',
              targetId: ord.orderId,
            });
          }
        }

        return {
          ok: true,
          status: 200,
          data: {
            ok: true,
            awaitingPayment: false,
            globalOrderId,
            grandTotal,
            orderCount: preparedOrders.length,
          } as unknown as T,
        };
      }

      if (action === 'retry_order_payment') {
        const orderId = String(body.orderId || '').trim();
        const paymentMethod =
          body.paymentMethod === 'wallet'
            ? 'wallet'
            : body.paymentMethod === 'orange_money'
              ? 'orange_money'
              : 'mtn_momo';
        const simulateMobileSuccess = body.simulateMobileSuccess !== false;
        const order = db.orders.find((o) => o.orderId === orderId);
        if (!order) return { ok: false, status: 404, error: 'Commande introuvable.' };
        if (order.buyerId !== session.uid) return { ok: false, status: 403, error: 'Accès refusé.' };
        if (order.status !== 'awaiting_payment') {
          return { ok: false, status: 400, error: 'Cette commande n’est plus en attente de paiement.' };
        }
        if (paymentMethod !== 'wallet' && !simulateMobileSuccess) {
          return { ok: false, status: 402, error: 'Paiement Mobile Money refusé lors de la nouvelle tentative.' };
        }
        if (paymentMethod === 'wallet') {
          const bWallet = ensureWallet(db, session.uid);
          if (bWallet.availableFcfa < order.totalFcfa) {
            return { ok: false, status: 400, error: 'Solde du portefeuille DROPP insuffisant.' };
          }
          bWallet.availableFcfa -= order.totalFcfa;
          syncUserWalletMirror(db, session.uid);
        }
        if (order.vendorOwnerId && db.wallets[order.vendorOwnerId]) {
          db.wallets[order.vendorOwnerId].pendingFcfa += order.totalFcfa;
          syncUserWalletMirror(db, order.vendorOwnerId);
        }
        order.status = 'pending';
        order.paymentMethod = paymentMethod;
        if (!order.deliveryProofCode && (order.deliveryMode === 'intra_city' || order.deliveryMode === 'pickup')) {
          order.deliveryProofCode = randomProofCode();
        }
        db.walletTransactions.unshift({
          txId: `TX-RET-${Date.now()}`,
          userId: session.uid,
          type: 'escrow_hold',
          amountFcfa: -order.totalFcfa,
          methodLabel: `Régularisation ${orderId} (${paymentMethod})`,
          referenceId: orderId,
          status: 'completed',
          isSimulated: true,
          createdAt: nowIso,
        });
        if (order.vendorOwnerId) {
          addNotification(db, {
            userId: order.vendorOwnerId,
            category: 'orders',
            title: 'Commande réglée sous séquestre',
            body: `${session.displayName} a finalisé le paiement de ${orderId}.`,
            linkRoute: 'vendor',
            targetId: orderId,
          });
        }
        return { ok: true, status: 200, data: { ok: true, orderId } as unknown as T };
      }

      if (action === 'cancel_order') {
        const orderId = String(body.orderId || '').trim();
        const order = db.orders.find((o) => o.orderId === orderId);
        if (!order) return { ok: false, status: 404, error: 'Commande introuvable.' };
        if (order.buyerId !== session.uid) return { ok: false, status: 403, error: 'Accès refusé.' };
        if (order.status !== 'pending' && order.status !== 'awaiting_payment') {
          return {
            ok: false,
            status: 400,
            error: 'Annulation impossible : commande déjà confirmée par le fournisseur.',
          };
        }
        const hasDeletedItem = order.items.some((i) => {
          const p = db.posts.find((post) => post.postId === i.postId);
          return Boolean(p && (p.deletedAt || p.tombstoneUntil));
        });
        if (hasDeletedItem) {
          return {
            ok: false,
            status: 400,
            error: 'Annulation impossible : un produit de cette commande a été supprimé.',
          };
        }
        const wasPaidIntoEscrow = order.status === 'pending';
        order.status = 'cancelled';
        order.escrowStatus = 'refunded';
        if (wasPaidIntoEscrow && order.totalFcfa > 0) {
          const bWallet = ensureWallet(db, session.uid);
          bWallet.availableFcfa += order.totalFcfa;
          syncUserWalletMirror(db, session.uid);
          if (order.vendorOwnerId && db.wallets[order.vendorOwnerId]) {
            db.wallets[order.vendorOwnerId].pendingFcfa = Math.max(
              0,
              db.wallets[order.vendorOwnerId].pendingFcfa - order.totalFcfa
            );
            syncUserWalletMirror(db, order.vendorOwnerId);
          }
          db.walletTransactions.unshift({
            txId: `TX-CANC-${Date.now()}`,
            userId: session.uid,
            type: 'refund',
            amountFcfa: order.totalFcfa,
            methodLabel: `Remboursement annulation ${orderId}`,
            referenceId: orderId,
            status: 'completed',
            isSimulated: true,
            createdAt: nowIso,
          });
        }
        if (order.vendorOwnerId) {
          addNotification(db, {
            userId: order.vendorOwnerId,
            category: 'orders',
            title: 'Commande annulée par l’acheteur',
            body: `La commande ${orderId} a été annulée avant préparation.`,
            linkRoute: 'vendor',
            targetId: orderId,
          });
        }
        return {
          ok: true,
          status: 200,
          data: { ok: true, orderId, refundedFcfa: wasPaidIntoEscrow ? order.totalFcfa : 0 } as unknown as T,
        };
      }

      if (action === 'confirm_delivery') {
        const orderId = String(body.orderId || '').trim();
        if (db.escrowPins[session.uid] && String(body.pin || '').trim() !== db.escrowPins[session.uid]) {
          return { ok: false, status: 403, error: 'Code PIN Escrow incorrect.' };
        }
        const order = db.orders.find((o) => o.orderId === orderId);
        if (!order) return { ok: false, status: 404, error: 'Commande introuvable.' };
        if (order.buyerId !== session.uid) {
          return { ok: false, status: 403, error: 'Seul l’acheteur peut confirmer la réception.' };
        }
        if (order.escrowStatus !== 'held' || (order.status !== 'delivering' && order.status !== 'delivered')) {
          return { ok: false, status: 400, error: 'Cette commande ne peut pas encore libérer le séquestre.' };
        }

        const commissionPercent =
          order.commissionRatePercent ?? db.platformSettings.commissionPercent ?? 5;
        const split = computeCommissionSplit(order.subtotalFcfa, order.shippingFeeFcfa, commissionPercent);

        order.status = 'delivered';
        order.escrowStatus = 'released';
        order.deliveredAt = order.deliveredAt || nowIso;
        order.buyerReceivedAt = nowIso;
        order.escrowReleasedAt = nowIso;
        order.commissionRatePercent = split.commissionRatePercent;
        order.commissionFcfa = split.commissionFcfa;
        order.netVendorFcfa = split.netVendorFcfa;

        const vendorOwnerId = order.vendorOwnerId || '';
        if (vendorOwnerId) {
          const vWallet = ensureWallet(db, vendorOwnerId);
          vWallet.availableFcfa += split.netVendorFcfa;
          vWallet.pendingFcfa = Math.max(0, vWallet.pendingFcfa - order.totalFcfa);
          syncUserWalletMirror(db, vendorOwnerId);
          db.walletTransactions.unshift({
            txId: `TX-REL-${Date.now()}`,
            userId: vendorOwnerId,
            type: 'escrow_release',
            amountFcfa: split.netVendorFcfa,
            methodLabel: `Vente ${orderId} (com. ${split.commissionRatePercent}%)`,
            referenceId: orderId,
            status: 'completed',
            isSimulated: true,
            createdAt: nowIso,
          });
          addNotification(db, {
            userId: vendorOwnerId,
            category: 'orders',
            title: 'Fonds séquestre libérés',
            body: `${session.displayName} a confirmé la réception de ${orderId} (+${split.netVendorFcfa} FCFA).`,
            linkRoute: 'vendor',
            targetId: orderId,
          });
        }

        const shop = db.shops.find((s) => s.shopId === order.shopId);
        if (shop) shop.salesCount += 1;

        let referralAwarded = false;
        if (
          qualifiesForReferralReward({
            referredByCode: userRecord.referredByCode,
            hasCompletedFirstOrder: userRecord.hasCompletedFirstOrder,
            orderStatus: 'delivered',
            subtotalFcfa: order.subtotalFcfa,
          }) &&
          userRecord.referredByCode
        ) {
          const referrer = Object.values(db.users).find(
            (u) => u.referralCode === userRecord.referredByCode && u.uid !== session.uid
          );
          if (referrer) {
            referralAwarded = true;
            const rWallet = ensureWallet(db, referrer.uid);
            rWallet.availableFcfa += REFERRAL_BONUS_FCFA;
            rWallet.referralFcfa += REFERRAL_BONUS_FCFA;
            syncUserWalletMirror(db, referrer.uid);
            db.walletTransactions.unshift({
              txId: `TX-BONUS-${Date.now()}`,
              userId: referrer.uid,
              type: 'referral_bonus',
              amountFcfa: REFERRAL_BONUS_FCFA,
              methodLabel: `Bonus parrainage (${session.displayName})`,
              referenceId: orderId,
              status: 'completed',
              isSimulated: true,
              createdAt: nowIso,
            });
            addNotification(db, {
              userId: referrer.uid,
              category: 'orders',
              title: `Prime parrainage +${REFERRAL_BONUS_FCFA.toLocaleString('fr-FR')} FCFA créditée`,
              body: `Votre filleul ${session.displayName} vient de finaliser sa première commande.`,
              linkRoute: 'profile',
            });
          }
        }
        userRecord.hasCompletedFirstOrder = true;

        return {
          ok: true,
          status: 200,
          data: {
            ok: true,
            orderId,
            netVendorFcfa: split.netVendorFcfa,
            referralAwarded,
          } as unknown as T,
        };
      }

      if (action === 'open_dispute') {
        const orderId = String(body.orderId || '').trim();
        const reason = String(body.reason || '').trim().slice(0, 500);
        const order = db.orders.find((o) => o.orderId === orderId);
        if (!order) return { ok: false, status: 404, error: 'Commande introuvable.' };
        if (order.buyerId !== session.uid) return { ok: false, status: 403, error: 'Accès refusé.' };
        if (!canBuyerDisputeOrder(order, nowMs) || reason.length < 4) {
          return {
            ok: false,
            status: 400,
            error: 'Litige indisponible ou motif trop court.',
          };
        }
        const disputeId = `LIT-${Date.now().toString().slice(-6)}${nextDemoSeq()}`;
        db.disputes.unshift({
          disputeId,
          orderId,
          buyerId: session.uid,
          buyerName: session.displayName,
          shopId: order.shopId,
          shopName: order.shopName,
          vendorOwnerId: order.vendorOwnerId,
          category: (['damaged', 'missing_qty', 'counterfeit', 'not_delivered', 'other'].includes(
            String(body.category || '')
          )
            ? body.category
            : 'other') as DisputeRecord['category'],
          reason,
          evidenceUrls: Array.isArray(body.evidenceUrls)
            ? body.evidenceUrls.map((u) => String(u)).slice(0, 5)
            : [],
          desiredResolution: (['full_refund', 'partial_refund', 'replacement'].includes(
            String(body.desiredResolution || '')
          )
            ? body.desiredResolution
            : 'full_refund') as DisputeRecord['desiredResolution'],
          amountHeldFcfa: order.totalFcfa,
          status: 'open',
          createdAt: nowIso,
        });
        order.status = 'disputed';
        order.escrowStatus = 'disputed';
        order.disputeId = disputeId;
        if (order.vendorOwnerId) {
          addNotification(db, {
            userId: order.vendorOwnerId,
            category: 'orders',
            title: 'Litige ouvert sur une commande',
            body: `${session.displayName} a ouvert le dossier ${disputeId} sur ${orderId}.`,
            linkRoute: 'vendor',
            targetId: orderId,
          });
        }
        return { ok: true, status: 200, data: { ok: true, disputeId, orderId } as unknown as T };
      }

      if (action === 'submit_review' || action === 'rate_order') {
        const orderId = String(body.orderId || '').trim();
        const order = db.orders.find((o) => o.orderId === orderId);
        if (!order || order.buyerId !== session.uid) {
          return { ok: false, status: 403, error: 'Accès refusé.' };
        }
        order.rated = true;
        if (action === 'submit_review') {
          const postId = String(body.postId || order.items[0]?.postId || '').trim();
          const rating = Math.max(1, Math.min(5, Number(body.rating ?? 5)));
          const comment = String(body.comment || 'Achat vérifié conforme.').trim().slice(0, 500);
          if (postId && comment.length >= 2) {
            const rev: ProductReview = {
              reviewId: `REV-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
              postId,
              authorId: session.uid,
              authorName: body.isAnonymous ? 'Commerçant vérifié' : session.displayName,
              rating,
              comment,
              qualityScore: Math.max(1, Math.min(5, Number(body.qualityScore ?? rating))),
              sizingScore: Math.max(1, Math.min(5, Number(body.sizingScore ?? rating))),
              marginScore: Math.max(1, Math.min(5, Number(body.marginScore ?? rating))),
              speedScore: Math.max(1, Math.min(5, Number(body.speedScore ?? rating))),
              packagingScore: Math.max(1, Math.min(5, Number(body.packagingScore ?? rating))),
              photoUrls: Array.isArray(body.photoUrls)
                ? body.photoUrls.map((u) => String(u)).slice(0, 5)
                : [],
              isAnonymous: Boolean(body.isAnonymous),
              isVerifiedPurchase: true,
              createdAt: nowIso,
            };
            db.reviewsByPost[postId] = [rev, ...(db.reviewsByPost[postId] || [])];
          }
        }
        return { ok: true, status: 200, data: { ok: true, orderId } as unknown as T };
      }

      if (action === 'vendor_order_status') {
        if (session.role !== 'vendor' || session.vendorStatus !== 'approved') {
          return {
            ok: false,
            status: 403,
            error: 'Seul un vendeur approuvé actif peut gérer ses commandes.',
          };
        }
        const orderId = String(body.orderId || '').trim();
        const nextStatus = String(body.nextStatus || '').trim();
        const order = db.orders.find((o) => o.orderId === orderId);
        if (!order) return { ok: false, status: 404, error: 'Commande introuvable.' };
        if (order.vendorOwnerId !== session.uid) {
          return { ok: false, status: 403, error: 'Cette commande appartient à une autre boutique.' };
        }
        const valid =
          (order.status === 'pending' && (nextStatus === 'confirmed' || nextStatus === 'cancelled')) ||
          (order.status === 'confirmed' && nextStatus === 'delivering') ||
          (order.status === 'delivering' && nextStatus === 'delivered');
        if (!valid) {
          return {
            ok: false,
            status: 400,
            error: `Transition non autorisée (${order.status} -> ${nextStatus}).`,
          };
        }

        const courierName = typeof body.courierName === 'string' ? body.courierName.trim() : undefined;
        const courierPhone = typeof body.courierPhone === 'string' ? body.courierPhone.trim() : undefined;
        const carrierName = typeof body.carrierName === 'string' ? body.carrierName.trim() : undefined;
        const waybillNumber =
          typeof body.waybillNumber === 'string' ? body.waybillNumber.trim() : undefined;
        const waybillPhotoUrl =
          typeof body.waybillPhotoUrl === 'string' ? body.waybillPhotoUrl.trim() : undefined;
        const sealCode = typeof body.sealCode === 'string' ? body.sealCode.trim() : undefined;

        const dispatchToCourierPool = Boolean(body.dispatchToCourierPool);
        const mode = order.deliveryMode || 'intra_city';
        if (nextStatus === 'delivering') {
          if (mode === 'intra_city') {
            if (dispatchToCourierPool) {
              order.courierName = 'Pool Livreurs DROPP';
            } else if (!courierName || !courierPhone || courierPhone.replace(/\D/g, '').length < 8) {
              return {
                ok: false,
                status: 400,
                error: 'Nom et téléphone du livreur requis pour démarrer le suivi en ville.',
              };
            }
          } else if (mode === 'inter_city') {
            if (!dispatchToCourierPool && (!(carrierName || order.carrierName) || !(waybillNumber || sealCode || order.waybillNumber || order.sealCode))) {
              return {
                ok: false,
                status: 400,
                error: 'Agence et numéro de bordereau requis pour une expédition inter-villes.',
              };
            }
            if (dispatchToCourierPool) {
              order.courierName = 'Pool Livreurs DROPP';
            }
          }
        }

        if (nextStatus === 'cancelled') {
          order.status = 'cancelled';
          order.escrowStatus = 'refunded';
          if (order.buyerId && order.totalFcfa > 0) {
            const bWallet = ensureWallet(db, order.buyerId);
            bWallet.availableFcfa += order.totalFcfa;
            syncUserWalletMirror(db, order.buyerId);
            const vWallet = ensureWallet(db, session.uid);
            vWallet.pendingFcfa = Math.max(0, vWallet.pendingFcfa - order.totalFcfa);
            syncUserWalletMirror(db, session.uid);
            db.walletTransactions.unshift({
              txId: `TX-VDECL-${Date.now()}`,
              userId: order.buyerId,
              type: 'refund',
              amountFcfa: order.totalFcfa,
              methodLabel: `Commande refusée par vendeur (${orderId})`,
              referenceId: orderId,
              status: 'completed',
              isSimulated: true,
              createdAt: nowIso,
            });
          }
        } else {
          order.status = nextStatus as OrderRecord['status'];
          if (carrierName) order.carrierName = carrierName;
          if (courierName) order.courierName = courierName;
          if (courierPhone) order.courierPhone = courierPhone;
          if (waybillNumber) order.waybillNumber = waybillNumber;
          if (waybillPhotoUrl) order.waybillPhotoUrl = waybillPhotoUrl;
          if (sealCode) order.sealCode = sealCode;
          if (nextStatus === 'confirmed') order.confirmedAt = nowIso;
          if (nextStatus === 'delivering') order.shippedAt = nowIso;
          if (nextStatus === 'delivered') order.deliveredAt = nowIso;
        }

        const statusTitles: Record<string, string> = {
          confirmed: 'Commande préparée par le grossiste',
          delivering: courierName ? `Remis au livreur (${courierName})` : 'Colis remis au transporteur',
          delivered: 'Livraison signalée — confirmez pour libérer le séquestre',
          cancelled: 'Commande annulée & remboursée',
        };
        if (order.buyerId) {
          addNotification(db, {
            userId: order.buyerId,
            category: 'orders',
            title: statusTitles[nextStatus] || 'Mise à jour commande',
            body: courierName
              ? `Commande ${orderId} confiée à ${courierName} (${courierPhone}).`
              : `Commande ${orderId} mise à jour.`,
            linkRoute: 'profile',
            targetId: orderId,
          });
        }
        return { ok: true, status: 200, data: { ok: true, orderId, status: nextStatus } as unknown as T };
      }

      if (action === 'verify_delivery_proof_code') {
        const orderId = String(body.orderId || '').trim();
        const code = String(body.code || '').trim();
        const order = db.orders.find((o) => o.orderId === orderId);
        if (!order || order.vendorOwnerId !== session.uid) {
          return { ok: false, status: 403, error: 'Commande introuvable ou accès refusé.' };
        }
        if (!order.deliveryProofCode || order.deliveryProofCode !== code) {
          return { ok: false, status: 400, error: 'Code de remise incorrect.' };
        }
        order.status = 'delivered';
        order.proofValidatedAt = nowIso;
        order.deliveredAt = order.deliveredAt || nowIso;
        order.shippedAt = order.shippedAt || nowIso;
        return { ok: true, status: 200, data: { ok: true, orderId, proofValidatedAt: nowIso } as unknown as T };
      }

      if (action === 'mark_arrived_at_agency') {
        const orderId = String(body.orderId || '').trim();
        const order = db.orders.find((o) => o.orderId === orderId);
        if (!order || order.vendorOwnerId !== session.uid) {
          return { ok: false, status: 403, error: 'Commande introuvable ou accès refusé.' };
        }
        const finalWaybill = String(body.waybillNumber || order.waybillNumber || order.sealCode || '').trim();
        if (!finalWaybill) {
          return { ok: false, status: 400, error: 'Numéro de bordereau requis.' };
        }
        order.status = 'delivered';
        order.carrierName = String(body.carrierName || order.carrierName || 'Agence');
        order.waybillNumber = finalWaybill;
        if (typeof body.waybillPhotoUrl === 'string' && body.waybillPhotoUrl) {
          order.waybillPhotoUrl = body.waybillPhotoUrl;
        }
        order.shippedAt = order.shippedAt || nowIso;
        order.arrivedAtAgencyAt = nowIso;
        order.deliveredAt = order.deliveredAt || nowIso;
        return { ok: true, status: 200, data: { ok: true, orderId, arrivedAtAgencyAt: nowIso } as unknown as T };
      }

      if (action === 'assign_order_tracking') {
        const orderId = String(body.orderId || '').trim();
        const order = db.orders.find((o) => o.orderId === orderId);
        if (!order || order.vendorOwnerId !== session.uid) {
          return { ok: false, status: 403, error: 'Commande introuvable ou accès refusé.' };
        }
        if (typeof body.carrierName === 'string' && body.carrierName) order.carrierName = body.carrierName;
        if (typeof body.courierName === 'string' && body.courierName) order.courierName = body.courierName;
        if (typeof body.courierPhone === 'string' && body.courierPhone) order.courierPhone = body.courierPhone;
        if (typeof body.waybillNumber === 'string' && body.waybillNumber) order.waybillNumber = body.waybillNumber;
        if (typeof body.waybillPhotoUrl === 'string' && body.waybillPhotoUrl) order.waybillPhotoUrl = body.waybillPhotoUrl;
        if (typeof body.sealCode === 'string' && body.sealCode) order.sealCode = body.sealCode;
        return { ok: true, status: 200, data: { ok: true, orderId } as unknown as T };
      }

      if (action === 'reduce_post_price') {
        if (!canPublishPostOrStory(session)) {
          return { ok: false, status: 403, error: 'Action réservée aux vendeurs approuvés.' };
        }
        const postId = String(body.postId || '').trim();
        const newPriceFcfa = Math.round(Number(body.newPriceFcfa ?? 0));
        const post = db.posts.find((p) => p.postId === postId && p.ownerId === session.uid);
        if (!post) return { ok: false, status: 403, error: 'Publication introuvable ou accès refusé.' };
        const oldPrice = post.priceFcfa;
        if (!canReducePostPrice(oldPrice, newPriceFcfa)) {
          return {
            ok: false,
            status: 400,
            error: `Modification refusée : le prix ne peut être ajusté qu’à la baisse (< ${oldPrice} FCFA et ≥ 500 FCFA).`,
          };
        }
        const updatedTiers = computeReducedTiers(post.tiers, oldPrice, newPriceFcfa);
        const oldSample = post.samplePriceFcfa ?? 0;
        const updatedSample =
          oldSample > 0 && oldPrice > 0
            ? Math.min(oldSample, Math.max(500, Math.round((oldSample * newPriceFcfa) / oldPrice)))
            : undefined;
        post.priceFcfa = newPriceFcfa;
        if (post.tiers.length > 0) post.tiers = updatedTiers;
        if (updatedSample !== undefined) post.samplePriceFcfa = updatedSample;
        return {
          ok: true,
          status: 200,
          data: {
            ok: true,
            postId,
            priceFcfa: newPriceFcfa,
            tiers: post.tiers,
            samplePriceFcfa: post.samplePriceFcfa,
          } as unknown as T,
        };
      }

      if (action === 'soft_delete_post') {
        if (!canPublishPostOrStory(session)) {
          return { ok: false, status: 403, error: 'Action réservée aux vendeurs approuvés.' };
        }
        const postId = String(body.postId || '').trim();
        const post = db.posts.find((p) => p.postId === postId && p.ownerId === session.uid);
        if (!post) return { ok: false, status: 403, error: 'Publication introuvable ou accès refusé.' };
        post.deletedAt = post.deletedAt || nowIso;
        post.tombstoneUntil = post.tombstoneUntil || new Date(nowMs + POST_TOMBSTONE_MS).toISOString();
        post.isAvailable = false;
        return {
          ok: true,
          status: 200,
          data: {
            ok: true,
            postId,
            deletedAt: post.deletedAt,
            tombstoneUntil: post.tombstoneUntil,
          } as unknown as T,
        };
      }

      if (action === 'update_post_details') {
        if (!canPublishPostOrStory(session)) {
          return { ok: false, status: 403, error: 'Action réservée aux vendeurs approuvés.' };
        }
        const postId = String(body.postId || '').trim();
        const description = String(body.description || '').trim().slice(0, 500);
        const post = db.posts.find((p) => p.postId === postId && p.ownerId === session.uid);
        if (!post || post.deletedAt || post.status === 'rejected' || description.length < 3) {
          return { ok: false, status: 400, error: 'Modification impossible.' };
        }
        post.description = description;
        return { ok: true, status: 200, data: { ok: true, postId, description } as unknown as T };
      }

      if (action === 'toggle_post_availability') {
        if (!canPublishPostOrStory(session)) {
          return { ok: false, status: 403, error: 'Action réservée aux vendeurs approuvés.' };
        }
        const postId = String(body.postId || '').trim();
        const isAvailable = Boolean(body.isAvailable);
        const post = db.posts.find((p) => p.postId === postId && p.ownerId === session.uid);
        if (!post || post.deletedAt || post.status === 'rejected') {
          return { ok: false, status: 400, error: 'Publication non modifiable.' };
        }
        post.isAvailable = isAvailable;
        return { ok: true, status: 200, data: { ok: true, postId, isAvailable } as unknown as T };
      }

      if (action === 'archive_post') {
        if (!canPublishPostOrStory(session)) {
          return { ok: false, status: 403, error: 'Action réservée aux vendeurs approuvés.' };
        }
        const postId = String(body.postId || '').trim();
        const archived = Boolean(body.archived);
        const post = db.posts.find((p) => p.postId === postId && p.ownerId === session.uid);
        if (!post || post.deletedAt || post.status === 'rejected') {
          return { ok: false, status: 400, error: 'Publication non modifiable.' };
        }
        if (archived) {
          post.status = 'archived';
          post.archivedAt = nowIso;
        } else {
          const shop = db.shops.find((s) => s.shopId === session.shopId);
          post.status = shop?.isCertified ? 'published' : 'pending';
          delete post.archivedAt;
        }
        return {
          ok: true,
          status: 200,
          data: { ok: true, postId, status: post.status } as unknown as T,
        };
      }

      if (action === 'create_promo') {
        if (!canPublishPostOrStory(session) || !session.shopId) {
          return { ok: false, status: 403, error: 'Action réservée aux vendeurs approuvés.' };
        }
        const title = String(body.title || '').trim().slice(0, 80);
        const discountType =
          body.discountType === 'fixed' || body.discountType === 'free_carton'
            ? body.discountType
            : 'percent';
        const discountValue = Math.max(1, Math.round(Number(body.discountValue ?? 10)));
        const targetScope = body.targetScope === 'selected' ? 'selected' : 'all';
        const targetPostIds = Array.isArray(body.targetPostIds)
          ? body.targetPostIds.map((id) => String(id))
          : [];
        const parsedExp = Date.parse(String(body.expiresAt || ''));
        const expiresAt =
          Number.isFinite(parsedExp) && parsedExp > nowMs
            ? new Date(parsedExp).toISOString()
            : new Date(nowMs + 7 * 86400_000).toISOString();
        const promoId = `PRM-${Date.now().toString().slice(-6)}`;
        db.promos.unshift({
          promoId,
          shopId: session.shopId,
          ownerId: session.uid,
          title,
          discountType,
          discountValue,
          targetScope,
          targetPostIds,
          expiresAt,
          active: true,
          createdAt: nowIso,
        });
        if (discountType === 'percent' && discountValue <= 80) {
          for (const p of db.posts) {
            if (
              p.shopId === session.shopId &&
              (targetScope === 'all' || targetPostIds.includes(p.postId))
            ) {
              p.promoPercent = discountValue;
              p.promoExpiresAt = expiresAt;
            }
          }
        }
        return { ok: true, status: 200, data: { ok: true, promoId, expiresAt } as unknown as T };
      }

      if (action === 'deactivate_promo') {
        if (!canPublishPostOrStory(session) || !session.shopId) {
          return { ok: false, status: 403, error: 'Action réservée aux vendeurs approuvés.' };
        }
        const promoId = String(body.promoId || '').trim();
        const postId = String(body.postId || '').trim();
        if (postId) {
          const post = db.posts.find((p) => p.postId === postId && p.ownerId === session.uid);
          if (post) {
            delete post.promoPercent;
            delete post.promoExpiresAt;
          }
          return { ok: true, status: 200, data: { ok: true, postId } as unknown as T };
        }
        const promo = db.promos.find((pr) => pr.promoId === promoId && pr.ownerId === session.uid);
        if (promo) {
          promo.active = false;
          for (const p of db.posts) {
            if (
              p.shopId === session.shopId &&
              (promo.targetScope === 'all' || promo.targetPostIds?.includes(p.postId))
            ) {
              delete p.promoPercent;
              delete p.promoExpiresAt;
            }
          }
        }
        return { ok: true, status: 200, data: { ok: true, promoId } as unknown as T };
      }

      if (action === 'activate_premium') {
        if (!canPublishPostOrStory(session) || !session.shopId) {
          return { ok: false, status: 403, error: 'Réservé aux boutiques approuvées.' };
        }
        const plan =
          body.plan === 'annual' ? 'annual' : body.plan === 'semiannual' ? 'semiannual' : 'monthly';
        const costFcfa = plan === 'annual' ? 210000 : plan === 'semiannual' ? 120000 : 25000;
        const paymentMethod =
          body.paymentMethod === 'wallet'
            ? 'wallet'
            : body.paymentMethod === 'orange_money'
              ? 'orange_money'
              : 'mtn_momo';
        if (paymentMethod === 'wallet') {
          const w = ensureWallet(db, session.uid);
          if (w.availableFcfa < costFcfa) {
            return {
              ok: false,
              status: 400,
              error: `Solde DROPP insuffisant (${costFcfa} FCFA requis).`,
            };
          }
          w.availableFcfa -= costFcfa;
          syncUserWalletMirror(db, session.uid);
        }
        const exp = new Date();
        if (plan === 'annual') exp.setFullYear(exp.getFullYear() + 1);
        else if (plan === 'semiannual') exp.setMonth(exp.getMonth() + 6);
        else exp.setMonth(exp.getMonth() + 1);
        const premiumUntil = exp.toISOString();
        const shop = db.shops.find((s) => s.shopId === session.shopId);
        if (shop) {
          shop.isPremium = true;
          shop.premiumPlan = plan;
          shop.premiumUntil = premiumUntil;
        }
        db.walletTransactions.unshift({
          txId: `TX-PREM-${Date.now()}`,
          userId: session.uid,
          type: 'deposit',
          amountFcfa: -costFcfa,
          methodLabel: `Boutique Premium ${plan} (${paymentMethod})`,
          referenceId: session.shopId,
          status: 'completed',
          isSimulated: true,
          createdAt: nowIso,
        });
        return {
          ok: true,
          status: 200,
          data: { ok: true, isPremium: true, plan, premiumUntil } as unknown as T,
        };
      }

      if (action === 'update_shop_settings') {
        if (session.role !== 'vendor' || !session.shopId) {
          return { ok: false, status: 403, error: 'Action réservée aux vendeurs.' };
        }
        const shop = db.shops.find((s) => s.shopId === session.shopId);
        if (shop) {
          if (typeof body.name === 'string' && body.name.trim().length >= 2) {
            shop.name = body.name.trim().slice(0, 80);
          }
          if (typeof body.bio === 'string') shop.bio = body.bio.trim().slice(0, 280);
          if (typeof body.openingHours === 'string') {
            shop.openingHours = body.openingHours.trim().slice(0, 120);
          }
          if (typeof body.pinnedPostId === 'string') {
            shop.pinnedPostId = body.pinnedPostId.trim().slice(0, 128);
          }
          if (Array.isArray(body.warehouses)) shop.warehouses = body.warehouses as any;
          if (Array.isArray(body.partnerCarriers)) {
            shop.partnerCarriers = body.partnerCarriers.map((c) => String(c));
          }
          if (typeof body.waybillPinRequired === 'boolean') {
            shop.waybillPinRequired = body.waybillPinRequired;
          }
        }
        return { ok: true, status: 200, data: { ok: true, shopId: session.shopId } as unknown as T };
      }

      if (action === 'submit_cert_dossier') {
        if (session.role !== 'vendor' && session.vendorStatus !== 'pending') {
          return { ok: false, status: 403, error: 'Réservé aux vendeurs.' };
        }
        const rccmNumber = String(body.rccmNumber || '').trim();
        const niuNumber = String(body.niuNumber || '').trim();
        const rccmUrl = String(body.rccmUrl || '').trim();
        const niuUrl = String(body.niuUrl || '').trim();
        const requestedTier = ['standard', 'or', 'import_direct', 'officiel'].includes(
          String(body.requestedTier || '')
        )
          ? (String(body.requestedTier) as VendorKycApplication['requestedTier'])
          : 'or';
        const existing = db.kycApplications.find((k) => k.userId === session.uid);
        if (existing) {
          existing.rccmNumber = rccmNumber;
          existing.niuNumber = niuNumber;
          existing.rccmUrl = rccmUrl;
          existing.niuUrl = niuUrl;
          existing.requestedTier = requestedTier;
        } else {
          const appId = `CERT-${Date.now().toString().slice(-6)}`;
          db.kycApplications.unshift({
            applicationId: appId,
            userId: session.uid,
            applicantName: session.displayName,
            shopName: String(body.shopName || session.displayName),
            city: session.city === 'Yaoundé' ? 'Yaoundé' : 'Douala',
            neighborhood: session.neighborhood || 'Akwa',
            category: 'Mode',
            cniNumber: rccmNumber || 'CERT-RCCM',
            cniFrontUrl: rccmUrl || '',
            cniBackUrl: niuUrl || '',
            selfieUrl: session.avatarUrl || '',
            rccmNumber,
            niuNumber,
            rccmUrl,
            niuUrl,
            requestedTier,
            status: 'pending',
            submittedAt: nowIso,
          });
        }
        const shop = session.shopId ? db.shops.find((s) => s.shopId === session.shopId) : undefined;
        if (shop) {
          shop.rccmNumber = rccmNumber;
          shop.niuNumber = niuNumber;
        }
        return { ok: true, status: 200, data: { ok: true, requestedTier } as unknown as T };
      }

      if (action === 'courier_claim_order') {
        if (session.role !== 'courier' || userRecord.disabled) {
          return { ok: false, status: 403, error: 'Action réservée aux comptes livreurs actifs.' };
        }
        const orderId = String(body.orderId || '').trim();
        const order = db.orders.find((o) => o.orderId === orderId);
        if (!order) {
          return { ok: false, status: 404, error: 'Course introuvable.' };
        }
        const isClaimable =
          (order.status === 'confirmed' || (order.status === 'delivering' && !order.courierId)) &&
          !order.courierId;
        if (!isClaimable) {
          return { ok: false, status: 409, error: 'Cette course a déjà été prise par un livreur.' };
        }
        const cleanPhone = String(body.courierPhone || order.courierPhone || '699112233').trim();
        order.courierId = session.uid;
        order.courierName = session.displayName;
        order.courierPhone = cleanPhone;
        order.status = 'delivering';
        order.shippedAt = order.shippedAt || nowIso;
        order.courierFeeFcfa = Math.max(1000, order.shippingFeeFcfa || 1500);
        if (order.deliveryMode !== 'inter_city' && !order.deliveryProofCode) {
          order.deliveryProofCode = randomProofCode();
        }
        if (order.buyerId) {
          addNotification(db, {
            userId: order.buyerId,
            category: 'orders',
            title: 'Livreur en route',
            body: `${session.displayName} (${cleanPhone}) a pris en charge la livraison ${orderId}.`,
            linkRoute: 'profile',
            targetId: orderId,
          });
        }
        if (order.vendorOwnerId) {
          addNotification(db, {
            userId: order.vendorOwnerId,
            category: 'orders',
            title: 'Course acceptée par un livreur',
            body: `${session.displayName} vient récupérer la commande ${orderId}.`,
            linkRoute: 'vendor',
            targetId: orderId,
          });
        }
        return {
          ok: true,
          status: 200,
          data: { ok: true, orderId, courierId: session.uid, courierFeeFcfa: order.courierFeeFcfa } as unknown as T,
        };
      }

      if (action === 'courier_complete_delivery') {
        if (session.role !== 'courier' || userRecord.disabled) {
          return { ok: false, status: 403, error: 'Action réservée aux comptes livreurs actifs.' };
        }
        const orderId = String(body.orderId || '').trim();
        const order = db.orders.find((o) => o.orderId === orderId);
        if (!order) {
          return { ok: false, status: 404, error: 'Course introuvable.' };
        }
        if (order.courierId !== session.uid || order.status !== 'delivering') {
          return {
            ok: false,
            status: 403,
            error: 'Seul le livreur assigné peut valider une course en cours.',
          };
        }

        if (order.deliveryMode === 'inter_city') {
          const finalCarrier = String(body.carrierName || order.carrierName || '').trim();
          const finalWaybill = String(body.waybillNumber || order.waybillNumber || order.sealCode || '').trim();
          if (!finalCarrier || !finalWaybill) {
            return {
              ok: false,
              status: 400,
              error: 'Agence et numéro de bordereau requis pour valider le dépôt inter-villes.',
            };
          }
          order.carrierName = finalCarrier;
          order.waybillNumber = finalWaybill;
          order.arrivedAtAgencyAt = nowIso;
        } else {
          const code = String(body.code || '').trim();
          if (!order.deliveryProofCode || code !== order.deliveryProofCode) {
            return { ok: false, status: 400, error: 'Code de remise (4 chiffres) incorrect.' };
          }
          order.proofValidatedAt = nowIso;
        }

        order.status = 'delivered';
        order.deliveredAt = nowIso;
        const fee = Math.max(1000, order.courierFeeFcfa || order.shippingFeeFcfa || 1500);
        order.courierFeeFcfa = fee;

        const cWallet = ensureWallet(db, session.uid);
        cWallet.availableFcfa += fee;
        syncUserWalletMirror(db, session.uid);

        db.walletTransactions.unshift({
          txId: `TX-COUR-${Date.now()}-${nextDemoSeq()}`,
          userId: session.uid,
          type: 'escrow_release',
          amountFcfa: fee,
          methodLabel: `Course livrée ${order.orderId}`,
          referenceId: order.orderId,
          status: 'completed',
          isSimulated: true,
          createdAt: nowIso,
        });

        if (order.buyerId) {
          addNotification(db, {
            userId: order.buyerId,
            category: 'orders',
            title: 'Colis livré',
            body: `Votre commande ${orderId} a été remise par ${session.displayName}. Confirmez pour finaliser.`,
            linkRoute: 'profile',
            targetId: orderId,
          });
        }
        if (order.vendorOwnerId) {
          addNotification(db, {
            userId: order.vendorOwnerId,
            category: 'orders',
            title: 'Livraison confirmée par le livreur',
            body: `${session.displayName} a remis ${orderId} avec preuve validée.`,
            linkRoute: 'vendor',
            targetId: orderId,
          });
        }

        return {
          ok: true,
          status: 200,
          data: {
            ok: true,
            orderId,
            feeFcfa: fee,
            availableFcfa: cWallet.availableFcfa,
          } as unknown as T,
        };
      }

      return { ok: false, status: 400, error: 'Action commerce inconnue.' };
    });
  }

  if (pathname === '/api/admin/action') {
    const action = String(body.action || '');
    return mutateDemoDb((db) => {
      const adminSession = buildUserSessionFromDb(db, activeUid);
      if (!adminSession || adminSession.role !== 'admin') {
        return { ok: false, status: 403, error: 'Accès Super Admin requis.' };
      }
      const nowIso = new Date().toISOString();

      // Explicitly blocked in Demo Mode
      if (action === 'invite_create_user') {
        return {
          ok: false,
          status: 403,
          error: 'Création de compte désactivée en mode démonstration.',
        };
      }
      if (action === 'user_status' && String(body.operation || '') === 'delete') {
        return {
          ok: false,
          status: 403,
          error: 'Suppression de compte désactivée en mode démonstration.',
        };
      }

      if (action === 'review_kyc') {
        const applicationId = String(body.applicationId || '').trim();
        const decision =
          body.decision === 'approved' ? 'approved' : body.decision === 'rejected' ? 'rejected' : '';
        const rejectionReason = typeof body.rejectionReason === 'string' ? body.rejectionReason.trim() : '';
        const certTier = ['standard', 'or', 'import_direct', 'officiel'].includes(
          String(body.certTier || '')
        )
          ? (String(body.certTier) as ShopProfile['certTier'])
          : undefined;
        const beacCeilingFcfa =
          body.beacCeilingFcfa !== undefined ? Math.max(0, Number(body.beacCeilingFcfa)) : undefined;
        const auditStatus = ['none', 'field_audit_scheduled', 'field_audit_passed'].includes(
          String(body.auditStatus || '')
        )
          ? (String(body.auditStatus) as VendorKycApplication['auditStatus'])
          : undefined;

        const kyc = db.kycApplications.find((k) => k.applicationId === applicationId);
        if (!kyc) return { ok: false, status: 404, error: 'Dossier KYC introuvable.' };

        if (!decision && auditStatus) {
          kyc.auditStatus = auditStatus;
          if (beacCeilingFcfa !== undefined) kyc.beacCeilingFcfa = beacCeilingFcfa;
          addAuditLog(db, adminSession.uid, adminSession.displayName, {
            action: `Audit terrain KYC : ${auditStatus}`,
            targetType: 'kyc',
            targetId: applicationId,
            details: `Statut audit ${auditStatus}`,
          });
          return { ok: true, status: 200, data: { ok: true, applicationId, auditStatus } as unknown as T };
        }

        const targetUser = db.users[kyc.userId];
        if (!targetUser) return { ok: false, status: 404, error: 'Utilisateur introuvable.' };

        if (decision === 'approved') {
          const shopId = targetUser.shopId || `shop-${kyc.userId.slice(0, 12)}`;
          kyc.status = 'approved';
          kyc.rejectionReason = '';
          if (auditStatus) kyc.auditStatus = auditStatus;
          if (beacCeilingFcfa !== undefined) kyc.beacCeilingFcfa = beacCeilingFcfa;

          targetUser.role = 'vendor';
          targetUser.vendorStatus = 'approved';
          targetUser.shopId = shopId;

          const existingShop = db.shops.find((s) => s.shopId === shopId);
          if (!existingShop) {
            const handleBase =
              kyc.shopName.toLowerCase().replace(/[^a-z0-9]+/g, '') || kyc.userId.slice(0, 8);
            db.shops.push({
              shopId,
              ownerId: kyc.userId,
              name: kyc.shopName,
              handle: `@${handleBase.slice(0, 24)}`,
              city: kyc.city,
              neighborhood: kyc.neighborhood,
              category: kyc.category,
              isCertified: Boolean(targetUser.isCertified),
              ...(certTier ? { certTier } : {}),
              ...(beacCeilingFcfa !== undefined ? { beacCeilingFcfa } : {}),
              isPremium: false,
              vendorStatus: 'approved',
              memberSinceYear: new Date().getFullYear(),
              rating: 5,
              salesCount: 0,
              responseRate: 100,
              followersCount: 0,
              followingCount: 0,
              likesCount: 0,
              avatarUrl: kyc.selfieUrl || targetUser.avatarUrl || '',
              bio: `${kyc.shopName} — Fournisseur vérifié sur DROPP (${kyc.city}).`,
              hasActiveStory: false,
              isOnline: true,
              isDemo: true,
            });
          } else {
            existingShop.name = kyc.shopName;
            existingShop.city = kyc.city;
            existingShop.neighborhood = kyc.neighborhood;
            existingShop.category = kyc.category;
            existingShop.vendorStatus = 'approved';
            if (certTier) existingShop.certTier = certTier;
            if (beacCeilingFcfa !== undefined) existingShop.beacCeilingFcfa = beacCeilingFcfa;
          }

          addNotification(db, {
            userId: kyc.userId,
            category: 'orders',
            title: 'Compte Grossiste Approuvé',
            body: `Félicitations ! Votre boutique ${kyc.shopName} est maintenant active.`,
            linkRoute: 'vendor',
          });
          addAuditLog(db, adminSession.uid, adminSession.displayName, {
            action: 'KYC approuvé',
            targetType: 'kyc',
            targetId: applicationId,
            details: `${kyc.shopName} (${kyc.userId})`,
          });
          return { ok: true, status: 200, data: { ok: true, shopId } as unknown as T };
        }

        kyc.status = 'rejected';
        kyc.rejectionReason = rejectionReason || 'Documents illisibles ou incomplets.';
        targetUser.role = 'client';
        targetUser.vendorStatus = 'rejected';
        addNotification(db, {
          userId: kyc.userId,
          category: 'orders',
          title: 'Dossier KYC refusé',
          body: `Votre dossier KYC n’a pas été retenu : ${kyc.rejectionReason}.`,
          linkRoute: 'profile',
        });
        addAuditLog(db, adminSession.uid, adminSession.displayName, {
          action: 'KYC refusé',
          targetType: 'kyc',
          targetId: applicationId,
          details: `${kyc.shopName} (${kyc.userId})`,
        });
        return { ok: true, status: 200, data: { ok: true } as unknown as T };
      }

      if (action === 'certify_shop') {
        const shopId = String(body.shopId || '').trim();
        const certified = Boolean(body.certified);
        const certTier = ['standard', 'or', 'import_direct', 'officiel'].includes(
          String(body.certTier || '')
        )
          ? (String(body.certTier) as ShopProfile['certTier'])
          : certified
            ? 'or'
            : 'standard';
        const shop = db.shops.find((s) => s.shopId === shopId);
        if (!shop) return { ok: false, status: 404, error: 'Boutique introuvable.' };
        shop.isCertified = certified;
        shop.certTier = certTier;
        if (db.users[shop.ownerId]) db.users[shop.ownerId].isCertified = certified;
        for (const p of db.posts) {
          if (p.shopId === shopId) p.shopCertified = certified;
        }
        addAuditLog(db, adminSession.uid, adminSession.displayName, {
          action: certified ? `Boutique certifiée (${certTier})` : 'Certification retirée',
          targetType: 'shop',
          targetId: shopId,
          details: shop.name,
        });
        return {
          ok: true,
          status: 200,
          data: { ok: true, shopId, isCertified: certified, certTier } as unknown as T,
        };
      }

      if (action === 'update_shop_compliance') {
        const shopId = String(body.shopId || '').trim();
        const beacCeilingFcfa = Math.max(0, Number(body.beacCeilingFcfa ?? 10000000));
        const complianceNote = typeof body.complianceNote === 'string' ? body.complianceNote.trim() : '';
        const shop = db.shops.find((s) => s.shopId === shopId);
        if (!shop) return { ok: false, status: 404, error: 'Boutique introuvable.' };
        shop.beacCeilingFcfa = beacCeilingFcfa;
        if (complianceNote) shop.complianceNote = complianceNote;
        addAuditLog(db, adminSession.uid, adminSession.displayName, {
          action: 'Plafond BEAC / conformité mis à jour',
          targetType: 'shop',
          targetId: shopId,
          details: `Plafond ${beacCeilingFcfa} FCFA`,
        });
        return { ok: true, status: 200, data: { ok: true, shopId, beacCeilingFcfa } as unknown as T };
      }

      if (action === 'create_container_arrival' || action === 'update_container_arrival') {
        const containerCode = String(body.containerCode || '').trim().toUpperCase();
        const shopId = String(body.shopId || '').trim();
        if (!containerCode || !shopId) {
          return { ok: false, status: 400, error: 'Numéro de conteneur et boutique requis.' };
        }
        const shop = db.shops.find((s) => s.shopId === shopId);
        const arrivalId = String(body.arrivalId || `CNT-${Date.now().toString().slice(-6)}`);
        const port =
          body.port === 'Port de Kribi (PAK)' ? 'Port de Kribi (PAK)' : 'Port de Douala (PAD)';
        const etaDate = String(
          body.etaDate || new Date(Date.now() + 3 * 86400_000).toISOString().slice(0, 10)
        );
        const linkedPostIds = Array.isArray(body.linkedPostIds)
          ? body.linkedPostIds.map((id) => String(id))
          : [];
        const arrival: ContainerArrival = {
          arrivalId,
          containerCode,
          port,
          vesselName: String(body.vesselName || 'Navire Cargo CEMAC'),
          blNumber: String(body.blNumber || `BL-${arrivalId}`),
          guceRef: typeof body.guceRef === 'string' ? body.guceRef : undefined,
          shopId,
          shopName: shop?.name || shopId,
          category: shop?.category || 'Mode',
          etaDate,
          demurrageRisk: (['low', 'medium', 'high'].includes(String(body.demurrageRisk || ''))
            ? body.demurrageRisk
            : 'low') as ContainerArrival['demurrageRisk'],
          status: (['en_mer', 'dechargement', 'dedouane', 'entrepot'].includes(
            String(body.status || '')
          )
            ? body.status
            : 'en_mer') as ContainerArrival['status'],
          linkedPostIds,
          createdAt: nowIso,
        };
        const idx = db.containerArrivals.findIndex((c) => c.arrivalId === arrivalId);
        if (idx >= 0) db.containerArrivals[idx] = { ...db.containerArrivals[idx], ...arrival };
        else db.containerArrivals.unshift(arrival);

        for (const pid of linkedPostIds) {
          const p = db.posts.find((x) => x.postId === pid);
          if (p) {
            p.isContainerArrival = true;
            p.containerRef = containerCode;
            p.arrivalWindow = `${port.includes('Kribi') ? 'PAK' : 'PAD'} · ${etaDate}`;
          }
        }
        addAuditLog(db, adminSession.uid, adminSession.displayName, {
          action: 'Arrivage conteneur enregistré',
          targetType: 'container',
          targetId: arrivalId,
          details: `${containerCode} (${port})`,
        });
        return { ok: true, status: 200, data: { ok: true, arrivalId } as unknown as T };
      }

      if (action === 'suspend_shop') {
        const shopId = String(body.shopId || '').trim();
        const suspended = Boolean(body.suspended);
        const shop = db.shops.find((s) => s.shopId === shopId);
        if (!shop) return { ok: false, status: 404, error: 'Boutique introuvable.' };
        const nextStatus = suspended ? 'suspended' : 'approved';
        shop.vendorStatus = nextStatus;
        if (db.users[shop.ownerId]) {
          db.users[shop.ownerId].role = 'vendor';
          db.users[shop.ownerId].vendorStatus = nextStatus;
        }
        addAuditLog(db, adminSession.uid, adminSession.displayName, {
          action: suspended ? 'Boutique suspendue' : 'Boutique réactivée',
          targetType: 'shop',
          targetId: shopId,
          details: shop.name,
        });
        return {
          ok: true,
          status: 200,
          data: { ok: true, shopId, vendorStatus: nextStatus } as unknown as T,
        };
      }

      if (action === 'moderate_post') {
        const postId = String(body.postId || '').trim();
        const status = body.status === 'rejected' ? 'rejected' : 'published';
        const post = db.posts.find((p) => p.postId === postId);
        if (!post) return { ok: false, status: 404, error: 'Publication introuvable.' };
        post.status = status;
        if (Array.isArray(body.moderationTags)) {
          post.moderationTags = body.moderationTags.map((t) => String(t)).slice(0, 6);
        }
        if (typeof body.rejectionReason === 'string' && body.rejectionReason.trim()) {
          post.rejectionReason = body.rejectionReason.trim();
        }
        addAuditLog(db, adminSession.uid, adminSession.displayName, {
          action: status === 'rejected' ? 'Publication masquée' : 'Publication approuvée',
          targetType: 'post',
          targetId: postId,
          details: post.title,
        });
        return { ok: true, status: 200, data: { ok: true, postId, status } as unknown as T };
      }

      if (action === 'resolve_dispute') {
        const disputeId = String(body.disputeId || '').trim();
        const decision =
          body.decision === 'resolved_buyer'
            ? 'resolved_buyer'
            : body.decision === 'resolved_vendor'
              ? 'resolved_vendor'
              : body.decision === 'resolved_partial'
                ? 'resolved_partial'
                : '';
        const splitBuyerPercent = Math.max(
          1,
          Math.min(99, Math.round(Number(body.splitBuyerPercent ?? 50)))
        );
        const note = typeof body.note === 'string' ? body.note.trim().slice(0, 400) : '';
        const dispute = db.disputes.find((d) => d.disputeId === disputeId);
        if (!dispute || !decision) {
          return { ok: false, status: 400, error: 'Paramètres de litige invalides.' };
        }
        if (dispute.status !== 'open') {
          return { ok: false, status: 409, error: 'Ce litige a déjà été arbitré.' };
        }
        const order = db.orders.find((o) => o.orderId === dispute.orderId);
        const amountHeld = dispute.amountHeldFcfa || order?.totalFcfa || 0;
        const commissionPercent =
          order?.commissionRatePercent ?? db.platformSettings.commissionPercent ?? 5;
        const resolution = resolveEscrowOnDispute(
          { ...dispute, amountHeldFcfa: amountHeld },
          decision,
          splitBuyerPercent
        );
        const vendorSplit = computeCommissionSplit(
          resolution.vendorGrossReleaseFcfa,
          0,
          commissionPercent
        );

        dispute.status = decision;
        dispute.buyerRefundFcfa = resolution.buyerWalletCreditFcfa;
        dispute.vendorReleaseFcfa = vendorSplit.netVendorFcfa;
        if (decision === 'resolved_partial') dispute.splitBuyerPercent = splitBuyerPercent;
        dispute.resolutionNote =
          note ||
          (decision === 'resolved_buyer'
            ? 'Remboursement intégral acheteur'
            : decision === 'resolved_partial'
              ? `Partage amiable ${splitBuyerPercent}% acheteur / ${100 - splitBuyerPercent}% vendeur`
              : 'Fonds libérés au fournisseur');

        if (order) {
          order.status = resolution.orderStatus;
          order.escrowStatus = resolution.escrowStatus;
          if (decision !== 'resolved_buyer') {
            order.commissionRatePercent = vendorSplit.commissionRatePercent;
            order.commissionFcfa = vendorSplit.commissionFcfa;
            order.netVendorFcfa = vendorSplit.netVendorFcfa;
          }
        }

        if (resolution.buyerWalletCreditFcfa > 0) {
          const bWallet = ensureWallet(db, dispute.buyerId);
          bWallet.availableFcfa += resolution.buyerWalletCreditFcfa;
          syncUserWalletMirror(db, dispute.buyerId);
          db.walletTransactions.unshift({
            txId: `TX-REF-${Date.now()}`,
            userId: dispute.buyerId,
            type: 'refund',
            amountFcfa: resolution.buyerWalletCreditFcfa,
            methodLabel: `Arbitrage litige ${disputeId}`,
            referenceId: dispute.orderId,
            status: 'completed',
            isSimulated: true,
            createdAt: nowIso,
          });
        }

        const vendorOwnerId = dispute.vendorOwnerId || order?.vendorOwnerId || '';
        if (vendorOwnerId) {
          const vWallet = ensureWallet(db, vendorOwnerId);
          vWallet.availableFcfa += vendorSplit.netVendorFcfa;
          vWallet.pendingFcfa = Math.max(0, vWallet.pendingFcfa - amountHeld);
          syncUserWalletMirror(db, vendorOwnerId);
          if (vendorSplit.netVendorFcfa > 0) {
            db.walletTransactions.unshift({
              txId: `TX-REL-${Date.now() + 1}`,
              userId: vendorOwnerId,
              type: 'escrow_release',
              amountFcfa: vendorSplit.netVendorFcfa,
              methodLabel: `Arbitrage litige ${disputeId} (com. ${vendorSplit.commissionRatePercent}%)`,
              referenceId: dispute.orderId,
              status: 'completed',
              isSimulated: true,
              createdAt: nowIso,
            });
          }
          addNotification(db, {
            userId: vendorOwnerId,
            category: 'orders',
            title: 'Arbitrage litige clôturé',
            body: `Dossier ${disputeId} (${dispute.orderId}) : ${vendorSplit.netVendorFcfa} FCFA libérés.`,
            linkRoute: 'vendor',
            targetId: dispute.orderId,
          });
        }

        addNotification(db, {
          userId: dispute.buyerId,
          category: 'orders',
          title: 'Litige tranché par DROPP HQ',
          body: `Dossier ${disputeId} (${dispute.orderId}) : ${resolution.buyerWalletCreditFcfa} FCFA remboursés.`,
          linkRoute: 'profile',
          targetId: dispute.orderId,
        });

        addAuditLog(db, adminSession.uid, adminSession.displayName, {
          action:
            decision === 'resolved_buyer'
              ? 'Litige remboursé client'
              : decision === 'resolved_partial'
                ? `Litige partagé (${splitBuyerPercent}% client)`
                : 'Litige libéré vendeur',
          targetType: 'dispute',
          targetId: disputeId,
          details: `Commande ${dispute.orderId} · ${amountHeld} FCFA`,
        });

        return { ok: true, status: 200, data: { ok: true, disputeId, decision } as unknown as T };
      }

      if (action === 'user_status') {
        const targetUid = String(body.targetUid || '').trim();
        const operation = String(body.operation || '').trim();
        if (!targetUid || !['suspend', 'reactivate'].includes(operation)) {
          return { ok: false, status: 400, error: 'Opération utilisateur invalide.' };
        }
        if (targetUid === adminSession.uid || db.users[targetUid]?.role === 'admin') {
          return { ok: false, status: 403, error: 'Impossible de modifier un compte Super Admin.' };
        }
        const targetUser = db.users[targetUid];
        if (!targetUser) return { ok: false, status: 404, error: 'Utilisateur introuvable.' };
        const disabled = operation === 'suspend';
        targetUser.disabled = disabled;
        if (targetUser.shopId && targetUser.role === 'vendor') {
          const shop = db.shops.find((s) => s.shopId === targetUser.shopId);
          if (shop) shop.vendorStatus = disabled ? 'suspended' : 'approved';
          targetUser.vendorStatus = disabled ? 'suspended' : 'approved';
        }
        addAuditLog(db, adminSession.uid, adminSession.displayName, {
          action: disabled ? 'Compte utilisateur suspendu' : 'Compte utilisateur réactivé',
          targetType: 'user',
          targetId: targetUid,
          details: targetUser.displayName,
        });
        return { ok: true, status: 200, data: { ok: true, targetUid, disabled } as unknown as T };
      }

      if (action === 'review_withdrawal') {
        const requestId = String(body.requestId || '').trim();
        const decision =
          body.decision === 'approved' ? 'approved' : body.decision === 'rejected' ? 'rejected' : '';
        const note = typeof body.note === 'string' ? body.note.trim().slice(0, 240) : '';
        const wdr = db.withdrawalRequests.find((w) => w.requestId === requestId);
        if (!wdr || !decision) return { ok: false, status: 400, error: 'Paramètres de retrait invalides.' };
        if (wdr.status !== 'pending') {
          return { ok: false, status: 409, error: 'Ce retrait a déjà été traité.' };
        }
        wdr.status = decision;
        wdr.note = note;
        wdr.reviewedAt = nowIso;
        wdr.reviewedBy = adminSession.displayName;
        if (decision === 'rejected' && wdr.userId && wdr.amountFcfa > 0) {
          const wallet = ensureWallet(db, wdr.userId);
          wallet.availableFcfa += wdr.amountFcfa;
          syncUserWalletMirror(db, wdr.userId);
          db.walletTransactions.unshift({
            txId: `TX-WREF-${Date.now()}`,
            userId: wdr.userId,
            type: 'refund',
            amountFcfa: wdr.amountFcfa,
            methodLabel: `Retrait refusé (${requestId})`,
            referenceId: requestId,
            status: 'completed',
            isSimulated: true,
            createdAt: nowIso,
          });
        }
        addNotification(db, {
          userId: wdr.userId,
          category: 'orders',
          title:
            decision === 'approved'
              ? 'Virement Mobile Money exécuté'
              : 'Retrait Mobile Money refusé',
          body:
            decision === 'approved'
              ? `Votre retrait ${requestId} (${wdr.amountFcfa} FCFA) a été validé.`
              : `Votre retrait ${requestId} a été recrédité sur votre portefeuille DROPP.`,
          linkRoute: 'profile',
        });
        addAuditLog(db, adminSession.uid, adminSession.displayName, {
          action:
            decision === 'approved' ? 'Retrait Mobile Money validé' : 'Retrait Mobile Money refusé',
          targetType: 'withdrawal',
          targetId: requestId,
          details: `${wdr.amountFcfa} FCFA · ${wdr.userId}`,
        });
        return { ok: true, status: 200, data: { ok: true, requestId, status: decision } as unknown as T };
      }

      if (action === 'update_settings') {
        const cur = db.platformSettings;
        const next: PlatformSettings = { ...cur };
        if (body.commissionPercent !== undefined) {
          const parsed = Number(body.commissionPercent);
          if (!Number.isFinite(parsed) || parsed < 0 || parsed > 30) {
            return { ok: false, status: 400, error: 'Commission invalide (entre 0 % et 30 %).' };
          }
          next.commissionPercent = Math.round(parsed * 10) / 10;
        }
        if (body.certifiedCommissionPercent !== undefined) {
          next.certifiedCommissionPercent =
            Math.round(Math.max(0, Math.min(30, Number(body.certifiedCommissionPercent))) * 10) / 10;
        }
        if (body.premiumCommissionPercent !== undefined) {
          next.premiumCommissionPercent =
            Math.round(Math.max(0, Math.min(30, Number(body.premiumCommissionPercent))) * 10) / 10;
        }
        if (body.officialCommissionPercent !== undefined) {
          next.officialCommissionPercent =
            Math.round(Math.max(0, Math.min(30, Number(body.officialCommissionPercent))) * 10) / 10;
        }
        if (body.autoEscrowHours !== undefined) {
          next.autoEscrowHours = Math.max(12, Math.min(240, Number(body.autoEscrowHours)));
        }
        if (body.kycCeilingStandardFcfa !== undefined) {
          next.kycCeilingStandardFcfa = Math.max(0, Number(body.kycCeilingStandardFcfa));
        }
        if (body.kycCeilingVerifiedFcfa !== undefined) {
          next.kycCeilingVerifiedFcfa = Math.max(0, Number(body.kycCeilingVerifiedFcfa));
        }
        if (Array.isArray(body.enabledCategories)) {
          const filtered = body.enabledCategories
            .map((c) => String(c))
            .filter((c): c is MarketplaceCategory =>
              ALL_CATEGORIES.includes(c as MarketplaceCategory)
            );
          if (filtered.length === 0) {
            return { ok: false, status: 400, error: 'Au moins une catégorie doit rester active.' };
          }
          next.enabledCategories = filtered;
        }
        if (body.announcement !== undefined) {
          if (body.announcement === null) {
            next.announcement = null;
          } else {
            const ann = body.announcement as Record<string, unknown>;
            next.announcement = {
              title: String(ann.title || '').trim().slice(0, 90),
              message: String(ann.message || '').trim().slice(0, 280),
              active: Boolean(ann.active && String(ann.message || '').trim()),
              updatedAt: nowIso,
            };
          }
        }
        next.updatedAt = nowIso;
        next.updatedBy = adminSession.displayName;
        db.platformSettings = next;
        addAuditLog(db, adminSession.uid, adminSession.displayName, {
          action: 'Paramètres plateforme mis à jour',
          targetType: 'settings',
          targetId: 'settings',
          details: `Commission ${next.commissionPercent}%`,
        });
        return {
          ok: true,
          status: 200,
          data: { ok: true, platformSettings: next } as unknown as T,
        };
      }

      return { ok: false, status: 400, error: 'Action admin inconnue.' };
    });
  }

  return { ok: false, status: 404, error: `Endpoint non supporté en mode démo: ${pathname}` };
}

export function demoSyncSocialQueueItem(action: QueuedAction, uid: string): boolean {
  return mutateDemoDb((db) => {
    const session = buildUserSessionFromDb(db, uid);
    if (!session || !canLikeAndComment(session)) return false;

    if (action.type === 'like_toggle') {
      const liked = Boolean(action.payload.liked);
      const list = db.likesByUser[uid] || [];
      const exists = list.includes(action.targetId);
      if (liked && !exists) {
        db.likesByUser[uid] = [...list, action.targetId];
        const post = db.posts.find((p) => p.postId === action.targetId);
        if (post) post.likesCount += 1;
      } else if (!liked && exists) {
        db.likesByUser[uid] = list.filter((id) => id !== action.targetId);
        const post = db.posts.find((p) => p.postId === action.targetId);
        if (post) post.likesCount = Math.max(0, post.likesCount - 1);
      }
      return true;
    }

    if (action.type === 'bookmark_toggle') {
      const saved = Boolean(action.payload.saved);
      const list = db.bookmarksByUser[uid] || [];
      const exists = list.includes(action.targetId);
      if (saved && !exists) {
        db.bookmarksByUser[uid] = [...list, action.targetId];
        const post = db.posts.find((p) => p.postId === action.targetId);
        if (post) post.bookmarksCount += 1;
      } else if (!saved && exists) {
        db.bookmarksByUser[uid] = list.filter((id) => id !== action.targetId);
        const post = db.posts.find((p) => p.postId === action.targetId);
        if (post) post.bookmarksCount = Math.max(0, post.bookmarksCount - 1);
      }
      return true;
    }

    if (action.type === 'follow_toggle') {
      const followed = Boolean(action.payload.followed);
      const list = db.followingByUser[uid] || [];
      const exists = list.includes(action.targetId);
      if (followed && !exists) {
        db.followingByUser[uid] = [...list, action.targetId];
        const shop = db.shops.find((s) => s.shopId === action.targetId);
        if (shop) shop.followersCount += 1;
      } else if (!followed && exists) {
        db.followingByUser[uid] = list.filter((id) => id !== action.targetId);
        const shop = db.shops.find((s) => s.shopId === action.targetId);
        if (shop) shop.followersCount = Math.max(0, shop.followersCount - 1);
      }
      return true;
    }

    if (action.type === 'comment_create') {
      const commentId = String(action.payload.commentId);
      const existing = db.commentsByPost[action.targetId] || [];
      if (!existing.some((c) => c.commentId === commentId)) {
        const newComment: PostComment = {
          commentId,
          postId: action.targetId,
          authorId: session.uid,
          authorName: session.displayName,
          authorRole: session.role === 'visitor' ? 'client' : session.role,
          parentId:
            typeof action.payload.parentId === 'string' && action.payload.parentId
              ? action.payload.parentId
              : undefined,
          isVerifiedPurchase: Boolean(action.payload.isVerifiedPurchase),
          likesCount: 0,
          likedByUserIds: [],
          mentions: Array.isArray(action.payload.mentions)
            ? (action.payload.mentions as string[])
            : [],
          text: String(action.payload.text || ''),
          createdAt: new Date().toISOString(),
          deliveryStatus: 'sent',
        };
        db.commentsByPost[action.targetId] = [newComment, ...existing];
        const post = db.posts.find((p) => p.postId === action.targetId);
        if (post) post.commentsCount += 1;
      }
      return true;
    }

    return false;
  });
}

export function demoToggleCommentLike(uid: string, postId: string, commentId: string): void {
  mutateDemoDb((db) => {
    const list = db.commentsByPost[postId] || [];
    const target = list.find((c) => c.commentId === commentId);
    if (!target) return;
    const prev = target.likedByUserIds || [];
    const hasLiked = prev.includes(uid);
    const next = hasLiked ? prev.filter((id) => id !== uid) : [...prev, uid];
    target.likedByUserIds = next;
    target.likesCount = next.length;
  });
}

export function demoAddProductReview(
  uid: string,
  postId: string,
  rating: number,
  comment: string,
  extra?: {
    qualityScore?: number;
    sizingScore?: number;
    marginScore?: number;
    speedScore?: number;
    packagingScore?: number;
    photoUrls?: string[];
    isAnonymous?: boolean;
  }
): void {
  mutateDemoDb((db) => {
    const session = buildUserSessionFromDb(db, uid);
    if (!session || !canLikeAndComment(session) || !comment.trim()) return;
    const isVerifiedPurchase = db.orders.some(
      (o) =>
        o.buyerId === uid &&
        o.status === 'delivered' &&
        o.items.some((item) => item.postId === postId)
    );
    const review: ProductReview = {
      reviewId: `rev-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      postId,
      authorId: uid,
      authorName: extra?.isAnonymous
        ? 'Commerçant vérifié'
        : `${session.displayName} · ${session.city}`,
      rating,
      comment: comment.trim(),
      qualityScore: extra?.qualityScore ?? rating,
      sizingScore: extra?.sizingScore ?? rating,
      marginScore: extra?.marginScore ?? rating,
      speedScore: extra?.speedScore ?? rating,
      packagingScore: extra?.packagingScore ?? rating,
      ...(extra?.photoUrls && extra.photoUrls.length > 0 ? { photoUrls: extra.photoUrls } : {}),
      isAnonymous: Boolean(extra?.isAnonymous),
      isVerifiedPurchase,
      createdAt: new Date().toISOString(),
    };
    db.reviewsByPost[postId] = [review, ...(db.reviewsByPost[postId] || [])];
  });
}

export function demoUpdateProfileAvatar(uid: string, avatarUrl: string): boolean {
  return mutateDemoDb((db) => {
    const user = db.users[uid];
    if (!user || !avatarUrl.trim()) return false;
    user.avatarUrl = avatarUrl.trim();
    if (user.role === 'vendor' && user.shopId && user.vendorStatus === 'approved') {
      const shop = db.shops.find((s) => s.shopId === user.shopId);
      if (shop) shop.avatarUrl = avatarUrl.trim();
    }
    return true;
  });
}

export function demoOpenOrCreateConversation(
  uid: string,
  shop: ShopProfile,
  initialText?: string
): string | null {
  return mutateDemoDb((db) => {
    const session = buildUserSessionFromDb(db, uid);
    if (!session || !canSendMessage(session)) return null;
    const nowIso = new Date().toISOString();
    const existing = db.conversations.find(
      (c) => c.buyerId === uid && c.shopId === shop.shopId
    );
    if (existing) {
      if (initialText) {
        const msgId = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
        existing.messages.push({
          messageId: msgId,
          conversationId: existing.conversationId,
          senderId: uid,
          senderName: session.displayName,
          kind: 'text',
          text: initialText,
          createdAt: nowIso,
        });
        existing.lastMessageText = initialText;
        existing.updatedAt = nowIso;
      }
      return existing.conversationId;
    }

    const convId = `conv-${shop.shopId}-${Date.now().toString().slice(-4)}`;
    const messages: ChatMessage[] = initialText
      ? [
          {
            messageId: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            conversationId: convId,
            senderId: uid,
            senderName: session.displayName,
            kind: 'text',
            text: initialText,
            createdAt: nowIso,
          },
        ]
      : [];
    db.conversations.unshift({
      conversationId: convId,
      buyerId: uid,
      buyerName: session.displayName,
      shopId: shop.shopId,
      shopName: shop.name,
      vendorOwnerId: shop.ownerId,
      shopAvatarUrl: shop.avatarUrl,
      shopCertified: shop.isCertified,
      shopOnline: shop.isOnline ?? true,
      unreadCount: 0,
      lastMessageText: initialText || `Discussion ouverte avec ${shop.name}`,
      updatedAt: nowIso,
      messages,
    });
    return convId;
  });
}

export function demoSendMessage(
  uid: string,
  conversationId: string,
  payload: {
    kind: ChatMessage['kind'];
    text: string;
    mediaUrl?: string;
    audioDurationSec?: number;
    fileName?: string;
    locationLabel?: string;
    proformaRef?: string;
    offerExpiresAt?: string;
    isCounterOffer?: boolean;
    offer?: DealOfferCard;
  }
): void {
  mutateDemoDb((db) => {
    const session = buildUserSessionFromDb(db, uid);
    if (!session || !canSendMessage(session)) return;
    const conv = db.conversations.find((c) => c.conversationId === conversationId);
    if (!conv) return;
    const nowIso = new Date().toISOString();
    conv.messages.push({
      messageId: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      conversationId,
      senderId: uid,
      senderName: session.displayName,
      kind: payload.kind,
      text: payload.text,
      ...(payload.mediaUrl ? { mediaUrl: payload.mediaUrl } : {}),
      ...(typeof payload.audioDurationSec === 'number'
        ? { audioDurationSec: payload.audioDurationSec }
        : {}),
      ...(payload.fileName ? { fileName: payload.fileName } : {}),
      ...(payload.locationLabel ? { locationLabel: payload.locationLabel } : {}),
      ...(payload.offer ? { offer: { ...payload.offer } } : {}),
      createdAt: nowIso,
    });
    conv.lastMessageText = payload.text || payload.offer?.productTitle || 'Pièce jointe';
    conv.unreadCount = 0;
    conv.updatedAt = nowIso;
  });
}

export function demoRespondToDealOffer(
  uid: string,
  conversationId: string,
  messageId: string,
  decision: 'accepted' | 'declined'
): DealOfferCard | null {
  return mutateDemoDb((db) => {
    const session = buildUserSessionFromDb(db, uid);
    if (!session || !canBuy(session)) return null;
    const conv = db.conversations.find((c) => c.conversationId === conversationId);
    const msg = conv?.messages.find((m) => m.messageId === messageId);
    if (!conv || !msg?.offer) return null;
    msg.offer.status = decision;
    return { ...msg.offer };
  });
}

export function demoCreateRfq(
  uid: string,
  payload: {
    title: string;
    description: string;
    category: MarketplaceCategory;
    quantity: number;
    budgetFcfa: number;
    deadlineDays: number;
    city: string;
    photoUrl?: string;
    photoUrls?: string[];
    isMixedLot?: boolean;
    supplySource?: 'local_48h' | 'import_container' | 'any';
  }
): void {
  mutateDemoDb((db) => {
    const session = buildUserSessionFromDb(db, uid);
    if (!session || !canCreateRfq(session)) return;
    const rfqId = `RFQ-${Date.now().toString().slice(-5)}`;
    const rfq: RfqRequest = {
      rfqId,
      buyerId: uid,
      buyerName: session.displayName,
      title: payload.title.trim(),
      description: payload.description.trim(),
      category: payload.category,
      quantity: payload.quantity,
      budgetFcfa: payload.budgetFcfa,
      deadlineDays: payload.deadlineDays,
      city: payload.city,
      ...(payload.photoUrl ? { photoUrl: payload.photoUrl } : {}),
      ...(payload.photoUrls && payload.photoUrls.length > 0
        ? { photoUrls: payload.photoUrls, photoUrl: payload.photoUrl || payload.photoUrls[0] }
        : {}),
      ...(payload.isMixedLot !== undefined ? { isMixedLot: Boolean(payload.isMixedLot) } : {}),
      ...(payload.supplySource && payload.supplySource !== 'any'
        ? { supplySource: payload.supplySource }
        : {}),
      status: 'open',
      offers: [],
      createdAt: new Date().toISOString(),
    };
    db.rfqs.unshift(rfq);
  });
}

export function demoSubmitRfqOffer(
  uid: string,
  rfqId: string,
  unitPriceFcfa: number,
  deliveryDays: number,
  message: string
): { ok: boolean; error?: string } {
  return mutateDemoDb((db) => {
    const session = buildUserSessionFromDb(db, uid);
    if (!session || !canRespondToRfq(session)) {
      return { ok: false, error: 'Seul un vendeur approuvé peut répondre à un devis.' };
    }
    const myShop = db.shops.find((s) => s.shopId === session.shopId || s.ownerId === uid);
    if (!myShop || myShop.vendorStatus !== 'approved') {
      return { ok: false, error: 'Boutique vendeur approuvée introuvable.' };
    }
    const rfq = db.rfqs.find((r) => r.rfqId === rfqId);
    if (!rfq) return { ok: false, error: 'Devis introuvable.' };

    const offer: RfqOffer = {
      offerId: `RFQO-${Date.now().toString().slice(-5)}`,
      rfqId,
      shopId: myShop.shopId,
      shopName: myShop.name,
      vendorOwnerId: uid,
      shopCertified: myShop.isCertified,
      unitPriceFcfa,
      deliveryDays,
      message: message.trim(),
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    rfq.offers.push(offer);
    return { ok: true };
  });
}

export function demoAcceptRfqOffer(
  uid: string,
  rfqId: string,
  offerId: string
): { rfq: RfqRequest; offer: RfqOffer } | null {
  return mutateDemoDb((db) => {
    const session = buildUserSessionFromDb(db, uid);
    if (!session || !canBuy(session)) return null;
    const rfq = db.rfqs.find((r) => r.rfqId === rfqId);
    const offer = rfq?.offers.find((o) => o.offerId === offerId);
    if (!rfq || !offer) return null;
    rfq.status = 'awarded';
    for (const o of rfq.offers) {
      o.status = o.offerId === offerId ? 'accepted' : 'declined';
    }
    return { rfq: { ...rfq }, offer: { ...offer } };
  });
}

export function demoSubmitVendorKyc(
  uid: string,
  payload: {
    shopName: string;
    city: 'Douala' | 'Yaoundé';
    neighborhood: string;
    category: MarketplaceCategory;
    cniNumber: string;
    cniFrontUrl: string;
    cniBackUrl: string;
    selfieUrl: string;
  }
): { ok: boolean; error?: string } {
  return mutateDemoDb((db) => {
    const session = buildUserSessionFromDb(db, uid);
    if (!session || !canRequestVendorKyc(session)) {
      return { ok: false, error: 'Demande KYC impossible pour ce compte.' };
    }
    const applicationId = `KYC-${Date.now().toString().slice(-6)}${nextDemoSeq()}`;
    db.kycApplications.unshift({
      applicationId,
      userId: uid,
      applicantName: session.displayName,
      shopName: payload.shopName.trim(),
      city: payload.city,
      neighborhood: payload.neighborhood.trim(),
      category: payload.category,
      cniNumber: payload.cniNumber.trim(),
      cniFrontUrl: payload.cniFrontUrl,
      cniBackUrl: payload.cniBackUrl,
      selfieUrl: payload.selfieUrl,
      status: 'pending',
      submittedAt: new Date().toISOString(),
    });
    if (db.users[uid]) {
      db.users[uid].vendorStatus = 'pending';
    }
    return { ok: true };
  });
}

export function demoPublishVendorPost(
  uid: string,
  payload: {
    title: string;
    description: string;
    category: MarketplaceCategory;
    mediaType: 'video' | 'carousel';
    videoUrl: string;
    posterUrl: string;
    galleryUrls?: string[];
    priceFcfa: number;
    moq: number;
    tiers?: FeedPost['tiers'];
    variants?: FeedPost['variants'];
    promoPercent?: number;
    promoExpiresAt?: string;
    hasSample?: boolean;
    samplePriceFcfa?: number;
    isContainerArrival?: boolean;
    containerRef?: string;
    arrivalWindow?: string;
  }
): { ok: boolean; postId?: string; status?: FeedPost['status']; error?: string } {
  return mutateDemoDb((db) => {
    const session = buildUserSessionFromDb(db, uid);
    if (!session || !canPublishPostOrStory(session)) {
      return { ok: false, error: 'Seul un vendeur approuvé non suspendu peut publier.' };
    }
    const myShop = db.shops.find((s) => s.shopId === session.shopId || s.ownerId === uid);
    if (!myShop || myShop.vendorStatus !== 'approved') {
      return { ok: false, error: 'Aucune boutique approuvée rattachée à votre compte.' };
    }

    const postId = `post-${Date.now().toString().slice(-6)}-${nextDemoSeq()}`;
    const normalizedTiers =
      payload.tiers && payload.tiers.length > 0
        ? payload.tiers
        : [
            { minQty: payload.moq, maxQty: payload.moq * 3 - 1, unitPriceFcfa: payload.priceFcfa },
            {
              minQty: payload.moq * 3,
              maxQty: null,
              unitPriceFcfa: Math.round(payload.priceFcfa * 0.85),
            },
          ];
    const normalizedVariants =
      payload.variants && payload.variants.length > 0
        ? payload.variants.map((v, idx) => ({
            id: v.id || `v${idx + 1}`,
            label: v.label.trim() || `Option ${idx + 1}`,
            priceDeltaFcfa: Number(v.priceDeltaFcfa || 0),
            ...(v.colorHex ? { colorHex: v.colorHex } : {}),
          }))
        : [{ id: 'v1', label: 'Standard', priceDeltaFcfa: 0 }];

    const nextStatus: FeedPost['status'] = myShop.isCertified ? 'published' : 'pending';
    const post: FeedPost = {
      postId,
      shopId: myShop.shopId,
      ownerId: uid,
      shopName: myShop.name,
      shopHandle: myShop.handle,
      shopAvatarUrl: myShop.avatarUrl,
      shopCertified: myShop.isCertified,
      city: myShop.city,
      neighborhood: myShop.neighborhood.split('·')[0].trim(),
      title: payload.title.trim(),
      description: payload.description.trim(),
      category: payload.category,
      mediaType: payload.mediaType,
      videoUrl: payload.videoUrl,
      posterUrl: payload.posterUrl,
      ...(payload.galleryUrls && payload.galleryUrls.length > 0
        ? { galleryUrls: payload.galleryUrls }
        : {}),
      priceFcfa: payload.priceFcfa,
      ...(payload.promoPercent ? { promoPercent: payload.promoPercent } : {}),
      ...(payload.promoExpiresAt ? { promoExpiresAt: payload.promoExpiresAt } : {}),
      moq: payload.moq,
      samplePriceFcfa: payload.samplePriceFcfa ?? Math.round(payload.priceFcfa * 1.25),
      hasSample: payload.hasSample !== false,
      isAvailable: true,
      ...(payload.isContainerArrival
        ? {
            isContainerArrival: true,
            ...(payload.containerRef ? { containerRef: payload.containerRef.trim() } : {}),
            ...(payload.arrivalWindow ? { arrivalWindow: payload.arrivalWindow.trim() } : {}),
          }
        : {}),
      tiers: normalizedTiers,
      variants: normalizedVariants,
      specs: [{ label: 'Disponibilité', value: `${myShop.city} · Expédition 24 h` }],
      likesCount: 0,
      commentsCount: 0,
      bookmarksCount: 0,
      sharesCount: 0,
      viewsCount: 0,
      salesCount: 0,
      rating: 5.0,
      status: nextStatus,
      createdAt: new Date().toISOString(),
    };
    db.posts.unshift(post);
    return { ok: true, postId, status: nextStatus };
  });
}

export function demoPublishVendorStory(
  uid: string,
  storyText: string,
  mediaUrl?: string,
  linkedPostId?: string
): { ok: boolean; error?: string } {
  return mutateDemoDb((db) => {
    const session = buildUserSessionFromDb(db, uid);
    if (!session || !canPublishPostOrStory(session) || !storyText.trim()) {
      return { ok: false, error: 'Seul un vendeur approuvé non suspendu peut publier une story.' };
    }
    const myShop = db.shops.find((s) => s.shopId === session.shopId || s.ownerId === uid);
    if (!myShop || myShop.vendorStatus !== 'approved') {
      return { ok: false, error: 'Boutique vendeur introuvable.' };
    }
    myShop.hasActiveStory = true;
    myShop.storyPreviewText = storyText.trim();
    myShop.storyMediaUrl = mediaUrl || myShop.storyMediaUrl || myShop.avatarUrl;
    myShop.storyExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    if (linkedPostId) myShop.storyLinkedPostId = linkedPostId;
    return { ok: true };
  });
}

export function demoMarkNotificationRead(notifId: string): void {
  mutateDemoDb((db) => {
    const n = db.notifications.find((item) => item.notifId === notifId);
    if (n) n.read = true;
  });
}

export function demoMarkAllNotifsRead(uid: string): void {
  mutateDemoDb((db) => {
    for (const n of db.notifications) {
      if (n.userId === uid) n.read = true;
    }
  });
}
