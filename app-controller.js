/* =====================================================================
   app-controller.js — dimuat SETELAH script.js
   Berisi perbaikan GPS, sinkronisasi Mitra Terverifikasi, geocoding
   koordinat Maps, pencarian multi-sumber, dan filter HP / Laptop / Keduanya.
   ===================================================================== */

const RC_AUTH = { email: false, password: false };
const RC_KNOWN_KEY = "rc_known_users";
const RC_REQ_KEY = "rc_passport_requests";
const RC_ACCT_KEY = "rc_account";
const RC_MERCHANT_KEY = "rc_merchant_session";
const RC_PASSPORT_HISTORY_KEY = "rc_passport_history";
const RC_DEMO_PIN = "123456";

const rcEl = (id) => document.getElementById(id);
const rcVal = (id) => rcEl(id)?.value || "";
const rcLoad = (k, d) => {
  try {
    const v = JSON.parse(localStorage.getItem(k));
    return v ?? d;
  } catch (e) {
    return d;
  }
};
const rcSave = (k, v) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
    return true;
  } catch (e) {
    alert(
      "Penyimpanan perangkat penuh. Coba gunakan foto nota yang lebih kecil.",
    );
    return false;
  }
};
const rcPhoneKey = (p) => (p || "").replace(/\D/g, "").replace(/^0/, "62");
if (window.RCMerchantStore?.initialize) {
  RCMerchantStore.initialize();
}

function rcAccts() {
  let a = rcLoad(RC_ACCT_KEY, {});
  if (a && a.phone && a.passwordHash) {
    a = { [a.phone]: { email: a.email || "", passwordHash: a.passwordHash } };
    rcSave(RC_ACCT_KEY, a);
  }
  return a || {};
}
const rcAcct = (key) => rcAccts()[key] || null;
function rcSetAcct(key, obj) {
  const a = rcAccts();
  a[key] = obj;
  rcSave(RC_ACCT_KEY, a);
}
const rcShopKey = (s) => s.name.replace(/\s*\(.*?\)\s*/g, "").trim();
const rcFmtDate = (ms) =>
  new Date(ms).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

/* ---------------------------------------------------------------------
   1. FORM PERANGKAT: berurutan (disabled), merek manual, tablet
   --------------------------------------------------------------------- */
function syncFormState() {
  const type = rcVal("deviceType"),
    brand = rcVal("deviceBrand"),
    series = rcVal("deviceSeries"),
    model = rcVal("deviceModel");
  const dis = (id, v) => {
    const e = rcEl(id);
    if (e) e.disabled = v;
  };

  const isOther = brand === "Merk Lainnya";
  rcEl("deviceBrandManual")?.classList.toggle("hidden", !isOther);
  if (isOther && !series) {
    const s = rcEl("deviceSeries");
    if (s && s.options.length > 1) {
      s.selectedIndex = 1;
      updateModelOptions();
      return;
    }
  }

  dis("deviceBrand", !type);
  dis("deviceBrandManual", !type);
  dis("deviceSeries", !brand);
  dis("deviceModel", !series);
  dis("deviceModelManual", !series);
  dis("deviceVariant", !model);
  dis("issueInput", !type);
  dis("aiSubmitBtn", !type);
  rcEl("photoSlots")?.classList.toggle("opacity-50", !type);
  rcEl("photoSlots")?.classList.toggle("pointer-events-none", !type);
  document
    .querySelectorAll("#photoSlots button[id^='remove-photo-']")
    .forEach((b) => (b.disabled = !type));
  rcEl("formLockHint")?.classList.toggle("hidden", !!type);
}

[
  "updateBrandOptions",
  "updateSeriesOptions",
  "updateModelOptions",
  "onModelChange",
].forEach((n) => {
  const orig = window[n];
  if (typeof orig === "function") {
    window[n] = function (...a) {
      const r = orig.apply(this, a);
      syncFormState();
      return r;
    };
  }
});

if (typeof getDeviceSelection === "function") {
  const _rcGetSel = getDeviceSelection;
  window.getDeviceSelection = function () {
    const s = _rcGetSel();
    if (rcVal("deviceBrand") === "Merk Lainnya") {
      const b = rcVal("deviceBrandManual").trim();
      if (b) s.brand = b;
    }
    return s;
  };
}

function clearAiResultBox() {
  ["aiResult", "estimationResult"].forEach((id) => {
    const el = rcEl(id);
    if (!el) return;
    el.innerHTML = "";
    el.classList.add("hidden");
  });
}

function validateIssueDescription(rawText, options = {}) {
  const text = String(rawText || "").trim();
  const hasPhoto = Boolean(options.hasPhoto);

  if (!text) {
    return hasPhoto ? { ok: true } : { ok: false, reason: "empty" };
  }

  const lower = text.toLowerCase();
  const compact = lower.replace(/[^a-z0-9]/g, "");

  const nonsenseExactOrPattern =
    /^(w+k+)+$|^(a+k+)+$|^(h+a+)+$|^(h+e+)+$|^(h+i+)+$|^(x+d+)+$|^(q+w+e+r+t+y+)+$|^(a+s+d+f+)+$|^(z+x+c+v+)+$|^(test|testing|coba|asdf|qwerty|abc|123)+$/i;
  if (nonsenseExactOrPattern.test(compact)) {
    return { ok: false, reason: "gibberish" };
  }

  if (/(.)\1{4,}/.test(lower)) {
    return { ok: false, reason: "repeated_char" };
  }

  const damageKeywords =
    /(rusak|pecah|retak|gompel|penyok|bengkok|kembung|bocor|terbakar|gosong|konslet|short|mati|off|blank|hitam|gelap|redup|kedip|berkedip|bergaris|garis|shadow|tompel|baret|gores|macet|ngehang|hang|freeze|lemot|lag|lambat|restart|boot ?loop|looping|gagal|error|corrupt|bsod|blue ?screen|panas|overheat|overheating|cas|ngecas|charger|ngecharge|drop|boros|habis|ngedrop|kendor|longgar|patah|lepas|copot|hilang|tidak bisa|ga bisa|gak bisa|nggak bisa|tdk bisa|tidak mau|ga mau|gak mau|nyala|suara|sengau|sember|kresek|bisu|mute|buram|blur|berembun|air|tumpah|kemasukan|jatuh|kebanting|ketindih)/i;

  const domainParts =
    /(layar|lcd|oled|amoled|touchscreen|sentuh|baterai|batre|battery|keyboard|keycaps|trackpad|touchpad|engsel|hinge|casing|frame|backdoor|speaker|mic|mikrofon|kamera|camera|lensa|sinyal|sim|imei|wifi|bluetooth|port|usb|type ?c|lightning|jack|ic|motherboard|mainboard|logic ?board|ram|ssd|hdd|nvme|kipas|fan|heatsink|pasta|bios|windows|charger|adaptor|kabel)/i;

  const hasDamageContext =
    damageKeywords.test(lower) || domainParts.test(lower);

  if (!hasPhoto && !hasDamageContext) {
    return { ok: false, reason: "no_damage_context" };
  }

  const words = lower.match(/[a-z]{2,}/g) || [];
  if (!hasDamageContext && words.length === 0) {
    return { ok: false, reason: "no_words" };
  }

  return { ok: true };
}

function setAiLoadingState(isLoading) {
  const loader =
    rcEl("aiLoading") ||
    rcEl("aiLoadingState") ||
    document.querySelector("[data-ai-loading]");
  if (loader) {
    loader.classList.toggle("hidden", !isLoading);
  }
  const btn = rcEl("aiSubmitBtn");
  if (btn) {
    btn.disabled = isLoading;
  }
}

function showIssueValidationWarning(message) {
  setAiLoadingState(false);
  let alertBox = rcEl("issueValidationAlert");
  const ta = rcEl("issueInput");
  if (!alertBox && ta?.parentElement) {
    alertBox = document.createElement("p");
    alertBox.id = "issueValidationAlert";
    alertBox.className =
      "mt-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900";
    ta.parentElement.appendChild(alertBox);
  }
  if (alertBox) {
    alertBox.textContent = message;
    alertBox.classList.remove("hidden");
  } else {
    alert(message);
  }
  ta?.focus();
}

const rcPhotoDiagnosisCache = new Map();

async function rcCompressPhoto(fileOrBlob, maxDim = 1024, quality = 0.78) {
  const bitmap = await createImageBitmap(fileOrBlob);
  const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();

  const mimeType = "image/jpeg";
  const base64 = canvas.toDataURL(mimeType, quality).split(",")[1] || "";
  return { mimeType, base64, width, height };
}

function rcGetSupabaseConfig() {
  const sb = window.RCBackend?.sb;
  const url =
    window.RC_SUPABASE_URL ||
    sb?.supabaseUrl ||
    sb?.rest?.url?.replace(/\/rest\/v1\/?$/, "") ||
    "";
  const anonKey =
    window.RC_SUPABASE_ANON_KEY || sb?.supabaseKey || sb?.headers?.apikey || "";
  return { url, anonKey };
}

