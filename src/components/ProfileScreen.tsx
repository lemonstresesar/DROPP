import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BadgeCheck,
  Bookmark,
  Camera,
  Clock,
  Download,
  Globe,
  LogOut,
  MapPin,
  MessageSquare,
  Monitor,
  Moon,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Store,
  Sun,
  Wallet,
  Zap,
} from 'lucide-react';
import type { ThemePreference } from '../hooks/useTheme';
import type { DroppDictionary } from '../i18n/translations';
import type {
  AppNotification,
  DeliveryHub,
  DisputeRecord,
  FeedPost,
  LanguageCode,
  NotificationPrefs,
  OrderRecord,
  PaymentMethod,
  SavedMoMoAccount,
  ShopProfile,
  UserSession,
  WalletTransaction,
  WithdrawalRequestRecord,
} from '../types/dropp';
import { formatCompactCount, formatFcfa } from '../utils/formatters';
import { buildCloudinaryMediaUrl, uploadSignedMediaWithProgress } from '../utils/cloudinary';
import { isPostDeleted, isPostInTombstoneWindow, REFERRAL_BONUS_FCFA } from '../utils/commerce';
import {
  canRequestVendorKyc,
  canSendMessage,
  canUseWalletAndReferral,
  canViewOwnSalesOrders,
  isAdminUser,
  isApprovedVendorUser,
  isPendingVendorUser,
  isSuspendedVendor,
} from '../utils/permissions';
import { WalletAndOrdersPanel } from './WalletAndOrdersPanel';
import { DEMO_MODE } from '../demo/config';
import { DemoModeBadge } from './DemoModeBadge';

interface ProfileScreenProps {
  t: DroppDictionary;
  lang: LanguageCode;
  onChangeLang: (lang: LanguageCode) => void;
  themePref: ThemePreference;
  onChangeTheme: (pref: ThemePreference) => void;
  palette?: string;
  onTogglePalette?: () => void;
  session: UserSession | null;
  paymentMode?: 'sandbox' | 'live';
  firebaseUid: string | null;
  profileLoading: boolean;
  profileError: string | null;
  onRetryProfile: () => void;
  isOnline: boolean;
  viewedShop: ShopProfile | null;
  shops: ShopProfile[];
  posts: FeedPost[];
  likedIds: string[];
  bookmarkedIds: string[];
  followedShopIds: string[];
  orders: OrderRecord[];
  transactions: WalletTransaction[];
  withdrawalRequests: WithdrawalRequestRecord[];
  notifications: AppNotification[];
  notifPrefs: NotificationPrefs;
  appRating: number;
  subTab?: 'posts' | 'products' | 'info' | 'orders' | 'wallet' | 'notifs';
  onSubTabChange?: (tab: 'posts' | 'products' | 'info' | 'orders' | 'wallet' | 'notifs') => void;
  dataSaver: boolean;
  manualDataSaver: boolean;
  onToggleDataSaver: () => void;
  pwaInstallable: boolean;
  pwaInstalled: boolean;
  pwaIsIOS: boolean;
  onInstallPwa: () => void;
  onOpenAuth: () => void;
  onSignOut: () => void;
  onWatchPost: (postId: string) => void;
  onOpenProductDetail: (post: FeedPost) => void;
  onClearViewedShop: () => void;
  onMessageShop: (shop: ShopProfile) => void;
  onOpenVendorStudio: (tab?: 'publish' | 'orders' | 'stories' | 'kyc' | 'promos' | 'stats' | 'settings') => void;
  onOpenAdminConsole: () => void;
  onUpdateProfileAvatar?: (avatarUrl: string) => Promise<boolean>;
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
  onResetDemo?: () => void;
}

