import {
  DEMO_COMMENTS_BY_POST,
  DEMO_POSTS,
  DEMO_REVIEWS_BY_POST,
  DEMO_SHOPS,
  IMG_KARITE,
} from '../data/demoData';
import type {
  AdminUserRecord,
  AppNotification,
  AuditLogEntry,
  ContainerArrival,
  Conversation,
  DeliveryHub,
  DeliveryLocation,
  DisputeRecord,
  FeedPost,
  OrderRecord,
  PlatformSettings,
  PostComment,
  ProductReview,
  RfqRequest,
  SavedMoMoAccount,
  ShopProfile,
  VendorKycApplication,
  VendorPromo,
  WalletTransaction,
  WithdrawalRequestRecord,
} from '../types/dropp';

export const DEMO_PASSWORD = 'demo1234';

export interface DemoAccountSpec {
  uid: string;
  email: string;
  displayName: string;
  role: 'client' | 'vendor' | 'admin' | 'courier';
  vendorStatus: 'none' | 'pending' | 'approved' | 'rejected' | 'suspended';
  isCertified: boolean;
  city: string;
  neighborhood: string;
  shopId?: string;
  walletBalanceFcfa: number;
  pendingEscrowFcfa: number;
  referralCode: string;
  summaryFr: string;
  summaryEn: string;
}

export const DEMO_ACCOUNTS: DemoAccountSpec[] = [
  {
    uid: 'client',
    email: 'client@dropp.test',
    displayName: 'Client Démo Douala',
    role: 'client',
    vendorStatus: 'none',
    isCertified: false,
    city: 'Douala',
    neighborhood: 'Bonamoussadi',
    walletBalanceFcfa: 100000,
    pendingEscrowFcfa: 0,
    referralCode: 'DROPP-CL2026',
    summaryFr: 'Acheteur · 100 000 FCFA, commandes, devis RFQ, chat',
    summaryEn: 'Buyer · 100,000 FCFA, orders, RFQs, chat',
  },
  {
    uid: 'vendeur1',
    email: 'vendeur1@dropp.test',
    displayName: 'Maison Akwa Wax',
    role: 'vendor',
    vendorStatus: 'approved',
    isCertified: true,
    city: 'Douala',
    neighborhood: 'Akwa',
    shopId: 'shop-akwa-mode',
    walletBalanceFcfa: 45000,
    pendingEscrowFcfa: 50500,
    referralCode: 'DROPP-AKWA1',
    summaryFr: 'Vendeur certifié · Maison Akwa Wax (Mode, Douala)',
    summaryEn: 'Certified seller · Maison Akwa Wax (Fashion, Douala)',
  },
  {
    uid: 'vendeur2',
    email: 'vendeur2@dropp.test',
    displayName: 'Bastos Tech Grossiste',
    role: 'vendor',
    vendorStatus: 'approved',
    isCertified: false,
    city: 'Yaoundé',
    neighborhood: 'Bastos',
    shopId: 'shop-bastos-tech',
    walletBalanceFcfa: 18000,
    pendingEscrowFcfa: 40500,
    referralCode: 'DROPP-BAST2',
    summaryFr: 'Vendeur standard · Bastos Tech (modération requise)',
    summaryEn: 'Standard seller · Bastos Tech (post moderation required)',
  },
  {
    uid: 'vendeur3',
    email: 'vendeur3@dropp.test',
    displayName: 'Karité Lab Cameroun',
    role: 'vendor',
    vendorStatus: 'pending',
    isCertified: false,
    city: 'Yaoundé',
    neighborhood: 'Biyem-Assi',
    shopId: 'shop-bonapriso-bio',
    walletBalanceFcfa: 0,
    pendingEscrowFcfa: 0,
    referralCode: 'DROPP-KARI3',
    summaryFr: 'Vendeur en attente KYC · Karité Lab Cameroun',
    summaryEn: 'Pending KYC seller · Karité Lab Cameroun',
  },
  {
    uid: 'admin',
    email: 'admin@dropp.test',
    displayName: 'Super Admin DROPP',
    role: 'admin',
    vendorStatus: 'none',
    isCertified: true,
    city: 'Douala',
    neighborhood: 'Bonanjo',
    walletBalanceFcfa: 0,
    pendingEscrowFcfa: 0,
    referralCode: 'DROPP-ADM01',
    summaryFr: 'Super Admin · Console KYC, litiges, modération, retraits',
    summaryEn: 'Super Admin · Console for KYC, disputes, moderation, payouts',
  },
  {
    uid: 'livreur',
    email: 'livreur@dropp.test',
    displayName: 'Moussa Coursier Express',
    role: 'courier',
    vendorStatus: 'none',
    isCertified: true,
    city: 'Douala',
    neighborhood: 'Akwa',
    walletBalanceFcfa: 12500,
    pendingEscrowFcfa: 0,
    referralCode: 'DROPP-LIV01',
    summaryFr: 'Livreur · Courses dispo, remise par code PIN, gains',
    summaryEn: 'Courier · Open runs, buyer PIN handoff, payouts',
  },
];