async function rcAnalyzePhotosOnly({
  photos = [],
  deviceContext = {},
  issueText = "",
}) {
  const prepared = [];
  for (const item of photos.slice(0, 3)) {
    const source = item?.file || item?.blob || item;
    if (!source) continue;
    const compressed = await rcCompressPhoto(source);
    if (compressed.base64) prepared.push(compressed);
  }
  if (!prepared.length)
    throw new Error("Tidak ada foto valid untuk dianalisis.");

  const cacheKey = JSON.stringify({
    deviceContext,
    issueText: (issueText || "").trim(),
    hashes: prepared.map(
      (p) =>
        `${p.width}x${p.height}:${p.base64.slice(0, 48)}:${p.base64.length}`,
    ),
  });
  if (rcPhotoDiagnosisCache.has(cacheKey))
    return rcPhotoDiagnosisCache.get(cacheKey);

  const { url, anonKey } = rcGetSupabaseConfig();
  if (!url || !anonKey) throw new Error("Konfigurasi Supabase belum tersedia.");

  const res = await fetch(
    `${url.replace(/\/+$/, "")}/functions/v1/analyze-repair-image`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${anonKey}`,
        apikey: anonKey,
      },
      body: JSON.stringify({
        photos: prepared.map(({ mimeType, base64 }) => ({ mimeType, base64 })),
        deviceContext,
        issueText,
      }),
    },
  );

  const data = await res.json();
  if (!res.ok)
    throw new Error(data?.error || `Edge Function gagal (${res.status})`);

  rcPhotoDiagnosisCache.set(cacheKey, data);
  return data;
}

function renderPhotoOnlyDiagnosis(result, deviceContext) {
  const card = rcEl("aiResultCard");
  let box = rcEl("aiResult");

  if (!box && card) {
    box = document.createElement("div");
    box.id = "aiResult";
    box.className = "mt-3";
    card.prepend(box);
  }
  if (!box) return;

  const findings = Array.isArray(result?.visual_findings)
    ? result.visual_findings
    : [];
  const rawConf = Number(result?.confidence);
  const conf = Number.isFinite(rawConf)
    ? `${Math.round(rawConf <= 1 ? rawConf * 100 : rawConf)}%`
    : "-";

  box.classList.remove("hidden");
  box.innerHTML = `
    <div class="rounded-2xl border border-blue-200 bg-blue-50/70 p-4 space-y-2 text-xs text-slate-800">
      <div class="flex items-center justify-between gap-2">
        <span class="font-bold text-blue-900">Analisis Visual AI (Foto Saja)</span>
        <span class="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 border border-slate-200">Keyakinan: ${escapeHtml(conf)}</span>
      </div>
      <p><strong>Perangkat terdeteksi:</strong> ${escapeHtml(result?.device_guess || deviceContext?.type || "-")} • <strong>Bagian:</strong> ${escapeHtml(result?.detected_part || result?.component || "-")}</p>
      ${findings.length ? `<ul class="list-disc pl-5 space-y-1">${findings.map((f) => `<li>${escapeHtml(f)}</li>`).join("")}</ul>` : ""}
      ${result?.reason ? `<p class="text-slate-600">${escapeHtml(result.reason)}</p>` : ""}
    </div>
  `;
}

function rcSyncOrHideEmptyEstimateBanner() {
  const roots = [
    rcEl("aiResultCard"),
    rcEl("aiResult"),
    rcEl("estimationResult"),
    rcEl("aiEstimatorSection"),
  ].filter(Boolean);
  if (!roots.length) return;

  const seen = new Set();
  roots.forEach((root) => {
    const matches = Array.from(root.querySelectorAll("div, section, p")).filter(
      (el) =>
        /RENDAH\s*[·•-]\s*STANDAR\s*[·•-]\s*TINGGI/i.test(el.textContent || ""),
    );

    matches.forEach((el) => {
      const box =
        el.closest(
          "[class*='emerald'], [class*='teal'], [class*='slate'], [class*='bg-']",
        ) ||
        el.parentElement ||
        el;
      if (!box || seen.has(box)) return;
      seen.add(box);

      const leafTexts = Array.from(box.querySelectorAll("span, p, strong, div"))
        .filter((n) => n.children.length === 0)
        .map((n) => (n.textContent || "").trim());

      const hasRealRp = leafTexts.some((t) => /Rp\s*\d{2,}/i.test(t));
      const hasDashPlaceholder = /-\s*-\s*-\s*-\s*-/.test(
        box.textContent || "",
      );

      if (!hasRealRp || hasDashPlaceholder) {
        box.style.setProperty("display", "none", "important");
        box.dataset.rcHiddenEmptyBanner = "1";
      } else if (box.dataset.rcHiddenEmptyBanner === "1") {
        box.style.removeProperty("display");
        delete box.dataset.rcHiddenEmptyBanner;
      }
    });
  });
}

function applyVisualAnalysisToResult(result, deviceContext) {
  const card = rcEl("aiResultCard");
  const damageMap = {
    battery_casing: { key: "baterai", issue: "baterai drop casing rusak" },
    charging_port: { key: "charging_port", issue: "port charger rusak" },
    hinge: { key: "hinge", issue: "engsel patah" },
    camera: { key: "camera", issue: "kamera buram rusak" },
    mainboard: { key: "motherboard", issue: "mati total mainboard" },
  };
  const mapped = damageMap[result?.damage_code] || {
    key: "lcd",
    issue: "lcd layar retak pecah",
  };
  const mappedIssue = mapped.issue;

  const sel =
    typeof getDeviceSelection === "function"
      ? getDeviceSelection()
      : {
          type: deviceContext?.type || rcVal("deviceType") || "Smartphone",
          brand: deviceContext?.brand || rcVal("deviceBrand") || "",
          series: deviceContext?.series || rcVal("deviceSeries") || "",
          model: deviceContext?.model || rcVal("deviceModel") || "",
          variant: deviceContext?.variant || rcVal("deviceVariant") || "",
        };

  const findings = Array.isArray(result?.visual_findings)
    ? result.visual_findings
    : [];
  const rawConf = Number(result?.confidence);
  const confPct = Number.isFinite(rawConf)
    ? Math.round(rawConf <= 1 ? rawConf * 100 : rawConf)
    : 80;

  if (
    typeof renderDiagnosisResult === "function" &&
    typeof normalizePossibilities === "function"
  ) {
    const poss = normalizePossibilities(
      [
        {
          damage: mapped.key,
          component: result?.component || result?.detected_part || mappedIssue,
          confidence: confPct,
          reason: findings[0] || result?.reason || "",
        },
      ],
      sel.type,
    );
    const diagPayload = {
      possibilities: poss,
      repairChance: result?.repair_chance ?? "",
      feasibility: result?.feasibility || "PERLU PEMERIKSAAN TEKNISI",
      feasibilityReason: findings.join(" • "),
      description: result?.reason || "",
    };
    const { confirmed, top } = renderDiagnosisResult(diagPayload, poss, sel);
    const fullName = [sel.brand, sel.series, sel.model, sel.variant]
      .filter(Boolean)
      .join(" ");
    const topGen = top?.res?.generic;
    currentDiagnosis = {
      device: sel.type,
      brand: fullName,
      issue: mappedIssue,
      component:
        poss.map((p) => `${p.component} (${p.confidence}%)`).join("; ") ||
        mappedIssue,
      price:
        confirmed && top?.res?.status === "ok" && typeof rp === "function"
          ? rp(top.res.mid.total)
          : topGen && typeof formatRupiah === "function"
            ? `${formatRupiah(topGen.low)} - ${formatRupiah(topGen.high)} (acuan mitra)`
            : "Belum tersedia (perlu pemeriksaan teknisi)",
    };
  }

  const ta = rcEl("issueInput");
  const prevVal = ta ? ta.value : "";
  if (typeof window.analyzeProblem === "function" && ta) {
    ta.value = mappedIssue;
    try {
      window.analyzeProblem();
    } catch (e) {
      console.warn("Fallback analyzeProblem gagal:", e);
    } finally {
      ta.value = prevVal;
    }
  }

  renderPhotoOnlyDiagnosis(result, deviceContext);

  rcSyncOrHideEmptyEstimateBanner();

  if (card) {
    card.classList.remove("hidden");
    card.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
}

if (typeof runAiDiagnosis === "function") {
  const _rcRunAi = runAiDiagnosis;
  window.runAiDiagnosis = async function (e) {
    e?.preventDefault?.();
    e?.stopImmediatePropagation?.();

    if (!rcVal("deviceType")) {
      alert("Pilih jenis perangkat terlebih dahulu.");
      return false;
    }
    if (
      rcVal("deviceBrand") === "Merk Lainnya" &&
      !rcVal("deviceBrandManual").trim()
    ) {
      alert("Ketik nama merek perangkatmu pada kolom Merek.");
      rcEl("deviceBrandManual")?.focus();
      return false;
    }

    const ta = rcEl("issueInput");
    const rawIssue = (ta?.value || "").trim();
    const photoList =
      typeof photos !== "undefined" && photos && typeof photos === "object"
        ? Object.values(photos).filter(Boolean)
        : [];
    const hasPhoto = photoList.length > 0;

    if (!rawIssue && !hasPhoto) {
      clearAiResultBox();
      showIssueValidationWarning(
        "Isi deskripsi gejala kerusakan (contoh: layar bergaris, baterai cepat habis) ATAU unggah foto perangkat.",
      );
      return false;
    }

    if (rawIssue) {
      const check = validateIssueDescription(rawIssue, { hasPhoto });
      if (!check.ok) {
        clearAiResultBox();
        showIssueValidationWarning(
          "Deskripsi belum jelas atau bukan gejala kerusakan. Tulis keluhan perangkat (misal: LCD bergaris, baterai drop, mati total) atau unggah foto.",
        );
        return false;
      }
    }

    rcEl("issueValidationAlert")?.classList.add("hidden");
    setAiLoadingState(true);

    const deviceContext =
      typeof getDeviceSelection === "function"
        ? getDeviceSelection()
        : { type: rcVal("deviceType"), brand: rcVal("deviceBrand") };

    if (!rawIssue && hasPhoto) {
      try {
        const result = await rcAnalyzePhotosOnly({
          photos: photoList,
          deviceContext,
          issueText: "",
        });
        if (!result?.is_device_damage || result?.needs_retake) {
          clearAiResultBox();
          showIssueValidationWarning(
            result?.reason ||
              "Foto belum menunjukkan kerusakan perangkat yang jelas. Coba foto ulang lebih dekat dan terang.",
          );
          return false;
        }
        applyVisualAnalysisToResult(result, deviceContext);
        if (typeof currentDiagnosis !== "undefined" && currentDiagnosis) {
          rcSave("rc_last_diagnosis", currentDiagnosis);
        }
        return result;
      } catch (err) {
        clearAiResultBox();
        showIssueValidationWarning(
          err?.message || "Gagal menganalisis foto. Coba lagi.",
        );
        return false;
      } finally {
        setAiLoadingState(false);
      }
    }

    let p;
    try {
      p = _rcRunAi(e);
    } finally {
      setAiLoadingState(false);
    }

    return Promise.resolve(p).then((res) => {
      if (typeof currentDiagnosis !== "undefined" && currentDiagnosis) {
        rcSave("rc_last_diagnosis", currentDiagnosis);
      }
      rcSyncOrHideEmptyEstimateBanner();
      setTimeout(rcSyncOrHideEmptyEstimateBanner, 120);
      return res;
    });
  };
}

/* ---------------------------------------------------------------------
   2. REKOMENDASI TOKO NYATA SESUAI TITIK GPS PENGGUNA (MAKS 8 KM)
   --------------------------------------------------------------------- */
window.__rcFallback = false;

window.displayShopsHTML = function (list) {
  const box = rcEl("shopsContainer");
  if (!box) return;
  const shown = list;
  const radiusLabel = window.__rcRadiusUsed || 8;

  box.innerHTML =
    shown
      .map((s, i) => {
        const cleanName = s.name
          .replace(/\s*\(Mitra Terverifikasi.*\)/i, "")
          .trim();
        const mapsQuery = [cleanName, s.address, s.city, s.province]
          .filter(Boolean)
          .join(", ");
        const mapsUrl =
          s.isVerified && s.mapsUrl
            ? s.mapsUrl
            : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapsQuery)}`;

        const distanceText = Number.isFinite(s.km)
          ? `${s.km.toFixed(1)} km dari titik GPS kamu`
          : "Jarak belum diketahui";

        const area = [s.city, s.province].filter(Boolean).join(", ");
        const address = [s.address, area].filter(Boolean).join(" • ");
        const addrHtml = address
          ? `<p class="text-[11px] text-slate-500 leading-relaxed line-clamp-2"><i class="fa-solid fa-map-pin text-slate-400 mr-1"></i>${escapeHtml(address)}</p>`
          : "";

        const badge = s.isVerified
          ? `<span class="bg-emerald-50 text-emerald-800 text-[10px] font-bold px-2.5 py-1 rounded-lg border border-emerald-200 inline-block"><i class="fa-solid fa-circle-check mr-1"></i>Mitra Terverifikasi</span>`
          : `<span class="bg-slate-100 text-slate-700 text-[10px] font-bold px-2.5 py-1 rounded-lg border border-slate-200 inline-block"><i class="fa-solid fa-circle-info mr-1"></i>Belum Terverifikasi</span>`;
        const specialization = `<span class="block text-[10px] font-semibold text-blue-700 mt-1">${escapeHtml(s.specialization || s.spec || "Servis HP & Laptop")}</span>`;

        const wa = s.phone
          ? `<button onclick="sendWhatsApp('${escapeHtml(s.name)}', '${escapeHtml(s.phone)}', '${escapeHtml(s.id || "")}')" class="w-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold py-2.5 px-3 rounded-xl flex items-center justify-center gap-2 transition shadow-sm"><i class="fa-brands fa-whatsapp"></i> Hubungi via WhatsApp</button>`
          : `<div class="bg-slate-50 border border-slate-200 rounded-xl p-2 text-center"><p class="text-[10px] text-slate-500"><i class="fa-solid fa-circle-info text-blue-500 mr-1"></i> Nomor WA belum tercantum di peta publik.</p></div>`;

        return `<div class="bg-white border ${s.isVerified ? "border-emerald-300 ring-1 ring-emerald-100" : "border-slate-200"} shadow-sm hover:shadow-md transition p-5 rounded-2xl flex flex-col justify-between gap-3">
          <div class="space-y-2">
            <h3 class="font-bold text-slate-900 text-sm leading-snug line-clamp-2">${escapeHtml(s.name)}</h3>
            ${badge}
            ${specialization}
            <p class="text-xs font-medium text-slate-600"><i class="fa-solid fa-location-dot text-red-500 mr-1"></i>${distanceText}</p>
            ${addrHtml}
          </div>
          <div class="space-y-2 pt-3 border-t border-slate-100">
            <a href="${mapsUrl}" target="_blank" rel="noopener" class="block text-center bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold py-2.5 px-3 rounded-xl transition"><i class="fa-solid fa-map-location-dot mr-1"></i> Lihat Rute di Google Maps</a>
            ${wa}
          </div>
        </div>`;
      })
      .join("") || "";

  const more = rcEl("shopMoreBox");
  if (more) {
    const cat =
      typeof deviceCategory === "function" ? deviceCategory() : "phone";
    const lat = parseFloat(lastCoords?.lat || userData?.lat);
    const lng = parseFloat(lastCoords?.lng || userData?.lng);
    const gmAll =
      Number.isFinite(lat) && Number.isFinite(lng)
        ? `https://www.google.com/maps/search/${cat === "laptop" ? "service+laptop+komputer" : "service+hp+tablet"}/@${lat},${lng},14z`
        : `https://www.google.com/maps/search/service+hp+laptop+terdekat`;

    more.innerHTML = `<div class="flex flex-wrap items-center justify-center gap-2.5">
      <a href="tempat-servis.html?cat=${cat}" class="inline-flex items-center gap-2 bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold px-5 py-3 rounded-xl transition shadow-sm"><i class="fa-solid fa-map-location-dot"></i> Lihat Semua di Peta</a>
      <a href="${gmAll}" target="_blank" rel="noopener" class="inline-flex items-center gap-2 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-xs font-semibold px-5 py-3 rounded-xl transition shadow-sm"><i class="fa-brands fa-google text-blue-600"></i> Buka Semua Hasil di Google Maps</a>
    </div>`;
  }

  const info = rcEl("shopRadiusInfo");
  if (info) {
    if (lastCoords && Number.isFinite(lastCoords.lat)) {
      info.textContent = `Menampilkan semua ${shown.length} tempat servis di sekitar GPS (${lastCoords.lat.toFixed(4)}, ${lastCoords.lng.toFixed(4)}) • Maksimal ${radiusLabel} km, diurutkan dari yang terdekat.`;
    } else {
      info.textContent =
        "GPS belum aktif. Klik 'Gunakan lokasi saya' untuk mencari tempat servis di sekitar Anda.";
    }
  }
};

function rcIsGuestMode() {
  if (typeof userData !== "undefined" && userData) {
    return Boolean(userData.guest);
  }
  try {
    const sess = JSON.parse(localStorage.getItem("rc_user_session") || "null");
    return !sess || Boolean(sess.guest);
  } catch {
    return true;
  }
}

function rcLockGuestShopsView() {
  document
    .querySelectorAll('#customerDashboardView button[onclick*="useMyLocation"]')
    .forEach((btn) => {
      btn.disabled = true;
      btn.classList.add("opacity-50", "cursor-not-allowed");
      btn.title = "Login terlebih dahulu untuk mengaktifkan GPS";
    });

  const info = rcEl("shopRadiusInfo");
  if (info) {
    info.textContent =
      "Fitur GPS dan rekomendasi tempat servis terkunci pada Mode Tamu.";
  }

  const more = rcEl("shopMoreBox");
  if (more) {
    more.innerHTML = "";
  }

  const box = rcEl("shopsContainer");
  if (box) {
    box.innerHTML = `<div class="sm:col-span-2 bg-slate-50 border border-slate-200 rounded-2xl p-6 text-center space-y-3">
      <div class="w-10 h-10 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center mx-auto">
        <i class="fa-solid fa-lock"></i>
      </div>
      <div class="space-y-1">
        <p class="text-sm font-bold text-slate-800">Rekomendasi Tempat Servis Terkunci (Mode Tamu)</p>
        <p class="text-xs text-slate-500">Silakan login terlebih dahulu untuk mengaktifkan GPS dan melihat daftar tempat servis terdekat.</p>
      </div>
      <button type="button" onclick="openAuthModal()" class="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold px-5 py-2.5 rounded-xl transition shadow-sm">
        <i class="fa-solid fa-right-to-bracket"></i> Login Sekarang
      </button>
    </div>`;
  }
}

function rcUnlockGuestShopsView() {
  document
    .querySelectorAll('#customerDashboardView button[onclick*="useMyLocation"]')
    .forEach((btn) => {
      btn.disabled = false;
      btn.classList.remove("opacity-50", "cursor-not-allowed");
      btn.removeAttribute("title");
    });
}

window.useMyLocation = function () {
  if (rcIsGuestMode()) {
    rcLockGuestShopsView();
    alert(
      "Mode Tamu tidak dapat mengaktifkan GPS atau mengakses rekomendasi tempat servis. Silakan login terlebih dahulu.",
    );
    if (typeof openAuthModal === "function") openAuthModal();
    return;
  }

  if (!navigator.geolocation) {
    alert("Browser ini tidak mendukung GPS / Geolocation.");
    return;
  }
  const info = rcEl("shopRadiusInfo");
  if (info) info.textContent = "Mendeteksi titik GPS perangkat Anda...";

  const onSuccess = (pos) => {
    const lat = pos.coords.latitude;
    const lng = pos.coords.longitude;
    if (!rcValidCoords(lat, lng)) return;
    const coords = { lat, lng };
    rcSave("rc_user_gps", coords);
    rcSave("rc_last_coords", coords);
    if (userData) {
      userData.lat = lat;
      userData.lng = lng;
      if (!userData.guest) rcSave("rc_user_session", userData);
      const navLoc = rcEl("dashNavLoc");
      if (navLoc) {
        navLoc.innerHTML = `<i class="fa-solid fa-circle text-[6px] text-emerald-500"></i> GPS: ${lat.toFixed(3)}, ${lng.toFixed(3)}`;
      }
    }
    shopCache = null;
    window.fetchNearbyRepairShops(lat, lng);
  };

  navigator.geolocation.getCurrentPosition(
    onSuccess,
    () => {
      navigator.geolocation.getCurrentPosition(
        onSuccess,
        (err) => {
          alert(
            "Gagal membaca GPS (" +
              err.message +
              "). Pastikan izin lokasi browser aktif.",
          );
          renderFallbackShops();
        },
        { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
      );
    },
    { enableHighAccuracy: true, timeout: 6000, maximumAge: 30000 },
  );
};

/* ---------------------------------------------------------------------
   4. AKSES TANPA LOGIN + LOGIN BERPASSWORD + PROFIL AKUN
   --------------------------------------------------------------------- */
function enterGuestMode() {
  userData = { name: "Tamu", phone: "", lat: "", lng: "", guest: true };
  closeAuthModal();
  renderDashboardView();
  rcLockGuestShopsView();
}

async function rcHash(s, salt) {
  const str = "rc:" + salt + ":" + s;
  try {
    const b = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(str),
    );
    return [...new Uint8Array(b)]
      .map((x) => x.toString(16).padStart(2, "0"))
      .join("");
  } catch (e) {
    let h = 5381;
    for (const c of str) h = ((h << 5) + h + c.charCodeAt(0)) | 0;
    return "w" + h;
  }
}

