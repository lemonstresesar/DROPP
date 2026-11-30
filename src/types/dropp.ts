export type UserRole = 'visitor' | 'client' | 'vendor' | 'courier' | 'admin';

export type VendorStatus = 'none' | 'pending' | 'approved' | 'rejected' | 'suspended';

export type MarketplaceCategory =
  | 'Mode'
  | 'Électronique'
  | 'Beauté'
  | 'Alimentation'
  | 'Maison'
  | 'Autre';

export type LanguageCode = 'fr' | 'en';

export type NavTab = 'feed' | 'market' | 'messages' | 'profile';

export type AppRoute = 'feed' | 'market' | 'messages' | 'profile' | 'shop' | 'admin' | 'vendor' | 'courier';

export type FeedSubTab = 'following' | 'foryou';

export type MarketSortOption =
  | 'recommended'
  | 'price_asc'
  | 'price_desc'
  | 'rating_desc'
  | 'popular'
  | 'moq_asc';

export type OrderStatus =
  | 'awaiting_payment'
  | 'pending'
  | 'confirmed'
  | 'delivering'
  | 'delivered'
  | 'cancelled'
  | 'disputed';

export type PaymentMethod = 'wallet' | 'mtn_momo' | 'orange_money';

export type EscrowStatus = 'held' | 'released' | 'refunded' | 'disputed';

export type ShippingCarrierId =
  | 'coursier'
  | 'finexs'
  | 'danay'
  | 'touristique'
  | 'retrait_depot';

export interface PriceTier {
  minQty: number;
  maxQty: number | null;
  unitPriceFcfa: number;
}

export interface ProductVariant {
  id: string;
  label: string;
  colorHex?: string;
  colorName?: string;
  size?: string;
  stock?: number;
  priceDeltaFcfa: number;
}

export interface ProductReview {
  reviewId: string;
  postId: string;
  authorId: string;
  authorName: string;
  rating: number;
  comment: string;
  qualityScore?: number;
  sizingScore?: number;
  marginScore?: number;
  speedScore?: number;
  packagingScore?: number;
  photoUrls?: string[];
  isAnonymous?: boolean;
  isVerifiedPurchase?: boolean;
  createdAt: string;
  isDemo?: boolean;
}

export interface ShopWarehouse {
  name: string;
  city: string;
  address: string;
}

export type DeliveryLocationType = 'relais' | 'agence';

export interface DeliveryLocation {
  locationId: string;
  name: string;
  city: 'Douala' | 'Yaoundé' | 'Bafoussam' | 'Garoua' | 'Bamenda';
  neighborhood: string;
  landmark: string;
  lat?: number;
  lng?: number;
  type: DeliveryLocationType;
  carrierIds?: ShippingCarrierId[];
  active: boolean;
  createdAt?: string;
}

export interface ShopProfile {
  shopId: string;
  ownerId: string;
  name: string;
  handle: string;
  city: 'Douala' | 'Yaoundé';
  neighborhood: string;
  category: MarketplaceCategory;
  isCertified: boolean;
  isPremium: boolean;
  premiumPlan?: 'monthly' | 'semiannual' | 'annual';
  premiumUntil?: string;
  certTier?: 'standard' | 'or' | 'import_direct' | 'officiel';
  vendorStatus: VendorStatus;
  memberSinceYear?: number;
  rating: number;
  salesCount: number;
  responseRate: number;
  followersCount: number;
  followingCount: number;
  likesCount: number;
  avatarUrl: string;
  bio: string;
  hasActiveStory?: boolean;
  storyPreviewText?: string;
  storyMediaUrl?: string;
  storyExpiresAt?: string;
  storyLinkedPostId?: string;
  isOnline?: boolean;
  openingHours?: string;
  pinnedPostId?: string;
  warehouses?: ShopWarehouse[];
  partnerCarriers?: string[];
  waybillPinRequired?: boolean;
  shopLat?: number;
  shopLng?: number;
  gpsUpdatedAt?: string;
  rccmNumber?: string;
  niuNumber?: string;
  beacCeilingFcfa?: number;
  complianceNote?: string;
  isDemo?: boolean;
}

