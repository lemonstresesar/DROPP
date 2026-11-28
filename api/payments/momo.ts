import crypto from 'node:crypto';
import {
  AuthError,
  ServerConfigError,
  assertVerifiedSession,
  extractBearerToken,
  getAdminFirestore,
} from '../_lib/droppAuth.js';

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
    const body = (req.body || {}) as Record<string, unknown>;
    const method = body.method === 'orange_money' ? 'orange_money' : 'mtn_momo';
    const phone = String(body.phone || '').trim();
    const amountFcfa = Math.round(Number(body.amountFcfa ?? 0));
    const orderRef = String(body.orderRef || `PAY-${Date.now()}`).trim();

    if (phone.length < 8 || amountFcfa < 100) {
      res.status(400).json({ error: 'Numéro Mobile Money ou montant invalide.' });
      return;
    }

    const cinetApiKey = process.env.CINETPAY_API_KEY?.trim();
    const cinetSiteId = process.env.CINETPAY_SITE_ID?.trim();
    const mtnSubKey = process.env.MTN_MOMO_SUBSCRIPTION_KEY?.trim();
    const omAuthToken = process.env.ORANGE_MONEY_AUTH_TOKEN?.trim();

    const transactionId = `DROPP-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const db = getAdminFirestore();

    // Live CinetPay integration when configured
    if (cinetApiKey && cinetSiteId) {
      const notifyUrl = `${process.env.APP_URL || ''}/api/payments/webhook`;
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
          return_url: process.env.APP_URL || 'https://dropp.cm',
          channels: 'MOBILE_MONEY',
          customer_name: session.displayName,
          customer_email: session.email,
          customer_phone_number: phone,
          metadata: JSON.stringify({ uid: session.uid, orderRef }),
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
        mode: 'live',
        provider: 'cinetpay',
        transactionId,
        paymentUrl: cinetData.data?.payment_url,
        ussdPrompt: method === 'mtn_momo' ? '*126#' : '#150#',
      });
      return;
    }

    // Live direct MTN / Orange status detection
    const isDirectConfigured =
      (method === 'mtn_momo' && Boolean(mtnSubKey)) ||
      (method === 'orange_money' && Boolean(omAuthToken));

    await db.collection('paymentIntents').doc(transactionId).set({
      transactionId,
      uid: session.uid,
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
      mode: isDirectConfigured ? 'live' : 'sandbox',
      provider: isDirectConfigured ? method : 'sandbox',
      transactionId,
      ussdPrompt: method === 'mtn_momo' ? '*126#' : '#150#',
      message: isDirectConfigured
        ? `Validez la demande sur votre téléphone (${method === 'mtn_momo' ? '*126#' : '#150#'}).`
        : `Mode bac à sable actif (${method === 'mtn_momo' ? 'MTN MoMo *126#' : 'Orange Money #150#'}). Configurez CINETPAY_API_KEY ou les clés opérateur pour le temps réel.`,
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