window.handleUserSubmit = async function (e) {
  e.preventDefault();
  const err = rcEl("loginError");
  err.classList.add("hidden");
  const fail = (m) => {
    err.textContent = m;
    err.classList.remove("hidden");
  };
  const name = rcVal("userName").trim(),
    phone = rcVal("userPhone").trim(),
    email = rcVal("userEmail").trim().toLowerCase(),
    pw = rcVal("userPassword");
  const key = rcPhoneKey(phone);
  if (key.length < 9) return fail("Nomor WhatsApp tidak valid.");
  if (RC_AUTH.email && !rcEmailOk(email))
    return fail("Format email tidak valid.");

  const known = rcLoad(RC_KNOWN_KEY, {});
  if (known[key] && known[key] !== normStr(name))
    return fail(
      "Nama tidak cocok dengan nomor ini. Pakai nama yang sama seperti saat pertama masuk.",
    );

  if (RC_AUTH.password) {
    const acct = rcAcct(key);
    if (acct && acct.passwordHash) {
      if (acct.email && acct.email !== email)
        return fail("Email tidak cocok dengan akun ini.");
      if (!pw)
        return fail("Nomor ini sudah punya password. Masukkan password.");
      if ((await rcHash(pw, key)) !== acct.passwordHash)
        return fail("Password salah.");
    } else if (pw) {
      if (pw.length < 6) return fail("Password minimal 6 karakter.");
      rcSetAcct(key, { email, passwordHash: await rcHash(pw, key) });
    }
  }

  known[key] = normStr(name);
  rcSave(RC_KNOWN_KEY, known);

  userData = {
    name,
    phone,
    email,
    lat: rcVal("userLat"),
    lng: rcVal("userLng"),
  };
  localStorage.setItem("rc_user_session", JSON.stringify(userData));
  window.recordUserLogin?.({
    userName: name,
    phoneNumber: phone,
  });
  rcEl("userPassword").value = "";
  closeAuthModal();
  renderDashboardView();
};

window.handleLogout = function () {
  localStorage.removeItem("rc_user_session");
  location.reload();
};

function rcProfMsg(text, ok) {
  const el = rcEl("profileMsg");
  el.textContent = text;
  el.className =
    "font-semibold rounded-xl p-2.5 border " +
    (ok
      ? "bg-emerald-50 border-emerald-200 text-emerald-700"
      : "bg-rose-50 border-rose-200 text-rose-700");
}
function openProfileModal() {
  if (!userData || userData.guest) {
    alert("Pengaturan akun tersedia setelah login.");
    openAuthModal();
    return;
  }
  rcEl("profName").value = userData.name;
  rcEl("profPhone").value = userData.phone;
  rcEl("profEmail").value = userData.email || "";
  ["profOldPw", "profNewPw", "profNewPw2"].forEach(
    (id) => (rcEl(id).value = ""),
  );
  rcEl("profileMsg").className = "hidden";
  const acct = rcAcct(rcPhoneKey(userData.phone));
  const has = !!(acct && acct.passwordHash);
  rcEl("profOldPwBox").classList.toggle("hidden", !has);
  rcEl("profPwTitle").textContent = has ? "Ganti Password" : "Buat Password";
  rcEl("profileModal").classList.remove("hidden");
}
function closeProfileModal() {
  rcEl("profileModal").classList.add("hidden");
}
async function saveProfile(e) {
  e.preventDefault();
  const name = rcVal("profName").trim(),
    phone = rcVal("profPhone").trim(),
    email = rcVal("profEmail").trim().toLowerCase();
  if (RC_AUTH.email && !rcEmailOk(email))
    return rcProfMsg("Format email tidak valid.", false);
  const oldKey = rcPhoneKey(userData.phone),
    newKey = rcPhoneKey(phone);
  const acct = rcAcct(oldKey);
  const has = RC_AUTH.password && !!(acct && acct.passwordHash);
  const newPw = rcVal("profNewPw");

  if (newPw) {
    if (has && (await rcHash(rcVal("profOldPw"), oldKey)) !== acct.passwordHash)
      return rcProfMsg("Password lama salah.", false);
    if (newPw.length < 6)
      return rcProfMsg("Password baru minimal 6 karakter.", false);
    if (newPw !== rcVal("profNewPw2"))
      return rcProfMsg("Konfirmasi password tidak sama.", false);
    const accts = rcAccts();
    delete accts[oldKey];
    accts[newKey] = { email, passwordHash: await rcHash(newPw, newKey) };
    rcSave(RC_ACCT_KEY, accts);
  } else if (has && newKey !== oldKey) {
    return rcProfMsg(
      "Untuk mengganti nomor pada akun berpassword, isi juga password baru.",
      false,
    );
  }

  if (newKey !== oldKey) {
    rcSave(
      RC_REQ_KEY,
      rcLoad(RC_REQ_KEY, []).map((r) =>
        r.ownerPhone === oldKey ? { ...r, ownerPhone: newKey } : r,
      ),
    );
  }
  const acctNow = rcAcct(newKey);
  if (acctNow) rcSetAcct(newKey, { ...acctNow, email });
  const kn = rcLoad(RC_KNOWN_KEY, {});
  if (newKey !== oldKey) delete kn[oldKey];
  kn[newKey] = normStr(name);
  rcSave(RC_KNOWN_KEY, kn);
  userData.name = name;
  userData.phone = phone;
  userData.email = email;
  rcSave("rc_user_session", userData);
  rcEl("dashNavName").innerText = name;
  rcEl("dashGreetingName").innerText = name;
  rcEl("avatarInitial").innerText = name.charAt(0).toUpperCase();
  renderSavedPassport();
  rcProfMsg("Perubahan berhasil disimpan.", true);
  ["profOldPw", "profNewPw", "profNewPw2"].forEach(
    (id) => (rcEl(id).value = ""),
  );
}
function deleteAccount() {
  if (
    !confirm(
      "Hapus akun, password, dan semua nota di perangkat ini? Tindakan ini tidak bisa dibatalkan.",
    )
  )
    return;
  const key = rcPhoneKey(userData.phone);
  rcSave(
    RC_REQ_KEY,
    rcLoad(RC_REQ_KEY, []).filter((r) => r.ownerPhone !== key),
  );
  const kn = rcLoad(RC_KNOWN_KEY, {});
  delete kn[key];
  rcSave(RC_KNOWN_KEY, kn);
  const accts = rcAccts();
  delete accts[key];
  rcSave(RC_ACCT_KEY, accts);
  ["rc_user_session", "repairConnectPassport"].forEach((k) =>
    localStorage.removeItem(k),
  );
  location.reload();
}

if (typeof renderDashboardView === "function") {
  const _rcRenderDash = renderDashboardView;
  window.renderDashboardView = function () {
    _rcRenderDash();
    if (rcIsGuestMode()) {
      const navLoc = rcEl("dashNavLoc");
      if (navLoc) {
        navLoc.innerHTML = `<i class="fa-solid fa-lock text-[8px] text-amber-500 mr-1"></i> Mode Tamu`;
      }
      rcLockGuestShopsView();
    } else {
      rcUnlockGuestShopsView();
    }
    syncFormState();
    renderSavedPassport();
  };
}
/* ---------------------------------------------------------------------
   5. NOTA & GARANSI DIVALIDASI TOKO
   --------------------------------------------------------------------- */
function rcMyRequests() {
  const key = rcPhoneKey(userData?.phone);
  if (!key) return [];
  return rcLoad(RC_REQ_KEY, [])
    .filter((r) => r.ownerPhone === key)
    .sort((a, b) => b.createdAt - a.createdAt);
}

function rcFillShopSelect(id) {
  const sel = rcEl(id);
  if (!sel) return;
  const shops = RCMerchantStore.read().filter(
    (shop) => shop.status === "Verified",
  );
  if (sel.tagName === "INPUT") {
    const list = rcEl(sel.getAttribute("list"));
    if (list)
      list.innerHTML = shops
        .map(
          (shop) => `<option value="${escapeHtml(rcShopKey(shop))}"></option>`,
        )
        .join("");
    return;
  }
  sel.innerHTML =
    (id === "newPassShop"
      ? '<option value="">-- Pilih toko mitra --</option>'
      : "") +
    shops
      .map((s) => `<option value="${rcShopKey(s)}">${rcShopKey(s)}</option>`)
      .join("");
}

function rcStatus(r) {
  if (r.status === "verified") {
    const end = r.verifiedAt + r.warrantyDays * 86400000;
    const active = Date.now() <= end;
    return {
      label: active ? "Garansi Aktif" : "Garansi Berakhir",
      cls: active
        ? "bg-emerald-100 text-emerald-800"
        : "bg-slate-200 text-slate-600",
      desc: `Divalidasi ${r.shopKey} pada ${rcFmtDate(r.verifiedAt)} • ${r.detail} • Garansi ${r.warrantyDays} hari (s.d. ${rcFmtDate(end)})`,
    };
  }
  if (r.status === "rejected")
    return {
      label: "Ditolak Toko",
      cls: "bg-rose-100 text-rose-800",
      desc: `${r.shopKey} menolak pengajuan${r.rejectReason ? ": " + r.rejectReason : "."} Ajukan ulang dengan data yang benar.`,
    };
  return {
    label: "Menunggu Validasi Toko",
    cls: "bg-amber-100 text-amber-800",
    desc: `Diajukan ke ${r.shopKey} • ${r.detail} • Menunggu validasi pemilik toko`,
  };
}

function rcSetQrBtn(r) {
  const btn = rcEl("passQrBtn");
  if (!btn) return;
  const show = !!(r && r.status === "verified");
  btn.classList.toggle("hidden", !show);
  btn.style.display = show ? "inline-flex" : "none";
  if (show) btn.setAttribute("onclick", `generateAndShowQR('${r.code}')`);
  else btn.removeAttribute("onclick");
}

/* ---------- Portal pemilik toko ---------- */
let rcMerchantTab = "pending";

function openMerchantLoginModal() {
  rcFillShopSelect("merchantLoginShop");
  rcEl("merchantLoginError").classList.add("hidden");
  rcEl("merchantLoginPin").value = "";
  const m = rcEl("merchantLoginModal");
  m.classList.remove("hidden");
  m.style.display = "flex";
}
function closeMerchantLoginModal() {
  const m = rcEl("merchantLoginModal");
  m.classList.add("hidden");
  m.style.display = "none";
}
function handleMerchantLogin(e) {
  e.preventDefault();
  if (rcVal("merchantLoginPin") !== RC_DEMO_PIN) {
    const er = rcEl("merchantLoginError");
    er.textContent = "PIN salah.";
    er.classList.remove("hidden");
    return;
  }
  localStorage.setItem(RC_MERCHANT_KEY, rcVal("merchantLoginShop"));
  closeMerchantLoginModal();
  showMerchantDashboard();
}
function showMerchantDashboard() {
  const key = localStorage.getItem(RC_MERCHANT_KEY);
  if (!key) return;
  ["guestLandingView", "customerDashboardView"].forEach((id) =>
    rcEl(id)?.classList.add("hidden"),
  );
  rcEl("merchantDashboardView").classList.remove("hidden");
  rcEl("merchantShopLabel").textContent = key;
  setMerchantTab("pending");
  window.scrollTo(0, 0);
}
function merchantLogout() {
  localStorage.removeItem(RC_MERCHANT_KEY);
  location.reload();
}
function setMerchantTab(t) {
  rcMerchantTab = t;
  const on = "px-4 py-2 rounded-xl bg-amber-500 text-white";
  const off =
    "px-4 py-2 rounded-xl bg-white text-slate-600 border border-slate-200";
  rcEl("tabPending").className = t === "pending" ? on : off;
  rcEl("tabDone").className = t === "done" ? on : off;
  renderMerchantRequests();
}
function renderMerchantRequests() {
  const key = localStorage.getItem(RC_MERCHANT_KEY);
  const list = rcLoad(RC_REQ_KEY, [])
    .filter(
      (r) =>
        r.shopKey === key &&
        (rcMerchantTab === "pending"
          ? r.status === "pending"
          : r.status !== "pending"),
    )
    .sort((a, b) => b.createdAt - a.createdAt);
  rcEl("merchantRequests").innerHTML =
    list
      .map((r) => {
        const actions =
          r.status === "pending"
            ? `<div class="flex flex-col sm:flex-row sm:items-end gap-3 pt-3 border-t border-slate-100">
                 <div class="sm:w-40"><label class="block text-[11px] font-bold text-slate-700 mb-1">Masa garansi (hari)</label>
                 <input type="number" min="1" max="3650" value="30" id="wd-${r.id}" class="rc-field" /></div>
                 <button onclick="approveRequest('${r.id}')" class="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold py-2.5 rounded-xl transition">Validasi & Terbitkan QR</button>
                 <button onclick="rejectRequest('${r.id}')" class="bg-white hover:bg-rose-50 text-rose-600 border border-rose-200 text-xs font-semibold py-2.5 px-4 rounded-xl transition">Tolak</button>
               </div>`
            : `<p class="text-[11px] font-semibold pt-3 border-t border-slate-100 ${r.status === "verified" ? "text-emerald-700" : "text-rose-600"}">${escapeHtml(rcStatus(r).desc)}</p>`;
        return `<div class="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-3 text-xs">
          <div class="flex justify-between gap-2"><div><p class="font-bold text-sm text-slate-900">${escapeHtml(r.deviceName)}</p><p class="text-slate-500">${escapeHtml(r.detail)}</p></div>
          <span class="text-[10px] text-slate-400 whitespace-nowrap">${rcFmtDate(r.createdAt)}</span></div>
          <p class="text-slate-600"><i class="fa-solid fa-user mr-1 text-slate-400"></i>${escapeHtml(r.ownerName)} • ${escapeHtml(r.ownerWa)}</p>
          <img src="${r.receiptImg}" alt="Bukti Nota" class="max-h-40 rounded-xl border border-slate-200 object-contain cursor-pointer bg-slate-50" />
          ${actions}</div>`;
      })
      .join("") ||
    `<p class="text-center text-xs text-slate-500 bg-white border border-slate-200 rounded-2xl py-10">${rcMerchantTab === "pending" ? "Belum ada pengajuan yang menunggu validasi." : "Belum ada riwayat validasi."}</p>`;
}
function approveRequest(id) {
  const days = Number(rcVal("wd-" + id));
  if (!Number.isInteger(days) || days < 1 || days > 3650) {
    alert("Masa garansi harus 1–3650 hari.");
    return;
  }
  const all = rcLoad(RC_REQ_KEY, []);
  const r = all.find((x) => x.id === id);
  if (!r) return;
  Object.assign(r, {
    status: "verified",
    warrantyDays: days,
    verifiedAt: Date.now(),
    code: "RC-PASS-" + String(Date.now()).slice(-6),
  });
  rcSave(RC_REQ_KEY, all);
  renderMerchantRequests();
}
function rejectRequest(id) {
  const reason = prompt("Alasan penolakan (opsional):");
  if (reason === null) return;
  const all = rcLoad(RC_REQ_KEY, []);
  const r = all.find((x) => x.id === id);
  if (!r) return;
  Object.assign(r, {
    status: "rejected",
    rejectReason: reason.trim(),
    verifiedAt: Date.now(),
  });
  rcSave(RC_REQ_KEY, all);
  renderMerchantRequests();
}

