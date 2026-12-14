import { Router, type Request, type Response } from 'express';

export function createStylizeRouter(): Router {
  const router = Router();

  router.get('/status', (_req: Request, res: Response) => {
    const hasGemini = Boolean(process.env.GEMINI_API_KEY);
    res.json({
      aiAvailable: hasGemini,
      provider: hasGemini ? 'gemini' : 'local',
    });
  });

  router.post('/stylize', async (req: Request, res: Response) => {
    const apiKey = process.env.GEMINI_API_KEY;
    const { imageBase64, mimeType } = req.body as {
      imageBase64?: string;
      mimeType?: string;
    };

    if (!imageBase64) {
      res.status(400).json({ ok: false, error: 'Se requiere una imagen en base64.' });
      return;
    }

    if (!apiKey) {
      res.json({
        ok: true,
        mode: 'local_fallback',
        message: 'Sin GEMINI_API_KEY configurada; usando generador instantáneo de papel crepé en el navegador.',
      });
      return;
    }

    try {
      const model = process.env.GEMINI_IMAGE_MODEL || 'gemini-2.0-flash-exp-image-generation';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;

      const prompt =
        'Transform this reference image into a vibrant Mexican artisanal handmade papier-mache pinata covered in layered horizontal strips of fringed crepe paper, bright festive colors, front-facing flat view, centered on a solid pure white background with no shadows outside the silhouette, no people, no text.';

      const apiRes = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                {
                  inlineData: {
                    mimeType: mimeType || 'image/png',
                    data: imageBase64.replace(/^data:[^;]+;base64,/, ''),
                  },
                },
              ],
            },
          ],
          generationConfig: {
            responseModalities: ['TEXT', 'IMAGE'],
          },
        }),
      });

      if (!apiRes.ok) {
        const errText = await apiRes.text();
        console.warn('[stylize] Gemini API error:', apiRes.status, errText.slice(0, 200));
        res.json({ ok: true, mode: 'local_fallback', message: 'Fallback al generador local.' });
        return;
      }

      const payload = (await apiRes.json()) as {
        candidates?: Array<{
          content?: {
            parts?: Array<{ inlineData?: { data?: string; mimeType?: string } }>;
          };
        }>;
      };

      const imagePart = payload.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
      if (!imagePart?.inlineData?.data) {
        res.json({ ok: true, mode: 'local_fallback', message: 'La IA no devolvió imagen; usando generador local.' });
        return;
      }

      const outMime = imagePart.inlineData.mimeType || 'image/png';
      res.json({
        ok: true,
        mode: 'ai',
        imageDataUrl: `data:${outMime};base64,${imagePart.inlineData.data}`,
      });
    } catch (err) {
      console.warn('[stylize] Error calling AI provider:', err);
      res.json({ ok: true, mode: 'local_fallback', message: 'Error de red con IA; usando generador local.' });
    }
  });

  return router;
}
