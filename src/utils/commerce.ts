import type {
  DisputeRecord,
  FeedPost,
  LanguageCode,
  LocalCartPreviewItem,
  MarketplaceCategory,
  MarketSortOption,
  OrderRecord,
  PaymentMethod,
  PlatformSettings,
  ShippingCarrierId,
  ShopProfile,
  VendorCartGroup,
} from '../types/dropp';
import { getUnitPriceForQty } from './formatters';

export const REFERRAL_BONUS_FCFA = 1000;
export const REFERRAL_FIRST_ORDER_DISCOUNT_PERCENT = 2;
export const REFERRAL_MIN_ORDER_SUBTOTAL_FCFA = 50000;
export const DEFAULT_COMMISSION_PERCENT = 5;
export const CERTIFIED_COMMISSION_PERCENT = 3.5;
export const PREMIUM_COMMISSION_PERCENT = 2;
export const DISPUTE_WINDOW_MS = 24 * 60 * 60 * 1000;
export const POST_TOMBSTONE_MS = 14 * 24 * 60 * 60 * 1000;
export const MAX_COMPARATOR_ITEMS = 3;

export function isShopPremiumActive(
  shop: Pick<ShopProfile, 'isPremium' | 'premiumUntil'> | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!shop?.isPremium) return false;
  if (!shop.premiumUntil) return true;
  const expMs = Date.parse(shop.premiumUntil);
  return Number.isFinite(expMs) && expMs > nowMs;
}

export function resolveShopCommissionPercent(
  shop: Pick<ShopProfile, 'isCertified' | 'isPremium' | 'premiumUntil'> | null | undefined,
  settings?: Pick<PlatformSettings, 'commissionPercent' | 'certifiedCommissionPercent' | 'premiumCommissionPercent'> | null,
  nowMs: number = Date.now()
): number {
  const standardRate = settings?.commissionPercent ?? DEFAULT_COMMISSION_PERCENT;
  const certifiedRate = settings?.certifiedCommissionPercent ?? CERTIFIED_COMMISSION_PERCENT;
  const premiumRate = settings?.premiumCommissionPercent ?? PREMIUM_COMMISSION_PERCENT;
  if (isShopPremiumActive(shop, nowMs)) return premiumRate;
  if (shop?.isCertified) return certifiedRate;
  return standardRate;
}

export function computeCommissionSplit(
  subtotalFcfa: number,
  shippingFeeFcfa: number,
  commissionPercent: number = DEFAULT_COMMISSION_PERCENT
): {
  commissionRatePercent: number;
  commissionFcfa: number;
  netVendorFcfa: number;
} {
  const safeRate = Math.max(0, Math.min(30, Number.isFinite(commissionPercent) ? commissionPercent : DEFAULT_COMMISSION_PERCENT));
  const safeSubtotal = Math.max(0, Math.round(subtotalFcfa));
  const safeShipping = Math.max(0, Math.round(shippingFeeFcfa));
  const commissionFcfa = Math.round((safeSubtotal * safeRate) / 100);
  const netVendorFcfa = Math.max(0, safeSubtotal + safeShipping - commissionFcfa);
  return {
    commissionRatePercent: safeRate,
    commissionFcfa,
    netVendorFcfa,
  };
}

export function computeReferralDiscountFcfa(
  subtotalFcfa: number,
  referredByCode?: string,
  hasCompletedFirstOrder?: boolean
): number {
  if (subtotalFcfa < REFERRAL_MIN_ORDER_SUBTOTAL_FCFA) return 0;
  if (!referredByCode || !referredByCode.trim().toUpperCase().startsWith('DROPP-')) return 0;
  if (hasCompletedFirstOrder) return 0;
  return Math.round((subtotalFcfa * REFERRAL_FIRST_ORDER_DISCOUNT_PERCENT) / 100);
}

export function canReducePostPrice(oldPriceFcfa: number, newPriceFcfa: number): boolean {
  if (!Number.isFinite(oldPriceFcfa) || !Number.isFinite(newPriceFcfa)) return false;
  const oldP = Math.round(oldPriceFcfa);
  const newP = Math.round(newPriceFcfa);
  return newP >= 500 && newP < oldP;
}