/* ---------------------------------------------------------------------
   6. NAVIGASI SIDEBAR AKTIF
   --------------------------------------------------------------------- */
function rcInitNav() {
  const links = document.querySelectorAll("[data-nav]");
  const obs = new IntersectionObserver(
    (entries) =>
      entries.forEach((en) => {
        if (en.isIntersecting)
          links.forEach((l) =>
            l.classList.toggle("rc-nav-active", l.dataset.nav === en.target.id),
          );
      }),
    { rootMargin: "-25% 0px -60% 0px" },
  );
  ["aiEstimatorSection", "shopsSection", "passportSection"].forEach((id) => {
    const el = rcEl(id);
    if (el) obs.observe(el);
  });
}

window.addEventListener("DOMContentLoaded", () => {
  syncFormState();
  rcInitNav();
  if (localStorage.getItem(RC_MERCHANT_KEY)) showMerchantDashboard();
});

// =========================================================
// DAFTAR MITRA TERVERIFIKASI REPAIRCONNECT
// =========================================================
let rcSupabaseVerifiedCache = null;

async function rcLoadSupabaseVerifiedMerchants() {
  if (Array.isArray(rcSupabaseVerifiedCache)) return rcSupabaseVerifiedCache;
  if (
    !window.RCBackend ||
    !window.RCBackend.sb ||
    typeof window.RCBackend.sb.from !== "function"
  ) {
    return [];
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const { data, error } = await window.RCBackend.sb
      .from("merchants")
      .select("*")
      .eq("status", "Verified")
      .abortSignal(controller.signal);
    if (error) throw error;
    rcSupabaseVerifiedCache = Array.isArray(data) ? data : [];
    return rcSupabaseVerifiedCache;
  } catch (err) {
    console.warn("Gagal memuat mitra terverifikasi dari Supabase:", err);
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function rcResolveMerchantCoords(shop) {
  const rawLat = shop.lat ?? shop.sLat;
  const rawLng = shop.lng ?? shop.sLng;
  let lat =
    rawLat !== null && rawLat !== "" && rawLat !== undefined
      ? Number(String(rawLat).replace(",", "."))
      : NaN;
  let lng =
    rawLng !== null && rawLng !== "" && rawLng !== undefined
      ? Number(String(rawLng).replace(",", "."))
      : NaN;

  if (lat > 90 && lng >= -15 && lng <= 10) {
    [lat, lng] = [lng, lat];
  }
  if (rcValidCoords(lat, lng)) {
    return { ...shop, lat, lng };
  }

  const queryStr = [shop.name, shop.address, shop.city]
    .filter(Boolean)
    .join(", ")
    .trim();
  if (!queryStr) return shop;

  const geoCacheKey = "rc_geo_merchant_v1";
  const geoCache = rcLoad(geoCacheKey, {});
  const cacheId = queryStr.toLowerCase();
  if (
    geoCache[cacheId] &&
    rcValidCoords(geoCache[cacheId].lat, geoCache[cacheId].lng)
  ) {
    return { ...shop, lat: geoCache[cacheId].lat, lng: geoCache[cacheId].lng };
  }

  try {
    const res = await fetch(
      `https://photon.komoot.io/api/?q=${encodeURIComponent(queryStr)}&limit=1`,
    );
    if (res.ok) {
      const json = await res.json();
      const feat = json?.features?.[0];
      if (feat?.geometry?.coordinates?.length >= 2) {
        const gLng = Number(feat.geometry.coordinates[0]);
        const gLat = Number(feat.geometry.coordinates[1]);
        if (rcValidCoords(gLat, gLng)) {
          geoCache[cacheId] = { lat: gLat, lng: gLng };
          rcSave(geoCacheKey, geoCache);
          return { ...shop, lat: gLat, lng: gLng };
        }
      }
    }
  } catch {}

  return shop;
}

function rcMapVerifiedShop(shop, userLat, userLng) {
  const rawLat = shop.lat ?? shop.sLat;
  const rawLng = shop.lng ?? shop.sLng;
  let parsedLat =
    rawLat !== null && rawLat !== "" && rawLat !== undefined
      ? Number(String(rawLat).replace(",", "."))
      : NaN;
  let parsedLng =
    rawLng !== null && rawLng !== "" && rawLng !== undefined
      ? Number(String(rawLng).replace(",", "."))
      : NaN;

  if (parsedLat > 90 && parsedLng >= -15 && parsedLng <= 10) {
    [parsedLat, parsedLng] = [parsedLng, parsedLat];
  }

  const sLat = parsedLat;
  const sLng = parsedLng;
  const specText = String(shop.specialization || shop.spec || shop.type || "");
  const type = String(shop.type || "").toLowerCase();
  const specPhone =
    /\b(smartphone|hp|phone|tablet|gadget|iphone|android|keduanya|both)\b/i.test(
      specText,
    );
  const specLaptop =
    /\b(laptop|notebook|komputer|computer|pc|keduanya|both)\b/i.test(specText);
  const hasSpecCategory = specPhone || specLaptop;

  const canPhone = hasSpecCategory
    ? specPhone && shop.can?.phone !== false
    : type === "phone" || type === "both" || shop.can?.phone === true || !type;
  const canLaptop = hasSpecCategory
    ? specLaptop && shop.can?.laptop !== false
    : type === "laptop" ||
      type === "both" ||
      shop.can?.laptop === true ||
      !type;

  const cleanName = String(shop.name || "")
    .replace(/\s*\(Mitra Terverifikasi.*?\)/i, "")
    .trim();

  return {
    ...shop,
    name: `${cleanName} (Mitra Terverifikasi)`,
    phone: window.RCBackend?.normalizePhone62
      ? window.RCBackend.normalizePhone62(shop.phone)
      : String(shop.phone || "")
          .replace(/\D/g, "")
          .replace(/^0/, "62"),
    specialization: specText,
    spec: specText,
    can: { phone: canPhone, laptop: canLaptop },
    sLat,
    sLng,
    km:
      rcValidCoords(userLat, userLng) && rcValidCoords(parsedLat, parsedLng)
        ? distKm(userLat, userLng, sLat, sLng)
        : Infinity,
    isVerified: true,
    status: "Verified",
    badge: "Mitra Terverifikasi",
  };
}

function rcValidCoords(lat, lng) {
  return (
    lat !== null &&
    lat !== "" &&
    lat !== undefined &&
    lng !== null &&
    lng !== "" &&
    lng !== undefined &&
    Number.isFinite(Number(lat)) &&
    Number.isFinite(Number(lng)) &&
    Number(lat) >= -90 &&
    Number(lat) <= 90 &&
    Number(lng) >= -180 &&
    Number(lng) <= 180
  );
}

let rcMerchantRegistrationToastTimer;

function rcShowMerchantRegistrationToast(message, success) {
  const toast = document.getElementById("merchantRegistrationToast");
  if (!toast) return;
  toast.textContent = message;
  toast.className =
    "fixed bottom-5 left-1/2 -translate-x-1/2 z-[70] max-w-[calc(100vw-2rem)] rounded-xl border px-4 py-3 text-sm font-semibold shadow-lg " +
    (success
      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
      : "border-rose-200 bg-rose-50 text-rose-800");
  clearTimeout(rcMerchantRegistrationToastTimer);
  rcMerchantRegistrationToastTimer = setTimeout(() => {
    toast.classList.add("hidden");
  }, 1100);
}

window.handleMerchantRegister = async function (event) {
  event?.preventDefault();
  const field = (id) => rcVal(id).trim();
  const rawMapsInput = field("regShopMaps");
  const mapsUrl = rawMapsInput.match(/https?:\/\/\S+/i)?.[0] || rawMapsInput;
  const coords =
    mapsUrl.match(/@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/) ||
    mapsUrl.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/) ||
    mapsUrl.match(
      /[?&](?:q|query|destination|ll)=(-?\d+(?:\.\d+)?)[,%2C]+(-?\d+(?:\.\d+)?)/i,
    );
  const rawLat = (field("regShopLat") || coords?.[1] || "").replace(",", ".");
  const rawLng = (field("regShopLng") || coords?.[2] || "").replace(",", ".");
  let lat = rawLat && Number.isFinite(Number(rawLat)) ? Number(rawLat) : null;
  let lng = rawLng && Number.isFinite(Number(rawLng)) ? Number(rawLng) : null;

  if (
    (lat === null || lng === null) &&
    /^https?:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps)/i.test(mapsUrl) &&
    window.RCBackend?.sb
  ) {
    try {
      const { data } = await window.RCBackend.sb.functions.invoke(
        "resolve-maps-url",
        { body: { url: mapsUrl } },
      );
      if (data?.lat && data?.lng) {
        lat = Number(data.lat);
        lng = Number(data.lng);
      }
    } catch (err) {
      console.warn("Gagal mengekstrak koordinat link pendek Maps:", err);
    }
  }
  if (lat === null || lng === null) {
    const addrQuery = [
      field("regShopAddress"),
      field("regShopCity"),
      "Indonesia",
    ]
      .filter(Boolean)
      .join(", ");
    if (addrQuery) {
      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(addrQuery)}`,
        );
        const geo = await res.json();
        if (Array.isArray(geo) && geo.length > 0) {
          lat = Number(Number(geo[0].lat).toFixed(6));
          lng = Number(Number(geo[0].lon).toFixed(6));
        }
      } catch (err) {
        console.warn("Geocoding alamat gagal:", err);
      }
    }
  }
  const specialization = field("regShopSpec");
  const spec =
    /laptop/i.test(specialization) && /smartphone|hp/i.test(specialization)
      ? "both"
      : /laptop/i.test(specialization)
        ? "laptop"
        : "phone";
  const shop = {
    name: field("regShopName"),
    city: field("regShopCity") || "Belum diisi",
    province: field("regShopProvince") || "Belum diisi",
    address: field("regShopAddress"),
    mapsUrl,
    lat,
    lng,
    phone: field("regShopPhone").replace(/\D/g, "").replace(/^0/, "62"),
    email: field("regMerchantEmail").toLowerCase(),
    loginPin: field("regMerchantPin") || RC_DEMO_PIN || "123456",
    specialization,
    type: spec,
    spec: specialization,
    can: { phone: spec !== "laptop", laptop: spec !== "phone" },
    status: "Pending",
    source: "website-registration",
    createdAt: Date.now(),
  };

  let saved = true;
  try {
    if (window.RCBackend?.registerMerchant) {
      await window.RCBackend.registerMerchant(shop);
    }
    RCMerchantStore.upsert(shop);
  } catch (error) {
    saved = false;
    console.error("Gagal menyimpan mitra ke Supabase:", error);
    alert(
      error?.message ||
        "Penyimpanan formulir di website gagal. Anda tetap dapat menghubungi Admin untuk konfirmasi.",
    );
  }

  closeMerchantAuthModal();
  document.getElementById("merchantForm")?.reset();
  const adminPhone = "6289509814543";
  const message =
    `Halo Admin *RepairConnect*, saya ingin mengkonfirmasi pendaftaran Mitra Berlangganan:\n\n` +
    `• *Nama Toko:* ${shop.name}\n• *Spesialisasi:* ${shop.specialization}\n• *Daerah:* ${shop.city}, ${shop.province}\n• *Alamat / Google Maps:* ${shop.address || shop.mapsUrl}\n• *No. WhatsApp Toko:* ${shop.phone}\n\nMohon info langkah selanjutnya untuk aktivasi badge Mitra Terverifikasi. Terima kasih!`;
  const whatsapp = document.getElementById("merchantConfirmWhatsapp");
  if (whatsapp)
    whatsapp.href = `https://wa.me/${adminPhone}?text=${encodeURIComponent(message)}`;
  const confirmation = document.getElementById("merchantConfirmModal");
  if (confirmation) {
    confirmation.dataset.saved = String(saved);
    const confirmationMessage = document.getElementById(
      "merchantConfirmMessage",
    );
    if (confirmationMessage)
      confirmationMessage.textContent = saved
        ? "Pendaftaran tersimpan di website dengan status Pending. Hubungi admin untuk konfirmasi sebelum badge Mitra Terverifikasi diaktifkan."
        : "Pendaftaran belum berhasil tersimpan di website. Hubungi admin untuk konfirmasi dan kirim ulang detail toko melalui WhatsApp.";
    rcShowMerchantRegistrationToast(
      saved
        ? "Pendaftaran berhasil dikirim dan berstatus Pending."
        : "Pendaftaran gagal disimpan. Silakan hubungi Admin untuk konfirmasi.",
      saved,
    );
    setTimeout(() => {
      confirmation.classList.remove("hidden");
      confirmation.classList.add("flex");
    }, 1200);
  }
};

window.closeMerchantConfirmModal = function () {
  const confirmation = document.getElementById("merchantConfirmModal");
  if (!confirmation) return;
  confirmation.classList.add("hidden");
  confirmation.classList.remove("flex");
};

window.addEventListener("storage", (event) => {
  if (event.key !== RCMerchantStore.key) return;
  const lat = Number(lastCoords?.lat || userData?.lat);
  const lng = Number(lastCoords?.lng || userData?.lng);
  if (Number.isFinite(lat) && Number.isFinite(lng))
    window.renderShops([], lat, lng);
});

window.addEventListener("storage", (event) => {
  if (
    event.key === "rc_passport_requests" ||
    event.key === RC_PASSPORT_HISTORY_KEY
  ) {
    window.dispatchEvent(new CustomEvent("rc-passport-history-updated"));
  }
});

function rcPassportRecords() {
  const manual = rcLoad(RC_PASSPORT_HISTORY_KEY, []);
  const requests = rcLoad(RC_REQ_KEY, []);
  const owner = rcPhoneKey(userData?.phone);
  const rows = [
    ...(Array.isArray(manual) ? manual : []),
    ...(Array.isArray(requests)
      ? requests
          .filter(
            (record) =>
              record.status === "verified" || record.status === "pending",
          )
          .map((record) => ({
            ...record,
            shopName: record.shopName || record.shopKey || "",
            createdAt: record.createdAt || record.verifiedAt || Date.now(),
          }))
      : []),
  ].filter(
    (record) => !owner || !record.ownerPhone || record.ownerPhone === owner,
  );
  const seen = new Set();
  return rows
    .filter((record) => {
      const key = record.code || record.id;
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
}

function rcPassportExpiry(record) {
  return (
    Number(record.expiresAt) ||
    Number(record.createdAt || Date.now()) +
      Number(record.warrantyDays || 30) * 86400000
  );
}

function rcPassportQrUrl(record) {
  const url = new URL(window.location.pathname, window.location.origin);
  const params = new URLSearchParams({
    pass: record.code,
    device: record.deviceName || "",
    shop: record.shopName || record.shopKey || "",
    service: record.detail || "",
    days: String(record.warrantyDays || 30),
    expires: String(rcPassportExpiry(record)),
  });
  url.search = params.toString();
  return url.toString();
}

window.openAddPassportModal = function () {
  const modal = rcEl("addPassportModal");
  if (!modal) return;
  rcFillShopSelect("newPassShop");
  modal.querySelector("form")?.reset();
  rcEl("newPassName").value = "";
  rcEl("newPassShop").value = "";
  rcEl("newPassDetail").value = "";
  if (rcEl("newPassDays")) rcEl("newPassDays").value = "30";
  if (rcEl("newPassDaysManual")) {
    rcEl("newPassDaysManual").value = "";
    rcEl("newPassDaysManual").classList.add("hidden");
    rcEl("newPassDaysManual").required = false;
  }
  savedReceiptDataUrl = null;
  if (rcEl("receiptPreviewImg")) {
    rcEl("receiptPreviewImg").removeAttribute("src");
    rcEl("receiptPreviewImg").classList.add("hidden");
  }
  modal.classList.remove("hidden");
};

window.handleSavePassport = function (event) {
  event.preventDefault();
  const deviceName = rcVal("newPassName").trim();
  const shopName = rcVal("newPassShop").trim();
  const detail = rcVal("newPassDetail").trim();
  const selectedDays = rcVal("newPassDays");
  const manualDays = Number.parseInt(rcVal("newPassDaysManual"), 10);
  const warrantyDays =
    selectedDays === "manual" ? manualDays : Number.parseInt(selectedDays, 10);
  const receiptImg =
    typeof savedReceiptDataUrl === "string" &&
    savedReceiptDataUrl.startsWith("data:image/")
      ? savedReceiptDataUrl
      : "";

  if (!deviceName || !shopName || !detail) {
    alert("Lengkapi perangkat, nama toko, dan tindakan servis.");
    return;
  }
  if (
    !Number.isInteger(warrantyDays) ||
    warrantyDays < 1 ||
    warrantyDays > 3650
  ) {
    alert("Masa garansi harus antara 1 sampai 3650 hari.");
    return;
  }
  if (!receiptImg) {
    alert("Unggah foto nota atau kondisi perangkat terlebih dahulu.");
    return;
  }

  const createdAt = Date.now();
  const code = `RC-PASS-${createdAt.toString().slice(-5)}${Math.random().toString(36).slice(2, 4).toUpperCase()}`;
  const record = {
    id: code,
    code,
    ownerName: userData?.name || "Pengguna RepairConnect",
    ownerPhone: rcPhoneKey(userData?.phone),
    deviceName,
    shopName,
    shopKey: shopName,
    detail,
    warrantyDays,
    createdAt,
    verifiedAt: createdAt,
    expiresAt: createdAt + warrantyDays * 86400000,
    status: "verified",
    receiptImg,
    source: "manual-passport",
  };

  const history = rcLoad(RC_PASSPORT_HISTORY_KEY, []);
  if (
    !rcSave(RC_PASSPORT_HISTORY_KEY, [
      record,
      ...(Array.isArray(history) ? history : []),
    ])
  )
    return;
  rcSave("repairConnectPassport", {
    id: record.id,
    code: record.code,
    deviceName: record.deviceName,
    shopName: record.shopName,
    detail: record.detail,
    warrantyDays: record.warrantyDays,
    expiresAt: record.expiresAt,
    status: record.status,
    createdAt: record.createdAt,
  });

  savedReceiptDataUrl = null;
  event.target.reset();
  if (rcEl("receiptPreviewImg")) {
    rcEl("receiptPreviewImg").removeAttribute("src");
    rcEl("receiptPreviewImg").classList.add("hidden");
  }
  closeAddPassportModal();
  window.renderSavedPassport();
  window.generateAndShowQR(code);
  alert("Nota dan QR Passport berhasil disimpan.");
};

window.renderSavedPassport = function () {
  const records = rcPassportRecords();
  const latest = records[0];
  const title = rcEl("passDeviceTitle");
  if (!title) return;
  const desc = rcEl("passDeviceDesc");
  const badge = rcEl("passStatusBadge");
  const qrButton = rcEl("passQrBtn");
  const historyBox = rcEl("passportHistory");
  const healthTitle = rcEl("healthDeviceName");
  const healthValue = rcEl("healthScoreValue");
  const healthStatus = rcEl("healthScoreStatus");
  const healthBar = rcEl("healthScoreBar");
  const advice = rcEl("preventiveAdviceText");

  if (!latest) {
    title.textContent = "Belum Ada Nota Terdaftar";
    if (desc)
      desc.textContent =
        "Daftarkan nota servis pertama Anda untuk membuat QR Passport";
    badge?.classList.add("hidden");
    qrButton?.classList.add("hidden");
    if (historyBox) historyBox.innerHTML = "";
    if (healthTitle) healthTitle.textContent = "Belum Ada Perangkat";
    if (healthValue) healthValue.textContent = "--%";
    if (healthStatus) healthStatus.textContent = "Menunggu Data";
    if (healthBar) healthBar.style.width = "0%";
    if (advice)
      advice.textContent =
        'Belum ada riwayat servis tercatat. Klik "+ Daftarkan Nota" untuk menambahkan perangkat.';
    return;
  }

  const expiresAt = rcPassportExpiry(latest);
  const active = Date.now() <= expiresAt;
  const expiryText = new Date(expiresAt).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  title.textContent = `${latest.deviceName} — ${latest.detail}`;
  if (desc)
    desc.textContent = `Tempat Servis: ${latest.shopName || latest.shopKey} • Berlaku s/d ${expiryText} (${latest.warrantyDays} Hari)`;
  if (badge) {
    badge.textContent = active
      ? `Garansi Aktif (${latest.warrantyDays} Hari)`
      : "Garansi Berakhir";
    badge.className = `text-[10px] font-bold px-2.5 py-1 rounded-full ${active ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-700"}`;
  }
  if (qrButton) {
    qrButton.classList.remove("hidden");
    qrButton.style.display = "inline-flex";
    qrButton.onclick = () => window.generateAndShowQR(latest.code);
  }

  if (healthTitle) healthTitle.textContent = latest.deviceName;
  const ageDays = Math.max(
    0,
    Math.floor((Date.now() - Number(latest.createdAt)) / 86400000),
  );
  const healthScore = Math.max(
    60,
    Math.min(
      100,
      100 - Math.floor(ageDays / 7) + Math.min(8, (records.length - 1) * 2),
    ),
  );
  if (healthValue) healthValue.textContent = `${healthScore}%`;
  if (healthStatus)
    healthStatus.textContent = active
      ? "Kondisi Terpantau"
      : "Perlu Pemeriksaan";
  if (healthBar) {
    healthBar.style.width = `${healthScore}%`;
    healthBar.className = `h-full rounded-full ${healthScore >= 80 ? "bg-emerald-500" : "bg-amber-500"}`;
  }
  if (advice)
    advice.textContent = `Perangkat ${latest.deviceName} tercatat menjalani ${latest.detail} di ${latest.shopName || latest.shopKey}. Simpan QR Passport dan bukti nota untuk pengecekan garansi.`;

  if (historyBox)
    historyBox.innerHTML = records
      .slice(1)
      .map((record) => {
        const validUntil = new Date(
          rcPassportExpiry(record),
        ).toLocaleDateString("id-ID", {
          day: "numeric",
          month: "short",
          year: "numeric",
        });
        const state =
          Date.now() <= rcPassportExpiry(record)
            ? "Garansi Aktif"
            : "Garansi Berakhir";
        return `<div class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3 py-3 text-[11px]">
        <div class="min-w-0 flex-1"><p class="truncate font-bold text-slate-800">${escapeHtml(record.deviceName)} — ${escapeHtml(record.detail)}</p><p class="mt-1 truncate text-slate-500">${escapeHtml(record.shopName || record.shopKey)} · ${state} s/d ${validUntil}</p></div>
        <button type="button" onclick="generateAndShowQR('${escapeHtml(record.code)}')" class="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 font-bold text-blue-700 hover:bg-blue-100"><i class="fa-solid fa-qrcode"></i> QR Passport</button>
      </div>`;
      })
      .join("");
};

window.generateAndShowQR = function (code) {
  const record = rcPassportRecords().find((item) => item.code === code);
  if (!record) {
    alert("Data QR Passport tidak ditemukan pada perangkat ini.");
    return;
  }
  const canvas = rcEl("qrcodeCanvas");
  if (!canvas || typeof QRCode === "undefined") {
    alert("Library QR Code belum berhasil dimuat.");
    return;
  }
  canvas.innerHTML = "";
  const qrPayload = rcPassportQrUrl(record);
  try {
    new QRCode(canvas, {
      text: qrPayload,
      width: 160,
      height: 160,
      correctLevel: QRCode.CorrectLevel.L,
    });
  } catch (err) {
    canvas.innerHTML = "";
    const shortUrl = `${window.location.origin}${window.location.pathname}?pass=${encodeURIComponent(record.code || "")}`;
    new QRCode(canvas, {
      text: shortUrl.length <= 220 ? shortUrl : String(record.code || "RC-QR"),
      width: 160,
      height: 160,
      correctLevel: QRCode.CorrectLevel.L,
    });
  }
  rcEl("qrPassCode").textContent = `ID: ${record.code}`;
  rcEl("qrModalShopName").textContent =
    `Lokasi Servis: ${record.shopName || record.shopKey}`;
  const receipt = rcEl("qrModalReceiptPreview");
  if (record.receiptImg) {
    receipt.src = record.receiptImg;
    receipt.classList.remove("hidden");
  } else {
    receipt.removeAttribute("src");
    receipt.classList.add("hidden");
  }
  rcEl("qrModal").classList.remove("hidden");
};

window.openPassportCertificate = function (params) {
  const query = params || new URLSearchParams(window.location.search);
  const code = query.get("pass") || query.get("qr");
  if (!code) return;
  const stored = [
    ...rcLoad(RC_PASSPORT_HISTORY_KEY, []),
    ...rcLoad(RC_REQ_KEY, []),
  ].find((record) => record.code === code || record.id === code);
  const record = stored || {
    code,
    deviceName: query.get("device") || "-",
    shopName: query.get("shop") || "-",
    detail: query.get("service") || "-",
    warrantyDays: Number(query.get("days")) || 30,
    expiresAt: Number(query.get("expires")) || Date.now() + 30 * 86400000,
    status: "verified",
  };
  const expiry = rcPassportExpiry(record);
  const active = Date.now() <= expiry;
  rcEl("certificateCode").textContent = `ID: ${record.code || code}`;
  rcEl("certificateShop").textContent =
    record.shopName || record.shopKey || "-";
  rcEl("certificateDevice").textContent = record.deviceName || "-";
  rcEl("certificateService").textContent = record.detail || "-";
  rcEl("certificateWarranty").textContent =
    `Garansi ${record.warrantyDays || 30} Hari (${active ? "Aktif" : "Berakhir"})`;
  const receipt = rcEl("certificateReceipt");
  const noReceipt = rcEl("certificateNoReceipt");
  if (record.receiptImg) {
    receipt.src = record.receiptImg;
    receipt.classList.remove("hidden");
    noReceipt.classList.add("hidden");
  } else {
    receipt.removeAttribute("src");
    receipt.classList.add("hidden");
    noReceipt.classList.remove("hidden");
  }
  const modal = rcEl("passportCertificateModal");
  modal.classList.remove("hidden");
  modal.classList.add("flex");
};

window.closePassportCertificate = function () {
  const modal = rcEl("passportCertificateModal");
  modal?.classList.add("hidden");
  modal?.classList.remove("flex");
  const url = new URL(window.location.href);
  url.searchParams.delete("pass");
  url.searchParams.delete("qr");
  window.history.replaceState({}, "", `${url.pathname}${url.hash}`);
};

window.syncQrModalState = function () {
  window.renderSavedPassport();
};
window.updatePreventiveCareUI = function () {
  window.renderSavedPassport();
};

window.addEventListener("DOMContentLoaded", () => {
  window.renderSavedPassport();
  window.openPassportCertificate();
});
window.addEventListener("storage", (event) => {
  if (event.key === RC_PASSPORT_HISTORY_KEY || event.key === RC_REQ_KEY)
    window.renderSavedPassport();
});

// =====================================================================
// KK-04 REVISI: DISCLAIMER HARGA DINAMIS & DASHBOARD STATISTIK MITRA
// =====================================================================
(function () {
  const ANALYTICS_KEY = "rc_merchant_analytics_v2";

  function getAnalytics() {
    try {
      return JSON.parse(localStorage.getItem(ANALYTICS_KEY)) || {};
    } catch {
      return {};
    }
  }

  function saveAnalytics(data) {
    localStorage.setItem(ANALYTICS_KEY, JSON.stringify(data));
  }

  function trackMerchantEvent(shopName, eventType) {
    if (!shopName) return;
    const cleanName = shopName
      .replace(/\s*\(Mitra Terverifikasi.*\)/i, "")
      .trim();
    const data = getAnalytics();
    if (!data[cleanName]) {
      data[cleanName] = {
        profileViews: 0,
        waClicks: 0,
        qrIssued: 0,
        lastActive: new Date().toISOString(),
        logs: [],
      };
    }
    if (eventType === "view") data[cleanName].profileViews += 1;
    if (eventType === "wa_click") data[cleanName].waClicks += 1;
    if (eventType === "qr_issued") data[cleanName].qrIssued += 1;

    data[cleanName].lastActive = new Date().toISOString();
    data[cleanName].logs.unshift({
      type: eventType,
      time: new Date().toLocaleString("id-ID"),
    });
    data[cleanName].logs = data[cleanName].logs.slice(0, 20);
    saveAnalytics(data);
  }

  document.addEventListener("click", (e) => {
    const link = e.target.closest(
      "a[href*='wa.me'], a[href*='api.whatsapp.com']",
    );
    if (link) {
      const card = link.closest("[data-shop-name], .shop-card, .merchant-card");
      const shopTitle =
        card?.getAttribute("data-shop-name") ||
        card?.querySelector("h3, h4, .shop-name")?.textContent ||
        "Triple-D Gadget Care";
      trackMerchantEvent(shopTitle, "wa_click");
    }
  });

  function injectPriceDisclaimer() {
    const targetContainers = document.querySelectorAll(
      "#aiResult, #estimationResult, .estimation-card, .price-summary",
    );

    targetContainers.forEach((box) => {
      if (box.querySelector(".rc-kk04-disclaimer")) return;
      if (box.textContent.trim().length < 20) return;

      const disclaimer = document.createElement("div");
      disclaimer.className = "rc-kk04-disclaimer";
      disclaimer.style.cssText =
        "margin-top:12px;padding:10px 12px;border-radius:10px;background:#fffbeb;border:1px solid #fcd34d;color:#92400e;font-size:12.5px;line-height:1.5;";
      disclaimer.innerHTML = `
        <strong>Catatan Acuan Harga:</strong> Nominal di atas merupakan <em>estimasi standar awal</em>. 
        Harga aktual dapat menyesuaikan fluktuasi harga suku cadang dari distributor serta hasil pemeriksaan fisik perangkat oleh teknisi di tempat servis.
      `;
      box.appendChild(disclaimer);
    });
  }

  const observer = new MutationObserver(() => {
    injectPriceDisclaimer();
    rcSyncOrHideEmptyEstimateBanner();
  });
  observer.observe(document.body, { childList: true, subtree: true });

  function createMerchantDashboardUI() {
    if (document.getElementById("rcMerchantDashboardModal")) return;

    const modal = document.createElement("div");
    modal.id = "rcMerchantDashboardModal";
    modal.style.cssText =
      "display:none;position:fixed;inset:0;z-index:9999;background:rgba(15,23,42,0.6);align-items:center;justify-content:center;padding:16px;";
    modal.innerHTML = `
      <div style="background:#fff;width:100%;max-width:680px;max-height:90vh;overflow-y:auto;border-radius:16px;padding:20px;box-shadow:0 20px 25px -5px rgba(0,0,0,0.2);font-family:inherit;">
        <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #e2e8f0;padding-bottom:12px;margin-bottom:16px;">
          <div>
            <span style="display:inline-block;padding:2px 8px;border-radius:999px;background:#ccfbf1;color:#0f766e;font-size:11px;font-weight:700;">MITRA PERCONTOHAN TERVERIFIKASI</span>
            <h3 style="margin:4px 0 0;font-size:18px;color:#0f172a;">Dashboard Statistik Mitra Toko</h3>
          </div>
          <button id="closeMerchantDash" style="border:none;background:#f1f5f9;width:32px;height:32px;border-radius:8px;font-size:18px;cursor:pointer;">&times;</button>
        </div>

        <div style="margin-bottom:14px;">
          <label style="display:block;font-size:12px;font-weight:600;color:#475569;margin-bottom:4px;">Pilih Profil Toko Mitra:</label>
          <select id="merchantDashSelector" style="width:100%;padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;font-size:14px;"></select>
        </div>

        <div id="merchantDashStats" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin-bottom:16px;"></div>

        <div style="padding:12px;border-radius:10px;background:#f8fafc;border:1px solid #e2e8f0;margin-bottom:16px;font-size:13px;color:#334155;">
          <strong>Status Keanggotaan B2B:</strong> Paket Mitra Terverifikasi (Rp 50.000/bulan — <em>Masa Uji Coba Gratis Aktif</em>, tanpa potongan komisi transaksi).
        </div>

        <div>
          <h4 style="font-size:14px;color:#0f172a;margin:0 0 8px;">Riwayat Aktivitas Pelanggan Masuk</h4>
          <div id="merchantDashLogs" style="font-size:12.5px;color:#475569;max-height:160px;overflow-y:auto;border:1px solid #e2e8f0;border-radius:8px;padding:8px;"></div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    document.getElementById("closeMerchantDash").onclick = () => {
      modal.style.display = "none";
    };
    modal.addEventListener("click", (e) => {
      if (e.target === modal) modal.style.display = "none";
    });
  }

  window.addEventListener("DOMContentLoaded", () => {
    createMerchantDashboardUI();
    injectPriceDisclaimer();
  });
})();

// =====================================================================
// OVERRIDE FINAL: 100% OTOMATIS BERDASARKAN TITIK GPS PENGGUNA (8 KM)
// =====================================================================
(function () {
  const MAX_RADIUS_KM = 8;
  window.__rcRadiusUsed = MAX_RADIUS_KM;

  // Opsional: isi URL Supabase Edge Function jika sudah menghubungkan Google Places API
  // Contoh: "https://xxxx.supabase.co/functions/v1/nearby-repair-shops"
  const PLACES_PROXY_URL = window.RC_PLACES_PROXY_URL || "";
  const TOMTOM_API_KEY = "Rd0sFEyBhP9CYbAmn76kAhmF4azYeWlP";

  async function queryTomTom(lat, lng, radiusM, onBatch) {
    if (!TOMTOM_API_KEY) {
      return [];
    }

    const searchConfigs = [
      { q: "servis hp", osmValue: "mobile_phone" },
      { q: "servis laptop", osmValue: "computer" },
      { q: "service iphone", osmValue: "mobile_phone" },
    ];

    const settled = await Promise.allSettled(
      searchConfigs.map(async ({ q, osmValue }) => {
        const url = `https://api.tomtom.com/search/2/search/${encodeURIComponent(
          q,
        )}.json?key=${encodeURIComponent(
          TOMTOM_API_KEY,
        )}&lat=${lat}&lon=${lng}&radius=${radiusM}&limit=50&countrySet=ID&language=id-ID`;

        const data = await fetchWithTimeout(url, {}, 9000, { results: [] });
        return (data?.results || [])
          .filter((item) => item?.poi?.name && item?.position)
          .map((item) => ({
            type: "node",
            lat: Number(item.position.lat),
            lon: Number(item.position.lon),
            tags: {
              name: String(item.poi.name).trim(),
              address: String(item.address?.freeformAddress || "").trim(),
              phone: String(item.poi.phone || "").trim(),
              osm_key: "shop",
              osm_value: osmValue,
              tomtom_categories: Array.isArray(item.poi?.categories)
                ? item.poi.categories.join(" ")
                : "",
            },
          }));
      }),
    );

    const results = settled.flatMap((r) =>
      r.status === "fulfilled" ? r.value : [],
    );
    if (results.length && typeof onBatch === "function") {
      onBatch(results);
    }
    return results;
  }

  try {
    Object.keys(localStorage).forEach((k) => {
      if (k.startsWith("rc_maps_v") || k.startsWith("rc_osm_raw_v")) {
        localStorage.removeItem(k);
      }
    });
  } catch {}

  const _distKm =
    typeof distKm === "function"
      ? distKm
      : (lat1, lon1, lat2, lon2) => {
          const R = 6371;
          const dLat = ((lat2 - lat1) * Math.PI) / 180;
          const dLon = ((lon2 - lon1) * Math.PI) / 180;
          const a =
            Math.sin(dLat / 2) ** 2 +
            Math.cos((lat1 * Math.PI) / 180) *
              Math.cos((lat2 * Math.PI) / 180) *
              Math.sin(dLon / 2) ** 2;
          return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        };

  const _norm =
    typeof normStr === "function"
      ? normStr
      : (s) =>
          String(s || "")
            .toLowerCase()
            .replace(/[^a-z0-9]/g, "");

  function detectSelectedDeviceCategory() {
    const rawType = String(rcVal("deviceType") || "").toLowerCase();
    const rawBrand = String(rcVal("deviceBrand") || "").toLowerCase();
    const combined = `${rawType} ${rawBrand}`.trim();
    if (!combined) return null;

    if (
      /\b(laptop|notebook|macbook|imac|komputer|computer|pc|ultrabook|chromebook|thinkpad|ideapad|rog|tuf|vivobook|zenbook|aspire|predator|pavilion|inspiron|latitude)\b/.test(
        combined,
      )
    ) {
      return "laptop";
    }
    if (
      /\b(hp|handphone|smartphone|phone|ponsel|iphone|ipad|tablet|android|oppo|vivo|realme|redmi|poco|infinix|tecno|itel)\b/.test(
        combined,
      )
    ) {
      return "phone";
    }
    return typeof deviceCategory === "function" ? deviceCategory() : null;
  }

  function serviceBadgeLabel(can) {
    if (can?.laptop && can?.phone) return "Servis HP & Laptop";
    if (can?.laptop) return "Servis Laptop & Komputer";
    return "Servis HP & Tablet";
  }

  async function fetchWithTimeout(
    url,
    options = {},
    ms = 9000,
    fallback = null,
  ) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), ms);
    try {
      const res = await fetch(url, { ...options, signal: ctrl.signal });
      return res.ok ? await res.json() : fallback;
    } catch {
      return fallback;
    } finally {
      clearTimeout(timer);
    }
  }

  // 1. Proxy Google Places (jika Supabase Edge Function sudah dipasang)
  async function queryGooglePlacesProxy(lat, lng, radiusM, onBatch) {
    if (!PLACES_PROXY_URL) return [];
    const data = await fetchWithTimeout(
      `${PLACES_PROXY_URL}?lat=${lat}&lng=${lng}&radius=${radiusM}`,
      {},
      10000,
      null,
    );
    const list = Array.isArray(data?.places) ? data.places : [];
    const mapped = list.map((p) => ({
      type: "node",
      lat: Number(p.lat),
      lon: Number(p.lng),
      tags: {
        name: p.name || "",
        address: p.address || "",
        phone: p.phone || "",
        osm_key: "shop",
        osm_value: "electronics_repair",
      },
    }));
    if (mapped.length && typeof onBatch === "function") onBatch(mapped);
    return mapped;
  }

  // 2. Overpass API (khusus tag repair & nama dengan kata kunci servis)
  async function runOverpassFast(query) {
    const endpoints = [
      "https://overpass-api.de/api/interpreter",
      "https://overpass.kumi.systems/api/interpreter",
      "https://overpass.private.coffee/api/interpreter",
    ];
    const tasks = endpoints.map(async (endpoint) => {
      const data = await fetchWithTimeout(
        endpoint,
        {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: "data=" + encodeURIComponent(query),
        },
        10000,
        null,
      );
      if (Array.isArray(data?.elements) && data.elements.length > 0) {
        return data.elements;
      }
      throw new Error("empty");
    });
    try {
      return await Promise.any(tasks);
    } catch {
      return [];
    }
  }

  async function queryOverpass(lat, lng, radiusM, onBatch) {
    const around = `around:${radiusM},${lat},${lng}`;
    const tagQuery = `[out:json][timeout:12];(
      nwr(${around})["craft"~"^(electronics_repair|computer_repair|phone_repair)$"];
      nwr(${around})["repair"~"^(yes|mobile_phone|computer|electronics)$"];
    );out center 300;`;

    const nameQuery = `[out:json][timeout:14];(
      nwr(${around})["name"~"(servis|service|reparasi|repair|teknisi|klinik|dokter|care|fix|icolor|ifixit|ssi pekunden)",i];
    );out center 350;`;

    const [tagRes, nameRes] = await Promise.allSettled([
      runOverpassFast(tagQuery).then((els) => {
        if (els.length && typeof onBatch === "function") onBatch(els);
        return els;
      }),
      runOverpassFast(nameQuery).then((els) => {
        if (els.length && typeof onBatch === "function") onBatch(els);
        return els;
      }),
    ]);

    return [
      ...(tagRes.status === "fulfilled" ? tagRes.value : []),
      ...(nameRes.status === "fulfilled" ? nameRes.value : []),
    ];
  }

  // 3. Photon Geocoder (khusus kueri jasa servis)
  async function queryPhotonOsm(lat, lng, radiusKm, onBatch) {
    const dLat = radiusKm / 111.32;
    const dLng = radiusKm / (111.32 * Math.cos((lat * Math.PI) / 180));
    const bbox = `${(lng - dLng).toFixed(5)},${(lat - dLat).toFixed(5)},${(lng + dLng).toFixed(5)},${(lat + dLat).toFixed(5)}`;

    const keywords = [
      "servis hp",
      "service hp",
      "servis laptop",
      "service laptop",
      "servis komputer",
      "service komputer",
      "service iphone",
      "reparasi hp",
    ];

    const merged = [];
    for (let i = 0; i < keywords.length; i += 4) {
      const batchWords = keywords.slice(i, i + 4);
      const settled = await Promise.allSettled(
        batchWords.map((w) =>
          fetchWithTimeout(
            `https://photon.komoot.io/api/?q=${encodeURIComponent(w)}&lat=${lat}&lon=${lng}&bbox=${bbox}&limit=40`,
            {},
            7000,
            { features: [] },
          ).then((d) =>
            (d?.features || [])
              .filter((f) => f.properties?.name)
              .map((f) => {
                const p = f.properties;
                return {
                  type: "node",
                  lat: f.geometry.coordinates[1],
                  lon: f.geometry.coordinates[0],
                  tags: {
                    name: p.name,
                    address: [p.street, p.district || p.suburb, p.city]
                      .filter(Boolean)
                      .join(", "),
                    osm_key: p.osm_key || "",
                    osm_value: p.osm_value || "",
                  },
                };
              }),
          ),
        ),
      );
      const batch = settled.flatMap((r) =>
        r.status === "fulfilled" ? r.value : [],
      );
      if (batch.length) {
        merged.push(...batch);
        if (typeof onBatch === "function") onBatch(batch);
      }
    }
    return merged;
  }

  // 4. Nominatim OSM (khusus kueri jasa servis)
  async function queryNominatimOsm(lat, lng, radiusKm, onBatch) {
    const dLat = radiusKm / 111.32;
    const dLng = radiusKm / (111.32 * Math.cos((lat * Math.PI) / 180));
    const viewbox = `${(lng - dLng).toFixed(5)},${(lat + dLat).toFixed(5)},${(lng + dLng).toFixed(5)},${(lat - dLat).toFixed(5)}`;
    const queries = [
      "servis hp",
      "service hp",
      "servis laptop",
      "service laptop",
      "service iphone",
    ];
    const merged = [];

    for (const q of queries) {
      const rows = await fetchWithTimeout(
        `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(q)}&bounded=1&viewbox=${viewbox}&limit=30&accept-language=id`,
        {},
        7000,
        [],
      );
      const batch = (Array.isArray(rows) ? rows : []).map((row) => ({
        type: "node",
        lat: Number(row.lat),
        lon: Number(row.lon),
        tags: {
          name: String(
            row.name || row.display_name?.split(",")[0] || "",
          ).trim(),
          address: String(row.display_name || "")
            .split(",")
            .slice(1, 4)
            .join(",")
            .trim(),
          osm_key: row.class || "",
          osm_value: row.type || "",
        },
      }));
      if (batch.length) {
        merged.push(...batch);
        if (typeof onBatch === "function") onBatch(batch);
      }
      await new Promise((r) => setTimeout(r, 950));
    }
    return merged;
  }

  function classifyGadgetNameAndTags(name, tagStr) {
    const rawName = String(name || "").trim();
    const n = " " + rawName.toLowerCase().replace(/[^a-z0-9]+/g, " ") + " ";
    const tag = String(tagStr || "")
      .toLowerCase()
      .replace(/_/g, " ");

    const hardExclude =
      /\b(pt|cv|tbk|persero|warung|nasi|makan|resto|restoran|cafe|kafe|kopi|kuliner|cokelat|chocolate|ayam|bakso|mie|soto|sate|seblak|catering|bakery|roti|mart|maart|minimarket|supermarket|swalayan|laser|cutting|gravir|acrylic|akrilik|reklame|advertising|percetakan|copyshop|photocopy|sablon|fotocopy|fotokopi|atk|sekolah|smk|sma|smp|sd|universitas|kampus|institut|akademi|bimbel|kursus|bank|atm|masjid|gereja|klinik gigi|klinik pratama|apotek|apotik|puskesmas|rumah sakit|hotel|kost|kos|notaris|travel|tour|ekspedisi|laundry|barber|salon|bengkel motor|bengkel mobil|auto|honda|yamaha|suzuki|toyota|daihatsu|velg|aki|radiator|knalpot|dinamo|las|kulkas|mesin cuci|pompa|ac|genset|tv|televisi|printer|proyektor|projector|telkomsel|grapari|indosat|smartfren|xl center|optik|kacamata|sepatu|jam tangan|kunci|jok|furniture|mebel|sofa|bangunan|material|wedding|dhl|makita|maktec|lakoni|niko|bosch|kurir|courier|cargo|logistik|generator|warnet|game net|esport|kamera|camera|accessory|accessories|aksesoris|asesoris|casing|tempered glass|antigores|pulsa|kuota|voucher|perdana|software|developer|dev|agency|konsultan|consultant|inovasi|rakit pc)\b/;
    if (hardExclude.test(n)) return { phone: false, laptop: false };

    const badTag =
      /\b(restaurant|fast food|cafe|food|bar|pub|convenience|supermarket|grocery|kiosk|hotel|motel|guest house|hospital|clinic|pharmacy|school|university|bank|atm|fuel|car|motorcycle|industrial|manufacturing|printing|copyshop|clothes|shoes|furniture|office)\b/;
    if (badTag.test(tag)) return { phone: false, laptop: false };

    const serviceSignal =
      /\b(servis|service|repair|perbaikan|reparasi|teknisi|spesialis|specialist|lcd|ic|motherboard|fix|care|clinic|klinik|dokter|center|centre|icolor|ifixit|fixpoint|ssi pekunden)\b/.test(
        n,
      );
    const isExplicitRepairTag =
      /\b(electronics repair|computer repair|phone repair|repair shop)\b/.test(
        tag,
      );

    if (!serviceSignal && !isExplicitRepairTag) {
      return { phone: false, laptop: false };
    }

    const hybridGadget =
      /\b(gadget|icolor|ifixit|fixpoint|dokter gadget|klinik gadget|ssi pekunden)\b/;
    const laptopDevice =
      /\b(laptop|notebook|komputer|computer|pc|macbook|imac|motherboard|comp|komp|maccare|dr mac|klinik apple)\b/;
    const phoneDevice =
      /\b(hp|phone|handphone|hand phone|ponsel|smartphone|iphone|ipad|tablet|android)\b/;
    const phoneBrand =
      /\b(samsung|oppo|vivo|xiaomi|realme|infinix|tecno|itel|honor|huawei|redmi|poco)\b/;
    const computerBrand =
      /\b(asus|rog|lenovo|acer|dell|msi|axioo|advan|zyrex)\b/;
    const genericCounter =
      /\b(cellular|celluler|seluler|selular|konter|counter|cell)\b/;

    const hasLaptopSignal =
      laptopDevice.test(n) ||
      computerBrand.test(n) ||
      /\b(computer repair)\b/.test(tag);

    const hasPhoneSignal =
      phoneDevice.test(n) ||
      phoneBrand.test(n) ||
      genericCounter.test(n) ||
      /\b(phone repair)\b/.test(tag);

    const isHybrid =
      hybridGadget.test(n) ||
      (hasLaptopSignal && hasPhoneSignal) ||
      (!hasLaptopSignal &&
        !hasPhoneSignal &&
        /\belectronics repair\b/.test(tag));

    return {
      phone: Boolean(isHybrid || hasPhoneSignal),
      laptop: Boolean(isHybrid || hasLaptopSignal),
    };
  }

  let dashboardFetchSeq = 0;
  let activeDashboardCoordKey = "";

  window.fetchNearbyRepairShops = async function (lat, lng) {
    if (rcIsGuestMode()) {
      rcLockGuestShopsView();
      return;
    }
    lat = parseFloat(lat);
    lng = parseFloat(lng);
    if (!rcValidCoords(lat, lng)) return;

    const coordKey = `${lat.toFixed(4)}_${lng.toFixed(4)}`;
    // Abaikan panggilan duplikat pada titik GPS yang sama agar shopCache tidak terhapus
    if (
      activeDashboardCoordKey === coordKey &&
      Array.isArray(shopCache) &&
      shopCache.length > 0
    ) {
      await window.renderShops(shopCache, lat, lng);
      return;
    }
    activeDashboardCoordKey = coordKey;

    lastCoords = { lat, lng };
    rcSave("rc_last_coords", lastCoords);
    rcSupabaseVerifiedCache = null;

    const seq = ++dashboardFetchSeq;
    const info = rcEl("shopRadiusInfo");
    shopCache = [];
    await window.renderShops([], lat, lng);
    if (info) {
      info.textContent = `Memuat tempat servis HP & Laptop di sekitar GPS (${lat.toFixed(4)}, ${lng.toFixed(4)})...`;
    }

    const seen = new Set();
    const appendEls = async (batch) => {
      if (seq !== dashboardFetchSeq || !Array.isArray(batch) || !batch.length) {
        return;
      }
      let added = false;
      for (const el of batch) {
        const name = _norm(el?.tags?.name || el?.name);
        const elLat = Number(el?.lat ?? el?.center?.lat ?? el?.sLat);
        const elLng = Number(el?.lon ?? el?.center?.lon ?? el?.sLng);
        if (!name || !Number.isFinite(elLat) || !Number.isFinite(elLng))
          continue;
        const key = `${name}_${elLat.toFixed(3)}_${elLng.toFixed(3)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        shopCache.push(el);
        added = true;
      }
      if (added) {
        await window.renderShops(shopCache, lat, lng);
      }
    };

    await Promise.allSettled([
      queryTomTom(lat, lng, MAX_RADIUS_KM * 1000, appendEls),
      queryGooglePlacesProxy(lat, lng, MAX_RADIUS_KM * 1000, appendEls),
      queryOverpass(lat, lng, MAX_RADIUS_KM * 1000, appendEls),
      queryPhotonOsm(lat, lng, MAX_RADIUS_KM, appendEls),
      queryNominatimOsm(lat, lng, MAX_RADIUS_KM, appendEls),
    ]);

    if (seq !== dashboardFetchSeq) return;
    window.__rcRadiusUsed = MAX_RADIUS_KM;
    await window.renderShops(shopCache, lat, lng);
  };

  window.renderShops = async function (elements, lat, lng) {
    if (rcIsGuestMode()) {
      rcLockGuestShopsView();
      return;
    }
    const latitude = Number(lat);
    const longitude = Number(lng);
    if (!rcValidCoords(latitude, longitude)) {
      return window.renderFallbackShops();
    }
    lastCoords = { lat: latitude, lng: longitude };
    const cat = detectSelectedDeviceCategory();

    const supabaseVerified =
      typeof rcLoadSupabaseVerifiedMerchants === "function"
        ? await rcLoadSupabaseVerifiedMerchants()
        : [];
    const localCustomVerified = RCMerchantStore.read().filter(
      (s) =>
        (s.status === "Verified" || s.isVerified === true) &&
        !String(s.id || "").startsWith("default-") &&
        s.id !== "legacy-official-triple-d",
    );

    const seenPhones = new Set();
    const rawPartners = [...supabaseVerified, ...localCustomVerified].filter(
      (shop) => {
        const phoneKey = String(shop.phone || "").replace(/\D/g, "");
        if (!shop.name || (phoneKey && seenPhones.has(phoneKey))) return false;
        if (phoneKey) seenPhones.add(phoneKey);
        return true;
      },
    );

    const resolvedPartners = await Promise.all(
      rawPartners.map((shop) => rcResolveMerchantCoords(shop)),
    );

    const verifiedPartners = resolvedPartners
      .map((shop) => {
        const mapped = rcMapVerifiedShop(shop, latitude, longitude);
        return {
          ...mapped,
          specialization: serviceBadgeLabel(mapped.can),
          spec: serviceBadgeLabel(mapped.can),
        };
      })
      .filter((shop) => {
        const matchCat = !cat
          ? shop.can?.phone || shop.can?.laptop
          : shop.can?.[cat];
        return matchCat && Number.isFinite(shop.km) && shop.km <= MAX_RADIUS_KM;
      })
      .sort((a, b) => a.km - b.km);

    const verifiedNames = new Set(
      verifiedPartners.map((shop) =>
        _norm(shop.name.replace(/\s*\(mitra terverifikasi\)/i, "")),
      ),
    );

    const publicShops = (Array.isArray(elements) ? elements : [])
      .map((element) => {
        const tags = element.tags || {};
        const shopLat = Number(
          element.lat ?? element.center?.lat ?? element.sLat,
        );
        const shopLng = Number(
          element.lon ?? element.center?.lon ?? element.sLng,
        );
        const name = String(tags.name || element.name || "").trim();
        const mapTags = [
          tags.osm_key,
          tags.osm_value,
          tags.shop,
          tags.craft,
          tags.office,
          tags.amenity,
          tags.tomtom_categories,
        ]
          .filter(Boolean)
          .join(" ");
        const address =
          tags.address ||
          [
            tags["addr:street"],
            tags["addr:suburb"] || tags["addr:village"],
            tags["addr:city"],
          ]
            .filter(Boolean)
            .join(", ");
        const capability = classifyGadgetNameAndTags(name, mapTags);
        const badgeText = serviceBadgeLabel(capability);

        return {
          name,
          address,
          phone:
            typeof normalizePhone === "function"
              ? normalizePhone(
                  tags.phone ||
                    tags["contact:phone"] ||
                    tags["contact:whatsapp"],
                )
              : null,
          sLat: shopLat,
          sLng: shopLng,
          km:
            Number.isFinite(shopLat) && Number.isFinite(shopLng)
              ? _distKm(latitude, longitude, shopLat, shopLng)
              : Infinity,
          isVerified: false,
          status: "Unverified",
          can: capability,
          specialization: badgeText,
          spec: badgeText,
          osmTag: mapTags,
        };
      })
      .filter((shop) => {
        const normalizedName = _norm(
          shop.name.replace(/\s*\(mitra terverifikasi\)/i, ""),
        );
        const matchCat = !cat
          ? shop.can.phone || shop.can.laptop
          : shop.can[cat];
        return (
          shop.name &&
          rcValidCoords(shop.sLat, shop.sLng) &&
          Number.isFinite(shop.km) &&
          shop.km <= MAX_RADIUS_KM &&
          matchCat &&
          !verifiedNames.has(normalizedName)
        );
      })
      .sort((a, b) => a.km - b.km)
      .filter(
        (shop, idx, arr) =>
          arr.findIndex((x) => _norm(x.name) === _norm(shop.name)) === idx,
      );

    const shops = [...verifiedPartners, ...publicShops];
    window.__rcFallback = publicShops.length === 0;
    window.__shopList = shops;
    if (shops.length) displayShopsHTML(shops);
    else window.renderFallbackShops();
  };

  window.renderFallbackShops = async function () {
    if (rcIsGuestMode()) {
      rcLockGuestShopsView();
      return;
    }
    if (Array.isArray(window.__shopList) && window.__shopList.length > 0)
      return;
    const lat = Number(lastCoords?.lat || userData?.lat);
    const lng = Number(lastCoords?.lng || userData?.lng);
    const hasGps = Number.isFinite(lat) && Number.isFinite(lng);
    const box = rcEl("shopsContainer");
    if (!box) return;
    box.innerHTML = hasGps
      ? `<div class="sm:col-span-2 bg-amber-50 border border-amber-200 rounded-2xl p-5 text-xs text-amber-900 space-y-2.5"><p class="font-bold"><i class="fa-solid fa-triangle-exclamation mr-1"></i>Belum ada tempat servis HP/Laptop dalam radius ${MAX_RADIUS_KM} km dari titik GPS ini.</p><button type="button" onclick="fetchNearbyRepairShops(${lat}, ${lng})" class="bg-amber-500 hover:bg-amber-600 text-white font-semibold px-4 py-2 rounded-xl">Muat Ulang</button></div>`
      : `<div class="sm:col-span-2 bg-blue-50 border border-blue-200 rounded-2xl p-5 text-xs text-blue-900 space-y-2"><p class="font-bold"><i class="fa-solid fa-location-crosshairs mr-1"></i>Lokasi GPS belum aktif.</p><button type="button" onclick="useMyLocation()" class="bg-blue-600 hover:bg-blue-700 text-white font-semibold px-4 py-2 rounded-xl">Aktifkan GPS Sekarang</button></div>`;
  };

  function syncSelectedCategoryAndRerender() {
    const cat = detectSelectedDeviceCategory();
    try {
      if (cat) localStorage.setItem("rc_selected_cat", cat);
    } catch {}
    document
      .querySelectorAll('a[href*="tempat-servis.html"]')
      .forEach((link) => {
        link.href = cat
          ? `tempat-servis.html?cat=${cat}`
          : "tempat-servis.html";
      });

    const lat = Number(lastCoords?.lat || userData?.lat);
    const lng = Number(lastCoords?.lng || userData?.lng);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      window.renderShops(Array.isArray(shopCache) ? shopCache : [], lat, lng);
    }
    return cat;
  }

  const _origUpdateBrand = window.updateBrandOptions;
  if (typeof _origUpdateBrand === "function") {
    window.updateBrandOptions = function (...args) {
      const res = _origUpdateBrand.apply(this, args);
      syncSelectedCategoryAndRerender();
      return res;
    };
  }

  const _origAnalyzeProblem = window.analyzeProblem;
  if (typeof _origAnalyzeProblem === "function") {
    window.analyzeProblem = function (...args) {
      syncSelectedCategoryAndRerender();
      return _origAnalyzeProblem.apply(this, args);
    };
  }

  window.addEventListener("DOMContentLoaded", () => {
    ["deviceType", "deviceBrand"].forEach((id) => {
      const el = rcEl(id);
      if (el && !el.dataset.rcCatBound) {
        el.dataset.rcCatBound = "1";
        el.addEventListener("change", syncSelectedCategoryAndRerender);
      }
    });
    if (rcIsGuestMode()) {
      rcLockGuestShopsView();
      return;
    }
    syncSelectedCategoryAndRerender();
    const lat = Number(lastCoords?.lat || userData?.lat);
    const lng = Number(lastCoords?.lng || userData?.lng);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      window.fetchNearbyRepairShops(lat, lng);
    }
  });
})();

// =====================================================================
// SINKRONISASI KLIK WA & QR PASSPORT PELANGGAN KE SUPABASE
// =====================================================================
(function () {
  const _origSendWhatsApp = window.sendWhatsApp;
  if (typeof _origSendWhatsApp === "function") {
    window.sendWhatsApp = function (
      shopName,
      phone,
      explicitMerchantId,
      ...rest
    ) {
      try {
        const cleanName = String(shopName || "")
          .replace(/\s*\(Mitra Terverifikasi.*?\)/i, "")
          .trim();
        const matchedShop = explicitMerchantId
          ? (window.__shopList || []).find(
              (s) => String(s.id) === String(explicitMerchantId),
            ) || {
              id: explicitMerchantId,
              isVerified: true,
            }
          : (window.__shopList || []).find(
              (s) =>
                s.isVerified &&
                s.id &&
                String(s.name || "")
                  .replace(/\s*\(Mitra Terverifikasi.*?\)/i, "")
                  .trim()
                  .toLowerCase() === cleanName.toLowerCase(),
            );

        // Hanya catat ke Supabase jika toko benar-benar Mitra Terverifikasi dengan UUID valid
        const isUuid =
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
            String(matchedShop?.id || ""),
          );

        if (
          matchedShop?.isVerified &&
          isUuid &&
          window.RCBackend?.recordWhatsAppClick
        ) {
          const deviceInfo = [
            rcVal("deviceBrand") === "Merk Lainnya"
              ? rcVal("deviceBrandManual")
              : rcVal("deviceBrand"),
            rcVal("deviceSeries"),
            rcVal("deviceModel"),
          ]
            .filter(Boolean)
            .join(" ");

          const damageEstimate =
            (typeof currentDiagnosis !== "undefined" &&
              (currentDiagnosis?.title ||
                currentDiagnosis?.issue ||
                currentDiagnosis?.estimatedCost)) ||
            rcVal("issueInput").trim().slice(0, 120) ||
            "Konsultasi servis via website";

          window.RCBackend.recordWhatsAppClick({
            merchantId: matchedShop.id,
            customerName:
              (typeof userData !== "undefined" &&
                !userData?.guest &&
                userData?.name) ||
              "Calon Pelanggan Web",
            customerPhone:
              (typeof userData !== "undefined" &&
                !userData?.guest &&
                userData?.phone) ||
              "",
            deviceInfo: deviceInfo || rcVal("deviceType") || "Perangkat",
            damageEstimate: String(damageEstimate),
          }).catch((err) =>
            console.warn("Gagal mencatat klik WA ke dashboard mitra:", err),
          );
        }
      } catch (err) {
        console.warn("Tracking klik WA dilewati:", err);
      }

      return _origSendWhatsApp.call(this, shopName, phone, ...rest);
    };
  }

  // Sinkronisasi Sertifikat Garansi dari Supabase ke Dashboard Pelanggan
  let cloudWarrantyRows = [];
  let isSyncingCloudWarranties = false;

  const _origRcPassportRecords = rcPassportRecords;
  rcPassportRecords = function () {
    const localRows = _origRcPassportRecords();
    const seen = new Set(localRows.map((r) => r.code || r.id));
    const merged = [...localRows];
    for (const row of cloudWarrantyRows) {
      if (!seen.has(row.code)) {
        seen.add(row.code);
        merged.push(row);
      }
    }
    return merged.sort(
      (a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0),
    );
  };

  function resolveCloudWarrantyDays(row) {
    if (Number(row?.warranty_days) > 0) return Number(row.warranty_days);
    const months = Number(row?.warranty_months);
    if (months > 1) return months * 30;
    return 14;
  }

  async function syncCustomerWarrantiesFromCloud() {
    if (
      isSyncingCloudWarranties ||
      !window.RCBackend?.getCustomerWarrantyPasses ||
      typeof userData === "undefined" ||
      !userData ||
      userData.guest
    ) {
      return;
    }
    isSyncingCloudWarranties = true;
    try {
      const rows = await window.RCBackend.getCustomerWarrantyPasses({
        phone: userData.phone,
        name: userData.name,
      });
      cloudWarrantyRows = (Array.isArray(rows) ? rows : []).map((w) => {
        const createdAt = w.created_at
          ? new Date(w.created_at).getTime()
          : Date.now();
        const warrantyDays = resolveCloudWarrantyDays(w);
        return {
          id: w.qr_code_id,
          code: w.qr_code_id,
          ownerName: w.customer_name || userData.name,
          ownerPhone: w.customer_phone || rcPhoneKey(userData.phone),
          deviceName: w.device_model || "Perangkat",
          shopName: w.merchants?.name || "Mitra Terverifikasi RepairConnect",
          shopKey: w.merchants?.name || "Mitra Terverifikasi RepairConnect",
          detail: w.repair_detail || "Servis Perangkat",
          warrantyDays,
          createdAt,
          verifiedAt: createdAt,
          expiresAt: createdAt + warrantyDays * 86400000,
          status: "verified",
          source: "supabase-merchant-qr",
        };
      });
      if (
        cloudWarrantyRows.length > 0 &&
        typeof _origRenderSavedPassport === "function"
      ) {
        _origRenderSavedPassport();
      }
    } catch (err) {
      console.warn("Gagal sinkron garansi QR dari Supabase:", err);
    } finally {
      isSyncingCloudWarranties = false;
    }
  }

  const _origRenderSavedPassport = window.renderSavedPassport;
  if (typeof _origRenderSavedPassport === "function") {
    window.renderSavedPassport = function () {
      _origRenderSavedPassport();
      syncCustomerWarrantiesFromCloud();
    };
  }

  // Dukungan verifikasi QR publik dari Supabase saat link QR dibuka di HP lain
  const _origOpenPassportCertificate = window.openPassportCertificate;
  if (typeof _origOpenPassportCertificate === "function") {
    window.openPassportCertificate = async function (params) {
      const query = params || new URLSearchParams(window.location.search);
      const code = query.get("pass") || query.get("qr");
      if (code && window.RCBackend?.getWarrantyPassByCode) {
        const cloudPass = await window.RCBackend.getWarrantyPassByCode(code);
        if (cloudPass) {
          const createdAt = cloudPass.created_at
            ? new Date(cloudPass.created_at).getTime()
            : Date.now();
          const warrantyDays = resolveCloudWarrantyDays(cloudPass);
          const enriched = new URLSearchParams({
            pass: cloudPass.qr_code_id,
            device: cloudPass.device_model || "-",
            shop:
              cloudPass.merchants?.name || "Mitra Terverifikasi RepairConnect",
            service: cloudPass.repair_detail || "-",
            days: String(warrantyDays),
            expires: String(createdAt + warrantyDays * 86400000),
          });
          return _origOpenPassportCertificate(enriched);
        }
      }
      return _origOpenPassportCertificate(params);
    };
  }
})();

// =====================================================================
// FITUR OPSI SPAREPART: ORI / KW (SINKRON DIAGNOSA & WHATSAPP)
// =====================================================================
(function () {
  const QUALITY_KEY = "rc_part_quality";
  window.rcPartQuality = localStorage.getItem(QUALITY_KEY) || "all"; // "all" | "ori" | "kw"

  const QUALITY_META = {
    all: { label: "Semua (Ori & KW)", short: "Ori / KW", partMult: 1 },
    ori: { label: "Original / OEM", short: "Ori", partMult: 1.15 },
    kw: { label: "KW / Kompatibel", short: "KW", partMult: 0.65 },
  };

  function parseIdrNumbers(text) {
    const matches = [...String(text || "").matchAll(/Rp\s*([\d.]+)/gi)];
    return matches
      .map((m) => Number(m[1].replace(/\./g, "")))
      .filter((n) => Number.isFinite(n) && n >= 10000);
  }

  function fmtIdr(n) {
    return "Rp " + Math.round(n).toLocaleString("id-ID");
  }

  function computeQualityRange(partText, feeText, quality) {
    const nums = parseIdrNumbers(partText);
    if (!nums.length) return null;
    const low = nums[0];
    const high = nums[nums.length - 1];
    const mult = QUALITY_META[quality]?.partMult ?? 1;

    const qLow = quality === "ori" ? Math.max(low, low * mult) : low * mult;
    const qHigh = quality === "ori" ? Math.max(high, high * mult) : high * mult;

    const feeNums = parseIdrNumbers(feeText);
    const feeMid = feeNums.length
      ? (feeNums[0] + feeNums[feeNums.length - 1]) / 2
      : 0;

    return {
      partText:
        qLow === qHigh ? fmtIdr(qLow) : `${fmtIdr(qLow)} - ${fmtIdr(qHigh)}`,
      totalText: feeMid
        ? `${fmtIdr(qLow + feeMid)} - ${fmtIdr(qHigh + feeMid)}`
        : null,
    };
  }

  function syncCurrentDiagnosisQuality() {
    if (typeof currentDiagnosis === "undefined" || !currentDiagnosis) return;
    const q = window.rcPartQuality;
    currentDiagnosis.quality = QUALITY_META[q]?.short || "Ori / KW";

    const firstCard = document.querySelector("#resPossibilities > div");
    const totalEl = firstCard?.querySelector(".bg-blue-600 p.text-lg");
    if (totalEl && q !== "all") {
      const basePrice = (
        currentDiagnosis.basePrice ||
        currentDiagnosis.price ||
        ""
      ).replace(/\s*\[(Ori|KW)\]/gi, "");
      currentDiagnosis.basePrice = basePrice;
      currentDiagnosis.price = `${totalEl.textContent.trim()} [${QUALITY_META[q].short}]`;
    }
  }

  function renderQualityToolbar() {
    const listBox = document.getElementById("resPossibilities");
    if (!listBox || !listBox.children.length) return;

    let bar = document.getElementById("rcQualityBar");
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "rcQualityBar";
      bar.className =
        "mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs";
      listBox.parentElement?.insertBefore(bar, listBox);
    }

    const q = window.rcPartQuality;
    bar.innerHTML = `
      <span class="font-semibold text-slate-700">Acuan Sparepart:</span>
      <div class="inline-flex rounded-lg bg-white p-0.5 border border-slate-200 gap-1">
        ${["all", "ori", "kw"]
          .map((mode) => {
            const active = q === mode;
            return `<button type="button" data-rc-quality="${mode}" class="px-2.5 py-1 rounded-md font-bold transition ${
              active
                ? "bg-blue-600 text-white"
                : "text-slate-600 hover:bg-slate-100"
            }">${QUALITY_META[mode].short}</button>`;
          })
          .join("")}
      </div>
    `;

    bar.querySelectorAll("[data-rc-quality]").forEach((btn) => {
      btn.onclick = () => {
        window.rcPartQuality = btn.dataset.rcQuality;
        localStorage.setItem(QUALITY_KEY, window.rcPartQuality);
        applyQualityToCards();
      };
    });
  }

  function applyQualityToCards() {
    const listBox = document.getElementById("resPossibilities");
    if (!listBox) return;
    renderQualityToolbar();

    const q = window.rcPartQuality;
    Array.from(listBox.children).forEach((card) => {
      const boxes = card.querySelectorAll(".grid.grid-cols-2 > div p");
      const partEl = boxes[0];
      const feeEl = boxes[1];
      const totalBox = card.querySelector(".bg-blue-600");
      const totalEl = totalBox?.querySelector("p.text-lg");
      if (!partEl || !totalEl) return;

      if (!card.dataset.rcBasePart) {
        card.dataset.rcBasePart = partEl.textContent;
        card.dataset.rcBaseTotal = totalEl.textContent;
      }

      if (q === "all") {
        partEl.textContent = card.dataset.rcBasePart;
        totalEl.textContent = card.dataset.rcBaseTotal;
        card.querySelector(".rc-quality-note")?.remove();
        return;
      }

      const calc = computeQualityRange(
        card.dataset.rcBasePart,
        feeEl?.textContent || "",
        q,
      );
      if (!calc) return;

      partEl.textContent = `${calc.partText} (${QUALITY_META[q].short})`;
      if (calc.totalText) totalEl.textContent = calc.totalText;

      let note = card.querySelector(".rc-quality-note");
      if (!note) {
        note = document.createElement("p");
        note.className =
          "rc-quality-note text-[11px] text-amber-700 font-medium";
        totalBox?.insertAdjacentElement("afterend", note);
      }
      note.textContent = `Simulasi ${QUALITY_META[q].label} (konfirmasi ketersediaan & garansi stok ke toko).`;
    });

    syncCurrentDiagnosisQuality();
  }

  const origRender = window.renderDiagnosisResult;
  if (typeof origRender === "function") {
    window.renderDiagnosisResult = function (...args) {
      const res = origRender.apply(this, args);
      setTimeout(applyQualityToCards, 0);
      return res;
    };
  }

  const origWA = window.sendWhatsApp;
  if (typeof origWA === "function") {
    window.sendWhatsApp = function (shopName, phone, ...rest) {
      syncCurrentDiagnosisQuality();
      return origWA.call(this, shopName, phone, ...rest);
    };
  }

  const obs = new MutationObserver(() => {
    const listBox = document.getElementById("resPossibilities");
    if (listBox?.children.length && !document.getElementById("rcQualityBar")) {
      applyQualityToCards();
    }
  });
  if (document.body) {
    obs.observe(document.body, { childList: true, subtree: true });
  }
})();
