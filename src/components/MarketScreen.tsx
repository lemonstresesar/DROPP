import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BadgeCheck,
  Camera,
  FileText,
  Loader2,
  Play,
  Scale,
  Search,
  Ship,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import type { DroppDictionary } from '../i18n/translations';
import type {
  ContainerArrival,
  FeedPost,
  MarketplaceCategory,
  MarketSortOption,
  PlatformSettings,
  UserSession,
  VendorPromo,
} from '../types/dropp';
import { formatFcfa } from '../utils/formatters';
import { buildCloudinaryMediaUrl } from '../utils/cloudinary';
import {
  filterAndSortMarketPosts,
  formatPromoCountdown,
  getEffectivePromoPercent,
  isPostOrderable,
  MAX_COMPARATOR_ITEMS,
} from '../utils/commerce';
import { canBuy, canCreateRfq, canRespondToRfq } from '../utils/permissions';
import { DEMO_MODE } from '../demo/config';
import { DemoModeBadge } from './DemoModeBadge';

interface MarketScreenProps {
  t: DroppDictionary;
  session: UserSession | null;
  posts: FeedPost[];
  containerArrivals?: ContainerArrival[];
  promos?: VendorPromo[];
  platformSettings?: PlatformSettings;
  catalogLoading?: boolean;
  catalogError?: string | null;
  onRetryCatalog?: () => void;
  likedIds: string[];
  recentlyViewedIds: string[];
  compareIds: string[];
  cartCount: number;
  dataSaver: boolean;
  initialQuery?: string;
  onRequireAuth?: () => void;
  callApiWithAuth?: <T = Record<string, unknown>>(
    url: string,
    init?: RequestInit
  ) => Promise<{ ok: boolean; status: number; data?: T; error?: string }>;
  onWatchPost: (postId: string) => void;
  onOpenProductDetail: (post: FeedPost) => void;
  onToggleCompare: (postId: string) => void;
  onOpenComparator: () => void;
  onOpenCart: () => void;
  onOpenRfq: () => void;
}

const ALL_CATEGORIES: MarketplaceCategory[] = [
  'Mode',
  'Électronique',
  'Beauté',
  'Alimentation',
  'Maison',
  'Autre',
];

const NEIGHBORHOODS = [
  'ALL',
  'Akwa',
  'Bastos',
  'Bonapriso',
  'Ndokoti',
  'Mokolo',
  'Mboppi',
  'Bonamoussadi',
  'Mvan',
];

async function compressImageFileToJpegBase64(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Impossible de lire le fichier image.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Format image non supporté.'));
    el.src = dataUrl;
  });

  const maxDim = 960;
  const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas indisponible.');
  ctx.drawImage(img, 0, 0, w, h);
  const jpegUrl = canvas.toDataURL('image/jpeg', 0.78);
  return jpegUrl.split(',')[1] || '';
}