export function computeReducedTiers(
  tiers: Array<{ minQty: number; maxQty: number | null; unitPriceFcfa: number }> | undefined,
  oldPriceFcfa: number,
  newPriceFcfa: number
): Array<{ minQty: number; maxQty: number | null; unitPriceFcfa: number }> {
  if (!Array.isArray(tiers) || tiers.length === 0) return [];
  const safeOld = Math.max(500, Math.round(oldPriceFcfa));
  const safeNew = Math.max(500, Math.round(newPriceFcfa));
  if (safeNew >= safeOld) {
    return tiers.map((t) => ({ ...t }));
  }
  const ratio = safeNew / safeOld;
  const sorted = [...tiers].sort((a, b) => a.minQty - b.minQty);
  let prevPrice = Number.POSITIVE_INFINITY;
  return sorted.map((tier, idx) => {
    const oldTierPrice = Math.max(500, Math.round(Number(tier.unitPriceFcfa || safeOld)));
    const scaled =
      idx === 0 && oldTierPrice === safeOld
        ? safeNew
        : Math.max(500, Math.round(oldTierPrice * ratio));
    const capped = Math.min(oldTierPrice, scaled, prevPrice);
    const finalPrice = Math.max(500, capped);
    prevPrice = finalPrice;
    return {
      minQty: tier.minQty,
      maxQty: tier.maxQty ?? null,
      unitPriceFcfa: finalPrice,
    };
  });
}

export function isShopStoryActive(
  shop: Pick<ShopProfile, 'hasActiveStory' | 'storyPreviewText' | 'storyMediaUrl' | 'storyExpiresAt'> | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!shop?.hasActiveStory) return false;
  if (!shop.storyPreviewText && !shop.storyMediaUrl) return false;
  if (!shop.storyExpiresAt) return false;
  const expiresMs = Date.parse(shop.storyExpiresAt);
  return Number.isFinite(expiresMs) && expiresMs > nowMs;
}

export function isPostDeleted(
  post: Pick<FeedPost, 'deletedAt' | 'tombstoneUntil'> | null | undefined
): boolean {
  return Boolean(post?.deletedAt || post?.tombstoneUntil);
}

export function isPostInTombstoneWindow(
  post: Pick<FeedPost, 'deletedAt' | 'tombstoneUntil'> | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!post?.deletedAt) return false;
  if (post.tombstoneUntil) {
    const untilMs = Date.parse(post.tombstoneUntil);
    if (!Number.isNaN(untilMs)) {
      return nowMs <= untilMs;
    }
  }
  const deletedMs = Date.parse(post.deletedAt);
  if (Number.isNaN(deletedMs)) return true;
  return nowMs - deletedMs <= POST_TOMBSTONE_MS;
}

export function isPostPromoActive(
  post: Pick<FeedPost, 'promoPercent' | 'promoExpiresAt'> | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!post?.promoPercent || post.promoPercent <= 0) return false;
  if (!post.promoExpiresAt) return true;
  const expMs = Date.parse(post.promoExpiresAt);
  return Number.isFinite(expMs) && expMs > nowMs;
}

export function getEffectivePromoPercent(
  post: Pick<FeedPost, 'promoPercent' | 'promoExpiresAt'> | null | undefined,
  nowMs: number = Date.now()
): number {
  if (!isPostPromoActive(post, nowMs)) return 0;
  return Math.min(90, Math.max(0, Math.round(Number(post?.promoPercent || 0))));
}

export function applyPromoDiscountFcfa(unitPriceFcfa: number, promoPercent: number): number {
  const safePrice = Math.max(0, Math.round(unitPriceFcfa));
  if (safePrice === 0 || promoPercent <= 0) return safePrice;
  const pct = Math.min(90, Math.max(0, promoPercent));
  return Math.max(1, Math.round(safePrice * (1 - pct / 100)));
}

