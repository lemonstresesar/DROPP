import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BadgeCheck,
  Bell,
  CheckCircle2,
  ClipboardList,
  CreditCard,
  FileCheck,
  Globe,
  LayoutDashboard,
  Layers,
  LogOut,
  Monitor,
  Moon,
  Percent,
  RefreshCw,
  Search,
  ShieldCheck,
  Ship,
  Store,
  Sun,
  Trash2,
  Users,
  Video,
} from 'lucide-react';
import type { DroppDictionary } from '../i18n/translations';
import type {
  AdminUserRecord,
  AuditLogEntry,
  ContainerArrival,
  DisputeRecord,
  FeedPost,
  MarketplaceCategory,
  OrderRecord,
  PlatformSettings,
  ShopProfile,
  VendorKycApplication,
  WithdrawalRequestRecord,
} from '../types/dropp';
import { formatFcfa } from '../utils/formatters';
import { DEMO_MODE } from '../demo/config';
import { DemoModeBadge } from './DemoModeBadge';

const formatAdminRole = (role: AdminUserRecord['role'], lang: 'fr' | 'en') => {
  if (role === 'admin') return lang === 'en' ? 'Admin' : 'Administrateur';
  if (role === 'vendor') return lang === 'en' ? 'Vendor' : 'Vendeur';
  return lang === 'en' ? 'Client' : 'Client';
};

const formatVendorStatus = (status: AdminUserRecord['vendorStatus'] | ShopProfile['vendorStatus'], lang: 'fr' | 'en') => {
  if (status === 'approved') return lang === 'en' ? 'Approved' : 'Approuvé';
  if (status === 'pending') return lang === 'en' ? 'Pending' : 'En attente';
  if (status === 'suspended') return lang === 'en' ? 'Suspended' : 'Suspendu';
  return lang === 'en' ? 'None' : 'Aucun';
};

const formatCertTierLabel = (tier: string | undefined, lang: 'fr' | 'en') => {
  if (tier === 'or') return lang === 'en' ? 'Gold' : 'Or';
  if (tier === 'import_direct') return lang === 'en' ? 'Direct Import' : 'Import Direct';
  if (tier === 'officiel') return lang === 'en' ? 'Official' : 'Officiel';
  return 'Standard';
};

const formatAuditStatusLabel = (auditStatus: string | undefined, lang: 'fr' | 'en') => {
  if (auditStatus === 'field_audit_scheduled') return lang === 'en' ? 'Visit scheduled' : 'Visite planifiée';
  if (auditStatus === 'field_audit_passed') return lang === 'en' ? 'Passed' : 'Validé';
  return lang === 'en' ? 'None' : 'Aucun';
};

const formatApprovalStatus = (status: 'pending' | 'approved' | 'rejected', lang: 'fr' | 'en') => {
  if (status === 'approved') return lang === 'en' ? 'Approved' : 'Approuvé';
  if (status === 'rejected') return lang === 'en' ? 'Rejected' : 'Rejeté';
  return lang === 'en' ? 'Pending' : 'En attente';
};

const formatPostStatusLabel = (status: FeedPost['status'], lang: 'fr' | 'en') => {
  if (status === 'published') return lang === 'en' ? 'Published' : 'Publié';
  if (status === 'rejected') return lang === 'en' ? 'Rejected' : 'Rejeté';
  if (status === 'archived') return lang === 'en' ? 'Archived' : 'Archivé';
  return lang === 'en' ? 'Pending' : 'En attente';
};

const formatDisputeCategory = (category: DisputeRecord['category'] | undefined, lang: 'fr' | 'en') => {
  if (category === 'damaged') return lang === 'en' ? 'Damaged' : 'Endommagé';
  if (category === 'missing_qty') return lang === 'en' ? 'Missing quantity' : 'Quantité manquante';
  if (category === 'not_delivered') return lang === 'en' ? 'Not delivered' : 'Non livré';
  if (category === 'counterfeit') return lang === 'en' ? 'Counterfeit' : 'Contrefaçon';
  if (category === 'other') return lang === 'en' ? 'Other' : 'Autre';
  return category || '';
};

const formatPayoutMethod = (method: WithdrawalRequestRecord['method']) =>
  method === 'mtn_momo' ? 'MTN MoMo' : method === 'orange_money' ? 'Orange Money' : method;

export type AdminSectionTab =
  | 'overview'
  | 'users'
  | 'kyc'
  | 'shops'
  | 'posts'
  | 'disputes'
  | 'withdrawals'
  | 'containers'
  | 'categories'
  | 'commission'
  | 'announcements'
  | 'audit';

const ALL_CATEGORIES: MarketplaceCategory[] = [
  'Mode',
  'Électronique',
  'Beauté',
  'Alimentation',
  'Maison',
  'Autre',
];

interface AdminDashboardScreenProps {
  t: DroppDictionary;
  lang?: 'fr' | 'en';
  onChangeLang?: (lang: 'fr' | 'en') => void;
  themePref?: 'dark' | 'light' | 'system';
  onChangeTheme?: (pref: 'dark' | 'light' | 'system') => void;
  palette?: string;
  onTogglePalette?: () => void;
  onSignOut?: () => void;
  adminUsers: AdminUserRecord[];
  withdrawalRequests: WithdrawalRequestRecord[];
  auditLogs: AuditLogEntry[];
  containerArrivals?: ContainerArrival[];
  platformSettings: PlatformSettings;
  adminLoading: boolean;
  kycApplications: VendorKycApplication[];
  disputes: DisputeRecord[];
  orders: OrderRecord[];
  shops: ShopProfile[];
  posts: FeedPost[];
  onRefresh: () => void;
  onBack: () => void;
  onReviewKyc: (
    applicationId: string,
    decision: 'approved' | 'rejected',
    reason?: string,
    extra?: { certTier?: string; beacCeilingFcfa?: number; auditStatus?: string }
  ) => Promise<void> | void;
  onScheduleKycAudit?: (
    applicationId: string,
    auditStatus: 'none' | 'field_audit_scheduled' | 'field_audit_passed',
    beacCeilingFcfa?: number
  ) => Promise<void> | void;
  onResolveDispute: (
    disputeId: string,
    decision: 'resolved_buyer' | 'resolved_vendor' | 'resolved_partial',
    note?: string,
    splitBuyerPercent?: number
  ) => Promise<void> | void;
  onToggleCertifyShop: (
    shopId: string,
    certTier?: 'standard' | 'or' | 'import_direct' | 'officiel'
  ) => Promise<void> | void;
  onUpdateShopCompliance?: (
    shopId: string,
    beacCeilingFcfa: number,
    complianceNote?: string
  ) => Promise<void> | void;
  onInviteCreateUser?: (payload: {
    email: string;
    displayName: string;
    role: 'client' | 'vendor';
    city: 'Douala' | 'Yaoundé';
    password?: string;
  }) => Promise<boolean>;
  onCreateContainerArrival?: (payload: {
    arrivalId?: string;
    containerCode: string;
    port: 'Port de Douala (PAD)' | 'Port de Kribi (PAK)';
    vesselName?: string;
    blNumber?: string;
    guceRef?: string;
    shopId: string;
    etaDate: string;
    demurrageRisk?: 'low' | 'medium' | 'high';
    status?: ContainerArrival['status'];
    linkedPostIds?: string[];
  }) => Promise<boolean>;
  onSuspendShop: (shopId: string) => Promise<void> | void;
  onModeratePost: (postId: string, status: 'published' | 'rejected') => Promise<void> | void;
  onManageUser: (
    targetUid: string,
    operation: 'suspend' | 'reactivate' | 'delete'
  ) => Promise<void> | void;
  onReviewWithdrawal: (
    requestId: string,
    decision: 'approved' | 'rejected',
    note?: string
  ) => Promise<void> | void;
  onUpdateSettings: (patch: {
    commissionPercent?: number;
    premiumCommissionPercent?: number;
    officialCommissionPercent?: number;
    autoEscrowHours?: number;
    kycCeilingStandardFcfa?: number;
    kycCeilingVerifiedFcfa?: number;
    enabledCategories?: MarketplaceCategory[];
    announcement?: PlatformSettings['announcement'];
  }) => Promise<boolean>;
}