export interface DemoUserRecord extends AdminUserRecord {
  referralCode: string;
  referredByCode?: string;
  hasCompletedFirstOrder?: boolean;
  avatarUrl?: string;
  bio?: string;
  hasEscrowPin?: boolean;
  deliveryHubs?: DeliveryHub[];
  savedMoMoAccounts?: SavedMoMoAccount[];
}

export interface DemoWalletRecord {
  userId: string;
  availableFcfa: number;
  pendingFcfa: number;
  referralFcfa: number;
}

export interface DemoDatabase {
  version: number;
  users: Record<string, DemoUserRecord>;
  wallets: Record<string, DemoWalletRecord>;
  escrowPins: Record<string, string>;
  shops: ShopProfile[];
  posts: FeedPost[];
  orders: OrderRecord[];
  disputes: DisputeRecord[];
  kycApplications: VendorKycApplication[];
  rfqs: RfqRequest[];
  conversations: Conversation[];
  withdrawalRequests: WithdrawalRequestRecord[];
  walletTransactions: WalletTransaction[];
  notifications: AppNotification[];
  auditLogs: AuditLogEntry[];
  promos: VendorPromo[];
  containerArrivals: ContainerArrival[];
  deliveryLocations: DeliveryLocation[];
  platformSettings: PlatformSettings;
  commentsByPost: Record<string, PostComment[]>;
  reviewsByPost: Record<string, ProductReview[]>;
  likesByUser: Record<string, string[]>;
  bookmarksByUser: Record<string, string[]>;
  followingByUser: Record<string, string[]>;
  idempotencyKeys: string[];
}

function cloneDeep<T>(val: T): T {
  return JSON.parse(JSON.stringify(val)) as T;
}