export function formatPromoCountdown(
  expiresAt: string | undefined,
  lang: LanguageCode = 'fr',
  nowMs: number = Date.now()
): string | null {
  if (!expiresAt) return null;
  const diffMs = Date.parse(expiresAt) - nowMs;
  if (!Number.isFinite(diffMs) || diffMs <= 0) {
    return lang === 'en' ? 'Expired' : 'Expirée';
  }
  const totalMin = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMin / (60 * 24));
  const hours = Math.floor((totalMin % (60 * 24)) / 60);
  const mins = totalMin % 60;
  if (days > 0) {
    return lang === 'en' ? `${days}d ${hours}h` : `${days}j ${hours}h`;
  }
  if (hours > 0) {
    return `${hours}h ${String(mins).padStart(2, '0')}m`;
  }
  return `${Math.max(1, mins)} min`;
}

export function isPostOrderable(
  post: Pick<FeedPost, 'status' | 'deletedAt' | 'tombstoneUntil' | 'isAvailable'> | null | undefined
): boolean {
  if (!post) return false;
  if (post.status !== 'published') return false;
  if (isPostDeleted(post)) return false;
  if (post.isAvailable === false) return false;
  return true;
}

export function computePostEffectiveUnitPrice(
  post: Pick<FeedPost, 'tiers' | 'priceFcfa' | 'samplePriceFcfa' | 'promoPercent' | 'promoExpiresAt'>,
  variantDeltaFcfa: number,
  combinedPostQty: number,
  isSample: boolean,
  nowMs: number = Date.now()
): number {
  if (isSample) {
    return Math.max(0, Math.round((post.samplePriceFcfa ?? post.priceFcfa) + variantDeltaFcfa));
  }
  const baseTieredPrice = getUnitPriceForQty(
    Array.isArray(post.tiers) ? post.tiers : [],
    Math.max(1, combinedPostQty),
    post.priceFcfa,
    variantDeltaFcfa
  );
  const promoPct = getEffectivePromoPercent(post, nowMs);
  return promoPct > 0 ? applyPromoDiscountFcfa(baseTieredPrice, promoPct) : baseTieredPrice;
}

export function recalculateCartPostTiers(
  items: LocalCartPreviewItem[],
  posts: FeedPost[],
  nowMs: number = Date.now()
): LocalCartPreviewItem[] {
  if (posts.length === 0 || items.length === 0) return items;
  const postMap = new Map<string, FeedPost>();
  for (const p of posts) {
    postMap.set(p.postId, p);
  }
  const qtyByPostId = new Map<string, number>();
  for (const item of items) {
    if (item.isSample || item.acceptedOfferId) continue;
    qtyByPostId.set(item.postId, (qtyByPostId.get(item.postId) || 0) + Math.max(0, item.qty));
  }
  return items.map((item) => {
    if (item.acceptedOfferId) return item;
    const post = postMap.get(item.postId);
    if (!post) return item;
    const variant = post.variants?.find((v) => v.id === item.variantId);
    const delta = variant?.priceDeltaFcfa || 0;
    const combinedQty = item.isSample ? 1 : qtyByPostId.get(item.postId) || item.qty;
    const unitPriceFcfa = computePostEffectiveUnitPrice(
      post,
      delta,
      combinedQty,
      Boolean(item.isSample),
      nowMs
    );
    return { ...item, unitPriceFcfa };
  });
}

/**
 * Tiered Cameroon shipping rules (weight-free):
 * - Retrait dépôt (warehouse pickup): 0 FCFA
 * - Free shipping from 150 000 FCFA subtotal per vendor
 * - Same city (Douala->Douala or Yaoundé->Yaoundé): 1 500 FCFA (< 50 000) or 2 000 FCFA (>= 50 000)
 * - Inter-city / other cities: 2 500 FCFA (< 50 000) or 3 500 FCFA (>= 50 000)
 */
