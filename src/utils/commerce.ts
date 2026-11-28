import type {
  DisputeRecord,
  FeedPost,
  LocalCartPreviewItem,
  MarketplaceCategory,
  MarketSortOption,
  OrderRecord,
  PaymentMethod,
  ShippingCarrierId,
  ShopProfile,
  VendorCartGroup,
} from '../types/dropp';

export const REFERRAL_BONUS_FCFA = 5000;
export const REFERRAL_FIRST_ORDER_DISCOUNT_PERCENT = 5;
export const DEFAULT_COMMISSION_PERCENT = 5;
export const DISPUTE_WINDOW_MS = 24 * 60 * 60 * 1000;
export const POST_TOMBSTONE_MS = 14 * 24 * 60 * 60 * 1000;
export const MAX_COMPARATOR_ITEMS = 3;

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
  if (subtotalFcfa <= 0) return 0;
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

/**
 * Tiered Cameroon shipping rules with optional carrier & weight support:
 * - Retrait dépôt (warehouse pickup): 0 FCFA
 * - Free shipping from 150 000 FCFA subtotal per vendor (standard carrier/courier)
 * - Same city (Douala->Douala or Yaounde->Yaounde): 1 500 FCFA (< 50 000) or 2 000 FCFA (>= 50 000)
 * - Inter-city / other cities: 2 500 FCFA (< 50 000) or 3 500 FCFA (>= 50 000)
 * - Weight surcharge (+500 FCFA per 15 kg block above 15 kg) when weightKg is supplied
 */
export function calculateVendorShippingFcfa(
  subtotalFcfa: number,
  shopCity: string,
  deliveryCity: string,
  options?: {
    carrierId?: ShippingCarrierId;
    weightKg?: number;
  }
): number {
  if (subtotalFcfa <= 0) return 0;
  if (options?.carrierId === 'retrait_depot') return 0;

  const weightKg = Math.max(0, Number(options?.weightKg || 0));
  const weightSurcharge = weightKg > 15 ? Math.ceil((weightKg - 15) / 15) * 500 : 0;

  if (subtotalFcfa >= 150000 && weightSurcharge === 0) return 0;

  const sameCity =
    shopCity.trim().toLowerCase() === deliveryCity.trim().toLowerCase();

  let baseFee: number;
  if (options?.carrierId === 'finexs' || options?.carrierId === 'danay' || options?.carrierId === 'touristique') {
    baseFee = sameCity ? 2000 : subtotalFcfa >= 50000 ? 3500 : 2500;
  } else if (sameCity) {
    baseFee = subtotalFcfa >= 50000 ? 2000 : 1500;
  } else {
    baseFee = subtotalFcfa >= 50000 ? 3500 : 2500;
  }

  return (subtotalFcfa >= 150000 ? 0 : baseFee) + weightSurcharge;
}

export function groupCartByVendor(
  items: LocalCartPreviewItem[],
  shops: ShopProfile[],
  deliveryCity: string,
  carrierMap?: Record<string, ShippingCarrierId>
): VendorCartGroup[] {
  const map = new Map<string, LocalCartPreviewItem[]>();
  for (const item of items) {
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
    const totalWeightKg = vendorItems.reduce(
      (sum, item) => sum + (item.weightKg || 0) * item.qty,
      0
    );
    const carrierId = carrierMap?.[shopId];
    const shippingFeeFcfa = calculateVendorShippingFcfa(
      subtotalFcfa,
      shopCity,
      deliveryCity,
      carrierId || totalWeightKg > 0 ? { carrierId, weightKg: totalWeightKg } : undefined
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

export function canBuyerCancelOrder(order: OrderRecord): boolean {
  return order.status === 'pending' || order.status === 'awaiting_payment';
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
}): boolean {
  return (
    Boolean(params.referredByCode && params.referredByCode.startsWith('DROPP-')) &&
    !params.hasCompletedFirstOrder &&
    params.orderStatus === 'delivered'
  );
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