export function createInitialDemoDb(nowMs: number = Date.now()): DemoDatabase {
  const isoNow = new Date(nowMs).toISOString();
  const isoMinusMinutes = (m: number) => new Date(nowMs - m * 60_000).toISOString();
  const storyExpiresAt = new Date(nowMs + 20 * 3600_000).toISOString();

  const users: Record<string, DemoUserRecord> = {};
  const wallets: Record<string, DemoWalletRecord> = {};

  for (const acc of DEMO_ACCOUNTS) {
    users[acc.uid] = {
      uid: acc.uid,
      email: acc.email,
      displayName: acc.displayName,
      role: acc.role,
      vendorStatus: acc.vendorStatus,
      isCertified: acc.isCertified,
      disabled: false,
      emailVerified: true,
      city: acc.city,
      neighborhood: acc.neighborhood,
      ...(acc.shopId ? { shopId: acc.shopId } : {}),
      walletBalanceFcfa: acc.walletBalanceFcfa,
      pendingEscrowFcfa: acc.pendingEscrowFcfa,
      referralCode: acc.referralCode,
      hasEscrowPin: false,
      createdAt: isoMinusMinutes(240),
    };

    wallets[acc.uid] = {
      userId: acc.uid,
      availableFcfa: acc.walletBalanceFcfa,
      pendingFcfa: acc.pendingEscrowFcfa,
      referralFcfa: 0,
    };
  }

  const shops: ShopProfile[] = cloneDeep(DEMO_SHOPS).map((shop) => ({
    ...shop,
    ...(shop.hasActiveStory ? { storyExpiresAt } : {}),
  }));

  const posts: FeedPost[] = cloneDeep(DEMO_POSTS).map((post, idx) => ({
    ...post,
    isAvailable: post.isAvailable !== false,
    viewsCount: post.viewsCount ?? 0,
    salesCount: post.salesCount ?? 0,
    createdAt: isoMinusMinutes((idx + 1) * 45),
  }));

  const commentsByPost: Record<string, PostComment[]> = cloneDeep(DEMO_COMMENTS_BY_POST);
  for (const list of Object.values(commentsByPost)) {
    for (const c of list) {
      c.createdAt = isoMinusMinutes(90);
    }
  }

  const reviewsByPost: Record<string, ProductReview[]> = cloneDeep(DEMO_REVIEWS_BY_POST);
  for (const list of Object.values(reviewsByPost)) {
    for (const r of list) {
      r.createdAt = isoMinusMinutes(120);
    }
  }

  const orders: OrderRecord[] = [
    {
      orderId: 'CMD-SEED-01',
      globalOrderId: 'GLB-SEED-01',
      buyerId: 'client',
      buyerName: 'Client Démo Douala',
      shopId: 'shop-akwa-mode',
      shopName: 'Maison Akwa Wax',
      vendorOwnerId: 'vendeur1',
      items: [
        {
          postId: 'post-01',
          shopId: 'shop-akwa-mode',
          shopName: 'Maison Akwa Wax',
          shopCity: 'Douala',
          title: 'Ensemble Blazer & Jupe Wax Royal Douala',
          variantId: 'v1',
          variantLabel: 'Indigo & Terracotta · M',
          qty: 2,
          unitPriceFcfa: 24500,
          posterUrl: DEMO_POSTS[0].posterUrl,
        },
      ],
      subtotalFcfa: 49000,
      shippingFeeFcfa: 1500,
      totalFcfa: 50500,
      paymentMethod: 'wallet',
      isSimulatedPayment: true,
      escrowStatus: 'held',
      status: 'delivering',
      deliveryMode: 'intra_city',
      deliveryProofCode: '4821',
      courierId: 'livreur',
      courierName: 'Moussa Coursier Express',
      courierPhone: '699112233',
      courierFeeFcfa: 1500,
      deliveryCity: 'Douala',
      deliveryNeighborhood: 'Bonamoussadi',
      deliveryPhone: '677001122',
      createdAt: isoMinusMinutes(180),
      confirmedAt: isoMinusMinutes(150),
      shippedAt: isoMinusMinutes(120),
    },
    {
      orderId: 'CMD-SEED-02',
      globalOrderId: 'GLB-SEED-02',
      buyerId: 'client',
      buyerName: 'Client Démo Douala',
      shopId: 'shop-bastos-tech',
      shopName: 'Bastos Tech Grossiste',
      vendorOwnerId: 'vendeur2',
      items: [
        {
          postId: 'post-02',
          shopId: 'shop-bastos-tech',
          shopName: 'Bastos Tech Grossiste',
          shopCity: 'Yaoundé',
          title: 'Pack Écouteurs ANC + Montre AMOLED Pro',
          variantId: 'v1',
          variantLabel: 'Noir Mat (Pack complet)',
          qty: 2,
          unitPriceFcfa: 18500,
          posterUrl: DEMO_POSTS[1].posterUrl,
        },
      ],
      subtotalFcfa: 37000,
      shippingFeeFcfa: 3500,
      totalFcfa: 40500,
      paymentMethod: 'mtn_momo',
      isSimulatedPayment: true,
      escrowStatus: 'disputed',
      status: 'disputed',
      deliveryMode: 'inter_city',
      disputeId: 'LIT-SEED-01',
      deliveryCity: 'Douala',
      deliveryNeighborhood: 'Akwa',
      deliveryPhone: '677001122',
      createdAt: isoMinusMinutes(300),
      deliveredAt: isoMinusMinutes(180),
    },
    {
      orderId: 'CMD-SEED-03',
      globalOrderId: 'GLB-SEED-03',
      buyerId: 'client',
      buyerName: 'Client Démo Douala',
      shopId: 'shop-ndokoti-energie',
      shopName: 'Ndokoti Énergie & Solaire',
      items: [
        {
          postId: 'post-04',
          shopId: 'shop-ndokoti-energie',
          shopName: 'Ndokoti Énergie & Solaire',
          shopCity: 'Douala',
          title: 'Kit Solaire Hybride 300W + Batterie Lithium',
          variantId: 'v1',
          variantLabel: 'Pack 300W Standard',
          qty: 1,
          unitPriceFcfa: 45000,
          posterUrl: DEMO_POSTS[3].posterUrl,
        },
      ],
      subtotalFcfa: 45000,
      shippingFeeFcfa: 2000,
      totalFcfa: 47000,
      paymentMethod: 'mtn_momo',
      isSimulatedPayment: true,
      escrowStatus: 'held',
      status: 'confirmed',
      deliveryMode: 'intra_city',
      deliveryProofCode: '7392',
      deliveryCity: 'Douala',
      deliveryNeighborhood: 'Ndokoti',
      deliveryPhone: '677001122',
      createdAt: isoMinusMinutes(95),
      confirmedAt: isoMinusMinutes(70),
    },
    {
      orderId: 'CMD-SEED-04',
      globalOrderId: 'GLB-SEED-04',
      buyerId: 'client',
      buyerName: 'Client Démo Douala',
      shopId: 'shop-ouest-terroir',
      shopName: 'Ouest Terroir Café & Épices',
      items: [
        {
          postId: 'post-05',
          shopId: 'shop-ouest-terroir',
          shopName: 'Ouest Terroir Café & Épices',
          shopCity: 'Douala',
          title: 'Café Arabica Moulu & Poivre Blanc de Penja',
          variantId: 'v1',
          variantLabel: 'Carton 10 sachets',
          qty: 1,
          unitPriceFcfa: 32000,
          posterUrl: DEMO_POSTS[4].posterUrl,
        },
      ],
      subtotalFcfa: 32000,
      shippingFeeFcfa: 2500,
      totalFcfa: 34500,
      paymentMethod: 'wallet',
      isSimulatedPayment: true,
      escrowStatus: 'released',
      status: 'delivered',
      deliveryMode: 'inter_city',
      carrierName: 'Finexs',
      waybillNumber: 'FIN-2026-8841',
      courierId: 'livreur',
      courierName: 'Moussa Coursier Express',
      courierPhone: '699112233',
      courierFeeFcfa: 2500,
      deliveryCity: 'Douala',
      deliveryNeighborhood: 'Akwa',
      deliveryPhone: '677001122',
      createdAt: isoMinusMinutes(640),
      confirmedAt: isoMinusMinutes(600),
      shippedAt: isoMinusMinutes(520),
      arrivedAtAgencyAt: isoMinusMinutes(410),
      deliveredAt: isoMinusMinutes(380),
      escrowReleasedAt: isoMinusMinutes(360),
    },
  ];

  const disputes: DisputeRecord[] = [
    {
      disputeId: 'LIT-SEED-01',
      orderId: 'CMD-SEED-02',
      buyerId: 'client',
      buyerName: 'Client Démo Douala',
      shopId: 'shop-bastos-tech',
      shopName: 'Bastos Tech Grossiste',
      vendorOwnerId: 'vendeur2',
      reason: 'Boîtier de charge reçu avec fissure visible à l’ouverture.',
      amountHeldFcfa: 40500,
      status: 'open',
      createdAt: isoMinusMinutes(140),
    },
  ];

  const kycApplications: VendorKycApplication[] = [
    {
      applicationId: 'KYC-SEED-01',
      userId: 'vendeur3',
      applicantName: 'Karité Lab Cameroun',
      shopName: 'Karité Lab Cameroun',
      city: 'Yaoundé',
      neighborhood: 'Biyem-Assi',
      category: 'Beauté',
      cniNumber: 'CE-2026-994182',
      cniFrontUrl: IMG_KARITE,
      cniBackUrl: IMG_KARITE,
      selfieUrl: IMG_KARITE,
      status: 'pending',
      submittedAt: isoMinusMinutes(200),
    },
  ];

  const rfqs: RfqRequest[] = [
    {
      rfqId: 'RFQ-SEED-01',
      buyerId: 'client',
      buyerName: 'Client Démo Douala',
      title: 'Lot 30 tenues Wax corporate Douala',
      description: 'Recherche 30 ensembles blazer + pantalon/jupe Wax livraison Akwa sous 5 jours.',
      category: 'Mode',
      quantity: 30,
      budgetFcfa: 600000,
      deadlineDays: 5,
      city: 'Douala',
      status: 'open',
      createdAt: isoMinusMinutes(210),
      offers: [
        {
          offerId: 'OFFER-SEED-01',
          rfqId: 'RFQ-SEED-01',
          shopId: 'shop-akwa-mode',
          shopName: 'Maison Akwa Wax',
          vendorOwnerId: 'vendeur1',
          shopCertified: true,
          unitPriceFcfa: 19500,
          deliveryDays: 4,
          message: 'Stock disponible immédiatement à notre atelier d’Akwa.',
          status: 'pending',
          createdAt: isoMinusMinutes(170),
        },
      ],
    },
  ];

  const conversations: Conversation[] = [
    {
      conversationId: 'CONV-SEED-01',
      buyerId: 'client',
      buyerName: 'Client Démo Douala',
      shopId: 'shop-akwa-mode',
      shopName: 'Maison Akwa Wax',
      vendorOwnerId: 'vendeur1',
      shopAvatarUrl: DEMO_SHOPS[0].avatarUrl,
      shopCertified: true,
      shopOnline: true,
      unreadCount: 0,
      lastMessageText: 'Bonjour ! Oui, stock complet à Akwa. Négociable dès 15 pièces.',
      updatedAt: isoMinusMinutes(60),
      messages: [
        {
          messageId: 'MSG-SEED-01',
          conversationId: 'CONV-SEED-01',
          senderId: 'client',
          senderName: 'Client Démo Douala',
          kind: 'text',
          text: 'Bonjour Maison Akwa Wax, avez-vous les tailles M et L en stock ?',
          createdAt: isoMinusMinutes(80),
        },
        {
          messageId: 'MSG-SEED-02',
          conversationId: 'CONV-SEED-01',
          senderId: 'vendeur1',
          senderName: 'Maison Akwa Wax',
          kind: 'text',
          text: 'Bonjour ! Oui, stock complet à Akwa. Négociable dès 15 pièces.',
          createdAt: isoMinusMinutes(60),
        },
      ],
    },
  ];

  const withdrawalRequests: WithdrawalRequestRecord[] = [
    {
      requestId: 'WDR-SEED-01',
      userId: 'vendeur1',
      userName: 'Maison Akwa Wax',
      userEmail: 'vendeur1@dropp.test',
      amountFcfa: 15000,
      method: 'mtn_momo',
      phone: '677889900',
      status: 'pending',
      createdAt: isoMinusMinutes(110),
    },
  ];

  const auditLogs: AuditLogEntry[] = [
    {
      logId: 'LOG-SEED-01',
      actorId: 'admin',
      actorName: 'Super Admin DROPP',
      action: 'Initialisation environnement DROPP',
      targetType: 'settings',
      targetId: 'settings',
      details: 'Commission 5% · Catégories B2B activées',
      createdAt: isoMinusMinutes(240),
    },
  ];

  const platformSettings: PlatformSettings = {
    commissionPercent: 5,
    certifiedCommissionPercent: 3.5,
    premiumCommissionPercent: 2,
    officialCommissionPercent: 0,
    autoEscrowHours: 48,
    kycCeilingStandardFcfa: 2000000,
    kycCeilingVerifiedFcfa: 10000000,
    enabledCategories: ['Mode', 'Électronique', 'Beauté', 'Alimentation', 'Maison', 'Autre'],
    announcement: {
      title: 'Livraison inter-villes Douala ↔ Yaoundé',
      message: 'Frais offerts dès 150 000 FCFA par boutique et paiement protégé par séquestre DROPP.',
      active: true,
      updatedAt: isoNow,
    },
    updatedAt: isoNow,
    updatedBy: 'Super Admin DROPP',
  };

  return {
    version: 1,
    users,
    wallets,
    escrowPins: {},
    shops,
    posts,
    orders,
    disputes,
    kycApplications,
    rfqs,
    conversations,
    withdrawalRequests,
    walletTransactions: [],
    notifications: [],
    auditLogs,
    promos: [],
    containerArrivals: [],
    deliveryLocations: [],
    platformSettings,
    commentsByPost,
    reviewsByPost,
    likesByUser: {},
    bookmarksByUser: {},
    followingByUser: {},
    idempotencyKeys: [],
  };
}
