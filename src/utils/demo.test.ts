import test from 'node:test';
import assert from 'node:assert/strict';
import { DEMO_MODE } from '../demo/config';
import { DEMO_ACCOUNTS, DEMO_PASSWORD, createInitialDemoDb } from '../demo/seed';
import {
  getActiveDemoUid,
  readDemoDb,
  resetDemoDatabase,
} from '../demo/store';
import {
  demoCallApi,
  demoGetSession,
  demoPublishVendorPost,
  demoSignInCredentials,
  demoSignInQuick,
  demoSignOut,
  demoSubmitVendorKyc,
  getScopedDemoSnapshot,
} from '../demo/api';

test('DEMO_MODE defaults to true and seed provides all 5 fixed accounts plus catalog & activity', () => {
  assert.equal(DEMO_MODE, true);
  assert.equal(DEMO_ACCOUNTS.length, 5);
  assert.deepEqual(
    DEMO_ACCOUNTS.map((a) => a.uid),
    ['client', 'vendeur1', 'vendeur2', 'vendeur3', 'admin']
  );

  const db = createInitialDemoDb();
  assert.equal(db.users.client.walletBalanceFcfa, 100000);
  assert.equal(db.users.vendeur1.walletBalanceFcfa, 45000);
  assert.equal(db.users.vendeur1.pendingEscrowFcfa, 50500);
  assert.equal(db.users.vendeur2.walletBalanceFcfa, 18000);
  assert.equal(db.users.vendeur2.pendingEscrowFcfa, 40500);
  assert.equal(db.users.vendeur3.vendorStatus, 'pending');
  assert.ok(db.orders.some((o) => o.orderId === 'CMD-SEED-01'));
  assert.ok(db.orders.some((o) => o.orderId === 'CMD-SEED-02'));
  assert.ok(db.disputes.some((d) => d.disputeId === 'LIT-SEED-01'));
  assert.ok(db.kycApplications.some((k) => k.applicationId === 'KYC-SEED-01'));
  assert.ok(db.rfqs.some((r) => r.rfqId === 'RFQ-SEED-01'));
  assert.ok(db.conversations.some((c) => c.conversationId === 'CONV-SEED-01'));
  assert.ok(db.withdrawalRequests.some((w) => w.requestId === 'WDR-SEED-01'));
  assert.ok(db.auditLogs.some((l) => l.logId === 'LOG-SEED-01'));
  assert.equal(db.platformSettings.commissionPercent, 5);
});

test('demo login accepts the 5 fixed accounts with demo1234 and rejects invalid credentials', () => {
  resetDemoDatabase();

  const badPass = demoSignInCredentials('client@dropp.test', 'wrong');
  assert.equal(badPass.ok, false);
  if (!badPass.ok) {
    assert.equal(badPass.error, 'Identifiants de démonstration incorrects');
  }

  const unknownUser = demoSignInCredentials('unknown@dropp.test', DEMO_PASSWORD);
  assert.equal(unknownUser.ok, false);

  const okClient = demoSignInCredentials('CLIENT@dropp.test', DEMO_PASSWORD);
  assert.equal(okClient.ok, true);
  if (okClient.ok) {
    assert.equal(okClient.session.uid, 'client');
    assert.equal(okClient.session.emailVerified, true);
    assert.equal(okClient.session.hasEscrowPin, false);
  }
  assert.equal(getActiveDemoUid(), 'client');

  demoSignOut();
  assert.equal(demoGetSession(), null);

  const adminSession = demoSignInQuick('admin');
  assert.equal(adminSession?.role, 'admin');
  assert.equal(getActiveDemoUid(), 'admin');
});

