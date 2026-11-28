import {
  ServerConfigError,
  getAdminFirestore,
  hasAdminCredentialsConfigured,
} from './_lib/droppAuth.js';

interface DirectoryEntry {
  uid: string;
  handle: string;
  displayName: string;
  kind: 'shop' | 'user';
  isCertified: boolean;
  shopId?: string;
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method Not Allowed' });
    return;
  }

  if (!hasAdminCredentialsConfigured()) {
    res.status(503).json({
      error: 'Configuration serveur manquante pour l’annuaire.',
      entries: [],
    });
    return;
  }

  try {
    const db = getAdminFirestore();
    const q = String(req.query?.q || '').trim().toLowerCase().replace(/^@/, '');

    const [shopsSnap, usersSnap] = await Promise.all([
      db.collection('shops').where('vendorStatus', '==', 'approved').limit(150).get(),
      db.collection('users').limit(200).get(),
    ]);

    const seenHandles = new Set<string>();
    const entries: DirectoryEntry[] = [];

    for (const docSnap of shopsSnap.docs) {
      const s = docSnap.data() as Record<string, unknown>;
      const name = String(s.name || '').trim();
      const rawHandle = String(s.handle || name.toLowerCase().replace(/[^a-z0-9_]+/g, '')).trim();
      const handle = (rawHandle.startsWith('@') ? rawHandle.slice(1) : rawHandle).slice(0, 40);
      if (!handle || seenHandles.has(handle.toLowerCase())) continue;
      seenHandles.add(handle.toLowerCase());
      entries.push({
        uid: String(s.ownerId || docSnap.id),
        handle,
        displayName: name || handle,
        kind: 'shop',
        isCertified: Boolean(s.isCertified),
        shopId: String(s.shopId || docSnap.id),
      });
    }

    for (const docSnap of usersSnap.docs) {
      const u = docSnap.data() as Record<string, unknown>;
      if (u.disabled === true || u.role === 'admin') continue;
      const displayName = String(u.displayName || '').trim();
      if (!displayName) continue;
      const cleanHandle =
        displayName
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9_]+/g, '_')
          .replace(/^_+|_+$/g, '')
          .slice(0, 32) || docSnap.id.slice(0, 10);

      if (seenHandles.has(cleanHandle)) continue;
      seenHandles.add(cleanHandle);

      entries.push({
        uid: String(u.uid || docSnap.id),
        handle: cleanHandle,
        displayName,
        kind: 'user',
        isCertified: Boolean(u.isCertified),
        shopId: typeof u.shopId === 'string' && u.shopId ? u.shopId : undefined,
      });
    }

    const filtered = q
      ? entries.filter(
          (e) =>
            e.handle.toLowerCase().includes(q) ||
            e.displayName.toLowerCase().includes(q)
        )
      : entries;

    res.status(200).json({ entries: filtered.slice(0, 20) });
  } catch (err) {
    if (err instanceof ServerConfigError) {
      res.status(err.status).json({ error: err.message, entries: [] });
      return;
    }
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Erreur chargement annuaire.',
      entries: [],
    });
  }
}
