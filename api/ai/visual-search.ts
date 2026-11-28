import { GoogleGenAI, Type } from '@google/genai';
import {
  ServerConfigError,
  getAdminFirestore,
  hasAdminCredentialsConfigured,
} from '../_lib/droppAuth.js';

const CATEGORIES = ['Mode', 'Électronique', 'Beauté', 'Alimentation', 'Maison', 'Autre'] as const;

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method Not Allowed' });
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    res.status(503).json({
      error:
        'Recherche visuelle IA indisponible : définissez GEMINI_API_KEY dans les secrets serveur.',
    });
    return;
  }

  const rawBase64 = String(req.body?.imageBase64 || '').trim();
  const mimeType = String(req.body?.mimeType || 'image/jpeg').trim();
  if (!rawBase64 || rawBase64.length > 3_500_000) {
    res.status(400).json({
      error: 'Image requise (taille compressée max ~2,5 Mo).',
    });
    return;
  }
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(mimeType)) {
    res.status(400).json({ error: 'Format d’image non supporté (JPEG, PNG ou WebP).' });
    return;
  }

  const cleanBase64 = rawBase64.includes(',') ? rawBase64.split(',')[1] : rawBase64;

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType,
              data: cleanBase64,
            },
          },
          {
            text:
              'Tu es l’assistant de recherche produit B2B de DROPP Cameroun. Identifie le produit principal sur cette photo (type, matière, couleur, usage commercial de gros) et classe-le dans une des catégories: Mode, Électronique, Beauté, Alimentation, Maison, Autre. Donne 4 à 8 mots-clés en français utiles pour retrouver des lots similaires.',
          },
        ],
      },
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            productName: {
              type: Type.STRING,
              description: 'Nom court du produit identifié en français',
            },
            category: {
              type: Type.STRING,
              description: 'Une parmi: Mode, Électronique, Beauté, Alimentation, Maison, Autre',
            },
            keywords: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Mots-clés pertinents en français pour la recherche catalogue',
            },
            summary: {
              type: Type.STRING,
              description: 'Brève description commerciale (1 phrase)',
            },
          },
          required: ['productName', 'category', 'keywords', 'summary'],
        },
      },
    });

    const parsed = JSON.parse(response.text || '{}') as {
      productName?: string;
      category?: string;
      keywords?: string[];
      summary?: string;
    };

    const keywords = Array.isArray(parsed.keywords)
      ? parsed.keywords.map((k) => String(k).toLowerCase().trim()).filter(Boolean)
      : [];
    const productName = String(parsed.productName || '').trim();
    const detectedCategory = CATEGORIES.includes(parsed.category as (typeof CATEGORIES)[number])
      ? parsed.category!
      : 'Autre';

    let matchedPostIds: string[] = [];
    if (hasAdminCredentialsConfigured()) {
      const db = getAdminFirestore();
      const snap = await db
        .collection('posts')
        .where('status', '==', 'published')
        .limit(200)
        .get();

      const terms = [
        ...keywords,
        ...productName.toLowerCase().split(/\s+/).filter((w) => w.length >= 3),
      ];

      const scored: Array<{ postId: string; score: number }> = [];
      for (const docSnap of snap.docs) {
        const p = docSnap.data() as Record<string, unknown>;
        if (p.deletedAt || p.tombstoneUntil) continue;
        const haystack = `${p.title || ''} ${p.description || ''} ${p.category || ''}`.toLowerCase();
        let score = p.category === detectedCategory ? 3 : 0;
        for (const t of terms) {
          if (t && haystack.includes(t)) {
            score += 4;
          }
        }
        if (score > 0) {
          scored.push({ postId: String(p.postId || docSnap.id), score });
        }
      }

      scored.sort((a, b) => b.score - a.score);
      matchedPostIds = scored.slice(0, 12).map((s) => s.postId);
    }

    res.status(200).json({
      ok: true,
      productName,
      category: detectedCategory,
      keywords,
      summary: String(parsed.summary || productName),
      matchedPostIds,
    });
  } catch (err) {
    if (err instanceof ServerConfigError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(500).json({
      error:
        err instanceof Error
          ? err.message
          : 'Erreur lors de l’analyse visuelle Gemini.',
    });
  }
}
