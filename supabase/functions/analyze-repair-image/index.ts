import { serve } from "https://deno.land/std@0.224.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const PART_TO_DAMAGE: Record<
  string,
  { code: string; component: string; severity: string }
> = {
  "LCD/Layar": {
    code: "lcd",
    component: "Panel Layar / LCD Assembly",
    severity: "Sedang - Tinggi",
  },
  "Baterai/Casing": {
    code: "battery_casing",
    component: "Baterai / Backdoor Casing",
    severity: "Sedang",
  },
  Port: {
    code: "charging_port",
    component: "Konektor / Fleksibel Charging Port",
    severity: "Rendah - Sedang",
  },
  Engsel: {
    code: "hinge",
    component: "Engsel & Frame LCD",
    severity: "Tinggi",
  },
  Kamera: {
    code: "camera",
    component: "Modul Kamera / Kaca Lensa",
    severity: "Sedang",
  },
  Mainboard: {
    code: "motherboard",
    component: "IC Power / Jalur Mainboard",
    severity: "Tinggi",
  },
  "Non-perangkat": {
    code: "other",
    component: "Perlu Verifikasi Manual",
    severity: "Tidak Diketahui",
  },
};

const MODELS = ["gemini-3.5-flash-lite", "gemini-3.5-flash"];

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const apiKey = Deno.env.get("GEMINI_API_KEY");
    if (!apiKey) {
      return jsonResponse({ error: "GEMINI_API_KEY belum diset" }, 500);
    }

    if (body?.mode === "price_search") {
      const model = "gemini-3.5-flash-lite";
      const prompt = `Cari harga sparepart ${body.component} untuk ${body.fullName || body.sel?.type} (${body.sel?.type}). Balas HANYA JSON valid: {"availability":"indonesia|international|unavailable","partLow":number|null,"partHigh":number|null,"partLowForeign":number|null,"partHighForeign":number|null,"currencyCode":"USD"|null,"partLowIdr":number|null,"partHighIdr":number|null,"exchangeRate":number|null,"serviceLow":number|null,"serviceHigh":number|null,"totalLow":number|null,"totalHigh":number|null,"note":"string"}`;

      const r = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            tools: [{ google_search: {} }],
          }),
        },
      );
      const raw = await r.json().catch(() => ({}));
      if (!r.ok) {
        return jsonResponse(
          { error: raw?.error?.message || `Gemini HTTP ${r.status}` },
          502,
        );
      }
      const cand = raw?.candidates?.[0];
      const text = (cand?.content?.parts || [])
        .map((x: { text?: string }) => x?.text || "")
        .join("");
      const match = text.match(/\{[\s\S]*\}/);
      let parsed: Record<string, unknown> = { availability: "unavailable" };
      if (match) {
        try {
          parsed = JSON.parse(match[0]);
        } catch {
          parsed = { availability: "unavailable" };
        }
      }
      const sources = (cand?.groundingMetadata?.groundingChunks || [])
        .filter((c: { web?: { uri?: string } }) => c?.web?.uri)
        .slice(0, 6)
        .map((c: { web: { title?: string; uri: string } }) => ({
          title: c.web.title || c.web.uri,
          url: c.web.uri,
        }));

      return jsonResponse({ ...parsed, sources }, 200);
    }

    const deviceContext = body?.deviceContext || body?.sel || {};
    const fullName = String(
      body?.fullName || deviceContext?.model || "",
    ).trim();
    const issueText = String(body?.issueText ?? body?.issue ?? "").trim();

    const validPhotos = (Array.isArray(body?.photos) ? body.photos : [])
      .slice(0, 3)
      .filter((p) => p?.base64 && p?.mimeType);

    const extraParts = Array.isArray(body?.parts)
      ? body.parts.filter((p: Record<string, unknown>) => p && !p.text)
      : [];

    if (!issueText && !validPhotos.length && !extraParts.length) {
      return jsonResponse(
        { error: "Isi keluhan teks, upload foto, atau keduanya." },
        400,
      );
    }

    const inputMode =
      validPhotos.length && issueText
        ? "text_and_photo"
        : validPhotos.length
          ? "photo_only"
          : "text_only";

    const promptText = [
      "Kamu adalah teknisi diagnostik HP & laptop berpengalaman.",
      "Analisis perangkat secara konsisten baik dari teks keluhan, foto, maupun gabungan keduanya.",
      `Mode input: ${inputMode}.`,
      `Konteks perangkat: ${JSON.stringify({ ...deviceContext, fullName })}.`,
      `Catatan teks user: ${issueText || "(tidak ada — analisis berbasis foto)"}.`,
      "Jika hanya ada foto, simpulkan gejala dari visual. Jika hanya ada teks, simpulkan dari keluhan. Jika keduanya ada, gabungkan bukti visual dan keluhan secara seimbang.",
      "Balas HANYA JSON valid dengan struktur:",
      '{"is_device_damage":boolean,"device_guess":"HP"|"Laptop"|"Tidak jelas","detected_part":"LCD/Layar"|"Baterai/Casing"|"Port"|"Engsel"|"Kamera"|"Mainboard"|"Non-perangkat","component":string,"confidence":number,"repairChance":number,"feasibility":"LAYAK DIPERBAIKI"|"PERLU PENGECEKAN LANJUT"|"KURANG EFISIEN","feasibilityReason":string,"description":string,"visual_findings":string[],"needs_retake":boolean,"possibilities":[{"damage":string,"component":string,"confidence":number,"reason":string}]}',
    ].join(" ");

    const contentsParts: Record<string, unknown>[] = [
      { text: promptText },
      ...validPhotos.map((p) => ({
        inlineData: { mimeType: p.mimeType, data: p.base64 },
      })),
      ...extraParts,
    ];

    let geminiRes: Response | null = null;
    let raw: Record<string, any> = {};

    for (const model of MODELS) {
      geminiRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body: JSON.stringify({
            contents: [{ parts: contentsParts }],
            generationConfig: {
              responseMimeType: "application/json",
              temperature: 0.2,
            },
          }),
        },
      );
      raw = await geminiRes.json().catch(() => ({}));
      if (geminiRes.ok) break;
    }

    if (!geminiRes || !geminiRes.ok) {
      return jsonResponse(
        {
          error:
            raw?.error?.message || `Gemini HTTP ${geminiRes?.status ?? 502}`,
        },
        502,
      );
    }

    const text = (raw?.candidates?.[0]?.content?.parts || [])
      .map((part: { text?: string }) => part?.text || "")
      .join("")
      .replace(/```json|```/gi, "")
      .trim();

    let parsed: Record<string, any>;
    try {
      parsed = JSON.parse(text);
    } catch {
      return jsonResponse({ error: "Format JSON AI tidak valid" }, 502);
    }

    const detectedPart = String(parsed.detected_part || "Mainboard");
    const mapped = PART_TO_DAMAGE[detectedPart] || PART_TO_DAMAGE["Mainboard"];
    const confidence = Math.max(
      0,
      Math.min(100, Number(parsed.confidence) || 80),
    );
    const findings =
      Array.isArray(parsed.visual_findings) && parsed.visual_findings.length
        ? parsed.visual_findings.map(String)
        : [String(parsed.description || "Analisis diagnostik selesai.")];

    const possibilities =
      Array.isArray(parsed.possibilities) && parsed.possibilities.length
        ? parsed.possibilities
        : [
            {
              damage: mapped.code,
              component: String(parsed.component || mapped.component),
              confidence,
              reason: findings[0],
            },
          ];

    return jsonResponse(
      {
        input_mode: inputMode,
        is_device_damage: parsed.is_device_damage !== false,
        device_guess: parsed.device_guess || deviceContext?.type || "HP",
        detected_part: detectedPart,
        damage_code: mapped.code,
        component: String(parsed.component || mapped.component),
        severity: mapped.severity,
        confidence,
        repairChance: Math.max(
          0,
          Math.min(
            100,
            Number(parsed.repairChance ?? parsed.repair_chance) || confidence,
          ),
        ),
        feasibility: String(parsed.feasibility || "LAYAK DIPERBAIKI"),
        feasibilityReason: String(
          parsed.feasibilityReason ||
            "Hasil estimasi awal berdasarkan input yang tersedia.",
        ),
        description: String(parsed.description || findings.join(" ")),
        visual_findings: findings,
        needs_retake: Boolean(parsed.needs_retake),
        possibilities,
      },
      200,
    );
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : String(err) },
      500,
    );
  }
});
