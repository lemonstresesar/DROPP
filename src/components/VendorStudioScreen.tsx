import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  BadgeCheck,
  BarChart3,
  Camera,
  CheckCircle2,
  Crown,
  Download,
  Eye,
  EyeOff,
  FileText,
  Lock,
  Package,
  Pin,
  Play,
  Plus,
  Share2,
  Settings,
  ShoppingBag,
  Sparkles,
  Store,
  Tag,
  Trash2,
  Truck,
  Upload,
  Video,
} from 'lucide-react';
import type { DroppDictionary } from '../i18n/translations';
import type {
  FeedPost,
  MarketplaceCategory,
  OrderRecord,
  OrderStatus,
  PaymentMethod,
  ProductVariant,
  SavedMoMoAccount,
  ShopProfile,
  UserSession,
  VendorKycApplication,
  VendorPromo,
  WalletTransaction,
  PriceTier,
} from '../types/dropp';
import { buildCloudinaryMediaUrl, uploadSignedMediaWithProgress } from '../utils/cloudinary';
import { formatPromoCountdown, getEffectivePromoPercent, isPostDeleted } from '../utils/commerce';
import { formatFcfa } from '../utils/formatters';
import {
  canManageOwnSalesOrders,
  canRequestVendorKyc,
  canViewOwnSalesOrders,
  isApprovedVendorUser,
  isPendingVendorUser,
  isSuspendedVendor,
} from '../utils/permissions';
import { VendorCameraRecorder } from './VendorCameraRecorder';
import { DemoModeBadge } from './DemoModeBadge';

export type VendorStudioTab =
  | 'publish'
  | 'orders'
  | 'stories'
  | 'promos'
  | 'stats'
  | 'settings'
  | 'kyc';

interface LocalVendorDraft {
  id: string;
  savedAt: string;
  mediaType: 'video' | 'carousel';
  title: string;
  description: string;
  category: MarketplaceCategory;
  price: string;
  moq: string;
  promo: string;
  promoExpiresAtInput: string;
  hasSample: boolean;
  samplePrice: string;
  isContainerArrival: boolean;
  containerRef: string;
  arrivalWindow: string;
  videoUrl: string;
  posterUrl: string;
  galleryUrls: string[];
  customTiers: Array<{ minQty: string; unitPriceFcfa: string }>;
  customVariants: Array<{ label: string; colorHex: string; priceDeltaFcfa: string }>;
}

interface VendorStudioScreenProps {
  t: DroppDictionary;
  session: UserSession | null;
  paymentMode?: 'sandbox' | 'live';
  shops: ShopProfile[];
  posts: FeedPost[];
  orders: OrderRecord[];
  promos?: VendorPromo[];
  kycApplications: VendorKycApplication[];
  initialTab?: VendorStudioTab;
  dataSaver: boolean;
  onSubmitKyc: (payload: {
    shopName: string;
    city: 'Douala' | 'Yaoundé';
    neighborhood: string;
    category: MarketplaceCategory;
    cniNumber: string;
    cniFrontUrl: string;
    cniBackUrl: string;
    selfieUrl: string;
  }) => Promise<boolean> | boolean | void;
  onPublishPost: (payload: {
    title: string;
    description: string;
    category: MarketplaceCategory;
    mediaType: 'video' | 'carousel';
    videoUrl: string;
    posterUrl: string;
    galleryUrls?: string[];
    priceFcfa: number;
    moq: number;
    tiers?: PriceTier[];
    variants?: ProductVariant[];
    promoPercent?: number;
    promoExpiresAt?: string;
    hasSample?: boolean;
    samplePriceFcfa?: number;
    isContainerArrival?: boolean;
    containerRef?: string;
    arrivalWindow?: string;
  }) => Promise<boolean> | boolean | void;
  onReducePostPrice?: (postId: string, newPriceFcfa: number) => Promise<boolean>;
  onUpdatePostDetails?: (postId: string, description: string) => Promise<boolean>;
  onTogglePostAvailability?: (postId: string, isAvailable: boolean) => Promise<boolean>;
  onArchivePost?: (postId: string, archived: boolean) => Promise<boolean>;
  onSoftDeletePost?: (postId: string) => Promise<boolean>;
  onPublishStory: (
    text: string,
    mediaUrl?: string,
    linkedPostId?: string
  ) => Promise<boolean> | boolean | void;
  onUpdateOrderStatus: (
    orderId: string,
    nextStatus: OrderStatus,
    tracking?: { carrierName?: string; sealCode?: string; waybillNumber?: string; courierName?: string; courierPhone?: string }
  ) => void;
  onAssignOrderTracking?: (
    orderId: string,
    tracking: { carrierName?: string; sealCode?: string; waybillNumber?: string; courierName?: string; courierPhone?: string }
  ) => Promise<boolean>;
  onCreatePromo?: (payload: {
    title: string;
    discountType: VendorPromo['discountType'];
    discountValue: number;
    targetScope: 'all' | 'selected';
    targetPostIds?: string[];
    expiresAt?: string;
  }) => Promise<boolean>;
  onDeactivatePromo?: (promoId?: string, postId?: string) => Promise<boolean>;
  onActivatePremium?: (
    plan: 'monthly' | 'semiannual' | 'annual',
    paymentMethod: PaymentMethod
  ) => Promise<boolean>;
  onUpdateShopSettings?: (payload: {
    name?: string;
    bio?: string;
    openingHours?: string;
    pinnedPostId?: string;
    warehouses?: Array<{ name: string; city: string; address: string }>;
    partnerCarriers?: string[];
    waybillPinRequired?: boolean;
  }) => Promise<boolean>;
  onSaveMoMoAccounts?: (accounts: SavedMoMoAccount[]) => Promise<boolean>;
  transactions?: WalletTransaction[];
  onSubmitCertDossier?: (payload: {
    rccmNumber: string;
    niuNumber: string;
    rccmUrl?: string;
    niuUrl?: string;
    requestedTier: 'standard' | 'or' | 'import_direct' | 'officiel';
    shopName?: string;
  }) => Promise<boolean>;
  onWatchPost: (postId: string) => void;
  onOpenRfq: () => void;
  onBack: () => void;
}

