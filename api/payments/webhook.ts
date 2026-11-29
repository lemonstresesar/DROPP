import crypto from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import {
  ServerConfigError,
  createNotificationRecord,
  getAdminFirestore,
  getPaymentMode,
} from '../_lib/droppAuth.ts';

function verifyTimingSafeHexOrUtf8(provided: string, expected: string): boolean {
  if (!provided || !expected || provided.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(expected));
}

function verifyCinetPaySignature(
  body: Record<string, unknown>,
  providedToken: string,
  secretKey: string
): boolean {
  if (!providedToken || !secretKey) return false;
  // CinetPay HMAC-SHA256 signature specification (x-token header)
  const fields = [
    body.cpm_site_id,
    body.cpm_trans_id,
    body.cpm_trans_date,
    body.cpm_amount,
    body.cpm_currency,
    body.signature,
    body.payment_method,
    body.cel_phone_num,
    body.cpm_phone_prefixe,
    body.cpm_language,
    body.cpm_version,
    body.cpm_payment_config,
    body.cpm_page_action,
    body.cpm_custom,
    body.cpm_designation,
    body.cpm_error_message,
  ]
    .map((v) => String(v ?? ''))
    .join('');
  const computed = crypto.createHmac('sha256', secretKey).update(fields).digest('hex');
  return verifyTimingSafeHexOrUtf8(providedToken.toLowerCase(), computed.toLowerCase());
}

