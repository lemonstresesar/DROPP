import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  MapPin,
  Minus,
  Phone,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import type { DroppDictionary } from '../i18n/translations';
import type {
  FeedPost,
  LocalCartPreviewItem,
  PaymentMethod,
  ShippingCarrierId,
  ShopProfile,
  UserSession,
} from '../types/dropp';
import { formatFcfa } from '../utils/formatters';
import {
  computeReferralDiscountFcfa,
  groupCartByVendor,
  isPostDeleted,
  isPostInTombstoneWindow,
  isPostOrderable,
} from '../utils/commerce';
import { canBuy } from '../utils/permissions';

const CARRIER_OPTIONS: Array<{ id: ShippingCarrierId; label: string }> = [
  { id: 'coursier', label: 'Coursier express (24h)' },
  { id: 'finexs', label: 'Finexs Voyages' },
  { id: 'danay', label: 'Danay Express' },
  { id: 'touristique', label: 'Touristique Express' },
  { id: 'retrait_depot', label: 'Retrait dépôt (0 FCFA)' },
];

interface CartCheckoutDrawerProps {
  t: DroppDictionary;
  cartItems: LocalCartPreviewItem[];
  shops: ShopProfile[];
  posts?: FeedPost[];
  session: UserSession | null;
  paymentMode?: 'sandbox' | 'live';
  isOnline: boolean;
  onRequireAuth: () => void;
  onUpdateQty: (postId: string, variantId: string, nextQty: number) => void;
  onCheckout: (params: {
    idempotencyKey: string;
    paymentMethod: PaymentMethod;
    simulateMobileSuccess: boolean;
    deliveryCity: string;
    deliveryNeighborhood: string;
    deliveryPhone: string;
    carrierMap?: Record<string, ShippingCarrierId>;
  }) => Promise<{ ok: boolean; awaitingPayment?: boolean; reason?: string; globalOrderId?: string }>;
  onInitiateMoMoGateway?: (payload: {
    method: 'mtn_momo' | 'orange_money';
    phone: string;
    amountFcfa?: number;
    orderRef?: string;
    purpose?: 'order' | 'wallet_deposit' | 'premium';
  }) => Promise<{
    ok: boolean;
    mode?: 'live' | 'sandbox';
    provider?: string;
    transactionId?: string;
    paymentUrl?: string;
    ussdPrompt?: string;
    message?: string;
    error?: string;
  }>;
  onViewOrders: () => void;
  onClose: () => void;
}

