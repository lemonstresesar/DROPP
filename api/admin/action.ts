import { Timestamp } from 'firebase-admin/firestore';
import {
  AuthError,
  ServerConfigError,
  assertAdminSession,
  createNotificationRecord,
  extractBearerToken,
  getAdminAuth,
  getAdminFirestore,
} from '../_lib/droppAuth.js';
import { computeCommissionSplit, resolveEscrowOnDispute } from '../../src/utils/commerce.js';

const ALL_CATEGORIES = ['Mode', 'Électronique', 'Beauté', 'Alimentation', 'Maison', 'Autre'] as const;

function sanitizeShopId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 64);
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
    const adminSession = await assertAdminSession(token);
    const db = getAdminFirestore();
    const auth = getAdminAuth();
    const body = (req.body || {}) as Record<string, unknown>;
    const action = String(body.action || '');
    const now = Timestamp.now();

    const writeAuditLog = async (
      entry: {
        action: string;
        targetType: 'user' | 'shop' | 'kyc' | 'post' | 'dispute' | 'withdrawal' | 'settings' | 'container' | 'location';
        targetId: string;
        details: string;
      }
    ) => {
      const logId = `LOG-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      await db.collection('auditLogs').doc(logId).set({
        logId,
        actorId: adminSession.uid,
        actorName: adminSession.displayName,
        ...entry,
        createdAt: now,
      });
    };

    if (action === 'review_kyc') {
      const applicationId = String(body.applicationId || '').trim();
      const decision = body.decision === 'approved' ? 'approved' : body.decision === 'rejected' ? 'rejected' : '';
      const rejectionReason = typeof body.rejectionReason === 'string' ? body.rejectionReason.trim().slice(0, 240) : '';
      const certTier = ['standard', 'or', 'import_direct', 'officiel'].includes(String(body.certTier || ''))
        ? String(body.certTier)
        : undefined;
      const beacCeilingFcfa =
        body.beacCeilingFcfa !== undefined ? Math.max(0, Number(body.beacCeilingFcfa)) : undefined;
      const auditStatus = ['none', 'field_audit_scheduled', 'field_audit_passed'].includes(
        String(body.auditStatus || '')
      )
        ? String(body.auditStatus)
        : undefined;

      if (!applicationId || (!decision && !auditStatus)) {
        res.status(400).json({ error: 'Paramètres KYC invalides.' });
        return;
      }

      if (!decision && auditStatus) {
        const kycRef = db.collection('kycApplications').doc(applicationId);
        await kycRef.set(
          {
            auditStatus,
            ...(beacCeilingFcfa !== undefined ? { beacCeilingFcfa } : {}),
            updatedAt: now,
          },
          { merge: true }
        );
        await writeAuditLog({
          action: `Audit terrain KYC : ${auditStatus}`,
          targetType: 'kyc',
          targetId: applicationId,
          details: `Statut audit ${auditStatus}`,
        });
        res.status(200).json({ ok: true, applicationId, auditStatus });
        return;
      }

      const result = await db.runTransaction(async (tx) => {
        const kycRef = db.collection('kycApplications').doc(applicationId);
        const kycSnap = await tx.get(kycRef);
        if (!kycSnap.exists) {
          throw new AuthError('Dossier KYC introuvable.', 404);
        }
        const kyc = kycSnap.data() as Record<string, unknown>;
        const targetUid = String(kyc.userId || '');
        if (!targetUid) {
          throw new AuthError('Identifiant utilisateur manquant sur le dossier KYC.', 400);
        }

        const userRef = db.collection('users').doc(targetUid);
        const userSnap = await tx.get(userRef);
        const userData = (userSnap.data() as Record<string, unknown> | undefined) || {};

        if (decision === 'approved') {
          const shopId =
            (typeof userData.shopId === 'string' && userData.shopId) ||
            sanitizeShopId(`shop-${targetUid.slice(0, 12)}`);
          const shopRef = db.collection('shops').doc(shopId);
          const shopSnap = await tx.get(shopRef);

          const shopName = String(kyc.shopName || userData.displayName || 'Boutique DROPP').slice(0, 80);
          const handleBase = shopName.toLowerCase().replace(/[^a-z0-9]+/g, '') || targetUid.slice(0, 8);
          const city = kyc.city === 'Yaoundé' ? 'Yaoundé' : 'Douala';
          const neighborhood = String(kyc.neighborhood || userData.neighborhood || (city === 'Yaoundé' ? 'Bastos' : 'Akwa')).slice(0, 80);
          const category = ALL_CATEGORIES.includes(String(kyc.category) as typeof ALL_CATEGORIES[number])
            ? String(kyc.category)
            : 'Mode';

          tx.set(
            kycRef,
            {
              status: 'approved',
              rejectionReason: '',
              ...(auditStatus ? { auditStatus } : {}),
              ...(beacCeilingFcfa !== undefined ? { beacCeilingFcfa } : {}),
              updatedAt: now,
            },
            { merge: true }
          );

          tx.set(
            userRef,
            {
              role: 'vendor',
              vendorStatus: 'approved',
              shopId,
              updatedAt: now,
            },
            { merge: true }
          );

          if (!shopSnap.exists) {
            tx.set(shopRef, {
              shopId,
              ownerId: targetUid,
              name: shopName,
              handle: `@${handleBase.slice(0, 24)}`,
              city,
              neighborhood,
              category,
              isCertified: Boolean(userData.isCertified),
              ...(certTier ? { certTier } : {}),
              ...(beacCeilingFcfa !== undefined ? { beacCeilingFcfa } : {}),
              isPremium: false,
              vendorStatus: 'approved',
              memberSinceYear: new Date().getFullYear(),
              rating: 5,
              salesCount: 0,
              responseRate: 100,
              followersCount: 0,
              followingCount: 0,
              likesCount: 0,
              avatarUrl: String(kyc.selfieUrl || userData.avatarUrl || ''),
              bio: `${shopName} — Fournisseur vérifié sur DROPP (${city}).`,
              hasActiveStory: false,
              isOnline: true,
              createdAt: now,
              updatedAt: now,
            });
          } else {
            tx.set(
              shopRef,
              {
                name: shopName,
                city,
                neighborhood,
                category,
                vendorStatus: 'approved',
                ...(certTier ? { certTier } : {}),
                ...(beacCeilingFcfa !== undefined ? { beacCeilingFcfa } : {}),
                updatedAt: now,
              },
              { merge: true }
            );
          }

          return { targetUid, shopId, shopName, isCertified: Boolean(userData.isCertified) };
        }

        tx.set(
          kycRef,
          {
            status: 'rejected',
            rejectionReason: rejectionReason || 'Documents illisibles ou incomplets.',
            updatedAt: now,
          },
          { merge: true }
        );
        tx.set(
          userRef,
          {
            role: 'client',
            vendorStatus: 'rejected',
            updatedAt: now,
          },
          { merge: true }
        );
        return { targetUid, shopId: null, shopName: String(kyc.shopName || ''), isCertified: false };
      });

      await auth.setCustomUserClaims(result.targetUid, {
        role: decision === 'approved' ? 'vendor' : 'client',
        vendorStatus: decision,
        shopId: result.shopId,
        isCertified: result.isCertified,
      });

      await createNotificationRecord(db, {
        userId: result.targetUid,
        category: 'orders',
        title: decision === 'approved' ? 'Compte Grossiste Approuvé' : 'Dossier KYC refusé',
        body:
          decision === 'approved'
            ? `Félicitations ! Votre boutique ${result.shopName} est maintenant active.`
            : `Votre dossier KYC n’a pas été retenu : ${rejectionReason || 'documents incomplets'}.`,
        linkRoute: decision === 'approved' ? 'vendor' : 'profile',
      });

      await writeAuditLog({
        action: decision === 'approved' ? 'KYC approuvé' : 'KYC refusé',
        targetType: 'kyc',
        targetId: applicationId,
        details: `${result.shopName} (${result.targetUid})${rejectionReason ? ` — ${rejectionReason}` : ''}`,
      });

      res.status(200).json({ ok: true, ...result });
      return;
    }

    if (action === 'certify_shop') {
      const shopId = String(body.shopId || '').trim();
      const certified = Boolean(body.certified);
      const certTier = ['standard', 'or', 'import_direct', 'officiel'].includes(String(body.certTier || ''))
        ? String(body.certTier)
        : certified
          ? 'or'
          : 'standard';
      if (!shopId) {
        res.status(400).json({ error: 'shopId requis.' });
        return;
      }

      const shopRef = db.collection('shops').doc(shopId);
      const shopSnap = await shopRef.get();
      if (!shopSnap.exists) {
        res.status(404).json({ error: 'Boutique introuvable.' });
        return;
      }
      const shop = shopSnap.data() as Record<string, unknown>;
      const ownerId = String(shop.ownerId || '');
      const vendorStatus = String(shop.vendorStatus || 'approved');

      const postsSnap = await db.collection('posts').where('shopId', '==', shopId).limit(200).get();
      const batch = db.batch();
      batch.set(shopRef, { isCertified: certified, certTier, updatedAt: now }, { merge: true });
      if (ownerId) {
        batch.set(db.collection('users').doc(ownerId), { isCertified: certified, updatedAt: now }, { merge: true });
      }
      for (const p of postsSnap.docs) {
        batch.set(p.ref, { shopCertified: certified, updatedAt: now }, { merge: true });
      }
      await batch.commit();

      if (ownerId) {
        await auth
          .setCustomUserClaims(ownerId, {
            role: 'vendor',
            vendorStatus,
            shopId,
            isCertified: certified,
          })
          .catch(() => undefined);
      }

      await writeAuditLog({
        action: certified ? `Boutique certifiée (${certTier})` : 'Certification retirée',
        targetType: 'shop',
        targetId: shopId,
        details: String(shop.name || shopId),
      });

      res.status(200).json({ ok: true, shopId, isCertified: certified, certTier });
      return;
    }

    if (action === 'update_shop_compliance') {
      const shopId = String(body.shopId || '').trim();
      const beacCeilingFcfa = Math.max(0, Number(body.beacCeilingFcfa ?? 10000000));
      const complianceNote = typeof body.complianceNote === 'string' ? body.complianceNote.trim().slice(0, 240) : '';
      if (!shopId) {
        res.status(400).json({ error: 'shopId requis.' });
        return;
      }
      await db.collection('shops').doc(shopId).set(
        {
          beacCeilingFcfa,
          ...(complianceNote ? { complianceNote } : {}),
          updatedAt: now,
        },
        { merge: true }
      );
      await writeAuditLog({
        action: 'Plafond BEAC / conformité mis à jour',
        targetType: 'shop',
        targetId: shopId,
        details: `Plafond ${beacCeilingFcfa} FCFA${complianceNote ? ` · ${complianceNote}` : ''}`,
      });
      res.status(200).json({ ok: true, shopId, beacCeilingFcfa });
      return;
    }

    if (action === 'invite_create_user') {
      const email = String(body.email || '').trim().toLowerCase();
      const displayName = String(body.displayName || '').trim().slice(0, 80);
      const role = body.role === 'vendor' ? 'vendor' : 'client';
      const city = body.city === 'Yaoundé' ? 'Yaoundé' : 'Douala';
      const password = String(body.password || '').trim() || `Dropp#${Math.random().toString(36).slice(2, 10)}!`;
      if (!email.includes('@') || displayName.length < 2) {
        res.status(400).json({ error: 'E-mail et nom requis.' });
        return;
      }
      const userRecord = await auth.createUser({
        email,
        password,
        displayName,
        emailVerified: true,
      });
      const uid = userRecord.uid;
      const shopId = role === 'vendor' ? sanitizeShopId(`shop-${uid.slice(0, 12)}`) : undefined;
      const cleanSuffix = uid.slice(0, 6).toUpperCase().replace(/[^A-Z0-9]/g, 'X') || 'INV001';

      const batch = db.batch();
      batch.set(db.collection('users').doc(uid), {
        uid,
        displayName,
        role,
        vendorStatus: role === 'vendor' ? 'approved' : 'none',
        isCertified: false,
        city,
        neighborhood: city === 'Yaoundé' ? 'Mokolo' : 'Akwa',
        ...(shopId ? { shopId } : {}),
        referralCode: `DROPP-${cleanSuffix}`,
        createdAt: now,
        updatedAt: now,
      });
      batch.set(db.collection('users').doc(uid).collection('private').doc('info'), {
        uid,
        email,
        updatedAt: now,
      });
      batch.set(db.collection('wallets').doc(uid), {
        userId: uid,
        availableFcfa: 0,
        pendingFcfa: 0,
        referralFcfa: 0,
        updatedAt: now,
      });
      if (shopId) {
        batch.set(db.collection('shops').doc(shopId), {
          shopId,
          ownerId: uid,
          name: displayName,
          handle: `@${displayName.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 20)}`,
          city,
          neighborhood: city === 'Yaoundé' ? 'Mokolo' : 'Akwa',
          category: 'Mode',
          isCertified: false,
          isPremium: false,
          vendorStatus: 'approved',
          memberSinceYear: new Date().getFullYear(),
          rating: 5,
          salesCount: 0,
          responseRate: 100,
          followersCount: 0,
          followingCount: 0,
          likesCount: 0,
          avatarUrl: '',
          bio: `${displayName} — Compte B2B créé par DROPP HQ.`,
          isOnline: true,
          createdAt: now,
          updatedAt: now,
        });
      }
      await batch.commit();
      await auth.setCustomUserClaims(uid, {
        role,
        vendorStatus: role === 'vendor' ? 'approved' : 'none',
        shopId: shopId ?? null,
        isCertified: false,
      });

      await writeAuditLog({
        action: `Compte ${role} créé`,
        targetType: 'user',
        targetId: uid,
        details: `${displayName} (${email})`,
      });
      res.status(200).json({ ok: true, uid, email, role, shopId });
      return;
    }

    if (action === 'create_container_arrival' || action === 'update_container_arrival') {
      const containerCode = String(body.containerCode || '').trim().toUpperCase().slice(0, 40);
      const port = body.port === 'Port de Kribi (PAK)' ? 'Port de Kribi (PAK)' : 'Port de Douala (PAD)';
      const vesselName = String(body.vesselName || '').trim().slice(0, 80);
      const blNumber = String(body.blNumber || '').trim().slice(0, 60);
      const guceRef = String(body.guceRef || '').trim().slice(0, 60);
      const shopId = String(body.shopId || '').trim();
      const etaDate = String(body.etaDate || new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10));
      const demurrageRisk = ['low', 'medium', 'high'].includes(String(body.demurrageRisk || ''))
        ? String(body.demurrageRisk)
        : 'low';
      const status = ['en_mer', 'dechargement', 'dedouane', 'entrepot'].includes(String(body.status || ''))
        ? String(body.status)
        : 'en_mer';
      const linkedPostIds = Array.isArray(body.linkedPostIds)
        ? body.linkedPostIds.map((id) => String(id)).slice(0, 20)
        : [];

      const arrivalId = String(body.arrivalId || `CNT-${Date.now().toString().slice(-6)}`).trim();
      if (!containerCode || !shopId) {
        res.status(400).json({ error: 'Numéro de conteneur et boutique requis.' });
        return;
      }

      const shopSnap = await db.collection('shops').doc(shopId).get();
      const shopName = String(shopSnap.data()?.name || shopId);
      const category = String(shopSnap.data()?.category || 'Mode');

      await db.collection('containerArrivals').doc(arrivalId).set(
        {
          arrivalId,
          containerCode,
          port,
          vesselName: vesselName || 'Navire Cargo CEMAC',
          blNumber: blNumber || `BL-${arrivalId}`,
          guceRef,
          shopId,
          shopName,
          category,
          etaDate,
          demurrageRisk,
          status,
          linkedPostIds,
          createdAt: now,
        },
        { merge: true }
      );

      if (linkedPostIds.length > 0) {
        const batch = db.batch();
        for (const pid of linkedPostIds) {
          batch.set(
            db.collection('posts').doc(pid),
            {
              isContainerArrival: true,
              containerRef: containerCode,
              arrivalWindow: `${port.includes('Kribi') ? 'PAK' : 'PAD'} · ${etaDate}`,
              updatedAt: now,
            },
            { merge: true }
          );
        }
        await batch.commit();
      }

      await writeAuditLog({
        action: 'Arrivage conteneur enregistré',
        targetType: 'container',
        targetId: arrivalId,
        details: `${containerCode} (${port}) · ${shopName}`,
      });

      res.status(200).json({ ok: true, arrivalId });
      return;
    }

    if (action === 'suspend_shop') {
      const shopId = String(body.shopId || '').trim();
      const suspended = Boolean(body.suspended);
      if (!shopId) {
        res.status(400).json({ error: 'shopId requis.' });
        return;
      }

      const shopRef = db.collection('shops').doc(shopId);
      const shopSnap = await shopRef.get();
      if (!shopSnap.exists) {
        res.status(404).json({ error: 'Boutique introuvable.' });
        return;
      }
      const shop = shopSnap.data() as Record<string, unknown>;
      const ownerId = String(shop.ownerId || '');
      const nextStatus = suspended ? 'suspended' : 'approved';

      const batch = db.batch();
      batch.set(shopRef, { vendorStatus: nextStatus, updatedAt: now }, { merge: true });
      if (ownerId) {
        batch.set(
          db.collection('users').doc(ownerId),
          { role: 'vendor', vendorStatus: nextStatus, updatedAt: now },
          { merge: true }
        );
      }
      await batch.commit();

      if (ownerId) {
        await auth
          .setCustomUserClaims(ownerId, {
            role: 'vendor',
            vendorStatus: nextStatus,
            shopId,
            isCertified: Boolean(shop.isCertified),
          })
          .catch(() => undefined);
        if (suspended) {
          await auth.revokeRefreshTokens(ownerId).catch(() => undefined);
        }
      }

      await writeAuditLog({
        action: suspended ? 'Boutique suspendue' : 'Boutique réactivée',
        targetType: 'shop',
        targetId: shopId,
        details: String(shop.name || shopId),
      });

      res.status(200).json({ ok: true, shopId, vendorStatus: nextStatus });
      return;
    }

    if (action === 'moderate_post') {
      const postId = String(body.postId || '').trim();
      const status = body.status === 'rejected' ? 'rejected' : 'published';
      const moderationTags = Array.isArray(body.moderationTags)
        ? body.moderationTags.map((t) => String(t).slice(0, 60)).slice(0, 6)
        : undefined;
      if (!postId) {
        res.status(400).json({ error: 'postId requis.' });
        return;
      }
      const postRef = db.collection('posts').doc(postId);
      const postSnap = await postRef.get();
      if (!postSnap.exists) {
        res.status(404).json({ error: 'Publication introuvable.' });
        return;
      }
      await postRef.set(
        {
          status,
          ...(moderationTags ? { moderationTags } : {}),
          updatedAt: now,
        },
        { merge: true }
      );

      await writeAuditLog({
        action: status === 'rejected' ? 'Publication masquée' : 'Publication approuvée',
        targetType: 'post',
        targetId: postId,
        details: String(postSnap.data()?.title || postId),
      });

      res.status(200).json({ ok: true, postId, status });
      return;
    }

    if (action === 'resolve_dispute') {
      const disputeId = String(body.disputeId || '').trim();
      const decision =
        body.decision === 'resolved_buyer'
          ? 'resolved_buyer'
          : body.decision === 'resolved_vendor'
            ? 'resolved_vendor'
            : body.decision === 'resolved_partial'
              ? 'resolved_partial'
              : '';
      const splitBuyerPercent = Math.max(1, Math.min(99, Math.round(Number(body.splitBuyerPercent ?? 50))));
      const note = typeof body.note === 'string' ? body.note.trim().slice(0, 400) : '';
      if (!disputeId || !decision) {
        res.status(400).json({ error: 'Paramètres de litige invalides.' });
        return;
      }

      const summary = await db.runTransaction(async (tx) => {
        const disputeRef = db.collection('disputes').doc(disputeId);
        const disputeSnap = await tx.get(disputeRef);
        if (!disputeSnap.exists) {
          throw new AuthError('Litige introuvable.', 404);
        }
        const dispute = disputeSnap.data() as Record<string, unknown>;
        if (dispute.status !== 'open') {
          throw new AuthError('Ce litige a déjà été arbitré.', 409);
        }

        const orderId = String(dispute.orderId || '');
        const orderRef = db.collection('orders').doc(orderId);
        const orderSnap = await tx.get(orderRef);
        const order = (orderSnap.data() as Record<string, unknown> | undefined) || {};

        const buyerId = String(dispute.buyerId || '');
        const vendorOwnerId = String(dispute.vendorOwnerId || order.vendorOwnerId || '');
        const amountHeld = Number(dispute.amountHeldFcfa ?? order.totalFcfa ?? 0);

        const settingsSnap = await tx.get(db.collection('platformConfig').doc('settings'));
        const commissionPercent = Number(order.commissionRatePercent ?? settingsSnap.data()?.commissionPercent ?? 5);

        const resolution = resolveEscrowOnDispute(
          { amountHeldFcfa: amountHeld } as any,
          decision,
          splitBuyerPercent
        );
        const vendorSplit = computeCommissionSplit(resolution.vendorGrossReleaseFcfa, 0, commissionPercent);

        const buyerWalletRef = db.collection('wallets').doc(buyerId);
        const vendorWalletRef = vendorOwnerId ? db.collection('wallets').doc(vendorOwnerId) : null;
        const [buyerWalletSnap, vendorWalletSnap] = await Promise.all([
          tx.get(buyerWalletRef),
          vendorWalletRef ? tx.get(vendorWalletRef) : Promise.resolve(null),
        ]);

        const buyerAvail = Number(buyerWalletSnap.data()?.availableFcfa ?? 0);
        const vendorAvail = Number(vendorWalletSnap?.data()?.availableFcfa ?? 0);
        const vendorPending = Number(vendorWalletSnap?.data()?.pendingFcfa ?? 0);

        tx.set(
          disputeRef,
          {
            status: decision,
            buyerRefundFcfa: resolution.buyerWalletCreditFcfa,
            vendorReleaseFcfa: vendorSplit.netVendorFcfa,
            ...(decision === 'resolved_partial' ? { splitBuyerPercent } : {}),
            resolutionNote:
              note ||
              (decision === 'resolved_buyer'
                ? 'Remboursement intégral acheteur'
                : decision === 'resolved_partial'
                  ? `Partage amiable ${splitBuyerPercent}% acheteur / ${100 - splitBuyerPercent}% vendeur`
                  : 'Fonds libérés au fournisseur'),
            updatedAt: now,
          },
          { merge: true }
        );

        if (orderSnap.exists) {
          tx.set(
            orderRef,
            {
              status: resolution.orderStatus,
              escrowStatus: resolution.escrowStatus,
              ...(decision !== 'resolved_buyer'
                ? {
                    commissionRatePercent: vendorSplit.commissionRatePercent,
                    commissionFcfa: vendorSplit.commissionFcfa,
                    netVendorFcfa: vendorSplit.netVendorFcfa,
                  }
                : {}),
              updatedAt: now,
            },
            { merge: true }
          );
        }

        if (resolution.buyerWalletCreditFcfa > 0) {
          tx.set(
            buyerWalletRef,
            { userId: buyerId, availableFcfa: buyerAvail + resolution.buyerWalletCreditFcfa, updatedAt: now },
            { merge: true }
          );
          const bTxId = `TX-REF-${Date.now()}`;
          tx.set(db.collection('walletTransactions').doc(bTxId), {
            txId: bTxId,
            userId: buyerId,
            type: 'refund',
            amountFcfa: resolution.buyerWalletCreditFcfa,
            methodLabel: `Arbitrage litige ${disputeId}`,
            referenceId: orderId,
            status: 'completed',
            isSimulated: true,
            createdAt: now,
          });
        }

        if (vendorWalletRef) {
          tx.set(
            vendorWalletRef,
            {
              userId: vendorOwnerId,
              availableFcfa: vendorAvail + vendorSplit.netVendorFcfa,
              pendingFcfa: Math.max(0, vendorPending - amountHeld),
              updatedAt: now,
            },
            { merge: true }
          );
          if (vendorSplit.netVendorFcfa > 0) {
            const vTxId = `TX-REL-${Date.now() + 1}`;
            tx.set(db.collection('walletTransactions').doc(vTxId), {
              txId: vTxId,
              userId: vendorOwnerId,
              type: 'escrow_release',
              amountFcfa: vendorSplit.netVendorFcfa,
              methodLabel: `Arbitrage litige ${disputeId} (com. ${vendorSplit.commissionRatePercent}%)`,
              referenceId: orderId,
              status: 'completed',
              isSimulated: true,
              createdAt: now,
            });
          }
        }

        return {
          orderId,
          buyerId,
          vendorOwnerId,
          amountHeld,
          buyerRefund: resolution.buyerWalletCreditFcfa,
          vendorNet: vendorSplit.netVendorFcfa,
        };
      });

      await Promise.all([
        createNotificationRecord(db, {
          userId: summary.buyerId,
          category: 'orders',
          title: 'Litige tranché par DROPP HQ',
          body: `Dossier ${disputeId} (${summary.orderId}) : ${summary.buyerRefund} FCFA remboursés.`,
          linkRoute: 'profile',
          targetId: summary.orderId,
        }),
        createNotificationRecord(db, {
          userId: summary.vendorOwnerId,
          category: 'orders',
          title: 'Arbitrage litige clôturé',
          body: `Dossier ${disputeId} (${summary.orderId}) : ${summary.vendorNet} FCFA libérés.`,
          linkRoute: 'vendor',
          targetId: summary.orderId,
        }),
      ]);

      await writeAuditLog({
        action:
          decision === 'resolved_buyer'
            ? 'Litige remboursé client'
            : decision === 'resolved_partial'
              ? `Litige partagé (${splitBuyerPercent}% client)`
              : 'Litige libéré vendeur',
        targetType: 'dispute',
        targetId: disputeId,
        details: `Commande ${summary.orderId} · ${summary.amountHeld} FCFA`,
      });

      res.status(200).json({ ok: true, disputeId, decision });
      return;
    }

    if (action === 'user_status') {
      const targetUid = String(body.targetUid || '').trim();
      const operation = String(body.operation || '').trim();
      if (!targetUid || !['suspend', 'reactivate', 'delete'].includes(operation)) {
        res.status(400).json({ error: 'Opération utilisateur invalide.' });
        return;
      }
      if (targetUid === adminSession.uid) {
        res.status(400).json({ error: 'Action impossible sur votre propre compte Super Admin.' });
        return;
      }

      const targetAdminSnap = await db.collection('admins').doc(targetUid).get();
      if (targetAdminSnap.exists) {
        res.status(403).json({ error: 'Impossible de modifier un autre compte Super Admin.' });
        return;
      }

      const userRef = db.collection('users').doc(targetUid);
      const userSnap = await userRef.get();
      const userData = (userSnap.data() as Record<string, unknown> | undefined) || {};

      if (operation === 'suspend' || operation === 'reactivate') {
        const disabled = operation === 'suspend';
        await auth.updateUser(targetUid, { disabled }).catch(() => undefined);
        if (disabled) {
          await auth.revokeRefreshTokens(targetUid).catch(() => undefined);
        }
        await userRef.set({ disabled, updatedAt: now }, { merge: true });
        if (typeof userData.shopId === 'string' && userData.shopId && userData.role === 'vendor') {
          await db
            .collection('shops')
            .doc(userData.shopId)
            .set({ vendorStatus: disabled ? 'suspended' : 'approved', updatedAt: now }, { merge: true });
        }

        await writeAuditLog({
          action: disabled ? 'Compte utilisateur suspendu' : 'Compte utilisateur réactivé',
          targetType: 'user',
          targetId: targetUid,
          details: String(userData.displayName || targetUid),
        });

        res.status(200).json({ ok: true, targetUid, disabled });
        return;
      }

      await auth.deleteUser(targetUid).catch(() => undefined);
      const batch = db.batch();
      batch.delete(userRef);
      batch.delete(userRef.collection('private').doc('info'));
      batch.delete(db.collection('wallets').doc(targetUid));
      if (typeof userData.shopId === 'string' && userData.shopId) {
        batch.set(
          db.collection('shops').doc(userData.shopId),
          { vendorStatus: 'suspended', updatedAt: now },
          { merge: true }
        );
      }
      await batch.commit();

      await writeAuditLog({
        action: 'Compte utilisateur supprimé',
        targetType: 'user',
        targetId: targetUid,
        details: String(userData.displayName || targetUid),
      });

      res.status(200).json({ ok: true, targetUid, deleted: true });
      return;
    }

    if (action === 'review_withdrawal') {
      const requestId = String(body.requestId || '').trim();
      const decision =
        body.decision === 'approved' ? 'approved' : body.decision === 'rejected' ? 'rejected' : '';
      const note = typeof body.note === 'string' ? body.note.trim().slice(0, 240) : '';
      if (!requestId || !decision) {
        res.status(400).json({ error: 'Paramètres de retrait invalides.' });
        return;
      }

      const info = await db.runTransaction(async (tx) => {
        const reqRef = db.collection('withdrawalRequests').doc(requestId);
        const reqSnap = await tx.get(reqRef);
        if (!reqSnap.exists) {
          throw new AuthError('Demande de retrait introuvable.', 404);
        }
        const reqData = reqSnap.data() as Record<string, unknown>;
        if (reqData.status !== 'pending') {
          throw new AuthError('Ce retrait a déjà été traité.', 409);
        }

        const userId = String(reqData.userId || '');
        const amountFcfa = Number(reqData.amountFcfa ?? 0);

        tx.set(
          reqRef,
          {
            status: decision,
            note,
            reviewedAt: now,
            reviewedBy: adminSession.displayName,
          },
          { merge: true }
        );

        if (decision === 'rejected' && userId && amountFcfa > 0) {
          const walletRef = db.collection('wallets').doc(userId);
          const walletSnap = await tx.get(walletRef);
          const avail = Number(walletSnap.data()?.availableFcfa ?? 0);
          tx.set(walletRef, { userId, availableFcfa: avail + amountFcfa, updatedAt: now }, { merge: true });
          const txId = `TX-WREF-${Date.now()}`;
          tx.set(db.collection('walletTransactions').doc(txId), {
            txId,
            userId,
            type: 'refund',
            amountFcfa,
            methodLabel: `Retrait refusé (${requestId})`,
            referenceId: requestId,
            status: 'completed',
            isSimulated: true,
            createdAt: now,
          });
        }

        return { userId, amountFcfa };
      });

      await createNotificationRecord(db, {
        userId: info.userId,
        category: 'orders',
        title: decision === 'approved' ? 'Virement Mobile Money exécuté' : 'Retrait Mobile Money refusé',
        body:
          decision === 'approved'
            ? `Votre retrait ${requestId} (${info.amountFcfa} FCFA) a été validé par la trésorerie.`
            : `Votre retrait ${requestId} a été recrédité sur votre portefeuille DROPP.`,
        linkRoute: 'profile',
      });

      await writeAuditLog({
        action: decision === 'approved' ? 'Retrait Mobile Money validé' : 'Retrait Mobile Money refusé',
        targetType: 'withdrawal',
        targetId: requestId,
        details: `${info.amountFcfa} FCFA · ${info.userId}${note ? ` — ${note}` : ''}`,
      });

      res.status(200).json({ ok: true, requestId, status: decision });
      return;
    }

    if (action === 'save_delivery_location') {
      const locationId = String(body.locationId || `LOC-${Date.now().toString().slice(-6)}`).trim().replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 64);
      const name = String(body.name || '').trim().slice(0, 90);
      const validCities = ['Douala', 'Yaoundé', 'Bafoussam', 'Garoua', 'Bamenda'];
      const city = validCities.includes(String(body.city || '')) ? String(body.city) : 'Douala';
      const neighborhood = String(body.neighborhood || '').trim().slice(0, 80);
      const landmark = String(body.landmark || '').trim().slice(0, 140);
      const type = body.type === 'agence' ? 'agence' : 'relais';
      const validCarriers = ['coursier', 'finexs', 'danay', 'touristique', 'retrait_depot'];
      const carrierIds = Array.isArray(body.carrierIds)
        ? body.carrierIds.map((c) => String(c)).filter((c) => validCarriers.includes(c))
        : [];
      const active = body.active !== false;
      const rawLat = body.lat !== undefined && body.lat !== '' && body.lat !== null ? Number(body.lat) : undefined;
      const rawLng = body.lng !== undefined && body.lng !== '' && body.lng !== null ? Number(body.lng) : undefined;
      const hasValidCoords =
        rawLat !== undefined &&
        rawLng !== undefined &&
        Number.isFinite(rawLat) &&
        Number.isFinite(rawLng) &&
        rawLat >= -90 &&
        rawLat <= 90 &&
        rawLng >= -180 &&
        rawLng <= 180;

      if (!name || name.length < 2 || !neighborhood || neighborhood.length < 2) {
        res.status(400).json({ error: 'Nom du lieu et quartier requis.' });
        return;
      }

      const locData: Record<string, unknown> = {
        locationId,
        name,
        city,
        neighborhood,
        landmark: landmark || neighborhood,
        type,
        carrierIds,
        active,
        updatedAt: now,
      };
      if (hasValidCoords) {
        locData.lat = Number(rawLat!.toFixed(6));
        locData.lng = Number(rawLng!.toFixed(6));
      }
      const locRef = db.collection('deliveryLocations').doc(locationId);
      const existingLoc = await locRef.get();
      if (!existingLoc.exists) {
        locData.createdAt = now;
      }
      await locRef.set(locData, { merge: true });

      await writeAuditLog({
        action: existingLoc.exists ? 'Lieu de livraison mis à jour' : 'Lieu de livraison ajouté',
        targetType: 'location',
        targetId: locationId,
        details: `${name} (${city} · ${neighborhood} · ${type})`,
      });

      res.status(200).json({ ok: true, locationId });
      return;
    }

    if (action === 'delete_delivery_location') {
      const locationId = String(body.locationId || '').trim();
      if (!locationId) {
        res.status(400).json({ error: 'locationId requis.' });
        return;
      }
      await db.collection('deliveryLocations').doc(locationId).delete();
      await writeAuditLog({
        action: 'Lieu de livraison supprimé',
        targetType: 'location',
        targetId: locationId,
        details: locationId,
      });
      res.status(200).json({ ok: true, locationId });
      return;
    }

    if (action === 'update_settings') {
      const settingsRef = db.collection('platformConfig').doc('settings');
      const currentSnap = await settingsRef.get();
      const current = (currentSnap.data() as Record<string, unknown> | undefined) || {};

      let commissionPercent = Number(current.commissionPercent ?? 5);
      if (body.commissionPercent !== undefined) {
        const parsed = Number(body.commissionPercent);
        if (!Number.isFinite(parsed) || parsed < 0 || parsed > 30) {
          res.status(400).json({ error: 'Commission invalide (entre 0 % et 30 %).' });
          return;
        }
        commissionPercent = Math.round(parsed * 10) / 10;
      }

      const certifiedCommissionPercent =
        body.certifiedCommissionPercent !== undefined
          ? Math.round(Math.max(0, Math.min(30, Number(body.certifiedCommissionPercent))) * 10) / 10
          : Number(current.certifiedCommissionPercent ?? 3.5);
      const premiumCommissionPercent =
        body.premiumCommissionPercent !== undefined
          ? Math.round(Math.max(0, Math.min(30, Number(body.premiumCommissionPercent))) * 10) / 10
          : Number(current.premiumCommissionPercent ?? 2);
      const officialCommissionPercent =
        body.officialCommissionPercent !== undefined
          ? Math.round(Math.max(0, Math.min(30, Number(body.officialCommissionPercent))) * 10) / 10
          : Number(current.officialCommissionPercent ?? 2);
      const autoEscrowHours =
        body.autoEscrowHours !== undefined
          ? Math.max(12, Math.min(240, Number(body.autoEscrowHours)))
          : Number(current.autoEscrowHours ?? 48);
      const kycCeilingStandardFcfa =
        body.kycCeilingStandardFcfa !== undefined
          ? Math.max(0, Number(body.kycCeilingStandardFcfa))
          : Number(current.kycCeilingStandardFcfa ?? 2000000);
      const kycCeilingVerifiedFcfa =
        body.kycCeilingVerifiedFcfa !== undefined
          ? Math.max(0, Number(body.kycCeilingVerifiedFcfa))
          : Number(current.kycCeilingVerifiedFcfa ?? 10000000);

      let enabledCategories = Array.isArray(current.enabledCategories)
        ? current.enabledCategories
        : [...ALL_CATEGORIES];
      if (Array.isArray(body.enabledCategories)) {
        const filtered = body.enabledCategories
          .map((c) => String(c))
          .filter((c) => ALL_CATEGORIES.includes(c as typeof ALL_CATEGORIES[number]));
        if (filtered.length === 0) {
          res.status(400).json({ error: 'Au moins une catégorie doit rester active.' });
          return;
        }
        enabledCategories = filtered;
      }

      let announcement = current.announcement ?? null;
      if (body.announcement !== undefined) {
        if (body.announcement === null) {
          announcement = null;
        } else {
          const ann = body.announcement as Record<string, unknown>;
          announcement = {
            title: String(ann.title || '').trim().slice(0, 90),
            message: String(ann.message || '').trim().slice(0, 280),
            active: Boolean(ann.active && String(ann.message || '').trim()),
            updatedAt: now.toDate().toISOString(),
          };
        }
      }

      const nextSettings = {
        commissionPercent,
        certifiedCommissionPercent,
        premiumCommissionPercent,
        officialCommissionPercent,
        autoEscrowHours,
        kycCeilingStandardFcfa,
        kycCeilingVerifiedFcfa,
        enabledCategories,
        announcement,
        updatedAt: now,
        updatedBy: adminSession.displayName,
      };
      await settingsRef.set(nextSettings, { merge: true });

      await writeAuditLog({
        action: 'Paramètres plateforme mis à jour',
        targetType: 'settings',
        targetId: 'settings',
        details: `Com. Standard ${commissionPercent}% · Certifié ${certifiedCommissionPercent}% · Premium ${premiumCommissionPercent}% · Délai séquestre ${autoEscrowHours}h`,
      });

      res.status(200).json({
        ok: true,
        platformSettings: {
          ...nextSettings,
          updatedAt: now.toDate().toISOString(),
        },
      });
      return;
    }

    res.status(400).json({ error: 'Action admin inconnue.' });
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
      error: err instanceof Error ? err.message : 'Erreur serveur lors de l’action admin.',
    });
  }
}