test('checkout + vendor dispatch + buyer confirm_delivery updates balances and releases escrow with commission', async () => {
  resetDemoDatabase();
  const client = demoSignInQuick('client');
  assert.ok(client);

  const dbBefore = readDemoDb();
  // Pick a post whose MOQ * unitPrice + shipping fits within client's initial 100,000 FCFA wallet (e.g. Lot 10 Chemises or sample)
  const post = dbBefore.posts.find(
    (p) => p.ownerId === 'vendeur1' && p.status === 'published' && p.priceFcfa * p.moq <= 95000
  );
  assert.ok(post);
  const initialClientWallet = dbBefore.wallets.client.availableFcfa;
  const initialVendorAvail = dbBefore.wallets.vendeur1.availableFcfa;
  const initialVendorPending = dbBefore.wallets.vendeur1.pendingFcfa;

  const checkoutRes = await demoCallApi<{ ok: boolean; grandTotal: number }>('/api/commerce/action', {
    method: 'POST',
    body: JSON.stringify({
      action: 'checkout',
      idempotencyKey: 'test-checkout-1',
      paymentMethod: 'wallet',
      deliveryCity: 'Douala',
      deliveryNeighborhood: 'Bonamoussadi',
      deliveryPhone: '699112233',
      items: [
        {
          postId: post.postId,
          variantId: post.variants[0]?.id || 'v1',
          qty: post.moq,
          isSample: false,
        },
      ],
    }),
  });
  assert.equal(checkoutRes.ok, true);
  const grandTotal = checkoutRes.data!.grandTotal;
  assert.ok(grandTotal > 0);

  const dbAfterCheckout = readDemoDb();
  assert.equal(dbAfterCheckout.wallets.client.availableFcfa, initialClientWallet - grandTotal);
  assert.equal(dbAfterCheckout.wallets.vendeur1.pendingFcfa, initialVendorPending + grandTotal);
  const newOrder = dbAfterCheckout.orders.find((o) => o.idempotencyKey === 'test-checkout-1');
  assert.ok(newOrder);
  assert.equal(newOrder.status, 'pending');

  // Vendor marks order confirmed -> delivering
  demoSignInQuick('vendeur1');
  const confRes = await demoCallApi('/api/commerce/action', {
    method: 'POST',
    body: JSON.stringify({
      action: 'vendor_order_status',
      orderId: newOrder.orderId,
      nextStatus: 'confirmed',
    }),
  });
  assert.equal(confRes.ok, true);

  const delivRes = await demoCallApi('/api/commerce/action', {
    method: 'POST',
    body: JSON.stringify({
      action: 'vendor_order_status',
      orderId: newOrder.orderId,
      nextStatus: 'delivering',
      courierName: 'Moussa Coursier',
      courierPhone: '677554433',
    }),
  });
  assert.equal(delivRes.ok, true);

  // Buyer confirms delivery -> escrow released minus commission
  demoSignInQuick('client');
  const confirmDelivRes = await demoCallApi<{ ok: boolean; netVendorFcfa: number }>(
    '/api/commerce/action',
    {
      method: 'POST',
      body: JSON.stringify({
        action: 'confirm_delivery',
        orderId: newOrder.orderId,
      }),
    }
  );
  assert.equal(confirmDelivRes.ok, true);
  const netVendorFcfa = confirmDelivRes.data!.netVendorFcfa;
  assert.ok(netVendorFcfa > 0 && netVendorFcfa < grandTotal);

  const dbFinal = readDemoDb();
  const updatedOrder = dbFinal.orders.find((o) => o.orderId === newOrder.orderId);
  assert.equal(updatedOrder?.status, 'delivered');
  assert.equal(updatedOrder?.escrowStatus, 'released');
  assert.equal(dbFinal.wallets.vendeur1.availableFcfa, initialVendorAvail + netVendorFcfa);
  assert.equal(dbFinal.wallets.vendeur1.pendingFcfa, initialVendorPending);
});

test('certified vendor post publishes immediately while non-certified vendor post stays pending until admin approves', async () => {
  resetDemoDatabase();

  const pubCertified = demoPublishVendorPost('vendeur1', {
    title: 'Lot Wax Test Certifié',
    description: 'Description B2B',
    category: 'Mode',
    mediaType: 'video',
    videoUrl: '/videos/wax.mp4',
    posterUrl: '/videos/wax.mp4',
    priceFcfa: 9000,
    moq: 5,
  });
  assert.equal(pubCertified.ok, true);
  assert.equal(pubCertified.status, 'published');

  const pubStandard = demoPublishVendorPost('vendeur2', {
    title: 'Lot Audio Test Non Certifié',
    description: 'Description B2B',
    category: 'Électronique',
    mediaType: 'carousel',
    videoUrl: 'data:image/png;base64,AAA',
    posterUrl: 'data:image/png;base64,AAA',
    priceFcfa: 15000,
    moq: 3,
  });
  assert.equal(pubStandard.ok, true);
  assert.equal(pubStandard.status, 'pending');

  // Public client snapshot should see published post, not pending post
  const clientSnap = getScopedDemoSnapshot('client');
  assert.ok(clientSnap.posts.some((p) => p.postId === pubCertified.postId));
  assert.ok(!clientSnap.posts.some((p) => p.postId === pubStandard.postId));

  // Admin approves standard vendor post
  demoSignInQuick('admin');
  const modRes = await demoCallApi('/api/admin/action', {
    method: 'POST',
    body: JSON.stringify({
      action: 'moderate_post',
      postId: pubStandard.postId,
      status: 'published',
    }),
  });
  assert.equal(modRes.ok, true);
  assert.ok(getScopedDemoSnapshot('client').posts.some((p) => p.postId === pubStandard.postId));
});

