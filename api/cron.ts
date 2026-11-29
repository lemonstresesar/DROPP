import { Timestamp } from 'firebase-admin/firestore';
import {
  ServerConfigError,
  createNotificationRecord,
  getAdminFirestore,
  hasAdminCredentialsConfigured,
} from './_lib/droppAuth.ts';

export default async function handler(req: any, res: any) {
  // Allow GET or POST for cron invocation
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.status(405).json({ error: 'Method Not Allowed' });
    return;
  }

  const configuredSecret = process.env.CRON_SECRET?.trim();
  const provided = String(
    req.headers?.authorization?.replace(/^Bearer\s+/i, '') ||
      req.headers?.['x-cron-secret'] ||
      req.query?.secret ||
      ''
  ).trim();

  // If CRON_SECRET is configured, enforce strict match
  if (configuredSecret && provided !== configuredSecret) {
    res.status(401).json({ error: 'CRON_SECRET non autorisé.' });
    return;
  }

  if (!hasAdminCredentialsConfigured()) {
    res.status(503).json({ error: 'Configuration Firebase Admin manquante pour le cron.' });
    return;
  }

  try {
    const db = getAdminFirestore();
    const now = Timestamp.now();
    const nowMs = Date.now();
    const autoEscrowMs = 48 * 60 * 60 * 1000; // 48h window

    // 1. Auto-release escrow for delivered orders after 48h without active dispute
    const candidateOrdersSnap = await db
      .collection('orders')
      .where('escrowStatus', '==', 'held')
      .where('status', 'in', ['delivered', 'confirmed_delivery', 'picked_up'])
      .limit(50)
      .get();

    let releasedCount = 0;
    for (const docSnap of candidateOrdersSnap.docs) {
      const ord = docSnap.data() as Record<string, unknown>;
      if (ord.disputeId) {
        // Skip orders with any active dispute
        continue;
      }
      const proofTime = ord.deliveredAt || ord.deliveryProofAt || ord.arrivedAtAgencyAt;
      if (!proofTime) continue;

      const proofMs = Date.parse(String(proofTime));
      if (Number.isNaN(proofMs) || nowMs - proofMs < autoEscrowMs) {
        continue;
      }

      const vendorOwnerId = String(ord.vendorOwnerId || '');
      const netVendorFcfa = Number(ord.netVendorFcfa ?? ord.totalFcfa ?? 0);
      const totalFcfa = Number(ord.totalFcfa ?? 0);

      await db.runTransaction(async (tx) => {
        const orderRef = docSnap.ref;
        const currentOrderSnap = await tx.get(orderRef);
        if (!currentOrderSnap.exists) return;
        const currentData = currentOrderSnap.data() as Record<string, unknown>;
        if (currentData.escrowStatus !== 'held' || currentData.disputeId) return;

        tx.set(
          orderRef,
          {
            status: 'completed',
            escrowStatus: 'released',
            autoReleasedAt: now,
            updatedAt: now,
          },
          { merge: true }
        );

        if (vendorOwnerId && netVendorFcfa > 0) {
          const vWalletRef = db.collection('wallets').doc(vendorOwnerId);
          const vWalletSnap = await tx.get(vWalletRef);
          const curAvail = Number(vWalletSnap.data()?.availableFcfa ?? 0);
          const curPending = Number(vWalletSnap.data()?.pendingFcfa ?? 0);

          tx.set(
            vWalletRef,
            {
              userId: vendorOwnerId,
              availableFcfa: curAvail + netVendorFcfa,
              pendingFcfa: Math.max(0, curPending - totalFcfa),
              updatedAt: now,
            },
            { merge: true }
          );

          const txId = `TX-AUTOREL-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
          tx.set(db.collection('walletTransactions').doc(txId), {
            txId,
            userId: vendorOwnerId,
            type: 'escrow_release',
            amountFcfa: netVendorFcfa,
            methodLabel: `Séquestre libéré automatiquement (48h)`,
            referenceId: ord.orderId,
            status: 'completed',
            isSimulated: true,
            createdAt: now,
          });
        }
      });

      if (vendorOwnerId) {
        await createNotificationRecord(db, {
          userId: vendorOwnerId,
          category: 'orders',
          title: 'Séquestre libéré automatiquement (48 h)',
          body: `Les fonds de la commande ${ord.orderId} (${netVendorFcfa} FCFA) ont été crédités à votre solde disponible.`,
          linkRoute: 'vendor',
          targetId: String(ord.orderId),
        });
      }
      releasedCount++;
    }

    // 2. Expire old promos
    const activePromosSnap = await db
      .collection('promos')
      .where('active', '==', true)
      .limit(50)
      .get();

    let expiredPromosCount = 0;
    const promoBatch = db.batch();
    for (const doc of activePromosSnap.docs) {
      const promo = doc.data() as Record<string, unknown>;
      if (promo.expiresAt && Date.parse(String(promo.expiresAt)) < nowMs) {
        promoBatch.set(doc.ref, { active: false, updatedAt: now }, { merge: true });
        expiredPromosCount++;
      }
    }
    if (expiredPromosCount > 0) {
      await promoBatch.commit();
    }

    // 3. Mark expired stories on shops (after 24h)
    const activeStoriesShopsSnap = await db
      .collection('shops')
      .where('hasActiveStory', '==', true)
      .limit(50)
      .get();

    let expiredStoriesCount = 0;
    const storyBatch = db.batch();
    for (const doc of activeStoriesShopsSnap.docs) {
      const shop = doc.data() as Record<string, unknown>;
      if (shop.storyExpiresAt && Date.parse(String(shop.storyExpiresAt)) < nowMs) {
        storyBatch.set(
          doc.ref,
          {
            hasActiveStory: false,
            storyPreviewText: null,
            storyMediaUrl: null,
            updatedAt: now,
          },
          { merge: true }
        );
        expiredStoriesCount++;
      }
    }
    if (expiredStoriesCount > 0) {
      await storyBatch.commit();
    }

    res.status(200).json({
      ok: true,
      timestamp: new Date().toISOString(),
      releasedOrders: releasedCount,
      expiredPromos: expiredPromosCount,
      expiredStories: expiredStoriesCount,
    });
  } catch (err) {
    if (err instanceof ServerConfigError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Erreur cron execution.',
    });
  }
}