export const AdminDashboardScreen: React.FC<AdminDashboardScreenProps> = ({
  t,
  lang = 'fr',
  onChangeLang,
  themePref = 'dark',
  onChangeTheme,
  onSignOut,
  adminUsers,
  withdrawalRequests,
  auditLogs,
  containerArrivals = [],
  platformSettings,
  adminLoading,
  kycApplications,
  disputes,
  orders,
  shops,
  posts,
  onRefresh,
  onBack,
  onReviewKyc,
  onScheduleKycAudit,
  onResolveDispute,
  onToggleCertifyShop,
  onUpdateShopCompliance,
  onInviteCreateUser,
  onCreateContainerArrival,
  onSuspendShop,
  onModeratePost,
  onManageUser,
  onReviewWithdrawal,
  onUpdateSettings,
}) => {
  const [tab, setTab] = useState<AdminSectionTab>('overview');
  const [userSearch, setUserSearch] = useState('');
  const [pageLimits, setPageLimits] = useState<Record<string, number>>({});
  const getLimit = (key: string) => pageLimits[key] ?? 12;
  const loadMoreLimit = (key: string) =>
    setPageLimits((prev) => ({ ...prev, [key]: (prev[key] ?? 12) + 12 }));
  const [confirmDeleteUid, setConfirmDeleteUid] = useState<string | null>(null);
  const [rejectionReasons, setRejectionReasons] = useState<Record<string, string>>({});
  const [kycCertTiers, setKycCertTiers] = useState<Record<string, string>>({});
  const [kycCeilings, setKycCeilings] = useState<Record<string, string>>({});
  const [withdrawalNotes, setWithdrawalNotes] = useState<Record<string, string>>({});
  const [disputeNotes, setDisputeNotes] = useState<Record<string, string>>({});
  const [disputeSplitPct, setDisputeSplitPct] = useState<Record<string, number>>({});
  const [shopCeilings, setShopCeilings] = useState<Record<string, string>>({});
  const [shopComplianceNotes, setShopComplianceNotes] = useState<Record<string, string>>({});

  // Invite / Create user state
  const [showInviteForm, setShowInviteForm] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState<'client' | 'vendor'>('client');
  const [inviteCity, setInviteCity] = useState<'Douala' | 'Yaoundé'>('Douala');
  const [invitePassword, setInvitePassword] = useState('');
  const [inviting, setInviting] = useState(false);

  // Container arrivals form state
  const [containerCode, setContainerCode] = useState('');
  const [containerPort, setContainerPort] = useState<'Port de Douala (PAD)' | 'Port de Kribi (PAK)'>('Port de Douala (PAD)');
  const [containerVessel, setContainerVessel] = useState('');
  const [containerBl, setContainerBl] = useState('');
  const [containerGuce, setContainerGuce] = useState('');
  const [containerShopId, setContainerShopId] = useState('');
  const [containerEta, setContainerEta] = useState('');
  const [containerRisk, setContainerRisk] = useState<'low' | 'medium' | 'high'>('low');
  const [containerStatus, setContainerStatus] = useState<ContainerArrival['status']>('en_mer');
  const [savingContainer, setSavingContainer] = useState(false);

  const [enabledCats, setEnabledCats] = useState<MarketplaceCategory[]>(
    platformSettings.enabledCategories
  );
  const [commissionInput, setCommissionInput] = useState<string>(
    String(platformSettings.commissionPercent ?? 5)
  );
  const [premiumCommissionInput, setPremiumCommissionInput] = useState<string>(
    String(platformSettings.premiumCommissionPercent ?? 3.5)
  );
  const [officialCommissionInput, setOfficialCommissionInput] = useState<string>(
    String(platformSettings.officialCommissionPercent ?? 2.5)
  );
  const [autoEscrowInput, setAutoEscrowInput] = useState<string>(
    String(platformSettings.autoEscrowHours ?? 48)
  );
  const [ceilingStdInput, setCeilingStdInput] = useState<string>(
    String(platformSettings.kycCeilingStandardFcfa ?? 2_000_000)
  );
  const [ceilingVerInput, setCeilingVerInput] = useState<string>(
    String(platformSettings.kycCeilingVerifiedFcfa ?? 25_000_000)
  );
  const [announceActive, setAnnounceActive] = useState<boolean>(
    Boolean(platformSettings.announcement?.active)
  );
  const [announceTitle, setAnnounceTitle] = useState<string>(
    platformSettings.announcement?.title || ''
  );
  const [announceMsg, setAnnounceMsg] = useState<string>(
    platformSettings.announcement?.message || ''
  );
  const [settingsSaved, setSettingsSaved] = useState(false);

  useEffect(() => {
    setEnabledCats(platformSettings.enabledCategories);
    setCommissionInput(String(platformSettings.commissionPercent ?? 5));
    setPremiumCommissionInput(String(platformSettings.premiumCommissionPercent ?? 3.5));
    setOfficialCommissionInput(String(platformSettings.officialCommissionPercent ?? 2.5));
    setAutoEscrowInput(String(platformSettings.autoEscrowHours ?? 48));
    setCeilingStdInput(String(platformSettings.kycCeilingStandardFcfa ?? 2_000_000));
    setCeilingVerInput(String(platformSettings.kycCeilingVerifiedFcfa ?? 25_000_000));
    setAnnounceActive(Boolean(platformSettings.announcement?.active));
    setAnnounceTitle(platformSettings.announcement?.title || '');
    setAnnounceMsg(platformSettings.announcement?.message || '');
  }, [platformSettings]);

  const pendingKycCount = useMemo(
    () => kycApplications.filter((k) => k.status === 'pending').length,
    [kycApplications]
  );
  const openDisputesCount = useMemo(
    () => disputes.filter((d) => d.status === 'open').length,
    [disputes]
  );
  const pendingWithdrawalsCount = useMemo(
    () => withdrawalRequests.filter((w) => w.status === 'pending').length,
    [withdrawalRequests]
  );
  const activeOrdersCount = useMemo(
    () => orders.filter((o) => o.status !== 'cancelled' && o.status !== 'delivered').length,
    [orders]
  );
  const escrowTotalFcfa = useMemo(
    () =>
      orders
        .filter((o) => o.escrowStatus === 'held' || o.escrowStatus === 'disputed')
        .reduce((sum, o) => sum + o.totalFcfa, 0),
    [orders]
  );

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return adminUsers;
    return adminUsers.filter(
      (u) =>
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q) ||
        u.vendorStatus.toLowerCase().includes(q)
    );
  }, [adminUsers, userSearch]);

  const navItems: Array<{
    id: AdminSectionTab;
    label: string;
    Icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'overview', label: t.admin.tabOverview, Icon: LayoutDashboard },
    { id: 'users', label: t.admin.tabUsers, Icon: Users, badge: adminUsers.length },
    { id: 'kyc', label: t.admin.tabKyc, Icon: FileCheck, badge: pendingKycCount },
    { id: 'shops', label: t.admin.tabShops, Icon: Store, badge: shops.length },
    { id: 'posts', label: t.admin.tabPosts, Icon: Video, badge: posts.length },
    { id: 'disputes', label: t.admin.tabDisputes, Icon: AlertTriangle, badge: openDisputesCount },
    {
      id: 'withdrawals',
      label: t.admin.tabWithdrawals,
      Icon: CreditCard,
      badge: pendingWithdrawalsCount,
    },
    {
      id: 'containers',
      label: 'Conteneurs',
      Icon: Ship,
      badge: containerArrivals.length,
    },
    { id: 'categories', label: t.admin.tabCategories, Icon: Layers },
    { id: 'commission', label: t.admin.tabCommission, Icon: Percent },
    { id: 'announcements', label: t.admin.tabAnnouncements, Icon: Bell },
    { id: 'audit', label: t.admin.tabAudit, Icon: ClipboardList },
  ];

  const handleSaveSettings = async (patch: Parameters<typeof onUpdateSettings>[0]) => {
    const ok = await onUpdateSettings(patch);
    if (ok) {
      setSettingsSaved(true);
      setTimeout(() => setSettingsSaved(false), 2200);
    }
  };

  return (
    <div className="h-full w-full flex flex-col lg:flex-row bg-[var(--dropp-bg)] overflow-hidden">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col border-r border-[var(--dropp-border)] bg-[var(--dropp-surface)] p-4 justify-between overflow-y-auto">
        <div className="space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="px-2 flex items-center gap-2 min-w-0">
                <ShieldCheck className="w-5 h-5 text-[var(--dropp-accent)] shrink-0" aria-hidden="true" />
                <h1 className="text-sm font-bold text-[var(--dropp-text)] truncate">{t.admin.title}</h1>
              </div>
              <button
                type="button"
                onClick={onRefresh}
                aria-label={t.actions.retry}
                className="min-w-[36px] min-h-[36px] rounded-xl border border-[var(--dropp-border)] flex items-center justify-center text-[var(--dropp-muted)] hover:text-[var(--dropp-text)] shrink-0"
              >
                <RefreshCw
                  className={`w-4 h-4 ${adminLoading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
              </button>
            </div>
            <div className="px-2">
              <DemoModeBadge lang={lang} compact />
            </div>
          </div>

          <nav aria-label={t.admin.title} className="space-y-1">
            {navItems.map(({ id, label, Icon, badge }) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  className={`w-full min-h-[42px] px-3 rounded-xl flex items-center justify-between gap-2 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-[var(--dropp-cta-bg)] text-white'
                      : 'text-[var(--dropp-muted)] hover:bg-[var(--dropp-surface-alt)] hover:text-[var(--dropp-text)]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="whitespace-nowrap">{label}</span>
                  </span>
                  {badge !== undefined && badge > 0 && (
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums ${
                        active
                          ? 'bg-black/25 text-white'
                          : 'bg-[var(--dropp-surface-alt)] text-[var(--dropp-text)]'
                      }`}
                    >
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="pt-4 mt-4 border-t border-[var(--dropp-border)] space-y-2.5">
          {(onChangeTheme || onChangeLang) && (
            <div className="flex items-center justify-between gap-2">
              {onChangeTheme && (
                <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--dropp-bg)] border border-[var(--dropp-border)]">
                  {(
                    [
                      { id: 'dark' as const, Icon: Moon, label: t.profile.themeDark },
                      { id: 'light' as const, Icon: Sun, label: t.profile.themeLight },
                      { id: 'system' as const, Icon: Monitor, label: t.profile.themeSystem },
                    ]
                  ).map(({ id, Icon, label }) => (
                    <button
                      key={id}
                      type="button"
                      aria-label={label}
                      onClick={() => onChangeTheme(id)}
                      className={`p-1.5 rounded-lg ${
                        themePref === id
                          ? 'bg-[var(--dropp-text)] text-[var(--dropp-bg)]'
                          : 'text-[var(--dropp-muted)]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  ))}
                </div>
              )}
              {onChangeLang && (
                <button
                  type="button"
                  onClick={() => onChangeLang(lang === 'fr' ? 'en' : 'fr')}
                  className="min-h-[34px] px-2.5 rounded-xl bg-[var(--dropp-bg)] border border-[var(--dropp-border)] text-xs font-bold text-[var(--dropp-text)] inline-flex items-center gap-1 uppercase"
                >
                  <Globe className="w-3.5 h-3.5 text-[var(--dropp-muted)]" aria-hidden="true" />
                  <span>{lang}</span>
                </button>
              )}
            </div>
          )}
          <button
            type="button"
            onClick={() => (onSignOut ? onSignOut() : onBack())}
            className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--dropp-bg)] border border-[var(--dropp-border)] hover:border-[#E5484D]/60 text-xs font-semibold text-[var(--dropp-text)] flex items-center justify-center gap-2"
          >
            <LogOut className="w-4 h-4 text-[#FCA5A5]" aria-hidden="true" />
            <span>{t.auth.signOut}</span>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Mobile Top Bar + Horizontal Tabs */}
        <header className="lg:hidden border-b border-[var(--dropp-border)] bg-[var(--dropp-surface)] shrink-0">
          <div className="px-4 py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <ShieldCheck className="w-4 h-4 text-[var(--dropp-accent)] shrink-0" aria-hidden="true" />
              <span className="text-sm font-bold text-[var(--dropp-text)] truncate">{t.admin.title}</span>
              <DemoModeBadge lang={lang} compact className="shrink-0" />
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {onChangeLang && (
                <button
                  type="button"
                  onClick={() => onChangeLang(lang === 'fr' ? 'en' : 'fr')}
                  className="min-h-[38px] px-2.5 rounded-xl border border-[var(--dropp-border)] text-xs font-bold uppercase text-[var(--dropp-text)]"
                >
                  {lang}
                </button>
              )}
              <button
                type="button"
                onClick={onRefresh}
                aria-label={t.actions.retry}
                className="min-w-[38px] min-h-[38px] rounded-xl border border-[var(--dropp-border)] flex items-center justify-center text-[var(--dropp-text)]"
              >
                <RefreshCw
                  className={`w-4 h-4 ${adminLoading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
              </button>
              {onSignOut && (
                <button
                  type="button"
                  onClick={onSignOut}
                  aria-label={t.auth.signOut}
                  className="min-w-[38px] min-h-[38px] px-2.5 rounded-xl border border-[var(--dropp-border)] flex items-center justify-center text-[#FCA5A5]"
                >
                  <LogOut className="w-4 h-4" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1 px-3 pb-2 overflow-x-auto no-scrollbar">
            {navItems.map(({ id, label, badge }) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 border ${
                    active
                      ? 'bg-[var(--dropp-cta-bg)] border-[var(--dropp-accent)] text-white'
                      : 'bg-[var(--dropp-bg)] border-[var(--dropp-border)] text-[var(--dropp-muted)]'
                  }`}
                >
                  <span>{label}</span>
                  {badge !== undefined && badge > 0 && (
                    <span className="text-[10px] opacity-90 tabular-nums">({badge})</span>
                  )}
                </button>
              );
            })}
          </div>
        </header>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 lg:p-6 pb-24 lg:pb-10 space-y-5 max-w-5xl w-full mx-auto">
          {settingsSaved && (
            <div className="p-3 rounded-xl bg-[var(--dropp-cta-bg)]/15 border border-[var(--dropp-accent)]/50 text-xs font-semibold text-[var(--dropp-accent)] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{t.actions.save}</span>
            </div>
          )}

          {tab === 'overview' && (
            <div className="space-y-5">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-4 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)]">
                  <div className="text-xs text-[var(--dropp-muted)]">{t.admin.kpiPendingKyc}</div>
                  <div className="text-2xl font-bold text-[var(--dropp-text)] tabular-nums mt-1">
                    {pendingKycCount}
                  </div>
                </div>
                <div className="p-4 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)]">
                  <div className="text-xs text-[var(--dropp-muted)]">{t.admin.kpiActiveOrders}</div>
                  <div className="text-2xl font-bold text-[var(--dropp-text)] tabular-nums mt-1">
                    {activeOrdersCount}
                  </div>
                </div>
                <div className="p-4 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)]">
                  <div className="text-xs text-[var(--dropp-muted)]">{t.admin.kpiEscrowTotal}</div>
                  <div className="text-xl font-bold text-[var(--dropp-accent)] tabular-nums mt-1">
                    {formatFcfa(escrowTotalFcfa)}
                  </div>
                </div>
                <div className="p-4 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)]">
                  <div className="text-xs text-[var(--dropp-muted)]">{t.admin.kpiOpenDisputes}</div>
                  <div className="text-2xl font-bold text-[#9A5B00] dark:text-[#F5A524] tabular-nums mt-1">
                    {openDisputesCount}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <button
                  type="button"
                  onClick={() => setTab('users')}
                  className="p-4 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] hover:border-[var(--dropp-border-strong)] text-left"
                >
                  <div className="text-xs text-[var(--dropp-muted)]">{t.admin.tabUsers}</div>
                  <div className="text-lg font-bold text-[var(--dropp-text)] tabular-nums mt-1">
                    {adminUsers.length}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('shops')}
                  className="p-4 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] hover:border-[var(--dropp-border-strong)] text-left"
                >
                  <div className="text-xs text-[var(--dropp-muted)]">{t.admin.tabShops}</div>
                  <div className="text-lg font-bold text-[var(--dropp-text)] tabular-nums mt-1">
                    {shops.length}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('withdrawals')}
                  className="p-4 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] hover:border-[var(--dropp-border-strong)] text-left"
                >
                  <div className="text-xs text-[var(--dropp-muted)]">{t.admin.tabWithdrawals}</div>
                  <div className="text-lg font-bold text-[var(--dropp-accent)] tabular-nums mt-1">
                    {pendingWithdrawalsCount}
                  </div>
                </button>
              </div>
            </div>
          )}

          {tab === 'users' && (
            <div className="space-y-4">
              {!DEMO_MODE && onInviteCreateUser && (
                <div className="p-4 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-xs font-bold text-[var(--dropp-text)] uppercase tracking-wide">
                      Inviter / Créer un utilisateur
                    </h2>
                    <button
                      type="button"
                      onClick={() => setShowInviteForm((v) => !v)}
                      className="min-h-[36px] px-3 rounded-xl bg-[var(--dropp-cta-bg)] text-white text-xs font-bold"
                    >
                      {showInviteForm ? t.actions.close : '+ Nouveau compte'}
                    </button>
                  </div>
                  {showInviteForm && (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!inviteEmail.trim() || !inviteName.trim() || inviting) return;
                        setInviting(true);
                        const ok = await onInviteCreateUser({
                          email: inviteEmail.trim(),
                          displayName: inviteName.trim(),
                          role: inviteRole,
                          city: inviteCity,
                          ...(invitePassword.trim() ? { password: invitePassword.trim() } : {}),
                        });
                        setInviting(false);
                        if (ok) {
                          setInviteEmail('');
                          setInviteName('');
                          setInvitePassword('');
                          setShowInviteForm(false);
                        }
                      }}
                      className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1"
                    >
                      <input
                        type="email"
                        required
                        value={inviteEmail}
                        onChange={(e) => setInviteEmail(e.target.value)}
                        placeholder="E-mail professionnel"
                        className="min-h-[42px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                      />
                      <input
                        type="text"
                        required
                        value={inviteName}
                        onChange={(e) => setInviteName(e.target.value)}
                        placeholder="Nom / Boutique"
                        className="min-h-[42px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                      />
                      <select
                        value={inviteRole}
                        onChange={(e) => setInviteRole(e.target.value as 'client' | 'vendor')}
                        className="min-h-[42px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                      >
                        <option value="client">Client acheteur</option>
                        <option value="vendor">Grossiste approuvé</option>
                      </select>
                      <select
                        value={inviteCity}
                        onChange={(e) => setInviteCity(e.target.value as 'Douala' | 'Yaoundé')}
                        className="min-h-[42px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                      >
                        <option value="Douala">Douala</option>
                        <option value="Yaoundé">Yaoundé</option>
                      </select>
                      <input
                        type="text"
                        value={invitePassword}
                        onChange={(e) => setInvitePassword(e.target.value)}
                        placeholder="Mot de passe initial (optionnel)"
                        className="min-h-[42px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                      />
                      <button
                        type="submit"
                        disabled={inviting}
                        className="min-h-[42px] px-4 rounded-xl bg-[var(--dropp-cta-bg)] hover:bg-[var(--dropp-cta-hover)] text-white text-xs font-bold disabled:opacity-50"
                      >
                        {inviting ? 'Création...' : 'Créer le compte'}
                      </button>
                    </form>
                  )}
                </div>
              )}

              <div className="relative">
                <Search
                  className="w-4 h-4 text-[var(--dropp-muted)] absolute left-3.5 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder={t.admin.searchUsersPlaceholder}
                  aria-label={t.admin.searchUsersPlaceholder}
                  className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] text-sm text-[var(--dropp-text)] placeholder:text-[var(--dropp-muted)]"
                />
              </div>

              {filteredUsers.length === 0 ? (
                <p className="py-12 text-center text-sm text-[var(--dropp-muted)]">
                  {t.admin.emptyUsers}
                </p>
              ) : (
                <div className="space-y-3">
                  {filteredUsers.slice(0, getLimit('users')).map((u) => (
                    <div
                      key={u.uid}
                      className="p-4 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-[var(--dropp-text)]">
                            {u.displayName}
                          </span>
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-[var(--dropp-surface-alt)] text-[var(--dropp-text)]">
                            {formatAdminRole(u.role, lang)} · {formatVendorStatus(u.vendorStatus, lang)}
                          </span>
                          {u.disabled && (
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-[#E5484D]/15 text-[#FCA5A5]">
                              {lang === 'en' ? 'Suspended' : 'Suspendu'}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-[var(--dropp-muted)] break-all">
                          {u.email} · UID: {u.uid} · {formatFcfa(u.walletBalanceFcfa)}
                        </div>
                      </div>

                      {u.role !== 'admin' && (
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              onManageUser(u.uid, u.disabled ? 'reactivate' : 'suspend')
                            }
                            className="min-h-[38px] px-3 rounded-xl bg-[var(--dropp-surface-alt)] border border-[var(--dropp-border)] hover:border-[var(--dropp-border-strong)] text-xs font-semibold text-[var(--dropp-text)]"
                          >
                            {u.disabled ? t.admin.reactivateUserBtn : t.admin.suspendUserBtn}
                          </button>

                          {!DEMO_MODE && (
                            confirmDeleteUid === u.uid ? (
                              <>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await onManageUser(u.uid, 'delete');
                                    setConfirmDeleteUid(null);
                                  }}
                                  className="min-h-[38px] px-3 rounded-xl bg-[#E5484D] hover:bg-[#D13B40] text-white text-xs font-bold"
                                >
                                  {t.admin.confirmDeleteUser}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteUid(null)}
                                  className="min-h-[38px] px-3 rounded-xl bg-[var(--dropp-surface-alt)] text-xs text-[var(--dropp-muted)]"
                                >
                                  {t.actions.cancel}
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteUid(u.uid)}
                                className="min-h-[38px] px-3 rounded-xl border border-[#E5484D]/50 text-xs font-semibold text-[#B42328] dark:text-[#FCA5A5] inline-flex items-center gap-1"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>{t.admin.deleteUserBtn}</span>
                              </button>
                            )
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                  {getLimit('users') < filteredUsers.length && (
                    <button
                      type="button"
                      onClick={() => loadMoreLimit('users')}
                      className="w-full min-h-[42px] rounded-xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] hover:border-[var(--dropp-accent)] text-xs font-bold text-[var(--dropp-text)]"
                    >
                      {t.actions.loadMore} ({filteredUsers.length - getLimit('users')})
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {tab === 'kyc' && (
            <div className="space-y-3">
              {kycApplications.length === 0 ? (
                <p className="py-12 text-center text-sm text-[var(--dropp-muted)]">
                  {t.admin.emptyKyc}
                </p>
              ) : (
                kycApplications.slice(0, getLimit('kyc')).map((app) => {
                  const chosenTier = kycCertTiers[app.applicationId] || app.requestedTier || 'standard';
                  const chosenCeiling =
                    kycCeilings[app.applicationId] ??
                    String(app.beacCeilingFcfa ?? platformSettings.kycCeilingVerifiedFcfa ?? 25_000_000);
                  return (
                    <div
                      key={app.applicationId}
                      className="p-4 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="text-xs text-[var(--dropp-muted)]">
                            {app.applicationId} · CNI #{app.cniNumber} · {app.city} ({app.neighborhood})
                          </div>
                          <div className="text-sm font-bold text-[var(--dropp-text)] mt-0.5">
                            {app.shopName} — {app.applicantName}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px]">
                            {app.requestedTier && (
                              <span className="px-2 py-0.5 rounded bg-[var(--dropp-surface-alt)] text-[var(--dropp-text)] font-semibold">
                                {lang === 'en' ? 'Requested tier' : 'Badge demandé'} : {formatCertTierLabel(app.requestedTier, lang)}
                              </span>
                            )}
                            {app.auditStatus && app.auditStatus !== 'none' && (
                              <span className="px-2 py-0.5 rounded bg-[var(--dropp-cta-bg)]/15 text-[var(--dropp-accent)] font-semibold">
                                Audit : {formatAuditStatusLabel(app.auditStatus, lang)}
                              </span>
                            )}
                            {app.rccmUrl && (
                              <a
                                href={app.rccmUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="text-[var(--dropp-accent)] underline font-medium"
                              >
                                Voir RCCM
                              </a>
                            )}
                            {app.niuUrl && (
                              <a
                                href={app.niuUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="text-[var(--dropp-accent)] underline font-medium"
                              >
                                Voir NIU
                              </a>
                            )}
                          </div>
                        </div>
                        <span className="text-xs font-semibold text-[#9A5B00] dark:text-[#F5A524]">
                          {formatApprovalStatus(app.status, lang)}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <img
                          src={app.cniFrontUrl}
                          alt={t.vendor.kycFrontLabel}
                          referrerPolicy="no-referrer"
                          className="h-28 w-full object-cover rounded-xl border border-[var(--dropp-border)] bg-black"
                        />
                        <img
                          src={app.cniBackUrl}
                          alt={t.vendor.kycBackLabel}
                          referrerPolicy="no-referrer"
                          className="h-28 w-full object-cover rounded-xl border border-[var(--dropp-border)] bg-black"
                        />
                        <img
                          src={app.selfieUrl}
                          alt={t.vendor.kycSelfieLabel}
                          referrerPolicy="no-referrer"
                          className="h-28 w-full object-cover rounded-xl border border-[var(--dropp-border)] bg-black"
                        />
                      </div>

                      {onScheduleKycAudit && app.status === 'pending' && (
                        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[var(--dropp-border)]">
                          <span className="text-[11px] text-[var(--dropp-muted)]">Audit terrain :</span>
                          <button
                            type="button"
                            onClick={() =>
                              onScheduleKycAudit(
                                app.applicationId,
                                'field_audit_scheduled',
                                Number(chosenCeiling) || undefined
                              )
                            }
                            className="min-h-[34px] px-2.5 rounded-lg bg-[var(--dropp-surface-alt)] border border-[var(--dropp-border)] text-[11px] font-semibold text-[var(--dropp-text)]"
                          >
                            Planifier visite
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onScheduleKycAudit(
                                app.applicationId,
                                'field_audit_passed',
                                Number(chosenCeiling) || undefined
                              )
                            }
                            className="min-h-[34px] px-2.5 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-[11px] font-semibold text-emerald-500"
                          >
                            Audit terrain validé
                          </button>
                        </div>
                      )}

                      {app.status === 'pending' && (
                        <div className="space-y-2 pt-1">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <select
                              value={chosenTier}
                              onChange={(e) =>
                                setKycCertTiers((prev) => ({
                                  ...prev,
                                  [app.applicationId]: e.target.value,
                                }))
                              }
                              aria-label="Niveau de certification"
                              className="min-h-[40px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                            >
                              <option value="standard">Badge Standard</option>
                              <option value="or">Grossiste Or</option>
                              <option value="import_direct">Import Direct</option>
                              <option value="officiel">Distributeur Officiel</option>
                            </select>
                            <input
                              type="number"
                              min={500000}
                              step={500000}
                              value={chosenCeiling}
                              onChange={(e) =>
                                setKycCeilings((prev) => ({
                                  ...prev,
                                  [app.applicationId]: e.target.value,
                                }))
                              }
                              placeholder="Plafond BEAC (FCFA)"
                              className="min-h-[40px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)] tabular-nums"
                            />
                          </div>
                          <input
                            type="text"
                            value={rejectionReasons[app.applicationId] || ''}
                            onChange={(e) =>
                              setRejectionReasons((prev) => ({
                                ...prev,
                                [app.applicationId]: e.target.value,
                              }))
                            }
                            placeholder="Motif si rejet (optionnel)"
                            className="w-full min-h-[40px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                          />
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                onReviewKyc(app.applicationId, 'approved', undefined, {
                                  certTier: chosenTier,
                                  beacCeilingFcfa: Number(chosenCeiling) || undefined,
                                  auditStatus: app.auditStatus,
                                })
                              }
                              className="min-h-[40px] px-4 rounded-xl bg-[var(--dropp-cta-bg)] hover:bg-[var(--dropp-cta-hover)] text-white text-xs font-bold"
                            >
                              {t.actions.approve}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onReviewKyc(
                                  app.applicationId,
                                  'rejected',
                                  rejectionReasons[app.applicationId]?.trim() || 'Documents illisibles'
                                )
                              }
                              className="min-h-[40px] px-4 rounded-xl bg-[#E5484D] hover:bg-[#D13B40] text-white text-xs font-bold"
                            >
                              {t.actions.reject}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
              {getLimit('kyc') < kycApplications.length && (
                <button
                  type="button"
                  onClick={() => loadMoreLimit('kyc')}
                  className="w-full min-h-[42px] rounded-xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] hover:border-[var(--dropp-accent)] text-xs font-bold text-[var(--dropp-text)]"
                >
                  {t.actions.loadMore} ({kycApplications.length - getLimit('kyc')})
                </button>
              )}
            </div>
          )}

          {tab === 'shops' && (
            <div className="space-y-3">
              {shops.length === 0 ? (
                <p className="py-12 text-center text-sm text-[var(--dropp-muted)]">
                  {t.admin.emptyShops}
                </p>
              ) : (
                shops.slice(0, getLimit('shops')).map((shop) => {
                  const ceilingVal =
                    shopCeilings[shop.shopId] ??
                    String(shop.beacCeilingFcfa ?? platformSettings.kycCeilingVerifiedFcfa ?? 25_000_000);
                  const noteVal = shopComplianceNotes[shop.shopId] ?? (shop.complianceNote || '');
                  return (
                    <div
                      key={shop.shopId}
                      className="p-4 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-bold text-[var(--dropp-text)]">
                              {shop.name}
                            </span>
                            {shop.isCertified && (
                              <BadgeCheck
                                className="w-4 h-4 text-[var(--dropp-accent)] shrink-0"
                                aria-hidden="true"
                              />
                            )}
                            {shop.certTier && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[var(--dropp-surface-alt)] text-[var(--dropp-text)]">
                                {formatCertTierLabel(shop.certTier, lang)}
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-[var(--dropp-muted)] mt-0.5">
                            {shop.city} · {formatVendorStatus(shop.vendorStatus, lang)} · {shop.salesCount}{' '}
                            {t.profile.shopStatsSales}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <select
                            value={shop.certTier || (shop.isCertified ? 'or' : 'standard')}
                            onChange={(e) =>
                              onToggleCertifyShop(
                                shop.shopId,
                                e.target.value as 'standard' | 'or' | 'import_direct' | 'officiel'
                              )
                            }
                            aria-label="Tier de certification"
                            className="min-h-[38px] px-2.5 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs font-semibold text-[var(--dropp-text)]"
                          >
                            <option value="standard">Standard</option>
                            <option value="or">Certifié Or</option>
                            <option value="import_direct">Import Direct</option>
                            <option value="officiel">Officiel</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => onSuspendShop(shop.shopId)}
                            className="min-h-[38px] px-3 rounded-xl border border-[#E5484D]/50 text-xs font-semibold text-[#B42328] dark:text-[#FCA5A5]"
                          >
                            {shop.vendorStatus === 'suspended'
                              ? t.admin.reactivateUserBtn
                              : t.admin.suspendBtn}
                          </button>
                        </div>
                      </div>

                      {onUpdateShopCompliance && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-[var(--dropp-border)]">
                          <input
                            type="number"
                            min={500000}
                            step={500000}
                            value={ceilingVal}
                            onChange={(e) =>
                              setShopCeilings((prev) => ({
                                ...prev,
                                [shop.shopId]: e.target.value,
                              }))
                            }
                            placeholder="Plafond BEAC FCFA"
                            className="min-h-[38px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)] tabular-nums"
                          />
                          <input
                            type="text"
                            value={noteVal}
                            onChange={(e) =>
                              setShopComplianceNotes((prev) => ({
                                ...prev,
                                [shop.shopId]: e.target.value,
                              }))
                            }
                            placeholder="Note conformité BEAC / COBAC"
                            className="min-h-[38px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateShopCompliance(
                                shop.shopId,
                                Math.max(500000, Number(ceilingVal) || 25_000_000),
                                noteVal.trim()
                              )
                            }
                            className="min-h-[38px] px-3 rounded-xl bg-[var(--dropp-surface-alt)] border border-[var(--dropp-border)] hover:border-[var(--dropp-border-strong)] text-xs font-semibold text-[var(--dropp-text)]"
                          >
                            Enregistrer plafond BEAC
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
              {getLimit('shops') < shops.length && (
                <button
                  type="button"
                  onClick={() => loadMoreLimit('shops')}
                  className="w-full min-h-[42px] rounded-xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] hover:border-[var(--dropp-accent)] text-xs font-bold text-[var(--dropp-text)]"
                >
                  {t.actions.loadMore} ({shops.length - getLimit('shops')})
                </button>
              )}
            </div>
          )}

          {tab === 'posts' && (
            <div className="space-y-3">
              {posts.length === 0 ? (
                <p className="py-12 text-center text-sm text-[var(--dropp-muted)]">
                  {t.admin.emptyPosts}
                </p>
              ) : (
                <>
                  {posts.slice(0, getLimit('posts')).map((post) => (
                    <div
                      key={post.postId}
                      className="p-4 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        {post.mediaType === 'video' && post.videoUrl ? (
                          <video
                            src={post.videoUrl}
                            poster={post.posterUrl}
                            controls
                            preload="metadata"
                            playsInline
                            className="w-24 h-32 rounded-xl object-cover bg-black shrink-0 border border-[var(--dropp-border)]"
                          />
                        ) : (
                          <img
                            src={post.posterUrl}
                            alt={post.title}
                            referrerPolicy="no-referrer"
                            className="w-24 h-32 rounded-xl object-cover bg-black shrink-0 border border-[var(--dropp-border)]"
                          />
                        )}
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-[var(--dropp-text)]">{post.title}</div>
                          <div className="text-xs text-[var(--dropp-muted)] mt-0.5">
                            {post.shopName} · {formatFcfa(post.priceFcfa)} · {formatPostStatusLabel(post.status, lang)}
                          </div>
                          {post.description && (
                            <p className="text-xs text-[var(--dropp-muted)] mt-1 line-clamp-2">
                              {post.description}
                            </p>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onModeratePost(
                            post.postId,
                            post.status === 'published' ? 'rejected' : 'published'
                          )
                        }
                        className="min-h-[38px] px-3.5 rounded-xl bg-[var(--dropp-surface-alt)] border border-[var(--dropp-border)] hover:border-[var(--dropp-border-strong)] text-xs font-semibold text-[var(--dropp-text)] shrink-0"
                      >
                        {post.status === 'published' ? t.admin.rejectPostBtn : t.admin.approvePostBtn}
                      </button>
                    </div>
                  ))}
                  {getLimit('posts') < posts.length && (
                    <button
                      type="button"
                      onClick={() => loadMoreLimit('posts')}
                      className="w-full min-h-[42px] rounded-xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] hover:border-[var(--dropp-accent)] text-xs font-bold text-[var(--dropp-text)]"
                    >
                      {t.actions.loadMore} ({posts.length - getLimit('posts')})
                    </button>
                  )}
                </>
              )}
            </div>
          )}

          {tab === 'disputes' && (
            <div className="space-y-3">
              {disputes.length === 0 ? (
                <p className="py-12 text-center text-sm text-[var(--dropp-muted)]">
                  {t.admin.emptyDisputes}
                </p>
              ) : (
                disputes.slice(0, getLimit('disputes')).map((d) => {
                  const splitPct = disputeSplitPct[d.disputeId] ?? 50;
                  const noteVal = disputeNotes[d.disputeId] || '';
                  return (
                    <div
                      key={d.disputeId}
                      className="p-4 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="text-xs text-[var(--dropp-muted)]">
                            {d.disputeId} · {d.orderId} · {d.shopName} · {d.buyerName}
                            {d.category ? ` · ${formatDisputeCategory(d.category, lang)}` : ''}
                          </div>
                          <div className="text-sm font-bold text-[var(--dropp-text)] mt-0.5">
                            {d.reason}
                          </div>
                          {d.evidenceUrls && d.evidenceUrls.length > 0 && (
                            <div className="flex flex-wrap gap-2 mt-2">
                              {d.evidenceUrls.map((url, idx) => (
                                <a
                                  key={idx}
                                  href={url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-[11px] text-[var(--dropp-accent)] underline"
                                >
                                  Preuve #{idx + 1}
                                </a>
                              ))}
                            </div>
                          )}
                        </div>
                        <div className="text-right">
                          <div className="text-sm font-bold text-[var(--dropp-accent)] tabular-nums">
                            {formatFcfa(d.amountHeldFcfa)}
                          </div>
                          <div className="text-xs text-[var(--dropp-muted)]">
                            {d.status === 'resolved_buyer'
                              ? t.admin.disputeResolvedBuyer
                              : d.status === 'resolved_vendor'
                                ? t.admin.disputeResolvedVendor
                                : d.status === 'resolved_partial'
                                  ? `${lang === 'en' ? 'Split' : 'Partage'} (${d.splitBuyerPercent ?? 50}% ${lang === 'en' ? 'buyer' : 'acheteur'})`
                                  : d.status === 'open'
                                    ? lang === 'en' ? 'Open' : 'Ouvert'
                                    : d.status}
                          </div>
                        </div>
                      </div>
                      {d.status === 'open' && (
                        <div className="space-y-2.5 pt-2 border-t border-[var(--dropp-border)]">
                          <input
                            type="text"
                            value={noteVal}
                            onChange={(e) =>
                              setDisputeNotes((prev) => ({
                                ...prev,
                                [d.disputeId]: e.target.value,
                              }))
                            }
                            placeholder="Note d'arbitrage (optionnel)"
                            className="w-full min-h-[38px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                          />
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onResolveDispute(d.disputeId, 'resolved_buyer', noteVal)}
                              className="min-h-[40px] px-4 rounded-xl bg-[var(--dropp-cta-bg)] hover:bg-[var(--dropp-cta-hover)] text-white text-xs font-bold"
                            >
                              {t.admin.refundBuyerBtn}
                            </button>
                            <button
                              type="button"
                              onClick={() => onResolveDispute(d.disputeId, 'resolved_vendor', noteVal)}
                              className="min-h-[40px] px-4 rounded-xl bg-[var(--dropp-surface-alt)] border border-[var(--dropp-border)] hover:border-[var(--dropp-border-strong)] text-[var(--dropp-text)] text-xs font-semibold"
                            >
                              {t.admin.releaseVendorBtn}
                            </button>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <label className="text-xs text-[var(--dropp-muted)] flex items-center gap-2">
                              <span>Part acheteur ({splitPct}%) :</span>
                              <input
                                type="range"
                                min={10}
                                max={90}
                                step={5}
                                value={splitPct}
                                onChange={(e) =>
                                  setDisputeSplitPct((prev) => ({
                                    ...prev,
                                    [d.disputeId]: Number(e.target.value),
                                  }))
                                }
                                className="accent-[var(--dropp-accent)]"
                              />
                            </label>
                            <button
                              type="button"
                              onClick={() =>
                                onResolveDispute(d.disputeId, 'resolved_partial', noteVal, splitPct)
                              }
                              className="min-h-[36px] px-3 rounded-xl border border-[var(--dropp-accent)]/50 text-[var(--dropp-accent)] text-xs font-bold"
                            >
                              Partage {splitPct}% / {100 - splitPct}%
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
              {getLimit('disputes') < disputes.length && (
                <button
                  type="button"
                  onClick={() => loadMoreLimit('disputes')}
                  className="w-full min-h-[42px] rounded-xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] hover:border-[var(--dropp-accent)] text-xs font-bold text-[var(--dropp-text)]"
                >
                  {t.actions.loadMore} ({disputes.length - getLimit('disputes')})
                </button>
              )}
            </div>
          )}

          {tab === 'withdrawals' && (
            <div className="space-y-3">
              {withdrawalRequests.length === 0 ? (
                <p className="py-12 text-center text-sm text-[var(--dropp-muted)]">
                  {t.admin.emptyWithdrawals}
                </p>
              ) : (
                withdrawalRequests.slice(0, getLimit('withdrawals')).map((w) => (
                  <div
                    key={w.requestId}
                    className="p-4 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="text-sm font-bold text-[var(--dropp-text)]">
                          {w.userName} ({w.userEmail})
                        </div>
                        <div className="text-xs text-[var(--dropp-muted)] mt-0.5">
                          {w.requestId} · {formatPayoutMethod(w.method)} · {w.phone}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-sm font-bold text-[var(--dropp-accent)] tabular-nums">
                          {formatFcfa(w.amountFcfa)}
                        </div>
                        <div className="text-xs font-semibold text-[var(--dropp-muted)]">
                          {formatApprovalStatus(w.status, lang)}
                        </div>
                      </div>
                    </div>
                    {w.status === 'pending' && (
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={withdrawalNotes[w.requestId] || ''}
                          onChange={(e) =>
                            setWithdrawalNotes((prev) => ({
                              ...prev,
                              [w.requestId]: e.target.value,
                            }))
                          }
                          placeholder="Note administrateur (optionnel)"
                          className="w-full min-h-[40px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                        />
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              onReviewWithdrawal(
                                w.requestId,
                                'approved',
                                withdrawalNotes[w.requestId]
                              )
                            }
                            className="min-h-[40px] px-4 rounded-xl bg-[var(--dropp-cta-bg)] hover:bg-[var(--dropp-cta-hover)] text-white text-xs font-bold"
                          >
                            {t.admin.approveWithdrawalBtn}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onReviewWithdrawal(
                                w.requestId,
                                'rejected',
                                withdrawalNotes[w.requestId] || 'Demande refusée'
                              )
                            }
                            className="min-h-[40px] px-4 rounded-xl bg-[#E5484D] hover:bg-[#D13B40] text-white text-xs font-bold"
                          >
                            {t.admin.rejectWithdrawalBtn}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))
              )}
              {getLimit('withdrawals') < withdrawalRequests.length && (
                <button
                  type="button"
                  onClick={() => loadMoreLimit('withdrawals')}
                  className="w-full min-h-[42px] rounded-xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] hover:border-[var(--dropp-accent)] text-xs font-bold text-[var(--dropp-text)]"
                >
                  {t.actions.loadMore} ({withdrawalRequests.length - getLimit('withdrawals')})
                </button>
              )}
            </div>
          )}

          {tab === 'categories' && (
            <div className="p-5 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] space-y-4">
              <h2 className="text-sm font-bold text-[var(--dropp-text)]">{t.admin.tabCategories}</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {ALL_CATEGORIES.map((cat) => {
                  const checked = enabledCats.includes(cat);
                  return (
                    <label
                      key={cat}
                      className="p-3 rounded-xl bg-[var(--dropp-bg)] border border-[var(--dropp-border)] flex items-center justify-between text-xs font-semibold text-[var(--dropp-text)] cursor-pointer"
                    >
                      <span>{cat}</span>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setEnabledCats((prev) =>
                              prev.includes(cat) ? prev : [...prev, cat]
                            );
                          } else {
                            setEnabledCats((prev) =>
                              prev.length > 1 ? prev.filter((c) => c !== cat) : prev
                            );
                          }
                        }}
                        className="w-4 h-4 accent-[var(--dropp-accent)]"
                      />
                    </label>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => handleSaveSettings({ enabledCategories: enabledCats })}
                className="min-h-[44px] px-5 rounded-xl bg-[var(--dropp-cta-bg)] hover:bg-[var(--dropp-cta-hover)] text-white text-xs font-bold"
              >
                {t.admin.saveSettingsBtn}
              </button>
            </div>
          )}

          {tab === 'containers' && (
            <div className="space-y-4">
              {onCreateContainerArrival && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!containerCode.trim() || !containerShopId || !containerEta || savingContainer) {
                      return;
                    }
                    setSavingContainer(true);
                    const ok = await onCreateContainerArrival({
                      containerCode: containerCode.trim().toUpperCase(),
                      port: containerPort,
                      vesselName: containerVessel.trim() || undefined,
                      blNumber: containerBl.trim() || undefined,
                      guceRef: containerGuce.trim() || undefined,
                      shopId: containerShopId,
                      etaDate: containerEta,
                      demurrageRisk: containerRisk,
                      status: containerStatus,
                    });
                    setSavingContainer(false);
                    if (ok) {
                      setContainerCode('');
                      setContainerVessel('');
                      setContainerBl('');
                      setContainerGuce('');
                    }
                  }}
                  className="p-4 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] space-y-3"
                >
                  <h2 className="text-sm font-bold text-[var(--dropp-text)]">
                    Enregistrer un arrivage conteneur (PAD / PAK)
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    <input
                      type="text"
                      required
                      value={containerCode}
                      onChange={(e) => setContainerCode(e.target.value)}
                      placeholder="Code conteneur (ex: MSKU4829104)"
                      className="min-h-[42px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                    />
                    <select
                      value={containerPort}
                      onChange={(e) =>
                        setContainerPort(
                          e.target.value as 'Port de Douala (PAD)' | 'Port de Kribi (PAK)'
                        )
                      }
                      className="min-h-[42px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                    >
                      <option value="Port de Douala (PAD)">Port de Douala (PAD)</option>
                      <option value="Port de Kribi (PAK)">Port de Kribi (PAK)</option>
                    </select>
                    <select
                      required
                      value={containerShopId}
                      onChange={(e) => setContainerShopId(e.target.value)}
                      className="min-h-[42px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                    >
                      <option value="">Boutique importatrice...</option>
                      {shops.map((s) => (
                        <option key={s.shopId} value={s.shopId}>
                          {s.name} ({s.city})
                        </option>
                      ))}
                    </select>
                    <input
                      type="date"
                      required
                      value={containerEta}
                      onChange={(e) => setContainerEta(e.target.value)}
                      className="min-h-[42px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                    />
                    <input
                      type="text"
                      value={containerVessel}
                      onChange={(e) => setContainerVessel(e.target.value)}
                      placeholder="Navire (optionnel)"
                      className="min-h-[42px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                    />
                    <input
                      type="text"
                      value={containerBl}
                      onChange={(e) => setContainerBl(e.target.value)}
                      placeholder="N° Connaissement B/L"
                      className="min-h-[42px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                    />
                    <input
                      type="text"
                      value={containerGuce}
                      onChange={(e) => setContainerGuce(e.target.value)}
                      placeholder="Référence GUCE (optionnel)"
                      className="min-h-[42px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                    />
                    <select
                      value={containerRisk}
                      onChange={(e) =>
                        setContainerRisk(e.target.value as 'low' | 'medium' | 'high')
                      }
                      className="min-h-[42px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                    >
                      <option value="low">Risque surestarie : Faible</option>
                      <option value="medium">Risque surestarie : Moyen</option>
                      <option value="high">Risque surestarie : Élevé</option>
                    </select>
                    <select
                      value={containerStatus}
                      onChange={(e) =>
                        setContainerStatus(e.target.value as ContainerArrival['status'])
                      }
                      className="min-h-[42px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                    >
                      <option value="en_mer">En mer</option>
                      <option value="dechargement">Déchargement / À quai</option>
                      <option value="dedouane">Dédouané GUCE</option>
                      <option value="entrepot">Libéré / Entrepôt</option>
                    </select>
                  </div>
                  <button
                    type="submit"
                    disabled={savingContainer}
                    className="min-h-[42px] px-4 rounded-xl bg-[var(--dropp-cta-bg)] hover:bg-[var(--dropp-cta-hover)] text-white text-xs font-bold disabled:opacity-50"
                  >
                    {savingContainer ? 'Enregistrement...' : 'Ajouter le conteneur'}
                  </button>
                </form>
              )}

              {containerArrivals.length === 0 ? (
                <p className="py-12 text-center text-sm text-[var(--dropp-muted)]">
                  Aucun arrivage conteneur enregistré.
                </p>
              ) : (
                <div className="space-y-3">
                  {containerArrivals.map((c) => (
                    <div
                      key={c.arrivalId}
                      className="p-4 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-[var(--dropp-text)]">
                            {c.containerCode}
                          </span>
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-[var(--dropp-surface-alt)] text-[var(--dropp-accent)]">
                            {c.port}
                          </span>
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-[var(--dropp-surface-alt)] text-[var(--dropp-text)]">
                            ETA {c.etaDate}
                          </span>
                        </div>
                        <div className="text-xs text-[var(--dropp-muted)] mt-1">
                          {c.shopName}
                          {c.vesselName ? ` · Navire ${c.vesselName}` : ''}
                          {c.guceRef ? ` · GUCE ${c.guceRef}` : ''}
                        </div>
                      </div>
                      {onCreateContainerArrival && (
                        <select
                          value={c.status}
                          onChange={(e) =>
                            onCreateContainerArrival({
                              arrivalId: c.arrivalId,
                              containerCode: c.containerCode,
                              port: c.port,
                              shopId: c.shopId,
                              etaDate: c.etaDate,
                              status: e.target.value as ContainerArrival['status'],
                            })
                          }
                          aria-label="Statut conteneur"
                          className="min-h-[38px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs font-semibold text-[var(--dropp-text)] shrink-0"
                        >
                          <option value="en_mer">En mer</option>
                          <option value="dechargement">Déchargement / À quai</option>
                          <option value="dedouane">Dédouané GUCE</option>
                          <option value="entrepot">Libéré / Entrepôt</option>
                        </select>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'commission' && (
            <div className="p-5 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] space-y-4 max-w-xl">
              <h2 className="text-sm font-bold text-[var(--dropp-text)]">
                Commissions, Escrow & Plafonds BEAC
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block text-xs text-[var(--dropp-muted)] space-y-1">
                  <span>{t.admin.commissionLabel}</span>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    step={0.5}
                    value={commissionInput}
                    onChange={(e) => setCommissionInput(e.target.value)}
                    aria-label={t.admin.commissionLabel}
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-sm text-[var(--dropp-text)] tabular-nums"
                  />
                </label>
                <label className="block text-xs text-[var(--dropp-muted)] space-y-1">
                  <span>Commission Boutique Premium (%)</span>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    step={0.5}
                    value={premiumCommissionInput}
                    onChange={(e) => setPremiumCommissionInput(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-sm text-[var(--dropp-text)] tabular-nums"
                  />
                </label>
                <label className="block text-xs text-[var(--dropp-muted)] space-y-1">
                  <span>Commission Distributeur Officiel (%)</span>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    step={0.5}
                    value={officialCommissionInput}
                    onChange={(e) => setOfficialCommissionInput(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-sm text-[var(--dropp-text)] tabular-nums"
                  />
                </label>
                <label className="block text-xs text-[var(--dropp-muted)] space-y-1">
                  <span>Libération auto Escrow (heures)</span>
                  <input
                    type="number"
                    min={12}
                    max={336}
                    step={6}
                    value={autoEscrowInput}
                    onChange={(e) => setAutoEscrowInput(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-sm text-[var(--dropp-text)] tabular-nums"
                  />
                </label>
                <label className="block text-xs text-[var(--dropp-muted)] space-y-1">
                  <span>Plafond KYC Standard (FCFA)</span>
                  <input
                    type="number"
                    min={500000}
                    step={500000}
                    value={ceilingStdInput}
                    onChange={(e) => setCeilingStdInput(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-sm text-[var(--dropp-text)] tabular-nums"
                  />
                </label>
                <label className="block text-xs text-[var(--dropp-muted)] space-y-1">
                  <span>Plafond KYC Certifié (FCFA)</span>
                  <input
                    type="number"
                    min={1000000}
                    step={1000000}
                    value={ceilingVerInput}
                    onChange={(e) => setCeilingVerInput(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-sm text-[var(--dropp-text)] tabular-nums"
                  />
                </label>
              </div>
              <button
                type="button"
                onClick={() =>
                  handleSaveSettings({
                    commissionPercent: Math.max(0, Math.min(30, Number(commissionInput) || 0)),
                    premiumCommissionPercent: Math.max(
                      0,
                      Math.min(30, Number(premiumCommissionInput) || 0)
                    ),
                    officialCommissionPercent: Math.max(
                      0,
                      Math.min(30, Number(officialCommissionInput) || 0)
                    ),
                    autoEscrowHours: Math.max(12, Math.min(336, Number(autoEscrowInput) || 48)),
                    kycCeilingStandardFcfa: Math.max(
                      500000,
                      Number(ceilingStdInput) || 2_000_000
                    ),
                    kycCeilingVerifiedFcfa: Math.max(
                      1_000_000,
                      Number(ceilingVerInput) || 25_000_000
                    ),
                  })
                }
                className="min-h-[44px] px-5 rounded-xl bg-[var(--dropp-cta-bg)] hover:bg-[var(--dropp-cta-hover)] text-white text-xs font-bold"
              >
                {t.admin.saveSettingsBtn}
              </button>
            </div>
          )}

          {tab === 'announcements' && (
            <div className="p-5 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] space-y-4 max-w-xl">
              <label className="flex items-center justify-between text-xs font-semibold text-[var(--dropp-text)] cursor-pointer">
                <span>{t.admin.announcementActiveLabel}</span>
                <input
                  type="checkbox"
                  checked={announceActive}
                  onChange={(e) => setAnnounceActive(e.target.checked)}
                  className="w-4 h-4 accent-[var(--dropp-accent)]"
                />
              </label>

              <label className="block text-xs text-[var(--dropp-muted)] space-y-1">
                <span>{t.admin.announcementTitleLabel}</span>
                <input
                  type="text"
                  value={announceTitle}
                  onChange={(e) => setAnnounceTitle(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-sm text-[var(--dropp-text)]"
                />
              </label>

              <label className="block text-xs text-[var(--dropp-muted)] space-y-1">
                <span>{t.admin.announcementMsgLabel}</span>
                <textarea
                  rows={3}
                  value={announceMsg}
                  onChange={(e) => setAnnounceMsg(e.target.value)}
                  className="w-full p-3.5 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-sm text-[var(--dropp-text)]"
                />
              </label>

              <button
                type="button"
                onClick={() =>
                  handleSaveSettings({
                    announcement: {
                      title: announceTitle.trim(),
                      message: announceMsg.trim(),
                      active: announceActive,
                    },
                  })
                }
                className="min-h-[44px] px-5 rounded-xl bg-[var(--dropp-cta-bg)] hover:bg-[var(--dropp-cta-hover)] text-white text-xs font-bold"
              >
                {t.admin.saveSettingsBtn}
              </button>
            </div>
          )}

          {tab === 'audit' && (
            <div className="space-y-2.5">
              {auditLogs.length === 0 ? (
                <p className="py-12 text-center text-sm text-[var(--dropp-muted)]">
                  {t.admin.emptyAudit}
                </p>
              ) : (
                <>
                  {auditLogs.slice(0, getLimit('audit')).map((entry) => (
                    <div
                      key={entry.logId}
                      className="p-3.5 rounded-xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] text-xs space-y-1"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-[var(--dropp-text)]">
                          {entry.action} · {entry.targetType}:{entry.targetId}
                        </span>
                        <span className="text-[11px] text-[var(--dropp-muted)]">
                          {entry.actorName} · {entry.createdAt.slice(0, 16).replace('T', ' ')}
                        </span>
                      </div>
                      <p className="text-[var(--dropp-muted)]">{entry.details}</p>
                    </div>
                  ))}
                  {getLimit('audit') < auditLogs.length && (
                    <button
                      type="button"
                      onClick={() => loadMoreLimit('audit')}
                      className="w-full min-h-[42px] rounded-xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] hover:border-[var(--dropp-accent)] text-xs font-bold text-[var(--dropp-text)]"
                    >
                      {t.actions.loadMore} ({auditLogs.length - getLimit('audit')})
                    </button>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