export interface FeedPost {
  postId: string;
  shopId: string;
  ownerId: string;
  shopName: string;
  shopHandle: string;
  shopAvatarUrl: string;
  shopCertified: boolean;
  city: 'Douala' | 'Yaoundé';
  neighborhood: string;
  title: string;
  description: string;
  category: MarketplaceCategory;
  mediaType: 'video' | 'carousel';
  videoUrl: string;
  posterUrl: string;
  galleryUrls?: string[];
  priceFcfa: number;
  promoPercent?: number;
  promoExpiresAt?: string;
  moq: number;
  samplePriceFcfa?: number;
  hasSample?: boolean;
  isAvailable?: boolean;
  isContainerArrival?: boolean;
  containerRef?: string;
  arrivalWindow?: string;
  tiers: PriceTier[];
  variants: ProductVariant[];
  specs: Array<{ label: string; value: string }>;
  likesCount: number;
  commentsCount: number;
  bookmarksCount: number;
  sharesCount: number;
  viewsCount?: number;
  salesCount?: number;
  rating: number;
  status: 'published' | 'pending' | 'rejected' | 'archived';
  moderationTags?: string[];
  rejectionReason?: string;
  archivedAt?: string;
  deletedAt?: string;
  tombstoneUntil?: string;
  createdAt: string;
  isDemo?: boolean;
}

export interface PostComment {
  commentId: string;
  postId: string;
  authorId: string;
  authorName: string;
  authorRole?: 'client' | 'vendor' | 'admin' | 'courier';
  parentId?: string;
  isVerifiedPurchase?: boolean;
  likesCount?: number;
  likedByUserIds?: string[];
  mentions?: string[];
  text: string;
  createdAt: string;
  deliveryStatus?: 'pending' | 'sent' | 'failed';
  isDemo?: boolean;
}

export interface DirectoryEntry {
  uid: string;
  handle: string;
  displayName: string;
  kind: 'shop' | 'user';
  isCertified: boolean;
  shopId?: string;
}

export interface DeliveryHub {
  id: string;
  label: string;
  city: 'Douala' | 'Yaoundé' | 'Bafoussam';
  neighborhood: string;
  details: string;
  isDefault: boolean;
}

export interface SavedMoMoAccount {
  id: string;
  provider: 'mtn_momo' | 'orange_money';
  phone: string;
  holderName: string;
  verified?: boolean;
}

export interface UserSession {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  vendorStatus: VendorStatus;
  isCertified: boolean;
  city: string;
  neighborhood: string;
  shopId?: string;
  walletBalanceFcfa: number;
  pendingEscrowFcfa: number;
  referralBonusEarnedFcfa?: number;
  referredByCode?: string;
  hasCompletedFirstOrder?: boolean;
  referralCode: string;
  referrals?: Array<{
    uid: string;
    displayName: string;
    hasCompletedFirstOrder: boolean;
    bonusFcfa: number;
    status: 'pending' | 'rewarded';
  }>;
  avatarUrl?: string;
  bio?: string;
  hasEscrowPin?: boolean;
  deliveryHubs?: DeliveryHub[];
  savedMoMoAccounts?: SavedMoMoAccount[];
  emailVerified: boolean;
  disabled?: boolean;
}

export interface AdminUserRecord {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  vendorStatus: VendorStatus;
  isCertified: boolean;
  disabled: boolean;
  emailVerified: boolean;
  city: string;
  neighborhood: string;
  shopId?: string;
  walletBalanceFcfa: number;
  pendingEscrowFcfa: number;
  beacCeilingFcfa?: number;
  auditNote?: string;
  createdAt?: string;
}

export interface QueuedAction {
  id: string;
  type: 'like_toggle' | 'comment_create' | 'bookmark_toggle' | 'follow_toggle';
  targetId: string;
  payload: Record<string, unknown>;
  status: 'pending' | 'sent' | 'failed';
  attempts: number;
  createdAt: number;
}

export interface LocalCartPreviewItem {
  postId: string;
  shopId: string;
  shopName: string;
  shopCity?: 'Douala' | 'Yaoundé';
  title: string;
  variantId: string;
  variantLabel: string;
  qty: number;
  moq?: number;
  isSample?: boolean;
  unitPriceFcfa: number;
  posterUrl: string;
  acceptedOfferId?: string;
  conversationId?: string;
  rfqId?: string;
}