export function calculateVendorShippingFcfa(
  subtotalFcfa: number,
  shopCity: string,
  deliveryCity: string,
  options?: {
    carrierId?: ShippingCarrierId;
  }
): number {
  if (subtotalFcfa <= 0) return 0;
  if (options?.carrierId === 'retrait_depot') return 0;
  if (subtotalFcfa >= 150000) return 0;

  const sameCity =
    shopCity.trim().toLowerCase() === deliveryCity.trim().toLowerCase();

  if (options?.carrierId === 'finexs' || options?.carrierId === 'danay' || options?.carrierId === 'touristique') {
    return sameCity ? 2000 : subtotalFcfa >= 50000 ? 3500 : 2500;
  }
  if (sameCity) {
    return subtotalFcfa >= 50000 ? 2000 : 1500;
  }
  return subtotalFcfa >= 50000 ? 3500 : 2500;
}

export function resolveOrderDeliveryMode(
  carrierId: ShippingCarrierId | string | undefined,
  shopCity: string,
  deliveryCity: string
): 'pickup' | 'intra_city' | 'inter_city' {
  if (carrierId === 'retrait_depot') return 'pickup';
  if (carrierId === 'finexs' || carrierId === 'danay' || carrierId === 'touristique') {
    return 'inter_city';
  }
  const sameCity = shopCity.trim().toLowerCase() === deliveryCity.trim().toLowerCase();
  return sameCity ? 'intra_city' : 'inter_city';
}

export function groupCartByVendor(
  items: LocalCartPreviewItem[],
  shops: ShopProfile[],
  deliveryCity: string,
  carrierMap?: Record<string, ShippingCarrierId>,
  posts?: FeedPost[],
  nowMs: number = Date.now()
): VendorCartGroup[] {
  const pricedItems = posts && posts.length > 0 ? recalculateCartPostTiers(items, posts, nowMs) : items;
  const map = new Map<string, LocalCartPreviewItem[]>();
  for (const item of pricedItems) {
    const list = map.get(item.shopId) || [];
    list.push(item);
    map.set(item.shopId, list);
  }

  const groups: VendorCartGroup[] = [];
  for (const [shopId, vendorItems] of map.entries()) {
    const shop = shops.find((s) => s.shopId === shopId);
    const shopCity = vendorItems[0]?.shopCity || shop?.city || 'Douala';
    const shopName = vendorItems[0]?.shopName || shop?.name || shopId;
    const subtotalFcfa = vendorItems.reduce(
      (sum, item) => sum + item.unitPriceFcfa * item.qty,
      0
    );
    const carrierId = carrierMap?.[shopId];
    const shippingFeeFcfa = calculateVendorShippingFcfa(
      subtotalFcfa,
      shopCity,
      deliveryCity,
      carrierId ? { carrierId } : undefined
    );
    groups.push({
      shopId,
      shopName,
      shopCity,
      items: vendorItems,
      subtotalFcfa,
      shippingFeeFcfa,
      carrierId,
      totalFcfa: subtotalFcfa + shippingFeeFcfa,
    });
  }
  return groups;
}

export interface CheckoutInput {
  idempotencyKey: string;
  processedKeys: string[];
  buyerId: string;
  buyerName: string;
  groups: VendorCartGroup[];
  paymentMethod: PaymentMethod;
  walletBalanceFcfa: number;
  simulateMobileSuccess: boolean;
  deliveryCity: string;
  deliveryNeighborhood: string;
  deliveryPhone: string;
  nowIso?: string;
}

export interface CheckoutResult {
  ok: boolean;
  reason?: 'duplicate_attempt' | 'empty_cart' | 'insufficient_wallet' | 'mobile_payment_failed' | 'invalid_address';
  newOrders: OrderRecord[];
  walletDeltaFcfa: number;
  escrowDeltaFcfa: number;
  globalOrderId?: string;
}