function computePremiumExpirationIso(plan: string): string {
  const now = new Date();
  if (plan === 'annual') {
    now.setFullYear(now.getFullYear() + 1);
  } else if (plan === 'semiannual') {
    now.setMonth(now.getMonth() + 6);
  } else {
    now.setMonth(now.getMonth() + 1);
  }
  return now.toISOString();
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method Not Allowed' });
    return;
  }

  try {
    const paymentMode = getPaymentMode();
    const body = (req.body || {}) as Record<string, unknown>;
    const cinetSecretKey = process.env.CINETPAY_SECRET_KEY?.trim() || '';
    const webhookSecret = process.env.MOMO_WEBHOOK_SECRET?.trim() || '';

    const providedXToken = String(req.headers?.['x-token'] || '').trim();
    const providedCustomSecret = String(req.headers?.['x-dropp-webhook-secret'] || '').trim();

    if (paymentMode === 'live') {
      if (!cinetSecretKey && !webhookSecret) {
        res.status(503).json({
          error: 'Webhook en mode LIVE non configuré (CINETPAY_SECRET_KEY ou MOMO_WEBHOOK_SECRET requis).',
        });
        return;
      }

      const validCinetSig = Boolean(
        cinetSecretKey && verifyCinetPaySignature(body, providedXToken, cinetSecretKey)
      );
      const validCustomSecret = Boolean(
        webhookSecret &&
          (verifyTimingSafeHexOrUtf8(providedCustomSecret, webhookSecret) ||
            verifyTimingSafeHexOrUtf8(providedXToken, webhookSecret))
      );

      if (!validCinetSig && !validCustomSecret) {
        res.status(401).json({ error: 'Signature webhook obligatoire invalide.' });
        return;
      }
    } else if (webhookSecret && (providedCustomSecret || providedXToken)) {
      const validCustomSecret =
        verifyTimingSafeHexOrUtf8(providedCustomSecret, webhookSecret) ||
        verifyTimingSafeHexOrUtf8(providedXToken, webhookSecret);
      const validCinetSig = Boolean(
        cinetSecretKey && verifyCinetPaySignature(body, providedXToken, cinetSecretKey)
      );
      if (!validCustomSecret && !validCinetSig) {
        res.status(401).json({ error: 'Signature webhook invalide.' });
        return;
      }
    }

    const transactionId = String(body.cpm_trans_id || body.transactionId || '').trim();
    const statusRaw = String(body.cpm_result || body.status || '').toUpperCase();
    let isSuccess = statusRaw === '00' || statusRaw === 'ACCEPTED' || statusRaw === 'SUCCESS';

    if (!transactionId) {
      res.status(400).json({ error: 'transactionId manquant.' });
      return;
    }

    const db = getAdminFirestore();
    const intentRef = db.collection('paymentIntents').doc(transactionId);
    const intentSnap = await intentRef.get();
    if (!intentSnap.exists) {
      res.status(404).json({ error: 'Intention de paiement introuvable.' });
      return;
    }

    const intent = intentSnap.data() as Record<string, unknown>;
    if (intent.status === 'completed') {
      res.status(200).json({ ok: true, idempotent: true });
      return;
    }

    const expectedAmount = Math.round(Number(intent.amountFcfa ?? 0));
    const cinetApiKey = process.env.CINETPAY_API_KEY?.trim();
    const cinetSiteId = process.env.CINETPAY_SITE_ID?.trim();

    if (paymentMode === 'live' && (intent.provider === 'cinetpay' || (cinetApiKey && cinetSiteId))) {
      if (!cinetApiKey || !cinetSiteId) {
        res.status(503).json({ error: 'CINETPAY_API_KEY / CINETPAY_SITE_ID manquants pour la vérification live.' });
        return;
      }
      const checkRes = await fetch('https://api-checkout.cinetpay.com/v2/payment/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          apikey: cinetApiKey,
          site_id: cinetSiteId,
          transaction_id: transactionId,
        }),
      });
      const checkJson = (await checkRes.json().catch(() => ({}))) as {
        code?: string;
        data?: { status?: string; amount?: string | number; currency?: string };
      };
      const verifiedStatus = String(checkJson.data?.status || '').toUpperCase();
      const verifiedAmount = Math.round(Number(checkJson.data?.amount ?? 0));
      const verifiedCurrency = String(checkJson.data?.currency || 'XAF').toUpperCase();

      if (
        !checkRes.ok ||
        checkJson.code !== '00' ||
        verifiedStatus !== 'ACCEPTED' ||
        verifiedAmount < expectedAmount ||
        verifiedCurrency !== 'XAF'
      ) {
        await intentRef.set(
          {
            status: 'failed',
            verifiedStatus,
            verifiedAmount,
            webhookPayloadAt: Timestamp.now(),
          },
          { merge: true }
        );
        res.status(402).json({
          ok: false,
          error: 'Vérification CinetPay non confirmée ou montant insuffisant.',
        });
        return;
      }
      isSuccess = true;
    }

    const now = Timestamp.now();
    const purpose = String(intent.purpose || 'order');
    const uid = String(intent.uid || '');
    const orderRef = String(intent.orderRef || '');
    const methodLabel = intent.method === 'orange_money' ? 'Orange Money' : 'MTN MoMo';

    const notifications: Array<Parameters<typeof createNotificationRecord>[1]> = [];

    await db.runTransaction(async (tx) => {
      const freshIntent = await tx.get(intentRef);
      if (!freshIntent.exists || freshIntent.data()?.status === 'completed') {
        return;
      }

      tx.set(
        intentRef,
        {
          status: isSuccess ? 'completed' : 'failed',
          webhookPayloadAt: now,
        },
        { merge: true }
      );

      if (!isSuccess) return;

      if (purpose === 'wallet_deposit' && uid) {
        const walletRef = db.collection('wallets').doc(uid);
        const walletSnap = await tx.get(walletRef);
        const currentAvail = Number(walletSnap.data()?.availableFcfa ?? 0);
        tx.set(
          walletRef,
          {
            userId: uid,
            availableFcfa: currentAvail + expectedAmount,
            pendingFcfa: Number(walletSnap.data()?.pendingFcfa ?? 0),
            referralFcfa: Number(walletSnap.data()?.referralFcfa ?? 0),
            updatedAt: now,
          },
          { merge: true }
        );
        const txId = `TX-DEP-${Date.now()}`;
        tx.set(db.collection('walletTransactions').doc(txId), {
          txId,
          userId: uid,
          type: 'deposit',
          amountFcfa: expectedAmount,
          methodLabel: `${methodLabel} (${String(intent.phone || '')})`,
          referenceId: transactionId,
          status: 'completed',
          isSimulated: paymentMode !== 'live',
          createdAt: now,
        });
        notifications.push({
          userId: uid,
          category: 'orders',
          title: 'Rechargement confirmé',
          body: `${expectedAmount} FCFA crédités sur votre portefeuille DROPP.`,
          linkRoute: 'profile',
        });
        return;
      }

      if (purpose === 'premium' && intent.shopId && uid) {
        const shopId = String(intent.shopId);
        const plan = String(intent.plan || 'monthly');
        const premiumUntil = computePremiumExpirationIso(plan);
        tx.set(
          db.collection('shops').doc(shopId),
          {
            isPremium: true,
            premiumPlan: plan,
            premiumUntil,
            updatedAt: now,
          },
          { merge: true }
        );
        const txId = `TX-PREM-${Date.now()}`;
        tx.set(db.collection('walletTransactions').doc(txId), {
          txId,
          userId: uid,
          type: 'deposit',
          amountFcfa: -expectedAmount,
          methodLabel: `Boutique Premium ${plan} (${methodLabel})`,
          referenceId: transactionId,
          status: 'completed',
          isSimulated: paymentMode !== 'live',
          createdAt: now,
        });
        notifications.push({
          userId: uid,
          category: 'orders',
          title: 'Boutique Premium activée',
          body: `Votre abonnement Premium (${plan}) est actif jusqu’au ${premiumUntil.slice(0, 10)}.`,
          linkRoute: 'vendor',
        });
        return;
      }

      if (orderRef) {
        let orderDocs: FirebaseFirestore.QueryDocumentSnapshot[] = [];
        if (orderRef.startsWith('CMD-')) {
          const singleSnap = await tx.get(db.collection('orders').doc(orderRef));
          if (singleSnap.exists) {
            orderDocs = [singleSnap as unknown as FirebaseFirestore.QueryDocumentSnapshot];
          }
        } else {
          const ordersQuery = db
            .collection('orders')
            .where('globalOrderId', '==', orderRef)
            .limit(20);
          const ordersSnap = await tx.get(ordersQuery);
          orderDocs = ordersSnap.docs;
        }

        const vendorPendingMap = new Map<string, number>();
        for (const docSnap of orderDocs) {
          const ord = docSnap.data() as Record<string, unknown>;
          if (ord.status !== 'awaiting_payment') continue;
          const vId = String(ord.vendorOwnerId || '');
          if (vId && !vendorPendingMap.has(vId)) {
            const vWalletSnap = await tx.get(db.collection('wallets').doc(vId));
            vendorPendingMap.set(vId, Number(vWalletSnap.data()?.pendingFcfa ?? 0));
          }
        }

        let paidTotal = 0;
        for (const docSnap of orderDocs) {
          const ord = docSnap.data() as Record<string, unknown>;
          if (ord.status !== 'awaiting_payment') continue;
          const ordTotal = Math.max(0, Math.round(Number(ord.totalFcfa ?? 0)));
          paidTotal += ordTotal;
          const mode = String(ord.deliveryMode || '');
          const needsProofCode =
            !ord.deliveryProofCode &&
            (mode === 'intra_city' ||
              mode === 'pickup' ||
              (!mode && !['finexs', 'danay', 'touristique'].includes(String(ord.carrierName || ''))));

          tx.set(
            docSnap.ref,
            {
              status: 'pending',
              paymentMethod: intent.method || ord.paymentMethod || 'mtn_momo',
              paymentProviderRef: transactionId,
              isSimulatedPayment: paymentMode !== 'live',
              ...(needsProofCode ? { deliveryProofCode: String(crypto.randomInt(1000, 10000)) } : {}),
              updatedAt: now,
            },
            { merge: true }
          );

          const vId = String(ord.vendorOwnerId || '');
          if (vId) {
            const curPending = vendorPendingMap.get(vId) ?? 0;
            vendorPendingMap.set(vId, curPending + ordTotal);
            tx.set(
              db.collection('wallets').doc(vId),
              {
                userId: vId,
                pendingFcfa: curPending + ordTotal,
                updatedAt: now,
              },
              { merge: true }
            );
            notifications.push({
              userId: vId,
              category: 'orders',
              title: 'Paiement Mobile Money confirmé',
              body: `La commande ${ord.orderId} (${ordTotal} FCFA) est payée sous séquestre.`,
              linkRoute: 'vendor',
              targetId: String(ord.orderId),
            });
          }
        }

        if (uid && paidTotal > 0) {
          const txId = `TX-ESC-${Date.now()}`;
          tx.set(db.collection('walletTransactions').doc(txId), {
            txId,
            userId: uid,
            type: 'escrow_hold',
            amountFcfa: -paidTotal,
            methodLabel: `${methodLabel} · ${orderRef}`,
            referenceId: transactionId,
            status: 'completed',
            isSimulated: paymentMode !== 'live',
            createdAt: now,
          });
        }
      }
    });

    await Promise.all(notifications.map((n) => createNotificationRecord(db, n)));

    res.status(200).json({ ok: true, transactionId, status: isSuccess ? 'completed' : 'failed' });
  } catch (err) {
    if (err instanceof ServerConfigError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Erreur webhook paiement.',
    });
  }
}
