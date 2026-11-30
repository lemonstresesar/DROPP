import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BadgeCheck,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Globe,
  History,
  LogOut,
  MapPin,
  Monitor,
  Moon,
  Package,
  Palette,
  Phone,
  ShieldCheck,
  Sun,
  Truck,
  Wallet,
} from 'lucide-react';
import type { DroppDictionary } from '../i18n/translations';
import type { ColorPalette } from '../hooks/useTheme';
import type {
  LanguageCode,
  OrderRecord,
  ShopProfile,
  UserSession,
  WalletTransaction,
  WithdrawalRequestRecord,
} from '../types/dropp';
import { formatFcfa } from '../utils/formatters';
import { isCourierUser } from '../utils/permissions';
import { DroppLogo } from './DroppLogo';
import { DemoModeBadge } from './DemoModeBadge';

export type CourierTab = 'available' | 'active' | 'history' | 'wallet';

interface CourierDashboardScreenProps {
  t: DroppDictionary;
  lang: LanguageCode;
  onChangeLang: (lang: LanguageCode) => void;
  themePref: 'dark' | 'light' | 'system';
  onChangeTheme: (pref: 'dark' | 'light' | 'system') => void;
  palette: ColorPalette;
  onTogglePalette: () => void;
  onSignOut: () => void;
  session: UserSession | null;
  isOnline: boolean;
  paymentMode: 'sandbox' | 'live';
  orders: OrderRecord[];
  shops: ShopProfile[];
  transactions: WalletTransaction[];
  withdrawalRequests: WithdrawalRequestRecord[];
  onClaimOrder: (orderId: string, courierPhone?: string) => Promise<{ ok: boolean; error?: string }>;
  onCompleteDelivery: (
    orderId: string,
    payload: { code?: string; carrierName?: string; waybillNumber?: string }
  ) => Promise<{ ok: boolean; error?: string }>;
  onWithdraw: (
    amountFcfa: number,
    method: 'mtn_momo' | 'orange_money',
    phone: string,
    pin?: string
  ) => Promise<{ ok: boolean; error?: string; feeFcfa?: number; netFcfa?: number }>;
}

const getOrderPayout = (order: OrderRecord): number =>
  Math.max(1000, order.courierFeeFcfa || order.shippingFeeFcfa || 1500);