export function processMultiVendorCheckout(input: CheckoutInput): CheckoutResult {
  if (input.processedKeys.includes(input.idempotencyKey)) {
    return {
      ok: false,
      reason: 'duplicate_attempt',
      newOrders: [],
      walletDeltaFcfa: 0,
      escrowDeltaFcfa: 0,
    };
  }
  if (input.groups.length === 0) {
    return {
      ok: false,
      reason: 'empty_cart',
      newOrders: [],
      walletDeltaFcfa: 0,
      escrowDeltaFcfa: 0,
    };
  }
  if (
    !input.deliveryCity.trim() ||
    !input.deliveryNeighborhood.trim() ||
    input.deliveryPhone.trim().length < 8
  ) {
    return {
      ok: false,
      reason: 'invalid_address',
      newOrders: [],
      walletDeltaFcfa: 0,
      escrowDeltaFcfa: 0,
    };
  }

  const grandTotal = input.groups.reduce((s, g) => s + g.totalFcfa, 0);
  if (input.paymentMethod === 'wallet' && input.walletBalanceFcfa < grandTotal) {
    return {
      ok: false,
      reason: 'insufficient_wallet',
      newOrders: [],
      walletDeltaFcfa: 0,
      escrowDeltaFcfa: 0,
    };
  }

  const nowIso = input.nowIso || new Date().toISOString();
  const globalOrderId = `GLB-${Date.now().toString().slice(-6)}`;

  if (input.paymentMethod !== 'wallet' && !input.simulateMobileSuccess) {
    const failedOrders: OrderRecord[] = input.groups.map((g, idx) => ({
      orderId: `CMD-${Date.now().toString().slice(-5)}-${idx + 1}`,
      globalOrderId,
      buyerId: input.buyerId,
      buyerName: input.buyerName,
      shopId: g.shopId,
      shopName: g.shopName,
      items: g.items,
      subtotalFcfa: g.subtotalFcfa,
      shippingFeeFcfa: g.shippingFeeFcfa,
      totalFcfa: g.totalFcfa,
      paymentMethod: input.paymentMethod,
      isSimulatedPayment: true,
      escrowStatus: 'held',
      status: 'awaiting_payment',
      deliveryCity: input.deliveryCity.trim(),
      deliveryNeighborhood: input.deliveryNeighborhood.trim(),
      deliveryPhone: input.deliveryPhone.trim(),
      createdAt: nowIso,
      idempotencyKey: input.idempotencyKey,
    }));
    return {
      ok: false,
      reason: 'mobile_payment_failed',
      newOrders: failedOrders,
      walletDeltaFcfa: 0,
      escrowDeltaFcfa: 0,
      globalOrderId,
    };
  }

  const newOrders: OrderRecord[] = input.groups.map((g, idx) => ({
    orderId: `CMD-${Date.now().toString().slice(-5)}-${idx + 1}`,
    globalOrderId,
    buyerId: input.buyerId,
    buyerName: input.buyerName,
    shopId: g.shopId,
    shopName: g.shopName,
    items: g.items,
    subtotalFcfa: g.subtotalFcfa,
    shippingFeeFcfa: g.shippingFeeFcfa,
    totalFcfa: g.totalFcfa,
    paymentMethod: input.paymentMethod,
    isSimulatedPayment: true,
    escrowStatus: 'held',
    status: 'pending',
    deliveryCity: input.deliveryCity.trim(),
    deliveryNeighborhood: input.deliveryNeighborhood.trim(),
    deliveryPhone: input.deliveryPhone.trim(),
    createdAt: nowIso,
    idempotencyKey: input.idempotencyKey,
  }));

  return {
    ok: true,
    newOrders,
    walletDeltaFcfa: input.paymentMethod === 'wallet' ? -grandTotal : 0,
    escrowDeltaFcfa: grandTotal,
    globalOrderId,
  };
}

export function canBuyerCancelOrder(order: OrderRecord, posts?: FeedPost[]): boolean {
  if (order.status !== 'pending' && order.status !== 'awaiting_payment') return false;
  if (posts && posts.length > 0) {
    const hasDeletedPost = order.items.some((item) => {
      const p = posts.find((post) => post.postId === item.postId);
      return p ? isPostDeleted(p) : false;
    });
    if (hasDeletedPost) return false;
  }
  return true;
}