export interface VendorCartGroup {
  shopId: string;
  shopName: string;
  shopCity: string;
  items: LocalCartPreviewItem[];
  subtotalFcfa: number;
  shippingFeeFcfa: number;
  carrierId?: ShippingCarrierId;
  totalFcfa: number;
}

export interface OrderRecord {
  orderId: string;
  globalOrderId: string;
  buyerId: string;
  buyerName: string;
  shopId: string;
  shopName: string;
  vendorOwnerId?: string;
  items: LocalCartPreviewItem[];
  subtotalFcfa: number;
  shippingFeeFcfa: number;
  referralDiscountFcfa?: number;
  totalFcfa: number;
  commissionRatePercent?: number;
  commissionFcfa?: number;
  netVendorFcfa?: number;
  paymentMethod: PaymentMethod;
  isSimulatedPayment?: boolean;
  paymentProviderRef?: string;
  escrowStatus: EscrowStatus;
  status: OrderStatus;
  deliveryCity: string;
  deliveryNeighborhood: string;
  deliveryPhone: string;
  deliveryLocationId?: string;
  deliveryLocationName?: string;
  deliveryLocationType?: DeliveryLocationType;
  deliveryMode?: 'pickup' | 'intra_city' | 'inter_city';
  carrierName?: string;
  courierId?: string;
  courierName?: string;
  courierPhone?: string;
  courierFeeFcfa?: number;
  deliveryProofCode?: string;
  sealCode?: string;
  waybillNumber?: string;
  waybillPhotoUrl?: string;
  createdAt: string;
  confirmedAt?: string;
  shippedAt?: string;
  arrivedAtAgencyAt?: string;
  proofValidatedAt?: string;
  buyerReceivedAt?: string;
  deliveredAt?: string;
  escrowReleasedAt?: string;
  rated?: boolean;
  disputeId?: string;
  idempotencyKey?: string;
}

export interface WalletTransaction {
  txId: string;
  userId: string;
  type: 'deposit' | 'withdrawal' | 'escrow_hold' | 'escrow_release' | 'refund' | 'referral_bonus';
  amountFcfa: number;
  methodLabel: string;
  referenceId?: string;
  status: 'completed' | 'failed';
  isSimulated?: boolean;
  createdAt: string;
}

export interface WithdrawalRequestRecord {
  requestId: string;
  userId: string;
  userName: string;
  userEmail: string;
  amountFcfa: number;
  feeFcfa?: number;
  netFcfa?: number;
  method: 'mtn_momo' | 'orange_money';
  phone: string;
  status: 'pending' | 'approved' | 'rejected';
  note?: string;
  createdAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
}

export interface PlatformAnnouncement {
  title: string;
  message: string;
  active: boolean;
  updatedAt?: string;
}

export interface PlatformSettings {
  commissionPercent: number;
  certifiedCommissionPercent?: number;
  premiumCommissionPercent?: number;
  officialCommissionPercent?: number;
  autoEscrowHours?: number;
  kycCeilingStandardFcfa?: number;
  kycCeilingVerifiedFcfa?: number;
  enabledCategories: MarketplaceCategory[];
  announcement?: PlatformAnnouncement | null;
  updatedAt?: string;
  updatedBy?: string;
}

export interface AuditLogEntry {
  logId: string;
  actorId: string;
  actorName: string;
  action: string;
  targetType: 'user' | 'shop' | 'kyc' | 'post' | 'dispute' | 'withdrawal' | 'settings' | 'container' | 'location';
  targetId: string;
  details: string;
  createdAt: string;
}

export interface DealOfferCard {
  offerId: string;
  postId?: string;
  productTitle: string;
  shopId: string;
  shopName: string;
  qty: number;
  unitPriceFcfa: number;
  shippingFeeFcfa: number;
  note: string;
  proformaRef?: string;
  expiresAt?: string;
  isCounterOffer?: boolean;
  status: 'pending' | 'accepted' | 'declined';
}

