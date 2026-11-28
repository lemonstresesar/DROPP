import crypto from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import {
  ServerConfigError,
  createNotificationRecord,
  getAdminFirestore,
} from '../_lib/droppAuth.js';

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method Not Allowed' });
    return;
  }

  try {
    const webhookSecret = process.env.MOMO_WEBHOOK_SECRET?.trim();
    if (webhookSecret) {
      const provided = String(
        req.headers?.['x-dropp-webhook-secret'] ||
          req.headers?.['x-token'] ||
          ''
      ).trim();
      const sigMatch =
        provided.length === webhookSecret.length &&
        crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(webhookSecret));
      if (!sigMatch) {
        res.status(401).json({ error: 'Signature webhook invalide.' });
        return;
      }
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const transactionId = String(body.cpm_trans_id || body.transactionId || '').trim();
    const statusRaw = String(body.cpm_result || body.status || '').toUpperCase();
    const isSuccess = statusRaw === '00' || statusRaw === 'ACCEPTED' || statusRaw === 'SUCCESS';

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

    const now = Timestamp.now();
    await intentRef.set(
      {
        status: isSuccess ? 'completed' : 'failed',
        webhookPayloadAt: now,
      },
      { merge: true }
    );

    const orderRef = String(intent.orderRef || '');
    if (isSuccess && orderRef) {
      const ordersSnap = await db
        .collection('orders')
        .where('globalOrderId', '==', orderRef)
        .limit(20)
        .get();

      const batch = db.batch();
      for (const docSnap of ordersSnap.docs) {
        const ord = docSnap.data() as Record<string, unknown>;
        if (ord.status === 'awaiting_payment') {
          batch.set(
            docSnap.ref,
            {
              status: 'pending',
              paymentProviderRef: transactionId,
              isSimulatedPayment: false,
              updatedAt: now,
            },
            { merge: true }
          );
          if (ord.vendorOwnerId) {
            await createNotificationRecord(db, {
              userId: String(ord.vendorOwnerId),
              category: 'orders',
              title: 'Paiement Mobile Money confirmé',
              body: `La commande ${ord.orderId} (${ord.totalFcfa} FCFA) est payée sous séquestre.`,
              linkRoute: 'vendor',
              targetId: String(ord.orderId),
            });
          }
        }
      }
      await batch.commit();
    }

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
