import crypto from 'node:crypto';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import {
  AuthError,
  ServerConfigError,
  assertVerifiedSession,
  createNotificationRecord,
  extractBearerToken,
  getAdminFirestore,
  getPaymentMode,
  hashEscrowPin,
  resolveAuthoritativeSession,
  verifyEscrowPinHash,
} from '../_lib/droppAuth.ts';
import {
  POST_TOMBSTONE_MS,
  REFERRAL_BONUS_FCFA,
  calculateVendorShippingFcfa,
  canReducePostPrice,
  computeCommissionSplit,
  computePostEffectiveUnitPrice,
  computeReducedTiers,
  computeReferralDiscountFcfa,
  qualifiesForReferralReward,
  resolveOrderDeliveryMode,
  resolveShopCommissionPercent,
} from '../../src/utils/commerce.ts';
import { getUnitPriceForQty } from '../../src/utils/formatters.ts';

interface CheckoutItemInput {
  postId: string;
  variantId?: string;
  qty: number;
  isSample?: boolean;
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

  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const action = String(body.action || '');
    const db = getAdminFirestore();
    const now = Timestamp.now();

    if (action === 'record_post_engagement') {
      const postId = String(body.postId || '').trim();
      const kind = body.kind === 'share' ? 'share' : 'view';
      if (!postId || !/^[a-zA-Z0-9_-]{3,80}$/.test(postId)) {
        res.status(400).json({ error: 'postId invalide.' });
        return;
      }
      const postRef = db.collection('posts').doc(postId);
      const snap = await postRef.get();
      if (!snap.exists || snap.data()?.status !== 'published') {
        res.status(404).json({ error: 'Publication introuvable.' });
        return;
      }
      await postRef.set(
        kind === 'share'
          ? { sharesCount: FieldValue.increment(1) }
          : { viewsCount: FieldValue.increment(1) },
        { merge: true }
      );
      res.status(200).json({ ok: true, postId, kind });
      return;
    }

    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Authentification requise.' });
      return;
    }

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
      if (getPaymentMode() === 'live') {
        res.status(403).json({
          error: 'En mode LIVE, le rechargement nécessite une confirmation Mobile Money via la passerelle de paiement.',
        });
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
      const paymentMode = getPaymentMode();
      const simulateMobileSuccess = paymentMode === 'live' ? false : body.simulateMobileSuccess !== false;
      const deliveryCity = String(body.deliveryCity || '').trim();
      const rawNeighborhood = String(body.deliveryNeighborhood || '').trim();
      const deliveryLocationId = String(body.deliveryLocationId || '').trim();
      const deliveryPhone = String(body.deliveryPhone || '').trim();
      const carrierMapRaw =
        body.carrierMap && typeof body.carrierMap === 'object'
          ? (body.carrierMap as Record<string, string>)
          : {};

      if (!idempotencyKey || rawItems.length === 0) {
        res.status(400).json({ error: 'Panier vide ou clé anti-doublon manquante.' });
        return;
      }
      if (!deliveryCity || deliveryPhone.length < 8) {
        res.status(400).json({ error: 'Ville et téléphone de livraison (≥ 8 chiffres) requis.' });
        return;
      }

      const activeLocationsSnap = await db
        .collection('deliveryLocations')
        .where('active', '==', true)
        .limit(1)
        .get();
      const hasConfiguredLocations = !activeLocationsSnap.empty;

      const outcome = await db.runTransaction(async (tx) => {
        const keyRef = db.collection('idempotencyKeys').doc(`${session.uid}_${idempotencyKey}`);
        const keySnap = await tx.get(keyRef);
        if (keySnap.exists) {
          throw new AuthError('Commande déjà enregistrée (protection anti-doublon).', 409);
        }

        let resolvedLocation: Record<string, unknown> | null = null;
        if (deliveryLocationId) {
          const locSnap = await tx.get(db.collection('deliveryLocations').doc(deliveryLocationId));
          if (!locSnap.exists || locSnap.data()?.active === false) {
            throw new AuthError('Point de livraison sélectionné introuvable ou inactif.', 400);
          }
          resolvedLocation = locSnap.data() as Record<string, unknown>;
          const locCity = String(resolvedLocation.city || '').trim().toLowerCase();
          if (locCity !== deliveryCity.toLowerCase()) {
            throw new AuthError(`Ce lieu appartient à la ville de ${resolvedLocation.city}, pas ${deliveryCity}.`, 400);
          }
        }

        const deliveryNeighborhood = resolvedLocation
          ? `${String(resolvedLocation.neighborhood || '').trim()} — ${String(resolvedLocation.name || '').trim()}`.slice(0, 80)
          : rawNeighborhood || deliveryCity;

        const buyerUserSnap = await tx.get(db.collection('users').doc(session.uid));
        const buyerData = (buyerUserSnap.data() as Record<string, unknown> | undefined) || {};
        const buyerReferredBy =
          typeof buyerData.referredByCode === 'string' ? buyerData.referredByCode : undefined;
        const buyerCompletedFirst = Boolean(buyerData.hasCompletedFirstOrder);

        const settingsSnap = await tx.get(db.collection('platformConfig').doc('settings'));
        const defaultCommission = Number(settingsSnap.data()?.commissionPercent ?? 5);
        const certifiedCommission = Number(settingsSnap.data()?.certifiedCommissionPercent ?? 3.5);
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
          posterUrl: string;
        };

        const groupedByShop = new Map<
          string,
          {
            shop: Record<string, unknown>;
            items: PreparedOrderItem[];
          }
        >();

        const combinedQtyByPostId = new Map<string, number>();
        for (const rawItem of rawItems) {
          if (rawItem.isSample || rawItem.acceptedOfferId) continue;
          const pid = String(rawItem.postId || '');
          if (!pid) continue;
          const q = Math.max(1, Math.round(Number(rawItem.qty || 1)));
          combinedQtyByPostId.set(pid, (combinedQtyByPostId.get(pid) || 0) + q);
        }

        const postSalesDelta = new Map<string, number>();
        const nowMs = Date.now();

        for (const rawItem of rawItems) {
          const qty = Math.max(1, Math.round(Number(rawItem.qty || 1)));
          const isSample = Boolean(rawItem.isSample);
          const rawPostId = String(rawItem.postId || '');
          const post = postMap.get(rawPostId);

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
              posterUrl: String(rfqData.photoUrl || offerShop.avatarUrl || ''),
            });
            groupedByShop.set(offerShopId, existingGroup);
            continue;
          }

          if (!post || post.status !== 'published' || post.deletedAt || post.tombstoneUntil || post.isAvailable === false) {
            throw new AuthError(`Produit indisponible ou supprimé (${rawItem.postId}).`, 400);
          }
          const shopId = String(post.shopId || '');
          const shop = shopMap.get(shopId);
          if (!shop || shop.vendorStatus !== 'approved') {
            throw new AuthError(`Boutique suspendue ou non approuvée (${post.shopName}).`, 403);
          }

          const moq = Math.max(1, Number(post.moq ?? 1));
          const combinedPostQty = isSample ? qty : combinedQtyByPostId.get(rawPostId) || qty;
          if (!isSample && combinedPostQty < moq) {
            throw new AuthError(`Quantité totale inférieure au MOQ (${moq}) pour ${post.title}.`, 400);
          }

          const variants = Array.isArray(post.variants)
            ? (post.variants as Array<{ id: string; label: string; priceDeltaFcfa: number }>)
            : [];
          const variant =
            variants.find((v) => v.id === rawItem.variantId) ||
            variants[0] || { id: 'default', label: 'Standard', priceDeltaFcfa: 0 };

          const unitPriceFcfa = computePostEffectiveUnitPrice(
            {
              tiers: Array.isArray(post.tiers) ? (post.tiers as Array<{ minQty: number; maxQty: number | null; unitPriceFcfa: number }>) : [],
              priceFcfa: Number(post.priceFcfa ?? 0),
              samplePriceFcfa: typeof post.samplePriceFcfa === 'number' ? post.samplePriceFcfa : undefined,
              promoPercent: typeof post.promoPercent === 'number' ? post.promoPercent : undefined,
              promoExpiresAt: typeof post.promoExpiresAt === 'string' ? post.promoExpiresAt : undefined,
            },
            Number(variant.priceDeltaFcfa ?? 0),
            combinedPostQty,
            isSample,
            nowMs
          );

          if (unitPriceFcfa <= 0) {
            throw new AuthError(`Prix invalide sur ${post.title}.`, 400);
          }

          postSalesDelta.set(String(post.postId), (postSalesDelta.get(String(post.postId)) || 0) + qty);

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
          deliveryMode: 'pickup' | 'intra_city' | 'inter_city';
          commissionRatePercent: number;
          commissionFcfa: number;
          netVendorFcfa: number;
        }> = [];

        const globalOrderId = `GLB-${Date.now().toString().slice(-6)}`;
        let orderIdx = 1;
        let firstOrderDiscountApplied = false;

        for (const [shopId, group] of groupedByShop.entries()) {
          const subtotalFcfa = group.items.reduce((sum, i) => sum + i.unitPriceFcfa * i.qty, 0);
          const rawCarrier = carrierMapRaw[shopId];
          const carrierId = VALID_CARRIERS.has(rawCarrier) ? (rawCarrier as any) : undefined;
          const shopCity = String(group.shop.city || 'Douala');
          const deliveryMode = resolveOrderDeliveryMode(carrierId, shopCity, deliveryCity);

          if (deliveryMode !== 'pickup') {
            if (hasConfiguredLocations && !resolvedLocation) {
              throw new AuthError('Veuillez sélectionner un lieu de livraison prédéfini compatible.', 400);
            }
            if (resolvedLocation) {
              const allowedCarriers = Array.isArray(resolvedLocation.carrierIds)
                ? (resolvedLocation.carrierIds as string[])
                : [];
              if (carrierId && allowedCarriers.length > 0 && !allowedCarriers.includes(carrierId)) {
                throw new AuthError(`Le lieu « ${resolvedLocation.name} » n’est pas compatible avec le transporteur choisi.`, 400);
              }
            }
          }

          const shippingFeeFcfa = calculateVendorShippingFcfa(subtotalFcfa, shopCity, deliveryCity, {
            carrierId,
          });

          const referralDiscountFcfa = !firstOrderDiscountApplied
            ? computeReferralDiscountFcfa(subtotalFcfa, buyerReferredBy, buyerCompletedFirst)
            : 0;
          if (referralDiscountFcfa > 0) firstOrderDiscountApplied = true;

          const totalFcfa = Math.max(0, subtotalFcfa + shippingFeeFcfa - referralDiscountFcfa);
          const shopCommissionRate = resolveShopCommissionPercent(
            {
              isCertified: Boolean(group.shop.isCertified),
              isPremium: Boolean(group.shop.isPremium),
              premiumUntil: typeof group.shop.premiumUntil === 'string' ? group.shop.premiumUntil : undefined,
            },
            {
              commissionPercent: defaultCommission,
              certifiedCommissionPercent: certifiedCommission,
              premiumCommissionPercent: premiumCommission,
            },
            nowMs
          );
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
            deliveryMode,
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

        const isAwaitingMobileGateway = paymentMethod !== 'wallet' && paymentMode === 'live';
        const isMobileFailure = paymentMethod !== 'wallet' && !isAwaitingMobileGateway && !simulateMobileSuccess;
        const holdForMobile = isAwaitingMobileGateway || isMobileFailure;

        for (const ord of preparedOrders) {
          const needsProofCode =
            !holdForMobile && (ord.deliveryMode === 'intra_city' || ord.deliveryMode === 'pickup');
          const proofCode = needsProofCode ? String(crypto.randomInt(1000, 10000)) : undefined;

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
            deliveryMode: ord.deliveryMode,
            ...(resolvedLocation && ord.deliveryMode !== 'pickup'
              ? {
                  deliveryLocationId: String(resolvedLocation.locationId || deliveryLocationId),
                  deliveryLocationName: String(resolvedLocation.name || ''),
                  deliveryLocationType: resolvedLocation.type === 'agence' ? 'agence' : 'relais',
                }
              : {}),
            ...(proofCode ? { deliveryProofCode: proofCode } : {}),
            commissionRatePercent: ord.commissionRatePercent,
            commissionFcfa: ord.commissionFcfa,
            netVendorFcfa: ord.netVendorFcfa,
            paymentMethod,
            isSimulatedPayment: paymentMode !== 'live',
            escrowStatus: 'held',
            status: holdForMobile ? 'awaiting_payment' : 'pending',
            deliveryCity,
            deliveryNeighborhood,
            deliveryPhone,
            idempotencyKey,
            createdAt: now,
            updatedAt: now,
          });

          if (!holdForMobile && ord.vendorOwnerId) {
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

        if (!holdForMobile) {
          for (const [pid, delta] of postSalesDelta.entries()) {
            const existingPost = postMap.get(pid);
            const curSales = Number(existingPost?.salesCount ?? 0);
            tx.set(
              db.collection('posts').doc(pid),
              { salesCount: curSales + delta, updatedAt: now },
              { merge: true }
            );
          }
        }

        if (isAwaitingMobileGateway) {
          return {
            ok: true as const,
            awaitingPayment: true as const,
            globalOrderId,
            grandTotal,
            orderCount: preparedOrders.length,
            preparedOrders,
          };
        }

        if (isMobileFailure) {
          return {
            ok: false as const,
            awaitingPayment: false as const,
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
          isSimulated: paymentMode !== 'live',
          createdAt: now,
        });

        return {
          ok: true as const,
          awaitingPayment: false as const,
          globalOrderId,
          grandTotal,
          orderCount: preparedOrders.length,
          preparedOrders,
        };
      });

      if (outcome.ok && !outcome.awaitingPayment) {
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
        awaitingPayment: outcome.awaitingPayment,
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
      const paymentMode = getPaymentMode();
      const simulateMobileSuccess = paymentMode === 'live' ? false : body.simulateMobileSuccess !== false;
      if (!orderId) {
        res.status(400).json({ error: 'orderId requis.' });
        return;
      }
      if (paymentMethod !== 'wallet' && paymentMode === 'live') {
        res.status(400).json({
          error: 'En mode LIVE, finalisez le paiement Mobile Money via la passerelle avant confirmation.',
          awaitingPayment: true,
        });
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

        const mode = String(order.deliveryMode || '');
        const needsProofCode =
          !order.deliveryProofCode &&
          (mode === 'intra_city' ||
            mode === 'pickup' ||
            (!mode && !['finexs', 'danay', 'touristique'].includes(String(order.carrierName || ''))));

        tx.set(
          orderRef,
          {
            status: 'pending',
            paymentMethod,
            ...(needsProofCode ? { deliveryProofCode: String(crypto.randomInt(1000, 10000)) } : {}),
            updatedAt: now,
          },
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
        const orderItems = Array.isArray(order.items) ? (order.items as Array<{ postId?: string }>) : [];
        const itemPostIds = Array.from(
          new Set(orderItems.map((i) => String(i.postId || '')).filter((id) => id && !id.startsWith('offer-') && !id.startsWith('rfq-')))
        );
        if (itemPostIds.length > 0) {
          const itemPostSnaps = await Promise.all(
            itemPostIds.map((pid) => tx.get(db.collection('posts').doc(pid)))
          );
          const hasDeletedItem = itemPostSnaps.some(
            (s) => s.exists && Boolean(s.data()?.deletedAt || s.data()?.tombstoneUntil)
          );
          if (hasDeletedItem) {
            throw new AuthError(
              'Annulation impossible : un produit de cette commande a été supprimé (non annulable).',
              400
            );
          }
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
            subtotalFcfa: subtotal,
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

        const nowIso = now.toDate().toISOString();
        tx.set(
          orderRef,
          {
            status: 'delivered',
            escrowStatus: 'released',
            deliveredAt: order.deliveredAt || nowIso,
            buyerReceivedAt: nowIso,
            escrowReleasedAt: nowIso,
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
          title: `Prime parrainage +${REFERRAL_BONUS_FCFA.toLocaleString('fr-FR')} FCFA créditée`,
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
      const courierName = typeof body.courierName === 'string' ? body.courierName.trim().slice(0, 80) : undefined;
      const courierPhone = typeof body.courierPhone === 'string' ? body.courierPhone.trim().slice(0, 32) : undefined;
      const waybillNumber = typeof body.waybillNumber === 'string' ? body.waybillNumber.trim().slice(0, 60) : undefined;
      const waybillPhotoUrl = typeof body.waybillPhotoUrl === 'string' ? body.waybillPhotoUrl.trim().slice(0, 500) : undefined;
      const sealCode = typeof body.sealCode === 'string' ? body.sealCode.trim().slice(0, 40) : undefined;
      const nowIso = now.toDate().toISOString();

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

        const mode = String(order.deliveryMode || 'intra_city');
        if (nextStatus === 'delivering') {
          if (mode === 'intra_city') {
            if (!courierName || !courierPhone || courierPhone.replace(/\D/g, '').length < 8) {
              throw new AuthError('Nom et téléphone du livreur requis pour démarrer le suivi en ville.', 400);
            }
          } else if (mode === 'inter_city') {
            if (!(carrierName || order.carrierName) || !(waybillNumber || sealCode || order.waybillNumber || order.sealCode)) {
              throw new AuthError('Agence et numéro de bordereau requis pour une expédition inter-villes.', 400);
            }
          }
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
            ...(courierName ? { courierName } : {}),
            ...(courierPhone ? { courierPhone } : {}),
            ...(waybillNumber ? { waybillNumber } : {}),
            ...(waybillPhotoUrl ? { waybillPhotoUrl } : {}),
            ...(sealCode ? { sealCode } : {}),
            ...(nextStatus === 'confirmed' ? { confirmedAt: nowIso } : {}),
            ...(nextStatus === 'delivering' ? { shippedAt: nowIso } : {}),
            ...(nextStatus === 'delivered' ? { deliveredAt: nowIso } : {}),
            updatedAt: now,
          },
          { merge: true }
        );
        return { buyerId };
      });

      if (info.buyerId) {
        const statusTitles: Record<string, string> = {
          confirmed: 'Commande préparée par le grossiste',
          delivering: courierName ? `Remis au livreur (${courierName})` : 'Colis remis au transporteur',
          delivered: 'Livraison signalée — confirmez pour libérer le séquestre',
          cancelled: 'Commande annulée & remboursée',
        };
        await createNotificationRecord(db, {
          userId: info.buyerId,
          category: 'orders',
          title: statusTitles[nextStatus] || 'Mise à jour commande',
          body: courierName
            ? `Commande ${orderId} confiée à ${courierName} (${courierPhone}). Préparez votre code à 4 chiffres.`
            : `Commande ${orderId} mise à jour.`,
          linkRoute: 'profile',
          targetId: orderId,
        });
      }

      res.status(200).json({ ok: true, orderId, status: nextStatus });
      return;
    }

    if (action === 'verify_delivery_proof_code') {
      if (session.role !== 'vendor' || session.vendorStatus !== 'approved') {
        res.status(403).json({ error: 'Réservé aux vendeurs approuvés.' });
        return;
      }
      const orderId = String(body.orderId || '').trim();
      const code = String(body.code || '').trim();
      if (!orderId || !/^\d{4}$/.test(code)) {
        res.status(400).json({ error: 'Code à 4 chiffres requis.' });
        return;
      }
      const nowIso = now.toDate().toISOString();
      const result = await db.runTransaction(async (tx) => {
        const orderRef = db.collection('orders').doc(orderId);
        const orderSnap = await tx.get(orderRef);
        if (!orderSnap.exists) throw new AuthError('Commande introuvable.', 404);
        const ord = orderSnap.data() as Record<string, unknown>;
        if (ord.vendorOwnerId !== session.uid) throw new AuthError('Accès refusé.', 403);
        if (ord.status === 'cancelled' || ord.status === 'awaiting_payment') {
          throw new AuthError('Commande non livrable.', 400);
        }
        const expectedCode = String(ord.deliveryProofCode || '');
        if (!expectedCode || expectedCode !== code) {
          throw new AuthError('Code de remise incorrect.', 400);
        }
        tx.set(
          orderRef,
          {
            status: 'delivered',
            proofValidatedAt: nowIso,
            deliveredAt: ord.deliveredAt || nowIso,
            shippedAt: ord.shippedAt || nowIso,
            updatedAt: now,
          },
          { merge: true }
        );
        return { buyerId: String(ord.buyerId || '') };
      });
      if (result.buyerId) {
        await createNotificationRecord(db, {
          userId: result.buyerId,
          category: 'orders',
          title: 'Code de réception validé',
          body: `La remise du colis ${orderId} a été confirmée. Confirmez « Reçu » pour libérer immédiatement les fonds.`,
          linkRoute: 'profile',
          targetId: orderId,
        });
      }
      res.status(200).json({ ok: true, orderId, proofValidatedAt: nowIso });
      return;
    }

    if (action === 'mark_arrived_at_agency') {
      if (session.role !== 'vendor' || session.vendorStatus !== 'approved') {
        res.status(403).json({ error: 'Réservé aux vendeurs approuvés.' });
        return;
      }
      const orderId = String(body.orderId || '').trim();
      const waybillNumber = typeof body.waybillNumber === 'string' ? body.waybillNumber.trim().slice(0, 60) : undefined;
      const waybillPhotoUrl = typeof body.waybillPhotoUrl === 'string' ? body.waybillPhotoUrl.trim().slice(0, 500) : undefined;
      const carrierName = typeof body.carrierName === 'string' ? body.carrierName.trim().slice(0, 80) : undefined;
      if (!orderId) {
        res.status(400).json({ error: 'orderId requis.' });
        return;
      }
      const nowIso = now.toDate().toISOString();
      const result = await db.runTransaction(async (tx) => {
        const orderRef = db.collection('orders').doc(orderId);
        const orderSnap = await tx.get(orderRef);
        if (!orderSnap.exists) throw new AuthError('Commande introuvable.', 404);
        const ord = orderSnap.data() as Record<string, unknown>;
        if (ord.vendorOwnerId !== session.uid) throw new AuthError('Accès refusé.', 403);
        const finalWaybill = waybillNumber || String(ord.waybillNumber || ord.sealCode || '');
        if (!finalWaybill) {
          throw new AuthError('Numéro de bordereau requis avant de signaler l’arrivée à l’agence.', 400);
        }
        const finalCarrier = carrierName || String(ord.carrierName || 'Agence');
        tx.set(
          orderRef,
          {
            status: 'delivered',
            carrierName: finalCarrier,
            waybillNumber: finalWaybill,
            ...(waybillPhotoUrl ? { waybillPhotoUrl } : {}),
            shippedAt: ord.shippedAt || nowIso,
            arrivedAtAgencyAt: nowIso,
            deliveredAt: ord.deliveredAt || nowIso,
            updatedAt: now,
          },
          { merge: true }
        );
        return {
          buyerId: String(ord.buyerId || ''),
          carrier: finalCarrier,
          waybill: finalWaybill,
        };
      });
      if (result.buyerId) {
        await createNotificationRecord(db, {
          userId: result.buyerId,
          category: 'orders',
          title: `Colis arrivé à l'agence (${result.carrier})`,
          body: `Commande ${orderId} · Bordereau ${result.waybill}. Confirmez « Retiré » après récupération.`,
          linkRoute: 'profile',
          targetId: orderId,
        });
      }
      res.status(200).json({ ok: true, orderId, arrivedAtAgencyAt: nowIso });
      return;
    }

    if (action === 'assign_order_tracking') {
      if (session.role !== 'vendor' || session.vendorStatus !== 'approved') {
        res.status(403).json({ error: 'Réservé aux vendeurs approuvés.' });
        return;
      }
      const orderId = String(body.orderId || '').trim();
      const carrierName = String(body.carrierName || '').trim().slice(0, 80);
      const courierName = String(body.courierName || '').trim().slice(0, 80);
      const courierPhone = String(body.courierPhone || '').trim().slice(0, 32);
      const waybillNumber = String(body.waybillNumber || '').trim().slice(0, 60);
      const waybillPhotoUrl = String(body.waybillPhotoUrl || '').trim().slice(0, 500);
      const sealCode = String(body.sealCode || '').trim().slice(0, 40);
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
          ...(courierName ? { courierName } : {}),
          ...(courierPhone ? { courierPhone } : {}),
          ...(waybillNumber ? { waybillNumber } : {}),
          ...(waybillPhotoUrl ? { waybillPhotoUrl } : {}),
          ...(sealCode ? { sealCode } : {}),
          updatedAt: now,
        },
        { merge: true }
      );
      res.status(200).json({ ok: true, orderId });
      return;
    }

    // Downward-only price reduction (#47) — also scales wholesale tiers & sample price downward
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
      const postData = postSnap.data() as Record<string, unknown>;
      const oldPrice = Number(postData.priceFcfa ?? 0);
      if (!canReducePostPrice(oldPrice, newPriceFcfa)) {
        res.status(400).json({
          error: `Modification refusée : le prix ne peut être ajusté qu’à la baisse (< ${oldPrice} FCFA et ≥ 500 FCFA).`,
        });
        return;
      }

      const existingTiers = Array.isArray(postData.tiers)
        ? (postData.tiers as Array<{ minQty: number; maxQty: number | null; unitPriceFcfa: number }>)
        : [];
      const updatedTiers = computeReducedTiers(existingTiers, oldPrice, newPriceFcfa);

      const oldSamplePrice = Number(postData.samplePriceFcfa ?? 0);
      const updatedSamplePrice =
        oldSamplePrice > 0 && oldPrice > 0
          ? Math.min(
              oldSamplePrice,
              Math.max(500, Math.round((oldSamplePrice * newPriceFcfa) / oldPrice))
            )
          : undefined;

      await postRef.set(
        {
          priceFcfa: newPriceFcfa,
          ...(existingTiers.length > 0 ? { tiers: updatedTiers } : {}),
          ...(updatedSamplePrice !== undefined ? { samplePriceFcfa: updatedSamplePrice } : {}),
          updatedAt: now,
        },
        { merge: true }
      );
      res.status(200).json({
        ok: true,
        postId,
        priceFcfa: newPriceFcfa,
        ...(existingTiers.length > 0 ? { tiers: updatedTiers } : {}),
        ...(updatedSamplePrice !== undefined ? { samplePriceFcfa: updatedSamplePrice } : {}),
      });
      return;
    }

    // 14-day soft-delete tombstone (#47) — irreversible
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
      const existingData = postSnap.data() as Record<string, unknown>;
      if (existingData.deletedAt) {
        res.status(200).json({
          ok: true,
          postId,
          deletedAt: existingData.deletedAt,
          tombstoneUntil: existingData.tombstoneUntil,
        });
        return;
      }
      const deletedAt = new Date().toISOString();
      const tombstoneUntil = new Date(Date.now() + POST_TOMBSTONE_MS).toISOString();
      await postRef.set({ deletedAt, tombstoneUntil, isAvailable: false, updatedAt: now }, { merge: true });
      res.status(200).json({ ok: true, postId, deletedAt, tombstoneUntil });
      return;
    }

    if (action === 'update_post_details') {
      if (session.role !== 'vendor' || session.vendorStatus !== 'approved') {
        res.status(403).json({ error: 'Action réservée aux vendeurs approuvés.' });
        return;
      }
      const postId = String(body.postId || '').trim();
      const description = String(body.description || '').trim().slice(0, 500);
      if (description.length < 3) {
        res.status(400).json({ error: 'Description requise (minimum 3 caractères).' });
        return;
      }
      const postRef = db.collection('posts').doc(postId);
      const postSnap = await postRef.get();
      if (!postSnap.exists || postSnap.data()?.ownerId !== session.uid) {
        res.status(403).json({ error: 'Publication introuvable ou accès refusé.' });
        return;
      }
      const postData = postSnap.data() as Record<string, unknown>;
      if (postData.deletedAt || postData.status === 'rejected') {
        res.status(400).json({ error: 'Publication supprimée ou rejetée non modifiable.' });
        return;
      }
      await postRef.set({ description, updatedAt: now }, { merge: true });
      res.status(200).json({ ok: true, postId, description });
      return;
    }

    if (action === 'toggle_post_availability') {
      if (session.role !== 'vendor' || session.vendorStatus !== 'approved') {
        res.status(403).json({ error: 'Action réservée aux vendeurs approuvés.' });
        return;
      }
      const postId = String(body.postId || '').trim();
      const isAvailable = Boolean(body.isAvailable);
      const postRef = db.collection('posts').doc(postId);
      const postSnap = await postRef.get();
      if (!postSnap.exists || postSnap.data()?.ownerId !== session.uid) {
        res.status(403).json({ error: 'Publication introuvable ou accès refusé.' });
        return;
      }
      const postData = postSnap.data() as Record<string, unknown>;
      if (postData.deletedAt || postData.status === 'rejected') {
        res.status(400).json({ error: 'Publication supprimée ou rejetée non modifiable.' });
        return;
      }
      await postRef.set({ isAvailable, updatedAt: now }, { merge: true });
      res.status(200).json({ ok: true, postId, isAvailable });
      return;
    }

    if (action === 'archive_post') {
      if (session.role !== 'vendor' || session.vendorStatus !== 'approved') {
        res.status(403).json({ error: 'Action réservée aux vendeurs approuvés.' });
        return;
      }
      const postId = String(body.postId || '').trim();
      const archived = Boolean(body.archived);
      const postRef = db.collection('posts').doc(postId);
      const postSnap = await postRef.get();
      if (!postSnap.exists || postSnap.data()?.ownerId !== session.uid) {
        res.status(403).json({ error: 'Publication introuvable ou accès refusé.' });
        return;
      }
      const postData = postSnap.data() as Record<string, unknown>;
      if (postData.deletedAt || postData.status === 'rejected') {
        res.status(400).json({ error: 'Publication supprimée ou rejetée non modifiable.' });
        return;
      }
      if (archived) {
        const archivedAt = new Date().toISOString();
        await postRef.set({ status: 'archived', archivedAt, updatedAt: now }, { merge: true });
        res.status(200).json({ ok: true, postId, status: 'archived', archivedAt });
      } else {
        const shopSnap = session.shopId ? await db.collection('shops').doc(session.shopId).get() : null;
        const nextStatus = shopSnap?.data()?.isCertified ? 'published' : 'pending';
        await postRef.set(
          { status: nextStatus, archivedAt: FieldValue.delete(), updatedAt: now },
          { merge: true }
        );
        res.status(200).json({ ok: true, postId, status: nextStatus });
      }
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
      const rawExp = String(body.expiresAt || '');
      const parsedExp = Date.parse(rawExp);
      const expiresAt =
        Number.isFinite(parsedExp) && parsedExp > Date.now()
          ? new Date(parsedExp).toISOString()
          : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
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
          batch.set(ref, { promoPercent: discountValue, promoExpiresAt: expiresAt, updatedAt: now }, { merge: true });
        }
        await batch.commit();
      }

      res.status(200).json({ ok: true, promoId, expiresAt });
      return;
    }

    if (action === 'deactivate_promo') {
      if (session.role !== 'vendor' || session.vendorStatus !== 'approved' || !session.shopId) {
        res.status(403).json({ error: 'Action réservée aux vendeurs approuvés.' });
        return;
      }
      const promoId = String(body.promoId || '').trim();
      const postId = String(body.postId || '').trim();
      if (postId) {
        const postRef = db.collection('posts').doc(postId);
        const postSnap = await postRef.get();
        if (!postSnap.exists || postSnap.data()?.ownerId !== session.uid) {
          res.status(403).json({ error: 'Publication introuvable ou accès refusé.' });
          return;
        }
        await postRef.set(
          { promoPercent: FieldValue.delete(), promoExpiresAt: FieldValue.delete(), updatedAt: now },
          { merge: true }
        );
        res.status(200).json({ ok: true, postId });
        return;
      }
      if (!promoId) {
        res.status(400).json({ error: 'promoId requis.' });
        return;
      }
      const promoRef = db.collection('promos').doc(promoId);
      const promoSnap = await promoRef.get();
      if (!promoSnap.exists || promoSnap.data()?.ownerId !== session.uid) {
        res.status(403).json({ error: 'Promotion introuvable ou accès refusé.' });
        return;
      }
      const promoData = promoSnap.data() as Record<string, unknown>;
      await promoRef.set({ active: false, updatedAt: now }, { merge: true });

      const targetScope = promoData.targetScope === 'selected' ? 'selected' : 'all';
      const targetPostIds = Array.isArray(promoData.targetPostIds)
        ? promoData.targetPostIds.map((id) => String(id))
        : [];
      const postsQuery =
        targetScope === 'all'
          ? await db.collection('posts').where('shopId', '==', session.shopId).limit(40).get()
          : null;
      const refs = postsQuery
        ? postsQuery.docs.map((d) => d.ref)
        : targetPostIds.map((pid) => db.collection('posts').doc(pid));
      if (refs.length > 0) {
        const batch = db.batch();
        for (const ref of refs) {
          batch.set(
            ref,
            { promoPercent: FieldValue.delete(), promoExpiresAt: FieldValue.delete(), updatedAt: now },
            { merge: true }
          );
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
      const paymentMode = getPaymentMode();
      const simulateMobileSuccess = paymentMode === 'live' ? false : body.simulateMobileSuccess !== false;
      if (paymentMode === 'live' && paymentMethod !== 'wallet') {
        res.status(400).json({
          error: 'En mode LIVE, l’abonnement Premium Mobile Money est activé uniquement après confirmation du paiement.',
          awaitingPayment: true,
        });
        return;
      }
      if (paymentMethod !== 'wallet' && !simulateMobileSuccess) {
        res.status(402).json({ error: 'Paiement Mobile Money refusé lors de la souscription Premium.' });
        return;
      }

      const expDate = new Date();
      if (plan === 'annual') {
        expDate.setFullYear(expDate.getFullYear() + 1);
      } else if (plan === 'semiannual') {
        expDate.setMonth(expDate.getMonth() + 6);
      } else {
        expDate.setMonth(expDate.getMonth() + 1);
      }
      const premiumUntil = expDate.toISOString();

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
          isSimulated: paymentMode !== 'live',
          createdAt: now,
        });

        tx.set(
          db.collection('shops').doc(session.shopId!),
          { isPremium: true, premiumPlan: plan, premiumUntil, updatedAt: now },
          { merge: true }
        );
      });

      res.status(200).json({ ok: true, isPremium: true, plan, premiumUntil });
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
      if (typeof body.waybillPinRequired === 'boolean') {
        updates.waybillPinRequired = body.waybillPinRequired;
      }
      if (
        typeof body.shopLat === 'number' &&
        typeof body.shopLng === 'number' &&
        Number.isFinite(body.shopLat) &&
        Number.isFinite(body.shopLng) &&
        body.shopLat >= -90 &&
        body.shopLat <= 90 &&
        body.shopLng >= -180 &&
        body.shopLng <= 180
      ) {
        updates.shopLat = Number(body.shopLat.toFixed(6));
        updates.shopLng = Number(body.shopLng.toFixed(6));
        updates.gpsUpdatedAt = now.toDate().toISOString();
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