export function canBuyerDisputeOrder(
  order: OrderRecord,
  nowMs: number = Date.now()
): boolean {
  if (order.status !== 'delivered' || order.escrowStatus !== 'held') return false;
  if (!order.deliveredAt) return true;
  const deliveredMs = new Date(order.deliveredAt).getTime();
  if (Number.isNaN(deliveredMs)) return true;
  return nowMs - deliveredMs <= DISPUTE_WINDOW_MS;
}

export function resolveEscrowOnDispute(
  dispute: DisputeRecord,
  decision: 'resolved_buyer' | 'resolved_vendor' | 'resolved_partial',
  splitBuyerPercent: number = 50
): {
  escrowStatus: 'refunded' | 'released';
  orderStatus: 'cancelled' | 'delivered';
  buyerWalletCreditFcfa: number;
  vendorGrossReleaseFcfa: number;
  escrowReleaseFcfa: number;
} {
  if (decision === 'resolved_buyer') {
    return {
      escrowStatus: 'refunded',
      orderStatus: 'cancelled',
      buyerWalletCreditFcfa: dispute.amountHeldFcfa,
      vendorGrossReleaseFcfa: 0,
      escrowReleaseFcfa: dispute.amountHeldFcfa,
    };
  }
  if (decision === 'resolved_partial') {
    const safePct = Math.max(1, Math.min(99, Math.round(splitBuyerPercent)));
    const buyerRefund = Math.round((dispute.amountHeldFcfa * safePct) / 100);
    const vendorGross = Math.max(0, dispute.amountHeldFcfa - buyerRefund);
    return {
      escrowStatus: 'released',
      orderStatus: 'delivered',
      buyerWalletCreditFcfa: buyerRefund,
      vendorGrossReleaseFcfa: vendorGross,
      escrowReleaseFcfa: dispute.amountHeldFcfa,
    };
  }
  return {
    escrowStatus: 'released',
    orderStatus: 'delivered',
    buyerWalletCreditFcfa: 0,
    vendorGrossReleaseFcfa: dispute.amountHeldFcfa,
    escrowReleaseFcfa: dispute.amountHeldFcfa,
  };
}

export function qualifiesForReferralReward(params: {
  referredByCode?: string;
  hasCompletedFirstOrder?: boolean;
  orderStatus: OrderRecord['status'];
  subtotalFcfa?: number;
}): boolean {
  const subtotalOk =
    params.subtotalFcfa === undefined || params.subtotalFcfa >= REFERRAL_MIN_ORDER_SUBTOTAL_FCFA;
  return (
    Boolean(params.referredByCode && params.referredByCode.startsWith('DROPP-')) &&
    !params.hasCompletedFirstOrder &&
    params.orderStatus === 'delivered' &&
    subtotalOk
  );
}

export function getOrderTimelineStepIndex(
  order: Pick<
    OrderRecord,
    | 'status'
    | 'escrowStatus'
    | 'confirmedAt'
    | 'shippedAt'
    | 'arrivedAtAgencyAt'
    | 'proofValidatedAt'
    | 'buyerReceivedAt'
    | 'deliveredAt'
    | 'escrowReleasedAt'
  >
): number {
  if (order.status === 'cancelled') return -1;
  if (order.escrowStatus === 'released' || Boolean(order.escrowReleasedAt)) return 5;
  if (Boolean(order.buyerReceivedAt) || Boolean(order.proofValidatedAt)) return 4;
  if (Boolean(order.arrivedAtAgencyAt) || order.status === 'delivered') return 3;
  if (Boolean(order.shippedAt) || order.status === 'delivering') return 2;
  if (Boolean(order.confirmedAt) || order.status === 'confirmed') return 1;
  if (order.status === 'awaiting_payment') return -1;
  return 0;
}

