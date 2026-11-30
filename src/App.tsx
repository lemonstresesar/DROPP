import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Compass,
  Download,
  Home,
  Megaphone,
  MessageSquare,
  Palette,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShoppingBag,
  Store,
  User,
  X,
  Zap,
} from 'lucide-react';
import { TRANSLATIONS } from './i18n/translations';
import { useNetworkProfile } from './hooks/useNetworkProfile';
import { usePWAInstall } from './hooks/usePWAInstall';
import { useDroppState } from './hooks/useDroppState';
import { useTheme } from './hooks/useTheme';
import type { AppRoute, FeedPost, NavTab, ShopProfile } from './types/dropp';
import type { VendorStudioTab } from './components/VendorStudioScreen';
import { buildDroppPath, parseDroppRoute, routeToNavTab } from './utils/routing';
import { isPostDeleted, isPostInTombstoneWindow, MAX_COMPARATOR_ITEMS } from './utils/commerce';
import {
  canAccessAdmin,
  canBuy,
  canCreateRfq,
  canLikeAndComment,
  canRespondToRfq,
  canRequestVendorKyc,
  canSendMessage,
  canViewOwnSalesOrders,
  isAdminUser,
  isApprovedVendorUser,
  isCourierUser,
  isPendingVendorUser,
  isSuspendedVendor,
} from './utils/permissions';
import { DroppLogo } from './components/DroppLogo';
import { OfflineBanner } from './components/OfflineBanner';
import { FeedScreen } from './components/FeedScreen';
import {
  CommentsSheet,
  CreateActionSheet,
  QuickOrderSheet,
  ShareSheet,
  StoryPreviewSheet,
} from './components/BottomSheets';

const AuthModal = lazy(() =>
  import('./components/AuthModal').then((m) => ({ default: m.AuthModal }))
);
const MarketScreen = lazy(() =>
  import('./components/MarketScreen').then((m) => ({ default: m.MarketScreen }))
);
const MessagesScreen = lazy(() =>
  import('./components/MessagesScreen').then((m) => ({ default: m.MessagesScreen }))
);
const ProfileScreen = lazy(() =>
  import('./components/ProfileScreen').then((m) => ({ default: m.ProfileScreen }))
);
const ProductDetailSheet = lazy(() =>
  import('./components/ProductDetailSheet').then((m) => ({ default: m.ProductDetailSheet }))
);
const ProductComparatorModal = lazy(() =>
  import('./components/ProductComparatorModal').then((m) => ({
    default: m.ProductComparatorModal,
  }))
);
const CartCheckoutDrawer = lazy(() =>
  import('./components/CartCheckoutDrawer').then((m) => ({ default: m.CartCheckoutDrawer }))
);
const RfqModal = lazy(() =>
  import('./components/RfqModal').then((m) => ({ default: m.RfqModal }))
);
const VendorStudioScreen = lazy(() =>
  import('./components/VendorStudioScreen').then((m) => ({ default: m.VendorStudioScreen }))
);
const AdminDashboardScreen = lazy(() =>
  import('./components/AdminDashboardScreen').then((m) => ({
    default: m.AdminDashboardScreen,
  }))
);
const CourierDashboardScreen = lazy(() =>
  import('./components/CourierDashboardScreen').then((m) => ({
    default: m.CourierDashboardScreen,
  }))
);

function ScreenSkeleton() {
  return (
    <div className="h-full w-full bg-[var(--dropp-bg)] flex items-center justify-center p-6">
      <div className="w-full max-w-md space-y-4 animate-pulse">
        <div className="h-8 w-40 rounded-lg bg-[var(--dropp-surface)]" />
        <div className="h-48 w-full rounded-2xl bg-[var(--dropp-surface)]" />
        <div className="h-24 w-full rounded-2xl bg-[var(--dropp-surface)]" />
      </div>
    </div>
  );
}

