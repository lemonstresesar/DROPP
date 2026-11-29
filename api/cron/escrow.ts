import { Timestamp } from 'firebase-admin/firestore';
import { createNotificationRecord, getAdminFirestore } from '../_lib/droppAuth.js';
import {
  REFERRAL_BONUS_FCFA,
  computeCommissionSplit,
  isOrderEligibleForAutoEscrow,
  qualifiesForReferralReward,
  resolveShopCommissionPercent,
} from '../../src/utils/commerce.js';

export default async function handler(req: any, res: any) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.status(405).json({ error: 'Method Not Allowed' });
    return;
  }

  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) {
    res.status(503).json({
      error: 'CRON_SECRET non configuré : libération automatique du séquestre désactivée.',
    });
    return;
  }

  const authHeader = String(req.headers?.authorization || '');
  if (authHeader !== `Bearer ${cronSecret}`) {
    res.status(401).json({ error: 'Non autorisé.' });
    return;
  }

  try {
    const db = getAdminFirestore();
    const now = Timestamp.now();
    const nowIso = now.toDate().toISOString();
    const nowMs = now.toMillis();

    const settingsSnap = await db.collection('platformConfig').doc('settings').get();
    const settingsData = (settingsSnap.data() as Record<string, unknown> | undefined) || {};
    const autoEscrowHours = Number(settingsData.autoEscrowHours ?? 48);

    const heldSnap = await db
      .collection('orders')
      .where('escrowStatus', '==', 'held')
      .limit(200)
      .get();

    let releasedCount = 0;
    const releasedOrderIds: string[] = [];

    for (const docSnap of heldSnap.docs) {
      const ord = docSnap.data() as Record<string, unknown>;
      const eligible = isOrderEligibleForAutoEscrow(
        {
          status: ord.status as any,
          escrowStatus: ord.escrowStatus as any,
          disputeId: typeof ord.disputeId === 'string' ? ord.disputeId : undefined,
          proofValidatedAt: typeof ord.proofValidatedAt === 'string' ? ord.proofValidatedAt : undefined,
          arrivedAtAgencyAt: typeof ord.arrivedAtAgencyAt === 'string' ? ord.arrivedAtAgencyAt : undefined,
          waybillNumber: typeof ord.waybillNumber === 'string' ? ord.waybillNumber : undefined,
          sealCode: typeof ord.sealCode === 'string' ? ord.sealCode : undefined,
        },
        autoEscrowHours,
        nowMs
      );
      if (!eligible) continue;

      const orderId = docSnap.id;

      const txOutcome = await db.runTransaction(async (tx) => {
        const freshSnap = await tx.get(docSnap.ref);
        if (!freshSnap.exists) return null;
        const fresh = freshSnap.data() as Record<string, unknown>;
        if (fresh.escrowStatus !== 'held' || fresh.disputeId) return null;

        const vendorOwnerId = String(fresh.vendorOwnerId || '');
        const buyerId = String(fresh.buyerId || '');
        const buyerName = String(fresh.buyerName || 'Client');
        const shopId = String(fresh.shopId || '');
        const subtotal = Number(fresh.subtotalFcfa ?? fresh.totalFcfa ?? 0);
        const shipping = Number(fresh.shippingFeeFcfa ?? 0);
        const totalFcfa = Number(fresh.totalFcfa ?? subtotal + shipping);

        const shopRef = shopId ? db.collection('shops').doc(shopId) : null;
        const vendorWalletRef = vendorOwnerId ? db.collection('wallets').doc(vendorOwnerId) : null;
        const buyerRef = buyerId ? db.collection('users').doc(buyerId) : null;

        const [shopSnap, vendorWalletSnap, buyerSnap] = await Promise.all([
          shopRef ? tx.get(shopRef) : Promise.resolve(null),
          vendorWalletRef ? tx.get(vendorWalletRef) : Promise.resolve(null),
          buyerRef ? tx.get(buyerRef) : Promise.resolve(null),
        ]);

        const shopData = (shopSnap?.data() as Record<string, unknown> | undefined) || {};
        const resolvedRate =
          typeof fresh.commissionRatePercent === 'number'
            ? fresh.commissionRatePercent
            : resolveShopCommissionPercent(
                {
                  isCertified: Boolean(shopData.isCertified),
                  isPremium: Boolean(shopData.isPremium),
                  premiumUntil: typeof shopData.premiumUntil === 'string' ? shopData.premiumUntil : undefined,
                },
                {
                  commissionPercent: Number(settingsData.commissionPercent ?? 5),
                  certifiedCommissionPercent: Number(settingsData.certifiedCommissionPercent ?? 3.5),
                  premiumCommissionPercent: Number(settingsData.premiumCommissionPercent ?? 2),
                },
                nowMs
              );
        const split = computeCommissionSplit(subtotal, shipping, resolvedRate);

        const buyerData = (buyerSnap?.data() as Record<string, unknown> | undefined) || {};
        const referredByCode = typeof buyerData.referredByCode === 'string' ? buyerData.referredByCode : undefined;
        const hasCompletedFirstOrder = Boolean(buyerData.hasCompletedFirstOrder);

        let referrerUid: string | null = null;
        let referrerAvailFcfa = 0;
        let referrerReferralFcfa = 0;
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
          if (refDoc && refDoc.id !== buyerId) {
            referrerUid = refDoc.id;
            const refWalletSnap = await tx.get(db.collection('wallets').doc(referrerUid));
            referrerAvailFcfa = Number(refWalletSnap.data()?.availableFcfa ?? 0);
            referrerReferralFcfa = Number(refWalletSnap.data()?.referralFcfa ?? 0);
          }
        }

        tx.set(
          docSnap.ref,
          {
            status: 'delivered',
            escrowStatus: 'released',
            deliveredAt: fresh.deliveredAt || nowIso,
            buyerReceivedAt: fresh.buyerReceivedAt || nowIso,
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
          const txId = `TX-AUTREL-${Date.now()}-${releasedCount}`;
          tx.set(db.collection('walletTransactions').doc(txId), {
            txId,
            userId: vendorOwnerId,
            type: 'escrow_release',
            amountFcfa: split.netVendorFcfa,
            methodLabel: `Libération auto ${autoEscrowHours}h · ${orderId} (com. ${split.commissionRatePercent}%)`,
            referenceId: orderId,
            status: 'completed',
            isSimulated: Boolean(fresh.isSimulatedPayment),
            createdAt: now,
          });
        }

        if (shopRef && shopSnap?.exists) {
          tx.set(
            shopRef,
            { salesCount: Number(shopData.salesCount ?? 0) + 1, updatedAt: now },
            { merge: true }
          );
        }

        if (buyerRef && !hasCompletedFirstOrder) {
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
          const refTxId = `TX-BONUSA-${Date.now()}-${releasedCount}`;
          tx.set(db.collection('walletTransactions').doc(refTxId), {
            txId: refTxId,
            userId: referrerUid,
            type: 'referral_bonus',
            amountFcfa: REFERRAL_BONUS_FCFA,
            methodLabel: `Bonus parrainage (${buyerName})`,
            referenceId: orderId,
            status: 'completed',
            isSimulated: Boolean(fresh.isSimulatedPayment),
            createdAt: now,
          });
        }

        return {
          orderId,
          vendorOwnerId,
          buyerId,
          buyerName,
          netVendorFcfa: split.netVendorFcfa,
          referrerUid,
        };
      });

      if (txOutcome) {
        releasedCount += 1;
        releasedOrderIds.push(orderId);
        if (txOutcome.vendorOwnerId) {
          await createNotificationRecord(db, {
            userId: txOutcome.vendorOwnerId,
            category: 'orders',
            title: `Fonds libérés automatiquement (${autoEscrowHours}h)`,
            body: `Commande ${orderId} : +${txOutcome.netVendorFcfa} FCFA disponibles dans votre portefeuille.`,
            linkRoute: 'vendor',
            targetId: orderId,
          });
        }
        if (txOutcome.buyerId) {
          await createNotificationRecord(db, {
            userId: txOutcome.buyerId,
            category: 'orders',
            title: 'Commande clôturée',
            body: `Le délai de ${autoEscrowHours}h est écoulé : les fonds de ${orderId} ont été libérés au fournisseur.`,
            linkRoute: 'profile',
            targetId: orderId,
          });
        }
        if (txOutcome.referrerUid) {
          await createNotificationRecord(db, {
            userId: txOutcome.referrerUid,
            category: 'orders',
            title: `Prime parrainage +${REFERRAL_BONUS_FCFA.toLocaleString('fr-FR')} FCFA créditée`,
            body: `Votre filleul ${txOutcome.buyerName} vient de finaliser sa première commande.`,
            linkRoute: 'profile',
          });
        }
      }
    }

    res.status(200).json({
      ok: true,
      checkedCount: heldSnap.size,
      releasedCount,
      releasedOrderIds,
      autoEscrowHours,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Erreur serveur lors de la libération auto du séquestre.',
    });
  }
}
