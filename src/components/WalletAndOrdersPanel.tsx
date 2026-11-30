import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  Check,
  Gift,
  HelpCircle,
  Lock,
  MapPin,
  Package,
  Plus,
  Printer,
  RefreshCw,
  ShieldCheck,
  Star,
  Trash2,
  Truck,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import type { DroppDictionary } from '../i18n/translations';
import type {
  AppNotification,
  DeliveryHub,
  DisputeRecord,
  FeedPost,
  NotificationPrefs,
  OrderRecord,
  PaymentMethod,
  SavedMoMoAccount,
  UserSession,
  WalletTransaction,
  WithdrawalRequestRecord,
} from '../types/dropp';
import { uploadSignedMediaWithProgress } from '../utils/cloudinary';
import {
  canBuyerCancelOrder,
  canBuyerDisputeOrder,
  isPostDeleted,
  isPostInTombstoneWindow,
  isPostOrderable,
} from '../utils/commerce';
import { formatFcfa } from '../utils/formatters';
import { canBuy, canUseWalletAndReferral } from '../utils/permissions';

interface WalletAndOrdersPanelProps {
  t: DroppDictionary;
  section: 'orders' | 'wallet' | 'notifs';
  session: UserSession;
  paymentMode?: 'sandbox' | 'live';
  isOnline: boolean;
  isPremiumShop?: boolean;
  orders: OrderRecord[];
  posts?: FeedPost[];
  transactions: WalletTransaction[];
  withdrawalRequests: WithdrawalRequestRecord[];
  notifications: AppNotification[];
  notifPrefs: NotificationPrefs;
  appRating: number;
  onCancelOrder: (orderId: string) => void;
  onConfirmDelivery: (orderId: string, pin?: string) => Promise<boolean> | boolean | void;
  onRetryOrderPayment?: (
    orderId: string,
    paymentMethod: PaymentMethod,
    simulateMobileSuccess?: boolean,
    phone?: string
  ) => Promise<{
    ok: boolean;
    awaitingPayment?: boolean;
    paymentUrl?: string;
    ussdPrompt?: string;
    message?: string;
    error?: string;
  }>;
  onOpenDispute: (
    orderId: string,
    payload:
      | string
      | {
          reason: string;
          category?: DisputeRecord['category'];
          desiredResolution?: DisputeRecord['desiredResolution'];
          evidenceUrls?: string[];
        }
  ) => void;
  onRateOrder: (orderId: string) => void;
  onSubmitStructuredReview?: (payload: {
    orderId: string;
    postId?: string;
    rating: number;
    comment: string;
    qualityScore: number;
    sizingScore: number;
    marginScore: number;
    speedScore: number;
    packagingScore: number;
    photoUrls?: string[];
    isAnonymous?: boolean;
  }) => Promise<boolean>;
  onReorder: (order: OrderRecord) => void;
  onOpenCart: () => void;
  onDeposit: (
    amountFcfa: number,
    method: 'mtn_momo' | 'orange_money',
    phone: string
  ) => Promise<{
    ok: boolean;
    awaitingPayment?: boolean;
    paymentUrl?: string;
    ussdPrompt?: string;
    message?: string;
    error?: string;
  }>;
  onWithdraw: (
    amountFcfa: number,
    method: 'mtn_momo' | 'orange_money',
    phone: string,
    pin?: string
  ) => Promise<{ ok: boolean; error?: string; feeFcfa?: number; netFcfa?: number }>;
  onSetEscrowPin?: (
    pin: string,
    currentPin?: string,
    clearPin?: boolean
  ) => Promise<{ ok: boolean; error?: string }>;
  onSaveDeliveryHubs?: (deliveryHubs: DeliveryHub[]) => Promise<boolean>;
  onSaveMoMoAccounts?: (savedMoMoAccounts: SavedMoMoAccount[]) => Promise<boolean>;
  onToggleNotifPref: (key: keyof NotificationPrefs) => void;
  onMarkNotifRead?: (notifId: string) => void;
  onNavigateNotif?: (notif: AppNotification) => void;
  onMarkAllNotifsRead: () => void;
  onApplyReferralCode: (code: string) => Promise<boolean> | boolean;
  onSubmitAppRating: (stars: number) => void;
}