export interface ChatMessage {
  messageId: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  kind: 'text' | 'image' | 'video' | 'file' | 'location' | 'offer' | 'audio';
  text: string;
  mediaUrl?: string;
  fileName?: string;
  locationLabel?: string;
  audioDurationSec?: number;
  offer?: DealOfferCard;
  createdAt: string;
}

export interface Conversation {
  conversationId: string;
  buyerId: string;
  buyerName: string;
  shopId: string;
  shopName: string;
  vendorOwnerId?: string;
  shopAvatarUrl: string;
  shopCertified: boolean;
  shopOnline: boolean;
  unreadCount: number;
  lastMessageText: string;
  updatedAt: string;
  messages: ChatMessage[];
}

export interface RfqOffer {
  offerId: string;
  rfqId: string;
  shopId: string;
  shopName: string;
  vendorOwnerId?: string;
  shopCertified: boolean;
  unitPriceFcfa: number;
  deliveryDays: number;
  message: string;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: string;
}

export interface RfqRequest {
  rfqId: string;
  buyerId: string;
  buyerName: string;
  title: string;
  description: string;
  category: MarketplaceCategory;
  quantity: number;
  budgetFcfa: number;
  deadlineDays: number;
  city: string;
  photoUrl?: string;
  photoUrls?: string[];
  isMixedLot?: boolean;
  supplySource?: 'local_48h' | 'import_container';
  status: 'open' | 'awarded' | 'closed';
  offers: RfqOffer[];
  createdAt: string;
}

export interface VendorKycApplication {
  applicationId: string;
  userId: string;
  applicantName: string;
  shopName: string;
  city: 'Douala' | 'Yaoundé';
  neighborhood: string;
  category: MarketplaceCategory;
  cniNumber: string;
  cniFrontUrl: string;
  cniBackUrl: string;
  selfieUrl: string;
  rccmNumber?: string;
  niuNumber?: string;
  rccmUrl?: string;
  niuUrl?: string;
  requestedTier?: 'standard' | 'or' | 'import_direct' | 'officiel';
  auditStatus?: 'none' | 'field_audit_scheduled' | 'field_audit_passed';
  beacCeilingFcfa?: number;
  status: 'pending' | 'approved' | 'rejected';
  rejectionReason?: string;
  submittedAt: string;
}

export interface DisputeRecord {
  disputeId: string;
  orderId: string;
  buyerId: string;
  buyerName: string;
  shopId: string;
  shopName: string;
  vendorOwnerId?: string;
  category?: 'damaged' | 'missing_qty' | 'counterfeit' | 'not_delivered' | 'other';
  reason: string;
  evidenceUrls?: string[];
  desiredResolution?: 'full_refund' | 'partial_refund' | 'replacement';
  amountHeldFcfa: number;
  buyerRefundFcfa?: number;
  vendorReleaseFcfa?: number;
  splitBuyerPercent?: number;
  status: 'open' | 'resolved_buyer' | 'resolved_vendor' | 'resolved_partial';
  resolutionNote?: string;
  createdAt: string;
}

export interface VendorPromo {
  promoId: string;
  shopId: string;
  ownerId: string;
  title: string;
  discountType: 'percent' | 'fixed' | 'free_carton';
  discountValue: number;
  targetScope: 'all' | 'selected';
  targetPostIds?: string[];
  expiresAt: string;
  active: boolean;
  createdAt: string;
}

export interface ContainerArrival {
  arrivalId: string;
  containerCode: string;
  port: 'Port de Douala (PAD)' | 'Port de Kribi (PAK)';
  vesselName: string;
  blNumber: string;
  guceRef?: string;
  shopId: string;
  shopName: string;
  category: MarketplaceCategory;
  etaDate: string;
  demurrageRisk: 'low' | 'medium' | 'high';
  status: 'en_mer' | 'dechargement' | 'dedouane' | 'entrepot';
  linkedPostIds?: string[];
  createdAt: string;
}

export interface NotificationPrefs {
  orders: boolean;
  messages: boolean;
  following: boolean;
  promos: boolean;
}

export interface AppNotification {
  notifId: string;
  userId?: string;
  category: keyof NotificationPrefs;
  title: string;
  body: string;
  linkRoute?: AppRoute;
  targetId?: string;
  read: boolean;
  createdAt: string;
}