export const MarketScreen: React.FC<MarketScreenProps> = ({
  t,
  session,
  posts,
  containerArrivals = [],
  promos = [],
  platformSettings,
  catalogLoading,
  catalogError,
  onRetryCatalog,
  likedIds,
  recentlyViewedIds,
  compareIds,
  cartCount,
  dataSaver,
  initialQuery = '',
  onRequireAuth,
  callApiWithAuth,
  onWatchPost,
  onOpenProductDetail,
  onToggleCompare,
  onOpenComparator,
  onOpenCart,
  onOpenRfq,
}) => {
  const showCartBtn = !session || canBuy(session);
  const showRfqBtn = !session || canCreateRfq(session) || canRespondToRfq(session);

  const [query, setQuery] = useState(initialQuery);
  const [category, setCategory] = useState<'ALL' | MarketplaceCategory>('ALL');
  const [city, setCity] = useState<'ALL' | 'Douala' | 'Yaoundé'>('ALL');
  const [neighborhood, setNeighborhood] = useState('ALL');
  const [certifiedOnly, setCertifiedOnly] = useState(false);
  const [sampleOnly, setSampleOnly] = useState(false);
  const [containerArrivalOnly, setContainerArrivalOnly] = useState(false);
  const [filtersDrawerOpen, setFiltersDrawerOpen] = useState(false);
  const [maxPriceStr, setMaxPriceStr] = useState('');
  const [maxMoqStr, setMaxMoqStr] = useState('');
  const [minRating, setMinRating] = useState(0);
  const [sortBy, setSortBy] = useState<MarketSortOption>('recommended');

  const [visibleCount, setVisibleCount] = useState(12);
  const [visualSearchOpen, setVisualSearchOpen] = useState(false);
  const [visualSearchLoading, setVisualSearchLoading] = useState(false);
  const [visualSearchError, setVisualSearchError] = useState('');
  const [visualSearchResult, setVisualSearchResult] = useState<{
    productName: string;
    summary: string;
    keywords: string[];
    matchedPostIds: string[];
  } | null>(null);
  const visualInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    setVisibleCount(12);
  }, [
    query,
    category,
    city,
    neighborhood,
    certifiedOnly,
    sampleOnly,
    containerArrivalOnly,
    maxPriceStr,
    maxMoqStr,
    minRating,
    sortBy,
    visualSearchResult,
  ]);

  const handleVisualFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!session) {
      e.target.value = '';
      setVisualSearchError(t.market.visualSearchAuthRequired);
      onRequireAuth?.();
      return;
    }
    setVisualSearchError('');
    setVisualSearchLoading(true);
    try {
      const imageBase64 = await compressImageFileToJpegBase64(file);
      type VisualResp = {
        ok?: boolean;
        error?: string;
        productName?: string;
        summary?: string;
        keywords?: string[];
        matchedPostIds?: string[];
      };
      let json: VisualResp | undefined;
      let ok = false;
      if (callApiWithAuth) {
        const res = await callApiWithAuth<VisualResp>('/api/ai/visual-search', {
          method: 'POST',
          body: JSON.stringify({ imageBase64, mimeType: 'image/jpeg' }),
        });
        ok = res.ok && Boolean(res.data?.ok);
        json = res.data || { error: res.error };
      } else {
        const { getFirebaseServices } = await import('../lib/firebase');
        const { auth } = await getFirebaseServices();
        const token = await auth.currentUser?.getIdToken().catch(() => undefined);
        const res = await fetch('/api/ai/visual-search', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ imageBase64, mimeType: 'image/jpeg' }),
        });
        json = (await res.json().catch(() => ({}))) as VisualResp;
        ok = res.ok && Boolean(json.ok);
      }
      if (!ok || !json) {
        setVisualSearchError(json?.error || 'Analyse visuelle indisponible.');
        return;
      }
      setVisualSearchResult({
        productName: json.productName || '',
        summary: json.summary || '',
        keywords: Array.isArray(json.keywords) ? json.keywords : [],
        matchedPostIds: Array.isArray(json.matchedPostIds) ? json.matchedPostIds : [],
      });
      setVisualSearchOpen(false);
    } catch (err) {
      setVisualSearchError(err instanceof Error ? err.message : 'Erreur d’analyse photo.');
    } finally {
      setVisualSearchLoading(false);
      e.target.value = '';
    }
  };

  const categories = useMemo<Array<'ALL' | MarketplaceCategory>>(() => {
    const enabled =
      platformSettings?.enabledCategories && platformSettings.enabledCategories.length > 0
        ? platformSettings.enabledCategories
        : ALL_CATEGORIES;
    return ['ALL', ...enabled];
  }, [platformSettings?.enabledCategories]);

  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (category !== 'ALL') count += 1;
    if (city !== 'ALL') count += 1;
    if (neighborhood !== 'ALL') count += 1;
    if (certifiedOnly) count += 1;
    if (sampleOnly) count += 1;
    if (containerArrivalOnly) count += 1;
    if (maxPriceStr.trim()) count += 1;
    if (maxMoqStr.trim()) count += 1;
    if (minRating > 0) count += 1;
    if (sortBy !== 'recommended') count += 1;
    return count;
  }, [
    category,
    city,
    neighborhood,
    certifiedOnly,
    sampleOnly,
    containerArrivalOnly,
    maxPriceStr,
    maxMoqStr,
    minRating,
    sortBy,
  ]);

  const filtered = useMemo(() => {
    const maxPrice = maxPriceStr ? Number(maxPriceStr) : null;
    const maxMoq = maxMoqStr ? Number(maxMoqStr) : null;
    const base = filterAndSortMarketPosts(posts, {
      query,
      category,
      city,
      neighborhood,
      certifiedOnly,
      sampleOnly,
      containerArrivalOnly,
      minPriceFcfa: null,
      maxPriceFcfa: maxPrice && !Number.isNaN(maxPrice) ? maxPrice : null,
      maxMoq: maxMoq && !Number.isNaN(maxMoq) ? maxMoq : null,
      minRating,
      sortBy,
      likedIds,
      recentlyViewedIds,
    });
    if (!visualSearchResult) return base;
    if (visualSearchResult.matchedPostIds.length === 0) return [];
    const rank = new Map(visualSearchResult.matchedPostIds.map((id, i) => [id, i]));
    return base
      .filter((p) => rank.has(p.postId))
      .sort((a, b) => (rank.get(a.postId) ?? 99) - (rank.get(b.postId) ?? 99));
  }, [
    posts,
    query,
    category,
    city,
    neighborhood,
    certifiedOnly,
    sampleOnly,
    containerArrivalOnly,
    maxPriceStr,
    maxMoqStr,
    minRating,
    sortBy,
    likedIds,
    recentlyViewedIds,
    visualSearchResult,
  ]);

  const resetAll = () => {
    setQuery('');
    setCategory('ALL');
    setCity('ALL');
    setNeighborhood('ALL');
    setCertifiedOnly(false);
    setSampleOnly(false);
    setContainerArrivalOnly(false);
    setVisualSearchResult(null);
    setMaxPriceStr('');
    setMaxMoqStr('');
    setMinRating(0);
    setSortBy('recommended');
  };

  return (
    <div className="h-full overflow-y-auto bg-[var(--dropp-bg)] pb-24 lg:pb-8">
      <div className="max-w-5xl mx-auto px-4 pt-4 space-y-3.5">
        {/* Compact Top Header: Title + RFQ + Cart */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-[var(--dropp-text)] tracking-tight">
                {t.market.title}
              </h1>
              <DemoModeBadge lang={t.actions.close === 'Close' ? 'en' : 'fr'} compact />
            </div>
            <p className="text-xs text-[var(--dropp-muted)]">
              {t.market.subtitle} · {filtered.length} {t.market.resultsCount}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {showRfqBtn && (
              <button
                type="button"
                onClick={onOpenRfq}
                className="min-h-[42px] px-3 rounded-xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] hover:border-[var(--dropp-border-strong)] text-xs font-semibold text-[var(--dropp-text)] inline-flex items-center gap-1.5"
              >
                <FileText className="w-4 h-4 text-[var(--dropp-accent)]" aria-hidden="true" />
                <span>{t.market.rfqBannerBtn}</span>
              </button>
            )}

            {showCartBtn && (
              <button
                type="button"
                onClick={onOpenCart}
                aria-label={t.actions.cart}
                className="relative min-h-[42px] px-3.5 rounded-xl bg-[var(--dropp-cta-bg)] hover:bg-[var(--dropp-cta-hover)] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
              >
                <ShoppingBag className="w-4 h-4" aria-hidden="true" />
                <span>{t.actions.cart}</span>
                {cartCount > 0 && (
                  <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-black text-white text-[11px] tabular-nums">
                    {cartCount}
                  </span>
                )}
              </button>
            )}
          </div>
        </div>

        {/* Single Compact Search + Filters Drawer Trigger (Products show immediately below!) */}
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-[var(--dropp-muted)] absolute left-3.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.feed.searchPlaceholder}
              aria-label={t.feed.searchPlaceholder}
              className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] text-sm text-[var(--dropp-text)] placeholder:text-[var(--dropp-muted)] focus:outline-none focus:border-[var(--dropp-accent)]"
            />
          </div>
          {!DEMO_MODE && (
          <button
            type="button"
            onClick={() => {
              if (!session) {
                onRequireAuth?.();
                return;
              }
              setVisualSearchOpen(true);
            }}
            aria-label={t.market.visualSearchBtn}
            title={t.market.visualSearchBtn}
            className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 ${
              visualSearchResult
                ? 'border-[var(--dropp-accent)] bg-[var(--dropp-accent)]/15 text-[var(--dropp-accent)]'
                : 'border-[var(--dropp-border)] bg-[var(--dropp-surface)] text-[var(--dropp-text)]'
            }`}
          >
            <Camera className="w-4 h-4" aria-hidden="true" />
            <span className="hidden sm:inline">{t.market.visualSearchBtn}</span>
          </button>
          )}
          <button
            type="button"
            onClick={() => setFiltersDrawerOpen(true)}
            className={`min-h-[44px] px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 ${
              activeFiltersCount > 0
                ? 'border-[var(--dropp-accent)] bg-[var(--dropp-accent)]/15 text-[var(--dropp-text)]'
                : 'border-[var(--dropp-border)] bg-[var(--dropp-surface)] text-[var(--dropp-text)]'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
            <span>
              {t.market.filtersBtn}
              {activeFiltersCount > 0 ? ` (${activeFiltersCount})` : ''}
            </span>
          </button>
        </div>

        {/* Active Visual Search Banner */}
        {visualSearchResult && (
          <div className="p-3 rounded-xl bg-[var(--dropp-surface)] border border-[var(--dropp-accent)]/60 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="space-y-0.5 min-w-0">
              <div className="font-bold text-[var(--dropp-text)] inline-flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[var(--dropp-accent)]" aria-hidden="true" />
                <span>{visualSearchResult.productName}</span>
              </div>
              {visualSearchResult.summary && (
                <p className="text-[11px] text-[var(--dropp-muted)]">{visualSearchResult.summary}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setVisualSearchResult(null)}
              className="min-h-[36px] px-3 rounded-lg bg-[var(--dropp-surface-alt)] border border-[var(--dropp-border)] text-xs font-semibold text-[var(--dropp-text)]"
            >
              {t.market.visualSearchClear}
            </button>
          </div>
        )}

        {/* PAD / PAK Container Arrivals Strip */}
        {containerArrivals.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wide text-[var(--dropp-muted)] inline-flex items-center gap-1.5">
                <Ship className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                <span>{t.market.containersTitle}</span>
              </h2>
              <button
                type="button"
                onClick={() => setContainerArrivalOnly((v) => !v)}
                className={`text-[11px] font-semibold ${
                  containerArrivalOnly ? 'text-[var(--dropp-accent)]' : 'text-[var(--dropp-muted)] hover:text-[var(--dropp-text)]'
                }`}
              >
                {t.market.containerFilterBtn}
              </button>
            </div>
            <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-1">
              {containerArrivals.slice(0, 6).map((c) => (
                <button
                  key={c.arrivalId}
                  type="button"
                  onClick={() => {
                    setContainerArrivalOnly(true);
                    setQuery(c.containerCode);
                  }}
                  className="shrink-0 min-w-[210px] p-2.5 rounded-xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] hover:border-emerald-500/60 text-left space-y-1 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-bold text-emerald-500">{c.containerCode}</span>
                    <span className="text-[var(--dropp-muted)]">{c.etaDate}</span>
                  </div>
                  <div className="text-xs font-semibold text-[var(--dropp-text)] truncate">{c.shopName}</div>
                  <div className="text-[11px] text-[var(--dropp-muted)] truncate">
                    {c.port} · {c.status.replace('_', ' ')}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Comparator Strip if >= 1 selected */}
        {compareIds.length > 0 && (
          <div className="p-3 rounded-xl bg-[var(--dropp-surface)] border border-[var(--dropp-accent)]/60 flex items-center justify-between gap-3">
            <div className="text-xs text-[var(--dropp-text)] tabular-nums">
              {compareIds.length}/{MAX_COMPARATOR_ITEMS} {t.market.compareSelected}
            </div>
            <button
              type="button"
              onClick={onOpenComparator}
              className="min-h-[40px] px-4 rounded-xl bg-[var(--dropp-cta-bg)] hover:bg-[var(--dropp-cta-hover)] text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Scale className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.market.compareOpen}</span>
            </button>
          </div>
        )}

        {/* Product Grid */}
        {catalogLoading && posts.length === 0 ? (
          <div className="py-16 text-center space-y-3">
            <div className="w-8 h-8 rounded-full border-2 border-[var(--dropp-accent)] border-t-transparent animate-spin mx-auto" />
          </div>
        ) : catalogError && posts.length === 0 ? (
          <div className="py-16 text-center space-y-3">
            <p className="text-sm font-semibold text-[#FCA5A5]">{t.errors.catalogLoadDesc}</p>
            <p className="text-xs text-[var(--dropp-muted)]">{catalogError}</p>
            {onRetryCatalog && (
              <button
                type="button"
                onClick={onRetryCatalog}
                className="min-h-[40px] px-4 rounded-xl bg-[var(--dropp-cta-bg)] text-white text-xs font-bold"
              >
                {t.errors.retry}
              </button>
            )}
          </div>
        ) : posts.length === 0 ? (
          <div className="py-16 text-center text-sm text-[var(--dropp-muted)]">
            {t.errors.emptyCatalog}
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-16 text-center space-y-3">
            <p className="text-sm text-[var(--dropp-muted)]">{t.market.noResults}</p>
            {activeFiltersCount > 0 && (
              <button
                type="button"
                onClick={resetAll}
                className="min-h-[40px] px-4 rounded-xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] text-xs font-semibold text-[var(--dropp-text)]"
              >
                {t.market.resetFilters}
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
              {filtered.slice(0, visibleCount).map((post) => {
              const inCompare = compareIds.includes(post.postId);
              const activePromoPct = getEffectivePromoPercent(post);
              const promoCountdown =
                activePromoPct > 0 ? formatPromoCountdown(post.promoExpiresAt) : null;
              const hasActiveShopPromo = promos.some(
                (pr) =>
                  pr.active &&
                  pr.shopId === post.shopId &&
                  (!pr.expiresAt || Date.parse(pr.expiresAt) > Date.now()) &&
                  (pr.targetScope === 'all' || pr.targetPostIds?.includes(post.postId))
              );
              const orderable = isPostOrderable(post);
              return (
                <article
                  key={post.postId}
                  className="bg-[var(--dropp-surface)] border border-[var(--dropp-border)] rounded-2xl overflow-hidden flex flex-col"
                >
                  <div className="relative aspect-[3/4] bg-black">
                    <img
                      src={buildCloudinaryMediaUrl(post.posterUrl, {
                        dataSaver,
                        isThumbnail: true,
                      })}
                      alt={post.title}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => onWatchPost(post.postId)}
                      aria-label={`${t.market.watchVideo} — ${post.title}`}
                      className="absolute top-2 right-2 min-w-[36px] min-h-[36px] w-9 h-9 rounded-full bg-black/75 backdrop-blur-sm text-white flex items-center justify-center hover:bg-black"
                    >
                      <Play className="w-4 h-4 fill-white" aria-hidden="true" />
                    </button>

                    <div className="absolute top-2 left-2 flex flex-col gap-1 items-start">
                      {(activePromoPct > 0 || hasActiveShopPromo) && (
                        <span className="px-2 py-0.5 rounded-md bg-black/85 border border-[var(--dropp-accent)]/50 text-[var(--dropp-accent)] text-[11px] font-bold">
                          {activePromoPct > 0 ? `-${activePromoPct}%` : t.market.promoTag}
                          {promoCountdown ? ` · ${promoCountdown}` : ''}
                        </span>
                      )}
                      {!orderable && (
                        <span className="px-2 py-0.5 rounded-md bg-amber-950/90 border border-amber-500/40 text-amber-300 text-[10px] font-bold">
                          {t.vendor.unavailableBadge}
                        </span>
                      )}
                      {post.isContainerArrival && (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-950/90 border border-emerald-500/40 text-emerald-300 text-[10px] font-semibold">
                          {post.containerRef || 'PAD/PAK'}
                        </span>
                      )}
                      {post.isDemo && (
                        <span className="px-2 py-0.5 rounded-md bg-black/80 text-zinc-200 text-[10px] font-medium">
                          {t.market.demoBadge}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => onToggleCompare(post.postId)}
                      aria-pressed={inCompare}
                      className={`absolute bottom-2 right-2 px-2.5 py-1 rounded-lg text-[11px] font-semibold backdrop-blur-sm ${
                        inCompare
                          ? 'bg-[var(--dropp-cta-bg)] text-white font-bold'
                          : 'bg-black/75 text-white hover:bg-black'
                      }`}
                    >
                      {inCompare ? t.market.compareSelected : t.market.compareAdd}
                    </button>
                  </div>

                  <div className="p-3 flex-1 flex flex-col justify-between gap-2">
                    <div>
                      <div className="flex items-start justify-between gap-1.5 text-[11px] text-[var(--dropp-muted)]">
                        <span className="inline-flex items-center gap-1 flex-wrap">
                          <span className="font-medium text-[var(--dropp-text)]/90">
                            {post.shopName}
                          </span>
                          {post.shopCertified && (
                            <BadgeCheck
                              className="w-3.5 h-3.5 text-[var(--dropp-accent)] shrink-0"
                              aria-hidden="true"
                            />
                          )}
                        </span>
                        <span className="inline-flex items-center gap-0.5 text-[#9A5B00] dark:text-[#F5A524] shrink-0 tabular-nums font-medium">
                          <Star
                            className="w-3 h-3 fill-[#F5A524] text-[#F5A524]"
                            aria-hidden="true"
                          />
                          {post.rating}
                        </span>
                      </div>
                      <h2 className="mt-1 text-xs font-semibold text-[var(--dropp-text)] line-clamp-2 leading-snug">
                        {post.title}
                      </h2>
                    </div>

                    <div>
                      <div className="flex items-baseline justify-between gap-1">
                        <span className="text-sm font-bold text-[var(--dropp-accent)] tabular-nums">
                          {formatFcfa(post.priceFcfa)}
                        </span>
                        <span className="text-[11px] text-[var(--dropp-muted)] tabular-nums">
                          {t.feed.moqLabel} {post.moq}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenProductDetail(post)}
                        className="mt-2 w-full min-h-[40px] rounded-xl bg-[var(--dropp-cta-bg)] hover:bg-[var(--dropp-cta-hover)] text-white text-xs font-bold transition-colors"
                      >
                        {t.market.viewProduct}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
            </div>
            {visibleCount < filtered.length && (
              <div className="flex justify-center pt-1">
                <button
                  type="button"
                  onClick={() => setVisibleCount((c) => c + 12)}
                  className="min-h-[44px] px-6 rounded-xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] hover:border-[var(--dropp-accent)] text-xs font-bold text-[var(--dropp-text)]"
                >
                  {t.actions.loadMore} ({filtered.length - visibleCount})
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Filters Drawer Overlay */}
      {filtersDrawerOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
          onClick={() => setFiltersDrawerOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t.market.filtersBtn}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-[var(--dropp-elevated)] border border-[var(--dropp-border)] rounded-t-3xl sm:rounded-2xl max-h-[88dvh] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--dropp-border)]">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-[var(--dropp-accent)]" aria-hidden="true" />
                <h2 className="text-base font-bold text-[var(--dropp-text)]">
                  {t.market.filtersBtn}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setFiltersDrawerOpen(false)}
                aria-label={t.actions.close}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-[var(--dropp-muted)] hover:text-[var(--dropp-text)]"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* Categories */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-[var(--dropp-muted)]">Catégorie</div>
                <div className="flex flex-wrap gap-2">
                  {categories.map((cat) => {
                    const active = category === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setCategory(cat)}
                        className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors ${
                          active
                            ? 'bg-[var(--dropp-cta-bg)] text-white'
                            : 'bg-[var(--dropp-surface)] text-[var(--dropp-text)] border border-[var(--dropp-border)]'
                        }`}
                      >
                        {cat === 'ALL' ? t.market.allCategories : cat}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* City, Neighborhood, Sort */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1 text-xs text-[var(--dropp-muted)]">
                  <span>{t.auth.cityLabel}</span>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value as 'ALL' | 'Douala' | 'Yaoundé')}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs font-medium text-[var(--dropp-text)]"
                  >
                    <option value="ALL">{t.market.allCities}</option>
                    <option value="Douala">Douala</option>
                    <option value="Yaoundé">Yaoundé</option>
                  </select>
                </label>

                <label className="space-y-1 text-xs text-[var(--dropp-muted)]">
                  <span>{t.cart.neighborhoodLabel}</span>
                  <select
                    value={neighborhood}
                    onChange={(e) => setNeighborhood(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs font-medium text-[var(--dropp-text)]"
                  >
                    {NEIGHBORHOODS.map((n) => (
                      <option key={n} value={n}>
                        {n === 'ALL' ? t.market.allNeighborhoods : n}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1 text-xs text-[var(--dropp-muted)] sm:col-span-2">
                  <span>{t.market.sortLabel}</span>
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as MarketSortOption)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs font-medium text-[var(--dropp-text)]"
                  >
                    <option value="recommended">{t.market.sortRecommended}</option>
                    <option value="price_asc">{t.market.sortPriceAsc}</option>
                    <option value="price_desc">{t.market.sortPriceDesc}</option>
                    <option value="rating_desc">{t.market.sortRating}</option>
                    <option value="popular">{t.market.sortPopular}</option>
                    <option value="moq_asc">{t.market.sortMoqAsc}</option>
                  </select>
                </label>
              </div>

              {/* Price / MOQ / Rating */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="space-y-1 text-xs text-[var(--dropp-muted)]">
                  <span>{t.market.maxPriceLabel}</span>
                  <input
                    type="number"
                    value={maxPriceStr}
                    onChange={(e) => setMaxPriceStr(e.target.value)}
                    placeholder="50000"
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-[var(--dropp-text)]"
                  />
                </label>
                <label className="space-y-1 text-xs text-[var(--dropp-muted)]">
                  <span>{t.market.maxMoqLabel}</span>
                  <input
                    type="number"
                    value={maxMoqStr}
                    onChange={(e) => setMaxMoqStr(e.target.value)}
                    placeholder="10"
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-[var(--dropp-text)]"
                  />
                </label>
                <label className="space-y-1 text-xs text-[var(--dropp-muted)]">
                  <span>{t.market.minRatingLabel}</span>
                  <select
                    value={minRating}
                    onChange={(e) => setMinRating(Number(e.target.value))}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-[var(--dropp-text)]"
                  >
                    <option value={0}>Toutes</option>
                    <option value={4.5}>4.5+</option>
                    <option value={4.8}>4.8+</option>
                  </select>
                </label>
              </div>

              <div className="flex flex-wrap gap-4">
                <label className="inline-flex items-center gap-2.5 text-xs text-[var(--dropp-text)] min-h-[44px] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={certifiedOnly}
                    onChange={(e) => setCertifiedOnly(e.target.checked)}
                    className="w-4 h-4 accent-[var(--dropp-accent)]"
                  />
                  <span>{t.market.certifiedOnly}</span>
                </label>
                <label className="inline-flex items-center gap-2.5 text-xs text-[var(--dropp-text)] min-h-[44px] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={containerArrivalOnly}
                    onChange={(e) => setContainerArrivalOnly(e.target.checked)}
                    className="w-4 h-4 accent-[var(--dropp-accent)]"
                  />
                  <span>{t.market.containerFilterBtn}</span>
                </label>
                <label className="inline-flex items-center gap-2.5 text-xs text-[var(--dropp-text)] min-h-[44px] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sampleOnly}
                    onChange={(e) => setSampleOnly(e.target.checked)}
                    className="w-4 h-4 accent-[var(--dropp-accent)]"
                  />
                  <span>{t.market.sampleFilterBtn}</span>
                </label>
              </div>
            </div>

            <div className="p-4 border-t border-[var(--dropp-border)] flex items-center gap-2.5 bg-[var(--dropp-bg)]">
              <button
                type="button"
                onClick={resetAll}
                className="min-h-[44px] px-4 rounded-xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] text-xs font-semibold text-[var(--dropp-text)]"
              >
                {t.market.resetFilters}
              </button>
              <button
                type="button"
                onClick={() => setFiltersDrawerOpen(false)}
                className="flex-1 min-h-[44px] rounded-xl bg-[var(--dropp-cta-bg)] hover:bg-[var(--dropp-cta-hover)] text-white text-xs font-bold"
              >
                {t.market.applyFiltersBtn} ({filtered.length})
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Visual Search AI Modal */}
      {!DEMO_MODE && visualSearchOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
          onClick={() => setVisualSearchOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t.market.visualSearchTitle}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[var(--dropp-elevated)] border border-[var(--dropp-border)] rounded-t-3xl sm:rounded-2xl p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[var(--dropp-text)] inline-flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[var(--dropp-accent)]" aria-hidden="true" />
                <span>{t.market.visualSearchTitle}</span>
              </h2>
              <button
                type="button"
                onClick={() => setVisualSearchOpen(false)}
                aria-label={t.actions.close}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-[var(--dropp-muted)]"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <p className="text-xs text-[var(--dropp-muted)] leading-relaxed">{t.market.visualSearchDesc}</p>
            {visualSearchError && (
              <p className="text-xs text-[#FCA5A5] bg-red-950/40 border border-red-500/40 rounded-xl p-2.5">
                {visualSearchError}
              </p>
            )}
            <input
              ref={visualInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleVisualFile}
              className="hidden"
            />
            <button
              type="button"
              disabled={visualSearchLoading}
              onClick={() => visualInputRef.current?.click()}
              className="w-full min-h-[48px] rounded-xl bg-[var(--dropp-cta-bg)] hover:bg-[var(--dropp-cta-hover)] text-white text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {visualSearchLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>{t.market.visualSearchAnalyzing}</span>
                </>
              ) : (
                <>
                  <Camera className="w-4 h-4" aria-hidden="true" />
                  <span>{t.market.visualSearchPick}</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
