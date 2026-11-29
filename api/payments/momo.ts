import crypto from 'node:crypto';
import {
  AuthError,
  ServerConfigError,
  assertVerifiedSession,
  extractBearerToken,
  getAdminFirestore,
  getPaymentMode,
} from '../_lib/droppAuth.ts';

const PREMIUM_PLAN_PRICES: Record<'monthly' | 'semiannual' | 'annual', number> = {
  monthly: 25000,
  semiannual: 120000,
  annual: 210000,
};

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
    const session = await assertVerifiedSession(token);
    if (session.role === 'admin') {
      res.status(403).json({ error: 'Le Super Admin n’effectue pas de paiements.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const method = body.method === 'orange_money' ? 'orange_money' : 'mtn_momo';
    const phone = String(body.phone || '').trim();
    const rawOrderRef = String(body.orderRef || '').trim();
    const rawPurpose = String(body.purpose || '').trim();
    const purpose: 'order' | 'wallet_deposit' | 'premium' =
      rawPurpose === 'wallet_deposit'
        ? 'wallet_deposit'
        : rawPurpose === 'premium'
          ? 'premium'
          : rawOrderRef.startsWith('GLB-') || rawOrderRef.startsWith('CMD-')
            ? 'order'
            : rawPurpose === 'order'
              ? 'order'
              : 'wallet_deposit';

    if (phone.length < 8) {
      res.status(400).json({ error: 'Numéro Mobile Money valide (≥ 8 chiffres) requis.' });
      return;
    }

    const db = getAdminFirestore();
    const paymentMode = getPaymentMode();
    let amountFcfa = 0;
    let orderRef = rawOrderRef;
    let plan: 'monthly' | 'semiannual' | 'annual' | undefined;

    if (purpose === 'order') {
      if (!rawOrderRef) {
        res.status(400).json({ error: 'Référence de commande requise.' });
        return;
      }
      let matchedOrders: Array<Record<string, unknown>> = [];
      if (rawOrderRef.startsWith('CMD-')) {
        const docSnap = await db.collection('orders').doc(rawOrderRef).get();
        if (docSnap.exists) {
          matchedOrders = [docSnap.data() as Record<string, unknown>];
        }
      } else {
        const snap = await db
          .collection('orders')
          .where('globalOrderId', '==', rawOrderRef)
          .where('buyerId', '==', session.uid)
          .limit(20)
          .get();
        matchedOrders = snap.docs.map((d) => d.data() as Record<string, unknown>);
      }

      const payableOrders = matchedOrders.filter(
        (o) => o.buyerId === session.uid && o.status === 'awaiting_payment'
      );
      if (payableOrders.length === 0) {
        res.status(404).json({ error: 'Aucune commande en attente de paiement trouvée pour cette référence.' });
        return;
      }
      amountFcfa = payableOrders.reduce(
        (sum, o) => sum + Math.max(0, Math.round(Number(o.totalFcfa ?? 0))),
        0
      );
    } else if (purpose === 'premium') {
      if (session.role !== 'vendor' || session.vendorStatus !== 'approved' || !session.shopId) {
        res.status(403).json({ error: 'Abonnement Premium réservé aux vendeurs approuvés.' });
        return;
      }
      plan =
        body.plan === 'annual'
          ? 'annual'
          : body.plan === 'semiannual'
            ? 'semiannual'
            : 'monthly';
      amountFcfa = PREMIUM_PLAN_PRICES[plan];
      orderRef = `PREM-${session.shopId}-${plan}`;
    } else {
      amountFcfa = Math.round(Number(body.amountFcfa ?? 0));
      orderRef = rawOrderRef || `DEP-${Date.now()}`;
      if (amountFcfa < 500 || amountFcfa > 5000000) {
        res.status(400).json({ error: 'Montant de dépôt invalide (entre 500 et 5 000 000 FCFA).' });
        return;
      }
    }

    if (amountFcfa < 100) {
      res.status(400).json({ error: 'Montant calculé invalide.' });
      return;
    }

    const cinetApiKey = process.env.CINETPAY_API_KEY?.trim();
    const cinetSiteId = process.env.CINETPAY_SITE_ID?.trim();
    const mtnSubKey = process.env.MTN_MOMO_SUBSCRIPTION_KEY?.trim();
    const omAuthToken = process.env.ORANGE_MONEY_AUTH_TOKEN?.trim();

    const transactionId = `DROPP-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const appBaseUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');

    // Live CinetPay integration when configured
    if (cinetApiKey && cinetSiteId) {
      const notifyUrl = `${appBaseUrl}/api/payments/webhook`;
      const cinetRes = await fetch('https://api-checkout.cinetpay.com/v2/payment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          apikey: cinetApiKey,
          site_id: cinetSiteId,
          transaction_id: transactionId,
          amount: amountFcfa,
          currency: 'XAF',
          description: `Paiement DROPP ${orderRef}`,
          notify_url: notifyUrl,
          return_url: appBaseUrl || 'https://dropp.cm',
          channels: 'MOBILE_MONEY',
          customer_name: session.displayName,
          customer_email: session.email,
          customer_phone_number: phone,
          metadata: JSON.stringify({ uid: session.uid, orderRef, purpose, ...(plan ? { plan } : {}) }),
        }),
      });
      const cinetData = (await cinetRes.json().catch(() => ({}))) as {
        code?: string;
        message?: string;
        data?: { payment_url?: string; payment_token?: string };
      };
      if (!cinetRes.ok || cinetData.code !== '201') {
        res.status(502).json({
          error: cinetData.message || 'Passerelle CinetPay indisponible.',
        });
        return;
      }

      await db.collection('paymentIntents').doc(transactionId).set({
        transactionId,
        uid: session.uid,
        shopId: session.shopId || null,
        purpose,
        ...(plan ? { plan } : {}),
        orderRef,
        provider: 'cinetpay',
        method,
        phone,
        amountFcfa,
        status: 'pending',
        createdAt: new Date().toISOString(),
      });

      res.status(200).json({
        ok: true,
        mode: paymentMode,
        provider: 'cinetpay',
        transactionId,
        amountFcfa,
        paymentUrl: cinetData.data?.payment_url,
        ussdPrompt: method === 'mtn_momo' ? '*126#' : '#150#',
      });
      return;
    }

    const isDirectConfigured =
      (method === 'mtn_momo' && Boolean(mtnSubKey)) ||
      (method === 'orange_money' && Boolean(omAuthToken));

    if (paymentMode === 'live' && !isDirectConfigured) {
      res.status(503).json({
        error:
          'Paiement Mobile Money indisponible en mode LIVE : configurez CINETPAY_API_KEY + CINETPAY_SITE_ID ou les clés opérateur.',
      });
      return;
    }

    await db.collection('paymentIntents').doc(transactionId).set({
      transactionId,
      uid: session.uid,
      shopId: session.shopId || null,
      purpose,
      ...(plan ? { plan } : {}),
      orderRef,
      provider: isDirectConfigured ? method : 'sandbox',
      method,
      phone,
      amountFcfa,
      status: isDirectConfigured ? 'pending' : 'sandbox_ready',
      createdAt: new Date().toISOString(),
    });

    res.status(200).json({
      ok: true,
      mode: paymentMode,
      provider: isDirectConfigured ? method : 'sandbox',
      transactionId,
      amountFcfa,
      ussdPrompt: method === 'mtn_momo' ? '*126#' : '#150#',
      message: isDirectConfigured
        ? `Validez la demande sur votre téléphone (${method === 'mtn_momo' ? '*126#' : '#150#'}).`
        : `Mode test actif (${method === 'mtn_momo' ? 'MTN MoMo *126#' : 'Orange Money #150#'}).`,
    });
  } catch (err) {
    if (err instanceof AuthError || err instanceof ServerConfigError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Erreur d’initialisation Mobile Money.',
    });
  }
}