export const CourierDashboardScreen: React.FC<CourierDashboardScreenProps> = ({
  t,
  lang,
  onChangeLang,
  themePref,
  onChangeTheme,
  palette,
  onTogglePalette,
  onSignOut,
  session,
  isOnline,
  paymentMode,
  orders,
  shops,
  transactions,
  withdrawalRequests,
  onClaimOrder,
  onCompleteDelivery,
  onWithdraw,
}) => {
  const [activeTab, setActiveTab] = useState<CourierTab>('available');
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [completingId, setCompletingId] = useState<string | null>(null);
  const [pinInputs, setPinInputs] = useState<Record<string, string>>({});
  const [carrierInputs, setCarrierInputs] = useState<Record<string, string>>({});
  const [waybillInputs, setWaybillInputs] = useState<Record<string, string>>({});
  const [orderErrors, setOrderErrors] = useState<Record<string, string>>({});
  const [bannerMsg, setBannerMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Withdrawal form state
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [withdrawMethod, setWithdrawMethod] = useState<'mtn_momo' | 'orange_money'>('mtn_momo');
  const [withdrawPhone, setWithdrawPhone] = useState('699112233');
  const [withdrawPin, setWithdrawPin] = useState('');
  const [withdrawing, setWithdrawing] = useState(false);
  const [withdrawFeedback, setWithdrawFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  const shopById = useMemo(() => {
    const map = new Map<string, ShopProfile>();
    for (const s of shops) map.set(s.shopId, s);
    return map;
  }, [shops]);

  const availableOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          (o.status === 'confirmed' || (o.status === 'delivering' && !o.courierId)) &&
          !o.courierId
      ),
    [orders]
  );

  const activeOrders = useMemo(
    () => orders.filter((o) => o.courierId === session?.uid && o.status === 'delivering'),
    [orders, session?.uid]
  );

  const completedOrders = useMemo(
    () => orders.filter((o) => o.courierId === session?.uid && o.status === 'delivered'),
    [orders, session?.uid]
  );

  if (!isCourierUser(session)) {
    return (
      <div className="min-h-screen bg-[var(--dropp-bg)] text-[var(--dropp-text)] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-[var(--dropp-border)] bg-[var(--dropp-surface)] p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[var(--dropp-accent-soft)] text-[var(--dropp-accent)] flex items-center justify-center mx-auto">
            <Truck className="w-6 h-6" aria-hidden="true" />
          </div>
          <h1 className="text-lg font-extrabold">{t.courier.accessDeniedTitle}</h1>
          <p className="text-sm text-[var(--dropp-muted)]">{t.courier.accessDeniedDesc}</p>
          <button
            type="button"
            onClick={onSignOut}
            className="min-h-[44px] px-5 rounded-xl bg-[var(--dropp-cta-bg)] hover:bg-[var(--dropp-cta-hover)] text-[var(--dropp-cta-text)] text-sm font-bold"
          >
            {t.auth?.signOut || (lang === 'en' ? 'Sign out' : 'Déconnexion')}
          </button>
        </div>
      </div>
    );
  }

  const handleClaim = async (order: OrderRecord) => {
    setBannerMsg(null);
    setOrderErrors((prev) => ({ ...prev, [order.orderId]: '' }));
    setClaimingId(order.orderId);
    const res = await onClaimOrder(order.orderId, '699112233');
    setClaimingId(null);
    if (!res.ok) {
      setBannerMsg({
        type: 'err',
        text: res.error || (lang === 'en' ? 'Failed to accept run.' : 'Impossible d’accepter la course.'),
      });
      return;
    }
    setBannerMsg({
      type: 'ok',
      text:
        lang === 'en'
          ? `Run ${order.orderId} accepted! Head to ${order.shopName}.`
          : `Course ${order.orderId} acceptée ! Rendez-vous chez ${order.shopName}.`,
    });
    setActiveTab('active');
  };

  const handleComplete = async (e: React.FormEvent, order: OrderRecord) => {
    e.preventDefault();
    setBannerMsg(null);
    setOrderErrors((prev) => ({ ...prev, [order.orderId]: '' }));
    setCompletingId(order.orderId);
    const isInterCity = order.deliveryMode === 'inter_city';
    const payload = isInterCity
      ? {
          carrierName: (carrierInputs[order.orderId] || order.carrierName || 'Finexs').trim(),
          waybillNumber: (waybillInputs[order.orderId] || order.waybillNumber || '').trim(),
        }
      : {
          code: (pinInputs[order.orderId] || '').trim(),
        };

    const res = await onCompleteDelivery(order.orderId, payload);
    setCompletingId(null);
    if (!res.ok) {
      setOrderErrors((prev) => ({
        ...prev,
        [order.orderId]:
          res.error || (lang === 'en' ? 'Validation failed.' : 'Validation impossible.'),
      }));
      return;
    }
    setPinInputs((prev) => ({ ...prev, [order.orderId]: '' }));
    const earned = getOrderPayout(order);
    setBannerMsg({
      type: 'ok',
      text:
        lang === 'en'
          ? `Delivery ${order.orderId} completed! +${formatFcfa(earned)} credited.`
          : `Livraison ${order.orderId} validée ! +${formatFcfa(earned)} crédités à votre portefeuille.`,
    });
  };

  const handleWithdrawSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setWithdrawFeedback(null);
    const amount = Math.round(Number(withdrawAmount || 0));
    if (amount < 1000 || withdrawPhone.trim().length < 8) {
      setWithdrawFeedback({
        type: 'err',
        text:
          lang === 'en'
            ? 'Minimum withdrawal is 1,000 FCFA with a valid phone number.'
            : 'Montant minimum 1 000 FCFA avec numéro valide requis.',
      });
      return;
    }
    setWithdrawing(true);
    const res = await onWithdraw(amount, withdrawMethod, withdrawPhone.trim(), withdrawPin.trim() || undefined);
    setWithdrawing(false);
    if (!res.ok) {
      setWithdrawFeedback({
        type: 'err',
        text: res.error || (lang === 'en' ? 'Withdrawal failed.' : 'Échec de la demande de retrait.'),
      });
      return;
    }
    setWithdrawAmount('');
    setWithdrawPin('');
    setWithdrawFeedback({
      type: 'ok',
      text:
        lang === 'en'
          ? `Withdrawal request submitted (${formatFcfa(res.netFcfa ?? amount)} net).`
          : `Demande de retrait enregistrée (${formatFcfa(res.netFcfa ?? amount)} net).`,
    });
  };

  const navItems: Array<{ id: CourierTab; label: string; badge?: number; icon: React.ReactNode }> = [
    {
      id: 'available',
      label: t.courier.tabAvailable,
      badge: availableOrders.length,
      icon: <Package className="w-4 h-4 shrink-0" aria-hidden="true" />,
    },
    {
      id: 'active',
      label: t.courier.tabActive,
      badge: activeOrders.length,
      icon: <Truck className="w-4 h-4 shrink-0" aria-hidden="true" />,
    },
    {
      id: 'history',
      label: t.courier.tabHistory,
      badge: completedOrders.length,
      icon: <History className="w-4 h-4 shrink-0" aria-hidden="true" />,
    },
    {
      id: 'wallet',
      label: t.courier.tabWallet,
      icon: <Wallet className="w-4 h-4 shrink-0" aria-hidden="true" />,
    },
  ];

  const paletteButtonLabel =
    palette === 'pdf'
      ? lang === 'en'
        ? 'PDF Colors ✓'
        : 'Couleurs PDF ✓'
      : lang === 'en'
        ? 'PDF Colors'
        : 'Couleurs PDF';

  const nextTheme = themePref === 'dark' ? 'light' : themePref === 'light' ? 'system' : 'dark';
  const themeLabel =
    themePref === 'dark'
      ? t.profile.themeDark
      : themePref === 'light'
        ? t.profile.themeLight
        : t.profile.themeSystem;

  return (
    <div className="min-h-screen bg-[var(--dropp-bg)] text-[var(--dropp-text)] flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:border-r lg:border-[var(--dropp-border)] lg:bg-[var(--dropp-surface)] lg:sticky lg:top-0 lg:h-screen">
        <div className="p-4 border-b border-[var(--dropp-border)] flex items-center justify-between gap-2">
          <DroppLogo />
          <DemoModeBadge compact />
        </div>

        <div className="px-4 py-3 border-b border-[var(--dropp-border)] bg-[var(--dropp-surface-alt)]/50">
          <div className="flex items-center gap-2">
            <span className="w-9 h-9 rounded-full bg-[var(--dropp-accent-soft)] text-[var(--dropp-accent)] flex items-center justify-center shrink-0">
              <Truck className="w-4 h-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-[var(--dropp-text)] truncate">
                {session?.displayName}
              </p>
              <p className="text-[11px] text-[var(--dropp-muted)] truncate">
                {session?.city} · {session?.neighborhood}
              </p>
            </div>
          </div>
          {paymentMode === 'sandbox' && (
            <span className="mt-2 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 text-amber-400 border border-amber-500/30 text-[10px] font-bold">
              MODE TEST
            </span>
          )}
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label={t.courier.title}>
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`courier-nav-${item.id}`}
                onClick={() => setActiveTab(item.id)}
                className={`w-full min-h-[42px] px-3 rounded-xl flex items-center justify-between text-xs font-bold transition-colors ${
                  active
                    ? 'bg-[var(--dropp-cta-bg)] text-[var(--dropp-cta-text)]'
                    : 'text-[var(--dropp-muted)] hover:bg-[var(--dropp-surface-alt)] hover:text-[var(--dropp-text)]'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  {item.icon}
                  <span>{item.label}</span>
                </span>
                {typeof item.badge === 'number' && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold tabular-nums ${
                      active
                        ? 'bg-black/20 text-current'
                        : 'bg-[var(--dropp-surface-alt)] text-[var(--dropp-text)]'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[var(--dropp-border)] space-y-2">
          <button
            type="button"
            data-testid="courier-toggle-pdf-palette"
            onClick={onTogglePalette}
            className={`w-full min-h-[38px] px-3 rounded-xl border text-xs font-bold flex items-center justify-between transition-colors ${
              palette === 'pdf'
                ? 'border-[var(--dropp-accent)] bg-[var(--dropp-accent-soft)] text-[var(--dropp-accent)]'
                : 'border-[var(--dropp-border)] bg-[var(--dropp-surface-alt)] text-[var(--dropp-text)]'
            }`}
          >
            <span className="flex items-center gap-2">
              <Palette className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{paletteButtonLabel}</span>
            </span>
          </button>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => onChangeTheme(nextTheme)}
              className="min-h-[38px] px-2.5 rounded-xl border border-[var(--dropp-border)] bg-[var(--dropp-surface-alt)] text-[11px] font-semibold flex items-center justify-center gap-1.5"
            >
              {themePref === 'dark' ? (
                <Moon className="w-3.5 h-3.5" aria-hidden="true" />
              ) : themePref === 'light' ? (
                <Sun className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{themeLabel}</span>
            </button>

            <button
              type="button"
              onClick={() => onChangeLang(lang === 'fr' ? 'en' : 'fr')}
              className="min-h-[38px] px-2.5 rounded-xl border border-[var(--dropp-border)] bg-[var(--dropp-surface-alt)] text-[11px] font-semibold flex items-center justify-center gap-1.5"
            >
              <Globe className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{lang.toUpperCase()}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onSignOut}
            className="w-full min-h-[40px] px-3 rounded-xl border border-red-500/30 bg-red-500/10 text-red-400 text-xs font-bold flex items-center justify-center gap-2 hover:bg-red-500/15"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            <span>{t.auth?.signOut || (lang === 'en' ? 'Sign out' : 'Déconnexion')}</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile Header */}
        <header className="lg:hidden sticky top-0 z-30 bg-[var(--dropp-surface)]/95 backdrop-blur-md border-b border-[var(--dropp-border)] px-3 py-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <DroppLogo />
              <DemoModeBadge compact />
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                data-testid="courier-mobile-toggle-pdf-palette"
                onClick={onTogglePalette}
                aria-label={t.profile.paletteLabel}
                className={`min-h-[34px] px-2.5 rounded-xl border text-[11px] font-bold inline-flex items-center gap-1 ${
                  palette === 'pdf'
                    ? 'border-[var(--dropp-accent)] bg-[var(--dropp-accent-soft)] text-[var(--dropp-accent)]'
                    : 'border-[var(--dropp-border)] bg-[var(--dropp-surface-alt)] text-[var(--dropp-text)]'
                }`}
              >
                <Palette className="w-3.5 h-3.5" aria-hidden="true" />
                <span>PDF</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeTheme(nextTheme)}
                aria-label={t.profile.themeLabel}
                className="min-w-[34px] min-h-[34px] rounded-xl border border-[var(--dropp-border)] bg-[var(--dropp-surface-alt)] flex items-center justify-center"
              >
                {themePref === 'dark' ? (
                  <Moon className="w-3.5 h-3.5" aria-hidden="true" />
                ) : themePref === 'light' ? (
                  <Sun className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={() => onChangeLang(lang === 'fr' ? 'en' : 'fr')}
                className="min-h-[34px] px-2 rounded-xl border border-[var(--dropp-border)] bg-[var(--dropp-surface-alt)] text-[11px] font-bold"
              >
                {lang.toUpperCase()}
              </button>
              <button
                type="button"
                onClick={onSignOut}
                aria-label={t.auth?.signOut || (lang === 'en' ? 'Sign out' : 'Déconnexion')}
                className="min-w-[34px] min-h-[34px] rounded-xl border border-red-500/30 bg-red-500/10 text-red-400 flex items-center justify-center"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`min-h-[36px] px-3 rounded-xl text-xs font-bold whitespace-nowrap inline-flex items-center gap-1.5 transition-colors ${
                    active
                      ? 'bg-[var(--dropp-cta-bg)] text-[var(--dropp-cta-text)]'
                      : 'bg-[var(--dropp-surface-alt)] text-[var(--dropp-muted)]'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                  {typeof item.badge === 'number' && (
                    <span className="px-1.5 py-0.5 rounded-full bg-black/15 text-[10px] font-extrabold tabular-nums">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </header>

        <main className="flex-1 p-4 md:p-6 max-w-5xl w-full mx-auto space-y-5">
          {/* Header + KPI Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-xl font-extrabold text-[var(--dropp-text)] flex items-center gap-2">
                <Truck className="w-5 h-5 text-[var(--dropp-accent)]" aria-hidden="true" />
                <span>{t.courier.title}</span>
              </h1>
              <p className="text-xs text-[var(--dropp-muted)] mt-0.5">{t.courier.subtitle}</p>
            </div>
            {!isOnline && (
              <span className="px-3 py-1 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400 text-xs font-bold">
                {lang === 'en' ? 'Offline' : 'Hors ligne'}
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="rounded-2xl border border-[var(--dropp-border)] bg-[var(--dropp-surface)] p-3.5">
              <p className="text-[11px] font-semibold text-[var(--dropp-muted)]">
                {t.courier.kpiAvailable}
              </p>
              <p className="text-xl font-extrabold text-[var(--dropp-text)] tabular-nums mt-1">
                {availableOrders.length}
              </p>
            </div>
            <div className="rounded-2xl border border-[var(--dropp-border)] bg-[var(--dropp-surface)] p-3.5">
              <p className="text-[11px] font-semibold text-[var(--dropp-muted)]">
                {t.courier.kpiActive}
              </p>
              <p className="text-xl font-extrabold text-[var(--dropp-accent)] tabular-nums mt-1">
                {activeOrders.length}
              </p>
            </div>
            <div className="rounded-2xl border border-[var(--dropp-border)] bg-[var(--dropp-surface)] p-3.5">
              <p className="text-[11px] font-semibold text-[var(--dropp-muted)]">
                {t.courier.kpiCompleted}
              </p>
              <p className="text-xl font-extrabold text-emerald-400 tabular-nums mt-1">
                {completedOrders.length}
              </p>
            </div>
            <div className="rounded-2xl border border-[var(--dropp-border)] bg-[var(--dropp-surface)] p-3.5">
              <p className="text-[11px] font-semibold text-[var(--dropp-muted)]">
                {t.courier.kpiBalance}
              </p>
              <p
                data-testid="courier-wallet-balance"
                className="text-xl font-extrabold text-[var(--dropp-accent)] tabular-nums mt-1"
              >
                {formatFcfa(session?.walletBalanceFcfa || 0)}
              </p>
            </div>
          </div>

          {bannerMsg && (
            <div
              role="status"
              className={`rounded-2xl border p-3.5 text-xs font-semibold flex items-center gap-2 ${
                bannerMsg.type === 'ok'
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
                  : 'border-red-500/40 bg-red-500/10 text-red-400'
              }`}
            >
              {bannerMsg.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
              <span>{bannerMsg.text}</span>
            </div>
          )}

          {/* TAB 1: Available Runs */}
          {activeTab === 'available' && (
            <section className="space-y-3" aria-label={t.courier.tabAvailable}>
              {availableOrders.length === 0 ? (
                <div className="rounded-2xl border border-[var(--dropp-border)] bg-[var(--dropp-surface)] p-8 text-center space-y-2">
                  <Package className="w-8 h-8 text-[var(--dropp-muted)] mx-auto" aria-hidden="true" />
                  <p className="text-sm font-semibold text-[var(--dropp-muted)]">
                    {t.courier.emptyAvailable}
                  </p>
                </div>
              ) : (
                availableOrders.map((order) => {
                  const shop = shopById.get(order.shopId);
                  const payout = getOrderPayout(order);
                  return (
                    <article
                      key={order.orderId}
                      data-testid={`available-run-${order.orderId}`}
                      className="rounded-2xl border border-[var(--dropp-border)] bg-[var(--dropp-surface)] p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-extrabold text-[var(--dropp-text)]">
                              {order.orderId}
                            </span>
                            <span className="px-2 py-0.5 rounded-lg bg-[var(--dropp-accent-soft)] text-[var(--dropp-accent)] text-[10px] font-bold">
                              {order.deliveryMode === 'inter_city'
                                ? lang === 'en'
                                  ? 'Inter-city'
                                  : 'Inter-villes'
                                : lang === 'en'
                                  ? 'Intra-city'
                                  : 'En ville'}
                            </span>
                          </div>
                          <p className="text-xs text-[var(--dropp-muted)] mt-0.5">
                            {order.items.map((it) => `${it.qty}× ${it.title}`).join(' · ')}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-[10px] font-semibold uppercase text-[var(--dropp-muted)]">
                            {t.courier.feeLabel}
                          </p>
                          <p className="text-base font-extrabold text-[var(--dropp-accent)] tabular-nums">
                            +{formatFcfa(payout)}
                          </p>
                        </div>
                      </div>

                      <div className="grid sm:grid-cols-2 gap-2.5 text-xs">
                        <div className="rounded-xl bg-[var(--dropp-surface-alt)] border border-[var(--dropp-border)] p-3 space-y-1">
                          <p className="text-[10px] font-bold uppercase text-[var(--dropp-muted)]">
                            {t.courier.pickupFrom}
                          </p>
                          <p className="font-bold text-[var(--dropp-text)]">{order.shopName}</p>
                          <p className="text-[var(--dropp-muted)] flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>
                              {shop ? `${shop.city} · ${shop.neighborhood}` : order.deliveryCity}
                            </span>
                          </p>
                        </div>
                        <div className="rounded-xl bg-[var(--dropp-surface-alt)] border border-[var(--dropp-border)] p-3 space-y-1">
                          <p className="text-[10px] font-bold uppercase text-[var(--dropp-muted)]">
                            {t.courier.deliverTo}
                          </p>
                          <p className="font-bold text-[var(--dropp-text)]">{order.buyerName}</p>
                          <p className="text-[var(--dropp-muted)] flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>
                              {order.deliveryCity} · {order.deliveryNeighborhood}
                            </span>
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <span className="text-xs text-[var(--dropp-muted)]">
                          {lang === 'en' ? 'Parcel value:' : 'Valeur colis :'}{' '}
                          <strong className="text-[var(--dropp-text)] tabular-nums">
                            {formatFcfa(order.totalFcfa)}
                          </strong>
                        </span>
                        <button
                          type="button"
                          data-testid={`claim-order-${order.orderId}`}
                          disabled={claimingId === order.orderId || !isOnline}
                          onClick={() => handleClaim(order)}
                          className="min-h-[42px] px-4 rounded-xl bg-[var(--dropp-cta-bg)] hover:bg-[var(--dropp-cta-hover)] text-[var(--dropp-cta-text)] text-xs font-extrabold inline-flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <Truck className="w-4 h-4" aria-hidden="true" />
                          <span>
                            {claimingId === order.orderId ? '...' : t.courier.claimBtn}
                          </span>
                        </button>
                      </div>
                    </article>
                  );
                })
              )}
            </section>
          )}

          {/* TAB 2: Active Deliveries */}
          {activeTab === 'active' && (
            <section className="space-y-3" aria-label={t.courier.tabActive}>
              {activeOrders.length === 0 ? (
                <div className="rounded-2xl border border-[var(--dropp-border)] bg-[var(--dropp-surface)] p-8 text-center space-y-2">
                  <Truck className="w-8 h-8 text-[var(--dropp-muted)] mx-auto" aria-hidden="true" />
                  <p className="text-sm font-semibold text-[var(--dropp-muted)]">
                    {t.courier.emptyActive}
                  </p>
                </div>
              ) : (
                activeOrders.map((order) => {
                  const shop = shopById.get(order.shopId);
                  const isInterCity = order.deliveryMode === 'inter_city';
                  const errMsg = orderErrors[order.orderId];
                  const payout = getOrderPayout(order);
                  return (
                    <article
                      key={order.orderId}
                      data-testid={`active-run-${order.orderId}`}
                      className="rounded-2xl border border-[var(--dropp-border)] bg-[var(--dropp-surface)] p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-extrabold text-[var(--dropp-text)]">
                              {order.orderId}
                            </span>
                            <span className="px-2 py-0.5 rounded-lg bg-[var(--dropp-accent-soft)] text-[var(--dropp-accent)] text-[10px] font-bold inline-flex items-center gap-1">
                              <Clock className="w-3 h-3" aria-hidden="true" />
                              <span>{t.orders.statusDelivering}</span>
                            </span>
                          </div>
                          <p className="text-xs text-[var(--dropp-muted)] mt-0.5">
                            {order.items.map((it) => `${it.qty}× ${it.title}`).join(' · ')}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-[10px] font-semibold uppercase text-[var(--dropp-muted)]">
                            {t.courier.feeLabel}
                          </p>
                          <p className="text-base font-extrabold text-[var(--dropp-accent)] tabular-nums">
                            +{formatFcfa(payout)}
                          </p>
                        </div>
                      </div>

                      <div className="grid sm:grid-cols-2 gap-2.5 text-xs">
                        <div className="rounded-xl bg-[var(--dropp-surface-alt)] border border-[var(--dropp-border)] p-3 space-y-1">
                          <p className="text-[10px] font-bold uppercase text-[var(--dropp-muted)]">
                            {t.courier.pickupFrom}
                          </p>
                          <p className="font-bold text-[var(--dropp-text)]">{order.shopName}</p>
                          <p className="text-[var(--dropp-muted)]">
                            {shop ? `${shop.city} · ${shop.neighborhood}` : order.deliveryCity}
                          </p>
                        </div>
                        <div className="rounded-xl bg-[var(--dropp-surface-alt)] border border-[var(--dropp-border)] p-3 space-y-1">
                          <p className="text-[10px] font-bold uppercase text-[var(--dropp-muted)]">
                            {t.courier.deliverTo}
                          </p>
                          <p className="font-bold text-[var(--dropp-text)]">{order.buyerName}</p>
                          <p className="text-[var(--dropp-muted)]">
                            {order.deliveryCity} · {order.deliveryNeighborhood}
                          </p>
                          {order.deliveryPhone && (
                            <p className="text-[var(--dropp-accent)] font-semibold flex items-center gap-1">
                              <Phone className="w-3 h-3" aria-hidden="true" />
                              <span>{order.deliveryPhone}</span>
                            </p>
                          )}
                        </div>
                      </div>

                      <form
                        onSubmit={(e) => handleComplete(e, order)}
                        className="rounded-xl bg-[var(--dropp-surface-alt)] border border-[var(--dropp-border)] p-3 space-y-2.5"
                      >
                        {isInterCity ? (
                          <div className="grid sm:grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[11px] font-bold text-[var(--dropp-text)] mb-1">
                                {t.courier.agencyLabel}
                              </label>
                              <input
                                type="text"
                                value={carrierInputs[order.orderId] ?? order.carrierName ?? 'Finexs'}
                                onChange={(e) =>
                                  setCarrierInputs((prev) => ({
                                    ...prev,
                                    [order.orderId]: e.target.value,
                                  }))
                                }
                                placeholder="Finexs / Danay / Touristique"
                                className="w-full min-h-[40px] px-3 rounded-xl bg-[var(--dropp-bg)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-bold text-[var(--dropp-text)] mb-1">
                                {t.courier.waybillLabel}
                              </label>
                              <input
                                type="text"
                                data-testid={`courier-waybill-${order.orderId}`}
                                value={waybillInputs[order.orderId] ?? order.waybillNumber ?? ''}
                                onChange={(e) =>
                                  setWaybillInputs((prev) => ({
                                    ...prev,
                                    [order.orderId]: e.target.value,
                                  }))
                                }
                                placeholder={t.courier.waybillPlaceholder}
                                className="w-full min-h-[40px] px-3 rounded-xl bg-[var(--dropp-bg)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                              />
                            </div>
                          </div>
                        ) : (
                          <div>
                            <label
                              htmlFor={`pin-${order.orderId}`}
                              className="block text-[11px] font-bold text-[var(--dropp-text)] mb-1"
                            >
                              {t.courier.pinLabel}
                            </label>
                            <div className="flex flex-col sm:flex-row gap-2">
                              <input
                                id={`pin-${order.orderId}`}
                                type="text"
                                inputMode="numeric"
                                maxLength={4}
                                data-testid={`courier-pin-${order.orderId}`}
                                value={pinInputs[order.orderId] ?? ''}
                                onChange={(e) =>
                                  setPinInputs((prev) => ({
                                    ...prev,
                                    [order.orderId]: e.target.value.replace(/\D/g, '').slice(0, 4),
                                  }))
                                }
                                placeholder={t.courier.pinPlaceholder}
                                className="flex-1 min-h-[42px] px-3 rounded-xl bg-[var(--dropp-bg)] border border-[var(--dropp-border)] text-sm font-mono tracking-widest text-[var(--dropp-text)]"
                              />
                              <button
                                type="submit"
                                data-testid={`courier-complete-${order.orderId}`}
                                disabled={completingId === order.orderId || !isOnline}
                                className="min-h-[42px] px-4 rounded-xl bg-[var(--dropp-cta-bg)] hover:bg-[var(--dropp-cta-hover)] text-[var(--dropp-cta-text)] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                              >
                                <ClipboardCheck className="w-4 h-4" aria-hidden="true" />
                                <span>
                                  {completingId === order.orderId ? '...' : t.courier.completeBtn}
                                </span>
                              </button>
                            </div>
                          </div>
                        )}

                        {isInterCity && (
                          <button
                            type="submit"
                            data-testid={`courier-complete-${order.orderId}`}
                            disabled={completingId === order.orderId || !isOnline}
                            className="w-full sm:w-auto min-h-[42px] px-4 rounded-xl bg-[var(--dropp-cta-bg)] hover:bg-[var(--dropp-cta-hover)] text-[var(--dropp-cta-text)] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                          >
                            <ClipboardCheck className="w-4 h-4" aria-hidden="true" />
                            <span>{completingId === order.orderId ? '...' : t.courier.completeBtn}</span>
                          </button>
                        )}

                        {errMsg && (
                          <p
                            data-testid={`courier-error-${order.orderId}`}
                            role="alert"
                            className="text-xs font-semibold text-red-400 flex items-center gap-1.5"
                          >
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>{errMsg}</span>
                          </p>
                        )}
                      </form>
                    </article>
                  );
                })
              )}
            </section>
          )}

          {/* TAB 3: History */}
          {activeTab === 'history' && (
            <section className="space-y-3" aria-label={t.courier.tabHistory}>
              {completedOrders.length === 0 ? (
                <div className="rounded-2xl border border-[var(--dropp-border)] bg-[var(--dropp-surface)] p-8 text-center space-y-2">
                  <History className="w-8 h-8 text-[var(--dropp-muted)] mx-auto" aria-hidden="true" />
                  <p className="text-sm font-semibold text-[var(--dropp-muted)]">
                    {t.courier.emptyHistory}
                  </p>
                </div>
              ) : (
                completedOrders.map((order) => (
                  <article
                    key={order.orderId}
                    data-testid={`history-run-${order.orderId}`}
                    className="rounded-2xl border border-[var(--dropp-border)] bg-[var(--dropp-surface)] p-4 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-extrabold text-[var(--dropp-text)]">
                          {order.orderId}
                        </span>
                        <span className="px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-400 text-[10px] font-bold inline-flex items-center gap-1">
                          <BadgeCheck className="w-3 h-3" aria-hidden="true" />
                          <span>{t.orders.statusDelivered}</span>
                        </span>
                        {order.waybillNumber ? (
                          <span className="px-2 py-0.5 rounded-lg bg-[var(--dropp-surface-alt)] text-[var(--dropp-muted)] text-[10px] font-semibold">
                            {order.carrierName || 'Agence'} · {order.waybillNumber}
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-lg bg-[var(--dropp-surface-alt)] text-[var(--dropp-muted)] text-[10px] font-semibold inline-flex items-center gap-1">
                            <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                            <span>{lang === 'en' ? 'PIN verified' : 'Code PIN validé'}</span>
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[var(--dropp-muted)]">
                        {order.shopName} → {order.buyerName} ({order.deliveryCity} ·{' '}
                        {order.deliveryNeighborhood})
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-extrabold text-emerald-400 tabular-nums">
                        +{formatFcfa(getOrderPayout(order))}
                      </p>
                      <p className="text-[10px] text-[var(--dropp-muted)]">
                        {new Date(order.deliveredAt || order.createdAt).toLocaleDateString(
                          lang === 'en' ? 'en-US' : 'fr-FR'
                        )}
                      </p>
                    </div>
                  </article>
                ))
              )}
            </section>
          )}

          {/* TAB 4: Wallet */}
          {activeTab === 'wallet' && (
            <section className="space-y-4" aria-label={t.courier.tabWallet}>
              <div className="rounded-2xl border border-[var(--dropp-border)] bg-[var(--dropp-surface)] p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold text-[var(--dropp-muted)]">
                    {t.wallet.availableLabel}
                  </p>
                  <p className="text-2xl font-extrabold text-[var(--dropp-accent)] tabular-nums mt-0.5">
                    {formatFcfa(session?.walletBalanceFcfa || 0)}
                  </p>
                </div>
                <div className="text-xs text-[var(--dropp-muted)]">
                  {lang === 'en'
                    ? `${completedOrders.length} completed deliveries`
                    : `${completedOrders.length} livraison(s) terminée(s)`}
                </div>
              </div>

              {/* Withdrawal form */}
              <form
                onSubmit={handleWithdrawSubmit}
                className="rounded-2xl border border-[var(--dropp-border)] bg-[var(--dropp-surface)] p-4 space-y-3"
              >
                <h2 className="text-sm font-extrabold text-[var(--dropp-text)]">
                  {t.wallet.withdrawBtn} (MTN MoMo / Orange Money)
                </h2>
                <div className="grid sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-[var(--dropp-muted)] mb-1">
                      {t.cart.paymentMethodLabel}
                    </label>
                    <select
                      value={withdrawMethod}
                      onChange={(e) =>
                        setWithdrawMethod(e.target.value === 'orange_money' ? 'orange_money' : 'mtn_momo')
                      }
                      className="w-full min-h-[40px] px-3 rounded-xl bg-[var(--dropp-bg)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                    >
                      <option value="mtn_momo">MTN MoMo</option>
                      <option value="orange_money">Orange Money</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[var(--dropp-muted)] mb-1">
                      {t.wallet.amountPlaceholder}
                    </label>
                    <input
                      type="number"
                      min={1000}
                      step={500}
                      value={withdrawAmount}
                      onChange={(e) => setWithdrawAmount(e.target.value)}
                      placeholder="5000"
                      className="w-full min-h-[40px] px-3 rounded-xl bg-[var(--dropp-bg)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[var(--dropp-muted)] mb-1">
                      {t.cart.phoneLabel}
                    </label>
                    <input
                      type="tel"
                      value={withdrawPhone}
                      onChange={(e) => setWithdrawPhone(e.target.value)}
                      placeholder="699112233"
                      className="w-full min-h-[40px] px-3 rounded-xl bg-[var(--dropp-bg)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                    />
                  </div>
                </div>
                {session?.hasEscrowPin && (
                  <div>
                    <label className="block text-[11px] font-bold text-[var(--dropp-muted)] mb-1">
                      PIN Escrow
                    </label>
                    <input
                      type="password"
                      maxLength={4}
                      value={withdrawPin}
                      onChange={(e) => setWithdrawPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="••••"
                      className="w-full sm:w-48 min-h-[40px] px-3 rounded-xl bg-[var(--dropp-bg)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                    />
                  </div>
                )}
                {withdrawFeedback && (
                  <p
                    className={`text-xs font-semibold ${
                      withdrawFeedback.type === 'ok' ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    {withdrawFeedback.text}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={withdrawing || !isOnline}
                  className="min-h-[42px] px-5 rounded-xl bg-[var(--dropp-cta-bg)] hover:bg-[var(--dropp-cta-hover)] text-[var(--dropp-cta-text)] text-xs font-extrabold disabled:opacity-50"
                >
                  {withdrawing ? '...' : t.wallet.withdrawBtn}
                </button>
              </form>

              {/* Transactions */}
              <div className="rounded-2xl border border-[var(--dropp-border)] bg-[var(--dropp-surface)] p-4 space-y-2.5">
                <h2 className="text-sm font-extrabold text-[var(--dropp-text)]">
                  {t.wallet.historyTitle}
                </h2>
                {transactions.length === 0 && withdrawalRequests.length === 0 ? (
                  <p className="text-xs text-[var(--dropp-muted)]">{t.wallet.noTransactions}</p>
                ) : (
                  <div className="space-y-2">
                    {withdrawalRequests.map((w) => (
                      <div
                        key={w.requestId}
                        className="rounded-xl bg-[var(--dropp-surface-alt)] border border-[var(--dropp-border)] px-3 py-2 flex items-center justify-between text-xs"
                      >
                        <div>
                          <p className="font-bold text-[var(--dropp-text)]">
                            {w.method === 'mtn_momo' ? 'MTN MoMo' : 'Orange Money'} · {w.phone}
                          </p>
                          <p className="text-[11px] text-[var(--dropp-muted)]">
                            {w.requestId} · {w.status}
                          </p>
                        </div>
                        <span className="font-bold text-amber-400 tabular-nums">
                          -{formatFcfa(w.amountFcfa)}
                        </span>
                      </div>
                    ))}
                    {transactions.map((tx) => (
                      <div
                        key={tx.txId}
                        className="rounded-xl bg-[var(--dropp-surface-alt)] border border-[var(--dropp-border)] px-3 py-2 flex items-center justify-between text-xs"
                      >
                        <div>
                          <p className="font-bold text-[var(--dropp-text)]">{tx.methodLabel}</p>
                          <p className="text-[11px] text-[var(--dropp-muted)]">
                            {new Date(tx.createdAt).toLocaleString(lang === 'en' ? 'en-US' : 'fr-FR')}
                          </p>
                        </div>
                        <span
                          className={`font-extrabold tabular-nums ${
                            tx.amountFcfa >= 0 ? 'text-emerald-400' : 'text-[var(--dropp-text)]'
                          }`}
                        >
                          {tx.amountFcfa >= 0 ? '+' : ''}
                          {formatFcfa(tx.amountFcfa)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}
        </main>
      </div>
    </div>
  );
};
