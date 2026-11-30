import {
  firebaseConfig,
  getPaymentMode,
  hasAdminCredentialsConfigured,
  resolveCloudinaryCredentials,
} from './_lib/droppAuth.ts';

export default async function handler(req: any, res: any) {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method Not Allowed' });
    return;
  }

  const cloudinaryCreds = resolveCloudinaryCredentials();

  res.status(200).json({
    ok: true,
    paymentMode: getPaymentMode(),
    projectId: firebaseConfig.projectId,
    databaseId: firebaseConfig.firestoreDatabaseId || '(default)',
    adminConfigured: hasAdminCredentialsConfigured(),
    cloudinaryConfigured: cloudinaryCreds.configured,
    cloudinary: {
      configured: cloudinaryCreds.configured,
      cloudName: cloudinaryCreds.cloudName || null,
      source: cloudinaryCreds.source,
      hasApiKey: Boolean(cloudinaryCreds.apiKey),
      hasApiSecret: Boolean(cloudinaryCreds.apiSecret),
    },
  });
}