export const ProfileScreen: React.FC<ProfileScreenProps> = ({
  t,
  lang,
  onChangeLang,
  themePref,
  onChangeTheme,
  session,
  paymentMode = 'sandbox',
  firebaseUid,
  profileLoading,
  profileError,
  onRetryProfile,
  isOnline,
  viewedShop,
  shops,
  posts,
  likedIds,
  bookmarkedIds,
  followedShopIds,
  orders,
  transactions,
  withdrawalRequests,
  notifications,
  notifPrefs,
  appRating,
  subTab,
  onSubTabChange,
  dataSaver,
  manualDataSaver,
  onToggleDataSaver,
  pwaInstallable,
  pwaInstalled,
  pwaIsIOS,
  onInstallPwa,
  onOpenAuth,
  onSignOut,
  onWatchPost,
  onOpenProductDetail,
  onClearViewedShop,
  onMessageShop,
  onOpenVendorStudio,
  onOpenAdminConsole,
  onUpdateProfileAvatar,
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
  onResetDemo,
}) => {
  const [internalTab, setInternalTab] = useState<
    'posts' | 'products' | 'info' | 'orders' | 'wallet' | 'notifs'
  >('posts');
  const profileTab = subTab ?? internalTab;
  const setProfileTab = onSubTabChange ?? setInternalTab;
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [confirmResetDemo, setConfirmResetDemo] = useState(false);

  const activeShop = viewedShop;
  const myShop = useMemo(
    () =>
      session?.shopId
        ? shops.find((s) => s.shopId === session.shopId || s.ownerId === session.uid) || null
        : null,
    [session, shops]
  );

  const shopPosts = useMemo(() => {
    const visible = posts.filter((p) => !isPostDeleted(p) || isPostInTombstoneWindow(p));
    if (activeShop) return visible.filter((p) => p.shopId === activeShop.shopId);
    if (session?.shopId) return visible.filter((p) => p.shopId === session.shopId);
    return visible.filter((p) => bookmarkedIds.includes(p.postId));
  }, [activeShop, session, posts, bookmarkedIds]);

  const roleLabel = isAdminUser(session)
    ? t.profile.roleAdmin
    : session?.role === 'vendor'
    ? t.profile.roleVendor
    : t.profile.roleClient;

  const availableTabs = useMemo(() => {
    if (activeShop) {
      return [
        { id: 'posts' as const, label: t.profile.tabPosts },
        { id: 'products' as const, label: t.profile.tabProducts },
        { id: 'info' as const, label: t.profile.tabInfo },
      ];
    }
    if (session && isAdminUser(session)) {
      return [{ id: 'notifs' as const, label: t.profile.tabNotifs }];
    }
    if (session) {
      return [
        { id: 'posts' as const, label: t.profile.tabPosts },
        { id: 'orders' as const, label: t.profile.tabOrders },
        { id: 'wallet' as const, label: t.profile.tabWallet },
        { id: 'notifs' as const, label: t.profile.tabNotifs },
      ];
    }
    return [
      { id: 'posts' as const, label: t.profile.tabPosts },
      { id: 'products' as const, label: t.profile.tabProducts },
      { id: 'info' as const, label: t.profile.tabInfo },
    ];
  }, [activeShop, session, t]);

  const effectiveTab = availableTabs.some((item) => item.id === profileTab)
    ? profileTab
    : availableTabs[0]?.id || 'posts';

  const isApprovedVendor = isApprovedVendorUser(session);
  const isPendingVendor = isPendingVendorUser(session);
  const isSuspended = isSuspendedVendor(session);
  const showShopNegotiateBtn = !session || canSendMessage(session);

  return (
    <div className="h-full overflow-y-auto bg-[var(--dropp-bg)] pb-28 lg:pb-12">
      <div className="max-w-2xl mx-auto px-4 pt-6 space-y-6">
        {DEMO_MODE && (
          <div className="flex justify-center">
            <DemoModeBadge lang={lang} />
          </div>
        )}
        {activeShop && (
          <button
            type="button"
            onClick={onClearViewedShop}
            className="min-h-[44px] text-xs font-semibold text-[var(--dropp-muted)] hover:text-[var(--dropp-text)] inline-flex items-center gap-1.5"
          >
            <span>← {t.profile.backToMyProfile}</span>
          </button>
        )}

        {/* Profile Card / Header */}
        {activeShop ? (
          <section className="p-6 rounded-3xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] flex flex-col items-center text-center space-y-4 shadow-xl">
            <img
              src={buildCloudinaryMediaUrl(activeShop.avatarUrl, {
                dataSaver,
                isThumbnail: true,
              })}
              alt={activeShop.name}
              referrerPolicy="no-referrer"
              className="w-24 h-24 rounded-full object-cover border-4 border-black shadow-md"
            />
            <div className="space-y-1">
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                <h1 className="text-xl font-bold text-[var(--dropp-text)]">{activeShop.name}</h1>
                {activeShop.isCertified && (
                  <BadgeCheck className="w-5 h-5 text-[var(--dropp-accent)]" aria-hidden="true" />
                )}
                {activeShop.certTier && activeShop.certTier !== 'standard' && (
                  <span className="px-2 py-0.5 rounded-md bg-[#F5A524]/15 text-[#F5A524] border border-[#F5A524]/40 text-[10px] font-bold uppercase">
                    {activeShop.certTier.replace('_', ' ')}
                  </span>
                )}
                {activeShop.isPremium && (
                  <span className="px-2 py-0.5 rounded-md bg-[var(--dropp-cta-bg)]/15 text-[var(--dropp-accent)] border border-[var(--dropp-accent)]/40 text-[10px] font-bold uppercase">
                    Premium
                  </span>
                )}
              </div>
              <p className="text-xs text-[var(--dropp-muted)]">
                {activeShop.handle} · {activeShop.city} ({activeShop.neighborhood})
              </p>
            </div>

            <div className="grid grid-cols-3 gap-6 w-full py-3 border-y border-[var(--dropp-border)]">
              <div>
                <div className="text-base font-bold text-[var(--dropp-text)] tabular-nums">
                  {formatCompactCount(activeShop.followingCount, lang)}
                </div>
                <div className="text-[11px] text-[var(--dropp-muted)]">{t.profile.followingCount}</div>
              </div>
              <div>
                <div className="text-base font-bold text-[var(--dropp-text)] tabular-nums">
                  {formatCompactCount(activeShop.followersCount, lang)}
                </div>
                <div className="text-[11px] text-[var(--dropp-muted)]">{t.profile.followersCount}</div>
              </div>
              <div>
                <div className="text-base font-bold text-[var(--dropp-text)] tabular-nums">
                  {formatCompactCount(activeShop.likesCount, lang)}
                </div>
                <div className="text-[11px] text-[var(--dropp-muted)]">{t.profile.likesCount}</div>
              </div>
            </div>

            <p className="text-xs text-[var(--dropp-muted)] leading-relaxed">{activeShop.bio}</p>

            {showShopNegotiateBtn && (
              <button
                type="button"
                onClick={() => onMessageShop(activeShop)}
                className="w-full sm:w-auto min-h-[44px] px-6 rounded-xl bg-[var(--dropp-cta-bg)] hover:bg-[var(--dropp-cta-hover)] text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors shadow-md shadow-[var(--dropp-accent)]/25"
              >
                <MessageSquare className="w-4 h-4" aria-hidden="true" />
                <span>{t.product.negotiateBtn}</span>
              </button>
            )}
          </section>
        ) : session ? (
          <section className="relative p-6 rounded-3xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] flex flex-col items-center text-center space-y-4 shadow-xl">
            <button
              type="button"
              onClick={onSignOut}
              aria-label={t.auth.signOut}
              className="self-end min-h-[38px] px-3 rounded-xl bg-[var(--dropp-surface-alt)] hover:border-[var(--dropp-border-strong)] border border-[var(--dropp-border)] text-xs font-medium text-[var(--dropp-text)] inline-flex items-center gap-1.5 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.auth.signOut}</span>
            </button>

            <div className="relative">
              {session.avatarUrl || myShop?.avatarUrl ? (
                <img
                  src={buildCloudinaryMediaUrl(session.avatarUrl || myShop?.avatarUrl || '', {
                    dataSaver,
                    isThumbnail: true,
                  })}
                  alt={session.displayName}
                  referrerPolicy="no-referrer"
                  className="w-24 h-24 rounded-full object-cover border-4 border-black shadow-md"
                />
              ) : (
                <div className="w-24 h-24 rounded-full bg-[var(--dropp-surface-alt)] border-4 border-[var(--dropp-border-strong)] flex items-center justify-center text-2xl font-bold text-[var(--dropp-text)] shadow-inner">
                  {session.displayName.slice(0, 2).toUpperCase()}
                </div>
              )}
              {onUpdateProfileAvatar && isOnline && (
                <label
                  htmlFor="profile-avatar-upload"
                  title="Changer la photo de profil"
                  aria-label="Changer la photo de profil"
                  className="absolute bottom-0 right-0 w-8 h-8 rounded-full bg-[var(--dropp-cta-bg)] hover:bg-[var(--dropp-cta-hover)] text-white flex items-center justify-center shadow-lg cursor-pointer border-2 border-[var(--dropp-surface)]"
                >
                  <Camera className={`w-3.5 h-3.5 ${avatarUploading ? 'animate-pulse' : ''}`} aria-hidden="true" />
                  <input
                    id="profile-avatar-upload"
                    type="file"
                    accept="image/*"
                    disabled={avatarUploading}
                    className="sr-only"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      setAvatarUploading(true);
                      const res = await uploadSignedMediaWithProgress(file, 'image', 'avatar');
                      if (res.ok) {
                        await onUpdateProfileAvatar(res.url);
                      }
                      setAvatarUploading(false);
                    }}
                  />
                </label>
              )}
            </div>

            <div className="space-y-1">
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                <h1 className="text-xl font-bold text-[var(--dropp-text)]">{session.displayName}</h1>
                {session.isCertified && (
                  <BadgeCheck className="w-5 h-5 text-[var(--dropp-accent)] shrink-0" aria-hidden="true" />
                )}
              </div>
              <p className="text-xs text-[var(--dropp-muted)] break-all">
                {session.email} · <span className="font-semibold text-[var(--dropp-text)]">{roleLabel}</span> · {session.city}
              </p>
              {myShop?.bio && (
                <p className="text-xs text-[var(--dropp-muted)] max-w-md mx-auto pt-1 leading-relaxed">
                  {myShop.bio}
                </p>
              )}
            </div>

            {!isAdminUser(session) && (
              <div className="grid grid-cols-3 gap-6 w-full py-3 border-y border-[var(--dropp-border)]">
                <div>
                  <div className="text-base font-bold text-[var(--dropp-text)] tabular-nums">
                    {formatCompactCount(
                      myShop ? myShop.followingCount : followedShopIds.length,
                      lang
                    )}
                  </div>
                  <div className="text-[11px] text-[var(--dropp-muted)]">
                    {t.profile.followingCount}
                  </div>
                </div>
                <div>
                  <div className="text-base font-bold text-[var(--dropp-text)] tabular-nums">
                    {formatCompactCount(myShop ? myShop.followersCount : 0, lang)}
                  </div>
                  <div className="text-[11px] text-[var(--dropp-muted)]">
                    {t.profile.followersCount}
                  </div>
                </div>
                <div>
                  <div className="text-base font-bold text-[var(--dropp-text)] tabular-nums">
                    {formatCompactCount(myShop ? myShop.likesCount : likedIds.length, lang)}
                  </div>
                  <div className="text-[11px] text-[var(--dropp-muted)]">
                    {t.profile.likesCount}
                  </div>
                </div>
              </div>
            )}

            {isPendingVendor && (
              <div className="w-full p-3.5 rounded-xl bg-[#F5A524]/15 border border-[#F5A524]/40 flex items-start gap-2.5 text-left text-xs text-[#9A5B00] dark:text-[#FCD34D]">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{t.profile.vendorPendingBanner}</span>
              </div>
            )}

            {isSuspended && (
              <div className="w-full p-3.5 rounded-xl bg-[#E5484D]/15 border border-[#E5484D]/40 flex items-start gap-2.5 text-left text-xs text-[#B42328] dark:text-[#FCA5A5]">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{t.profile.vendorSuspendedBanner}</span>
              </div>
            )}

            {/* Quick Actions (Vendor Studio / Admin) */}
            {(isApprovedVendor ||
              canViewOwnSalesOrders(session) ||
              isPendingVendor ||
              isAdminUser(session)) && (
              <div className="w-full flex flex-wrap justify-center gap-2 pt-1">
                {isApprovedVendor && (
                  <button
                    type="button"
                    onClick={() => onOpenVendorStudio('publish')}
                    className="min-h-[44px] px-4 rounded-xl bg-[var(--dropp-cta-bg)] hover:bg-[var(--dropp-cta-hover)] text-white text-xs font-bold inline-flex items-center gap-2 transition-colors shadow-md shadow-[var(--dropp-accent)]/20"
                  >
                    <Store className="w-4 h-4" aria-hidden="true" />
                    <span>{t.profile.openVendorStudioBtn}</span>
                  </button>
                )}

                {!isApprovedVendor && canViewOwnSalesOrders(session) && (
                  <button
                    type="button"
                    onClick={() => onOpenVendorStudio('orders')}
                    className="min-h-[44px] px-4 rounded-xl bg-[var(--dropp-surface-alt)] border border-[var(--dropp-border-strong)] text-[var(--dropp-text)] text-xs font-semibold inline-flex items-center gap-2 transition-colors"
                  >
                    <Store className="w-4 h-4 text-[var(--dropp-accent)]" aria-hidden="true" />
                    <span>{t.profile.openVendorOrdersReadOnlyBtn}</span>
                  </button>
                )}

                {!isApprovedVendor && isPendingVendor && (
                  <button
                    type="button"
                    onClick={() => onOpenVendorStudio('kyc')}
                    className="min-h-[44px] px-4 rounded-xl bg-[var(--dropp-surface-alt)] border border-[#F5A524]/40 text-[var(--dropp-text)] text-xs font-semibold inline-flex items-center gap-2 transition-colors"
                  >
                    <Store className="w-4 h-4 text-[#F5A524]" aria-hidden="true" />
                    <span>{t.sheets.openKycModal}</span>
                  </button>
                )}

                {isAdminUser(session) && (
                  <button
                    type="button"
                    onClick={onOpenAdminConsole}
                    className="min-h-[44px] px-4 rounded-xl bg-[var(--dropp-surface-alt)] border border-[var(--dropp-accent)]/60 hover:border-[var(--dropp-accent)] text-[var(--dropp-text)] text-xs font-bold inline-flex items-center gap-2 transition-colors"
                  >
                    <ShieldCheck className="w-4 h-4 text-[var(--dropp-accent)]" aria-hidden="true" />
                    <span>{t.profile.openAdminBtn}</span>
                  </button>
                )}
              </div>
            )}

            {/* Wallet & Referral summary cards (NOT shown for Admin) */}
            {canUseWalletAndReferral(session) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setProfileTab('wallet')}
                  className="p-4 rounded-2xl bg-[var(--dropp-surface-alt)] border border-[var(--dropp-border)] hover:border-[var(--dropp-border-strong)] flex items-center justify-between gap-3 text-left transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Wallet className="w-5 h-5 text-[var(--dropp-accent)] shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <div className="text-xs text-[var(--dropp-muted)] truncate">{t.profile.walletLabel}</div>
                      <div className="text-base font-bold text-[var(--dropp-text)] tabular-nums">
                        {formatFcfa(session.walletBalanceFcfa)}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-[10px] text-[var(--dropp-muted)] block">{t.profile.escrowLabel}</span>
                    <span className="text-xs font-bold text-[var(--dropp-text)] tabular-nums">{formatFcfa(session.pendingEscrowFcfa)}</span>
                  </div>
                </button>

                <div className="p-4 rounded-2xl bg-[var(--dropp-surface-alt)] border border-[var(--dropp-border)] flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs text-[var(--dropp-muted)] truncate">{t.profile.referralLabel}</div>
                    <div className="text-sm font-bold text-[var(--dropp-text)] font-mono tracking-wide mt-0.5 truncate">
                      {session.referralCode}
                    </div>
                  </div>
                  <span className="text-[11px] font-semibold text-[var(--dropp-accent)] bg-[var(--dropp-cta-bg)]/10 px-2.5 py-1 rounded-lg shrink-0">
                    +{formatFcfa(REFERRAL_BONUS_FCFA)}
                  </span>
                </div>
              </div>
            )}
          </section>
        ) : firebaseUid ? (
          <section className="p-6 rounded-3xl bg-[var(--dropp-surface)] border border-[#E5484D]/50 text-center space-y-4 shadow-xl">
            <AlertCircle className="w-10 h-10 text-[#FCA5A5] mx-auto" aria-hidden="true" />
            <h1 className="text-lg font-bold text-[var(--dropp-text)]">{t.errors.profileLoadTitle}</h1>
            <p className="text-xs text-[var(--dropp-muted)] max-w-md mx-auto leading-relaxed">
              {profileError || t.errors.profileLoadDesc}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                disabled={profileLoading}
                onClick={onRetryProfile}
                className="min-h-[44px] px-5 rounded-xl bg-[var(--dropp-cta-bg)] hover:bg-[var(--dropp-cta-hover)] text-white font-bold text-xs inline-flex items-center gap-2 disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${profileLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
                <span>{t.errors.retry}</span>
              </button>
              <button
                type="button"
                onClick={onSignOut}
                className="min-h-[44px] px-5 rounded-xl bg-[var(--dropp-surface-alt)] border border-[var(--dropp-border)] text-[var(--dropp-text)] font-semibold text-xs inline-flex items-center gap-2"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
                <span>{t.auth.signOut}</span>
              </button>
            </div>
          </section>
        ) : (
          <section className="p-8 rounded-3xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] text-center space-y-4 shadow-xl">
            <h1 className="text-xl font-bold text-[var(--dropp-text)]">{t.profile.visitorTitle}</h1>
            <p className="text-sm text-[var(--dropp-muted)] max-w-md mx-auto leading-relaxed">{t.profile.visitorSubtitle}</p>
            <button
              type="button"
              onClick={onOpenAuth}
              className="min-h-[48px] px-8 rounded-xl bg-[var(--dropp-cta-bg)] hover:bg-[var(--dropp-cta-hover)] text-white font-bold text-sm transition-colors shadow-lg shadow-[var(--dropp-accent)]/25"
            >
              {t.profile.loginCta}
            </button>
          </section>
        )}

        {/* Profile Navigation Tabs */}
        <div>
          <div className="flex border-b border-[var(--dropp-border)] overflow-x-auto no-scrollbar">
            {availableTabs.map((tabItem) => {
              const active = effectiveTab === tabItem.id;
              return (
                <button
                  key={tabItem.id}
                  type="button"
                  onClick={() => setProfileTab(tabItem.id)}
                  className={`flex-1 min-w-fit min-h-[44px] px-4 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-[var(--dropp-accent)] text-[var(--dropp-text)]'
                      : 'border-transparent text-[var(--dropp-muted)] hover:text-[var(--dropp-text)]'
                  }`}
                >
                  {tabItem.label}
                </button>
              );
            })}
          </div>

          {effectiveTab === 'posts' && (
            <div className="pt-4">
              {!activeShop && !session?.shopId && (
                <div className="flex items-center gap-1.5 text-xs text-[var(--dropp-muted)] mb-3 px-1">
                  <Bookmark className="w-3.5 h-3.5 text-[var(--dropp-accent)]" aria-hidden="true" />
                  <span>{t.profile.savedItemsTitle}</span>
                </div>
              )}
              {shopPosts.length === 0 ? (
                <div className="py-16 text-center space-y-2">
                  <Bookmark className="w-8 h-8 text-[var(--dropp-muted)] mx-auto opacity-40" aria-hidden="true" />
                  <p className="text-xs text-[var(--dropp-muted)]">
                    {activeShop ? t.profile.emptyPosts : t.profile.emptyBookmarks}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-1.5 rounded-2xl overflow-hidden">
                  {shopPosts.map((post) => {
                    const isTombstone = isPostInTombstoneWindow(post);
                    const isUnavailable = !isTombstone && post.isAvailable === false;
                    return (
                    <button
                      key={post.postId}
                      type="button"
                      disabled={isTombstone}
                      onClick={() => {
                        if (!isTombstone) onWatchPost(post.postId);
                      }}
                      className="relative aspect-[3/4] bg-black overflow-hidden group rounded-xl border border-[var(--dropp-border)] disabled:opacity-70"
                    >
                      <img
                        src={buildCloudinaryMediaUrl(post.posterUrl, {
                          dataSaver,
                          isThumbnail: true,
                        })}
                        alt={post.title}
                        referrerPolicy="no-referrer"
                        className={`w-full h-full object-cover ${isTombstone ? 'grayscale opacity-45' : 'group-hover:scale-105 transition-transform duration-300'}`}
                      />
                      <span className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/85 to-transparent pointer-events-none" aria-hidden="true" />
                      {isTombstone ? (
                        <span className="absolute inset-x-1.5 bottom-2 px-1.5 py-0.5 rounded bg-[#E5484D]/85 text-white text-[10px] font-bold text-center">
                          {t.vendor.deletedTombstone}
                        </span>
                      ) : (
                        <span className="absolute bottom-2 left-2 text-[11px] font-bold text-[var(--dropp-accent)] drop-shadow tabular-nums">
                          {formatFcfa(post.priceFcfa)}
                        </span>
                      )}
                      {isUnavailable && (
                        <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-amber-500/90 text-black text-[9px] font-bold">
                          {t.vendor.unavailableBadge}
                        </span>
                      )}
                      {!isTombstone && (
                        <Play
                          className="w-4 h-4 text-white/90 absolute top-2 right-2 drop-shadow"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {effectiveTab === 'products' && (
            <div className="pt-4 space-y-3">
              {shopPosts.map((post) => {
                const isTombstone = isPostInTombstoneWindow(post);
                const isUnavailable = !isTombstone && post.isAvailable === false;
                return (
                <button
                  key={post.postId}
                  type="button"
                  disabled={isTombstone}
                  onClick={() => {
                    if (!isTombstone) onOpenProductDetail(post);
                  }}
                  className="w-full p-3.5 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] flex items-center gap-3.5 text-left hover:border-[var(--dropp-border-strong)] transition-colors disabled:opacity-65"
                >
                  <img
                    src={buildCloudinaryMediaUrl(post.posterUrl, {
                      dataSaver,
                      isThumbnail: true,
                    })}
                    alt={post.title}
                    referrerPolicy="no-referrer"
                    className={`w-14 h-16 rounded-xl object-cover shrink-0 bg-black ${isTombstone ? 'grayscale' : ''}`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-semibold text-[var(--dropp-text)]">{post.title}</span>
                      {isTombstone && (
                        <span className="px-1.5 py-0.5 rounded bg-[#E5484D]/15 text-[#FCA5A5] text-[10px] font-bold">
                          {t.vendor.deletedTombstone}
                        </span>
                      )}
                      {isUnavailable && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-400 text-[10px] font-bold">
                          {t.vendor.unavailableBadge}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[var(--dropp-muted)] mt-1 tabular-nums flex items-center gap-2">
                      <span className="font-bold text-[var(--dropp-accent)] text-sm">{formatFcfa(post.priceFcfa)}</span>
                      <span>·</span>
                      <span>{t.feed.moqLabel} {post.moq} {t.sheets.pcsUnit}</span>
                    </div>
                  </div>
                </button>
                );
              })}
            </div>
          )}

          {effectiveTab === 'info' && (
            <div className="pt-4 space-y-4">
              {activeShop ? (
                <>
                  <div className="p-5 rounded-3xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] grid grid-cols-3 gap-4 text-center">
                    <div>
                      <div className="text-lg font-bold text-[var(--dropp-text)] tabular-nums">{activeShop.rating}/5</div>
                      <div className="text-xs text-[var(--dropp-muted)] mt-0.5">{t.profile.shopStatsRating}</div>
                    </div>
                    <div>
                      <div className="text-lg font-bold text-[var(--dropp-text)] tabular-nums">{activeShop.salesCount}</div>
                      <div className="text-xs text-[var(--dropp-muted)] mt-0.5">{t.profile.shopStatsSales}</div>
                    </div>
                    <div>
                      <div className="text-lg font-bold text-[var(--dropp-text)] tabular-nums">{activeShop.responseRate}%</div>
                      <div className="text-xs text-[var(--dropp-muted)] mt-0.5">{t.profile.shopStatsResponse}</div>
                    </div>
                  </div>
                  {(activeShop.openingHours || (activeShop.warehouses && activeShop.warehouses.length > 0)) && (
                    <div className="p-4 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] space-y-2.5 text-xs">
                      {activeShop.openingHours && (
                        <div className="flex items-center gap-2 text-[var(--dropp-text)]">
                          <Clock className="w-4 h-4 text-[var(--dropp-accent)] shrink-0" aria-hidden="true" />
                          <span>Horaires : {activeShop.openingHours}</span>
                        </div>
                      )}
                      {activeShop.warehouses && activeShop.warehouses.length > 0 && (
                        <div className="space-y-1.5 pt-1">
                          <div className="font-semibold text-[var(--dropp-text)]">Entrepôts & Dépôts</div>
                          {activeShop.warehouses.map((w, idx) => (
                            <div key={idx} className="flex items-start gap-2 text-[var(--dropp-muted)]">
                              <MapPin className="w-3.5 h-3.5 text-[var(--dropp-accent)] shrink-0 mt-0.5" aria-hidden="true" />
                              <span>
                                <strong className="text-[var(--dropp-text)]">{w.name}</strong> · {w.city} ({w.address})
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <div className="p-5 rounded-3xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] text-center text-xs text-[var(--dropp-muted)]">
                  {t.tagline}
                </div>
              )}
            </div>
          )}

          {!activeShop && session && (effectiveTab === 'orders' || effectiveTab === 'wallet' || effectiveTab === 'notifs') && (
            <div className="pt-4">
              <WalletAndOrdersPanel
                t={t}
                section={effectiveTab}
                session={session}
                paymentMode={paymentMode}
                isOnline={isOnline}
                isPremiumShop={Boolean(myShop?.isPremium)}
                orders={orders}
                posts={posts}
                transactions={transactions}
                withdrawalRequests={withdrawalRequests}
                notifications={notifications}
                notifPrefs={notifPrefs}
                appRating={appRating}
                onCancelOrder={onCancelOrder}
                onConfirmDelivery={onConfirmDelivery}
                onRetryOrderPayment={onRetryOrderPayment}
                onOpenDispute={onOpenDispute}
                onRateOrder={onRateOrder}
                onSubmitStructuredReview={onSubmitStructuredReview}
                onReorder={onReorder}
                onOpenCart={onOpenCart}
                onDeposit={onDeposit}
                onWithdraw={onWithdraw}
                onSetEscrowPin={onSetEscrowPin}
                onSaveDeliveryHubs={onSaveDeliveryHubs}
                onSaveMoMoAccounts={onSaveMoMoAccounts}
                onToggleNotifPref={onToggleNotifPref}
                onMarkNotifRead={onMarkNotifRead}
                onNavigateNotif={onNavigateNotif}
                onMarkAllNotifsRead={onMarkAllNotifsRead}
                onApplyReferralCode={onApplyReferralCode}
                onSubmitAppRating={onSubmitAppRating}
              />
            </div>
          )}
        </div>

        {/* App Settings & Preferences */}
        <section className="pt-6 border-t border-[var(--dropp-border)] space-y-3.5">
          <h2 className="text-sm font-semibold text-[var(--dropp-text)]">{t.profile.settingsTitle}</h2>

          {/* Theme Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)]">
            <div className="flex items-center gap-3">
              {themePref === 'light' ? (
                <Sun className="w-4 h-4 text-[var(--dropp-accent)] shrink-0" aria-hidden="true" />
              ) : themePref === 'system' ? (
                <Monitor className="w-4 h-4 text-[var(--dropp-accent)] shrink-0" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4 text-[var(--dropp-accent)] shrink-0" aria-hidden="true" />
              )}
              <span className="text-xs font-semibold text-[var(--dropp-text)]">{t.profile.themeLabel}</span>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--dropp-bg)] border border-[var(--dropp-border)]">
              {(
                [
                  { id: 'dark' as const, label: t.profile.themeDark, Icon: Moon },
                  { id: 'light' as const, label: t.profile.themeLight, Icon: Sun },
                  { id: 'system' as const, label: t.profile.themeSystem, Icon: Monitor },
                ]
              ).map(({ id, label, Icon }) => {
                const active = themePref === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onChangeTheme(id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                      active
                        ? 'bg-[var(--dropp-text)] text-[var(--dropp-bg)]'
                        : 'text-[var(--dropp-muted)] hover:text-[var(--dropp-text)]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Data Saver */}
          <div className="flex items-center justify-between p-4 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)]">
            <div className="flex items-center gap-3">
              <Zap className="w-4 h-4 text-[#F5A524] shrink-0" aria-hidden="true" />
              <div>
                <div className="text-xs font-semibold text-[var(--dropp-text)]">{t.network.dataSaverLabel}</div>
                <div className="text-[11px] text-[var(--dropp-muted)] mt-0.5">{t.network.dataSaverHint}</div>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={manualDataSaver}
              aria-label={t.network.dataSaverLabel}
              onClick={onToggleDataSaver}
              className={`min-w-[52px] h-7 rounded-full p-1 transition-colors ${
                manualDataSaver ? 'bg-[var(--dropp-cta-bg)]' : 'bg-[var(--dropp-border-strong)]'
              }`}
            >
              <span
                className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                  manualDataSaver ? 'translate-x-6' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Language Selector */}
          <div className="flex items-center justify-between p-4 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)]">
            <div className="flex items-center gap-3">
              <Globe className="w-4 h-4 text-[var(--dropp-muted)] shrink-0" aria-hidden="true" />
              <span className="text-xs font-semibold text-[var(--dropp-text)]">{t.profile.languageLabel}</span>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--dropp-bg)] border border-[var(--dropp-border)]">
              {(['fr', 'en'] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => onChangeLang(code)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold uppercase transition-colors ${
                    lang === code
                      ? 'bg-[var(--dropp-text)] text-[var(--dropp-bg)]'
                      : 'text-[var(--dropp-muted)] hover:text-[var(--dropp-text)]'
                  }`}
                >
                  {code}
                </button>
              ))}
            </div>
          </div>

          {!pwaInstalled && (pwaInstallable || pwaIsIOS) && (
            <button
              type="button"
              onClick={() => (pwaIsIOS ? setShowIosGuide(true) : onInstallPwa())}
              className="w-full min-h-[48px] rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border-strong)] text-[var(--dropp-text)] text-xs font-semibold flex items-center justify-center gap-2 hover:bg-[var(--dropp-surface-alt)] transition-colors shadow-sm"
            >
              <Download className="w-4 h-4 text-[var(--dropp-accent)]" aria-hidden="true" />
              <span>{t.actions.installApp}</span>
            </button>
          )}

          {DEMO_MODE && onResetDemo && (
            <div className="p-4 rounded-2xl bg-[var(--dropp-surface)] border border-amber-500/35 space-y-2.5">
              {confirmResetDemo ? (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[var(--dropp-text)]">
                    {lang === 'en'
                      ? 'Restore all sample balances, orders, posts, and messages?'
                      : 'Restaurer les soldes, commandes, publications et messages de démonstration ?'}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmResetDemo(false);
                        onResetDemo();
                      }}
                      className="flex-1 min-h-[40px] px-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-black text-xs font-bold"
                    >
                      {lang === 'en' ? 'Confirm reset' : 'Confirmer'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmResetDemo(false)}
                      className="flex-1 min-h-[40px] px-3 rounded-xl bg-[var(--dropp-surface-alt)] border border-[var(--dropp-border)] text-xs font-semibold text-[var(--dropp-text)]"
                    >
                      {t.actions.cancel}
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmResetDemo(true)}
                  className="w-full min-h-[44px] rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-700 dark:text-amber-300 text-xs font-bold flex items-center justify-center gap-2 transition-colors"
                >
                  <RotateCcw className="w-4 h-4" aria-hidden="true" />
                  <span>{lang === 'en' ? 'Reset demo' : 'Réinitialiser la démo'}</span>
                </button>
              )}
            </div>
          )}

          {!activeShop && session && canRequestVendorKyc(session) && (
            <button
              type="button"
              onClick={() => onOpenVendorStudio('kyc')}
              className="w-full min-h-[48px] rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border-strong)] hover:border-[var(--dropp-accent)] text-[var(--dropp-text)] text-xs font-semibold flex items-center justify-center gap-2 transition-colors shadow-sm"
            >
              <Store className="w-4 h-4 text-[var(--dropp-accent)]" aria-hidden="true" />
              <span>{t.profile.becomeVendorBtn}</span>
            </button>
          )}
        </section>
      </div>

      {showIosGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onClick={() => setShowIosGuide(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-[var(--dropp-elevated)] border border-[var(--dropp-border)] p-6 space-y-3.5 shadow-2xl"
          >
            <h3 className="text-base font-bold text-[var(--dropp-text)]">{t.actions.installIosTitle}</h3>
            <p className="text-xs text-[var(--dropp-muted)] leading-relaxed">{t.actions.installIosStep1}</p>
            <p className="text-xs text-[var(--dropp-muted)] leading-relaxed">{t.actions.installIosStep2}</p>
            <button
              type="button"
              onClick={() => setShowIosGuide(false)}
              className="w-full min-h-[48px] rounded-xl bg-[var(--dropp-surface-alt)] text-[var(--dropp-text)] text-xs font-bold"
            >
              {t.actions.close}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