export function isOrderEligibleForAutoEscrow(
  order: Pick<
    OrderRecord,
    | 'status'
    | 'escrowStatus'
    | 'disputeId'
    | 'proofValidatedAt'
    | 'arrivedAtAgencyAt'
    | 'waybillNumber'
    | 'sealCode'
  >,
  autoEscrowHours: number = 48,
  nowMs: number = Date.now()
): boolean {
  if (order.escrowStatus !== 'held') return false;
  if (order.status === 'cancelled' || order.status === 'awaiting_payment') return false;
  if (order.disputeId) return false;

  const proofIso =
    order.proofValidatedAt ||
    (order.arrivedAtAgencyAt && (order.waybillNumber || order.sealCode) ? order.arrivedAtAgencyAt : undefined);
  if (!proofIso) return false;
  const proofMs = Date.parse(proofIso);
  if (!Number.isFinite(proofMs)) return false;
  const thresholdMs = Math.max(12, autoEscrowHours) * 60 * 60 * 1000;
  return nowMs - proofMs >= thresholdMs;
}

export interface MarketFilterParams {
  query: string;
  category: 'ALL' | MarketplaceCategory;
  city: 'ALL' | 'Douala' | 'Yaoundé';
  neighborhood: string;
  certifiedOnly: boolean;
  sampleOnly?: boolean;
  containerArrivalOnly?: boolean;
  minPriceFcfa: number | null;
  maxPriceFcfa: number | null;
  maxMoq: number | null;
  minRating: number;
  sortBy: MarketSortOption;
  likedIds: string[];
  recentlyViewedIds: string[];
}

export function filterAndSortMarketPosts(
  posts: FeedPost[],
  params: MarketFilterParams
): FeedPost[] {
  const q = params.query.trim().toLowerCase();
  const likedCategories = new Set(
    posts
      .filter((p) => params.likedIds.includes(p.postId) || params.recentlyViewedIds.includes(p.postId))
      .map((p) => p.category)
  );

  const filtered = posts.filter((p) => {
    if (p.status !== 'published') return false;
    if (isPostDeleted(p)) return false;
    if (params.category !== 'ALL' && p.category !== params.category) return false;
    if (params.city !== 'ALL' && p.city !== params.city) return false;
    if (
      params.neighborhood !== 'ALL' &&
      !p.neighborhood.toLowerCase().includes(params.neighborhood.toLowerCase())
    ) {
      return false;
    }
    if (params.certifiedOnly && !p.shopCertified) return false;
    if (params.sampleOnly && !p.samplePriceFcfa && !p.hasSample) return false;
    if (params.containerArrivalOnly && !p.isContainerArrival) return false;
    if (params.minPriceFcfa !== null && p.priceFcfa < params.minPriceFcfa) return false;
    if (params.maxPriceFcfa !== null && p.priceFcfa > params.maxPriceFcfa) return false;
    if (params.maxMoq !== null && p.moq > params.maxMoq) return false;
    if (params.minRating > 0 && p.rating < params.minRating) return false;
    if (
      q &&
      !p.title.toLowerCase().includes(q) &&
      !p.description.toLowerCase().includes(q) &&
      !p.shopName.toLowerCase().includes(q) &&
      !p.city.toLowerCase().includes(q) &&
      !p.neighborhood.toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    if (params.sortBy === 'price_asc') return a.priceFcfa - b.priceFcfa;
    if (params.sortBy === 'price_desc') return b.priceFcfa - a.priceFcfa;
    if (params.sortBy === 'rating_desc') return b.rating - a.rating || b.likesCount - a.likesCount;
    if (params.sortBy === 'moq_asc') return a.moq - b.moq || a.priceFcfa - b.priceFcfa;
    if (params.sortBy === 'popular') return b.likesCount - a.likesCount;

    const scoreA =
      (likedCategories.has(a.category) ? 2000 : 0) +
      (a.shopCertified ? 600 : 0) +
      a.likesCount;
    const scoreB =
      (likedCategories.has(b.category) ? 2000 : 0) +
      (b.shopCertified ? 600 : 0) +
      b.likesCount;
    return scoreB - scoreA;
  });

  return sorted;
}