export default function App() {
  const {
    isOnline,
    justReconnected,
    isSlowNetwork,
    dataSaver,
    manualDataSaver,
    toggleManualDataSaver,
  } = useNetworkProfile();

  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const { themePref, setThemePref, palette, togglePalette } = useTheme();

  const {
    lang,
    setLang,
    videoMuted,
    toggleVideoMuted,
    posts,
    shops,
    promos,
    containerArrivals,
    catalogLoading,
    catalogError,
    retryCatalogLoad,
    likedIds,
    bookmarkedIds,
    followedShopIds,
    commentsByPost,
    reviewsByPost,
    setActiveCommentsPostId,
    setActiveReviewsPostId,
    cartItems,
    recentlyViewedIds,
    orders,
    transactions,
    disputes,
    conversations,
    rfqs,
    kycApplications,
    withdrawalRequests,
    adminUsers,
    auditLogs,
    platformSettings,
    adminLoading,
    refreshAdminOverview,
    notifications,
    notifPrefs,
    appRating,
    session,
    firebaseUid,
    authReady,
    profileLoading,
    profileError,
    retryProfileLoad,
    actionError,
    clearActionError,
    recordViewedPost,
    recordPostShare,
    toggleLike,
    toggleBookmark,
    toggleFollowShop,
    addComment,
    toggleCommentLike,
    retryFailedComment,
    addProductReview,
    submitStructuredReview,
    addToCartPreview,
    updateCartItemQty,
    checkoutCart,
    retryOrderPayment,
    cancelOrder,
    confirmOrderDelivery,
    openOrderDispute,
    rateOrder,
    reorderItems,
    updateOrderStatusByVendor,
    claimOrderAsCourier,
    completeDeliveryAsCourier,
    assignOrderTracking,
    initiateMoMoGateway,
    depositToWallet,
    withdrawFromWallet,
    setEscrowPin,
    saveDeliveryHubs,
    saveMoMoAccounts,
    updateProfileAvatar,
    openOrCreateConversation,
    sendMessage,
    respondToDealOffer,
    createRfq,
    submitRfqOffer,
    acceptRfqOffer,
    submitVendorKyc,
    publishVendorPost,
    reducePostPrice,
    updateVendorPostDetails,
    toggleVendorPostAvailability,
    archiveVendorPost,
    softDeletePost,
    createPromo,
    deactivatePromo,
    activatePremium,
    updateShopSettings,
    submitCertDossier,
    publishVendorStory,
    reviewKycApplication,
    scheduleKycAudit,
    toggleShopCertification,
    updateShopCompliance,
    inviteCreateUser,
    createContainerArrival,
    suspendShop,
    resolveDispute,
    moderatePost,
    manageAdminUser,
    reviewWithdrawalRequest,
    updatePlatformSettings,
    toggleNotifPref,
    markNotificationRead,
    markAllNotifsRead,
    applyReferralCode,
    submitAppRating,
    signOutUser,
    resetDemo,
    paymentMode,
    callApiWithAuth,
  } = useDroppState(isOnline);

  const t = TRANSLATIONS[lang];

  const isApprovedVendor = isApprovedVendorUser(session);
  const canOpenCart = !session || canBuy(session);

  const initialParsedRoute = useMemo(
    () =>
      typeof window !== 'undefined'
        ? parseDroppRoute(window.location.pathname, window.location.search)
        : { route: 'feed' as AppRoute, shopId: null, postId: null },
    []
  );

  const [appRoute, setAppRoute] = useState<AppRoute>(initialParsedRoute.route);
  const [viewedShopId, setViewedShopId] = useState<string | null>(initialParsedRoute.shopId);
  const [selectedPostId, setSelectedPostId] = useState<string | null>(initialParsedRoute.postId);
  const [marketInitialQuery, setMarketInitialQuery] = useState('');
  const [vendorStudioTab, setVendorStudioTab] = useState<VendorStudioTab>('publish');

  const activeTab: NavTab = routeToNavTab(appRoute);

  const [profileSubTab, setProfileSubTab] = useState<
    'posts' | 'products' | 'info' | 'orders' | 'wallet' | 'notifs'
  >('posts');

  const [commentsPost, setCommentsPost] = useState<FeedPost | null>(null);
  const [orderPost, setOrderPost] = useState<FeedPost | null>(null);
  const [detailPost, setDetailPost] = useState<FeedPost | null>(null);
  const [sharePost, setSharePost] = useState<FeedPost | null>(null);
  const [storyShop, setStoryShop] = useState<ShopProfile | null>(null);
  const [showCreateSheet, setShowCreateSheet] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showCartDrawer, setShowCartDrawer] = useState(false);
  const [showComparator, setShowComparator] = useState(false);
  const [showRfqModal, setShowRfqModal] = useState(false);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [uiNotice, setUiNotice] = useState<string | null>(null);
  const [dismissedAnnouncementKey, setDismissedAnnouncementKey] = useState<string | null>(null);

  const navigateTo = useCallback(
    (
      nextRoute: AppRoute,
      opts?: {
        shopId?: string | null;
        postId?: string | null;
        vendorTab?: VendorStudioTab;
        replace?: boolean;
      }
    ) => {
      const nextRouteResolved = isAdminUser(session)
        ? 'admin'
        : isCourierUser(session)
          ? 'courier'
          : nextRoute;
      const nextShopId =
        nextRouteResolved === 'admin' || nextRouteResolved === 'courier'
          ? null
          : (opts?.shopId ?? null);
      const nextPostId =
        nextRouteResolved === 'admin' || nextRouteResolved === 'courier'
          ? null
          : (opts?.postId ?? null);
      if (opts?.vendorTab && nextRouteResolved === 'vendor') {
        setVendorStudioTab(opts.vendorTab);
      }
      setAppRoute(nextRouteResolved);
      setViewedShopId(nextShopId);
      setSelectedPostId(nextPostId);

      if (typeof window !== 'undefined') {
        const targetPath = buildDroppPath({
          route: nextRouteResolved,
          shopId: nextShopId,
          postId: nextPostId,
        });
        const currentPath = `${window.location.pathname}${window.location.search}`;
        if (currentPath !== targetPath) {
          if (opts?.replace) {
            window.history.replaceState(null, '', targetPath);
          } else {
            window.history.pushState(null, '', targetPath);
          }
        }
      }
    },
    [session]
  );

  useEffect(() => {
    const handlePopState = () => {
      const parsed = parseDroppRoute(window.location.pathname, window.location.search);
      setAppRoute(parsed.route);
      setViewedShopId(parsed.shopId);
      setSelectedPostId(parsed.postId);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    if (!authReady || profileLoading) return;
    if (isAdminUser(session)) {
      setShowCartDrawer(false);
      setOrderPost(null);
      setDetailPost(null);
      setCommentsPost(null);
      setSharePost(null);
      setStoryShop(null);
      setShowCreateSheet(false);
      setShowComparator(false);
      setShowRfqModal(false);
      if (appRoute !== 'admin') {
        navigateTo('admin', { replace: true });
      }
      return;
    }
    if (isCourierUser(session)) {
      setShowCartDrawer(false);
      setOrderPost(null);
      setDetailPost(null);
      setCommentsPost(null);
      setSharePost(null);
      setStoryShop(null);
      setShowCreateSheet(false);
      setShowComparator(false);
      setShowRfqModal(false);
      if (appRoute !== 'courier') {
        navigateTo('courier', { replace: true });
      }
      return;
    }
    if (
      appRoute === 'vendor' &&
      session &&
      !isApprovedVendorUser(session) &&
      !canViewOwnSalesOrders(session) &&
      vendorStudioTab !== 'kyc'
    ) {
      navigateTo('profile', { replace: true });
      setUiNotice(
        lang === 'en'
          ? 'Seller account required to access Vendor Studio.'
          : 'Accès réservé aux comptes vendeurs.'
      );
    }
  }, [authReady, profileLoading, session, appRoute, vendorStudioTab, navigateTo, lang]);

  useEffect(() => {
    if (appRoute === 'admin' && canAccessAdmin(session)) {
      refreshAdminOverview();
    }
  }, [appRoute, refreshAdminOverview, session]);

  const showRoleBlockedNotice = () => {
    if (isAdminUser(session)) {
      setUiNotice(t.errors.adminBlocked);
    } else if (isCourierUser(session)) {
      setUiNotice(t.errors.courierBlocked);
    } else if (isSuspendedVendor(session)) {
      setUiNotice(t.errors.suspendedBlocked);
    }
  };

  const viewedShop = useMemo(
    () => (viewedShopId ? shops.find((s) => s.shopId === viewedShopId) ?? null : null),
    [shops, viewedShopId]
  );

  const publishedPosts = useMemo(
    () =>
      posts.filter(
        (p) =>
          p.status === 'published' &&
          !isPostDeleted(p) &&
          shops.some((s) => s.shopId === p.shopId && s.vendorStatus === 'approved')
      ),
    [posts, shops]
  );

  const tombstoneAndLivePosts = useMemo(
    () =>
      posts.filter(
        (p) =>
          ((p.status === 'published' && !isPostDeleted(p)) || isPostInTombstoneWindow(p)) &&
          shops.some((s) => s.shopId === p.shopId && s.vendorStatus === 'approved')
      ),
    [posts, shops]
  );

  const activeOrderPost = useMemo(
    () => (orderPost ? posts.find((p) => p.postId === orderPost.postId) || orderPost : null),
    [orderPost, posts]
  );

  const activeDetailPost = useMemo(
    () => (detailPost ? posts.find((p) => p.postId === detailPost.postId) || detailPost : null),
    [detailPost, posts]
  );

  const totalCartQty = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.qty, 0),
    [cartItems]
  );

  const comparePosts = useMemo(
    () => posts.filter((p) => compareIds.includes(p.postId)),
    [posts, compareIds]
  );

  const unreadMessagesCount = useMemo(
    () => conversations.reduce((sum, c) => sum + c.unreadCount, 0),
    [conversations]
  );

  const handleOpenComments = (post: FeedPost) => {
    setCommentsPost(post);
    setActiveCommentsPostId(post.postId);
  };

  const handleCloseComments = () => {
    setCommentsPost(null);
    setActiveCommentsPostId(null);
  };

  const handleOpenDetail = (post: FeedPost) => {
    setDetailPost(post);
    setActiveReviewsPostId(post.postId);
  };

  const handleCloseDetail = () => {
    setDetailPost(null);
    setActiveReviewsPostId(null);
  };

  const handleOpenShopProfile = (shopId: string) => {
    setProfileSubTab('posts');
    navigateTo('shop', { shopId });
  };

  const handleWatchPost = (postId: string) => {
    navigateTo('feed', { postId });
  };

  const handleToggleCompare = (postId: string) => {
    setCompareIds((prev) => {
      if (prev.includes(postId)) return prev.filter((id) => id !== postId);
      if (prev.length >= MAX_COMPARATOR_ITEMS) return [...prev.slice(1), postId];
      return [...prev, postId];
    });
  };

  const handleNegotiateWithShop = async (shop: ShopProfile, post?: FeedPost) => {
    if (!session) {
      setShowAuthModal(true);
      return;
    }
    if (!canSendMessage(session)) {
      showRoleBlockedNotice();
      return;
    }
    const initialText = post
      ? `Bonjour ${shop.name}, je souhaite négocier le tarif de gros pour "${post.title}" (MOQ ${post.moq} pcs).`
      : undefined;
    const convId = await openOrCreateConversation(shop, initialText);
    if (convId) {
      setActiveConversationId(convId);
      handleCloseDetail();
      navigateTo('messages');
    }
  };

  const handleOpenVendorStudio = (tab: VendorStudioTab = 'publish') => {
    if (!session) {
      setShowAuthModal(true);
      return;
    }
    if (tab === 'kyc') {
      if (canRequestVendorKyc(session) || isPendingVendorUser(session)) {
        navigateTo('vendor', { vendorTab: 'kyc' });
      } else {
        showRoleBlockedNotice();
      }
      return;
    }
    if (tab === 'orders') {
      if (canViewOwnSalesOrders(session)) {
        navigateTo('vendor', { vendorTab: 'orders' });
      } else {
        showRoleBlockedNotice();
      }
      return;
    }
    if (isApprovedVendorUser(session)) {
      navigateTo('vendor', { vendorTab: tab });
    } else if (canViewOwnSalesOrders(session)) {
      navigateTo('vendor', { vendorTab: 'orders' });
    } else {
      showRoleBlockedNotice();
    }
  };

  const handleOpenOrderSheet = (post: FeedPost) => {
    if (session && !canBuy(session)) {
      showRoleBlockedNotice();
      return;
    }
    setOrderPost(post);
  };

  const handleOpenCartDrawer = () => {
    if (session && !canBuy(session)) {
      showRoleBlockedNotice();
      return;
    }
    setShowCartDrawer(true);
  };

  const handleOpenRfqModal = () => {
    if (session && !canCreateRfq(session) && !canRespondToRfq(session)) {
      showRoleBlockedNotice();
      return;
    }
    setShowRfqModal(true);
  };

  return (
    <div className="h-dvh w-full bg-[var(--dropp-bg)] text-[var(--dropp-text)] flex overflow-hidden">
      <OfflineBanner isOnline={isOnline} justReconnected={justReconnected} t={t} />

      {/* Desktop Left Sidebar (hidden on full-screen Admin & Courier Consoles) */}
      {appRoute !== 'admin' && appRoute !== 'courier' && !isAdminUser(session) && !isCourierUser(session) && (
      <aside className="hidden lg:flex flex-col w-60 shrink-0 border-r border-[var(--dropp-border)] bg-[var(--dropp-bg)] px-4 py-5 justify-between">
        <div className="space-y-6">
          <div className="px-2">
            <DroppLogo />
          </div>

          <nav aria-label="Navigation principale" className="space-y-1.5">
            <button
              type="button"
              onClick={() => navigateTo('feed')}
              className={`w-full min-h-[44px] px-3 rounded-xl flex items-center gap-3 text-sm font-semibold transition-colors ${
                activeTab === 'feed'
                  ? 'bg-[var(--dropp-surface)] text-[var(--dropp-accent)]'
                  : 'text-[var(--dropp-muted)] hover:bg-[var(--dropp-surface)] hover:text-[var(--dropp-text)]'
              }`}
            >
              <Home className="w-5 h-5" aria-hidden="true" />
              <span>{t.nav.feed}</span>
            </button>

            <button
              type="button"
              onClick={() => navigateTo('market')}
              className={`w-full min-h-[44px] px-3 rounded-xl flex items-center gap-3 text-sm font-semibold transition-colors ${
                activeTab === 'market'
                  ? 'bg-[var(--dropp-surface)] text-[var(--dropp-accent)]'
                  : 'text-[var(--dropp-muted)] hover:bg-[var(--dropp-surface)] hover:text-[var(--dropp-text)]'
              }`}
            >
              <Store className="w-5 h-5" aria-hidden="true" />
              <span>{t.nav.market}</span>
            </button>

            {isApprovedVendor && (
              <button
                type="button"
                onClick={() => setShowCreateSheet(true)}
                className="w-full min-h-[44px] px-3 rounded-xl flex items-center gap-3 text-sm font-semibold text-[var(--dropp-muted)] hover:bg-[var(--dropp-surface)] hover:text-[var(--dropp-text)] transition-colors"
              >
                <Plus className="w-5 h-5 text-[var(--dropp-accent)]" aria-hidden="true" />
                <span>{t.nav.create}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => navigateTo('messages')}
              className={`w-full min-h-[44px] px-3 rounded-xl flex items-center justify-between text-sm font-semibold transition-colors ${
                activeTab === 'messages'
                  ? 'bg-[var(--dropp-surface)] text-[var(--dropp-accent)]'
                  : 'text-[var(--dropp-muted)] hover:bg-[var(--dropp-surface)] hover:text-[var(--dropp-text)]'
              }`}
            >
              <span className="flex items-center gap-3">
                <MessageSquare className="w-5 h-5" aria-hidden="true" />
                <span>{t.nav.messages}</span>
              </span>
              {unreadMessagesCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-[var(--dropp-cta-bg)] text-[var(--dropp-cta-text)] text-[10px] font-bold tabular-nums">
                  {unreadMessagesCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => navigateTo('profile')}
              className={`w-full min-h-[44px] px-3 rounded-xl flex items-center gap-3 text-sm font-semibold transition-colors ${
                activeTab === 'profile'
                  ? 'bg-[var(--dropp-surface)] text-[var(--dropp-accent)]'
                  : 'text-[var(--dropp-muted)] hover:bg-[var(--dropp-surface)] hover:text-[var(--dropp-text)]'
              }`}
            >
              <User className="w-5 h-5" aria-hidden="true" />
              <span>{t.nav.profile}</span>
            </button>

            {canOpenCart && (
              <button
                type="button"
                onClick={handleOpenCartDrawer}
                className="w-full min-h-[44px] px-3 rounded-xl flex items-center justify-between text-sm font-semibold text-[var(--dropp-muted)] hover:bg-[var(--dropp-surface)] hover:text-[var(--dropp-text)] transition-colors"
              >
                <span className="flex items-center gap-3">
                  <ShoppingBag className="w-5 h-5 text-[var(--dropp-accent)]" aria-hidden="true" />
                  <span>{t.actions.cart}</span>
                </span>
                {totalCartQty > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-[var(--dropp-cta-bg)] text-[var(--dropp-cta-text)] text-[10px] font-bold tabular-nums">
                    {totalCartQty}
                  </span>
                )}
              </button>
            )}
          </nav>
        </div>

        <div className="space-y-3 border-t border-[var(--dropp-border)] pt-4">
          <button
            type="button"
            data-testid="toggle-pdf-palette"
            onClick={togglePalette}
            aria-pressed={palette === 'pdf'}
            className={`w-full min-h-[42px] px-3 rounded-xl border flex items-center justify-between text-xs font-semibold transition-colors ${
              palette === 'pdf'
                ? 'bg-[var(--dropp-accent-soft)] border-[var(--dropp-accent)] text-[var(--dropp-accent)]'
                : 'bg-[var(--dropp-surface)] border-[var(--dropp-border)] text-[var(--dropp-text)] hover:border-[var(--dropp-border-strong)]'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              <Palette className="w-4 h-4 text-[var(--dropp-accent)]" aria-hidden="true" />
              <span>{lang === 'en' ? 'PDF Colors' : 'Couleurs PDF'}</span>
            </span>
            <span className="font-bold">
              {palette === 'pdf' ? 'ON' : 'OFF'}
            </span>
          </button>

          <button
            type="button"
            onClick={toggleManualDataSaver}
            className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] flex items-center justify-between text-xs font-medium text-[var(--dropp-text)] hover:border-[var(--dropp-border-strong)]"
          >
            <span className="inline-flex items-center gap-2">
              <Zap className="w-4 h-4 text-[#F5A524]" aria-hidden="true" />
              <span>480p Éco</span>
            </span>
            <span className={manualDataSaver ? 'text-[var(--dropp-accent)] font-bold' : 'text-[var(--dropp-muted)]'}>
              {manualDataSaver ? 'ON' : 'OFF'}
            </span>
          </button>

          {!isInstalled && isInstallable && (
            <button
              type="button"
              onClick={install}
              className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] text-xs font-semibold text-[var(--dropp-text)] flex items-center justify-center gap-2 hover:border-[var(--dropp-border-strong)]"
            >
              <Download className="w-4 h-4 text-[var(--dropp-accent)]" aria-hidden="true" />
              <span>{t.actions.installApp}</span>
            </button>
          )}

          {!session && firebaseUid ? (
            <button
              type="button"
              onClick={() => navigateTo('profile')}
              className="w-full p-2.5 rounded-xl bg-[#E5484D]/12 border border-[#E5484D]/40 text-left"
            >
              <div className="text-xs font-semibold text-[#FCA5A5] truncate">
                {profileLoading ? '...' : t.errors.profileLoadTitle}
              </div>
              <div className="text-[11px] text-[var(--dropp-muted)] truncate">
                {t.errors.retry}
              </div>
            </button>
          ) : !session ? (
            <button
              type="button"
              onClick={() => setShowAuthModal(true)}
              className="w-full min-h-[44px] rounded-xl bg-[var(--dropp-cta-bg)] hover:bg-[var(--dropp-cta-hover)] text-[var(--dropp-cta-text)] text-xs font-bold transition-colors"
            >
              {t.auth.loginSubmit}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => navigateTo('profile')}
              className="w-full p-2.5 rounded-xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] text-left hover:border-[var(--dropp-border-strong)]"
            >
              <div className="text-xs font-semibold text-[var(--dropp-text)] truncate">
                {session.displayName}
              </div>
              <div className="text-[11px] text-[var(--dropp-muted)] truncate">{session.email}</div>
            </button>
          )}
        </div>
      </aside>
      )}

      {/* Main Content Area */}
      <main className="flex-1 relative h-full overflow-hidden flex flex-col">
        {(actionError || uiNotice || (firebaseUid && profileError && !session)) && (
          <div className="absolute top-14 lg:top-4 right-4 left-4 lg:left-auto lg:max-w-md z-40 space-y-2">
            {firebaseUid && profileError && !session && (
              <div className="p-3 rounded-2xl bg-[var(--dropp-elevated)]/95 border border-[#E5484D]/60 shadow-xl flex items-center justify-between gap-3 text-xs">
                <div className="flex items-start gap-2 min-w-0">
                  <AlertCircle className="w-4 h-4 text-[#FCA5A5] shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="font-bold text-[var(--dropp-text)]">{t.errors.profileLoadTitle}</div>
                    <div className="text-[11px] text-[var(--dropp-muted)] line-clamp-2">{profileError}</div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => retryProfileLoad()}
                    className="min-h-[34px] px-2.5 rounded-lg bg-[var(--dropp-cta-bg)] text-[var(--dropp-cta-text)] font-bold inline-flex items-center gap-1"
                  >
                    <RefreshCw className="w-3 h-3" aria-hidden="true" />
                    <span>{t.errors.retry}</span>
                  </button>
                </div>
              </div>
            )}

            {(actionError || uiNotice) && (
              <div className="p-3 rounded-2xl bg-[var(--dropp-elevated)]/95 border border-[var(--dropp-accent)]/60 shadow-xl flex items-center justify-between gap-3 text-xs text-[var(--dropp-text)]">
                <div className="flex items-start gap-2 min-w-0">
                  <AlertCircle className="w-4 h-4 text-[var(--dropp-accent)] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{actionError || uiNotice}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    clearActionError();
                    setUiNotice(null);
                  }}
                  aria-label={t.actions.close}
                  className="p-1 text-[var(--dropp-muted)] hover:text-[var(--dropp-text)] shrink-0"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        )}

        {platformSettings.announcement?.active &&
          platformSettings.announcement.message &&
          appRoute !== 'admin' &&
          appRoute !== 'courier' &&
          dismissedAnnouncementKey !==
            `${platformSettings.announcement.title}:${platformSettings.announcement.message}` && (
            <div className="shrink-0 z-20 px-3 pt-2 lg:px-6 flex justify-center bg-[var(--dropp-bg)]">
              <div className="max-w-2xl w-full px-3.5 py-2 rounded-2xl bg-[var(--dropp-elevated)] border border-[var(--dropp-accent)]/45 shadow-sm flex items-center justify-between gap-3 text-xs">
                <div className="flex items-start gap-2 min-w-0">
                  <Megaphone className="w-4 h-4 text-[var(--dropp-accent)] shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="min-w-0">
                    {platformSettings.announcement.title && (
                      <div className="font-bold text-[var(--dropp-text)]">
                        {platformSettings.announcement.title}
                      </div>
                    )}
                    <div className="text-[var(--dropp-muted)]">
                      {platformSettings.announcement.message}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setDismissedAnnouncementKey(
                      `${platformSettings.announcement?.title}:${platformSettings.announcement?.message}`
                    )
                  }
                  aria-label={t.actions.close}
                  className="p-1 text-[var(--dropp-muted)] hover:text-[var(--dropp-text)] shrink-0"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

        <div className="flex-1 min-h-0 relative overflow-hidden">

        {appRoute === 'admin' && (
          !authReady || profileLoading ? (
            <ScreenSkeleton />
          ) : canAccessAdmin(session) ? (
            <Suspense fallback={<ScreenSkeleton />}>
              <AdminDashboardScreen
                t={t}
                lang={lang}
                onChangeLang={setLang}
                themePref={themePref}
                onChangeTheme={setThemePref}
                palette={palette}
                onTogglePalette={togglePalette}
                onSignOut={signOutUser}
                adminUsers={adminUsers}
                withdrawalRequests={withdrawalRequests}
                auditLogs={auditLogs}
                containerArrivals={containerArrivals}
                platformSettings={platformSettings}
                adminLoading={adminLoading}
                kycApplications={kycApplications}
                disputes={disputes}
                orders={orders}
                shops={shops}
                posts={posts}
                onRefresh={refreshAdminOverview}
                onBack={() => navigateTo('admin')}
                onReviewKyc={reviewKycApplication}
                onScheduleKycAudit={scheduleKycAudit}
                onResolveDispute={resolveDispute}
                onToggleCertifyShop={toggleShopCertification}
                onUpdateShopCompliance={updateShopCompliance}
                onInviteCreateUser={inviteCreateUser}
                onCreateContainerArrival={createContainerArrival}
                onSuspendShop={suspendShop}
                onModeratePost={moderatePost}
                onManageUser={manageAdminUser}
                onReviewWithdrawal={reviewWithdrawalRequest}
                onUpdateSettings={updatePlatformSettings}
              />
            </Suspense>
          ) : (
            <div className="h-full w-full flex items-center justify-center p-6 bg-[var(--dropp-bg)]">
              <div className="max-w-md w-full p-6 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] text-center space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-[#E5484D]/15 text-[#FCA5A5] mx-auto flex items-center justify-center">
                  <ShieldAlert className="w-6 h-6" aria-hidden="true" />
                </div>
                <h1 className="text-lg font-extrabold text-[var(--dropp-text)]">
                  {t.admin.accessDeniedTitle}
                </h1>
                <p className="text-sm text-[var(--dropp-muted)]">{t.admin.accessDeniedDesc}</p>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                  {!session && !firebaseUid && (
                    <button
                      type="button"
                      onClick={() => setShowAuthModal(true)}
                      className="min-h-[44px] px-4 rounded-xl bg-[var(--dropp-cta-bg)] text-[var(--dropp-cta-text)] text-sm font-bold"
                    >
                      {t.auth.loginSubmit}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => navigateTo('feed')}
                    className="min-h-[44px] px-4 rounded-xl bg-[var(--dropp-elevated)] border border-[var(--dropp-border)] text-sm font-semibold text-[var(--dropp-text)]"
                  >
                    {t.admin.backHomeBtn}
                  </button>
                </div>
              </div>
            </div>
          )
        )}

        {appRoute === 'vendor' && (
          !authReady || profileLoading ? (
            <ScreenSkeleton />
          ) : !session ? (
            <div className="h-full w-full flex items-center justify-center p-6 bg-[var(--dropp-bg)]">
              <div className="max-w-md w-full p-6 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] text-center space-y-4">
                <h1 className="text-lg font-extrabold text-[var(--dropp-text)]">
                  {t.vendor.studioTitle}
                </h1>
                <p className="text-sm text-[var(--dropp-muted)]">{t.profile.visitorSubtitle}</p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAuthModal(true)}
                    className="min-h-[44px] px-4 rounded-xl bg-[var(--dropp-cta-bg)] text-[var(--dropp-cta-text)] text-sm font-bold"
                  >
                    {t.profile.loginCta}
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateTo('feed')}
                    className="min-h-[44px] px-4 rounded-xl bg-[var(--dropp-elevated)] border border-[var(--dropp-border)] text-sm font-semibold text-[var(--dropp-text)]"
                  >
                    {t.admin.backHomeBtn}
                  </button>
                </div>
              </div>
            </div>
          ) : isAdminUser(session) ? (
            <div className="h-full w-full flex items-center justify-center p-6 bg-[var(--dropp-bg)]">
              <div className="max-w-md w-full p-6 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] text-center space-y-4">
                <h1 className="text-lg font-extrabold text-[var(--dropp-text)]">
                  {t.vendor.studioTitle}
                </h1>
                <p className="text-sm text-[var(--dropp-muted)]">{t.errors.adminBlocked}</p>
                <button
                  type="button"
                  onClick={() => navigateTo('admin')}
                  className="min-h-[44px] px-4 rounded-xl bg-[var(--dropp-cta-bg)] text-[var(--dropp-cta-text)] text-sm font-bold"
                >
                  {t.profile.openAdminBtn}
                </button>
              </div>
            </div>
          ) : (
            <Suspense fallback={<ScreenSkeleton />}>
              <VendorStudioScreen
                t={t}
                session={session}
                paymentMode={paymentMode}
                shops={shops}
                posts={posts}
                orders={orders}
                promos={promos}
                kycApplications={kycApplications}
                initialTab={vendorStudioTab}
                dataSaver={dataSaver}
                onSubmitKyc={submitVendorKyc}
                onPublishPost={publishVendorPost}
                onReducePostPrice={reducePostPrice}
                onUpdatePostDetails={updateVendorPostDetails}
                onTogglePostAvailability={toggleVendorPostAvailability}
                onArchivePost={archiveVendorPost}
                onSoftDeletePost={softDeletePost}
                onPublishStory={publishVendorStory}
                onUpdateOrderStatus={updateOrderStatusByVendor}
                onAssignOrderTracking={assignOrderTracking}
                onCreatePromo={createPromo}
                onDeactivatePromo={deactivatePromo}
                onActivatePremium={activatePremium}
                onUpdateShopSettings={updateShopSettings}
                onSaveMoMoAccounts={saveMoMoAccounts}
                transactions={transactions}
                onSubmitCertDossier={submitCertDossier}
                onWatchPost={handleWatchPost}
                onOpenRfq={handleOpenRfqModal}
                onBack={() => navigateTo('profile')}
              />
            </Suspense>
          )
        )}

        {appRoute === 'courier' && (
          !authReady || profileLoading ? (
            <ScreenSkeleton />
          ) : (
            <Suspense fallback={<ScreenSkeleton />}>
              <CourierDashboardScreen
                t={t}
                lang={lang}
                onChangeLang={setLang}
                themePref={themePref}
                onChangeTheme={setThemePref}
                palette={palette}
                onTogglePalette={togglePalette}
                onSignOut={signOutUser}
                session={session}
                isOnline={isOnline}
                paymentMode={paymentMode}
                orders={orders}
                shops={shops}
                transactions={transactions}
                withdrawalRequests={withdrawalRequests}
                onClaimOrder={claimOrderAsCourier}
                onCompleteDelivery={completeDeliveryAsCourier}
                onWithdraw={withdrawFromWallet}
              />
            </Suspense>
          )
        )}

        {appRoute === 'feed' && !isAdminUser(session) && !isCourierUser(session) && (
          <FeedScreen
            t={t}
            lang={lang}
            palette={palette}
            onTogglePalette={togglePalette}
            session={session}
            posts={publishedPosts}
            allPosts={tombstoneAndLivePosts}
            shops={shops}
            catalogLoading={catalogLoading}
            catalogError={catalogError}
            onRetryCatalog={retryCatalogLoad}
            likedIds={likedIds}
            bookmarkedIds={bookmarkedIds}
            followedShopIds={followedShopIds}
            cartCount={totalCartQty}
            dataSaver={dataSaver}
            isSlowNetwork={isSlowNetwork}
            videoMuted={videoMuted}
            onToggleMute={toggleVideoMuted}
            initialPostId={selectedPostId}
            isAuthenticated={Boolean(session)}
            onRequireAuth={() => setShowAuthModal(true)}
            onRoleBlocked={showRoleBlockedNotice}
            onToggleLike={toggleLike}
            onToggleBookmark={toggleBookmark}
            onToggleFollow={toggleFollowShop}
            onOpenComments={handleOpenComments}
            onOpenOrder={handleOpenOrderSheet}
            onOpenShare={(post) => setSharePost(post)}
            onOpenShopProfile={handleOpenShopProfile}
            onOpenStory={(shop) => setStoryShop(shop)}
            onOpenSearch={() => {
              setMarketInitialQuery('');
              navigateTo('market');
            }}
            onSearchHashtag={(tag) => {
              setMarketInitialQuery(tag);
              navigateTo('market');
            }}
            onPostVisible={recordViewedPost}
          />
        )}

        {appRoute === 'market' && !isAdminUser(session) && !isCourierUser(session) && (
          <Suspense fallback={<ScreenSkeleton />}>
            <MarketScreen
              t={t}
              session={session}
              posts={publishedPosts}
              containerArrivals={containerArrivals}
              promos={promos}
              platformSettings={platformSettings}
              catalogLoading={catalogLoading}
              catalogError={catalogError}
              onRetryCatalog={retryCatalogLoad}
              likedIds={likedIds}
              recentlyViewedIds={recentlyViewedIds}
              compareIds={compareIds}
              cartCount={totalCartQty}
              dataSaver={dataSaver}
              initialQuery={marketInitialQuery}
              onRequireAuth={() => setShowAuthModal(true)}
              callApiWithAuth={callApiWithAuth}
              onWatchPost={handleWatchPost}
              onOpenProductDetail={handleOpenDetail}
              onToggleCompare={handleToggleCompare}
              onOpenComparator={() => setShowComparator(true)}
              onOpenCart={handleOpenCartDrawer}
              onOpenRfq={handleOpenRfqModal}
            />
          </Suspense>
        )}

        {appRoute === 'messages' && !isAdminUser(session) && !isCourierUser(session) && (
          <Suspense fallback={<ScreenSkeleton />}>
            <MessagesScreen
              t={t}
              session={session}
              conversations={conversations}
              rfqs={rfqs}
              posts={tombstoneAndLivePosts}
              activeConversationId={activeConversationId}
              onSelectConversation={setActiveConversationId}
              onSendMessage={sendMessage}
              onRespondOffer={respondToDealOffer}
              onOpenCart={handleOpenCartDrawer}
              onOpenRfqModal={handleOpenRfqModal}
              onOpenAuth={() => setShowAuthModal(true)}
            />
          </Suspense>
        )}

        {(appRoute === 'profile' || appRoute === 'shop') && !isAdminUser(session) && !isCourierUser(session) && (
          <Suspense fallback={<ScreenSkeleton />}>
            <ProfileScreen
              t={t}
              lang={lang}
              onChangeLang={setLang}
              themePref={themePref}
              onChangeTheme={setThemePref}
              palette={palette}
              onTogglePalette={togglePalette}
              session={session}
              paymentMode={paymentMode}
              firebaseUid={firebaseUid}
              profileLoading={profileLoading}
              profileError={profileError}
              onRetryProfile={retryProfileLoad}
              isOnline={isOnline}
              viewedShop={viewedShop}
              shops={shops}
              posts={tombstoneAndLivePosts}
              likedIds={likedIds}
              bookmarkedIds={bookmarkedIds}
              followedShopIds={followedShopIds}
              orders={orders}
              transactions={transactions}
              withdrawalRequests={withdrawalRequests}
              notifications={notifications}
              notifPrefs={notifPrefs}
              appRating={appRating}
              subTab={profileSubTab}
              onSubTabChange={setProfileSubTab}
              dataSaver={dataSaver}
              manualDataSaver={manualDataSaver}
              onToggleDataSaver={toggleManualDataSaver}
              pwaInstallable={isInstallable}
              pwaInstalled={isInstalled}
              pwaIsIOS={isIOS}
              onInstallPwa={install}
              onOpenAuth={() => setShowAuthModal(true)}
              onSignOut={signOutUser}
              onWatchPost={handleWatchPost}
              onOpenProductDetail={handleOpenDetail}
              onClearViewedShop={() => navigateTo('profile')}
              onMessageShop={(shop) => handleNegotiateWithShop(shop)}
              onOpenVendorStudio={handleOpenVendorStudio}
              onOpenAdminConsole={() => {
                if (canAccessAdmin(session)) navigateTo('admin');
              }}
              onUpdateProfileAvatar={updateProfileAvatar}
              onCancelOrder={cancelOrder}
              onConfirmDelivery={confirmOrderDelivery}
              onRetryOrderPayment={retryOrderPayment}
              onOpenDispute={openOrderDispute}
              onRateOrder={rateOrder}
              onSubmitStructuredReview={submitStructuredReview}
              onReorder={reorderItems}
              onOpenCart={handleOpenCartDrawer}
              onDeposit={depositToWallet}
              onWithdraw={withdrawFromWallet}
              onSetEscrowPin={setEscrowPin}
              onSaveDeliveryHubs={saveDeliveryHubs}
              onSaveMoMoAccounts={saveMoMoAccounts}
              onToggleNotifPref={toggleNotifPref}
              onMarkNotifRead={markNotificationRead}
              onNavigateNotif={(n) => {
                if (n.linkRoute) navigateTo(n.linkRoute);
              }}
              onMarkAllNotifsRead={markAllNotifsRead}
              onApplyReferralCode={applyReferralCode}
              onSubmitAppRating={submitAppRating}
              onResetDemo={() => {
                resetDemo();
                setProfileSubTab('posts');
                setViewedShopId(null);
                setSelectedPostId(null);
                setShowAuthModal(false);
                navigateTo('feed', { replace: true });
              }}
            />
          </Suspense>
        )}
        </div>
      </main>

      {/* Mobile Navigation Bar (hidden on full-screen Admin / Vendor / Courier workspaces) */}
      {appRoute !== 'admin' && appRoute !== 'vendor' && appRoute !== 'courier' && !isAdminUser(session) && !isCourierUser(session) && (
      <nav
        aria-label="Navigation mobile"
        className={`lg:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-[var(--dropp-elevated)]/95 backdrop-blur-md border-t border-[var(--dropp-border)] grid ${
          isApprovedVendor ? 'grid-cols-5' : 'grid-cols-4'
        } items-center px-1`}
      >
        <button
          type="button"
          onClick={() => navigateTo('feed')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 ${
            activeTab === 'feed' ? 'text-[var(--dropp-accent)]' : 'text-[var(--dropp-muted)]'
          }`}
        >
          <Home className="w-5 h-5" aria-hidden="true" />
          <span className="text-[10px] font-medium">{t.nav.feed}</span>
        </button>

        <button
          type="button"
          onClick={() => navigateTo('market')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 ${
            activeTab === 'market' ? 'text-[var(--dropp-accent)]' : 'text-[var(--dropp-muted)]'
          }`}
        >
          <Compass className="w-5 h-5" aria-hidden="true" />
          <span className="text-[10px] font-medium">{t.nav.market}</span>
        </button>

        {isApprovedVendor && (
          <button
            type="button"
            onClick={() => setShowCreateSheet(true)}
            aria-label={t.nav.create}
            className="min-h-[44px] flex items-center justify-center"
          >
            <span
              style={{ background: 'var(--dropp-gradient)' }}
              className="w-11 h-8 rounded-xl text-[var(--dropp-cta-text)] flex items-center justify-center shadow-md"
            >
              <Plus className="w-5 h-5 stroke-[2.6]" aria-hidden="true" />
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={() => navigateTo('messages')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 relative ${
            activeTab === 'messages' ? 'text-[var(--dropp-accent)]' : 'text-[var(--dropp-muted)]'
          }`}
        >
          <MessageSquare className="w-5 h-5" aria-hidden="true" />
          <span className="text-[10px] font-medium">{t.nav.messages}</span>
          {unreadMessagesCount > 0 && (
            <span className="absolute top-1 right-4 w-2 h-2 rounded-full bg-[var(--dropp-cta-bg)]" />
          )}
        </button>

        <button
          type="button"
          onClick={() => navigateTo('profile')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 ${
            activeTab === 'profile' ? 'text-[var(--dropp-accent)]' : 'text-[var(--dropp-muted)]'
          }`}
        >
          <User className="w-5 h-5" aria-hidden="true" />
          <span className="text-[10px] font-medium">{t.nav.profile}</span>
        </button>
      </nav>
      )}

      {/* Bottom Sheets & Modals */}
      {commentsPost && (
        <CommentsSheet
          t={t}
          post={commentsPost}
          comments={commentsByPost[commentsPost.postId] || []}
          isAuthenticated={Boolean(session)}
          currentUserId={session?.uid}
          canComment={canLikeAndComment(session)}
          blockedHint={isAdminUser(session) ? t.errors.adminBlocked : isSuspendedVendor(session) ? t.errors.suspendedBlocked : undefined}
          onRequireAuth={() => setShowAuthModal(true)}
          onAddComment={addComment}
          onToggleCommentLike={toggleCommentLike}
          onRetryComment={retryFailedComment}
          onSelectMentionShop={(handle) => {
            const clean = handle.replace(/^@/, '').toLowerCase();
            const match = shops.find(
              (s) => s.handle.replace(/^@/, '').toLowerCase() === clean
            );
            if (match) {
              handleCloseComments();
              handleOpenShopProfile(match.shopId);
            }
          }}
          onClose={handleCloseComments}
        />
      )}

      {activeOrderPost && (
        <QuickOrderSheet
          t={t}
          post={activeOrderPost}
          cartCount={totalCartQty}
          canOrder={!session || canBuy(session)}
          firstOrderReferralDiscountEligible={Boolean(
            session?.referredByCode && !session?.hasCompletedFirstOrder
          )}
          blockedHint={isAdminUser(session) ? t.errors.adminBlocked : isSuspendedVendor(session) ? t.errors.suspendedBlocked : undefined}
          onAddToCart={addToCartPreview}
          onOpenCart={handleOpenCartDrawer}
          onClose={() => setOrderPost(null)}
        />
      )}

      {sharePost && (
        <ShareSheet
          t={t}
          post={sharePost}
          onRecordShare={recordPostShare}
          onClose={() => setSharePost(null)}
        />
      )}

      {storyShop && (
        <StoryPreviewSheet
          t={t}
          shop={storyShop}
          linkedPost={
            storyShop.storyLinkedPostId
              ? posts.find((p) => p.postId === storyShop.storyLinkedPostId)
              : undefined
          }
          canReply={!session || canSendMessage(session)}
          onReplyToShop={(shop) => handleNegotiateWithShop(shop)}
          onOpenLinkedPost={(post) => {
            setStoryShop(null);
            handleOpenDetail(post);
          }}
          onClose={() => setStoryShop(null)}
        />
      )}

      {showCreateSheet && (
        <CreateActionSheet
          t={t}
          session={session}
          onRequireAuth={() => setShowAuthModal(true)}
          onOpenVendorStudio={handleOpenVendorStudio}
          onOpenRfq={handleOpenRfqModal}
          onClose={() => setShowCreateSheet(false)}
        />
      )}

      {activeDetailPost && (
        <Suspense fallback={null}>
          <ProductDetailSheet
            t={t}
            session={session}
            post={activeDetailPost}
            shop={shops.find((s) => s.shopId === activeDetailPost.shopId)}
            reviews={reviewsByPost[activeDetailPost.postId] || []}
            dataSaver={dataSaver}
            isAuthenticated={Boolean(session)}
            onRequireAuth={() => setShowAuthModal(true)}
            onAddToCart={addToCartPreview}
            onBuyNow={(item) => {
              if (session && !canBuy(session)) {
                showRoleBlockedNotice();
                return;
              }
              addToCartPreview(item);
              handleCloseDetail();
              setShowCartDrawer(true);
            }}
            onAddReview={addProductReview}
            onNegotiate={(shop, post) => handleNegotiateWithShop(shop, post)}
            onOpenShop={(shopId) => {
              handleCloseDetail();
              handleOpenShopProfile(shopId);
            }}
            onWatchVideo={(postId) => {
              handleCloseDetail();
              handleWatchPost(postId);
            }}
            onClose={handleCloseDetail}
          />
        </Suspense>
      )}

      {showComparator && (
        <Suspense fallback={null}>
          <ProductComparatorModal
            t={t}
            posts={comparePosts}
            onRemovePost={(id) =>
              setCompareIds((prev) => prev.filter((item) => item !== id))
            }
            onSelectPost={(post) => {
              setShowComparator(false);
              handleOpenDetail(post);
            }}
            onClose={() => setShowComparator(false)}
          />
        </Suspense>
      )}

      {showCartDrawer && canOpenCart && (
        <Suspense fallback={null}>
          <CartCheckoutDrawer
            t={t}
            cartItems={cartItems}
            shops={shops}
            posts={tombstoneAndLivePosts}
            session={session}
            paymentMode={paymentMode}
            isOnline={isOnline}
            onRequireAuth={() => setShowAuthModal(true)}
            onUpdateQty={updateCartItemQty}
            onCheckout={checkoutCart}
            onInitiateMoMoGateway={initiateMoMoGateway}
            onViewOrders={() => {
              setShowCartDrawer(false);
              setProfileSubTab('orders');
              navigateTo('profile');
            }}
            onClose={() => setShowCartDrawer(false)}
          />
        </Suspense>
      )}

      {showRfqModal && (
        <Suspense fallback={null}>
          <RfqModal
            t={t}
            session={session}
            rfqs={rfqs}
            onRequireAuth={() => setShowAuthModal(true)}
            onCreateRfq={createRfq}
            onSubmitOffer={submitRfqOffer}
            onAcceptOffer={acceptRfqOffer}
            onOpenCart={() => {
              setShowRfqModal(false);
              handleOpenCartDrawer();
            }}
            onClose={() => setShowRfqModal(false)}
          />
        </Suspense>
      )}

      {showAuthModal && (
        <Suspense fallback={null}>
          <AuthModal
            t={t}
            lang={lang}
            onResetDemo={() => {
              resetDemo();
              setProfileSubTab('posts');
              setViewedShopId(null);
              setSelectedPostId(null);
              setShowAuthModal(false);
              navigateTo('feed', { replace: true });
            }}
            onClose={() => setShowAuthModal(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