export const CartCheckoutDrawer: React.FC<CartCheckoutDrawerProps> = ({
  t,
  cartItems,
  shops,
  posts = [],
  session,
  paymentMode = 'sandbox',
  isOnline,
  onRequireAuth,
  onUpdateQty,
  onCheckout,
  onInitiateMoMoGateway,
  onViewOrders,
  onClose,
}) => {
  const defaultHub = session?.deliveryHubs?.find((h) => h.isDefault) || session?.deliveryHubs?.[0];
  const defaultMoMo = session?.savedMoMoAccounts?.[0];

  const [deliveryCity, setDeliveryCity] = useState(defaultHub?.city || session?.city || 'Douala');
  const [deliveryNeighborhood, setDeliveryNeighborhood] = useState(
    defaultHub?.neighborhood || session?.neighborhood || 'Akwa'
  );
  const [deliveryPhone, setDeliveryPhone] = useState(defaultMoMo?.phone || '');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    defaultMoMo?.provider || 'mtn_momo'
  );
  const [carrierMap, setCarrierMap] = useState<Record<string, ShippingCarrierId>>({});
  const [simulateSuccess, setSimulateSuccess] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [gatewayHint, setGatewayHint] = useState<{
    ussdPrompt?: string;
    paymentUrl?: string;
    message?: string;
  } | null>(null);
  const [livePending, setLivePending] = useState(false);
  const [checkoutDone, setCheckoutDone] = useState(false);
  const [attemptSeed, setAttemptSeed] = useState(() => `chk-${Date.now()}`);

  const groups = useMemo(
    () => groupCartByVendor(cartItems, shops, deliveryCity, carrierMap, posts),
    [cartItems, shops, deliveryCity, carrierMap, posts]
  );

  const itemValidation = useMemo(() => {
    const qtyByPostId = new Map<string, number>();
    for (const item of cartItems) {
      if (item.isSample || item.acceptedOfferId) continue;
      qtyByPostId.set(item.postId, (qtyByPostId.get(item.postId) || 0) + Math.max(0, item.qty));
    }
    let hasBlockedItems = false;
    let hasBelowMoq = false;
    const statusByKey = new Map<
      string,
      { deleted: boolean; unavailable: boolean; belowMoq: boolean; minMoq: number }
    >();
    for (const item of cartItems) {
      const key = `${item.postId}-${item.variantId}`;
      if (item.acceptedOfferId) {
        statusByKey.set(key, { deleted: false, unavailable: false, belowMoq: false, minMoq: 1 });
        continue;
      }
      const post = posts.find((p) => p.postId === item.postId);
      const deleted = Boolean(post && (isPostDeleted(post) || isPostInTombstoneWindow(post)));
      const unavailable = Boolean(post && !deleted && !isPostOrderable(post));
      if (deleted || unavailable) hasBlockedItems = true;
      const minMoq = item.isSample ? 1 : Math.max(1, item.moq || post?.moq || 1);
      const combinedQty = item.isSample ? item.qty : qtyByPostId.get(item.postId) || item.qty;
      const belowMoq = !item.isSample && combinedQty < minMoq;
      if (belowMoq) hasBelowMoq = true;
      statusByKey.set(key, { deleted, unavailable, belowMoq, minMoq });
    }
    return { hasBlockedItems, hasBelowMoq, statusByKey };
  }, [cartItems, posts]);

  const subtotalSum = useMemo(
    () => groups.reduce((sum, g) => sum + g.subtotalFcfa, 0),
    [groups]
  );
  const shippingSum = useMemo(
    () => groups.reduce((sum, g) => sum + g.shippingFeeFcfa, 0),
    [groups]
  );
  const referralDiscountFcfa = useMemo(
    () =>
      computeReferralDiscountFcfa(
        subtotalSum,
        session?.referredByCode,
        session?.hasCompletedFirstOrder
      ),
    [subtotalSum, session?.referredByCode, session?.hasCompletedFirstOrder]
  );
  const grandTotal = Math.max(0, subtotalSum + shippingSum - referralDiscountFcfa);

  const handlePay = async () => {
    setErrorMsg('');
    setGatewayHint(null);
    if (!isOnline) {
      setErrorMsg(t.network.offlineOrderBlocked);
      return;
    }
    if (!session) {
      onRequireAuth();
      return;
    }
    if (!canBuy(session)) {
      setErrorMsg(t.errors.suspendedBlocked);
      return;
    }
    if (itemValidation.hasBlockedItems) {
      setErrorMsg('Retirez les produits supprimés ou indisponibles avant de commander.');
      return;
    }
    if (itemValidation.hasBelowMoq) {
      setErrorMsg('Certains lots sont en dessous de la quantité minimale (MOQ).');
      return;
    }
    if (isProcessing) return;

    setIsProcessing(true);
    try {
      const effectiveSim = paymentMode === 'live' ? false : simulateSuccess;
      const result = await onCheckout({
        idempotencyKey: attemptSeed,
        paymentMethod,
        simulateMobileSuccess: effectiveSim,
        deliveryCity,
        deliveryNeighborhood,
        deliveryPhone,
        carrierMap,
      });
      if (result.ok) {
        if (paymentMode === 'live' && paymentMethod !== 'wallet' && result.awaitingPayment && onInitiateMoMoGateway) {
          const gw = await onInitiateMoMoGateway({
            purpose: 'order',
            method: paymentMethod,
            phone: deliveryPhone.trim(),
            amountFcfa: grandTotal,
            orderRef: result.globalOrderId || attemptSeed,
          });
          if (!gw.ok) {
            setErrorMsg(gw.error || t.cart.errMobileFailed);
            return;
          }
          setGatewayHint({
            ussdPrompt: gw.ussdPrompt,
            paymentUrl: gw.paymentUrl,
            message: gw.message,
          });
          setLivePending(true);
          setCheckoutDone(true);
          return;
        }
        if (paymentMode === 'sandbox' && paymentMethod !== 'wallet' && effectiveSim && onInitiateMoMoGateway) {
          const gw = await onInitiateMoMoGateway({
            purpose: 'order',
            method: paymentMethod,
            phone: deliveryPhone.trim(),
            amountFcfa: grandTotal,
            orderRef: result.globalOrderId || attemptSeed,
          });
          if (gw.ok && (gw.ussdPrompt || gw.paymentUrl || gw.message)) {
            setGatewayHint({
              ussdPrompt: gw.ussdPrompt,
              paymentUrl: gw.paymentUrl,
              message: gw.message,
            });
          }
        }
        setLivePending(false);
        setCheckoutDone(true);
      } else {
        setAttemptSeed(`chk-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`);
        if (result.reason === 'insufficient_wallet') {
          setErrorMsg(t.cart.errInsufficientWallet);
        } else if (result.reason === 'mobile_payment_failed') {
          setErrorMsg(t.cart.errMobileFailed);
        } else if (result.reason === 'invalid_address') {
          setErrorMsg(t.cart.errInvalidAddress);
        } else if (result.reason === 'email_unverified') {
          setErrorMsg(t.errors.emailUnverified);
        } else {
          setErrorMsg(t.errors.writeFailed);
        }
      }
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex justify-end"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t.cart.title}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-[var(--dropp-elevated)] border-l border-[var(--dropp-border)] h-full flex flex-col shadow-2xl"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--dropp-border)]">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-5 h-5 text-[var(--dropp-accent)]" aria-hidden="true" />
            <h2 className="text-base font-bold text-[var(--dropp-text)]">{t.cart.title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.actions.close}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-[var(--dropp-muted)] hover:text-[var(--dropp-text)] hover:bg-[var(--dropp-surface-alt)]"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {paymentMode === 'sandbox' && (
            <div className="p-2.5 rounded-xl bg-[#F5A524]/15 border border-[#F5A524]/40 text-xs font-semibold text-[#9A5B00] dark:text-[#FCD34D]">
              {t.cart.testModeBanner}
            </div>
          )}

          {checkoutDone ? (
            <div className="py-10 text-center space-y-4">
              <CheckCircle2 className="w-12 h-12 text-[var(--dropp-accent)] mx-auto" aria-hidden="true" />
              <h3 className="text-lg font-bold text-[var(--dropp-text)]">
                {livePending ? t.cart.livePaymentPendingTitle : t.cart.successTitle}
              </h3>
              <p className="text-xs text-[var(--dropp-muted)] max-w-sm mx-auto leading-relaxed">
                {livePending ? t.cart.livePaymentPendingDesc : t.cart.successDesc}
              </p>
              {gatewayHint && (gatewayHint.ussdPrompt || gatewayHint.message || gatewayHint.paymentUrl) && (
                <div className="p-3 rounded-xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] text-xs text-left max-w-sm mx-auto space-y-2">
                  {gatewayHint.message && (
                    <p className="font-semibold text-[var(--dropp-text)]">{gatewayHint.message}</p>
                  )}
                  {gatewayHint.ussdPrompt && (
                    <p className="text-[var(--dropp-accent)] font-mono">{gatewayHint.ussdPrompt}</p>
                  )}
                  {gatewayHint.paymentUrl && (
                    <a
                      href={gatewayHint.paymentUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-[40px] px-4 rounded-xl bg-[var(--dropp-cta-bg)] text-white font-bold items-center justify-center"
                    >
                      {t.cart.openPaymentLink}
                    </a>
                  )}
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onViewOrders();
                }}
                className="min-h-[44px] px-6 rounded-xl bg-[var(--dropp-cta-bg)] hover:bg-[var(--dropp-cta-hover)] text-white text-sm font-bold"
              >
                {t.cart.viewOrdersBtn}
              </button>
            </div>
          ) : groups.length === 0 ? (
            <div className="py-16 text-center space-y-2">
              <p className="text-base font-semibold text-[var(--dropp-text)]">{t.cart.emptyTitle}</p>
              <p className="text-xs text-[var(--dropp-muted)]">{t.cart.emptyDesc}</p>
            </div>
          ) : (
            <>
              {/* Grouped per vendor */}
              <div className="space-y-4">
                {groups.map((group) => (
                  <div
                    key={group.shopId}
                    className="rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between border-b border-[var(--dropp-border)] pb-2.5">
                      <div className="text-sm font-bold text-[var(--dropp-text)]">{group.shopName}</div>
                      <span className="text-xs text-[var(--dropp-muted)]">{group.shopCity}</span>
                    </div>

                    <div className="space-y-3">
                      {group.items.map((item) => {
                        const itemState = itemValidation.statusByKey.get(`${item.postId}-${item.variantId}`);
                        return (
                        <div key={`${item.postId}-${item.variantId}`} className="flex gap-3">
                          <img
                            src={item.posterUrl}
                            alt={item.title}
                            referrerPolicy="no-referrer"
                            className="w-14 h-16 rounded-xl object-cover bg-black shrink-0"
                          />
                          <div className="flex-1 min-w-0">
                            <div className="text-xs font-semibold text-[var(--dropp-text)] line-clamp-1">
                              {item.title}
                            </div>
                            <div className="text-[11px] text-[var(--dropp-muted)] mt-0.5 flex flex-wrap items-center gap-1.5">
                              <span>{item.variantLabel}</span>
                              {itemState?.deleted && (
                                <span className="px-1.5 py-0.5 rounded bg-[#E5484D]/15 text-[#FCA5A5] font-semibold text-[10px]">
                                  {t.vendor.deletedTombstone}
                                </span>
                              )}
                              {itemState?.unavailable && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-400 font-semibold text-[10px]">
                                  {t.vendor.unavailableBadge}
                                </span>
                              )}
                              {itemState?.belowMoq && !itemState.deleted && !itemState.unavailable && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-400 font-semibold text-[10px]">
                                  MOQ min {itemState.minMoq}
                                </span>
                              )}
                            </div>
                            <div className="mt-2 flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-[var(--dropp-accent)] tabular-nums">
                                {formatFcfa(item.unitPriceFcfa * item.qty)}
                              </span>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  aria-label="-"
                                  onClick={() =>
                                    onUpdateQty(item.postId, item.variantId, item.qty - 1)
                                  }
                                  className="w-8 h-8 rounded-lg bg-[var(--dropp-surface-alt)] border border-[var(--dropp-border)] text-[var(--dropp-text)] flex items-center justify-center"
                                >
                                  <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                                <span className="w-7 text-center text-xs font-bold tabular-nums text-[var(--dropp-text)]">
                                  {item.qty}
                                </span>
                                <button
                                  type="button"
                                  aria-label="+"
                                  onClick={() =>
                                    onUpdateQty(item.postId, item.variantId, item.qty + 1)
                                  }
                                  className="w-8 h-8 rounded-lg bg-[var(--dropp-surface-alt)] border border-[var(--dropp-border)] text-[var(--dropp-text)] flex items-center justify-center"
                                >
                                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  aria-label={t.cart.removeItem}
                                  onClick={() => onUpdateQty(item.postId, item.variantId, 0)}
                                  className="w-8 h-8 rounded-lg text-[var(--dropp-muted)] hover:text-[#E5484D] flex items-center justify-center"
                                >
                                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                        );
                      })}
                    </div>

                    {/* Carrier choice per vendor */}
                    <div className="border-t border-[var(--dropp-border)] pt-2.5 space-y-2">
                      <label className="flex items-center justify-between gap-2 text-xs">
                        <span className="inline-flex items-center gap-1.5 text-[var(--dropp-muted)]">
                          <Truck className="w-3.5 h-3.5 text-[var(--dropp-accent)]" aria-hidden="true" />
                          <span>Transporteur</span>
                        </span>
                        <select
                          aria-label={`Transporteur ${group.shopName}`}
                          value={carrierMap[group.shopId] || 'coursier'}
                          onChange={(e) =>
                            setCarrierMap((prev) => ({
                              ...prev,
                              [group.shopId]: e.target.value as ShippingCarrierId,
                            }))
                          }
                          className="min-h-[34px] px-2.5 rounded-lg bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                        >
                          {CARRIER_OPTIONS.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <div className="border-t border-[var(--dropp-border)] pt-2.5 space-y-1 text-xs">
                      <div className="flex justify-between text-[var(--dropp-muted)]">
                        <span>{t.cart.vendorSubtotal}</span>
                        <span className="tabular-nums text-[var(--dropp-text)]">
                          {formatFcfa(group.subtotalFcfa)}
                        </span>
                      </div>
                      <div className="flex justify-between text-[var(--dropp-muted)]">
                        <span>{t.cart.shippingLabel}</span>
                        <span className="tabular-nums text-[var(--dropp-text)]">
                          {group.shippingFeeFcfa === 0 ? '0 FCFA' : formatFcfa(group.shippingFeeFcfa)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <p className="text-[11px] text-[var(--dropp-muted)]">{t.cart.freeShippingNote}</p>

              {/* Delivery Address + Saved Hubs Quick-Picks */}
              <div className="space-y-3 border-t border-[var(--dropp-border)] pt-4">
                <h3 className="text-xs font-semibold text-[var(--dropp-text)]">{t.cart.deliverySection}</h3>
                {session?.deliveryHubs && session.deliveryHubs.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {session.deliveryHubs.map((hub) => (
                      <button
                        key={hub.id}
                        type="button"
                        onClick={() => {
                          setDeliveryCity(hub.city);
                          setDeliveryNeighborhood(hub.neighborhood);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[var(--dropp-surface)] border border-[var(--dropp-border)] hover:border-[var(--dropp-accent)] text-[11px] font-medium text-[var(--dropp-text)] inline-flex items-center gap-1"
                      >
                        <MapPin className="w-3 h-3 text-[var(--dropp-accent)]" aria-hidden="true" />
                        <span>{hub.label} ({hub.city})</span>
                      </button>
                    ))}
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2.5">
                  <select
                    aria-label={t.auth.cityLabel}
                    value={deliveryCity}
                    onChange={(e) => setDeliveryCity(e.target.value)}
                    className="min-h-[44px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                  >
                    <option value="Douala">Douala</option>
                    <option value="Yaoundé">Yaoundé</option>
                    <option value="Bafoussam">Bafoussam</option>
                    <option value="Garoua">Garoua</option>
                    <option value="Buea">Buea</option>
                  </select>
                  <input
                    type="text"
                    value={deliveryNeighborhood}
                    onChange={(e) => setDeliveryNeighborhood(e.target.value)}
                    placeholder={t.cart.neighborhoodLabel}
                    aria-label={t.cart.neighborhoodLabel}
                    className="min-h-[44px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)] placeholder:text-[var(--dropp-muted)]"
                  />
                </div>
                {session?.savedMoMoAccounts && session.savedMoMoAccounts.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {session.savedMoMoAccounts.map((acc) => (
                      <button
                        key={acc.id}
                        type="button"
                        onClick={() => {
                          setPaymentMethod(acc.provider);
                          setDeliveryPhone(acc.phone);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[var(--dropp-surface)] border border-[var(--dropp-border)] hover:border-[var(--dropp-accent)] text-[11px] font-medium text-[var(--dropp-text)] inline-flex items-center gap-1"
                      >
                        <Phone className="w-3 h-3 text-[var(--dropp-accent)]" aria-hidden="true" />
                        <span>
                          {acc.provider === 'orange_money' ? 'OM' : 'MoMo'} · {acc.phone}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
                <input
                  type="tel"
                  value={deliveryPhone}
                  onChange={(e) => setDeliveryPhone(e.target.value)}
                  placeholder={t.cart.phoneLabel}
                  aria-label={t.cart.phoneLabel}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)] placeholder:text-[var(--dropp-muted)]"
                />
              </div>

              {/* Payment Method + Simulation Toggle */}
              <div className="space-y-3 border-t border-[var(--dropp-border)] pt-4">
                <h3 className="text-xs font-semibold text-[var(--dropp-text)]">
                  {t.cart.paymentMethodLabel}
                </h3>
                <div className="grid grid-cols-1 gap-2">
                  {(
                    [
                      {
                        id: 'mtn_momo' as const,
                        label: t.cart.methodMtn,
                      },
                      {
                        id: 'orange_money' as const,
                        label: t.cart.methodOrange,
                      },
                      {
                        id: 'wallet' as const,
                        label: `${t.cart.methodWallet} (${formatFcfa(session?.walletBalanceFcfa || 0)})`,
                      },
                    ]
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setPaymentMethod(m.id)}
                      className={`min-h-[44px] px-3.5 rounded-xl border text-left text-xs font-semibold flex items-center justify-between ${
                        paymentMethod === m.id
                          ? 'border-[var(--dropp-accent)] bg-[var(--dropp-accent)]/12 text-[var(--dropp-text)]'
                          : 'border-[var(--dropp-border)] bg-[var(--dropp-surface)] text-[var(--dropp-muted)]'
                      }`}
                    >
                      <span>{m.label}</span>
                    </button>
                  ))}
                </div>

                {paymentMethod !== 'wallet' && paymentMode === 'sandbox' && (
                  <div className="p-3 rounded-xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] space-y-2">
                    <div className="text-[11px] font-medium text-[var(--dropp-muted)]">
                      {t.cart.simulatedOutcomeLabel}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setSimulateSuccess(true)}
                        className={`min-h-[38px] rounded-lg text-xs font-bold ${
                          simulateSuccess
                            ? 'bg-[var(--dropp-cta-bg)] text-white'
                            : 'bg-[var(--dropp-surface-alt)] text-[var(--dropp-muted)]'
                        }`}
                      >
                        {t.cart.simulateSuccess}
                      </button>
                      <button
                        type="button"
                        onClick={() => setSimulateSuccess(false)}
                        className={`min-h-[38px] rounded-lg text-xs font-bold ${
                          !simulateSuccess
                            ? 'bg-[#E5484D] text-white'
                            : 'bg-[var(--dropp-surface-alt)] text-[var(--dropp-muted)]'
                        }`}
                      >
                        {t.cart.simulateFailure}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {errorMsg && (
                <div className="p-3 rounded-xl bg-[#E5484D]/12 border border-[#E5484D]/40 text-xs text-[#B42328] dark:text-[#FCA5A5] flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{errorMsg}</span>
                </div>
              )}
            </>
          )}
        </div>

        {groups.length > 0 && !checkoutDone && (
          <div className="p-5 border-t border-[var(--dropp-border)] bg-[var(--dropp-bg)] space-y-3">
            {referralDiscountFcfa > 0 && (
              <div className="flex items-center justify-between text-xs text-emerald-500 font-semibold">
                <span className="inline-flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Remise 1ère commande parrainage (-5%)</span>
                </span>
                <span className="tabular-nums">-{formatFcfa(referralDiscountFcfa)}</span>
              </div>
            )}
            <div className="flex items-center justify-between text-sm">
              <span className="text-[var(--dropp-muted)]">{t.cart.grandTotal}</span>
              <span className="text-xl font-bold text-[var(--dropp-text)] tabular-nums">
                {formatFcfa(grandTotal)}
              </span>
            </div>
            <button
              type="button"
              onClick={handlePay}
              disabled={isProcessing || itemValidation.hasBlockedItems || itemValidation.hasBelowMoq}
              className="w-full min-h-[48px] rounded-xl bg-[var(--dropp-cta-bg)] hover:bg-[var(--dropp-cta-hover)] text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
            >
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              <span>{isProcessing ? t.cart.processingBtn : t.cart.payNowBtn}</span>
            </button>
            <p className="text-[11px] text-[var(--dropp-muted)] text-center">{t.cart.escrowNotice}</p>
          </div>
        )}
      </div>
    </div>
  );
};