export const VendorStudioScreen: React.FC<VendorStudioScreenProps> = ({
  t,
  session,
  paymentMode = 'sandbox',
  shops,
  posts,
  orders,
  promos = [],
  kycApplications,
  initialTab = 'publish',
  dataSaver,
  onSubmitKyc,
  onPublishPost,
  onReducePostPrice,
  onUpdatePostDetails,
  onTogglePostAvailability,
  onArchivePost,
  onSoftDeletePost,
  onPublishStory,
  onUpdateOrderStatus,
  onAssignOrderTracking,
  onCreatePromo,
  onDeactivatePromo,
  onActivatePremium,
  onUpdateShopSettings,
  onSaveMoMoAccounts,
  transactions = [],
  onSubmitCertDossier,
  onWatchPost,
  onOpenRfq,
  onBack,
}) => {
  const isApprovedVendor = isApprovedVendorUser(session);
  const canManageOrders = canManageOwnSalesOrders(session);
  const canViewOrders = canViewOwnSalesOrders(session);
  const isSuspended = isSuspendedVendor(session);
  const isPending = isPendingVendorUser(session);
  const allowKycSubmit = canRequestVendorKyc(session);

  const defaultTab: VendorStudioTab = isApprovedVendor
    ? initialTab
    : canViewOrders
      ? 'orders'
      : 'kyc';

  const [tab, setTab] = useState<VendorStudioTab>(defaultTab);

  // Publish state
  const [mediaType, setMediaType] = useState<'video' | 'carousel'>('video');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<MarketplaceCategory>('Mode');
  const [price, setPrice] = useState('15000');
  const [moq, setMoq] = useState('5');
  const [promo, setPromo] = useState('');
  const [promoExpiresAtInput, setPromoExpiresAtInput] = useState('');
  const [hasSample, setHasSample] = useState(true);
  const [samplePrice, setSamplePrice] = useState('');
  const [isContainerArrival, setIsContainerArrival] = useState(false);
  const [containerRef, setContainerRef] = useState('');
  const [arrivalWindow, setArrivalWindow] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [posterUrl, setPosterUrl] = useState('');
  const [galleryUrls, setGalleryUrls] = useState<string[]>([]);
  const [selectedMediaLabel, setSelectedMediaLabel] = useState('');
  const [mediaError, setMediaError] = useState('');
  const [isUploadingMedia, setIsUploadingMedia] = useState(false);
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [cloudinaryUploaded, setCloudinaryUploaded] = useState(false);
  const [publishedFeedback, setPublishedFeedback] = useState(false);
  const [showAdvancedTiers, setShowAdvancedTiers] = useState(false);
  const [customTiers, setCustomTiers] = useState<Array<{ minQty: string; unitPriceFcfa: string }>>([]);
  const [showVariantsBuilder, setShowVariantsBuilder] = useState(false);
  const [customVariants, setCustomVariants] = useState<
    Array<{ label: string; colorHex: string; priceDeltaFcfa: string }>
  >([]);
  const [draftNotice, setDraftNotice] = useState('');
  const videoInputRef = useRef<HTMLInputElement | null>(null);

  // My publications management state
  const [pubSubTab, setPubSubTab] = useState<
    'published' | 'pending' | 'rejected' | 'drafts' | 'archived'
  >('published');
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});
  const [descDrafts, setDescDrafts] = useState<Record<string, string>>({});
  const [editingDescId, setEditingDescId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const draftStorageKey = session?.uid ? `dropp:vendor-drafts:${session.uid}` : '';
  const [savedDrafts, setSavedDrafts] = useState<LocalVendorDraft[]>(() => {
    if (!draftStorageKey || typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem(draftStorageKey);
      return raw ? (JSON.parse(raw) as LocalVendorDraft[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    if (!draftStorageKey || typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(draftStorageKey);
      setSavedDrafts(raw ? (JSON.parse(raw) as LocalVendorDraft[]) : []);
    } catch {
      setSavedDrafts([]);
    }
  }, [draftStorageKey]);

  const persistDrafts = (next: LocalVendorDraft[]) => {
    setSavedDrafts(next);
    if (draftStorageKey && typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(draftStorageKey, JSON.stringify(next));
      } catch {
        // Ignore quota error
      }
    }
  };

  // Order tracking drafts
  const [trackingDrafts, setTrackingDrafts] = useState<
    Record<string, { carrierName: string; sealCode: string; waybillNumber: string; courierName: string; courierPhone: string }>
  >({});

  // Story state
  const [storyText, setStoryText] = useState('');
  const [storyMediaUrl, setStoryMediaUrl] = useState('');
  const [storyLinkedPostId, setStoryLinkedPostId] = useState('');
  const [storyUploading, setStoryUploading] = useState(false);
  const [storyDone, setStoryDone] = useState(false);

  // Promo state
  const [promoTitle, setPromoTitle] = useState('');
  const [promoType, setPromoType] = useState<VendorPromo['discountType']>('percent');
  const [promoValue, setPromoValue] = useState('15');
  const [promoEndInput, setPromoEndInput] = useState(() => {
    const dt = new Date(Date.now() + 48 * 3600 * 1000);
    return dt.toISOString().slice(0, 16);
  });
  const [promoSaved, setPromoSaved] = useState(false);
  const [statsDays, setStatsDays] = useState<7 | 30>(7);
  const [newMomoOperator, setNewMomoOperator] = useState<'mtn_momo' | 'orange_money'>('mtn_momo');
  const [newMomoPhone, setNewMomoPhone] = useState('');
  const [newMomoName, setNewMomoName] = useState(session?.displayName || '');
  const [momoSavedMsg, setMomoSavedMsg] = useState('');

  // KYC state (3 photos strictly required — never default to product photos)
  const myKyc = useMemo(
    () => kycApplications.find((k) => k.userId === session?.uid),
    [kycApplications, session?.uid]
  );
  const [kycShopName, setKycShopName] = useState(myKyc?.shopName || session?.displayName || '');
  const [kycCity, setKycCity] = useState<'Douala' | 'Yaoundé'>(
    session?.city === 'Yaoundé' ? 'Yaoundé' : 'Douala'
  );
  const [kycNeighborhood, setKycNeighborhood] = useState(session?.neighborhood || 'Akwa');
  const [kycCategory, setKycCategory] = useState<MarketplaceCategory>('Mode');
  const [kycCni, setKycCni] = useState(myKyc?.cniNumber || '');
  const [cniFrontUrl, setCniFrontUrl] = useState(myKyc?.cniFrontUrl || '');
  const [cniBackUrl, setCniBackUrl] = useState(myKyc?.cniBackUrl || '');
  const [selfieUrl, setSelfieUrl] = useState(myKyc?.selfieUrl || '');
  const [frontFileName, setFrontFileName] = useState('');
  const [backFileName, setBackFileName] = useState('');
  const [selfieFileName, setSelfieFileName] = useState('');
  const [kycUploadingField, setKycUploadingField] = useState<'front' | 'back' | 'selfie' | null>(null);
  const [kycError, setKycError] = useState('');

  const myShop = useMemo(
    () =>
      shops.find(
        (s) => (session?.shopId && s.shopId === session.shopId) || (session && s.ownerId === session.uid)
      ) || null,
    [session, shops]
  );

  // Shop Settings, Premium & Cert state
  const [shopNameInput, setShopNameInput] = useState(myShop?.name || '');
  const [shopBioInput, setShopBioInput] = useState(myShop?.bio || '');
  const [openingHoursInput, setOpeningHoursInput] = useState(myShop?.openingHours || '08h00 - 18h30');
  const [waybillPinRequired, setWaybillPinRequired] = useState(Boolean(myShop?.waybillPinRequired));
  const [partnerCarriersInput, setPartnerCarriersInput] = useState(
    (myShop?.partnerCarriers || ['Finexs', 'Danay Express', 'Touristique']).join(', ')
  );
  const [warehousesList, setWarehousesList] = useState(myShop?.warehouses || []);
  const [whName, setWhName] = useState('');
  const [whCity, setWhCity] = useState('Douala');
  const [whAddress, setWhAddress] = useState('');
  const [settingsFeedback, setSettingsFeedback] = useState('');

  const [premiumPlan, setPremiumPlan] = useState<'monthly' | 'semiannual' | 'annual'>('semiannual');
  const [premiumMethod, setPremiumMethod] = useState<PaymentMethod>('mtn_momo');
  const [premiumMsg, setPremiumMsg] = useState('');

  const [rccmNumber, setRccmNumber] = useState(myShop?.rccmNumber || '');
  const [niuNumber, setNiuNumber] = useState(myShop?.niuNumber || '');
  const [rccmUrl, setRccmUrl] = useState('');
  const [niuUrl, setNiuUrl] = useState('');
  const [requestedTier, setRequestedTier] = useState<'standard' | 'or' | 'import_direct' | 'officiel'>(
    myShop?.certTier || 'or'
  );
  const [certMsg, setCertMsg] = useState('');

  const shopPosts = useMemo(() => {
    if (!myShop && !session?.shopId) return [];
    const targetShopId = myShop?.shopId || session?.shopId;
    return posts.filter((p) => p.shopId === targetShopId);
  }, [myShop, posts, session?.shopId]);

  const publishedShopPosts = useMemo(
    () => shopPosts.filter((p) => p.status === 'published' && !isPostDeleted(p)),
    [shopPosts]
  );
  const pendingShopPosts = useMemo(
    () => shopPosts.filter((p) => p.status === 'pending' && !isPostDeleted(p)),
    [shopPosts]
  );
  const rejectedShopPosts = useMemo(
    () => shopPosts.filter((p) => p.status === 'rejected' && !isPostDeleted(p)),
    [shopPosts]
  );
  const archivedShopPosts = useMemo(
    () => shopPosts.filter((p) => p.status === 'archived' || isPostDeleted(p)),
    [shopPosts]
  );

  const shopPromos = useMemo(() => {
    if (!myShop && !session?.shopId) return [];
    const targetShopId = myShop?.shopId || session?.shopId;
    return promos.filter((p) => p.shopId === targetShopId);
  }, [myShop, promos, session?.shopId]);

  const vendorOrders = useMemo(
    () => (session?.shopId ? orders.filter((o) => o.shopId === session.shopId) : []),
    [orders, session?.shopId]
  );

  const vendorAnalytics = useMemo(() => {
    const cutoff = Date.now() - statsDays * 24 * 3600 * 1000;
    const validOrders = vendorOrders.filter(
      (o) =>
        o.status !== 'cancelled' &&
        o.status !== 'awaiting_payment' &&
        new Date(o.createdAt).getTime() >= cutoff
    );
    const deliveredOrders = validOrders.filter((o) => o.status === 'delivered');
    const revenueFcfa = validOrders.reduce((s, o) => s + o.totalFcfa, 0);
    const totalFeesFcfa = validOrders.reduce(
      (s, o) => s + (o.commissionFcfa ?? Math.round(o.subtotalFcfa * 0.05)),
      0
    );
    const totalNetFcfa = validOrders.reduce(
      (s, o) => s + (o.netVendorFcfa ?? Math.max(0, o.totalFcfa - (o.commissionFcfa || 0))),
      0
    );
    const byProduct = new Map<string, { title: string; qty: number; revenue: number }>();
    const byCity = new Map<string, { orders: number; revenue: number }>();
    for (const o of validOrders) {
      const cEntry = byCity.get(o.deliveryCity) || { orders: 0, revenue: 0 };
      cEntry.orders += 1;
      cEntry.revenue += o.totalFcfa;
      byCity.set(o.deliveryCity, cEntry);
      for (const item of o.items) {
        const pEntry = byProduct.get(item.postId) || { title: item.title, qty: 0, revenue: 0 };
        pEntry.qty += item.qty;
        pEntry.revenue += item.qty * item.unitPriceFcfa;
        byProduct.set(item.postId, pEntry);
      }
    }
    const topProducts = Array.from(byProduct.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 3);
    const cities = Array.from(byCity.entries())
      .map(([city, data]) => ({ city, ...data }))
      .sort((a, b) => b.revenue - a.revenue);
    return { validOrders, deliveredOrders, revenueFcfa, totalFeesFcfa, totalNetFcfa, topProducts, cities };
  }, [statsDays, vendorOrders]);

  const handleExportOrdersCsv = () => {
    const header = 'Commande,Date,Client,Ville,Statut,Total_FCFA,Commission_FCFA,Net_Vendeur_FCFA\n';
    const rows = vendorAnalytics.validOrders
      .map((o) =>
        [
          o.orderId,
          o.createdAt.slice(0, 10),
          `"${o.buyerName.replace(/"/g, '""')}"`,
          `"${o.deliveryCity}"`,
          o.status,
          o.totalFcfa,
          o.commissionFcfa ?? 0,
          o.netVendorFcfa ?? o.totalFcfa,
        ].join(',')
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dropp-ventes-${statsDays}j.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleVideoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    setMediaError('');
    setCloudinaryUploaded(false);
    setVideoUrl('');
    const file = e.target.files?.[0];
    if (!file) return;
    setSelectedMediaLabel(file.name);
    const objUrl = URL.createObjectURL(file);
    const probe = document.createElement('video');
    probe.preload = 'metadata';
    probe.onloadedmetadata = async () => {
      URL.revokeObjectURL(objUrl);
      if (probe.duration > 15.5) {
        setMediaError(t.vendor.videoDurationError);
        return;
      }
      setIsUploadingMedia(true);
      setUploadPct(0);
      const result = await uploadSignedMediaWithProgress(file, 'video', 'post', (p) =>
        setUploadPct(p.percent)
      );
      setIsUploadingMedia(false);
      setUploadPct(null);
      if (!result.ok) {
        setMediaError(result.error || t.vendor.cloudinaryRequiredError);
        return;
      }
      setVideoUrl(result.url);
      setCloudinaryUploaded(true);
    };
    probe.onerror = () => {
      URL.revokeObjectURL(objUrl);
      setMediaError(t.vendor.cloudinaryRequiredError);
    };
    probe.src = objUrl;
  };

  const handlePhotoFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setMediaError('');
    setCloudinaryUploaded(false);
    setPosterUrl('');
    setGalleryUrls([]);
    const files = Array.from(e.target.files || []).slice(0, 10);
    if (files.length === 0) return;
    setSelectedMediaLabel(
      files.length === 1 ? files[0].name : `${files.length} photos (${files[0].name})`
    );
    setIsUploadingMedia(true);
    setUploadPct(0);
    const urls: string[] = [];
    for (let i = 0; i < files.length; i += 1) {
      const res = await uploadSignedMediaWithProgress(files[i], 'image', 'post', (p) => {
        const overall = Math.round(((i + p.percent / 100) / files.length) * 100);
        setUploadPct(overall);
      });
      if (!res.ok) {
        setIsUploadingMedia(false);
        setUploadPct(null);
        setMediaError(res.error || t.vendor.cloudinaryRequiredError);
        return;
      }
      urls.push(res.url);
    }
    setIsUploadingMedia(false);
    setUploadPct(null);
    if (urls.length === 0) {
      setMediaError(t.vendor.cloudinaryRequiredError);
      return;
    }
    setGalleryUrls(urls);
    setPosterUrl(urls[0]);
    setCloudinaryUploaded(true);
  };

  const buildPublishTiers = (basePrice: number, baseMoq: number): PriceTier[] | undefined => {
    const valid = customTiers
      .map((row) => ({
        minQty: Math.max(1, Number(row.minQty) || 0),
        unitPriceFcfa: Math.max(500, Number(row.unitPriceFcfa) || 0),
      }))
      .filter((r) => r.minQty > 0 && r.unitPriceFcfa >= 500)
      .sort((a, b) => a.minQty - b.minQty);
    if (valid.length === 0) return undefined;
    return valid.map((row, idx) => ({
      minQty: idx === 0 ? Math.min(row.minQty, baseMoq) : row.minQty,
      maxQty: idx < valid.length - 1 ? Math.max(row.minQty, valid[idx + 1].minQty - 1) : null,
      unitPriceFcfa: row.unitPriceFcfa || basePrice,
    }));
  };

  const buildPublishVariants = (): ProductVariant[] | undefined => {
    const valid = customVariants
      .filter((v) => v.label.trim().length > 0)
      .map((v, idx) => ({
        id: `v${idx + 1}`,
        label: v.label.trim(),
        priceDeltaFcfa: Number(v.priceDeltaFcfa || 0),
        ...(v.colorHex.trim() ? { colorHex: v.colorHex.trim() } : {}),
      }));
    return valid.length > 0 ? valid : undefined;
  };

  const handleSaveDraft = () => {
    const draft: LocalVendorDraft = {
      id: `draft-${Date.now()}`,
      savedAt: new Date().toISOString(),
      mediaType,
      title: title || 'Brouillon sans titre',
      description,
      category,
      price,
      moq,
      promo,
      promoExpiresAtInput,
      hasSample,
      samplePrice,
      isContainerArrival,
      containerRef,
      arrivalWindow,
      videoUrl,
      posterUrl,
      galleryUrls,
      customTiers,
      customVariants,
    };
    persistDrafts([draft, ...savedDrafts].slice(0, 10));
    setDraftNotice(t.vendor.draftSavedNotice);
    setTimeout(() => setDraftNotice(''), 2500);
  };

  const handleResumeDraft = (draft: LocalVendorDraft) => {
    setMediaType(draft.mediaType);
    setTitle(draft.title === 'Brouillon sans titre' ? '' : draft.title);
    setDescription(draft.description);
    setCategory(draft.category);
    setPrice(draft.price);
    setMoq(draft.moq);
    setPromo(draft.promo);
    setPromoExpiresAtInput(draft.promoExpiresAtInput);
    setHasSample(draft.hasSample);
    setSamplePrice(draft.samplePrice);
    setIsContainerArrival(draft.isContainerArrival);
    setContainerRef(draft.containerRef);
    setArrivalWindow(draft.arrivalWindow);
    setVideoUrl(draft.videoUrl);
    setPosterUrl(draft.posterUrl);
    setGalleryUrls(draft.galleryUrls);
    setCustomTiers(draft.customTiers);
    setShowAdvancedTiers(draft.customTiers.length > 0);
    setCustomVariants(draft.customVariants);
    setShowVariantsBuilder(draft.customVariants.length > 0);
    if (draft.videoUrl || draft.posterUrl) {
      setCloudinaryUploaded(true);
      setSelectedMediaLabel('Média restauré du brouillon');
    }
    persistDrafts(savedDrafts.filter((d) => d.id !== draft.id));
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isApprovedVendor || mediaError) return;
    if (!title.trim() || !description.trim()) return;
    if (!posterUrl && !videoUrl) {
      setMediaError(t.vendor.cloudinaryRequiredError);
      return;
    }
    const basePrice = Math.max(500, Number(price) || 10000);
    const baseMoq = Math.max(1, Number(moq) || 1);
    const promoPct = promo ? Math.min(80, Math.max(1, Number(promo))) : undefined;
    const promoExpiryIso =
      promoPct && promoExpiresAtInput
        ? new Date(promoExpiresAtInput).toISOString()
        : promoPct
          ? new Date(Date.now() + 48 * 3600 * 1000).toISOString()
          : undefined;

    const ok = await onPublishPost({
      title,
      description,
      category,
      mediaType,
      videoUrl,
      posterUrl: posterUrl || videoUrl,
      galleryUrls: mediaType === 'carousel' ? galleryUrls : undefined,
      priceFcfa: basePrice,
      moq: baseMoq,
      tiers: buildPublishTiers(basePrice, baseMoq),
      variants: buildPublishVariants(),
      promoPercent: promoPct,
      promoExpiresAt: promoExpiryIso,
      hasSample,
      samplePriceFcfa: hasSample && samplePrice ? Math.max(500, Number(samplePrice)) : undefined,
      isContainerArrival,
      containerRef: isContainerArrival ? containerRef.trim() || undefined : undefined,
      arrivalWindow: isContainerArrival ? arrivalWindow.trim() || undefined : undefined,
    });
    if (ok !== false) {
      setTitle('');
      setDescription('');
      setVideoUrl('');
      setPosterUrl('');
      setGalleryUrls([]);
      setSelectedMediaLabel('');
      setCloudinaryUploaded(false);
      setIsContainerArrival(false);
      setContainerRef('');
      setArrivalWindow('');
      setSamplePrice('');
      setPromo('');
      setPromoExpiresAtInput('');
      setCustomTiers([]);
      setCustomVariants([]);
      setPublishedFeedback(true);
      setTimeout(() => setPublishedFeedback(false), 2500);
    }
  };

  const handleKycPhotoUpload = async (
    field: 'front' | 'back' | 'selfie',
    file: File | undefined
  ) => {
    if (!file) return;
    setKycError('');
    setKycUploadingField(field);
    if (field === 'front') setFrontFileName(file.name);
    if (field === 'back') setBackFileName(file.name);
    if (field === 'selfie') setSelfieFileName(file.name);

    const res = await uploadSignedMediaWithProgress(file, 'image', 'kyc');
    setKycUploadingField(null);
    if (!res.ok) {
      setKycError(res.error || t.vendor.cloudinaryRequiredError);
      return;
    }
    if (field === 'front') setCniFrontUrl(res.url);
    if (field === 'back') setCniBackUrl(res.url);
    if (field === 'selfie') setSelfieUrl(res.url);
  };

  const handleKycSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setKycError('');
    if (!allowKycSubmit) return;
    if (!kycShopName.trim() || !kycCni.trim()) return;
    if (!cniFrontUrl || !cniBackUrl || !selfieUrl) {
      setKycError(t.vendor.kycThreePhotosRequired);
      return;
    }
    await onSubmitKyc({
      shopName: kycShopName,
      city: kycCity,
      neighborhood: kycNeighborhood,
      category: kycCategory,
      cniNumber: kycCni,
      cniFrontUrl,
      cniBackUrl,
      selfieUrl,
    });
  };

  return (
    <div className="h-full overflow-y-auto bg-[var(--dropp-bg)] pb-24 lg:pb-10">
      <div className="max-w-4xl mx-auto px-4 pt-5 space-y-5">
        {/* Top Bar */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="min-h-[40px] px-3 rounded-xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] hover:border-[var(--dropp-border-strong)] text-xs font-semibold text-[var(--dropp-text)] inline-flex items-center gap-1.5"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>{t.vendor.backToProfile}</span>
            </button>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-bold text-[var(--dropp-text)]">{t.vendor.studioTitle}</h1>
                <DemoModeBadge lang={t.actions.close === 'Close' ? 'en' : 'fr'} compact />
              </div>
              {myShop && (
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--dropp-muted)]">
                  <Store className="w-3.5 h-3.5 text-[var(--dropp-accent)]" aria-hidden="true" />
                  <span className="font-semibold text-[var(--dropp-text)]">{myShop.name}</span>
                  {myShop.isCertified && (
                    <BadgeCheck className="w-3.5 h-3.5 text-[var(--dropp-accent)]" aria-hidden="true" />
                  )}
                  <span>· {myShop.city}</span>
                </div>
              )}
            </div>
          </div>

          {isApprovedVendor && (
            <button
              type="button"
              onClick={onOpenRfq}
              className="min-h-[40px] px-3.5 rounded-xl bg-[var(--dropp-surface)] border border-[var(--dropp-border-strong)] hover:border-[var(--dropp-accent)] text-xs font-semibold text-[var(--dropp-text)] inline-flex items-center gap-1.5"
            >
              <FileText className="w-4 h-4 text-[var(--dropp-accent)]" aria-hidden="true" />
              <span>{t.vendor.openRfqBtn}</span>
            </button>
          )}
        </header>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)]">
            <div className="text-[11px] text-[var(--dropp-muted)]">{t.vendor.kpiAvailableWallet}</div>
            <div className="text-base font-bold text-[var(--dropp-text)] tabular-nums mt-0.5">
              {formatFcfa(session?.walletBalanceFcfa || 0)}
            </div>
          </div>
          <div className="p-3.5 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)]">
            <div className="text-[11px] text-[var(--dropp-muted)]">{t.vendor.kpiPendingEscrow}</div>
            <div className="text-base font-bold text-[#9A5B00] dark:text-[#F5A524] tabular-nums mt-0.5">
              {formatFcfa(session?.pendingEscrowFcfa || 0)}
            </div>
          </div>
          <div className="p-3.5 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)]">
            <div className="text-[11px] text-[var(--dropp-muted)]">{t.vendor.kpiSalesCount}</div>
            <div className="text-base font-bold text-[var(--dropp-text)] tabular-nums mt-0.5">
              {myShop?.salesCount ?? vendorOrders.length}
            </div>
          </div>
          <div className="p-3.5 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)]">
            <div className="text-[11px] text-[var(--dropp-muted)]">{t.vendor.kpiPostsCount}</div>
            <div className="text-base font-bold text-[var(--dropp-accent)] tabular-nums mt-0.5">
              {shopPosts.length}
            </div>
          </div>
        </div>

        {/* Studio Tabs */}
        <div className="flex border-b border-[var(--dropp-border)] overflow-x-auto no-scrollbar">
          {(
            [
              ...(isApprovedVendor ? [{ id: 'publish' as const, label: t.vendor.tabPublish }] : []),
              ...(canViewOrders
                ? [{ id: 'orders' as const, label: `${t.vendor.tabOrders} (${vendorOrders.length})` }]
                : []),
              ...(isApprovedVendor ? [{ id: 'stories' as const, label: t.vendor.tabStories }] : []),
              ...(isApprovedVendor ? [{ id: 'promos' as const, label: `Promos (${shopPromos.length})` }] : []),
              ...(isApprovedVendor ? [{ id: 'stats' as const, label: t.vendor.tabStats }] : []),
              ...(isApprovedVendor ? [{ id: 'settings' as const, label: 'Boutique & Pro' }] : []),
              ...(allowKycSubmit || isPending || isApprovedVendor
                ? [{ id: 'kyc' as const, label: t.vendor.tabKyc }]
                : []),
            ]
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`min-h-[44px] px-4 text-xs font-semibold border-b-2 whitespace-nowrap shrink-0 ${
                tab === item.id
                  ? 'border-[var(--dropp-accent)] text-[var(--dropp-text)]'
                  : 'border-transparent text-[var(--dropp-muted)] hover:text-[var(--dropp-text)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Tab Contents */}
        {tab === 'publish' && (
          <div className="space-y-6">
            {!isApprovedVendor ? (
              <div className="p-4 rounded-2xl bg-[#F5A524]/15 border border-[#F5A524]/40 text-xs text-[#9A5B00] dark:text-[#FCD34D] flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{isSuspended ? t.errors.suspendedBlocked : t.vendor.kycStatusPending}</span>
              </div>
            ) : (
              <form
                onSubmit={handlePublish}
                className="p-5 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] space-y-4"
              >
                <div
                  className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
                    myShop?.isCertified
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-500'
                      : 'bg-[#F5A524]/15 border-[#F5A524]/35 text-[#9A5B00] dark:text-[#FCD34D]'
                  }`}
                >
                  <BadgeCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>
                    {myShop?.isCertified
                      ? t.vendor.certifiedDirectPublish
                      : t.vendor.uncertifiedPendingPublish}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMediaType('video');
                      setMediaError('');
                      setSelectedMediaLabel('');
                    }}
                    className={`min-h-[44px] rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 ${
                      mediaType === 'video'
                        ? 'border-[var(--dropp-accent)] bg-[var(--dropp-accent)]/15 text-[var(--dropp-text)]'
                        : 'border-[var(--dropp-border)] bg-[var(--dropp-bg)] text-[var(--dropp-muted)]'
                    }`}
                  >
                    <Video className="w-4 h-4" aria-hidden="true" />
                    <span>{t.vendor.publishVideoTab}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMediaType('carousel');
                      setMediaError('');
                      setSelectedMediaLabel('');
                    }}
                    className={`min-h-[44px] rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 ${
                      mediaType === 'carousel'
                        ? 'border-[var(--dropp-accent)] bg-[var(--dropp-accent)]/15 text-[var(--dropp-text)]'
                        : 'border-[var(--dropp-border)] bg-[var(--dropp-bg)] text-[var(--dropp-muted)]'
                    }`}
                  >
                    <Camera className="w-4 h-4" aria-hidden="true" />
                    <span>{t.vendor.publishPhotosTab}</span>
                  </button>
                </div>

                <div className="p-4 rounded-xl bg-[var(--dropp-bg)] border border-[var(--dropp-border)] space-y-2.5">
                  <div className="flex items-center justify-between text-xs text-[var(--dropp-text)]">
                    <span className="font-semibold">{t.vendor.publishMediaSelect}</span>
                    <Upload className="w-4 h-4 text-[var(--dropp-accent)]" aria-hidden="true" />
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    {mediaType === 'video' ? (
                      <>
                        <VendorCameraRecorder
                          t={t}
                          onUploaded={({ videoUrl: camVid, posterUrl: camPoster, label }) => {
                            setMediaError('');
                            setVideoUrl(camVid);
                            setPosterUrl(camPoster);
                            setSelectedMediaLabel(label);
                            setCloudinaryUploaded(true);
                          }}
                          onFallbackNativePick={() => videoInputRef.current?.click()}
                        />
                        <label
                          htmlFor="vendor-video-upload"
                          className="min-h-[40px] px-4 rounded-xl bg-[var(--dropp-surface-alt)] border border-[var(--dropp-border-strong)] hover:border-[var(--dropp-accent)] text-xs font-bold text-[var(--dropp-text)] inline-flex items-center gap-2 cursor-pointer"
                        >
                          <Upload className="w-3.5 h-3.5 text-[var(--dropp-accent)]" aria-hidden="true" />
                          <span>{t.vendor.chooseVideoBtn}</span>
                        </label>
                        <input
                          ref={videoInputRef}
                          id="vendor-video-upload"
                          type="file"
                          accept="video/*"
                          onChange={handleVideoFile}
                          className="sr-only"
                        />
                      </>
                    ) : (
                      <>
                        <label
                          htmlFor="vendor-photos-upload"
                          className="min-h-[40px] px-4 rounded-xl bg-[var(--dropp-surface-alt)] border border-[var(--dropp-border-strong)] hover:border-[var(--dropp-accent)] text-xs font-bold text-[var(--dropp-text)] inline-flex items-center gap-2 cursor-pointer"
                        >
                          <Upload className="w-3.5 h-3.5 text-[var(--dropp-accent)]" aria-hidden="true" />
                          <span>{t.vendor.choosePhotosBtn}</span>
                        </label>
                        <input
                          id="vendor-photos-upload"
                          type="file"
                          accept="image/*"
                          multiple
                          onChange={handlePhotoFiles}
                          className="sr-only"
                        />
                      </>
                    )}
                    <span className="text-xs text-[var(--dropp-muted)]">
                      {selectedMediaLabel || t.vendor.noFileChosen}
                    </span>
                  </div>
                  {isUploadingMedia && uploadPct !== null && (
                    <div className="w-full h-2 rounded-full bg-[var(--dropp-surface)] overflow-hidden">
                      <div className="h-full bg-[var(--dropp-cta-bg)] transition-all" style={{ width: `${uploadPct}%` }} />
                    </div>
                  )}
                  <p className="text-[11px] text-[var(--dropp-muted)]">
                    {isUploadingMedia
                      ? `${t.vendor.uploadingMedia}${uploadPct !== null ? ` (${uploadPct}%)` : ''}`
                      : cloudinaryUploaded
                        ? t.vendor.uploadedCloudinary
                        : t.vendor.cloudinaryDemoHint}
                  </p>
                  {mediaError && (
                    <p className="text-xs font-semibold text-[#B42328] dark:text-[#FCA5A5]">
                      {mediaError}
                    </p>
                  )}
                </div>

                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={t.vendor.publishTitle}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-sm text-[var(--dropp-text)] placeholder:text-[var(--dropp-muted)]"
                />

                <textarea
                  rows={3}
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={t.vendor.publishDesc}
                  className="w-full p-3.5 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)] placeholder:text-[var(--dropp-muted)]"
                />

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <label className="text-xs text-[var(--dropp-muted)] space-y-1">
                    <span>Catégorie</span>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value as MarketplaceCategory)}
                      className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-[var(--dropp-text)]"
                    >
                      <option value="Mode">Mode</option>
                      <option value="Électronique">Électronique</option>
                      <option value="Beauté">Beauté</option>
                      <option value="Alimentation">Alimentation</option>
                      <option value="Maison">Maison</option>
                      <option value="Autre">Autre</option>
                    </select>
                  </label>
                  <label className="text-xs text-[var(--dropp-muted)] space-y-1">
                    <span>{t.vendor.publishPrice}</span>
                    <input
                      type="number"
                      min={500}
                      value={price}
                      onChange={(e) => setPrice(e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-[var(--dropp-text)]"
                    />
                  </label>
                  <label className="text-xs text-[var(--dropp-muted)] space-y-1">
                    <span>{t.vendor.publishMoq}</span>
                    <input
                      type="number"
                      min={1}
                      value={moq}
                      onChange={(e) => setMoq(e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-[var(--dropp-text)]"
                    />
                  </label>
                  <label className="text-xs text-[var(--dropp-muted)] space-y-1">
                    <span>{t.vendor.publishPromo}</span>
                    <input
                      type="number"
                      min={0}
                      max={80}
                      value={promo}
                      onChange={(e) => setPromo(e.target.value)}
                      placeholder="10"
                      className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-[var(--dropp-text)]"
                    />
                  </label>
                </div>

                {Number(promo) > 0 && (
                  <label className="block text-xs text-[var(--dropp-muted)] space-y-1">
                    <span>Fin de la promotion (date & heure)</span>
                    <input
                      type="datetime-local"
                      value={promoExpiresAtInput}
                      onChange={(e) => setPromoExpiresAtInput(e.target.value)}
                      className="w-full sm:w-auto min-h-[40px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-[var(--dropp-text)]"
                    />
                  </label>
                )}

                {/* Collapsible Alibaba-style Wholesale Tiers & Variants (no stock) */}
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setShowAdvancedTiers((v) => !v)}
                      className="min-h-[36px] px-3 rounded-xl bg-[var(--dropp-bg)] border border-[var(--dropp-border)] text-xs font-semibold text-[var(--dropp-text)]"
                    >
                      {showAdvancedTiers ? '− Masquer paliers de gros' : '+ Paliers de prix libres (optionnel)'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowVariantsBuilder((v) => !v)}
                      className="min-h-[36px] px-3 rounded-xl bg-[var(--dropp-bg)] border border-[var(--dropp-border)] text-xs font-semibold text-[var(--dropp-text)]"
                    >
                      {showVariantsBuilder ? '− Masquer variantes' : '+ Variantes couleur / taille (optionnel)'}
                    </button>
                  </div>

                  {showAdvancedTiers && (
                    <div className="p-3.5 rounded-xl bg-[var(--dropp-bg)] border border-[var(--dropp-border)] space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[var(--dropp-text)]">Paliers de gros (quantité min → prix FCFA)</span>
                        <button
                          type="button"
                          onClick={() =>
                            setCustomTiers((prev) => [
                              ...prev,
                              { minQty: String(Math.max(1, (Number(moq) || 5) * (prev.length + 1))), unitPriceFcfa: price },
                            ])
                          }
                          className="px-2.5 py-1 rounded-lg bg-[var(--dropp-surface-alt)] border border-[var(--dropp-border)] font-semibold"
                        >
                          + Palier
                        </button>
                      </div>
                      {customTiers.map((tier, idx) => (
                        <div key={idx} className="grid grid-cols-[1fr_1fr_auto] gap-2 items-center">
                          <input
                            type="number"
                            min={1}
                            value={tier.minQty}
                            onChange={(e) =>
                              setCustomTiers((prev) =>
                                prev.map((r, i) => (i === idx ? { ...r, minQty: e.target.value } : r))
                              )
                            }
                            placeholder="Qté min"
                            className="min-h-[36px] px-2.5 rounded-lg bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-[var(--dropp-text)]"
                          />
                          <input
                            type="number"
                            min={500}
                            value={tier.unitPriceFcfa}
                            onChange={(e) =>
                              setCustomTiers((prev) =>
                                prev.map((r, i) => (i === idx ? { ...r, unitPriceFcfa: e.target.value } : r))
                              )
                            }
                            placeholder="Prix unitaire FCFA"
                            className="min-h-[36px] px-2.5 rounded-lg bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-[var(--dropp-text)]"
                          />
                          <button
                            type="button"
                            aria-label="Supprimer palier"
                            onClick={() => setCustomTiers((prev) => prev.filter((_, i) => i !== idx))}
                            className="p-2 text-[#FCA5A5]"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {showVariantsBuilder && (
                    <div className="p-3.5 rounded-xl bg-[var(--dropp-bg)] border border-[var(--dropp-border)] space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[var(--dropp-text)]">Variantes couleur / taille (sans stock)</span>
                        <button
                          type="button"
                          onClick={() =>
                            setCustomVariants((prev) => [
                              ...prev,
                              { label: '', colorHex: '', priceDeltaFcfa: '0' },
                            ])
                          }
                          className="px-2.5 py-1 rounded-lg bg-[var(--dropp-surface-alt)] border border-[var(--dropp-border)] font-semibold"
                        >
                          + Variante
                        </button>
                      </div>
                      {customVariants.map((v, idx) => (
                        <div key={idx} className="grid grid-cols-[1.2fr_auto_0.8fr_auto] gap-2 items-center">
                          <input
                            type="text"
                            value={v.label}
                            onChange={(e) =>
                              setCustomVariants((prev) =>
                                prev.map((r, i) => (i === idx ? { ...r, label: e.target.value } : r))
                              )
                            }
                            placeholder="Ex. Noir / XL"
                            className="min-h-[36px] px-2.5 rounded-lg bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-[var(--dropp-text)]"
                          />
                          <input
                            type="color"
                            value={v.colorHex || '#111111'}
                            onChange={(e) =>
                              setCustomVariants((prev) =>
                                prev.map((r, i) => (i === idx ? { ...r, colorHex: e.target.value } : r))
                              )
                            }
                            aria-label="Couleur variante"
                            className="w-9 h-9 rounded-lg border border-[var(--dropp-border)] bg-transparent cursor-pointer"
                          />
                          <input
                            type="number"
                            value={v.priceDeltaFcfa}
                            onChange={(e) =>
                              setCustomVariants((prev) =>
                                prev.map((r, i) => (i === idx ? { ...r, priceDeltaFcfa: e.target.value } : r))
                              )
                            }
                            placeholder="+/- FCFA"
                            className="min-h-[36px] px-2.5 rounded-lg bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-[var(--dropp-text)]"
                          />
                          <button
                            type="button"
                            aria-label="Supprimer variante"
                            onClick={() => setCustomVariants((prev) => prev.filter((_, i) => i !== idx))}
                            className="p-2 text-[#FCA5A5]"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="p-3.5 rounded-xl bg-[var(--dropp-bg)] border border-[var(--dropp-border)] space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center gap-4">
                    <label className="inline-flex items-center gap-2 text-[var(--dropp-text)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={hasSample}
                        onChange={(e) => setHasSample(e.target.checked)}
                        className="w-4 h-4 accent-[var(--dropp-accent)]"
                      />
                      <span>Échantillon disponible</span>
                    </label>
                    <label className="inline-flex items-center gap-2 text-[var(--dropp-text)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isContainerArrival}
                        onChange={(e) => setIsContainerArrival(e.target.checked)}
                        className="w-4 h-4 accent-[var(--dropp-accent)]"
                      />
                      <span>Arrivage conteneur portuaire</span>
                    </label>
                  </div>
                  {(hasSample || isContainerArrival) && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {hasSample && (
                        <input
                          type="number"
                          min={500}
                          value={samplePrice}
                          onChange={(e) => setSamplePrice(e.target.value)}
                          placeholder="Prix échantillon (FCFA)"
                          aria-label="Prix échantillon"
                          className="min-h-[40px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-[var(--dropp-text)]"
                        />
                      )}
                      {isContainerArrival && (
                        <>
                          <input
                            type="text"
                            value={containerRef}
                            onChange={(e) => setContainerRef(e.target.value)}
                            placeholder="Réf conteneur (ex. PAD-408)"
                            aria-label="Référence conteneur"
                            className="min-h-[40px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-[var(--dropp-text)]"
                          />
                          <input
                            type="text"
                            value={arrivalWindow}
                            onChange={(e) => setArrivalWindow(e.target.value)}
                            placeholder="Arrivée (ex. Sous 48h Akwa)"
                            aria-label="Fenêtre d'arrivée"
                            className="min-h-[40px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-[var(--dropp-text)]"
                          />
                        </>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleSaveDraft}
                    className="min-h-[48px] px-4 rounded-xl bg-[var(--dropp-bg)] border border-[var(--dropp-border-strong)] text-xs font-bold text-[var(--dropp-text)]"
                  >
                    {t.vendor.saveDraftBtn}
                  </button>
                  <button
                    type="submit"
                    disabled={isUploadingMedia}
                    className="flex-1 min-h-[48px] rounded-xl bg-[var(--dropp-cta-bg)] hover:bg-[var(--dropp-cta-hover)] disabled:opacity-50 text-white text-sm font-bold flex items-center justify-center gap-2"
                  >
                    {publishedFeedback ? (
                      <>
                        <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                        <span>{t.actions.save}</span>
                      </>
                    ) : (
                      <span>{t.vendor.publishSubmitBtn}</span>
                    )}
                  </button>
                </div>
                {draftNotice && <p className="text-xs text-[var(--dropp-accent)]">{draftNotice}</p>}
              </form>
            )}

            {/* Mes publications avec sous-onglets */}
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-[var(--dropp-text)]">
                  Mes publications ({shopPosts.length})
                </h2>
                <span className="text-[11px] text-[var(--dropp-muted)] inline-flex items-center gap-1">
                  <Lock className="w-3 h-3" aria-hidden="true" />
                  <span>{t.vendor.lockedNotice}</span>
                </span>
              </div>

              <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
                {(
                  [
                    { id: 'published' as const, label: `${t.vendor.subTabPublished} (${publishedShopPosts.length})` },
                    { id: 'pending' as const, label: `${t.vendor.subTabPending} (${pendingShopPosts.length})` },
                    { id: 'rejected' as const, label: `${t.vendor.subTabRejected} (${rejectedShopPosts.length})` },
                    { id: 'drafts' as const, label: `${t.vendor.subTabDrafts} (${savedDrafts.length})` },
                    { id: 'archived' as const, label: `${t.vendor.subTabArchived} (${archivedShopPosts.length})` },
                  ] as const
                ).map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => setPubSubTab(sub.id)}
                    className={`min-h-[34px] px-3 rounded-xl border text-xs font-semibold whitespace-nowrap ${
                      pubSubTab === sub.id
                        ? 'border-[var(--dropp-accent)] bg-[var(--dropp-cta-bg)]/15 text-[var(--dropp-text)]'
                        : 'border-[var(--dropp-border)] bg-[var(--dropp-surface)] text-[var(--dropp-muted)]'
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>

              {pubSubTab === 'drafts' ? (
                savedDrafts.length === 0 ? (
                  <p className="py-8 text-center text-xs text-[var(--dropp-muted)]">Aucun brouillon local.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {savedDrafts.map((draft) => (
                      <div
                        key={draft.id}
                        className="p-3.5 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-[var(--dropp-text)] truncate">{draft.title}</div>
                          <div className="text-[11px] text-[var(--dropp-muted)]">
                            {draft.category} · {draft.savedAt.slice(0, 10)}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleResumeDraft(draft)}
                            className="min-h-[32px] px-2.5 rounded-lg bg-[var(--dropp-cta-bg)] text-white font-semibold"
                          >
                            {t.vendor.resumeDraftBtn}
                          </button>
                          <button
                            type="button"
                            onClick={() => persistDrafts(savedDrafts.filter((d) => d.id !== draft.id))}
                            className="min-h-[32px] px-2 rounded-lg border border-[var(--dropp-border)] text-[#FCA5A5]"
                            aria-label={t.vendor.deleteDraftBtn}
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )
              ) : (
                (() => {
                  const list =
                    pubSubTab === 'published'
                      ? publishedShopPosts
                      : pubSubTab === 'pending'
                        ? pendingShopPosts
                        : pubSubTab === 'rejected'
                          ? rejectedShopPosts
                          : archivedShopPosts;
                  if (list.length === 0) {
                    return (
                      <p className="py-8 text-center text-xs text-[var(--dropp-muted)]">
                        Aucune publication dans cet onglet.
                      </p>
                    );
                  }
                  return (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {list.map((post) => {
                        const deleted = isPostDeleted(post);
                        const isPinned = myShop?.pinnedPostId === post.postId;
                        const activePromo = getEffectivePromoPercent(post);
                        const countdown = activePromo > 0 ? formatPromoCountdown(post.promoExpiresAt) : '';
                        return (
                          <div
                            key={post.postId}
                            className="rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] overflow-hidden flex flex-col"
                          >
                            <button
                              type="button"
                              onClick={() => onWatchPost(post.postId)}
                              className="text-left group"
                            >
                              <div className="relative aspect-[4/3] bg-black">
                                <img
                                  src={buildCloudinaryMediaUrl(post.posterUrl, {
                                    dataSaver,
                                    isThumbnail: true,
                                  })}
                                  alt={post.title}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                                />
                                <Play
                                  className="w-4 h-4 text-white absolute top-2 right-2 drop-shadow"
                                  aria-hidden="true"
                                />
                                <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded-md bg-black/80 text-[10px] font-semibold text-white">
                                  {deleted
                                    ? t.vendor.deletedTombstone
                                    : post.isAvailable === false
                                      ? t.vendor.unavailableBadge
                                      : post.status === 'archived'
                                        ? t.vendor.subTabArchived
                                        : post.status === 'pending'
                                          ? t.vendor.subTabPending
                                          : post.status === 'rejected'
                                            ? t.vendor.subTabRejected
                                            : t.vendor.subTabPublished}
                                </span>
                                {isPinned && (
                                  <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-[var(--dropp-cta-bg)] text-[10px] font-bold text-white">
                                    Épinglé
                                  </span>
                                )}
                              </div>
                              <div className="p-2.5 space-y-1">
                                <div className="text-xs font-semibold text-[var(--dropp-text)] line-clamp-2">
                                  {post.title}
                                </div>
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs font-bold text-[var(--dropp-accent)] tabular-nums">
                                    {formatFcfa(post.priceFcfa)}
                                  </span>
                                  {activePromo > 0 && (
                                    <span className="text-[10px] font-bold text-emerald-500">
                                      -{activePromo}%{countdown ? ` · ${countdown}` : ''}
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-3 text-[10px] text-[var(--dropp-muted)] tabular-nums pt-0.5">
                                  <span className="inline-flex items-center gap-0.5">
                                    <Eye className="w-3 h-3" aria-hidden="true" />
                                    {post.viewsCount ?? 0} {t.vendor.statViews.toLowerCase()}
                                  </span>
                                  <span className="inline-flex items-center gap-0.5">
                                    <Share2 className="w-3 h-3" aria-hidden="true" />
                                    {post.sharesCount} {t.vendor.statShares.toLowerCase()}
                                  </span>
                                  <span className="inline-flex items-center gap-0.5">
                                    <ShoppingBag className="w-3 h-3" aria-hidden="true" />
                                    {post.salesCount ?? 0} {t.vendor.statSales.toLowerCase()}
                                  </span>
                                </div>
                              </div>
                            </button>

                            {post.status === 'rejected' && post.rejectionReason && (
                              <div className="mx-2.5 mb-2 p-2 rounded-lg bg-[#E5484D]/15 border border-[#E5484D]/35 text-[11px] text-[#FCA5A5]">
                                Motif : {post.rejectionReason}
                              </div>
                            )}

                            {!deleted && isApprovedVendor && post.status !== 'rejected' && (
                              <div className="px-2.5 pb-2.5 pt-1.5 mt-auto border-t border-[var(--dropp-border)] space-y-1.5">
                                {onReducePostPrice && (
                                  <div className="flex items-center gap-1.5">
                                    <input
                                      type="number"
                                      min={500}
                                      max={Math.max(500, post.priceFcfa - 1)}
                                      value={priceDrafts[post.postId] ?? ''}
                                      onChange={(e) =>
                                        setPriceDrafts((prev) => ({
                                          ...prev,
                                          [post.postId]: e.target.value,
                                        }))
                                      }
                                      placeholder={`< ${post.priceFcfa}`}
                                      aria-label={`Baisser prix ${post.title}`}
                                      className="flex-1 min-w-0 min-h-[34px] px-2 rounded-lg bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-[11px] text-[var(--dropp-text)]"
                                    />
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        const nextPrice = Number(priceDrafts[post.postId]);
                                        if (!nextPrice) return;
                                        const ok = await onReducePostPrice(post.postId, nextPrice);
                                        if (ok) {
                                          setPriceDrafts((prev) => ({ ...prev, [post.postId]: '' }));
                                        }
                                      }}
                                      className="min-h-[34px] px-2.5 rounded-lg bg-[var(--dropp-surface-alt)] border border-[var(--dropp-border)] text-[11px] font-semibold text-[var(--dropp-text)]"
                                    >
                                      Baisser
                                    </button>
                                  </div>
                                )}

                                {onUpdatePostDetails && (
                                  editingDescId === post.postId ? (
                                    <div className="space-y-1">
                                      <textarea
                                        rows={2}
                                        value={descDrafts[post.postId] ?? post.description}
                                        onChange={(e) =>
                                          setDescDrafts((prev) => ({
                                            ...prev,
                                            [post.postId]: e.target.value,
                                          }))
                                        }
                                        className="w-full p-2 rounded-lg bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-[11px] text-[var(--dropp-text)]"
                                      />
                                      <div className="flex gap-1.5">
                                        <button
                                          type="button"
                                          onClick={async () => {
                                            const txt = (descDrafts[post.postId] ?? post.description).trim();
                                            if (txt.length < 5) return;
                                            const ok = await onUpdatePostDetails(post.postId, txt);
                                            if (ok) setEditingDescId(null);
                                          }}
                                          className="flex-1 min-h-[30px] rounded-lg bg-[var(--dropp-cta-bg)] text-white text-[11px] font-bold"
                                        >
                                          {t.actions.save}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setEditingDescId(null)}
                                          className="min-h-[30px] px-2.5 rounded-lg border border-[var(--dropp-border)] text-[11px]"
                                        >
                                          {t.actions.cancel}
                                        </button>
                                      </div>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setDescDrafts((prev) => ({
                                          ...prev,
                                          [post.postId]: post.description,
                                        }));
                                        setEditingDescId(post.postId);
                                      }}
                                      className="w-full min-h-[30px] px-2 rounded-lg bg-[var(--dropp-bg)] border border-[var(--dropp-border)] text-[11px] font-semibold text-[var(--dropp-text)] text-left truncate"
                                    >
                                      Modifier la description
                                    </button>
                                  )
                                )}

                                <div className="flex flex-wrap items-center gap-1.5">
                                  {onTogglePostAvailability && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onTogglePostAvailability(post.postId, post.isAvailable === false)
                                      }
                                      className="flex-1 min-h-[32px] px-2 rounded-lg bg-[var(--dropp-bg)] border border-[var(--dropp-border)] text-[10px] font-semibold text-[var(--dropp-text)] inline-flex items-center justify-center gap-1"
                                    >
                                      {post.isAvailable === false ? (
                                        <Eye className="w-3 h-3 text-emerald-500" aria-hidden="true" />
                                      ) : (
                                        <EyeOff className="w-3 h-3 text-[#F5A524]" aria-hidden="true" />
                                      )}
                                      <span>
                                        {post.isAvailable === false
                                          ? t.vendor.makeAvailableBtn
                                          : t.vendor.makeUnavailableBtn}
                                      </span>
                                    </button>
                                  )}
                                  {onUpdateShopSettings && (
                                    <button
                                      type="button"
                                      onClick={() => onUpdateShopSettings({ pinnedPostId: post.postId })}
                                      className="min-h-[32px] px-2 rounded-lg bg-[var(--dropp-bg)] border border-[var(--dropp-border)] text-[10px] font-semibold text-[var(--dropp-text)] inline-flex items-center gap-1"
                                    >
                                      <Pin className="w-3 h-3 text-[var(--dropp-accent)]" aria-hidden="true" />
                                      <span>{isPinned ? 'Épinglé' : 'Épingler'}</span>
                                    </button>
                                  )}
                                </div>

                                <div className="flex items-center gap-1.5">
                                  {onArchivePost && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onArchivePost(post.postId, post.status !== 'archived')
                                      }
                                      className="flex-1 min-h-[32px] px-2 rounded-lg bg-[var(--dropp-bg)] border border-[var(--dropp-border)] text-[10px] font-semibold text-[var(--dropp-text)] inline-flex items-center justify-center gap-1"
                                    >
                                      <Archive className="w-3 h-3" aria-hidden="true" />
                                      <span>
                                        {post.status === 'archived'
                                          ? t.vendor.unarchiveBtn
                                          : t.vendor.archiveBtn}
                                      </span>
                                    </button>
                                  )}
                                  {onSoftDeletePost && (
                                    confirmDeleteId === post.postId ? (
                                      <button
                                        type="button"
                                        onClick={async () => {
                                          await onSoftDeletePost(post.postId);
                                          setConfirmDeleteId(null);
                                        }}
                                        className="min-h-[32px] px-2.5 rounded-lg bg-[#E5484D] text-white text-[10px] font-bold"
                                      >
                                        Confirmer ?
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteId(post.postId)}
                                        aria-label={`Supprimer ${post.title}`}
                                        className="min-h-[32px] px-2.5 rounded-lg border border-[#E5484D]/40 text-[10px] font-semibold text-[#FCA5A5] inline-flex items-center gap-1"
                                      >
                                        <Trash2 className="w-3 h-3" aria-hidden="true" />
                                        <span>{t.vendor.deleteBtn}</span>
                                      </button>
                                    )
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })()
              )}
            </section>
          </div>
        )}

        {tab === 'orders' && (
          <div className="space-y-3">
            {isSuspended && (
              <div className="p-3.5 rounded-xl bg-[#E5484D]/15 border border-[#E5484D]/40 text-xs text-[#B42328] dark:text-[#FCA5A5] flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{t.errors.readOnlyOrdersHint}</span>
              </div>
            )}
            {vendorOrders.length === 0 ? (
              <p className="py-12 text-center text-xs text-[var(--dropp-muted)]">{t.orders.empty}</p>
            ) : (
              vendorOrders.map((order) => {
                const draft = trackingDrafts[order.orderId] || {
                  carrierName: order.carrierName || 'Finexs',
                  sealCode: order.sealCode || '',
                  waybillNumber: order.waybillNumber || '',
                  courierName: order.courierName || '',
                  courierPhone: order.courierPhone || '',
                };
                return (
                  <div
                    key={order.orderId}
                    className="p-4 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="text-xs text-[var(--dropp-muted)]">
                          {order.orderId} · {order.buyerName} · {order.deliveryCity} (
                          {order.deliveryNeighborhood})
                        </div>
                        <div className="text-sm font-bold text-[var(--dropp-text)] mt-0.5 tabular-nums">
                          {formatFcfa(order.totalFcfa)}
                        </div>
                      </div>
                      <span className="text-xs font-semibold text-[var(--dropp-accent)]">
                        {order.status === 'awaiting_payment'
                          ? t.orders.statusAwaitingPayment
                          : order.status === 'pending'
                            ? t.orders.statusPending
                            : order.status === 'confirmed'
                              ? t.orders.statusConfirmed
                              : order.status === 'delivering'
                                ? t.orders.statusDelivering
                                : order.status === 'delivered'
                                  ? t.orders.statusDelivered
                                  : order.status === 'cancelled'
                                    ? t.orders.statusCancelled
                                    : order.status === 'disputed'
                                      ? t.orders.statusDisputed
                                      : order.status}
                      </span>
                    </div>

                    {canManageOrders && (order.status === 'confirmed' || order.status === 'delivering') && (
                      <div className="p-3 rounded-xl bg-[var(--dropp-bg)] border border-[var(--dropp-border)] space-y-2">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--dropp-text)]">
                          <Truck className="w-3.5 h-3.5 text-[var(--dropp-accent)]" aria-hidden="true" />
                          <span>Bordereau, Transporteur & Coursier</span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                          <input
                            type="text"
                            value={draft.carrierName}
                            onChange={(e) =>
                              setTrackingDrafts((prev) => ({
                                ...prev,
                                [order.orderId]: { ...draft, carrierName: e.target.value },
                              }))
                            }
                            placeholder="Transporteur (Finexs)"
                            aria-label="Transporteur"
                            className="min-h-[38px] px-2.5 rounded-lg bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                          />
                          <input
                            type="text"
                            value={draft.waybillNumber}
                            onChange={(e) =>
                              setTrackingDrafts((prev) => ({
                                ...prev,
                                [order.orderId]: { ...draft, waybillNumber: e.target.value },
                              }))
                            }
                            placeholder="N° Bordereau / Reçu"
                            aria-label="Numéro de bordereau"
                            className="min-h-[38px] px-2.5 rounded-lg bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                          />
                          <input
                            type="text"
                            value={draft.courierName}
                            onChange={(e) =>
                              setTrackingDrafts((prev) => ({
                                ...prev,
                                [order.orderId]: { ...draft, courierName: e.target.value },
                              }))
                            }
                            placeholder="Nom du coursier"
                            aria-label="Nom du coursier"
                            className="min-h-[38px] px-2.5 rounded-lg bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                          />
                          <input
                            type="tel"
                            value={draft.courierPhone}
                            onChange={(e) =>
                              setTrackingDrafts((prev) => ({
                                ...prev,
                                [order.orderId]: { ...draft, courierPhone: e.target.value },
                              }))
                            }
                            placeholder="Tél coursier (6XXXXXXXX)"
                            aria-label="Téléphone du coursier"
                            className="min-h-[38px] px-2.5 rounded-lg bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                          />
                        </div>
                        {onAssignOrderTracking && (
                          <button
                            type="button"
                            onClick={() =>
                              onAssignOrderTracking(order.orderId, {
                                carrierName: draft.carrierName.trim() || undefined,
                                waybillNumber: draft.waybillNumber.trim() || undefined,
                                courierName: draft.courierName.trim() || undefined,
                                courierPhone: draft.courierPhone.trim() || undefined,
                              })
                            }
                            className="min-h-[34px] px-3 rounded-lg bg-[var(--dropp-surface-alt)] border border-[var(--dropp-border)] text-[11px] font-semibold text-[var(--dropp-text)]"
                          >
                            Enregistrer le suivi
                          </button>
                        )}
                      </div>
                    )}

                    {canManageOrders && (
                      <div className="flex flex-wrap gap-2">
                        {order.status === 'pending' && (
                          <>
                            <button
                              type="button"
                              onClick={() => onUpdateOrderStatus(order.orderId, 'confirmed')}
                              className="min-h-[38px] px-3.5 rounded-xl bg-[var(--dropp-cta-bg)] hover:bg-[var(--dropp-cta-hover)] text-white text-xs font-bold"
                            >
                              {t.vendor.acceptOrderBtn}
                            </button>
                            <button
                              type="button"
                              onClick={() => onUpdateOrderStatus(order.orderId, 'cancelled')}
                              className="min-h-[38px] px-3.5 rounded-xl bg-[var(--dropp-surface-alt)] border border-[var(--dropp-border)] text-[var(--dropp-text)] text-xs font-semibold"
                            >
                              {t.vendor.declineOrderBtn}
                            </button>
                          </>
                        )}
                        {order.status === 'confirmed' && (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateOrderStatus(order.orderId, 'delivering', {
                                carrierName: draft.carrierName.trim() || undefined,
                                waybillNumber: draft.waybillNumber.trim() || undefined,
                                courierName: draft.courierName.trim() || undefined,
                                courierPhone: draft.courierPhone.trim() || undefined,
                              })
                            }
                            className="min-h-[38px] px-3.5 rounded-xl bg-[var(--dropp-cta-bg)] hover:bg-[var(--dropp-cta-hover)] text-white text-xs font-bold inline-flex items-center gap-1.5"
                          >
                            <Package className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{t.vendor.shipOrderBtn}</span>
                          </button>
                        )}
                        {order.status === 'delivering' && (
                          <button
                            type="button"
                            onClick={() => onUpdateOrderStatus(order.orderId, 'delivered')}
                            className="min-h-[38px] px-3.5 rounded-xl bg-[var(--dropp-cta-bg)] hover:bg-[var(--dropp-cta-hover)] text-white text-xs font-bold"
                          >
                            {t.vendor.markDeliveredBtn}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {tab === 'stories' && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!isApprovedVendor || !storyText.trim()) return;
              const ok = await onPublishStory(
                storyText,
                storyMediaUrl || undefined,
                storyLinkedPostId || undefined
              );
              if (ok !== false) {
                setStoryText('');
                setStoryMediaUrl('');
                setStoryLinkedPostId('');
                setStoryDone(true);
                setTimeout(() => setStoryDone(false), 2000);
              }
            }}
            className="p-5 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] space-y-4"
          >
            <label className="block text-xs text-[var(--dropp-muted)] space-y-1.5">
              <span>{t.vendor.storyTextLabel}</span>
              <textarea
                rows={3}
                required
                value={storyText}
                onChange={(e) => setStoryText(e.target.value)}
                className="w-full p-3.5 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-sm text-[var(--dropp-text)]"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="space-y-1.5">
                <span className="text-[var(--dropp-muted)] block">Visuel Story (optionnel)</span>
                <label className="min-h-[42px] px-3.5 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-[var(--dropp-text)] inline-flex items-center gap-2 cursor-pointer w-full">
                  <Upload className="w-4 h-4 text-[var(--dropp-accent)]" aria-hidden="true" />
                  <span>{storyUploading ? t.vendor.uploadingMedia : storyMediaUrl ? 'Image prête' : t.vendor.chooseFileBtn}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      setStoryUploading(true);
                      const res = await uploadSignedMediaWithProgress(file, 'image', 'story');
                      setStoryUploading(false);
                      if (res.ok) setStoryMediaUrl(res.url);
                    }}
                  />
                </label>
              </div>
              <label className="space-y-1.5 text-[var(--dropp-muted)]">
                <span>Produit lié (optionnel)</span>
                <select
                  value={storyLinkedPostId}
                  onChange={(e) => setStoryLinkedPostId(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-[var(--dropp-text)]"
                >
                  <option value="">Aucun produit lié</option>
                  {shopPosts.map((p) => (
                    <option key={p.postId} value={p.postId}>
                      {p.title} ({formatFcfa(p.priceFcfa)})
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <button
              type="submit"
              disabled={!isApprovedVendor || storyUploading}
              className="w-full min-h-[44px] rounded-xl bg-[var(--dropp-cta-bg)] hover:bg-[var(--dropp-cta-hover)] text-white text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-40"
            >
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              <span>{storyDone ? t.actions.save : t.vendor.storyPublishBtn}</span>
            </button>
          </form>
        )}

        {tab === 'promos' && (
          <div className="space-y-5">
            {onCreatePromo && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!promoTitle.trim()) return;
                  const parsedEnd = promoEndInput ? new Date(promoEndInput) : null;
                  const expiresAt =
                    parsedEnd && !Number.isNaN(parsedEnd.getTime())
                      ? parsedEnd.toISOString()
                      : new Date(Date.now() + 48 * 3600 * 1000).toISOString();
                  const ok = await onCreatePromo({
                    title: promoTitle.trim(),
                    discountType: promoType,
                    discountValue: Math.max(1, Number(promoValue) || 10),
                    targetScope: 'all',
                    expiresAt,
                  });
                  if (ok) {
                    setPromoTitle('');
                    setPromoSaved(true);
                    setTimeout(() => setPromoSaved(false), 2200);
                  }
                }}
                className="p-5 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] space-y-3"
              >
                <div className="flex items-center gap-2 text-sm font-bold text-[var(--dropp-text)]">
                  <Tag className="w-4 h-4 text-[var(--dropp-accent)]" aria-hidden="true" />
                  <span>Créer une promotion flash B2B</span>
                </div>
                <input
                  type="text"
                  required
                  value={promoTitle}
                  onChange={(e) => setPromoTitle(e.target.value)}
                  placeholder="Ex. Déstockage Conteneur -15%"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                />
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                  <select
                    value={promoType}
                    onChange={(e) => setPromoType(e.target.value as VendorPromo['discountType'])}
                    aria-label="Type de promotion"
                    className="min-h-[42px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-[var(--dropp-text)]"
                  >
                    <option value="percent">Réduction (%)</option>
                    <option value="fixed">Remise fixe (FCFA)</option>
                    <option value="free_carton">Carton offert (x1)</option>
                  </select>
                  <input
                    type="number"
                    min={1}
                    value={promoValue}
                    onChange={(e) => setPromoValue(e.target.value)}
                    placeholder="Valeur"
                    aria-label="Valeur de la promotion"
                    className="min-h-[42px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-[var(--dropp-text)]"
                  />
                  <input
                    type="datetime-local"
                    value={promoEndInput}
                    onChange={(e) => setPromoEndInput(e.target.value)}
                    aria-label="Date de fin de promotion"
                    className="min-h-[42px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-[var(--dropp-text)]"
                  />
                </div>
                <button
                  type="submit"
                  className="min-h-[42px] px-5 rounded-xl bg-[var(--dropp-cta-bg)] text-white text-xs font-bold"
                >
                  {promoSaved ? t.actions.save : 'Lancer la promotion'}
                </button>
              </form>
            )}

            <div className="space-y-2.5">
              {shopPromos.map((pr) => {
                const countdown = formatPromoCountdown(pr.expiresAt);
                const isExpired = pr.expiresAt ? Date.parse(pr.expiresAt) <= Date.now() : false;
                const isActive = pr.active && !isExpired;
                return (
                <div
                  key={pr.promoId}
                  className="p-3.5 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="font-bold text-[var(--dropp-text)]">{pr.title}</div>
                    <div className="text-[11px] text-[var(--dropp-muted)]">
                      {pr.discountType === 'percent'
                        ? `-${pr.discountValue}%`
                        : pr.discountType === 'fixed'
                          ? `-${formatFcfa(pr.discountValue)}`
                          : 'Carton offert'}{' '}
                      · Fin : {pr.expiresAt.slice(0, 10)}
                      {countdown ? ` (${countdown})` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded-md font-semibold ${
                        isActive
                          ? 'bg-emerald-500/15 text-emerald-500'
                          : 'bg-[var(--dropp-surface-alt)] text-[var(--dropp-muted)]'
                      }`}
                    >
                      {isActive ? 'Active' : 'Expirée'}
                    </span>
                    {isActive && onDeactivatePromo && (
                      <button
                        type="button"
                        onClick={() => onDeactivatePromo(pr.promoId)}
                        className="min-h-[32px] px-2.5 rounded-lg bg-[#E5484D]/15 text-[#FCA5A5] text-[11px] font-semibold"
                      >
                        {t.vendor.removePromoBtn}
                      </button>
                    )}
                  </div>
                </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'settings' && (
          <div className="space-y-5">
            {onUpdateShopSettings && (
              <section className="p-5 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] space-y-4">
                <div className="flex items-center gap-2 text-sm font-bold text-[var(--dropp-text)]">
                  <Settings className="w-4 h-4 text-[var(--dropp-accent)]" aria-hidden="true" />
                  <span>Paramètres vitrine & logistique</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <label className="space-y-1 text-[var(--dropp-muted)]">
                    <span>Nom de la boutique</span>
                    <input
                      type="text"
                      value={shopNameInput}
                      onChange={(e) => setShopNameInput(e.target.value)}
                      className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-[var(--dropp-text)]"
                    />
                  </label>
                  <label className="space-y-1 text-[var(--dropp-muted)]">
                    <span>Horaires d’ouverture</span>
                    <input
                      type="text"
                      value={openingHoursInput}
                      onChange={(e) => setOpeningHoursInput(e.target.value)}
                      className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-[var(--dropp-text)]"
                    />
                  </label>
                </div>
                <textarea
                  rows={2}
                  value={shopBioInput}
                  onChange={(e) => setShopBioInput(e.target.value)}
                  placeholder="Bio commerciale (importations, spécialités, délais)"
                  className="w-full p-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                />
                <label className="block text-xs text-[var(--dropp-muted)] space-y-1">
                  <span>Agences partenaires (séparées par des virgules)</span>
                  <input
                    type="text"
                    value={partnerCarriersInput}
                    onChange={(e) => setPartnerCarriersInput(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-[var(--dropp-text)]"
                  />
                </label>
                <label className="inline-flex items-center gap-2 text-xs text-[var(--dropp-text)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={waybillPinRequired}
                    onChange={(e) => setWaybillPinRequired(e.target.checked)}
                    className="w-4 h-4 accent-[var(--dropp-accent)]"
                  />
                  <span>Exiger signature / PIN sur bordereau d’expédition</span>
                </label>

                <div className="space-y-2 pt-2 border-t border-[var(--dropp-border)]">
                  <div className="text-xs font-semibold text-[var(--dropp-text)]">
                    Entrepôts & Dépôts ({warehousesList.length})
                  </div>
                  {warehousesList.map((wh, idx) => (
                    <div key={idx} className="flex items-center justify-between text-xs p-2 rounded-lg bg-[var(--dropp-bg)] border border-[var(--dropp-border)]">
                      <span>{wh.name} · {wh.city} ({wh.address})</span>
                      <button
                        type="button"
                        aria-label={`Retirer entrepôt ${wh.name}`}
                        onClick={() => setWarehousesList((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-[#FCA5A5]"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={whName}
                      onChange={(e) => setWhName(e.target.value)}
                      placeholder="Nom dépôt"
                      className="min-h-[38px] px-2.5 rounded-lg bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                    />
                    <input
                      type="text"
                      value={whCity}
                      onChange={(e) => setWhCity(e.target.value)}
                      placeholder="Ville"
                      className="min-h-[38px] px-2.5 rounded-lg bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                    />
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={whAddress}
                        onChange={(e) => setWhAddress(e.target.value)}
                        placeholder="Adresse"
                        className="flex-1 min-w-0 min-h-[38px] px-2.5 rounded-lg bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!whName.trim() || !whAddress.trim()) return;
                          setWarehousesList((prev) => [
                            ...prev,
                            { name: whName.trim(), city: whCity.trim() || 'Douala', address: whAddress.trim() },
                          ]);
                          setWhName('');
                          setWhAddress('');
                        }}
                        aria-label="Ajouter entrepôt"
                        className="min-h-[38px] px-2.5 rounded-lg bg-[var(--dropp-surface-alt)] border border-[var(--dropp-border)] text-xs"
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={async () => {
                    setSettingsFeedback('');
                    const ok = await onUpdateShopSettings({
                      name: shopNameInput.trim() || undefined,
                      bio: shopBioInput.trim() || undefined,
                      openingHours: openingHoursInput.trim() || undefined,
                      warehouses: warehousesList,
                      partnerCarriers: partnerCarriersInput
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean),
                      waybillPinRequired,
                    });
                    setSettingsFeedback(ok ? 'Paramètres boutique enregistrés.' : 'Échec de mise à jour.');
                  }}
                  className="min-h-[42px] px-5 rounded-xl bg-[var(--dropp-cta-bg)] text-white text-xs font-bold"
                >
                  {t.actions.save}
                </button>
                {settingsFeedback && (
                  <p className="text-xs text-[var(--dropp-accent)]">{settingsFeedback}</p>
                )}
              </section>
            )}

            {onActivatePremium && (
              <section className="p-5 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-bold text-[var(--dropp-text)]">
                    <Crown className="w-4 h-4 text-[#F5A524]" aria-hidden="true" />
                    <span>DROPP Boutique Premium</span>
                  </div>
                  {myShop?.isPremium && (
                    <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-500 text-xs font-bold">
                      Actif ({myShop.premiumPlan || 'pro'})
                    </span>
                  )}
                </div>
                <p className="text-xs text-[var(--dropp-muted)]">
                  Retraits MoMo/OM à 0 FCFA, badge doré, boost algorithmique et alertes RFQ instantanées.
                </p>
                {paymentMode === 'sandbox' && (
                  <p className="text-[11px] font-semibold text-[#9A5B00] dark:text-[#FCD34D]">
                    {t.cart.testModeBanner}
                  </p>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'monthly' as const, label: 'Mensuel', priceLabel: '25 000 FCFA' },
                      { id: 'semiannual' as const, label: 'Semestriel (-20%)', priceLabel: '120 000 FCFA' },
                      { id: 'annual' as const, label: 'Annuel', priceLabel: '210 000 FCFA' },
                    ] as const
                  ).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setPremiumPlan(p.id)}
                      className={`p-3 rounded-xl border text-left text-xs ${
                        premiumPlan === p.id
                          ? 'border-[var(--dropp-accent)] bg-[var(--dropp-cta-bg)]/10 text-[var(--dropp-text)]'
                          : 'border-[var(--dropp-border)] bg-[var(--dropp-bg)] text-[var(--dropp-muted)]'
                      }`}
                    >
                      <div className="font-bold">{p.label}</div>
                      <div className="text-[var(--dropp-accent)] font-bold mt-0.5">{p.priceLabel}</div>
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2">
                  <select
                    value={premiumMethod}
                    onChange={(e) => setPremiumMethod(e.target.value as PaymentMethod)}
                    aria-label={t.cart.paymentMethodLabel}
                    className="min-h-[42px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                  >
                    <option value="mtn_momo">{t.cart.methodMtn}</option>
                    <option value="orange_money">{t.cart.methodOrange}</option>
                    <option value="wallet">{t.cart.methodWallet}</option>
                  </select>
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await onActivatePremium(premiumPlan, premiumMethod);
                      setPremiumMsg(ok ? 'Formule DROPP Premium activée !' : 'Activation refusée.');
                    }}
                    className="min-h-[42px] px-5 rounded-xl bg-[var(--dropp-cta-bg)] text-white text-xs font-bold"
                  >
                    Activer Premium
                  </button>
                </div>
                {premiumMsg && <p className="text-xs text-[var(--dropp-accent)]">{premiumMsg}</p>}
              </section>
            )}

            {onSubmitCertDossier && (
              <section className="p-5 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] space-y-3">
                <div className="text-sm font-bold text-[var(--dropp-text)]">
                  Certification RCCM / NIU & Niveau Grossiste
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                  <input
                    type="text"
                    value={rccmNumber}
                    onChange={(e) => setRccmNumber(e.target.value)}
                    placeholder="N° RCCM (ex. RC/DLA/2023/B/12)"
                    className="min-h-[40px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-[var(--dropp-text)]"
                  />
                  <input
                    type="text"
                    value={niuNumber}
                    onChange={(e) => setNiuNumber(e.target.value)}
                    placeholder="N° NIU (Contribuable)"
                    className="min-h-[40px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-[var(--dropp-text)]"
                  />
                  <select
                    value={requestedTier}
                    onChange={(e) =>
                      setRequestedTier(
                        e.target.value as 'standard' | 'or' | 'import_direct' | 'officiel'
                      )
                    }
                    aria-label="Niveau de certification souhaité"
                    className="min-h-[40px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-[var(--dropp-text)]"
                  >
                    <option value="or">Grossiste Certifié Or</option>
                    <option value="import_direct">Import Direct (Chine/Turquie)</option>
                    <option value="officiel">Distributeur Officiel</option>
                  </select>
                </div>
                <div className="flex flex-wrap gap-2 text-xs">
                  <label className="min-h-[38px] px-3 rounded-xl border border-[var(--dropp-border)] bg-[var(--dropp-bg)] inline-flex items-center gap-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5 text-[var(--dropp-accent)]" aria-hidden="true" />
                    <span>{rccmUrl ? 'RCCM joint' : 'Joindre RCCM'}</span>
                    <input
                      type="file"
                      accept="image/*,.pdf"
                      className="sr-only"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
                        const res = await uploadSignedMediaWithProgress(file, isPdf ? 'raw' : 'image', 'cert');
                        if (res.ok) setRccmUrl(res.url);
                      }}
                    />
                  </label>
                  <label className="min-h-[38px] px-3 rounded-xl border border-[var(--dropp-border)] bg-[var(--dropp-bg)] inline-flex items-center gap-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5 text-[var(--dropp-accent)]" aria-hidden="true" />
                    <span>{niuUrl ? 'NIU joint' : 'Joindre NIU'}</span>
                    <input
                      type="file"
                      accept="image/*,.pdf"
                      className="sr-only"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
                        const res = await uploadSignedMediaWithProgress(file, isPdf ? 'raw' : 'image', 'cert');
                        if (res.ok) setNiuUrl(res.url);
                      }}
                    />
                  </label>
                </div>
                <button
                  type="button"
                  disabled={!rccmNumber.trim() || !niuNumber.trim()}
                  onClick={async () => {
                    const ok = await onSubmitCertDossier({
                      rccmNumber: rccmNumber.trim(),
                      niuNumber: niuNumber.trim(),
                      rccmUrl: rccmUrl || undefined,
                      niuUrl: niuUrl || undefined,
                      requestedTier,
                      shopName: myShop?.name,
                    });
                    setCertMsg(ok ? 'Dossier de certification transmis à l’équipe DROPP.' : 'Échec d’envoi.');
                  }}
                  className="min-h-[40px] px-4 rounded-xl bg-[var(--dropp-cta-bg)] disabled:opacity-50 text-white text-xs font-bold"
                >
                  Soumettre dossier de certification
                </button>
                {certMsg && <p className="text-xs text-[var(--dropp-accent)]">{certMsg}</p>}
              </section>
            )}
          </div>
        )}

        {tab === 'kyc' && (
          <form
            onSubmit={handleKycSubmit}
            className="p-5 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] space-y-4"
          >
            <div>
              <h2 className="text-sm font-bold text-[var(--dropp-text)]">{t.vendor.kycTitle}</h2>
              <p className="text-xs text-[var(--dropp-muted)] mt-0.5">{t.vendor.kycDesc}</p>
            </div>

            {session?.vendorStatus === 'approved' && (
              <div className="p-3 rounded-xl bg-[var(--dropp-cta-bg)]/15 border border-[var(--dropp-accent)]/40 text-xs text-[var(--dropp-accent)] font-medium">
                {t.vendor.kycStatusApproved}
              </div>
            )}
            {isPending && (
              <div className="p-3 rounded-xl bg-[#F5A524]/15 border border-[#F5A524]/40 text-xs text-[#9A5B00] dark:text-[#FCD34D]">
                {t.vendor.kycStatusPending}
              </div>
            )}
            {myKyc?.status === 'rejected' && (
              <div className="p-3 rounded-xl bg-[#E5484D]/15 border border-[#E5484D]/40 text-xs text-[#FCA5A5]">
                {t.vendor.kycStatusRejected}
                {myKyc.rejectionReason ? ` (${myKyc.rejectionReason})` : ''}
              </div>
            )}

            {kycError && (
              <div className="p-3 rounded-xl bg-[#E5484D]/15 border border-[#E5484D]/40 text-xs text-[#B42328] dark:text-[#FCA5A5]">
                {kycError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="text-xs text-[var(--dropp-muted)] space-y-1">
                <span>{t.vendor.kycShopName}</span>
                <input
                  type="text"
                  required
                  disabled={!allowKycSubmit}
                  value={kycShopName}
                  onChange={(e) => setKycShopName(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-[var(--dropp-text)] disabled:opacity-50"
                />
              </label>
              <label className="text-xs text-[var(--dropp-muted)] space-y-1">
                <span>{t.vendor.kycCniNumber}</span>
                <input
                  type="text"
                  required
                  disabled={!allowKycSubmit}
                  value={kycCni}
                  onChange={(e) => setKycCni(e.target.value)}
                  placeholder="112849023"
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-[var(--dropp-text)] disabled:opacity-50"
                />
              </label>
              <label className="text-xs text-[var(--dropp-muted)] space-y-1">
                <span>{t.auth.cityLabel}</span>
                <select
                  disabled={!allowKycSubmit}
                  value={kycCity}
                  onChange={(e) => setKycCity(e.target.value as 'Douala' | 'Yaoundé')}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-[var(--dropp-text)] disabled:opacity-50"
                >
                  <option value="Douala">Douala</option>
                  <option value="Yaoundé">Yaoundé</option>
                </select>
              </label>
              <label className="text-xs text-[var(--dropp-muted)] space-y-1">
                <span>{t.cart.neighborhoodLabel}</span>
                <input
                  type="text"
                  required
                  disabled={!allowKycSubmit}
                  value={kycNeighborhood}
                  onChange={(e) => setKycNeighborhood(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-[var(--dropp-text)] disabled:opacity-50"
                />
              </label>
              <label className="text-xs text-[var(--dropp-muted)] space-y-1 sm:col-span-2">
                <span>Catégorie</span>
                <select
                  disabled={!allowKycSubmit}
                  value={kycCategory}
                  onChange={(e) => setKycCategory(e.target.value as MarketplaceCategory)}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-[var(--dropp-text)] disabled:opacity-50"
                >
                  <option value="Mode">Mode</option>
                  <option value="Électronique">Électronique</option>
                  <option value="Beauté">Beauté</option>
                  <option value="Alimentation">Alimentation</option>
                  <option value="Maison">Maison</option>
                  <option value="Autre">Autre</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              {(
                [
                  {
                    id: 'kyc-front',
                    field: 'front' as const,
                    label: t.vendor.kycFrontLabel,
                    url: cniFrontUrl,
                    fileName: frontFileName,
                  },
                  {
                    id: 'kyc-back',
                    field: 'back' as const,
                    label: t.vendor.kycBackLabel,
                    url: cniBackUrl,
                    fileName: backFileName,
                  },
                  {
                    id: 'kyc-selfie',
                    field: 'selfie' as const,
                    label: t.vendor.kycSelfieLabel,
                    url: selfieUrl,
                    fileName: selfieFileName,
                  },
                ] as const
              ).map((item) => (
                <div
                  key={item.id}
                  className="p-3.5 rounded-xl bg-[var(--dropp-bg)] border border-[var(--dropp-border)] space-y-2"
                >
                  <span className="font-semibold text-[var(--dropp-text)] block">{item.label}</span>
                  {item.url && (
                    <img
                      src={item.url}
                      alt={item.label}
                      referrerPolicy="no-referrer"
                      className="h-24 w-full object-cover rounded-lg border border-[var(--dropp-border)] bg-black"
                    />
                  )}
                  <label
                    htmlFor={item.id}
                    className={`min-h-[38px] px-3 rounded-lg border border-[var(--dropp-border-strong)] bg-[var(--dropp-surface-alt)] text-[var(--dropp-text)] font-semibold inline-flex items-center gap-1.5 ${
                      allowKycSubmit ? 'cursor-pointer hover:border-[var(--dropp-accent)]' : 'opacity-50 cursor-not-allowed'
                    }`}
                  >
                    <Upload className="w-3.5 h-3.5 text-[var(--dropp-accent)]" aria-hidden="true" />
                    <span>
                      {kycUploadingField === item.field
                        ? t.vendor.uploadingMedia
                        : t.vendor.chooseFileBtn}
                    </span>
                  </label>
                  <input
                    id={item.id}
                    type="file"
                    accept="image/*"
                    disabled={!allowKycSubmit}
                    onChange={(e) => handleKycPhotoUpload(item.field, e.target.files?.[0])}
                    className="sr-only"
                  />
                  <div className="text-[11px] text-[var(--dropp-muted)] break-all">
                    {item.fileName || (item.url ? t.vendor.uploadedCloudinary : t.vendor.noFileChosen)}
                  </div>
                </div>
              ))}
            </div>

            {allowKycSubmit && (
              <button
                type="submit"
                disabled={kycUploadingField !== null}
                className="w-full min-h-[44px] rounded-xl bg-[var(--dropp-cta-bg)] hover:bg-[var(--dropp-cta-hover)] disabled:opacity-50 text-white text-sm font-bold"
              >
                {t.vendor.kycSubmitBtn}
              </button>
            )}
          </form>
        )}
      </div>
    </div>
  );
};