export const WalletAndOrdersPanel: React.FC<WalletAndOrdersPanelProps> = ({
  t,
  section,
  session,
  paymentMode = 'sandbox',
  isOnline,
  isPremiumShop = false,
  orders,
  posts = [],
  transactions,
  withdrawalRequests,
  notifications,
  notifPrefs,
  appRating,
  onCancelOrder,
  onConfirmDelivery,
  onRetryOrderPayment,
  onOpenDispute,
  onRateOrder,
  onSubmitStructuredReview,
  onReorder,
  onOpenCart,
  onDeposit,
  onWithdraw,
  onSetEscrowPin,
  onSaveDeliveryHubs,
  onSaveMoMoAccounts,
  onToggleNotifPref,
  onMarkNotifRead,
  onNavigateNotif,
  onMarkAllNotifsRead,
  onApplyReferralCode,
  onSubmitAppRating,
}) => {
  const [orderFilter, setOrderFilter] = useState<'all' | 'active' | 'delivered' | 'disputed'>('all');
  const [ordersVisibleCount, setOrdersVisibleCount] = useState(12);
  const [confirmPinOrderId, setConfirmPinOrderId] = useState<string | null>(null);
  const [confirmPinInput, setConfirmPinInput] = useState('');
  const [confirmPinError, setConfirmPinError] = useState('');
  const [retryMethodByOrder, setRetryMethodByOrder] = useState<Record<string, PaymentMethod>>({});
  const [retryHintByOrder, setRetryHintByOrder] = useState<
    Record<string, { paymentUrl?: string; ussdPrompt?: string; message?: string }>
  >({});
  const [retryingOrderId, setRetryingOrderId] = useState<string | null>(null);
  const [receiptOrder, setReceiptOrder] = useState<OrderRecord | null>(null);

  const [disputeOrderId, setDisputeOrderId] = useState<string | null>(null);
  const [disputeReason, setDisputeReason] = useState('');
  const [disputeCategory, setDisputeCategory] = useState<NonNullable<DisputeRecord['category']>>('damaged');
  const [disputeResolution, setDisputeResolution] =
    useState<NonNullable<DisputeRecord['desiredResolution']>>('full_refund');
  const [disputeEvidenceUrls, setDisputeEvidenceUrls] = useState<string[]>([]);
  const [disputeUploadPct, setDisputeUploadPct] = useState<number | null>(null);
  const [disputeUploadErr, setDisputeUploadErr] = useState('');

  const [reviewOrderId, setReviewOrderId] = useState<string | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewQuality, setReviewQuality] = useState(5);
  const [reviewSizing, setReviewSizing] = useState(5);
  const [reviewMargin, setReviewMargin] = useState(5);
  const [reviewSpeed, setReviewSpeed] = useState(5);
  const [reviewPackaging, setReviewPackaging] = useState(5);
  const [reviewAnonymous, setReviewAnonymous] = useState(false);
  const [reviewPhotoUrls, setReviewPhotoUrls] = useState<string[]>([]);
  const [reviewBusy, setReviewBusy] = useState(false);

  const [walletAmount, setWalletAmount] = useState('25000');
  const [walletMethod, setWalletMethod] = useState<'mtn_momo' | 'orange_money'>('mtn_momo');
  const [walletPhone, setWalletPhone] = useState(
    session.savedMoMoAccounts?.[0]?.phone || ''
  );
  const [withdrawPin, setWithdrawPin] = useState('');
  const [walletBusy, setWalletBusy] = useState(false);
  const [walletMsg, setWalletMsg] = useState('');
  const [depositGatewayHint, setDepositGatewayHint] = useState<{
    paymentUrl?: string;
    ussdPrompt?: string;
    message?: string;
  } | null>(null);

  const [pinNewInput, setPinNewInput] = useState('');
  const [pinCurrentInput, setPinCurrentInput] = useState('');
  const [pinMsg, setPinMsg] = useState('');
  const [pinBusy, setPinBusy] = useState(false);

  const [hubLabel, setHubLabel] = useState('');
  const [hubCity, setHubCity] = useState<DeliveryHub['city']>('Douala');
  const [hubNeighborhood, setHubNeighborhood] = useState('');
  const [hubDetails, setHubDetails] = useState('');
  const [hubBusy, setHubBusy] = useState(false);

  const [momoProvider, setMomoProvider] = useState<'mtn_momo' | 'orange_money'>('mtn_momo');
  const [momoPhoneInput, setMomoPhoneInput] = useState('');
  const [momoHolderInput, setMomoHolderInput] = useState(session.displayName);
  const [momoBusy, setMomoBusy] = useState(false);

  const [referralInput, setReferralInput] = useState('');
  const [referralFeedback, setReferralFeedback] = useState<'ok' | 'err' | null>(null);

  const allowBuyActions = canBuy(session);
  const allowWalletReferral = canUseWalletAndReferral(session);

  const filteredOrders = useMemo(() => {
    const mine = orders.filter((o) => o.buyerId === session.uid);
    return mine.filter((o) => {
      if (orderFilter === 'active') {
        return (
          o.status === 'awaiting_payment' ||
          o.status === 'pending' ||
          o.status === 'confirmed' ||
          o.status === 'delivering'
        );
      }
      if (orderFilter === 'delivered') return o.status === 'delivered';
      if (orderFilter === 'disputed') return o.status === 'disputed';
      return true;
    });
  }, [orderFilter, orders, session.uid]);

  const statusLabel = (status: OrderRecord['status']) => {
    switch (status) {
      case 'awaiting_payment':
        return t.orders.statusAwaitingPayment;
      case 'pending':
        return t.orders.statusPending;
      case 'confirmed':
        return t.orders.statusConfirmed;
      case 'delivering':
        return t.orders.statusDelivering;
      case 'delivered':
        return t.orders.statusDelivered;
      case 'cancelled':
        return t.orders.statusCancelled;
      case 'disputed':
        return t.orders.statusDisputed;
    }
  };

  const escrowLabel = (escrow: OrderRecord['escrowStatus']) => {
    switch (escrow) {
      case 'held':
        return t.orders.escrowHeld;
      case 'released':
        return t.orders.escrowReleased;
      case 'refunded':
        return t.orders.escrowRefunded;
      case 'disputed':
        return t.orders.escrowDisputed;
    }
  };

  const txLabel = (type: WalletTransaction['type']) => {
    switch (type) {
      case 'deposit':
        return t.wallet.txDeposit;
      case 'withdrawal':
        return t.wallet.txWithdrawal;
      case 'escrow_hold':
        return t.wallet.txEscrowHold;
      case 'escrow_release':
        return t.wallet.txEscrowRelease;
      case 'refund':
        return t.wallet.txRefund;
      case 'referral_bonus':
        return t.wallet.txReferralBonus;
    }
  };

  if (section === 'orders') {
    return (
      <div className="pt-3 space-y-4">
        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'all', label: t.orders.filterAll },
              { id: 'active', label: t.orders.filterActive },
              { id: 'delivered', label: t.orders.filterDelivered },
              { id: 'disputed', label: t.orders.filterDisputed },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                setOrderFilter(f.id);
                setOrdersVisibleCount(12);
              }}
              className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold border transition-colors ${
                orderFilter === f.id
                  ? 'bg-[var(--dropp-text)] text-[var(--dropp-bg)] border-[var(--dropp-text)]'
                  : 'bg-[var(--dropp-surface)] text-[var(--dropp-muted)] border-[var(--dropp-border)] hover:border-[var(--dropp-border-strong)] hover:text-[var(--dropp-text)]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {filteredOrders.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <Package className="w-8 h-8 text-[var(--dropp-muted)] mx-auto" aria-hidden="true" />
            <p className="text-xs text-[var(--dropp-muted)]">{t.orders.empty}</p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredOrders.slice(0, ordersVisibleCount).map((order) => {
              const showConfirm =
                (order.status === 'delivered' || order.status === 'delivering') &&
                order.escrowStatus === 'held';
              const showDispute = canBuyerDisputeOrder(order);
              const showCancel = canBuyerCancelOrder(order, posts);
              const canReorderOrder = order.items.every((it) => {
                if (it.acceptedOfferId) return true;
                const post = posts.find((p) => p.postId === it.postId);
                return !post || isPostOrderable(post);
              });

              return (
                <article
                  key={order.orderId}
                  className="p-4 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-[var(--dropp-text)]">{order.shopName}</div>
                      <div className="text-[11px] text-[var(--dropp-muted)] tabular-nums">
                        {order.orderId} · {order.globalOrderId} · {order.deliveryCity} ({order.deliveryNeighborhood})
                      </div>
                    </div>
                    <div className="text-right">
                      <span
                        className={`inline-block text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                          order.status === 'delivered'
                            ? 'bg-[var(--dropp-cta-bg)]/15 text-[var(--dropp-accent)] border border-[var(--dropp-accent)]/40'
                            : order.status === 'disputed'
                            ? 'bg-[#E5484D]/15 text-[#B42328] dark:text-[#FCA5A5] border border-[#E5484D]/40'
                            : order.status === 'cancelled'
                            ? 'bg-[var(--dropp-surface-alt)] text-[var(--dropp-muted)]'
                            : 'bg-[#F5A524]/15 text-[#9A5B00] dark:text-[#FCD34D] border border-[#F5A524]/40'
                        }`}
                      >
                        {statusLabel(order.status)}
                      </span>
                      <div className="text-[11px] text-[var(--dropp-muted)] mt-1 flex items-center justify-end gap-1">
                        <ShieldCheck className="w-3 h-3 text-[var(--dropp-accent)]" aria-hidden="true" />
                        <span>{escrowLabel(order.escrowStatus)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5 border-t border-b border-[var(--dropp-border)] py-2.5">
                    {order.items.map((item) => {
                      const itemPost = posts.find((p) => p.postId === item.postId);
                      const isDeletedItem = Boolean(
                        itemPost && (isPostDeleted(itemPost) || isPostInTombstoneWindow(itemPost))
                      );
                      const isUnavailableItem = Boolean(
                        itemPost && !isDeletedItem && !isPostOrderable(itemPost)
                      );
                      return (
                      <div
                        key={`${item.postId}-${item.variantId}`}
                        className="flex items-center justify-between text-xs text-[var(--dropp-text)] gap-2"
                      >
                        <span className="flex flex-wrap items-center gap-1.5">
                          <span>{item.qty}× {item.title} ({item.variantLabel})</span>
                          {isDeletedItem && (
                            <span className="px-1.5 py-0.5 rounded bg-[#E5484D]/15 text-[#FCA5A5] text-[10px] font-semibold">
                              {t.vendor.deletedTombstone}
                            </span>
                          )}
                          {isUnavailableItem && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-400 text-[10px] font-semibold">
                              {t.vendor.unavailableBadge}
                            </span>
                          )}
                        </span>
                        <span className="font-semibold tabular-nums shrink-0">
                          {formatFcfa(item.unitPriceFcfa * item.qty)}
                        </span>
                      </div>
                      );
                    })}
                    <div className="flex items-center justify-between text-xs text-[var(--dropp-muted)] pt-1">
                      <span>{t.cart.shippingLabel}</span>
                      <span className="tabular-nums">{formatFcfa(order.shippingFeeFcfa)}</span>
                    </div>
                    {(order.referralDiscountFcfa || 0) > 0 && (
                      <div className="flex items-center justify-between text-xs text-emerald-500 font-semibold">
                        <span>Remise parrainage (-5%)</span>
                        <span className="tabular-nums">-{formatFcfa(order.referralDiscountFcfa || 0)}</span>
                      </div>
                    )}
                    <div className="flex items-center justify-between text-sm font-bold text-[var(--dropp-text)]">
                      <span>{t.cart.grandTotal}</span>
                      <span className="text-[var(--dropp-accent)] tabular-nums">{formatFcfa(order.totalFcfa)}</span>
                    </div>
                    {(order.carrierName || order.courierName || order.sealCode || order.waybillNumber || order.deliveryProofCode) && (
                      <div className="pt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-[var(--dropp-muted)]">
                        <Truck className="w-3.5 h-3.5 text-[var(--dropp-accent)] shrink-0" aria-hidden="true" />
                        {order.carrierName && <span>Transporteur : {order.carrierName}</span>}
                        {order.courierName && <span>· Coursier : {order.courierName} ({order.courierPhone})</span>}
                        {order.waybillNumber && <span>· N° Bordereau : {order.waybillNumber}</span>}
                        {order.sealCode && <span>· Scellé #{order.sealCode}</span>}
                        {order.deliveryProofCode && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-500 font-bold">
                            Code réception : {order.deliveryProofCode}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {allowBuyActions && order.status === 'awaiting_payment' && onRetryOrderPayment && (
                    <div className="p-3 rounded-xl bg-[#F5A524]/10 border border-[#F5A524]/40 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={retryMethodByOrder[order.orderId] || order.paymentMethod || 'mtn_momo'}
                          onChange={(e) =>
                            setRetryMethodByOrder((prev) => ({
                              ...prev,
                              [order.orderId]: e.target.value as PaymentMethod,
                            }))
                          }
                          aria-label={t.cart.paymentMethodLabel}
                          className="min-h-[38px] px-2.5 rounded-lg bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                        >
                          <option value="mtn_momo">{t.cart.methodMtn}</option>
                          <option value="orange_money">{t.cart.methodOrange}</option>
                          <option value="wallet">{t.cart.methodWallet}</option>
                        </select>
                        <button
                          type="button"
                          disabled={retryingOrderId === order.orderId || !isOnline}
                          onClick={async () => {
                            setRetryingOrderId(order.orderId);
                            const res = await onRetryOrderPayment(
                              order.orderId,
                              retryMethodByOrder[order.orderId] || order.paymentMethod || 'mtn_momo',
                              paymentMode === 'live' ? false : true
                            );
                            if (res.ok && res.awaitingPayment) {
                              setRetryHintByOrder((prev) => ({
                                ...prev,
                                [order.orderId]: {
                                  paymentUrl: res.paymentUrl,
                                  ussdPrompt: res.ussdPrompt,
                                  message: res.message,
                                },
                              }));
                            }
                            setRetryingOrderId(null);
                          }}
                          className="min-h-[38px] px-3.5 rounded-lg bg-[var(--dropp-cta-bg)] hover:bg-[var(--dropp-cta-hover)] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5"
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 ${retryingOrderId === order.orderId ? 'animate-spin' : ''}`}
                            aria-hidden="true"
                          />
                          <span>Relancer le paiement</span>
                        </button>
                      </div>
                      {retryHintByOrder[order.orderId] && (
                        <div className="text-xs space-y-1.5 pt-1 border-t border-[#F5A524]/30">
                          {retryHintByOrder[order.orderId].message && (
                            <p className="text-[var(--dropp-text)]">{retryHintByOrder[order.orderId].message}</p>
                          )}
                          {retryHintByOrder[order.orderId].ussdPrompt && (
                            <p className="font-mono text-[var(--dropp-accent)]">
                              {retryHintByOrder[order.orderId].ussdPrompt}
                            </p>
                          )}
                          {retryHintByOrder[order.orderId].paymentUrl && (
                            <a
                              href={retryHintByOrder[order.orderId].paymentUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex min-h-[36px] px-3 rounded-lg bg-[var(--dropp-cta-bg)] text-white font-bold items-center"
                            >
                              {t.cart.openPaymentLink}
                            </a>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2">
                    {allowBuyActions && showConfirm && (
                      <button
                        type="button"
                        onClick={async () => {
                          if (session.hasEscrowPin) {
                            setConfirmPinError('');
                            setConfirmPinInput('');
                            setConfirmPinOrderId((prev) =>
                              prev === order.orderId ? null : order.orderId
                            );
                          } else {
                            await onConfirmDelivery(order.orderId);
                          }
                        }}
                        className="min-h-[40px] px-3.5 rounded-xl bg-[var(--dropp-cta-bg)] hover:bg-[var(--dropp-cta-hover)] text-white text-xs font-bold inline-flex items-center gap-1.5"
                      >
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{t.orders.confirmReceiptBtn}</span>
                      </button>
                    )}

                    {allowBuyActions && showDispute && (
                      <button
                        type="button"
                        onClick={() =>
                          setDisputeOrderId((prev) =>
                            prev === order.orderId ? null : order.orderId
                          )
                        }
                        className="min-h-[40px] px-3.5 rounded-xl bg-[#E5484D]/12 border border-[#E5484D]/40 text-[#B42328] dark:text-[#FCA5A5] text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{t.orders.openDisputeBtn}</span>
                      </button>
                    )}

                    {allowBuyActions && showCancel && (
                      <button
                        type="button"
                        onClick={() => onCancelOrder(order.orderId)}
                        className="min-h-[40px] px-3.5 rounded-xl bg-[var(--dropp-surface-alt)] border border-[var(--dropp-border)] hover:border-[var(--dropp-border-strong)] text-[var(--dropp-text)] text-xs font-semibold"
                      >
                        {t.orders.cancelBtn}
                      </button>
                    )}

                    {allowBuyActions && (
                      <button
                        type="button"
                        disabled={!canReorderOrder}
                        onClick={() => {
                          onReorder(order);
                          onOpenCart();
                        }}
                        className="min-h-[40px] px-3.5 rounded-xl bg-[var(--dropp-bg)] border border-[var(--dropp-border-strong)] hover:border-[var(--dropp-accent)] text-[var(--dropp-text)] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-45"
                      >
                        <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{t.orders.reorderBtn}</span>
                      </button>
                    )}

                    {allowBuyActions && order.status === 'delivered' && (
                      <button
                        type="button"
                        disabled={order.rated}
                        onClick={() => {
                          if (onSubmitStructuredReview) {
                            setReviewOrderId((prev) =>
                              prev === order.orderId ? null : order.orderId
                            );
                          } else {
                            onRateOrder(order.orderId);
                          }
                        }}
                        className="min-h-[40px] px-3.5 rounded-xl bg-[var(--dropp-bg)] border border-[var(--dropp-border-strong)] text-xs font-semibold text-[#9A5B00] dark:text-[#F5A524] inline-flex items-center gap-1.5 disabled:opacity-60"
                      >
                        <Star className="w-3.5 h-3.5 fill-[#F5A524] text-[#F5A524]" aria-hidden="true" />
                        <span>{order.rated ? t.orders.ratedLabel : t.orders.rateBtn}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setReceiptOrder(order)}
                      className="min-h-[40px] px-3.5 rounded-xl bg-[var(--dropp-bg)] border border-[var(--dropp-border)] hover:border-[var(--dropp-border-strong)] text-[var(--dropp-text)] text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Reçu</span>
                    </button>
                  </div>

                  {confirmPinOrderId === order.orderId && (
                    <div className="p-3 rounded-xl bg-[var(--dropp-bg)] border border-[var(--dropp-accent)]/50 space-y-2">
                      <label className="block text-xs font-semibold text-[var(--dropp-text)]">
                        Code PIN Escrow pour débloquer les fonds
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={6}
                          value={confirmPinInput}
                          onChange={(e) => setConfirmPinInput(e.target.value)}
                          placeholder="••••"
                          className="mt-1.5 w-full min-h-[40px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-sm text-[var(--dropp-text)]"
                        />
                      </label>
                      {confirmPinError && (
                        <p className="text-xs text-[#FCA5A5]">{confirmPinError}</p>
                      )}
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            if (confirmPinInput.trim().length < 4) {
                              setConfirmPinError('PIN à 4–6 chiffres requis.');
                              return;
                            }
                            const ok = await onConfirmDelivery(order.orderId, confirmPinInput.trim());
                            if (ok !== false) {
                              setConfirmPinOrderId(null);
                              setConfirmPinInput('');
                            } else {
                              setConfirmPinError('PIN refusé ou confirmation impossible.');
                            }
                          }}
                          className="min-h-[38px] px-4 rounded-xl bg-[var(--dropp-cta-bg)] text-white text-xs font-bold"
                        >
                          Confirmer réception
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmPinOrderId(null)}
                          className="min-h-[38px] px-3 rounded-xl bg-[var(--dropp-surface-alt)] text-xs text-[var(--dropp-muted)]"
                        >
                          {t.actions.cancel}
                        </button>
                      </div>
                    </div>
                  )}

                  {reviewOrderId === order.orderId && onSubmitStructuredReview && (
                    <div className="p-3.5 rounded-xl bg-[var(--dropp-bg)] border border-[var(--dropp-border-strong)] space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-[var(--dropp-text)]">
                          Évaluation fournisseur B2B (5 critères)
                        </span>
                        <div className="flex items-center gap-1">
                          {[1, 2, 3, 4, 5].map((s) => (
                            <button
                              key={s}
                              type="button"
                              aria-label={`${s}/5`}
                              onClick={() => setReviewRating(s)}
                              className="p-1"
                            >
                              <Star
                                className={`w-4 h-4 ${
                                  s <= reviewRating ? 'fill-[#F5A524] text-[#F5A524]' : 'text-[var(--dropp-muted)]'
                                }`}
                              />
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                        {(
                          [
                            { label: t.product.criteriaQuality, val: reviewQuality, set: setReviewQuality },
                            { label: t.product.criteriaSizing, val: reviewSizing, set: setReviewSizing },
                            { label: t.product.criteriaMargin, val: reviewMargin, set: setReviewMargin },
                            { label: t.product.criteriaSpeed, val: reviewSpeed, set: setReviewSpeed },
                            { label: t.product.criteriaPackaging, val: reviewPackaging, set: setReviewPackaging },
                          ] as const
                        ).map((c) => (
                          <label key={c.label} className="flex items-center justify-between gap-2 text-[var(--dropp-muted)]">
                            <span>{c.label}</span>
                            <select
                              value={c.val}
                              onChange={(e) => c.set(Number(e.target.value))}
                              className="min-h-[34px] px-2 rounded-lg bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                            >
                              {[5, 4, 3, 2, 1].map((n) => (
                                <option key={n} value={n}>
                                  {n}/5
                                </option>
                              ))}
                            </select>
                          </label>
                        ))}
                      </div>

                      <textarea
                        rows={2}
                        value={reviewComment}
                        onChange={(e) => setReviewComment(e.target.value)}
                        placeholder={t.product.addReviewPlaceholder}
                        className="w-full p-2.5 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                      />

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="inline-flex items-center gap-2 text-xs text-[var(--dropp-muted)] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={reviewAnonymous}
                            onChange={(e) => setReviewAnonymous(e.target.checked)}
                            className="w-4 h-4 accent-[var(--dropp-accent)]"
                          />
                          <span>Avis anonyme</span>
                        </label>
                        <label className="min-h-[36px] px-3 rounded-lg border border-[var(--dropp-border)] bg-[var(--dropp-surface)] text-xs text-[var(--dropp-text)] inline-flex items-center gap-1.5 cursor-pointer">
                          <Upload className="w-3.5 h-3.5 text-[var(--dropp-accent)]" aria-hidden="true" />
                          <span>Photos ({reviewPhotoUrls.length}/2)</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="sr-only"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              if (!file || reviewPhotoUrls.length >= 2) return;
                              const res = await uploadSignedMediaWithProgress(file, 'image', 'review');
                              if (res.ok) setReviewPhotoUrls((prev) => [...prev, res.url]);
                            }}
                          />
                        </label>
                      </div>

                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={reviewBusy}
                          onClick={async () => {
                            setReviewBusy(true);
                            const ok = await onSubmitStructuredReview({
                              orderId: order.orderId,
                              postId: order.items[0]?.postId,
                              rating: reviewRating,
                              comment: reviewComment.trim() || 'Lot conforme et bien emballé.',
                              qualityScore: reviewQuality,
                              sizingScore: reviewSizing,
                              marginScore: reviewMargin,
                              speedScore: reviewSpeed,
                              packagingScore: reviewPackaging,
                              photoUrls: reviewPhotoUrls,
                              isAnonymous: reviewAnonymous,
                            });
                            setReviewBusy(false);
                            if (ok) {
                              setReviewOrderId(null);
                              setReviewComment('');
                              setReviewPhotoUrls([]);
                            }
                          }}
                          className="min-h-[38px] px-4 rounded-xl bg-[var(--dropp-cta-bg)] text-white text-xs font-bold disabled:opacity-50"
                        >
                          {t.product.submitReview}
                        </button>
                        <button
                          type="button"
                          onClick={() => setReviewOrderId(null)}
                          className="min-h-[38px] px-3 rounded-xl bg-[var(--dropp-surface-alt)] text-xs text-[var(--dropp-muted)]"
                        >
                          {t.actions.cancel}
                        </button>
                      </div>
                    </div>
                  )}

                  {disputeOrderId === order.orderId && (
                    <div className="pt-3 space-y-2.5 border-t border-[var(--dropp-border)]">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <select
                          value={disputeCategory}
                          onChange={(e) =>
                            setDisputeCategory(
                              e.target.value as NonNullable<DisputeRecord['category']>
                            )
                          }
                          aria-label="Catégorie de litige"
                          className="min-h-[40px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                        >
                          <option value="damaged">Colis endommagé</option>
                          <option value="missing_qty">Quantité manquante</option>
                          <option value="counterfeit">Non conforme / contrefaçon</option>
                          <option value="not_delivered">Non livré</option>
                          <option value="other">Autre motif</option>
                        </select>
                        <select
                          value={disputeResolution}
                          onChange={(e) =>
                            setDisputeResolution(
                              e.target.value as NonNullable<DisputeRecord['desiredResolution']>
                            )
                          }
                          aria-label="Résolution souhaitée"
                          className="min-h-[40px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                        >
                          <option value="full_refund">Remboursement intégral</option>
                          <option value="partial_refund">Remboursement partiel</option>
                          <option value="replacement">Remplacement du lot</option>
                        </select>
                      </div>

                      <input
                        type="text"
                        value={disputeReason}
                        onChange={(e) => setDisputeReason(e.target.value)}
                        placeholder={t.orders.disputePlaceholder}
                        aria-label={t.orders.disputePlaceholder}
                        className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)] placeholder:text-[var(--dropp-muted)] focus:outline-none focus:border-[#E5484D]"
                      />

                      <div className="flex flex-wrap items-center gap-2">
                        <label className="min-h-[38px] px-3 rounded-xl border border-[var(--dropp-border)] bg-[var(--dropp-bg)] text-xs font-semibold text-[var(--dropp-text)] inline-flex items-center gap-1.5 cursor-pointer">
                          <Upload className="w-3.5 h-3.5 text-[var(--dropp-accent)]" aria-hidden="true" />
                          <span>Preuve photo ({disputeEvidenceUrls.length}/3)</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="sr-only"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              if (!file || disputeEvidenceUrls.length >= 3) return;
                              setDisputeUploadErr('');
                              setDisputeUploadPct(0);
                              const res = await uploadSignedMediaWithProgress(
                                file,
                                'image',
                                'dispute',
                                (p) => setDisputeUploadPct(p.percent)
                              );
                              setDisputeUploadPct(null);
                              if (!res.ok) {
                                setDisputeUploadErr(res.error);
                                return;
                              }
                              setDisputeEvidenceUrls((prev) => [...prev, res.url]);
                            }}
                          />
                        </label>
                        {disputeUploadPct !== null && (
                          <span className="text-[11px] text-[var(--dropp-accent)] font-semibold tabular-nums">
                            {disputeUploadPct}%
                          </span>
                        )}
                        {disputeEvidenceUrls.map((url, idx) => (
                          <div key={url} className="relative">
                            <img
                              src={url}
                              alt={`Preuve ${idx + 1}`}
                              className="w-10 h-10 rounded-lg object-cover border border-[var(--dropp-border)]"
                            />
                            <button
                              type="button"
                              aria-label={`Retirer preuve ${idx + 1}`}
                              onClick={() =>
                                setDisputeEvidenceUrls((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-black text-white flex items-center justify-center"
                            >
                              <X className="w-2.5 h-2.5" aria-hidden="true" />
                            </button>
                          </div>
                        ))}
                      </div>
                      {disputeUploadErr && (
                        <p className="text-xs text-[#FCA5A5]">{disputeUploadErr}</p>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          if (!disputeReason.trim()) return;
                          onOpenDispute(order.orderId, {
                            reason: disputeReason,
                            category: disputeCategory,
                            desiredResolution: disputeResolution,
                            evidenceUrls: disputeEvidenceUrls,
                          });
                          setDisputeReason('');
                          setDisputeEvidenceUrls([]);
                          setDisputeOrderId(null);
                        }}
                        className="min-h-[40px] px-4 rounded-xl bg-[#E5484D] hover:bg-[#D13B40] text-white text-xs font-bold"
                      >
                        {t.orders.disputeSubmit}
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
            {ordersVisibleCount < filteredOrders.length && (
              <button
                type="button"
                onClick={() => setOrdersVisibleCount((c) => c + 12)}
                className="w-full min-h-[42px] rounded-xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] hover:border-[var(--dropp-accent)] text-xs font-bold text-[var(--dropp-text)]"
              >
                {t.actions.loadMore} ({filteredOrders.length - ordersVisibleCount})
              </button>
            )}
          </div>
        )}

        {receiptOrder && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
            onClick={() => setReceiptOrder(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`Reçu ${receiptOrder.orderId}`}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl bg-[var(--dropp-elevated)] border border-[var(--dropp-border)] p-5 space-y-4 shadow-2xl"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-[var(--dropp-text)]">
                    Reçu de commande DROPP
                  </h3>
                  <p className="text-xs text-[var(--dropp-muted)] tabular-nums">
                    {receiptOrder.orderId} · {receiptOrder.globalOrderId}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setReceiptOrder(null)}
                  aria-label={t.actions.close}
                  className="p-1.5 rounded-lg text-[var(--dropp-muted)] hover:text-[var(--dropp-text)]"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
              <div className="text-xs space-y-1 text-[var(--dropp-text)] border-y border-[var(--dropp-border)] py-3">
                <div>Fournisseur : {receiptOrder.shopName}</div>
                <div>Acheteur : {receiptOrder.buyerName}</div>
                <div>
                  Livraison : {receiptOrder.deliveryCity} ({receiptOrder.deliveryNeighborhood}) · {receiptOrder.deliveryPhone}
                </div>
                <div>Paiement : {receiptOrder.paymentMethod} · Séquestre : {escrowLabel(receiptOrder.escrowStatus)}</div>
              </div>
              <div className="space-y-1 text-xs">
                {receiptOrder.items.map((item) => (
                  <div key={`${item.postId}-${item.variantId}`} className="flex justify-between gap-2">
                    <span>
                      {item.qty}× {item.title} ({item.variantLabel})
                    </span>
                    <span className="tabular-nums font-semibold">
                      {formatFcfa(item.unitPriceFcfa * item.qty)}
                    </span>
                  </div>
                ))}
                <div className="flex justify-between text-[var(--dropp-muted)] pt-1">
                  <span>{t.cart.shippingLabel}</span>
                  <span className="tabular-nums">{formatFcfa(receiptOrder.shippingFeeFcfa)}</span>
                </div>
                <div className="flex justify-between text-sm font-bold text-[var(--dropp-accent)] pt-1">
                  <span>{t.cart.grandTotal}</span>
                  <span className="tabular-nums">{formatFcfa(receiptOrder.totalFcfa)}</span>
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="flex-1 min-h-[42px] rounded-xl bg-[var(--dropp-cta-bg)] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
                >
                  <Printer className="w-4 h-4" aria-hidden="true" />
                  <span>Imprimer / PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setReceiptOrder(null)}
                  className="min-h-[42px] px-4 rounded-xl bg-[var(--dropp-surface-alt)] text-xs font-semibold text-[var(--dropp-text)]"
                >
                  {t.actions.close}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (section === 'wallet') {
    const parsedAmt = Math.max(0, Number(walletAmount) || 0);
    const withdrawFeePreview = isPremiumShop
      ? 0
      : Math.min(2500, Math.round(parsedAmt * 0.005));
    const withdrawNetPreview = Math.max(0, parsedAmt - withdrawFeePreview);
    const myWithdrawals = withdrawalRequests.filter((w) => w.userId === session.uid);
    const savedHubs = session.deliveryHubs || [];
    const savedMoMos = session.savedMoMoAccounts || [];

    const handleDeposit = async () => {
      setWalletMsg('');
      setDepositGatewayHint(null);
      if (!isOnline) {
        setWalletMsg(t.network.offlineOrderBlocked);
        return;
      }
      if (parsedAmt <= 0 || walletPhone.trim().length < 8) {
        setWalletMsg(t.cart.errInvalidAddress);
        return;
      }
      setWalletBusy(true);
      const res = await onDeposit(parsedAmt, walletMethod, walletPhone.trim());
      setWalletBusy(false);
      if (res.ok && res.awaitingPayment) {
        setDepositGatewayHint({
          paymentUrl: res.paymentUrl,
          ussdPrompt: res.ussdPrompt,
          message: res.message,
        });
        setWalletMsg(res.message || t.cart.livePaymentPendingDesc);
        return;
      }
      setWalletMsg(
        res.ok
          ? `${t.wallet.txDeposit} (+${formatFcfa(parsedAmt)})`
          : res.error || t.errors.writeFailed
      );
    };

    const handleWithdraw = async () => {
      setWalletMsg('');
      if (!isOnline) {
        setWalletMsg(t.network.offlineOrderBlocked);
        return;
      }
      if (parsedAmt <= 0 || walletPhone.trim().length < 8) {
        setWalletMsg(t.cart.errInvalidAddress);
        return;
      }
      if (session.hasEscrowPin && withdrawPin.trim().length < 4) {
        setWalletMsg('Saisissez votre code PIN Escrow pour confirmer le retrait.');
        return;
      }
      setWalletBusy(true);
      const res = await onWithdraw(
        parsedAmt,
        walletMethod,
        walletPhone.trim(),
        withdrawPin.trim() || undefined
      );
      setWalletBusy(false);
      if (res.ok) {
        setWithdrawPin('');
      }
      setWalletMsg(
        res.ok
          ? `${t.wallet.txWithdrawal} (-${formatFcfa(parsedAmt)}${
              res.netFcfa !== undefined ? ` · Net ${formatFcfa(res.netFcfa)}` : ''
            })`
          : res.error || t.wallet.insufficientBalance
      );
    };

    return (
      <div className="pt-3 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-4 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)]">
            <div className="text-xs text-[var(--dropp-muted)]">{t.wallet.availableLabel}</div>
            <div className="mt-1 text-lg font-bold text-[var(--dropp-text)] tabular-nums">
              {formatFcfa(session.walletBalanceFcfa)}
            </div>
          </div>
          <div className="p-4 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)]">
            <div className="text-xs text-[var(--dropp-muted)]">{t.wallet.escrowLabel}</div>
            <div className="mt-1 text-lg font-bold text-[#9A5B00] dark:text-[#F5A524] tabular-nums">
              {formatFcfa(session.pendingEscrowFcfa)}
            </div>
          </div>
          <div className="p-4 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)]">
            <div className="text-xs text-[var(--dropp-muted)]">{t.wallet.referralEarnedLabel}</div>
            <div className="mt-1 text-lg font-bold text-[var(--dropp-accent)] tabular-nums">
              {formatFcfa(session.referralBonusEarnedFcfa || 0)}
            </div>
          </div>
        </div>

        <section className="p-4 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--dropp-text)]">
              <Wallet className="w-4 h-4 text-[var(--dropp-accent)]" aria-hidden="true" />
              <span>{t.wallet.title}</span>
            </div>
            {isPremiumShop && (
              <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-500 text-[11px] font-bold">
                Retraits 0 FCFA (Premium)
              </span>
            )}
          </div>

          {savedMoMos.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {savedMoMos.map((acc) => (
                <button
                  key={acc.id}
                  type="button"
                  onClick={() => {
                    setWalletMethod(acc.provider);
                    setWalletPhone(acc.phone);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-[var(--dropp-bg)] border border-[var(--dropp-border)] hover:border-[var(--dropp-accent)] text-[11px] text-[var(--dropp-text)]"
                >
                  {acc.provider === 'orange_money' ? 'OM' : 'MoMo'} · {acc.phone}
                </button>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="number"
              min="500"
              step="500"
              value={walletAmount}
              onChange={(e) => setWalletAmount(e.target.value)}
              placeholder={t.wallet.amountPlaceholder}
              aria-label={t.wallet.amountPlaceholder}
              className="min-h-[44px] px-3.5 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-sm text-[var(--dropp-text)] tabular-nums focus:outline-none focus:border-[var(--dropp-accent)]"
            />
            <select
              value={walletMethod}
              onChange={(e) => setWalletMethod(e.target.value as 'mtn_momo' | 'orange_money')}
              aria-label={t.cart.paymentMethodLabel}
              className="min-h-[44px] px-3.5 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-sm text-[var(--dropp-text)] focus:outline-none focus:border-[var(--dropp-accent)]"
            >
              <option value="mtn_momo">{t.cart.methodMtn}</option>
              <option value="orange_money">{t.cart.methodOrange}</option>
            </select>
            <input
              type="tel"
              value={walletPhone}
              onChange={(e) => setWalletPhone(e.target.value)}
              placeholder={t.wallet.phoneLabel}
              aria-label={t.wallet.phoneLabel}
              className="min-h-[44px] px-3.5 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-sm text-[var(--dropp-text)] focus:outline-none focus:border-[var(--dropp-accent)]"
            />
          </div>

          {parsedAmt > 0 && (
            <div className="p-2.5 rounded-xl bg-[var(--dropp-bg)] border border-[var(--dropp-border)] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--dropp-muted)] tabular-nums">
              <span>
                Frais de retrait estimés :{' '}
                <strong className="text-[var(--dropp-text)]">{formatFcfa(withdrawFeePreview)}</strong>
              </span>
              <span>
                Net reçu :{' '}
                <strong className="text-[var(--dropp-accent)]">{formatFcfa(withdrawNetPreview)}</strong>
              </span>
            </div>
          )}

          {session.hasEscrowPin && (
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={withdrawPin}
              onChange={(e) => setWithdrawPin(e.target.value)}
              placeholder="Code PIN Escrow (requis pour retrait)"
              aria-label="Code PIN Escrow pour retrait"
              className="w-full min-h-[42px] px-3.5 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
            />
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={walletBusy}
              onClick={handleDeposit}
              className="min-h-[44px] rounded-xl bg-[var(--dropp-cta-bg)] hover:bg-[var(--dropp-cta-hover)] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-2"
            >
              <ArrowDownLeft className="w-4 h-4" aria-hidden="true" />
              <span>{t.wallet.depositBtn}</span>
            </button>
            <button
              type="button"
              disabled={walletBusy}
              onClick={handleWithdraw}
              className="min-h-[44px] rounded-xl bg-[var(--dropp-surface-alt)] border border-[var(--dropp-border-strong)] hover:border-[var(--dropp-accent)] disabled:opacity-50 text-[var(--dropp-text)] text-xs font-bold inline-flex items-center justify-center gap-2"
            >
              <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
              <span>{t.wallet.withdrawBtn}</span>
            </button>
          </div>

          {paymentMode === 'sandbox' && (
            <p className="text-[11px] text-[var(--dropp-muted)]">{t.wallet.simulatedNotice}</p>
          )}

          {depositGatewayHint && (
            <div className="p-3 rounded-xl bg-[var(--dropp-bg)] border border-[var(--dropp-accent)]/50 text-xs space-y-2">
              {depositGatewayHint.ussdPrompt && (
                <p className="font-mono text-[var(--dropp-accent)]">{depositGatewayHint.ussdPrompt}</p>
              )}
              {depositGatewayHint.paymentUrl && (
                <a
                  href={depositGatewayHint.paymentUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-[38px] px-4 rounded-xl bg-[var(--dropp-cta-bg)] text-white font-bold items-center"
                >
                  {t.cart.openPaymentLink}
                </a>
              )}
            </div>
          )}

          {walletMsg && (
            <p className="text-xs font-medium text-[#9A5B00] dark:text-[#F5A524]">{walletMsg}</p>
          )}
        </section>

        {onSetEscrowPin && (
          <section className="p-4 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-[var(--dropp-text)]">
                <Lock className="w-4 h-4 text-[var(--dropp-accent)]" aria-hidden="true" />
                <span>Code PIN Escrow (4–6 chiffres)</span>
              </div>
              <span
                className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                  session.hasEscrowPin
                    ? 'bg-emerald-500/15 text-emerald-500'
                    : 'bg-[var(--dropp-surface-alt)] text-[var(--dropp-muted)]'
                }`}
              >
                {session.hasEscrowPin ? 'Actif' : 'Non configuré'}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {session.hasEscrowPin && (
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={pinCurrentInput}
                  onChange={(e) => setPinCurrentInput(e.target.value)}
                  placeholder="PIN actuel"
                  aria-label="PIN actuel"
                  className="min-h-[42px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                />
              )}
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={pinNewInput}
                onChange={(e) => setPinNewInput(e.target.value)}
                placeholder="Nouveau PIN (4–6 chiffres)"
                aria-label="Nouveau PIN"
                className="min-h-[42px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={pinBusy || pinNewInput.trim().length < 4}
                onClick={async () => {
                  setPinBusy(true);
                  setPinMsg('');
                  const res = await onSetEscrowPin(
                    pinNewInput.trim(),
                    pinCurrentInput.trim() || undefined,
                    false
                  );
                  setPinBusy(false);
                  if (res.ok) {
                    setPinNewInput('');
                    setPinCurrentInput('');
                    setPinMsg('Code PIN Escrow enregistré.');
                  } else {
                    setPinMsg(res.error || 'Échec de mise à jour du PIN.');
                  }
                }}
                className="min-h-[38px] px-4 rounded-xl bg-[var(--dropp-cta-bg)] text-white text-xs font-bold disabled:opacity-50"
              >
                {session.hasEscrowPin ? 'Modifier le PIN' : 'Activer le PIN'}
              </button>
              {session.hasEscrowPin && (
                <button
                  type="button"
                  disabled={pinBusy || pinCurrentInput.trim().length < 4}
                  onClick={async () => {
                    setPinBusy(true);
                    setPinMsg('');
                    const res = await onSetEscrowPin('', pinCurrentInput.trim(), true);
                    setPinBusy(false);
                    if (res.ok) {
                      setPinCurrentInput('');
                      setPinMsg('Code PIN désactivé.');
                    } else {
                      setPinMsg(res.error || 'PIN actuel invalide.');
                    }
                  }}
                  className="min-h-[38px] px-3.5 rounded-xl bg-[var(--dropp-surface-alt)] border border-[var(--dropp-border)] text-xs font-semibold text-[var(--dropp-text)] disabled:opacity-50"
                >
                  Désactiver
                </button>
              )}
            </div>
            {pinMsg && <p className="text-xs text-[var(--dropp-accent)]">{pinMsg}</p>}
          </section>
        )}

        {onSaveMoMoAccounts && (
          <section className="p-4 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] space-y-3">
            <div className="text-sm font-semibold text-[var(--dropp-text)]">
              Comptes Mobile Money enregistrés ({savedMoMos.length})
            </div>
            {savedMoMos.length > 0 && (
              <div className="space-y-1.5">
                {savedMoMos.map((acc) => (
                  <div
                    key={acc.id}
                    className="p-2.5 rounded-xl bg-[var(--dropp-bg)] border border-[var(--dropp-border)] flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-[var(--dropp-text)]">
                        {acc.provider === 'orange_money' ? 'Orange Money' : 'MTN MoMo'} · {acc.phone}
                      </span>
                      <span className="text-[var(--dropp-muted)]"> ({acc.holderName})</span>
                    </div>
                    <button
                      type="button"
                      disabled={momoBusy}
                      aria-label={`Supprimer ${acc.phone}`}
                      onClick={async () => {
                        setMomoBusy(true);
                        await onSaveMoMoAccounts(savedMoMos.filter((m) => m.id !== acc.id));
                        setMomoBusy(false);
                      }}
                      className="p-1.5 text-[var(--dropp-muted)] hover:text-[#FCA5A5]"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select
                value={momoProvider}
                onChange={(e) => setMomoProvider(e.target.value as 'mtn_momo' | 'orange_money')}
                aria-label="Opérateur Mobile Money"
                className="min-h-[40px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
              >
                <option value="mtn_momo">MTN MoMo</option>
                <option value="orange_money">Orange Money</option>
              </select>
              <input
                type="tel"
                value={momoPhoneInput}
                onChange={(e) => setMomoPhoneInput(e.target.value)}
                placeholder="6XXXXXXXX"
                aria-label="Numéro MoMo à enregistrer"
                className="min-h-[40px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
              />
              <input
                type="text"
                value={momoHolderInput}
                onChange={(e) => setMomoHolderInput(e.target.value)}
                placeholder="Nom du titulaire"
                aria-label="Nom du titulaire MoMo"
                className="min-h-[40px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
              />
            </div>
            <button
              type="button"
              disabled={momoBusy || momoPhoneInput.trim().length < 8}
              onClick={async () => {
                setMomoBusy(true);
                const next: SavedMoMoAccount[] = [
                  ...savedMoMos,
                  {
                    id: `momo-${Date.now().toString(36)}`,
                    provider: momoProvider,
                    phone: momoPhoneInput.trim(),
                    holderName: momoHolderInput.trim() || session.displayName,
                  },
                ];
                const ok = await onSaveMoMoAccounts(next);
                setMomoBusy(false);
                if (ok) setMomoPhoneInput('');
              }}
              className="min-h-[38px] px-4 rounded-xl bg-[var(--dropp-surface-alt)] border border-[var(--dropp-border-strong)] hover:border-[var(--dropp-accent)] text-xs font-bold text-[var(--dropp-text)] inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5 text-[var(--dropp-accent)]" aria-hidden="true" />
              <span>Ajouter un compte MoMo / OM</span>
            </button>
          </section>
        )}

        {onSaveDeliveryHubs && (
          <section className="p-4 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--dropp-text)]">
              <MapPin className="w-4 h-4 text-[var(--dropp-accent)]" aria-hidden="true" />
              <span>Points de réception enregistrés ({savedHubs.length})</span>
            </div>
            {savedHubs.length > 0 && (
              <div className="space-y-1.5">
                {savedHubs.map((hub) => (
                  <div
                    key={hub.id}
                    className="p-2.5 rounded-xl bg-[var(--dropp-bg)] border border-[var(--dropp-border)] flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-[var(--dropp-text)]">
                        {hub.label} {hub.isDefault ? '· Par défaut' : ''}
                      </div>
                      <div className="text-[11px] text-[var(--dropp-muted)]">
                        {hub.city} ({hub.neighborhood}){hub.details ? ` · ${hub.details}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={hubBusy}
                      aria-label={`Supprimer ${hub.label}`}
                      onClick={async () => {
                        setHubBusy(true);
                        await onSaveDeliveryHubs(savedHubs.filter((h) => h.id !== hub.id));
                        setHubBusy(false);
                      }}
                      className="p-1.5 text-[var(--dropp-muted)] hover:text-[#FCA5A5]"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={hubLabel}
                onChange={(e) => setHubLabel(e.target.value)}
                placeholder="Nom (ex. Magasin Akwa)"
                aria-label="Nom du point de réception"
                className="min-h-[40px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
              />
              <select
                value={hubCity}
                onChange={(e) => setHubCity(e.target.value as DeliveryHub['city'])}
                aria-label={t.auth.cityLabel}
                className="min-h-[40px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
              >
                <option value="Douala">Douala</option>
                <option value="Yaoundé">Yaoundé</option>
                <option value="Bafoussam">Bafoussam</option>
              </select>
              <input
                type="text"
                value={hubNeighborhood}
                onChange={(e) => setHubNeighborhood(e.target.value)}
                placeholder={t.cart.neighborhoodLabel}
                aria-label={t.cart.neighborhoodLabel}
                className="min-h-[40px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
              />
              <input
                type="text"
                value={hubDetails}
                onChange={(e) => setHubDetails(e.target.value)}
                placeholder="Repère (ex. Face pharmacie)"
                aria-label="Repère d'adresse"
                className="min-h-[40px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
              />
            </div>
            <button
              type="button"
              disabled={hubBusy || !hubLabel.trim() || !hubNeighborhood.trim()}
              onClick={async () => {
                setHubBusy(true);
                const next: DeliveryHub[] = [
                  ...savedHubs,
                  {
                    id: `hub-${Date.now().toString(36)}`,
                    label: hubLabel.trim(),
                    city: hubCity,
                    neighborhood: hubNeighborhood.trim(),
                    details: hubDetails.trim(),
                    isDefault: savedHubs.length === 0,
                  },
                ];
                const ok = await onSaveDeliveryHubs(next);
                setHubBusy(false);
                if (ok) {
                  setHubLabel('');
                  setHubNeighborhood('');
                  setHubDetails('');
                }
              }}
              className="min-h-[38px] px-4 rounded-xl bg-[var(--dropp-surface-alt)] border border-[var(--dropp-border-strong)] hover:border-[var(--dropp-accent)] text-xs font-bold text-[var(--dropp-text)] inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5 text-[var(--dropp-accent)]" aria-hidden="true" />
              <span>Ajouter un point de réception</span>
            </button>
          </section>
        )}

        {myWithdrawals.length > 0 && (
          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--dropp-muted)]">
              {t.wallet.withdrawRequestsTitle}
            </h3>
            <div className="space-y-2">
              {myWithdrawals.map((w) => (
                <div
                  key={w.requestId}
                  className="p-3.5 rounded-xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-xs font-semibold text-[var(--dropp-text)]">
                      {w.method === 'orange_money' ? 'Orange Money' : 'MTN MoMo'} · {w.phone}
                    </div>
                    <div className="text-[11px] text-[var(--dropp-muted)]">
                      {w.requestId} ·{' '}
                      {w.status === 'approved'
                        ? t.wallet.statusApproved
                        : w.status === 'rejected'
                          ? t.wallet.statusRejected
                          : t.wallet.statusPending}
                      {w.note ? ` — ${w.note}` : ''}
                    </div>
                  </div>
                  <div className="text-sm font-bold text-[var(--dropp-accent)] tabular-nums shrink-0">
                    {formatFcfa(w.amountFcfa)}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="space-y-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--dropp-muted)]">
            {t.wallet.historyTitle}
          </h3>
          {transactions.length === 0 ? (
            <p className="text-xs text-[var(--dropp-muted)] py-4">{t.wallet.noTransactions}</p>
          ) : (
            <div className="space-y-2">
              {transactions.map((tx) => (
                <div
                  key={tx.txId}
                  className="p-3.5 rounded-xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[var(--dropp-text)]">
                      {txLabel(tx.type)}
                    </div>
                    <div className="text-[11px] text-[var(--dropp-muted)]">
                      {tx.methodLabel}
                      {tx.referenceId ? ` · ${tx.referenceId}` : ''}
                    </div>
                  </div>
                  <div
                    className={`text-sm font-bold tabular-nums shrink-0 ${
                      tx.amountFcfa >= 0 ? 'text-[var(--dropp-accent)]' : 'text-[var(--dropp-text)]'
                    }`}
                  >
                    {tx.amountFcfa >= 0 ? '+' : ''}
                    {formatFcfa(tx.amountFcfa)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    );
  }

  // section === 'notifs': Notifications, Preferences, Referral, App Rating, Help FAQ
  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div className="pt-3 space-y-5">
      {/* Notifications feed */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--dropp-text)]">
            <Bell className="w-4 h-4 text-[var(--dropp-accent)]" aria-hidden="true" />
            <span>
              {t.profile.tabNotifs} ({unreadCount})
            </span>
          </div>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={onMarkAllNotifsRead}
              className="text-xs font-semibold text-[var(--dropp-accent)] hover:underline"
            >
              {t.actions.save}
            </button>
          )}
        </div>
        <div className="space-y-2">
          {notifications.slice(0, 8).map((n) => (
            <button
              key={n.notifId}
              type="button"
              onClick={() => {
                onMarkNotifRead?.(n.notifId);
                onNavigateNotif?.(n);
              }}
              className={`w-full text-left p-3 rounded-xl border text-xs transition-colors ${
                n.read
                  ? 'bg-[var(--dropp-surface)] border-[var(--dropp-border)] text-[var(--dropp-muted)]'
                  : 'bg-[var(--dropp-surface)] border-[var(--dropp-accent)]/60 text-[var(--dropp-text)] hover:border-[var(--dropp-accent)]'
              }`}
            >
              <div className="font-semibold">{n.title}</div>
              <div className="mt-0.5 text-[11px] text-[var(--dropp-muted)]">{n.body}</div>
            </button>
          ))}
        </div>
      </section>

      {/* Notification preferences */}
      <section className="p-4 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] space-y-3">
        <h3 className="text-sm font-semibold text-[var(--dropp-text)]">{t.profile.notifPrefsTitle}</h3>
        {(
          [
            { key: 'orders', label: t.profile.notifOrders },
            { key: 'messages', label: t.profile.notifMessages },
            { key: 'following', label: t.profile.notifFollowing },
            { key: 'promos', label: t.profile.notifPromos },
          ] as const
        ).map((pref) => (
          <div key={pref.key} className="flex items-center justify-between gap-3">
            <span className="text-xs text-[var(--dropp-text)]">{pref.label}</span>
            <button
              type="button"
              role="switch"
              aria-checked={notifPrefs[pref.key]}
              aria-label={pref.label}
              onClick={() => onToggleNotifPref(pref.key)}
              className={`min-w-[48px] h-6 rounded-full p-0.5 transition-colors ${
                notifPrefs[pref.key] ? 'bg-[var(--dropp-cta-bg)]' : 'bg-[var(--dropp-border-strong)]'
              }`}
            >
              <span
                className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                  notifPrefs[pref.key] ? 'translate-x-6' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        ))}
      </section>

      {/* Referral apply (NOT shown for Admin) */}
      {allowWalletReferral && (
        <section className="p-4 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--dropp-text)]">
            <Gift className="w-4 h-4 text-[var(--dropp-accent)]" aria-hidden="true" />
            <span>{t.profile.referralLabel}: {session.referralCode}</span>
          </div>
          <p className="text-xs text-[var(--dropp-muted)]">{t.profile.referralHint}</p>
          {session.referredByCode ? (
            <p className="text-xs font-semibold text-[var(--dropp-accent)]">
              Code actif : {session.referredByCode}
            </p>
          ) : (
            <div className="flex gap-2">
              <input
                type="text"
                value={referralInput}
                onChange={(e) => setReferralInput(e.target.value)}
                placeholder={t.profile.referralApplyPlaceholder}
                className="flex-1 min-h-[42px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)] placeholder:text-[var(--dropp-muted)] focus:outline-none focus:border-[var(--dropp-accent)]"
              />
              <button
                type="button"
                onClick={async () => {
                  const ok = await onApplyReferralCode(referralInput);
                  setReferralFeedback(ok ? 'ok' : 'err');
                }}
                className="min-h-[42px] px-4 rounded-xl bg-[var(--dropp-cta-bg)] hover:bg-[var(--dropp-cta-hover)] text-white text-xs font-bold"
              >
                {t.profile.referralApplyBtn}
              </button>
            </div>
          )}
          {referralFeedback === 'err' && (
            <p className="text-xs text-[#B42328] dark:text-[#FCA5A5]">DROPP-XXXXX requis</p>
          )}
        </section>
      )}

      {/* App rating */}
      <section className="p-4 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] space-y-2.5">
        <h3 className="text-sm font-semibold text-[var(--dropp-text)]">{t.profile.appRatingTitle}</h3>
        <div className="flex items-center gap-2">
          {[1, 2, 3, 4, 5].map((star) => (
            <button
              key={star}
              type="button"
              onClick={() => onSubmitAppRating(star)}
              aria-label={`${star}/5`}
              className="min-w-[44px] min-h-[44px] rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] flex items-center justify-center hover:border-[#F5A524]"
            >
              <Star
                className={`w-5 h-5 ${
                  star <= appRating ? 'text-[#F5A524] fill-[#F5A524]' : 'text-[var(--dropp-muted)]'
                }`}
                aria-hidden="true"
              />
            </button>
          ))}
        </div>
        {appRating > 0 && (
          <p className="text-xs text-[var(--dropp-accent)] font-medium">
            {t.profile.appRatingSubmitted} ({appRating}/5)
          </p>
        )}
      </section>

      {/* Help & Support FAQ */}
      <section className="p-4 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-[var(--dropp-text)]">
          <HelpCircle className="w-4 h-4 text-[var(--dropp-accent)]" aria-hidden="true" />
          <span>{t.profile.helpTitle}</span>
        </div>
        <div className="space-y-2 text-xs">
          <div>
            <div className="font-semibold text-[var(--dropp-text)]">{t.profile.helpFaq1Q}</div>
            <p className="text-[var(--dropp-muted)] mt-0.5 leading-relaxed">{t.profile.helpFaq1A}</p>
          </div>
          <div className="pt-2 border-t border-[var(--dropp-border)]">
            <div className="font-semibold text-[var(--dropp-text)]">{t.profile.helpFaq2Q}</div>
            <p className="text-[var(--dropp-muted)] mt-0.5 leading-relaxed">{t.profile.helpFaq2A}</p>
          </div>
        </div>
      </section>
    </div>
  );
};