test('client KYC submission + admin approval promotes account and admin blocks create/delete user', async () => {
  resetDemoDatabase();
  const kycSubmit = demoSubmitVendorKyc('client', {
    shopName: 'Douala Export SARL',
    city: 'Douala',
    neighborhood: 'Akwa',
    category: 'Maison',
    cniNumber: '112233445',
    cniFrontUrl: 'data:image/jpeg;base64,front',
    cniBackUrl: 'data:image/jpeg;base64,back',
    selfieUrl: 'data:image/jpeg;base64,selfie',
  });
  assert.equal(kycSubmit.ok, true);
  assert.equal(readDemoDb().users.client.vendorStatus, 'pending');

  const adminKyc = readDemoDb().kycApplications.find((k) => k.userId === 'client');
  assert.ok(adminKyc);

  demoSignInQuick('admin');
  const approveRes = await demoCallApi('/api/admin/action', {
    method: 'POST',
    body: JSON.stringify({
      action: 'review_kyc',
      applicationId: adminKyc.applicationId,
      decision: 'approved',
      certTier: 'standard',
    }),
  });
  assert.equal(approveRes.ok, true);
  assert.equal(readDemoDb().users.client.role, 'vendor');
  assert.equal(readDemoDb().users.client.vendorStatus, 'approved');

  // Blocked admin user management actions in Demo Mode
  const inviteRes = await demoCallApi('/api/admin/action', {
    method: 'POST',
    body: JSON.stringify({
      action: 'invite_create_user',
      email: 'new@dropp.test',
      displayName: 'Test',
      role: 'client',
      city: 'Douala',
    }),
  });
  assert.equal(inviteRes.ok, false);
  assert.equal(inviteRes.status, 403);

  const deleteRes = await demoCallApi('/api/admin/action', {
    method: 'POST',
    body: JSON.stringify({
      action: 'user_status',
      targetUid: 'client',
      operation: 'delete',
    }),
  });
  assert.equal(deleteRes.ok, false);
  assert.equal(deleteRes.status, 403);
});

test('dispute resolution, withdrawal rejection refund, and resetDemoDatabase work properly', async () => {
  resetDemoDatabase();
  demoSignInQuick('admin');

  const clientBefore = readDemoDb().wallets.client.availableFcfa;
  const dispute = readDemoDb().disputes.find((d) => d.disputeId === 'LIT-SEED-01');
  assert.ok(dispute);

  const disputeRes = await demoCallApi('/api/admin/action', {
    method: 'POST',
    body: JSON.stringify({
      action: 'resolve_dispute',
      disputeId: 'LIT-SEED-01',
      decision: 'resolved_buyer',
      note: 'Remboursement approuvé',
    }),
  });
  assert.equal(disputeRes.ok, true);
  assert.equal(readDemoDb().wallets.client.availableFcfa, clientBefore + dispute.amountHeldFcfa);

  const wdr = readDemoDb().withdrawalRequests.find((w) => w.requestId === 'WDR-SEED-01');
  assert.ok(wdr);
  const vendorAvailBefore = readDemoDb().wallets[wdr.userId].availableFcfa;

  const wdrRes = await demoCallApi('/api/admin/action', {
    method: 'POST',
    body: JSON.stringify({
      action: 'review_withdrawal',
      requestId: 'WDR-SEED-01',
      decision: 'rejected',
      note: 'Vérification requise',
    }),
  });
  assert.equal(wdrRes.ok, true);
  assert.equal(readDemoDb().wallets[wdr.userId].availableFcfa, vendorAvailBefore + wdr.amountFcfa);

  // Reset restores initial state & clears active uid
  const fresh = resetDemoDatabase();
  assert.equal(getActiveDemoUid(), null);
  assert.equal(fresh.wallets.client.availableFcfa, 100000);
  assert.equal(fresh.disputes.find((d) => d.disputeId === 'LIT-SEED-01')?.status, 'open');
  assert.equal(fresh.withdrawalRequests.find((w) => w.requestId === 'WDR-SEED-01')?.status, 'pending');
});
