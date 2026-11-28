import crypto from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import {
  AuthError,
  ServerConfigError,
  assertVerifiedSession,
  createNotificationRecord,
  extractBearerToken,
  getAdminFirestore,
  hashEscrowPin,
  resolveAuthoritativeSession,
  verifyEscrowPinHash,
} from '../_lib/droppAuth.js';
import {
  POST_TOMBSTONE_MS,
  REFERRAL_BONUS_FCFA,
  calculateVendorShippingFcfa,
  canReducePostPrice,
  computeCommissionSplit,
  computeReferralDiscountFcfa,
  qualifiesForReferralReward,
} from '../../src/utils/commerce.js';
import { getUnitPriceForQty } from '../../src/utils/formatters.js';

interface CheckoutItemInput {
  postId: string;
  variantId?: string;
  qty: number;
  isSample?: boolean;
  weightKg?: number;
  acceptedOfferId?: string;
  conversationId?: string;
  rfqId?: string;
}

const VALID_CARRIERS = new Set([
  'coursier',
  'finexs',
  'danay',
  'touristique',
  'retrait_depot',
]);

async function assertEscrowPinIfConfigured(
  db: FirebaseFirestore.Firestore,
  uid: string,
  hasEscrowPin: boolean | undefined,
  providedPin: unknown
) {
  if (!hasEscrowPin) return;
  const pinStr = String(providedPin || '').trim();
  if (!/^\d{4}$/.test(pinStr)) {
    throw new AuthError('Code PIN Escrow à 4 chiffres requis pour confirmer cette opération.', 403);
  }
  const secSnap = await db.collection('users').doc(uid).collection('private').doc('security').get();
  const secData = secSnap.data() as { salt?: string; hash?: string } | undefined;
  if (!secData?.salt || !secData?.hash) return;
  if (!verifyEscrowPinHash(pinStr, secData.salt, secData.hash)) {
    throw new AuthError('Code PIN Escrow incorrect.', 403);
  }
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method Not Allowed' });
    return;
  }

  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentification requise.' });
    return;
  }

  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const action = String(body.action || '');
    const db = getAdminFirestore();
    const now = Timestamp.now();

    if (action === 'apply_referral') {
      const session = await resolveAuthoritativeSession(token);
      if (session.role === 'admin' || session.vendorStatus === 'suspended') {
        res.status(403).json({ error: 'Votre compte ne peut pas appliquer de parrainage.' });
        return;
      }
      const code = String(body.referralCode || '').trim().toUpperCase();
      if (!code.startsWith('DROPP-') || code.length < 7) {
        res.status(400).json({ error: 'Code parrain invalide (format DROPP-XXXX).' });
        return;
      }
      if (code === session.referralCode) {
        res.status(400).json({ error: 'Vous ne pouvez pas utiliser votre propre code parrain.' });
        return;
      }

      const referrerSnap = await db.collection('users').where('referralCode', '==', code).limit(1).get();
      if (referrerSnap.empty) {
        res.status(404).json({ error: 'Code parrain introuvable.' });
        return;
      }

      await db.collection('users').doc(session.uid).set(
        {
          referredByCode: code,
          updatedAt: now,
        },
        { merge: true }
      );
      res.status(200).json({ ok: true, referredByCode: code });
      return;
    }

    if (action === 'save_delivery_hubs') {
      const session = await resolveAuthoritativeSession(token);
      const rawHubs = Array.isArray(body.deliveryHubs) ? body.deliveryHubs : [];
      const sanitized = rawHubs.slice(0, 10).map((h: any, idx: number) => ({
        id: String(h?.id || `hub-${Date.now()}-${idx}`).slice(0, 60),
        label: String(h?.label || 'Point de réception').trim().slice(0, 80),
        city: h?.city === 'Yaoundé' || h?.city === 'Bafoussam' ? h.city : 'Douala',
        neighborhood: String(h?.neighborhood || 'Akwa').trim().slice(0, 80),
        details: String(h?.details || '').trim().slice(0, 160),
        isDefault: Boolean(h?.isDefault),
      }));
      await db.collection('users').doc(session.uid).set(
        { deliveryHubs: sanitized, updatedAt: now },
        { merge: true }
      );
      res.status(200).json({ ok: true, deliveryHubs: sanitized });
      return;
    }

    if (action === 'save_momo_accounts') {
      const session = await resolveAuthoritativeSession(token);
      const rawAccounts = Array.isArray(body.savedMoMoAccounts) ? body.savedMoMoAccounts : [];
      const sanitized = rawAccounts.slice(0, 6).map((a: any, idx: number) => ({
        id: String(a?.id || `momo-${Date.now()}-${idx}`).slice(0, 60),
        provider: a?.provider === 'orange_money' ? 'orange_money' : 'mtn_momo',
        phone: String(a?.phone || '').trim().slice(0, 24),
        holderName: String(a?.holderName || session.displayName).trim().slice(0, 80),
        verified: true,
      }));
      await db.collection('users').doc(session.uid).set(
        { savedMoMoAccounts: sanitized, updatedAt: now },
        { merge: true }
      );
      res.status(200).json({ ok: true, savedMoMoAccounts: sanitized });
      return;
    }

    if (action === 'set_escrow_pin') {
      const session = await resolveAuthoritativeSession(token);
      const pin = String(body.pin || '').trim();
      const currentPin = body.currentPin;
      if (session.hasEscrowPin) {
        await assertEscrowPinIfConfigured(db, session.uid, true, currentPin);
      }
      if (body.clearPin === true) {
        await db.collection('users').doc(session.uid).collection('private').doc('security').delete();
        await db.collection('users').doc(session.uid).set(
          { hasEscrowPin: false, updatedAt: now },
          { merge: true }
        );
        res.status(200).json({ ok: true, hasEscrowPin: false });
        return;
      }
      if (!/^\d{4}$/.test(pin)) {
        res.status(400).json({ error: 'Le code PIN Escrow doit comporter exactement 4 chiffres.' });
        return;
      }
      const salt = crypto.randomBytes(16).toString('hex');
      const hash = hashEscrowPin(pin, salt);
      await db.collection('users').doc(session.uid).collection('private').doc('security').set({
        uid: session.uid,
        salt,
        hash,
        updatedAt: now,
      });
      await db.collection('users').doc(session.uid).set(
        { hasEscrowPin: true, updatedAt: now },
        { merge: true }
      );
      res.status(200).json({ ok: true, hasEscrowPin: true });
      return;
    }

    // All remaining actions modify orders, escrow, wallets, reviews, posts, or disputes -> verified email required
    const session = await assertVerifiedSession(token);
    if (session.vendorStatus === 'suspended' && action !== 'vendor_order_status') {
      res.status(403).json({ error: 'Compte vendeur suspendu : action bloquée.' });
      return;
    }

    if (action === 'wallet_deposit') {
      if (session.role === 'admin') {
        res.status(403).json({ error: 'Le Super Admin n’a pas de portefeuille personnel.' });
        return;
      }
      const idempotencyKey = String(body.idempotencyKey || '').trim();
      const amountFcfa = Math.round(Number(body.amountFcfa ?? 0));
      const method = body.method === 'orange_money' ? 'orange_money' : 'mtn_momo';
      const phone = String(body.phone || '').trim();
      if (!idempotencyKey || amountFcfa < 500 || amountFcfa > 5000000 || phone.length < 8) {
        res.status(400).json({ error: 'Montant (min. 500 FCFA) ou numéro Mobile Money invalide.' });
        return;
      }

      const result = await db.runTransaction(async (tx) => {
        const keyRef = db.collection('idempotencyKeys').doc(`${session.uid}_${idempotencyKey}`);
        const keySnap = await tx.get(keyRef);
        if (keySnap.exists) {
          throw new AuthError('Opération déjà traitée (anti-doublon).', 409);
        }

        const walletRef = db.collection('wallets').doc(session.uid);
        const walletSnap = await tx.get(walletRef);
        const currentAvail = Number(walletSnap.data()?.availableFcfa ?? 0);
        const nextAvail = currentAvail + amountFcfa;

        tx.set(keyRef, {
          uid: session.uid,
          action: 'wallet_deposit',
          amountFcfa,
          createdAt: now,
        });
        tx.set(
          walletRef,
          {
            userId: session.uid,
            availableFcfa: nextAvail,
            pendingFcfa: Number(walletSnap.data()?.pendingFcfa ?? 0),
            referralFcfa: Number(walletSnap.data()?.referralFcfa ?? 0),
            updatedAt: now,
          },
          { merge: true }
        );

        const txId = `TX-DEP-${Date.now()}`;
        tx.set(db.collection('walletTransactions').doc(txId), {
          txId,
          userId: session.uid,
          type: 'deposit',
          amountFcfa,
          methodLabel: `${method === 'mtn_momo' ? 'MTN MoMo' : 'Orange Money'} (${phone})`,
          referenceId: idempotencyKey,
          status: 'completed',
          isSimulated: true,
          createdAt: now,
        });

        return { availableFcfa: nextAvail, txId };
      });

      res.status(200).json({ ok: true, ...result });
      return;
    }

    if (action === 'wallet_withdraw') {
      if (session.role === 'admin') {
        res.status(403).json({ error: 'Le Super Admin n’a pas de portefeuille personnel.' });
        return;
      }
      await assertEscrowPinIfConfigured(db, session.uid, session.hasEscrowPin, body.pin);

      const idempotencyKey = String(body.idempotencyKey || '').trim();
      const amountFcfa = Math.round(Number(body.amountFcfa ?? 0));
      const method = body.method === 'orange_money' ? 'orange_money' : 'mtn_momo';
      const phone = String(body.phone || '').trim();
      if (!idempotencyKey || amountFcfa < 1000 || phone.length < 8) {
        res.status(400).json({ error: 'Retrait minimum 1 000 FCFA avec numéro valide requis.' });
        return;
      }

      const shopSnap = session.shopId
        ? await db.collection('shops').doc(session.shopId).get()
        : null;
      const isPremium = Boolean(shopSnap?.data()?.isPremium);
      const feeFcfa = isPremium ? 0 : Math.min(2500, Math.round(amountFcfa * 0.005));
      const netFcfa = Math.max(0, amountFcfa - feeFcfa);

      const result = await db.runTransaction(async (tx) => {
        const keyRef = db.collection('idempotencyKeys').doc(`${session.uid}_${idempotencyKey}`);
        const keySnap = await tx.get(keyRef);
        if (keySnap.exists) {
          throw new AuthError('Demande de retrait déjà enregistrée (anti-doublon).', 409);
        }

        const walletRef = db.collection('wallets').doc(session.uid);
        const walletSnap = await tx.get(walletRef);
        const currentAvail = Number(walletSnap.data()?.availableFcfa ?? 0);
        if (currentAvail < amountFcfa) {
          throw new AuthError('Solde disponible insuffisant pour ce retrait.', 400);
        }

        const nextAvail = currentAvail - amountFcfa;
        const requestId = `WDR-${Date.now().toString().slice(-6)}`;
        const txId = `TX-WDR-${Date.now()}`;

        tx.set(keyRef, {
          uid: session.uid,
          action: 'wallet_withdraw',
          requestId,
          createdAt: now,
        });
        tx.set(
          walletRef,
          {
            userId: session.uid,
            availableFcfa: nextAvail,
            updatedAt: now,
          },
          { merge: true }
        );
        tx.set(db.collection('withdrawalRequests').doc(requestId), {
          requestId,
          userId: session.uid,
          userName: session.displayName,
          userEmail: session.email,
          amountFcfa,
          feeFcfa,
          netFcfa,
          method,
          phone,
          status: 'pending',
          createdAt: now,
        });
        tx.set(db.collection('walletTransactions').doc(txId), {
          txId,
          userId: session.uid,
          type: 'withdrawal',
          amountFcfa: -amountFcfa,
          methodLabel: `${method === 'mtn_momo' ? 'MTN MoMo' : 'Orange Money'} (${phone})`,
          referenceId: requestId,
          status: 'completed',
          isSimulated: true,
          createdAt: now,
        });

        return { requestId, availableFcfa: nextAvail, feeFcfa, netFcfa };
      });

      res.status(200).json({ ok: true, ...result });
      return;
    }

    if (action === 'checkout') {
      if (session.role === 'admin') {
        res.status(403).json({ error: 'Le Super Admin modère la plateforme et ne passe pas de commande.' });
        return;
      }

      const idempotencyKey = String(body.idempotencyKey || '').trim();
      const rawItems = Array.isArray(body.items) ? (body.items as CheckoutItemInput[]) : [];
      const paymentMethod =
        body.paymentMethod === 'wallet'
          ? 'wallet'
          : body.paymentMethod === 'orange_money'
            ? 'orange_money'
            : 'mtn_momo';
      const simulateMobileSuccess = body.simulateMobileSuccess !== false;
      const deliveryCity = String(body.deliveryCity || '').trim();
      const deliveryNeighborhood = String(body.deliveryNeighborhood || '').trim();
      const deliveryPhone = String(body.deliveryPhone || '').trim();
      const carrierMapRaw =
        body.carrierMap && typeof body.carrierMap === 'object'
          ? (body.carrierMap as Record<string, string>)
          : {};

      if (!idempotencyKey || rawItems.length === 0) {
        res.status(400).json({ error: 'Panier vide ou clé anti-doublon manquante.' });
        return;
      }
      if (!deliveryCity || !deliveryNeighborhood || deliveryPhone.length < 8) {
        res.status(400).json({ error: 'Ville, quartier et téléphone de livraison (≥ 8 chiffres) requis.' });
        return;
      }

      const outcome = await db.runTransaction(async (tx) => {
        const keyRef = db.collection('idempotencyKeys').doc(`${session.uid}_${idempotencyKey}`);
        const keySnap = await tx.get(keyRef);
        if (keySnap.exists) {
          throw new AuthError('Commande déjà enregistrée (protection anti-doublon).', 409);
        }

        const buyerUserSnap = await tx.get(db.collection('users').doc(session.uid));
        const buyerData = (buyerUserSnap.data() as Record<string, unknown> | undefined) || {};
        const buyerReferredBy =
          typeof buyerData.referredByCode === 'string' ? buyerData.referredByCode : undefined;
        const buyerCompletedFirst = Boolean(buyerData.hasCompletedFirstOrder);

        const settingsSnap = await tx.get(db.collection('platformConfig').doc('settings'));
        const defaultCommission = Number(settingsSnap.data()?.commissionPercent ?? 5);
        const premiumCommission = Number(settingsSnap.data()?.premiumCommissionPercent ?? 2);

        const uniquePostIds = Array.from(new Set(rawItems.map((i) => String(i.postId || '')).filter(Boolean)));
        const postDocs = await Promise.all(uniquePostIds.map((pid) => tx.get(db.collection('posts').doc(pid))));
        const postMap = new Map<string, Record<string, unknown>>();
        for (const snap of postDocs) {
          if (snap.exists) {
            postMap.set(snap.id, snap.data() as Record<string, unknown>);
          }
        }

        const uniqueShopIds = Array.from(
          new Set(
            Array.from(postMap.values())
              .map((p) => String(p.shopId || ''))
              .filter(Boolean)
          )
        );
        const shopDocs = await Promise.all(uniqueShopIds.map((sid) => tx.get(db.collection('shops').doc(sid))));
        const shopMap = new Map<string, Record<string, unknown>>();
        for (const snap of shopDocs) {
          if (snap.exists) {
            shopMap.set(snap.id, snap.data() as Record<string, unknown>);
          }
        }

        type PreparedOrderItem = {
          postId: string;
          shopId: string;
          shopName: string;
          shopCity: string;
          title: string;
          variantId: string;
          variantLabel: string;
          qty: number;
          isSample: boolean;
          unitPriceFcfa: number;
          weightKg: number;
          posterUrl: string;
        };

        const groupedByShop = new Map<
          string,
          {
            shop: Record<string, unknown>;
            items: PreparedOrderItem[];
          }
        >();

        for (const rawItem of rawItems) {
          const qty = Math.max(1, Math.round(Number(rawItem.qty || 1)));
          const isSample = Boolean(rawItem.isSample);
          const rawPostId = String(rawItem.postId || '');
          const post = postMap.get(rawPostId);
          const weightKg = Math.max(0, Number(rawItem.weightKg ?? 0));

          if (rawItem.acceptedOfferId && rawItem.conversationId) {
            const msgSnap = await tx.get(
              db
                .collection('conversations')
                .doc(String(rawItem.conversationId))
                .collection('messages')
                .doc(String(rawItem.acceptedOfferId))
            );
            const msgData = msgSnap.data() as Record<string, unknown> | undefined;
            const offerObj = msgData?.offer as Record<string, unknown> | undefined;
            if (
              !msgSnap.exists ||
              msgData?.buyerId !== session.uid ||
              msgData?.offerStatus !== 'accepted' ||
              !offerObj ||
              Number(offerObj.unitPriceFcfa) <= 0
            ) {
              throw new AuthError('Offre négociée invalide ou non acceptée.', 400);
            }
            const offerShopId = String(offerObj.shopId || post?.shopId || '');
            let offerShop = shopMap.get(offerShopId);
            if (!offerShop && offerShopId) {
              const sSnap = await tx.get(db.collection('shops').doc(offerShopId));
              if (sSnap.exists) {
                offerShop = sSnap.data() as Record<string, unknown>;
                shopMap.set(offerShopId, offerShop);
              }
            }
            if (!offerShop || offerShop.vendorStatus !== 'approved') {
              throw new AuthError(`Boutique suspendue ou non approuvée (${offerObj.shopName || offerShopId}).`, 403);
            }
            const unitPriceFcfa = Math.round(Number(offerObj.unitPriceFcfa));
            const existingGroup = groupedByShop.get(offerShopId) || { shop: offerShop, items: [] };
            existingGroup.items.push({
              postId: rawPostId || `offer-${rawItem.acceptedOfferId}`,
              shopId: offerShopId,
              shopName: String(offerShop.name || offerObj.shopName || ''),
              shopCity: String(offerShop.city || 'Douala'),
              title: String(offerObj.productTitle || post?.title || 'Offre négociée'),
              variantId: String(rawItem.variantId || offerObj.offerId || rawItem.acceptedOfferId),
              variantLabel: `Lot négocié · ${qty} pcs`,
              qty,
              isSample: false,
              unitPriceFcfa,
              weightKg,
              posterUrl: String(post?.posterUrl || offerShop.avatarUrl || ''),
            });
            groupedByShop.set(offerShopId, existingGroup);
            continue;
          }

          if (rawItem.acceptedOfferId && rawItem.rfqId) {
            const rfqRef = db.collection('rfqs').doc(String(rawItem.rfqId));
            const [rfqSnap, offerSnap] = await Promise.all([
              tx.get(rfqRef),
              tx.get(rfqRef.collection('offers').doc(String(rawItem.acceptedOfferId))),
            ]);
            const rfqData = rfqSnap.data() as Record<string, unknown> | undefined;
            const offerData = offerSnap.data() as Record<string, unknown> | undefined;
            if (
              !rfqSnap.exists ||
              !offerSnap.exists ||
              rfqData?.buyerId !== session.uid ||
              offerData?.status !== 'accepted' ||
              Number(offerData?.unitPriceFcfa) <= 0
            ) {
              throw new AuthError('Offre de devis (RFQ) invalide ou non acceptée.', 400);
            }
            const offerShopId = String(offerData.shopId || '');
            let offerShop = shopMap.get(offerShopId);
            if (!offerShop && offerShopId) {
              const sSnap = await tx.get(db.collection('shops').doc(offerShopId));
              if (sSnap.exists) {
                offerShop = sSnap.data() as Record<string, unknown>;
                shopMap.set(offerShopId, offerShop);
              }
            }
            if (!offerShop || offerShop.vendorStatus !== 'approved') {
              throw new AuthError(`Boutique suspendue ou non approuvée (${offerData.shopName || offerShopId}).`, 403);
            }
            const unitPriceFcfa = Math.round(Number(offerData.unitPriceFcfa));
            const existingGroup = groupedByShop.get(offerShopId) || { shop: offerShop, items: [] };
            existingGroup.items.push({
              postId: rawPostId || `rfq-${rawItem.rfqId}`,
              shopId: offerShopId,
              shopName: String(offerShop.name || offerData.shopName || ''),
              shopCity: String(offerShop.city || 'Douala'),
              title: String(rfqData.title || `Devis ${rawItem.rfqId}`),
              variantId: String(rawItem.acceptedOfferId),
              variantLabel: `Devis accepté · ${qty} pcs`,
              qty,
              isSample: false,
              unitPriceFcfa,
              weightKg,
              posterUrl: String(rfqData.photoUrl || offerShop.avatarUrl || ''),
            });
            groupedByShop.set(offerShopId, existingGroup);
            continue;
          }

          if (!post || post.status !== 'published' || post.deletedAt || post.tombstoneUntil) {
            throw new AuthError(`Produit indisponible ou supprimé (${rawItem.postId}).`, 400);
          }
          const shopId = String(post.shopId || '');
          const shop = shopMap.get(shopId);
          if (!shop || shop.vendorStatus !== 'approved') {
            throw new AuthError(`Boutique suspendue ou non approuvée (${post.shopName}).`, 403);
          }

          const moq = Math.max(1, Number(post.moq ?? 1));
          if (!isSample && qty < moq) {
            throw new AuthError(`Quantité inférieure au MOQ (${moq}) pour ${post.title}.`, 400);
          }

          // Zero-stock rule (#24): variants are never blocked by stock === 0
          const variants = Array.isArray(post.variants)
            ? (post.variants as Array<{ id: string; label: string; priceDeltaFcfa: number }>)
            : [];
          const variant =
            variants.find((v) => v.id === rawItem.variantId) ||
            variants[0] || { id: 'default', label: 'Standard', priceDeltaFcfa: 0 };

          const unitPriceFcfa = isSample
            ? Number(post.samplePriceFcfa ?? post.priceFcfa ?? 0) + Number(variant.priceDeltaFcfa ?? 0)
            : getUnitPriceForQty(
                Array.isArray(post.tiers) ? (post.tiers as Array<{ minQty: number; maxQty: number | null; unitPriceFcfa: number }>) : [],
                qty,
                Number(post.priceFcfa ?? 0),
                Number(variant.priceDeltaFcfa ?? 0)
              );

          if (unitPriceFcfa <= 0) {
            throw new AuthError(`Prix invalide sur ${post.title}.`, 400);
          }

          const existingGroup = groupedByShop.get(shopId) || { shop, items: [] };
          existingGroup.items.push({
            postId: String(post.postId),
            shopId,
            shopName: String(shop.name || post.shopName || ''),
            shopCity: String(shop.city || post.city || 'Douala'),
            title: String(post.title || ''),
            variantId: variant.id,
            variantLabel: variant.label,
            qty,
            isSample,
            unitPriceFcfa,
            weightKg,
            posterUrl: String(post.posterUrl || ''),
          });
          groupedByShop.set(shopId, existingGroup);
        }

        const buyerWalletRef = db.collection('wallets').doc(session.uid);
        const buyerWalletSnap = await tx.get(buyerWalletRef);
        const buyerAvail = Number(buyerWalletSnap.data()?.availableFcfa ?? 0);

        const vendorOwnerIds = Array.from(
          new Set(Array.from(groupedByShop.values()).map((g) => String(g.shop.ownerId || '')).filter(Boolean))
        );
        const vendorWalletSnaps = await Promise.all(
          vendorOwnerIds.map((vid) => tx.get(db.collection('wallets').doc(vid)))
        );
        const vendorWalletMap = new Map<string, number>();
        vendorWalletSnaps.forEach((snap, idx) => {
          vendorWalletMap.set(vendorOwnerIds[idx], Number(snap.data()?.pendingFcfa ?? 0));
        });

        let grandTotal = 0;
        const preparedOrders: Array<{
          orderId: string;
          shopId: string;
          shopName: string;
          vendorOwnerId: string;
          items: PreparedOrderItem[];
          subtotalFcfa: number;
          shippingFeeFcfa: number;
          referralDiscountFcfa: number;
          totalFcfa: number;
          carrierName?: string;
          commissionRatePercent: number;
          commissionFcfa: number;
          netVendorFcfa: number;
        }> = [];

        const globalOrderId = `GLB-${Date.now().toString().slice(-6)}`;
        let orderIdx = 1;
        let firstOrderDiscountApplied = false;

        for (const [shopId, group] of groupedByShop.entries()) {
          const subtotalFcfa = group.items.reduce((sum, i) => sum + i.unitPriceFcfa * i.qty, 0);
          const totalWeightKg = group.items.reduce((sum, i) => sum + (i.weightKg || 0) * i.qty, 0);
          const rawCarrier = carrierMapRaw[shopId];
          const carrierId = VALID_CARRIERS.has(rawCarrier) ? (rawCarrier as any) : undefined;

          const shopCity = String(group.shop.city || 'Douala');
          const shippingFeeFcfa = calculateVendorShippingFcfa(subtotalFcfa, shopCity, deliveryCity, {
            carrierId,
            weightKg: totalWeightKg,
          });

          const referralDiscountFcfa = !firstOrderDiscountApplied
            ? computeReferralDiscountFcfa(subtotalFcfa, buyerReferredBy, buyerCompletedFirst)
            : 0;
          if (referralDiscountFcfa > 0) firstOrderDiscountApplied = true;

          const totalFcfa = Math.max(0, subtotalFcfa + shippingFeeFcfa - referralDiscountFcfa);
          const shopCommissionRate = group.shop.isPremium ? premiumCommission : defaultCommission;
          const split = computeCommissionSplit(subtotalFcfa, shippingFeeFcfa, shopCommissionRate);

          grandTotal += totalFcfa;
          preparedOrders.push({
            orderId: `CMD-${Date.now().toString().slice(-5)}-${orderIdx++}`,
            shopId,
            shopName: String(group.shop.name || ''),
            vendorOwnerId: String(group.shop.ownerId || ''),
            items: group.items,
            subtotalFcfa,
            shippingFeeFcfa,
            referralDiscountFcfa,
            totalFcfa,
            carrierName: carrierId,
            commissionRatePercent: split.commissionRatePercent,
            commissionFcfa: split.commissionFcfa,
            netVendorFcfa: split.netVendorFcfa,
          });
        }

        if (paymentMethod === 'wallet' && buyerAvail < grandTotal) {
          throw new AuthError('Solde du portefeuille DROPP insuffisant.', 400);
        }

        tx.set(keyRef, {
          uid: session.uid,
          action: 'checkout',
          globalOrderId,
          grandTotal,
          createdAt: now,
        });

        const isMobileFailure = paymentMethod !== 'wallet' && !simulateMobileSuccess;

        for (const ord of preparedOrders) {
          tx.set(db.collection('orders').doc(ord.orderId), {
            orderId: ord.orderId,
            globalOrderId,
            buyerId: session.uid,
            buyerName: session.displayName,
            shopId: ord.shopId,
            shopName: ord.shopName,
            vendorOwnerId: ord.vendorOwnerId,
            items: ord.items,
            subtotalFcfa: ord.subtotalFcfa,
            shippingFeeFcfa: ord.shippingFeeFcfa,
            ...(ord.referralDiscountFcfa > 0 ? { referralDiscountFcfa: ord.referralDiscountFcfa } : {}),
            totalFcfa: ord.totalFcfa,
            ...(ord.carrierName ? { carrierName: ord.carrierName } : {}),
            commissionRatePercent: ord.commissionRatePercent,
            commissionFcfa: ord.commissionFcfa,
            netVendorFcfa: ord.netVendorFcfa,
            paymentMethod,
            isSimulatedPayment: true,
            escrowStatus: 'held',
            status: isMobileFailure ? 'awaiting_payment' : 'pending',
            deliveryCity,
            deliveryNeighborhood,
            deliveryPhone,
            idempotencyKey,
            createdAt: now,
            updatedAt: now,
          });

          if (!isMobileFailure && ord.vendorOwnerId) {
            const curPending = vendorWalletMap.get(ord.vendorOwnerId) ?? 0;
            vendorWalletMap.set(ord.vendorOwnerId, curPending + ord.totalFcfa);
            tx.set(
              db.collection('wallets').doc(ord.vendorOwnerId),
              {
                userId: ord.vendorOwnerId,
                pendingFcfa: curPending + ord.totalFcfa,
                updatedAt: now,
              },
              { merge: true }
            );
          }
        }

        if (isMobileFailure) {
          return {
            ok: false as const,
            globalOrderId,
            grandTotal,
            orderCount: preparedOrders.length,
            preparedOrders,
            message: 'Paiement Mobile Money refusé. Vos sous-commandes sont enregistrées en attente de règlement.',
          };
        }

        if (paymentMethod === 'wallet') {
          tx.set(
            buyerWalletRef,
            {
              userId: session.uid,
              availableFcfa: buyerAvail - grandTotal,
              updatedAt: now,
            },
            { merge: true }
          );
        }

        const txId = `TX-ESC-${Date.now()}`;
        tx.set(db.collection('walletTransactions').doc(txId), {
          txId,
          userId: session.uid,
          type: 'escrow_hold',
          amountFcfa: -grandTotal,
          methodLabel:
            paymentMethod === 'wallet'
              ? `Portefeuille DROPP · ${globalOrderId}`
              : `${paymentMethod === 'mtn_momo' ? 'MTN MoMo' : 'Orange Money'} · ${globalOrderId}`,
          referenceId: globalOrderId,
          status: 'completed',
          isSimulated: true,
          createdAt: now,
        });

        return {
          ok: true as const,
          globalOrderId,
          grandTotal,
          orderCount: preparedOrders.length,
          preparedOrders,
        };
      });

      if (outcome.ok) {
        await Promise.all(
          outcome.preparedOrders.map((ord) =>
            createNotificationRecord(db, {
              userId: ord.vendorOwnerId,
              category: 'orders',
              title: 'Nouvelle commande B2B reçue',
              body: `${session.displayName} a commandé ${ord.items.length} article(s) (${ord.totalFcfa} FCFA sous séquestre).`,
              linkRoute: 'vendor',
              targetId: ord.orderId,
            })
          )
        );
      }

      if (!outcome.ok) {
        res.status(402).json({
          ok: false,
          globalOrderId: outcome.globalOrderId,
          grandTotal: outcome.grandTotal,
          orderCount: outcome.orderCount,
          message: outcome.message,
        });
        return;
      }

      res.status(200).json({
        ok: true,
        globalOrderId: outcome.globalOrderId,
        grandTotal: outcome.grandTotal,
        orderCount: outcome.orderCount,
      });
      return;
    }

    if (action === 'retry_order_payment') {
      const orderId = String(body.orderId || '').trim();
      const paymentMethod =
        body.paymentMethod === 'wallet'
          ? 'wallet'
          : body.paymentMethod === 'orange_money'
            ? 'orange_money'
            : 'mtn_momo';
      const simulateMobileSuccess = body.simulateMobileSuccess !== false;
      if (!orderId) {
        res.status(400).json({ error: 'orderId requis.' });
        return;
      }
      if (paymentMethod !== 'wallet' && !simulateMobileSuccess) {
        res.status(402).json({ error: 'Paiement Mobile Money refusé lors de la nouvelle tentative.' });
        return;
      }

      const info = await db.runTransaction(async (tx) => {
        const orderRef = db.collection('orders').doc(orderId);
        const orderSnap = await tx.get(orderRef);
        if (!orderSnap.exists) throw new AuthError('Commande introuvable.', 404);
        const order = orderSnap.data() as Record<string, unknown>;
        if (order.buyerId !== session.uid) throw new AuthError('Accès refusé.', 403);
        if (order.status !== 'awaiting_payment') {
          throw new AuthError('Cette commande n’est plus en attente de paiement.', 400);
        }
        const totalFcfa = Number(order.totalFcfa ?? 0);
        const vendorOwnerId = String(order.vendorOwnerId || '');

        if (paymentMethod === 'wallet') {
          const buyerWalletRef = db.collection('wallets').doc(session.uid);
          const buyerSnap = await tx.get(buyerWalletRef);
          const avail = Number(buyerSnap.data()?.availableFcfa ?? 0);
          if (avail < totalFcfa) {
            throw new AuthError('Solde du portefeuille DROPP insuffisant.', 400);
          }
          tx.set(
            buyerWalletRef,
            { userId: session.uid, availableFcfa: avail - totalFcfa, updatedAt: now },
            { merge: true }
          );
        }

        if (vendorOwnerId) {
          const vRef = db.collection('wallets').doc(vendorOwnerId);
          const vSnap = await tx.get(vRef);
          const vPending = Number(vSnap.data()?.pendingFcfa ?? 0);
          tx.set(
            vRef,
            { userId: vendorOwnerId, pendingFcfa: vPending + totalFcfa, updatedAt: now },
            { merge: true }
          );
        }

        tx.set(
          orderRef,
          { status: 'pending', paymentMethod, updatedAt: now },
          { merge: true }
        );

        const txId = `TX-RET-${Date.now()}`;
        tx.set(db.collection('walletTransactions').doc(txId), {
          txId,
          userId: session.uid,
          type: 'escrow_hold',
          amountFcfa: -totalFcfa,
          methodLabel: `Régularisation ${orderId} (${paymentMethod})`,
          referenceId: orderId,
          status: 'completed',
          isSimulated: true,
          createdAt: now,
        });

        return { orderId, totalFcfa, vendorOwnerId };
      });

      if (info.vendorOwnerId) {
        await createNotificationRecord(db, {
          userId: info.vendorOwnerId,
          category: 'orders',
          title: 'Commande réglée sous séquestre',
          body: `${session.displayName} a finalisé le paiement de ${info.orderId}.`,
          linkRoute: 'vendor',
          targetId: info.orderId,
        });
      }

      res.status(200).json({ ok: true, orderId });
      return;
    }

    if (action === 'cancel_order') {
      const orderId = String(body.orderId || '').trim();
      if (!orderId) {
        res.status(400).json({ error: 'orderId requis.' });
        return;
      }

      const result = await db.runTransaction(async (tx) => {
        const orderRef = db.collection('orders').doc(orderId);
        const orderSnap = await tx.get(orderRef);
        if (!orderSnap.exists) {
          throw new AuthError('Commande introuvable.', 404);
        }
        const order = orderSnap.data() as Record<string, unknown>;
        if (order.buyerId !== session.uid) {
          throw new AuthError('Accès refusé sur cette commande.', 403);
        }
        if (order.status !== 'pending' && order.status !== 'awaiting_payment') {
          throw new AuthError('Annulation impossible : commande déjà confirmée par le fournisseur.', 400);
        }

        const wasPaidIntoEscrow = order.status === 'pending';
        const totalFcfa = Number(order.totalFcfa ?? 0);
        const vendorOwnerId = String(order.vendorOwnerId || '');

        tx.set(
          orderRef,
          { status: 'cancelled', escrowStatus: 'refunded', updatedAt: now },
          { merge: true }
        );

        if (wasPaidIntoEscrow && totalFcfa > 0) {
          const buyerWalletRef = db.collection('wallets').doc(session.uid);
          const buyerWalletSnap = await tx.get(buyerWalletRef);
          const buyerAvail = Number(buyerWalletSnap.data()?.availableFcfa ?? 0);
          tx.set(
            buyerWalletRef,
            { userId: session.uid, availableFcfa: buyerAvail + totalFcfa, updatedAt: now },
            { merge: true }
          );

          if (vendorOwnerId) {
            const vRef = db.collection('wallets').doc(vendorOwnerId);
            const vSnap = await tx.get(vRef);
            const vPending = Number(vSnap.data()?.pendingFcfa ?? 0);
            tx.set(
              vRef,
              { userId: vendorOwnerId, pendingFcfa: Math.max(0, vPending - totalFcfa), updatedAt: now },
              { merge: true }
            );
          }

          const txId = `TX-CANC-${Date.now()}`;
          tx.set(db.collection('walletTransactions').doc(txId), {
            txId,
            userId: session.uid,
            type: 'refund',
            amountFcfa: totalFcfa,
            methodLabel: `Remboursement annulation ${orderId}`,
            referenceId: orderId,
            status: 'completed',
            isSimulated: true,
            createdAt: now,
          });
        }

        return { orderId, vendorOwnerId, refundedFcfa: wasPaidIntoEscrow ? totalFcfa : 0 };
      });

      if (result.vendorOwnerId) {
        await createNotificationRecord(db, {
          userId: result.vendorOwnerId,
          category: 'orders',
          title: 'Commande annulée par l’acheteur',
          body: `La commande ${result.orderId} a été annulée avant préparation.`,
          linkRoute: 'vendor',
          targetId: result.orderId,
        });
      }

      res.status(200).json({ ok: true, orderId: result.orderId, refundedFcfa: result.refundedFcfa });
      return;
    }

    if (action === 'confirm_delivery') {
      const orderId = String(body.orderId || '').trim();
      if (!orderId) {
        res.status(400).json({ error: 'orderId requis.' });
        return;
      }
      await assertEscrowPinIfConfigured(db, session.uid, session.hasEscrowPin, body.pin);

      const result = await db.runTransaction(async (tx) => {
        const orderRef = db.collection('orders').doc(orderId);
        const orderSnap = await tx.get(orderRef);
        if (!orderSnap.exists) {
          throw new AuthError('Commande introuvable.', 404);
        }
        const order = orderSnap.data() as Record<string, unknown>;
        if (order.buyerId !== session.uid) {
          throw new AuthError('Seul l’acheteur peut confirmer la réception.', 403);
        }
        if (order.escrowStatus !== 'held' || (order.status !== 'delivering' && order.status !== 'delivered')) {
          throw new AuthError('Cette commande ne peut pas encore libérer le séquestre.', 400);
        }

        const settingsSnap = await tx.get(db.collection('platformConfig').doc('settings'));
        const commissionPercent = Number(order.commissionRatePercent ?? settingsSnap.data()?.commissionPercent ?? 5);
        const subtotal = Number(order.subtotalFcfa ?? order.totalFcfa ?? 0);
        const shipping = Number(order.shippingFeeFcfa ?? 0);
        const totalFcfa = Number(order.totalFcfa ?? subtotal + shipping);
        const split = computeCommissionSplit(subtotal, shipping, commissionPercent);

        const vendorOwnerId = String(order.vendorOwnerId || '');
        const shopId = String(order.shopId || '');
        const buyerRef = db.collection('users').doc(session.uid);
        const buyerSnap = await tx.get(buyerRef);
        const buyerData = (buyerSnap.data() as Record<string, unknown> | undefined) || {};

        const vendorWalletRef = vendorOwnerId ? db.collection('wallets').doc(vendorOwnerId) : null;
        const shopRef = shopId ? db.collection('shops').doc(shopId) : null;
        const [vendorWalletSnap, shopSnap] = await Promise.all([
          vendorWalletRef ? tx.get(vendorWalletRef) : Promise.resolve(null),
          shopRef ? tx.get(shopRef) : Promise.resolve(null),
        ]);

        let referrerUid: string | null = null;
        let referrerReferralFcfa = 0;
        let referrerAvailFcfa = 0;
        const referredByCode = typeof buyerData.referredByCode === 'string' ? buyerData.referredByCode : undefined;
        const hasCompletedFirstOrder = Boolean(buyerData.hasCompletedFirstOrder);

        if (
          qualifiesForReferralReward({
            referredByCode,
            hasCompletedFirstOrder,
            orderStatus: 'delivered',
          }) &&
          referredByCode
        ) {
          const refUsersSnap = await db
            .collection('users')
            .where('referralCode', '==', referredByCode)
            .limit(1)
            .get();
          const refDoc = refUsersSnap.docs[0];
          if (refDoc && refDoc.id !== session.uid) {
            referrerUid = refDoc.id;
            const refWalletSnap = await tx.get(db.collection('wallets').doc(referrerUid));
            referrerReferralFcfa = Number(refWalletSnap.data()?.referralFcfa ?? 0);
            referrerAvailFcfa = Number(refWalletSnap.data()?.availableFcfa ?? 0);
          }
        }

        tx.set(
          orderRef,
          {
            status: 'delivered',
            escrowStatus: 'released',
            deliveredAt: order.deliveredAt || now.toDate().toISOString(),
            commissionRatePercent: split.commissionRatePercent,
            commissionFcfa: split.commissionFcfa,
            netVendorFcfa: split.netVendorFcfa,
            updatedAt: now,
          },
          { merge: true }
        );

        if (vendorWalletRef && vendorOwnerId) {
          const vAvail = Number(vendorWalletSnap?.data()?.availableFcfa ?? 0);
          const vPending = Number(vendorWalletSnap?.data()?.pendingFcfa ?? 0);
          tx.set(
            vendorWalletRef,
            {
              userId: vendorOwnerId,
              availableFcfa: vAvail + split.netVendorFcfa,
              pendingFcfa: Math.max(0, vPending - totalFcfa),
              updatedAt: now,
            },
            { merge: true }
          );
          const txId = `TX-REL-${Date.now()}`;
          tx.set(db.collection('walletTransactions').doc(txId), {
            txId,
            userId: vendorOwnerId,
            type: 'escrow_release',
            amountFcfa: split.netVendorFcfa,
            methodLabel: `Vente ${orderId} (com. ${split.commissionRatePercent}%)`,
            referenceId: orderId,
            status: 'completed',
            isSimulated: true,
            createdAt: now,
          });
        }

        if (shopRef && shopSnap?.exists) {
          const prevSales = Number(shopSnap.data()?.salesCount ?? 0);
          tx.set(shopRef, { salesCount: prevSales + 1, updatedAt: now }, { merge: true });
        }

        if (!hasCompletedFirstOrder) {
          tx.set(buyerRef, { hasCompletedFirstOrder: true, updatedAt: now }, { merge: true });
        }

        if (referrerUid) {
          tx.set(
            db.collection('wallets').doc(referrerUid),
            {
              userId: referrerUid,
              availableFcfa: referrerAvailFcfa + REFERRAL_BONUS_FCFA,
              referralFcfa: referrerReferralFcfa + REFERRAL_BONUS_FCFA,
              updatedAt: now,
            },
            { merge: true }
          );
          const refTxId = `TX-BONUS-${Date.now()}`;
          tx.set(db.collection('walletTransactions').doc(refTxId), {
            txId: refTxId,
            userId: referrerUid,
            type: 'referral_bonus',
            amountFcfa: REFERRAL_BONUS_FCFA,
            methodLabel: `Bonus parrainage (${session.displayName})`,
            referenceId: orderId,
            status: 'completed',
            isSimulated: true,
            createdAt: now,
          });
        }

        return {
          orderId,
          vendorOwnerId,
          referrerUid,
          netVendorFcfa: split.netVendorFcfa,
          referralAwarded: Boolean(referrerUid),
        };
      });

      if (result.vendorOwnerId) {
        await createNotificationRecord(db, {
          userId: result.vendorOwnerId,
          category: 'orders',
          title: 'Fonds séquestre libérés',
          body: `${session.displayName} a confirmé la réception de ${result.orderId} (+${result.netVendorFcfa} FCFA).`,
          linkRoute: 'vendor',
          targetId: result.orderId,
        });
      }
      if (result.referrerUid) {
        await createNotificationRecord(db, {
          userId: result.referrerUid,
          category: 'orders',
          title: 'Prime parrainage +5 000 FCFA créditée',
          body: `Votre filleul ${session.displayName} vient de finaliser sa première commande.`,
          linkRoute: 'profile',
        });
      }

      res.status(200).json({
        ok: true,
        orderId: result.orderId,
        netVendorFcfa: result.netVendorFcfa,
        referralAwarded: result.referralAwarded,
      });
      return;
    }

    if (action === 'open_dispute') {
      const orderId = String(body.orderId || '').trim();
      const reason = String(body.reason || '').trim().slice(0, 500);
      const category = ['damaged', 'missing_qty', 'counterfeit', 'not_delivered', 'other'].includes(
        String(body.category || '')
      )
        ? String(body.category)
        : 'other';
      const desiredResolution = ['full_refund', 'partial_refund', 'replacement'].includes(
        String(body.desiredResolution || '')
      )
        ? String(body.desiredResolution)
        : 'full_refund';
      const evidenceUrls = Array.isArray(body.evidenceUrls)
        ? body.evidenceUrls.map((u) => String(u).slice(0, 500)).slice(0, 5)
        : [];

      if (!orderId || reason.length < 4) {
        res.status(400).json({ error: 'Motif du litige requis (min. 4 caractères).' });
        return;
      }

      const result = await db.runTransaction(async (tx) => {
        const orderRef = db.collection('orders').doc(orderId);
        const orderSnap = await tx.get(orderRef);
        if (!orderSnap.exists) {
          throw new AuthError('Commande introuvable.', 404);
        }
        const order = orderSnap.data() as Record<string, unknown>;
        if (order.buyerId !== session.uid) {
          throw new AuthError('Accès refusé sur cette commande.', 403);
        }
        if (order.status !== 'delivered' || order.escrowStatus !== 'held') {
          throw new AuthError('Un litige ne peut être ouvert que sous 24h après livraison avec séquestre bloqué.', 400);
        }

        const deliveredAtStr = typeof order.deliveredAt === 'string' ? order.deliveredAt : '';
        if (deliveredAtStr) {
          const deliveredMs = Date.parse(deliveredAtStr);
          if (!Number.isNaN(deliveredMs) && Date.now() - deliveredMs > 24 * 60 * 60 * 1000) {
            throw new AuthError('La fenêtre de litige de 24h est expirée.', 400);
          }
        }

        const disputeId = `LIT-${Date.now().toString().slice(-6)}`;
        const vendorOwnerId = String(order.vendorOwnerId || '');
        tx.set(db.collection('disputes').doc(disputeId), {
          disputeId,
          orderId,
          buyerId: session.uid,
          buyerName: session.displayName,
          shopId: String(order.shopId || ''),
          shopName: String(order.shopName || ''),
          vendorOwnerId,
          category,
          reason,
          evidenceUrls,
          desiredResolution,
          amountHeldFcfa: Number(order.totalFcfa ?? 0),
          status: 'open',
          createdAt: now,
          updatedAt: now,
        });
        tx.set(
          orderRef,
          { status: 'disputed', escrowStatus: 'disputed', disputeId, updatedAt: now },
          { merge: true }
        );
        return { disputeId, orderId, vendorOwnerId };
      });

      if (result.vendorOwnerId) {
        await createNotificationRecord(db, {
          userId: result.vendorOwnerId,
          category: 'orders',
          title: 'Litige ouvert sur une commande',
          body: `${session.displayName} a ouvert le dossier ${result.disputeId} sur ${result.orderId}.`,
          linkRoute: 'vendor',
          targetId: result.orderId,
        });
      }

      res.status(200).json({ ok: true, disputeId: result.disputeId, orderId: result.orderId });
      return;
    }

    if (action === 'submit_review' || action === 'rate_order') {
      const orderId = String(body.orderId || '').trim();
      if (!orderId) {
        res.status(400).json({ error: 'orderId requis.' });
        return;
      }
      const orderRef = db.collection('orders').doc(orderId);
      const orderSnap = await orderRef.get();
      if (!orderSnap.exists || orderSnap.data()?.buyerId !== session.uid) {
        res.status(403).json({ error: 'Accès refusé.' });
        return;
      }

      const orderData = orderSnap.data() as Record<string, unknown>;
      await orderRef.set({ rated: true, updatedAt: now }, { merge: true });

      if (action === 'submit_review') {
        const postId = String(body.postId || (Array.isArray(orderData.items) ? (orderData.items[0] as any)?.postId : '') || '').trim();
        const rating = Math.max(1, Math.min(5, Number(body.rating ?? 5)));
        const comment = String(body.comment || 'Achat vérifié conforme.').trim().slice(0, 500);
        const isAnonymous = Boolean(body.isAnonymous);
        const photoUrls = Array.isArray(body.photoUrls)
          ? body.photoUrls.map((u) => String(u).slice(0, 500)).slice(0, 5)
          : [];

        if (postId && comment.length >= 2) {
          const reviewId = `REV-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
          await db
            .collection('posts')
            .doc(postId)
            .collection('reviews')
            .doc(reviewId)
            .set({
              reviewId,
              postId,
              authorId: session.uid,
              authorName: isAnonymous ? 'Commerçant vérifié' : session.displayName,
              rating,
              comment,
              qualityScore: Math.max(1, Math.min(5, Number(body.qualityScore ?? rating))),
              sizingScore: Math.max(1, Math.min(5, Number(body.sizingScore ?? rating))),
              marginScore: Math.max(1, Math.min(5, Number(body.marginScore ?? rating))),
              speedScore: Math.max(1, Math.min(5, Number(body.speedScore ?? rating))),
              packagingScore: Math.max(1, Math.min(5, Number(body.packagingScore ?? rating))),
              photoUrls,
              isAnonymous,
              isVerifiedPurchase: true,
              createdAt: now,
            });
        }
      }

      res.status(200).json({ ok: true, orderId });
      return;
    }

    if (action === 'vendor_order_status') {
      if (session.role !== 'vendor' || session.vendorStatus !== 'approved') {
        res.status(403).json({ error: 'Seul un vendeur approuvé actif peut gérer ses commandes.' });
        return;
      }
      const orderId = String(body.orderId || '').trim();
      const nextStatus = String(body.nextStatus || '').trim();
      if (!orderId || !['confirmed', 'delivering', 'delivered', 'cancelled'].includes(nextStatus)) {
        res.status(400).json({ error: 'Statut de commande invalide.' });
        return;
      }
      const carrierName = typeof body.carrierName === 'string' ? body.carrierName.trim().slice(0, 80) : undefined;
      const sealCode = typeof body.sealCode === 'string' ? body.sealCode.trim().slice(0, 40) : undefined;
      const departureWeightKg = body.departureWeightKg !== undefined ? Number(body.departureWeightKg) : undefined;

      const info = await db.runTransaction(async (tx) => {
        const orderRef = db.collection('orders').doc(orderId);
        const orderSnap = await tx.get(orderRef);
        if (!orderSnap.exists) {
          throw new AuthError('Commande introuvable.', 404);
        }
        const order = orderSnap.data() as Record<string, unknown>;
        if (order.vendorOwnerId !== session.uid) {
          throw new AuthError('Cette commande appartient à une autre boutique.', 403);
        }

        const current = String(order.status || '');
        const valid =
          (current === 'pending' && (nextStatus === 'confirmed' || nextStatus === 'cancelled')) ||
          (current === 'confirmed' && nextStatus === 'delivering') ||
          (current === 'delivering' && nextStatus === 'delivered');

        if (!valid) {
          throw new AuthError(`Transition non autorisée (${current} -> ${nextStatus}).`, 400);
        }

        const buyerId = String(order.buyerId || '');

        if (nextStatus === 'cancelled') {
          const totalFcfa = Number(order.totalFcfa ?? 0);
          const buyerWalletRef = db.collection('wallets').doc(buyerId);
          const vendorWalletRef = db.collection('wallets').doc(session.uid);
          const [buyerWalletSnap, vendorWalletSnap] = await Promise.all([
            tx.get(buyerWalletRef),
            tx.get(vendorWalletRef),
          ]);
          const bAvail = Number(buyerWalletSnap.data()?.availableFcfa ?? 0);
          const vPending = Number(vendorWalletSnap.data()?.pendingFcfa ?? 0);

          tx.set(
            orderRef,
            { status: 'cancelled', escrowStatus: 'refunded', updatedAt: now },
            { merge: true }
          );
          if (buyerId && totalFcfa > 0) {
            tx.set(
              buyerWalletRef,
              { userId: buyerId, availableFcfa: bAvail + totalFcfa, updatedAt: now },
              { merge: true }
            );
            tx.set(
              vendorWalletRef,
              { userId: session.uid, pendingFcfa: Math.max(0, vPending - totalFcfa), updatedAt: now },
              { merge: true }
            );
            const txId = `TX-VDECL-${Date.now()}`;
            tx.set(db.collection('walletTransactions').doc(txId), {
              txId,
              userId: buyerId,
              type: 'refund',
              amountFcfa: totalFcfa,
              methodLabel: `Commande refusée par vendeur (${orderId})`,
              referenceId: orderId,
              status: 'completed',
              isSimulated: true,
              createdAt: now,
            });
          }
          return { buyerId };
        }

        tx.set(
          orderRef,
          {
            status: nextStatus,
            ...(carrierName ? { carrierName } : {}),
            ...(sealCode ? { sealCode } : {}),
            ...(Number.isFinite(departureWeightKg) ? { departureWeightKg } : {}),
            ...(nextStatus === 'delivered' ? { deliveredAt: now.toDate().toISOString() } : {}),
            updatedAt: now,
          },
          { merge: true }
        );
        return { buyerId };
      });

      if (info.buyerId) {
        const statusTitles: Record<string, string> = {
          confirmed: 'Commande confirmée par le grossiste',
          delivering: 'Colis expédié',
          delivered: 'Livraison signalée — confirmez pour libérer le séquestre',
          cancelled: 'Commande annulée & remboursée',
        };
        await createNotificationRecord(db, {
          userId: info.buyerId,
          category: 'orders',
          title: statusTitles[nextStatus] || 'Mise à jour commande',
          body: `Commande ${orderId} : statut passé à ${nextStatus}.`,
          linkRoute: 'profile',
          targetId: orderId,
        });
      }

      res.status(200).json({ ok: true, orderId, status: nextStatus });
      return;
    }

    if (action === 'assign_order_tracking') {
      if (session.role !== 'vendor' || session.vendorStatus !== 'approved') {
        res.status(403).json({ error: 'Réservé aux vendeurs approuvés.' });
        return;
      }
      const orderId = String(body.orderId || '').trim();
      const carrierName = String(body.carrierName || '').trim().slice(0, 80);
      const sealCode = String(body.sealCode || '').trim().slice(0, 40);
      const departureWeightKg = Number(body.departureWeightKg ?? 0);
      if (!orderId) {
        res.status(400).json({ error: 'orderId requis.' });
        return;
      }
      const orderRef = db.collection('orders').doc(orderId);
      const orderSnap = await orderRef.get();
      if (!orderSnap.exists || orderSnap.data()?.vendorOwnerId !== session.uid) {
        res.status(403).json({ error: 'Commande introuvable ou accès refusé.' });
        return;
      }
      await orderRef.set(
        {
          ...(carrierName ? { carrierName } : {}),
          ...(sealCode ? { sealCode } : {}),
          ...(departureWeightKg > 0 ? { departureWeightKg } : {}),
          updatedAt: now,
        },
        { merge: true }
      );
      res.status(200).json({ ok: true, orderId });
      return;
    }

    // Downward-only price reduction (#47)
    if (action === 'reduce_post_price') {
      if (session.role !== 'vendor' || session.vendorStatus !== 'approved') {
        res.status(403).json({ error: 'Action réservée aux vendeurs approuvés.' });
        return;
      }
      const postId = String(body.postId || '').trim();
      const newPriceFcfa = Math.round(Number(body.newPriceFcfa ?? 0));
      const postRef = db.collection('posts').doc(postId);
      const postSnap = await postRef.get();
      if (!postSnap.exists || postSnap.data()?.ownerId !== session.uid) {
        res.status(403).json({ error: 'Publication introuvable ou accès refusé.' });
        return;
      }
      const oldPrice = Number(postSnap.data()?.priceFcfa ?? 0);
      if (!canReducePostPrice(oldPrice, newPriceFcfa)) {
        res.status(400).json({
          error: `Modification refusée : le prix ne peut être ajusté qu’à la baisse (< ${oldPrice} FCFA et ≥ 500 FCFA).`,
        });
        return;
      }
      await postRef.set({ priceFcfa: newPriceFcfa, updatedAt: now }, { merge: true });
      res.status(200).json({ ok: true, postId, priceFcfa: newPriceFcfa });
      return;
    }

    // 14-day soft-delete tombstone (#47)
    if (action === 'soft_delete_post') {
      if (session.role !== 'vendor' || session.vendorStatus !== 'approved') {
        res.status(403).json({ error: 'Action réservée aux vendeurs approuvés.' });
        return;
      }
      const postId = String(body.postId || '').trim();
      const postRef = db.collection('posts').doc(postId);
      const postSnap = await postRef.get();
      if (!postSnap.exists || postSnap.data()?.ownerId !== session.uid) {
        res.status(403).json({ error: 'Publication introuvable ou accès refusé.' });
        return;
      }
      const deletedAt = new Date().toISOString();
      const tombstoneUntil = new Date(Date.now() + POST_TOMBSTONE_MS).toISOString();
      await postRef.set({ deletedAt, tombstoneUntil, updatedAt: now }, { merge: true });
      res.status(200).json({ ok: true, postId, deletedAt, tombstoneUntil });
      return;
    }

    if (action === 'create_promo') {
      if (session.role !== 'vendor' || session.vendorStatus !== 'approved' || !session.shopId) {
        res.status(403).json({ error: 'Action réservée aux vendeurs approuvés.' });
        return;
      }
      const title = String(body.title || '').trim().slice(0, 80);
      const discountType =
        body.discountType === 'fixed' || body.discountType === 'free_carton'
          ? body.discountType
          : 'percent';
      const discountValue = Math.max(1, Math.round(Number(body.discountValue ?? 10)));
      const targetScope = body.targetScope === 'selected' ? 'selected' : 'all';
      const targetPostIds = Array.isArray(body.targetPostIds)
        ? body.targetPostIds.map((id) => String(id)).slice(0, 50)
        : [];
      const expiresAt = String(
        body.expiresAt || new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
      );
      if (title.length < 3) {
        res.status(400).json({ error: 'Titre de promotion requis.' });
        return;
      }

      const promoId = `PRM-${Date.now().toString().slice(-6)}`;
      await db.collection('promos').doc(promoId).set({
        promoId,
        shopId: session.shopId,
        ownerId: session.uid,
        title,
        discountType,
        discountValue,
        targetScope,
        targetPostIds,
        expiresAt,
        active: true,
        createdAt: now,
      });

      if (discountType === 'percent' && discountValue <= 80) {
        const postsQuery =
          targetScope === 'all'
            ? await db.collection('posts').where('shopId', '==', session.shopId).limit(40).get()
            : null;
        const refs = postsQuery
          ? postsQuery.docs.map((d) => d.ref)
          : targetPostIds.map((pid) => db.collection('posts').doc(pid));
        const batch = db.batch();
        for (const ref of refs) {
          batch.set(ref, { promoPercent: discountValue, updatedAt: now }, { merge: true });
        }
        await batch.commit();
      }

      res.status(200).json({ ok: true, promoId });
      return;
    }

    if (action === 'activate_premium') {
      if (session.role !== 'vendor' || session.vendorStatus !== 'approved' || !session.shopId) {
        res.status(403).json({ error: 'Réservé aux boutiques approuvées.' });
        return;
      }
      const plan =
        body.plan === 'annual'
          ? 'annual'
          : body.plan === 'semiannual'
            ? 'semiannual'
            : 'monthly';
      const costFcfa = plan === 'annual' ? 210000 : plan === 'semiannual' ? 120000 : 25000;
      const paymentMethod =
        body.paymentMethod === 'wallet'
          ? 'wallet'
          : body.paymentMethod === 'orange_money'
            ? 'orange_money'
            : 'mtn_momo';

      await db.runTransaction(async (tx) => {
        if (paymentMethod === 'wallet') {
          const wRef = db.collection('wallets').doc(session.uid);
          const wSnap = await tx.get(wRef);
          const avail = Number(wSnap.data()?.availableFcfa ?? 0);
          if (avail < costFcfa) {
            throw new AuthError(`Solde DROPP insuffisant (${costFcfa} FCFA requis).`, 400);
          }
          tx.set(
            wRef,
            { userId: session.uid, availableFcfa: avail - costFcfa, updatedAt: now },
            { merge: true }
          );
        }

        const txId = `TX-PREM-${Date.now()}`;
        tx.set(db.collection('walletTransactions').doc(txId), {
          txId,
          userId: session.uid,
          type: 'deposit',
          amountFcfa: -costFcfa,
          methodLabel: `Boutique Premium ${plan} (${paymentMethod})`,
          referenceId: session.shopId,
          status: 'completed',
          isSimulated: true,
          createdAt: now,
        });

        tx.set(
          db.collection('shops').doc(session.shopId!),
          { isPremium: true, premiumPlan: plan, updatedAt: now },
          { merge: true }
        );
      });

      res.status(200).json({ ok: true, isPremium: true, plan });
      return;
    }

    if (action === 'update_shop_settings') {
      if (session.role !== 'vendor' || !session.shopId) {
        res.status(403).json({ error: 'Action réservée aux vendeurs.' });
        return;
      }
      const updates: Record<string, unknown> = { updatedAt: now };
      if (typeof body.name === 'string' && body.name.trim().length >= 2) {
        updates.name = body.name.trim().slice(0, 80);
      }
      if (typeof body.bio === 'string') {
        updates.bio = body.bio.trim().slice(0, 280);
      }
      if (typeof body.openingHours === 'string') {
        updates.openingHours = body.openingHours.trim().slice(0, 120);
      }
      if (typeof body.pinnedPostId === 'string') {
        updates.pinnedPostId = body.pinnedPostId.trim().slice(0, 128);
      }
      if (Array.isArray(body.warehouses)) {
        updates.warehouses = body.warehouses.slice(0, 8);
      }
      if (Array.isArray(body.partnerCarriers)) {
        updates.partnerCarriers = body.partnerCarriers.map((c) => String(c).slice(0, 60)).slice(0, 10);
      }
      if (Array.isArray(body.staffMembers)) {
        updates.staffMembers = body.staffMembers.slice(0, 10);
      }
      if (typeof body.waybillPinRequired === 'boolean') {
        updates.waybillPinRequired = body.waybillPinRequired;
      }

      await db.collection('shops').doc(session.shopId).set(updates, { merge: true });
      res.status(200).json({ ok: true, shopId: session.shopId });
      return;
    }

    if (action === 'submit_cert_dossier') {
      if (session.role !== 'vendor' && session.vendorStatus !== 'pending') {
        res.status(403).json({ error: 'Réservé aux vendeurs.' });
        return;
      }
      const rccmNumber = String(body.rccmNumber || '').trim().slice(0, 60);
      const niuNumber = String(body.niuNumber || '').trim().slice(0, 60);
      const rccmUrl = String(body.rccmUrl || '').trim().slice(0, 500);
      const niuUrl = String(body.niuUrl || '').trim().slice(0, 500);
      const requestedTier = ['standard', 'or', 'import_direct', 'officiel'].includes(
        String(body.requestedTier || '')
      )
        ? String(body.requestedTier)
        : 'or';

      const kycSnap = await db
        .collection('kycApplications')
        .where('userId', '==', session.uid)
        .limit(1)
        .get();

      if (kycSnap.empty) {
        const appId = `CERT-${Date.now().toString().slice(-6)}`;
        await db.collection('kycApplications').doc(appId).set({
          applicationId: appId,
          userId: session.uid,
          applicantName: session.displayName,
          shopName: String(body.shopName || session.displayName).slice(0, 80),
          city: session.city === 'Yaoundé' ? 'Yaoundé' : 'Douala',
          neighborhood: session.neighborhood || 'Akwa',
          category: 'Mode',
          cniNumber: rccmNumber || 'CERT-RCCM',
          cniFrontUrl: rccmUrl || 'https://dropp.cm/doc-pending',
          cniBackUrl: niuUrl || 'https://dropp.cm/doc-pending',
          selfieUrl: session.avatarUrl || 'https://dropp.cm/selfie-pending',
          rccmNumber,
          niuNumber,
          rccmUrl,
          niuUrl,
          requestedTier,
          status: 'pending',
          submittedAt: now.toDate().toISOString(),
          createdAt: now,
          updatedAt: now,
        });
      } else {
        await kycSnap.docs[0].ref.set(
          {
            rccmNumber,
            niuNumber,
            rccmUrl,
            niuUrl,
            requestedTier,
            updatedAt: now,
          },
          { merge: true }
        );
      }

      if (session.shopId) {
        await db.collection('shops').doc(session.shopId).set(
          { rccmNumber, niuNumber, updatedAt: now },
          { merge: true }
        );
      }

      res.status(200).json({ ok: true, requestedTier });
      return;
    }

    res.status(400).json({ error: 'Action commerce inconnue.' });
  } catch (err) {
    if (err instanceof AuthError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    if (err instanceof ServerConfigError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Erreur serveur lors de l’opération commerce.',
    });
  }
}
