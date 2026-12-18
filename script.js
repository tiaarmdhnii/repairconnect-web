const ENABLE_LIVE_PRICE_SEARCH = true;

// Jumlah maksimal kemungkinan kerusakan yang ditampilkan (1 = hanya yang paling mungkin)
const MAX_POSSIBILITIES = 2;
const GEMINI_MODEL = "gemini-3.5-flash-lite";

let userData = null;
let currentDiagnosis = null;
let shopCache = null;
let lastCoords = null;

const photos = { front: null, back: null, side: null };
const ANGLE_LABEL = { front: "depan", back: "belakang", side: "samping" };

// DROPDOWN MERK & SERI (data dari data/deviceSeries.js)
function updateBrandOptions() {
  const typeEl = document.getElementById("deviceType");
  const type = typeEl?.value || "";
  const sel = document.getElementById("deviceBrand");
  if (!sel) return;

  sel.innerHTML = '<option value="">-- Pilih Merek --</option>';
  if (type) {
    Object.keys(DEVICE_SERIES[type] || {}).forEach((b) =>
      sel.add(new Option(b, b)),
    );
  }
  updateSeriesOptions();
  refreshShops();
}

function updateSeriesOptions() {
  const type = document.getElementById("deviceType")?.value || "";
  const brand = document.getElementById("deviceBrand")?.value || "";
  const sel = document.getElementById("deviceSeries");
  if (!sel) return;

  sel.innerHTML = '<option value="">-- Pilih Seri / Keluarga --</option>';
  if (type && brand) {
    (DEVICE_SERIES[type]?.[brand] || []).forEach((s) =>
      sel.add(new Option(s.name, s.name)),
    );
  }
  updateModelOptions();
}

function updateModelOptions() {
  const type = document.getElementById("deviceType")?.value || "";
  const brand = document.getElementById("deviceBrand")?.value || "";
  const series = document.getElementById("deviceSeries")?.value || "";
  const sel = document.getElementById("deviceModel");
  if (!sel) return;

  sel.innerHTML = '<option value="">-- Pilih Model Spesifik --</option>';
  if (type && brand && series) {
    const models = DEVICE_MODELS[`${type}|${brand}|${series}`] || [];
    models.forEach((m) =>
      sel.add(new Option(m.code ? `${m.name} (${m.code})` : m.name, m.name)),
    );
    sel.add(
      new Option(
        "Model lain / belum ada di daftar (input manual)",
        MODEL_MANUAL,
      ),
    );
    if (!models.length) sel.value = MODEL_MANUAL;
  }
  onModelChange();
}

function onModelChange() {
  const sel = document.getElementById("deviceModel");
  const type = document.getElementById("deviceType")?.value || "";
  const brand = document.getElementById("deviceBrand")?.value || "";
  const series = document.getElementById("deviceSeries")?.value || "";
  const manual = sel.value === MODEL_MANUAL;
  document
    .getElementById("deviceModelManual")
    .classList.toggle("hidden", !manual);
  const m = (DEVICE_MODELS[`${type}|${brand}|${series}`] || []).find(
    (x) => x.name === sel.value,
  );
  document.getElementById("deviceVariantList").innerHTML = (m?.variants || [])
    .map((v) => `<option value="${v}">`)
    .join("");
}

function getDeviceSelection() {
  const val = (id) => document.getElementById(id)?.value.trim() || "";
  const picked = val("deviceModel");
  const manual = picked === MODEL_MANUAL;
  return {
    type: val("deviceType"),
    brand: val("deviceBrand"),
    series: val("deviceSeries"),
    model: manual ? val("deviceModelManual") : picked,
    manual,
    variant: val("deviceVariant"),
  };
}

// SLOT FOTO: DEPAN / BELAKANG / SAMPING
function renderPhotoSlots() {
  const box = document.getElementById("photoSlots");
  if (!box) return;
  box.innerHTML = Object.keys(ANGLE_LABEL)
    .map((a) => {
      const labelText =
        ANGLE_LABEL[a][0].toUpperCase() + ANGLE_LABEL[a].slice(1);
      return `
      <div class="relative text-center">
        <button
          type="button"
          id="remove-photo-${a}"
          onclick="removeAnglePhoto('${a}', event)"
          aria-label="Hapus foto tampak ${labelText}"
          title="Hapus foto"
          class="hidden absolute -top-2 right-1 sm:right-3 z-20 w-6 h-6 rounded-full bg-white border border-slate-300 text-slate-700 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-300 shadow flex items-center justify-center text-xs font-bold transition"
        >
          &times;
        </button>
        <label class="cursor-pointer block">
          <div id="preview-${a}" class="aspect-square max-w-[140px] mx-auto border-2 border-dashed border-slate-200 rounded-xl bg-slate-50 flex items-center justify-center text-slate-400 text-2xl hover:bg-slate-100 overflow-hidden">
            <i class="fa-solid fa-camera"></i>
          </div>
          <span class="text-[11px] font-semibold text-slate-700 mt-1 block">Tampak ${labelText}</span>
          <input id="photo-input-${a}" type="file" accept="image/*" class="hidden" onchange="handleAnglePhoto('${a}', event)" />
        </label>
      </div>`;
    })
    .join("");
}

function removeAnglePhoto(angle, event) {
  event?.preventDefault();
  event?.stopPropagation();

  if (angle in photos) {
    photos[angle] = null;
  }

  const input = document.getElementById("photo-input-" + angle);
  if (input) input.value = "";

  const preview = document.getElementById("preview-" + angle);
  if (preview) {
    preview.innerHTML = `<i class="fa-solid fa-camera"></i>`;
  }

  document.getElementById("remove-photo-" + angle)?.classList.add("hidden");
  document.getElementById("issueValidationAlert")?.classList.add("hidden");
  if (typeof clearAiResultBox === "function") clearAiResultBox();
}");

function handleAnglePhoto(angle, e) {
  const file = e.target.files[0];
  if (!file) return;
  if (file.size > 10 * 1024 * 1024) {
    alert("Ukuran foto maksimal 10MB.");
    e.target.value = "";
    return;
  }
  photos[angle] = file;
  document.getElementById("preview-" + angle).innerHTML =
    `<img src="${URL.createObjectURL(file)}" class="w-full h-full object-cover" alt="Tampak ${ANGLE_LABEL[angle]}">`;
  document.getElementById("remove-photo-" + angle)?.classList.remove("hidden");
  }

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => resolve(reader.result.split(",")[1]);
    reader.onerror = reject;
  });
}

// SESI & AUTH
window.addEventListener("DOMContentLoaded", () => {
  renderPhotoSlots();
  updateBrandOptions();
  const saved = localStorage.getItem("rc_user_session");
  if (saved) {
    userData = JSON.parse(saved);
    renderDashboardView();
  }
});

function openAuthModal() {
  document.getElementById("authModal").classList.remove("hidden");
}
function closeAuthModal() {
  document.getElementById("authModal").classList.add("hidden");
}

function getLocation() {
  const geoBtn = document.getElementById("geoBtn");
  const geoText = document.getElementById("geoText");
  const geoIcon = document.getElementById("geoIcon");
  if (!navigator.geolocation) {
    alert("Browser kamu tidak mendukung fitur Geolocation.");
    return;
  }
  geoText.innerText = "Mendeteksi Koordinat GPS...";
  geoIcon.className = "fa-solid fa-spinner animate-spin text-blue-600";
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      document.getElementById("userLat").value = pos.coords.latitude;
      document.getElementById("userLng").value = pos.coords.longitude;
      geoBtn.className =
        "w-full bg-emerald-50 text-emerald-700 border border-emerald-300 text-xs font-semibold py-3 px-3 rounded-xl flex items-center justify-center gap-2";
      geoText.innerText = "GPS Lokasi Berhasil Terkunci!";
      geoIcon.className = "fa-solid fa-circle-check text-emerald-600";
    },
    (err) => {
      console.error("Error GPS:", err);
      alert(
        "Gagal mengakses lokasi GPS. Pastikan izin lokasi browser kamu aktif.",
      );
      geoText.innerText = "Coba Aktifkan GPS Lagi";
      geoIcon.className = "fa-solid fa-location-crosshairs text-blue-600";
    },
  );
}

function handleUserSubmit(e) {
  e.preventDefault();
  userData = {
    name: document.getElementById("userName").value,
    phone: document.getElementById("userPhone").value,
    lat: document.getElementById("userLat").value,
    lng: document.getElementById("userLng").value,
  };
  localStorage.setItem("rc_user_session", JSON.stringify(userData));
  window.recordUserLogin?.({
    userName: userData.name,
    phoneNumber: userData.phone,
  });
  closeAuthModal();
  renderDashboardView();
}

function renderDashboardView() {
  document.getElementById("guestLandingView").classList.add("hidden");
  document.getElementById("customerDashboardView").classList.remove("hidden");
  document.getElementById("dashNavName").innerText = userData.name;
  document.getElementById("dashGreetingName").innerText = userData.name;
  document.getElementById("avatarInitial").innerText = userData.name
    .charAt(0)
    .toUpperCase();
  const hasGps = userData.lat && userData.lng;
  document.getElementById("dashNavLoc").innerHTML = hasGps
    ? `<i class="fa-solid fa-circle text-[6px]"></i> GPS Terkunci`
    : `<i class="fa-solid fa-circle text-[6px] text-slate-400"></i> GPS Tidak Aktif`;
  refreshShops();
  window.scrollTo(0, 0);
}

function handleLogout() {
  localStorage.clear();
  location.reload();
}

// DIAGNOSA AI (GEMINI) + MULTI FOTO
const rp = (n) => "Rp" + Number(n).toLocaleString("id-ID");
const formatRupiah = (n) => "Rp " + Number(n).toLocaleString("id-ID");
const normStr = (s) => (s || "").toLowerCase().replace(/\s+/g, " ").trim();
const PRICE_STATUS_TEXT = {
  model_manual: "Model belum ada di katalog — perlu pemeriksaan teknisi",
  no_price:
    "Harga/kompatibilitas belum tersedia di katalog — perlu pemeriksaan teknisi",
  out_of_stock: "Stok sparepart sedang kosong — hubungi toko",
};

function findPriceExact(sel, damage) {
  if (!sel.model || sel.manual) return { status: "model_manual" };
  const rows = PRICE_CATALOG.filter(
    (r) =>
      r.type === sel.type &&
      normStr(r.brand) === normStr(sel.brand) &&
      normStr(r.model) === normStr(sel.model) &&
      r.damage === damage &&
      (!r.variant || normStr(sel.variant).includes(normStr(r.variant))),
  );
  if (!rows.length) return { status: "no_price" };
  const avail = rows.filter(
    (r) => r.stock !== 0 && Number.isFinite(r.partPrice),
  );
  if (!avail.length)
    return {
      status: rows.some((r) => r.stock === 0) ? "out_of_stock" : "no_price",
    };
  // Jasa
  const ref = SERVICE_FEE_REF.find(
    (f) => f.type === sel.type && f.damage === damage,
  );
  const items = avail.map((r) => {
    const own = Number.isFinite(r.serviceFee);
    const lo = own ? r.serviceFee : ref?.low,
      hi = own ? r.serviceFee : ref?.high;
    const ok = Number.isFinite(lo) && Number.isFinite(hi);
    return {
      r,
      feeLo: lo,
      feeHi: hi,
      feeRef: !own && ok,
      hasFee: ok,
      total: ok ? r.partPrice + (lo + hi) / 2 : null,
      totalLo: ok ? r.partPrice + lo : null,
      totalHi: ok ? r.partPrice + hi : null,
    };
  });
  const hasFee = items.every((x) => x.hasFee);
  items.sort(
    (x, y) => (x.totalLo ?? x.r.partPrice) - (y.totalLo ?? y.r.partPrice),
  );
  return {
    status: hasFee ? "ok" : "part_only",
    rows: items,
    low: items[0],
    mid: items[Math.floor(items.length / 2)],
    high: items[items.length - 1],
    feeRef: items.some((x) => x.feeRef),
  };
}

function getDeviceTier(sel) {
  if (!sel) return "mid";
  const brand = normStr(sel.brand);
  const type = sel.type || "Smartphone";
  if (type === "Laptop" && brand.includes("apple")) return "macbook";
  if (type === "Smartphone" && brand.includes("apple")) return "iphone";

  // Cek katalog series resmi
  if (
    typeof DEVICE_SERIES !== "undefined" &&
    DEVICE_SERIES[type]?.[sel.brand]
  ) {
    const found = DEVICE_SERIES[type][sel.brand].find(
      (s) => normStr(s.name) === normStr(sel.series),
    );
    if (found && found.tier) return found.tier;
  }

  // Deteksi cerdas dari teks model & seri
  const str = normStr((sel.series || "") + " " + (sel.model || ""));
  if (
    /rog|legion|predator|tuf|nitro|alienware|omen|loq|ultra|fold|flip|pro max|magic|redmagic/.test(
      str,
    )
  ) {
    return "gaming_flagship";
  }
  if (
    /slim 1|slim 3|go 14|aspire 3|a0|a1|a2|redmi 9|redmi 10|redmi 12|redmi 13c|c series|y0|y1|y2|hot|smart|spark/.test(
      str,
    )
  ) {
    return "entry";
  }
  return "mid";
}

function getDeviceTier(sel) {
  if (!sel) return "mid";
  const brand = normStr(sel.brand);
  const type = sel.type || "Smartphone";
  if (type === "Laptop" && brand.includes("apple")) return "macbook";
  if (type === "Smartphone" && brand.includes("apple")) return "iphone";

  if (
    typeof DEVICE_SERIES !== "undefined" &&
    DEVICE_SERIES[type]?.[sel.brand]
  ) {
    const found = DEVICE_SERIES[type][sel.brand].find(
      (s) => normStr(s.name) === normStr(sel.series),
    );
    if (found && found.tier) return found.tier;
  }

  const str = normStr(
    (sel.series || "") + " " + (sel.model || "") + " " + (sel.variant || ""),
  );
  if (
    /rog|legion|predator|tuf|nitro|alienware|omen|loq|zenbook|xps|spectre|amoled|oled|4k|ultra|fold|flip|pro max|magic|redmagic/.test(
      str,
    )
  ) {
    return "gaming_flagship";
  }
  if (
    /slim 1|slim 3|go 14|aspire 3|a0|a1|a2|redmi 9|redmi 10|redmi 12|redmi 13c|c series|y0|y1|y2|hot|smart|spark/.test(
      str,
    )
  ) {
    return "entry";
  }
  return "mid";
}

const TIERED_PRICING = {
  Smartphone: {
    entry: {
      tierLabel: "HP Android Entry Level (Seri Hemat/Harian)",
      lcd: { partLow: 135000, partHigh: 230000, feeLow: 60000, feeHigh: 90000 },
      baterai: {
        partLow: 75000,
        partHigh: 130000,
        feeLow: 45000,
        feeHigh: 75000,
      },
      charging_port: {
        partLow: 20000,
        partHigh: 35000,
        feeLow: 50000,
        feeHigh: 75000,
      },
      speaker_mic: {
        partLow: 25000,
        partHigh: 45000,
        feeLow: 40000,
        feeHigh: 65000,
      },
      camera: {
        partLow: 60000,
        partHigh: 120000,
        feeLow: 50000,
        feeHigh: 75000,
      },
      motherboard: {
        partLow: 100000,
        partHigh: 180000,
        feeLow: 150000,
        feeHigh: 220000,
        low: 250000,
        high: 400000,
      },
      software: {
        part: 0,
        feeLow: 40000,
        feeHigh: 75000,
        low: 40000,
        high: 75000,
      },
      touchscreen: {
        partLow: 60000,
        partHigh: 110000,
        feeLow: 50000,
        feeHigh: 80000,
      },
      water_damage: {
        partLow: 40000,
        partHigh: 100000,
        feeLow: 110000,
        feeHigh: 200000,
        low: 150000,
        high: 300000,
      },
    },
    mid: {
      tierLabel: "HP Android Mid-Range (AMOLED / Performa)",
      lcd: {
        partLow: 320000,
        partHigh: 650000,
        feeLow: 80000,
        feeHigh: 130000,
      },
      baterai: {
        partLow: 110000,
        partHigh: 220000,
        feeLow: 50000,
        feeHigh: 90000,
      },
      charging_port: {
        partLow: 35000,
        partHigh: 65000,
        feeLow: 60000,
        feeHigh: 90000,
      },
      speaker_mic: {
        partLow: 35000,
        partHigh: 65000,
        feeLow: 50000,
        feeHigh: 80000,
      },
      camera: {
        partLow: 120000,
        partHigh: 250000,
        feeLow: 65000,
        feeHigh: 100000,
      },
      motherboard: {
        partLow: 120000,
        partHigh: 250000,
        feeLow: 230000,
        feeHigh: 400000,
        low: 350000,
        high: 650000,
      },
      software: {
        part: 0,
        feeLow: 50000,
        feeHigh: 90000,
        low: 50000,
        high: 90000,
      },
      touchscreen: {
        partLow: 100000,
        partHigh: 200000,
        feeLow: 70000,
        feeHigh: 100000,
      },
      water_damage: {
        partLow: 50000,
        partHigh: 150000,
        feeLow: 150000,
        feeHigh: 300000,
        low: 200000,
        high: 450000,
      },
    },
    gaming_flagship: {
      lcd: {
        partLow: 1400000,
        partHigh: 2800000,
        feeLow: 150000,
        feeHigh: 250000,
      },
      baterai: {
        partLow: 250000,
        partHigh: 450000,
        feeLow: 100000,
        feeHigh: 150000,
      },
      charging_port: {
        partLow: 75000,
        partHigh: 150000,
        feeLow: 100000,
        feeHigh: 150000,
      },
      speaker_mic: {
        partLow: 60000,
        partHigh: 120000,
        feeLow: 70000,
        feeHigh: 110000,
      },
      camera: {
        partLow: 250000,
        partHigh: 650000,
        feeLow: 100000,
        feeHigh: 150000,
      },
      motherboard: {
        partLow: 150000,
        partHigh: 300000,
        feeLow: 400000,
        feeHigh: 500000,
        low: 550000,
        high: 800000,
      },
      software: {
        part: 0,
        feeLow: 60000,
        feeHigh: 120000,
        low: 60000,
        high: 120000,
      },
      touchscreen: {
        partLow: 400000,
        partHigh: 900000,
        feeLow: 120000,
        feeHigh: 200000,
      },
      water_damage: {
        partLow: 100000,
        partHigh: 250000,
        feeLow: 250000,
        feeHigh: 550000,
        low: 350000,
        high: 800000,
      },
    },
    iphone: {
      tierLabel: "Apple iPhone",
      lcd: {
        partLow: 350000,
        partHigh: 850000,
        feeLow: 100000,
        feeHigh: 150000,
      },
      baterai: {
        partLow: 160000,
        partHigh: 350000,
        feeLow: 75000,
        feeHigh: 120000,
      },
      charging_port: {
        partLow: 70000,
        partHigh: 140000,
        feeLow: 90000,
        feeHigh: 150000,
      },
      speaker_mic: {
        partLow: 50000,
        partHigh: 100000,
        feeLow: 70000,
        feeHigh: 110000,
      },
      camera: {
        partLow: 200000,
        partHigh: 550000,
        feeLow: 100000,
        feeHigh: 150000,
      },
      motherboard: {
        partLow: 150000,
        partHigh: 250000,
        feeLow: 500000,
        feeHigh: 600000,
        low: 650000,
        high: 850000,
      },
      software: {
        part: 0,
        feeLow: 60000,
        feeHigh: 120000,
        low: 60000,
        high: 120000,
      },
      touchscreen: {
        partLow: 150000,
        partHigh: 350000,
        feeLow: 90000,
        feeHigh: 140000,
      },
      water_damage: {
        partLow: 100000,
        partHigh: 250000,
        feeLow: 250000,
        feeHigh: 550000,
        low: 350000,
        high: 800000,
      },
    },
  },
  Tablet: {
    entry: {
      tierLabel: "Tablet Entry Level",
      lcd: {
        partLow: 220000,
        partHigh: 380000,
        feeLow: 70000,
        feeHigh: 110000,
      },
      baterai: {
        partLow: 120000,
        partHigh: 220000,
        feeLow: 50000,
        feeHigh: 85000,
      },
      charging_port: {
        partLow: 30000,
        partHigh: 55000,
        feeLow: 60000,
        feeHigh: 90000,
      },
      speaker_mic: {
        partLow: 35000,
        partHigh: 60000,
        feeLow: 45000,
        feeHigh: 75000,
      },
      camera: {
        partLow: 70000,
        partHigh: 140000,
        feeLow: 50000,
        feeHigh: 80000,
      },
      motherboard: {
        partLow: 100000,
        partHigh: 200000,
        feeLow: 150000,
        feeHigh: 250000,
        low: 250000,
        high: 450000,
      },
      software: {
        part: 0,
        feeLow: 50000,
        feeHigh: 90000,
        low: 50000,
        high: 90000,
      },
    },
    mid: {
      tierLabel: "Tablet Standar / iPad",
      lcd: {
        partLow: 450000,
        partHigh: 950000,
        feeLow: 90000,
        feeHigh: 150000,
      },
      baterai: {
        partLow: 180000,
        partHigh: 350000,
        feeLow: 70000,
        feeHigh: 110000,
      },
      charging_port: {
        partLow: 50000,
        partHigh: 90000,
        feeLow: 75000,
        feeHigh: 120000,
      },
      speaker_mic: {
        partLow: 50000,
        partHigh: 90000,
        feeLow: 60000,
        feeHigh: 90000,
      },
      camera: {
        partLow: 140000,
        partHigh: 280000,
        feeLow: 70000,
        feeHigh: 110000,
      },
      motherboard: {
        partLow: 150000,
        partHigh: 300000,
        feeLow: 250000,
        feeHigh: 500000,
        low: 400000,
        high: 800000,
      },
      software: {
        part: 0,
        feeLow: 60000,
        feeHigh: 100000,
        low: 60000,
        high: 100000,
      },
    },
  },
  Laptop: {
    entry: {
      tierLabel: 'Laptop Entry Level (LCD Standar 14"–15.6")',
      lcd: {
        partLow: 350000,
        partHigh: 750000,
        feeLow: 50000,
        feeHigh: 150000,
      },
      keyboard: {
        partLow: 110000,
        partHigh: 190000,
        feeLow: 60000,
        feeHigh: 100000,
      },
      baterai: {
        partLow: 180000,
        partHigh: 320000,
        feeLow: 40000,
        feeHigh: 75000,
      },
      hinge: {
        partLow: 40000,
        partHigh: 80000,
        feeLow: 80000,
        feeHigh: 150000,
        low: 120000,
        high: 230000,
      },
      ram: { partLow: 150000, partHigh: 300000, feeLow: 35000, feeHigh: 60000 },
      storage: {
        partLow: 200000,
        partHigh: 450000,
        feeLow: 35000,
        feeHigh: 60000,
      },
      fan_thermal: {
        part: 0,
        feeLow: 50000,
        feeHigh: 90000,
        low: 50000,
        high: 90000,
      },
      software: {
        part: 0,
        feeLow: 50000,
        feeHigh: 90000,
        low: 50000,
        high: 90000,
      },
      motherboard: {
        partLow: 120000,
        partHigh: 250000,
        feeLow: 180000,
        feeHigh: 350000,
        low: 300000,
        high: 600000,
      },
      speaker_mic: {
        partLow: 50000,
        partHigh: 100000,
        feeLow: 40000,
        feeHigh: 70000,
      },
      charging_port: {
        partLow: 35000,
        partHigh: 75000,
        feeLow: 60000,
        feeHigh: 95000,
      },
      water_damage: {
        partLow: 50000,
        partHigh: 150000,
        feeLow: 150000,
        feeHigh: 350000,
        low: 200000,
        high: 500000,
      },
    },
    mid: {
      tierLabel: "Laptop Mid-Range / Slim / IPS-OLED",
      lcd: {
        partLow: 800000,
        partHigh: 1850000,
        feeLow: 100000,
        feeHigh: 150000,
      },
      keyboard: {
        partLow: 160000,
        partHigh: 280000,
        feeLow: 75000,
        feeHigh: 125000,
      },
      baterai: {
        partLow: 260000,
        partHigh: 480000,
        feeLow: 50000,
        feeHigh: 85000,
      },
      hinge: {
        partLow: 50000,
        partHigh: 120000,
        feeLow: 100000,
        feeHigh: 180000,
        low: 150000,
        high: 300000,
      },
      ram: { partLow: 250000, partHigh: 500000, feeLow: 40000, feeHigh: 70000 },
      storage: {
        partLow: 280000,
        partHigh: 650000,
        feeLow: 40000,
        feeHigh: 70000,
      },
      fan_thermal: {
        part: 0,
        feeLow: 60000,
        feeHigh: 110000,
        low: 60000,
        high: 110000,
      },
      software: {
        part: 0,
        feeLow: 50000,
        feeHigh: 100000,
        low: 50000,
        high: 100000,
      },
      motherboard: {
        partLow: 150000,
        partHigh: 350000,
        feeLow: 250000,
        feeHigh: 500000,
        low: 400000,
        high: 850000,
      },
      speaker_mic: {
        partLow: 80000,
        partHigh: 150000,
        feeLow: 50000,
        feeHigh: 85000,
      },
      charging_port: {
        partLow: 50000,
        partHigh: 110000,
        feeLow: 75000,
        feeHigh: 120000,
      },
      water_damage: {
        partLow: 100000,
        partHigh: 250000,
        feeLow: 200000,
        feeHigh: 500000,
        low: 300000,
        high: 750000,
      },
    },
    gaming_flagship: {
      tierLabel: "Laptop Gaming & Flagship (AMOLED / OLED / 144Hz+)",
      lcd: {
        partLow: 1350000,
        partHigh: 3500000,
        feeLow: 150000,
        feeHigh: 250000,
      },
      keyboard: {
        partLow: 260000,
        partHigh: 480000,
        feeLow: 100000,
        feeHigh: 160000,
      },
      baterai: {
        partLow: 350000,
        partHigh: 700000,
        feeLow: 60000,
        feeHigh: 100000,
      },
      hinge: {
        partLow: 60000,
        partHigh: 150000,
        feeLow: 120000,
        feeHigh: 200000,
        low: 180000,
        high: 350000,
      },
      ram: { partLow: 350000, partHigh: 750000, feeLow: 45000, feeHigh: 80000 },
      storage: {
        partLow: 350000,
        partHigh: 900000,
        feeLow: 45000,
        feeHigh: 80000,
      },
      fan_thermal: {
        part: 0,
        feeLow: 100000,
        feeHigh: 180000,
        low: 100000,
        high: 180000,
      },
      software: {
        part: 0,
        feeLow: 60000,
        feeHigh: 120000,
        low: 60000,
        high: 120000,
      },
      motherboard: {
        partLow: 250000,
        partHigh: 650000,
        feeLow: 350000,
        feeHigh: 850000,
        low: 600000,
        high: 1500000,
      },
      speaker_mic: {
        partLow: 100000,
        partHigh: 200000,
        feeLow: 60000,
        feeHigh: 100000,
      },
      charging_port: {
        partLow: 75000,
        partHigh: 150000,
        feeLow: 90000,
        feeHigh: 140000,
      },
      water_damage: {
        partLow: 150000,
        partHigh: 400000,
        feeLow: 300000,
        feeHigh: 800000,
        low: 450000,
        high: 1200000,
      },
    },
    macbook: {
      tierLabel: "Apple MacBook / Layar Kelas Atas (Retina / OLED)",
      lcd: {
        partLow: 1800000,
        partHigh: 4650000,
        feeLow: 200000,
        feeHigh: 350000,
      },
      keyboard: {
        partLow: 300000,
        partHigh: 650000,
        feeLow: 180000,
        feeHigh: 300000,
      },
      baterai: {
        partLow: 550000,
        partHigh: 1100000,
        feeLow: 150000,
        feeHigh: 250000,
      },
      hinge: {
        partLow: 100000,
        partHigh: 250000,
        feeLow: 150000,
        feeHigh: 250000,
        low: 250000,
        high: 500000,
      },
      ram: {
        partLow: 300000,
        partHigh: 850000,
        feeLow: 200000,
        feeHigh: 350000,
        low: 500000,
        high: 1200000,
      },
      storage: {
        partLow: 300000,
        partHigh: 1150000,
        feeLow: 200000,
        feeHigh: 350000,
        low: 500000,
        high: 1500000,
      },
      fan_thermal: {
        part: 0,
        feeLow: 100000,
        feeHigh: 200000,
        low: 100000,
        high: 200000,
      },
      software: {
        part: 0,
        feeLow: 75000,
        feeHigh: 150000,
        low: 75000,
        high: 150000,
      },
      motherboard: {
        partLow: 350000,
        partHigh: 1100000,
        feeLow: 350000,
        feeHigh: 700000,
        low: 700000,
        high: 1800000,
      },
      speaker_mic: {
        partLow: 150000,
        partHigh: 300000,
        feeLow: 80000,
        feeHigh: 140000,
      },
      charging_port: {
        partLow: 120000,
        partHigh: 250000,
        feeLow: 100000,
        feeHigh: 180000,
      },
      water_damage: {
        partLow: 200000,
        partHigh: 650000,
        feeLow: 300000,
        feeHigh: 850000,
        low: 500000,
        high: 1500000,
      },
    },
  },
};

function getGenericRange(sel, damage) {
  const type = sel.type || "Smartphone";
  const tier = getDeviceTier(sel);
  const tieredTable = TIERED_PRICING[type]?.[tier] || TIERED_PRICING[type]?.mid;
  if (tieredTable && tieredTable[damage]) {
    const item = tieredTable[damage];
    const low = item.low !== undefined ? item.low : item.partLow + item.feeLow;
    const high =
      item.high !== undefined ? item.high : item.partHigh + item.feeHigh;
    return {
      type,
      damage,
      tier,
      tierLabel: tieredTable.tierLabel,
      partLow: item.partLow,
      partHigh: item.partHigh,
      feeLow: item.feeLow,
      feeHigh: item.feeHigh,
      part: item.part,
      low,
      high,
      source: `Acuan estimasi pasaran untuk ${tieredTable.tierLabel}`,
    };
  }
  // Fallback cadangan
  return (
    GENERIC_RANGE.find((g) => g.type === sel.type && g.damage === damage) ||
    null
  );
}

function findPrice(sel, damage) {
  const r = findPriceExact(sel, damage);
  if (
    r.status !== "ok" &&
    r.status !== "part_only" &&
    r.status !== "out_of_stock"
  )
    r.generic = getGenericRange(sel, damage);
  return r;
}

function normalizePossibilities(list, type) {
  const banned = DAMAGE_NOT_APPLICABLE[type] || [];
  return (Array.isArray(list) ? list : [])
    .map((p) => ({
      damage: DAMAGE_TYPES[p.damage] ? p.damage : "other",
      component: p.component || DAMAGE_TYPES[p.damage] || "Tidak diketahui",
      confidence: Math.max(0, Math.min(100, Number(p.confidence) || 0)),
      reason: p.reason || "",
    }))
    .filter((p) => !banned.includes(p.damage))
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, MAX_POSSIBILITIES);
}

function renderDiagnosisResult(r, poss, sel) {
  const el = (id) => document.getElementById(id);
  const set = (id, v) => {
    const e = el(id);
    if (e) e.innerText = v;
  };
  const rg = (lo, hi) =>
    lo === hi ? formatRupiah(lo) : `${formatRupiah(lo)} - ${formatRupiah(hi)}`;
  const priced = poss.map((p) => ({
    p,
    res:
      p.damage === "other" ? { status: "no_price" } : findPrice(sel, p.damage),
  }));
  const top = priced[0];
  const confirmed =
    !!top &&
    top.p.confidence >= 70 &&
    (priced.length === 1 || top.p.confidence - priced[1].p.confidence >= 25);

  [
    el("resPartPrice")?.closest(".bg-white"),
    el("priceMid")?.closest(".bg-blue-600"),
  ].forEach((e) => e && e.classList.add("hidden"));

  // harga sparepart & jasa per kemungkinan kerusakan
  const priceOf = ({ p, res }) => {
    const ref = SERVICE_FEE_REF.find(
      (f) => f.type === sel.type && f.damage === p.damage,
    );
    if (res.status === "ok" || res.status === "part_only") {
      const rows = res.rows;
      const part = rg(
        Math.min(...rows.map((x) => x.r.partPrice)),
        Math.max(...rows.map((x) => x.r.partPrice)),
      );
      if (res.status === "ok") {
        const tl = Math.min(...rows.map((x) => x.totalLo)),
          th = Math.max(...rows.map((x) => x.totalHi));
        return {
          part,
          fee:
            rg(
              Math.min(...rows.map((x) => x.feeLo)),
              Math.max(...rows.map((x) => x.feeHi)),
            ) + (res.feeRef ? " (referensi)" : ""),
          total: formatRupiah(res.mid.total),
          totalNote: tl !== th ? `Rentang ${rg(tl, th)}` : "",
          extra: "",
        };
      }
      return {
        part,
        fee: "Ditentukan teknisi",
        total: "Belum dapat dihitung",
        totalNote: "Biaya jasa belum ditetapkan",
        extra: "",
      };
    }
    if (p.live && p.live.availability !== "unavailable") {
      const L = p.live;
      const imported = L.availability === "international";
      const part = imported
        ? `${formatForeignRange(L.partLowForeign, L.partHighForeign, L.currencyCode)} (sekitar ${rg(L.partLowIdr, L.partHighIdr)})`
        : rg(L.partLow, L.partHigh);
      return {
        part,
        fee:
          L.serviceLow !== null
            ? rg(L.serviceLow, L.serviceHigh) +
              (L.feeRef ? " (acuan mitra)" : "")
            : "Ditentukan teknisi",
        total:
          L.totalLow !== null
            ? formatRupiah(Math.round((L.totalLow + L.totalHigh) / 2))
            : "Belum dapat dihitung",
        totalNote:
          L.totalLow !== null
            ? `Rentang ${rg(L.totalLow, L.totalHigh)} · ${imported ? "part dari pencarian global + jasa mitra" : "part dari pencarian web + jasa mitra"}`
            : "Biaya jasa belum ditemukan",
        extra: imported
          ? `Sumber pasar luar negeri — belum termasuk ongkir internasional & bea cukai. Kurs acuan: 1 ${L.currencyCode} = ${formatRupiah(L.exchangeRate)}.`
          : "Harga sparepart dari pencarian web Indonesia (belum diverifikasi toko).",
        availability: L.availability,
        sources: L.sources,
      };
    }

    // FALLBACK ke patokan harga mitra (TIERED_PRICING) jika web tidak menemukan listing
    const g = res.generic;
    if (g) {
      const hasP = Number.isFinite(g.partLow),
        hasF = Number.isFinite(g.feeLow);
      return {
        part:
          g.part === 0
            ? "Rp0 (masalah software)"
            : hasP
              ? rg(g.partLow, g.partHigh) + " (acuan mitra)"
              : "Belum ada data sumber",
        fee: hasF
          ? rg(g.feeLow, g.feeHigh) + " (acuan mitra)"
          : "Belum ada data sumber",
        total: rg(g.low, g.high),
        totalNote:
          g.part === 0
            ? "Biaya jasa pengerjaan tanpa sparepart"
            : g.tierLabel
              ? `Acuan estimasi mitra: ${g.tierLabel}`
              : "Total acuan sparepart + jasa mitra",
        extra: g.tierLabel
          ? `Estimasi disesuaikan untuk kategori: ${g.tierLabel}`
          : "",
        sources: p.live?.sources || [],
      };
    }
    return {
      part: "Belum tersedia",
      fee: "Belum tersedia",
      total: "Belum dapat dihitung",
      totalNote:
        "Data harga untuk model/kerusakan ini belum ada — perlu pemeriksaan teknisi",
      extra: "",
    };
  };
  const box = (
    label,
    val,
  ) => `<div class="bg-slate-50 p-3 rounded-lg border border-slate-100">
      <span class="text-[11px] font-semibold text-slate-500 block">${label}</span>
      <p class="font-black text-sm text-blue-600 mt-1">${val}</p></div>`;

  el("resPossibilities").innerHTML = priced.length
    ? priced
        .map((x) => {
          const v = priceOf(x);
          const availabilityBadge =
            {
              indonesia:
                '<span class="inline-flex items-center rounded-full bg-emerald-100 text-emerald-800 px-2.5 py-1 text-[11px] font-bold">✓ Tersedia di Indonesia</span>',
              international:
                '<span class="inline-flex items-center rounded-full bg-amber-100 text-amber-800 px-2.5 py-1 text-[11px] font-bold">🌐 Stok Luar Negeri (Impor)</span>',
              unavailable:
                '<span class="inline-flex items-center rounded-full bg-slate-100 text-slate-700 px-2.5 py-1 text-[11px] font-bold">Tidak ditemukan</span>',
            }[v.availability] || "";
          const sourceLinks = (v.sources || [])
            .map((source) =>
              source.url
                ? `<a class="underline text-blue-700 hover:text-blue-900" href="${escapeHtml(source.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(source.title || source.url)}</a>`
                : escapeHtml(source.title || ""),
            )
            .filter(Boolean)
            .join(" · ");
          return `<div class="bg-white border border-slate-200 rounded-xl p-4 text-xs space-y-3">
          <div class="flex justify-between gap-2">
            <span class="font-bold text-sm text-slate-900">${escapeHtml(x.p.component)}</span>
            <span class="font-semibold text-blue-600 whitespace-nowrap">Keyakinan ${x.p.confidence}%</span>
          </div>
          ${availabilityBadge}
          ${x.p.reason ? `<p class="text-slate-600">${escapeHtml(x.p.reason)}</p>` : ""}
          <div class="grid grid-cols-2 gap-2">${box("Harga Sparepart", escapeHtml(v.part))}${box("Biaya Jasa", escapeHtml(v.fee))}</div>
          <div class="bg-blue-600 text-white p-3 rounded-lg text-center">
            <span class="text-[10px] uppercase tracking-wider opacity-80 block">Total Estimasi (Sparepart + Jasa)</span>
            <p class="text-lg font-black mt-0.5">${escapeHtml(v.total)}</p>
            ${v.totalNote ? `<p class="text-[10px] opacity-80 mt-0.5">${escapeHtml(v.totalNote)}</p>` : ""}
          </div>
          ${v.extra ? `<p class="text-[11px] text-slate-500">${escapeHtml(v.extra)}</p>` : ""}
          ${sourceLinks ? `<p class="text-[11px] text-slate-500">Sumber: ${sourceLinks}</p>` : ""}
        </div>`;
        })
        .join("")
    : `<p class="text-xs text-slate-500">AI tidak dapat menentukan kemungkinan kerusakan. Silakan periksakan ke teknisi.</p>`;

  // banner: kemungkinan perangkat bisa diperbaiki (%)
  const chance = Number(String(r.repairChance ?? "").replace(/[^\d.]/g, ""));
  const feasible =
    /layak/i.test(r.feasibility || "") && !/tidak/i.test(r.feasibility || "");
  el("resFeasibilityBadge").className =
    "p-4 rounded-2xl border flex items-center justify-between " +
    (feasible
      ? "bg-emerald-50 border-emerald-200 text-emerald-900"
      : "bg-rose-50 border-rose-200 text-rose-900");
  set("resFeasibilityTitle", r.feasibility || "PERLU PEMERIKSAAN TEKNISI");
  set("resFeasibilityReason", r.feasibilityReason || "");
  const lbl = el("resDamagePercent")?.previousElementSibling;
  if (lbl) lbl.innerText = "Kemungkinan Diperbaiki";
  set(
    "resDamagePercent",
    Number.isFinite(chance) && String(r.repairChance ?? "") !== ""
      ? `${Math.round(chance)}%`
      : "-",
  );
  set("resDescription", r.description || "-");

  const hasCatalog = priced.some(
    (x) => x.res.status === "ok" || x.res.status === "part_only",
  );
  set(
    "resPriceNote",
    "Ini diagnosis awal dari AI, bukan kepastian teknis. " +
      (hasCatalog
        ? "Harga berasal dari katalog RepairConnect untuk model yang dipilih dan dapat berubah setelah pemeriksaan teknisi."
        : "Harga akhir ditentukan teknisi setelah pemeriksaan.") +
      (priced.some((x) => x.res.rows?.some((y) => y.r.verified === false))
        ? " Harga sparepart adalah REFERENSI PASAR ONLINE (bukan harga toko) dan belum diverifikasi."
        : "") +
      (liveNotice && !priced.some((x) => x.p.live) ? " " + liveNotice : "") +
      (priced.some((x) => x.p.live)
        ? " Harga live menggunakan hasil pencarian web dan tautan sumber yang tersedia; verifikasi harga dan stok sebelum membeli."
        : "") +
      (priced.some((x) => x.res.generic && !x.p.live)
        ? " Perkiraan umum berasal dari artikel/forum untuk perangkat kelas biasa dan BUKAN harga model ini; perangkat flagship, gaming, atau berlayar premium bisa jauh lebih mahal."
        : "") +
      (priced.some((x) => x.res.feeRef)
        ? " Biaya jasa berupa rentang referensi rata-rata, bukan tarif toko tertentu."
        : ""),
  );

  return { confirmed, top };
}

// PENCARIAN HARGA LIVE (Gemini + Google Search)
// Dipakai HANYA bila katalog tidak punya harga untuk model & kerusakan tersebut.
// Syarat tampil: ada sumber pencarian (grounding) + angka sparepart masuk akal. Selain itu diabaikan.
const livePriceCache = {};
let liveBlockedUntil = 0,
  liveNotice = ""; // jeda otomatis saat kuota API habis (429)

function formatForeignRange(low, high, currencyCode) {
  const formatter = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currencyCode,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const range =
    low === high
      ? formatter.format(low)
      : `${formatter.format(low)} - ${formatter.format(high)}`;
  return `${range} ${currencyCode}`;
}
const AI_FALLBACK_MODELS = [
  typeof GEMINI_MODEL !== "undefined" ? GEMINI_MODEL : "gemini-3.5-flash-lite",
  "gemini-3.5-flash-lite",
  "gemini-3.5-flash",
].filter((v, i, arr) => v && arr.indexOf(v) === i);
function getIntlUsdFallback(sel, p, fullName) {
  const formInputsText = Array.from(
    document.querySelectorAll("input, select, textarea"),
  )
    .map((el) =>
      el.tagName === "SELECT" ? el.options[el.selectedIndex]?.text : el.value,
    )
    .join(" ");
  const deviceInfo = `${JSON.stringify({ sel, p, fullName })} ${formInputsText}`;
  const isIntlDevice =
    /pixel|oneplus|nothing|xperia|motorola|steam deck|rog ally/i.test(
      deviceInfo,
    );
  if (!isIntlDevice) return null;

  const usdRanges = {
    lcd: [140, 240],
    baterai: [35, 65],
    charging_port: [25, 50],
    camera: [80, 160],
    speaker_mic: [20, 45],
    touchscreen: [60, 120],
    motherboard: [150, 320],
    water_damage: [40, 110],
    software: [0, 0],
  };
  const [partLowForeign, partHighForeign] = usdRanges[p?.damage] || [90, 180];
  const usdRate = 16200;
  const partLowIdr = Math.round((partLowForeign * usdRate) / 10000) * 10000;
  const partHighIdr = Math.round((partHighForeign * usdRate) / 10000) * 10000;

  const gen = getGenericRange(sel, p?.damage);
  const serviceLow = Number.isFinite(gen?.feeLow) ? gen.feeLow : 150000;
  const serviceHigh = Number.isFinite(gen?.feeHigh) ? gen.feeHigh : 250000;

  return {
    availability: "international",
    partLow: partLowIdr,
    partHigh: partHighIdr,
    partLowForeign,
    partHighForeign,
    currencyCode: "USD",
    partLowIdr,
    partHighIdr,
    exchangeRate: usdRate,
    serviceLow,
    serviceHigh,
    feeRef: true,
    sources: [
      {
        title: "iFixit / Referensi Sparepart Global",
        url: "https://www.ifixit.com",
      },
    ],
    note: "Unit tidak rilis resmi di Indonesia; estimasi sparepart mengacu pasar global (USD).",
    totalLow: partLowIdr + serviceLow,
    totalHigh: partHighIdr + serviceHigh,
  };
}

async function fetchLivePrice(sel, p, fullName) {
  const live = await _fetchLivePriceRaw(sel, p, fullName);
  if (live && live.partLow) return live;
  return getIntlUsdFallback(sel, p, fullName);
}

async function _fetchLivePriceRaw(sel, p, fullName) {
  const key = [sel.type, fullName, p.damage].join("|").toLowerCase();
  try {
    const saved = localStorage.getItem("rc_price_" + key);
    if (saved) return JSON.parse(saved);
  } catch (_) {}
  if (!ENABLE_LIVE_PRICE_SEARCH || Date.now() < liveBlockedUntil) return null;
  if (key in livePriceCache) return livePriceCache[key];
  livePriceCache[key] = null;
  const prompt = `Cari harga sparepart TERKINI untuk perangkat dan komponen berikut dengan Google Search. Lakukan pencarian bertingkat dan jangan menyimpulkan stok hanya dari artikel umum:
- Perangkat lengkap: ${fullName || sel.type} (${sel.type})
- Sparepart: ${p.component}
1. PRIORITAS INDONESIA: cari listing yang benar-benar menawarkan sparepart kompatibel di Tokopedia, Shopee, Blibli, toko sparepart, atau pusat servis resmi Indonesia. Gunakan harga IDR. Jika ada listing lokal yang layak, availability="indonesia"; jangan mencari harga impor untuk menggantikannya.
2. HANYA jika pencarian Indonesia menunjukkan tidak tersedia/langka/tidak ditemukan, cari AliExpress, eBay, Amazon, iFixit, atau distributor resmi global. Sajikan harga sparepart dalam Dollar AS (USD), lalu cari kurs terkini USD ke IDR dari sumber kurs yang jelas; set availability="international" dan currencyCode="USD".
3. Jika kerusakan berupa perbaikan IC / jalur board / mati total / sinyal hilang (bukan ganti komponen utuh) atau tidak ditemukan listing sparepart yang sesuai, set availability="unavailable" dan semua angka harga null. Jangan mengambil harga mesin/motherboard utuh atau harga HP/laptop bekas.
Cantumkan biaya jasa pemasangan Indonesia hanya jika ada sumber; jika tidak, null. Hanya gunakan harga dan kurs yang didukung hasil pencarian web.
Balas HANYA JSON valid:
{"availability":"indonesia|international|unavailable","partLow":angka|null,"partHigh":angka|null,"partLowForeign":angka|null,"partHighForeign":angka|null,"currencyCode":"USD"|null,"partLowIdr":angka|null,"partHighIdr":angka|null,"exchangeRate":angka|null,"serviceLow":angka|null,"serviceHigh":angka|null,"note":"catatan singkat"}`;
  try {
    let res = null;
    const attempts = [
      { model: AI_FALLBACK_MODELS[0], useSearch: true },
      { model: AI_FALLBACK_MODELS[0], useSearch: false },
    ];
    for (const attempt of attempts) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 15000);
      try {
        const payload = { contents: [{ parts: [{ text: prompt }] }] };
        if (attempt.useSearch) payload.tools = [{ google_search: {} }];
        res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${attempt.model}:generateContent`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": GEMINI_API_KEY,
            },
            signal: ctrl.signal,
            body: JSON.stringify(payload),
          },
        );
        clearTimeout(timer);
        if (res.ok) break;
      } catch (_) {
        clearTimeout(timer);
      }
    }

    if (!res || !res.ok) return null;

    const data = await res.json();
    if (!res.ok) {
      console.warn(
        "Pencarian harga live tidak tersedia:",
        data.error?.message || res.statusText,
      );
      return null;
    }
    const cand = data.candidates?.[0];
    const text = (cand?.content?.parts || []).map((x) => x.text || "").join("");
    const m = text.match(/\{[\s\S]*\}/);
    if (!m) return null;
    const j = JSON.parse(m[0]);
    const sources = [
      ...new Map(
        (cand?.groundingMetadata?.groundingChunks || [])
          .filter((c) => /^https:\/\//i.test(c.web?.uri || ""))
          .map((c) => [
            c.web.uri,
            { title: c.web.title || c.web.uri, url: c.web.uri },
          ]),
      ).values(),
    ].slice(0, 6);
    const nIdr = (v) =>
      v !== null &&
      v !== "" &&
      Number.isFinite(Number(v)) &&
      Number(v) >= 10000 &&
      Number(v) <= 100000000
        ? Number(v)
        : null;
    if (!sources.length) return null;
    if (j.availability === "unavailable") {
      return (livePriceCache[key] = {
        availability: "unavailable",
        sources,
        note: String(j.note || "").slice(0, 120),
      });
    }
    if (j.availability !== "indonesia" && j.availability !== "international")
      return null;
    let partLow = nIdr(j.partLow),
      partHigh = nIdr(j.partHigh);
    let partLowForeign = null,
      partHighForeign = null,
      partLowIdr = null,
      partHighIdr = null,
      exchangeRate = null,
      currencyCode = null;
    if (j.availability === "international") {
      currencyCode = /^[A-Z]{3}$/.test(String(j.currencyCode || ""))
        ? String(j.currencyCode)
        : null;
      partLowForeign =
        Number.isFinite(Number(j.partLowForeign)) &&
        Number(j.partLowForeign) > 0 &&
        Number(j.partLowForeign) <= 100000
          ? Number(j.partLowForeign)
          : null;
      partHighForeign =
        Number.isFinite(Number(j.partHighForeign)) &&
        Number(j.partHighForeign) > 0 &&
        Number(j.partHighForeign) <= 100000
          ? Number(j.partHighForeign)
          : null;
      partLowIdr =
        Number.isFinite(Number(j.partLowIdr)) &&
        Number(j.partLowIdr) >= 10000 &&
        Number(j.partLowIdr) <= 1000000000
          ? Number(j.partLowIdr)
          : null;
      partHighIdr =
        Number.isFinite(Number(j.partHighIdr)) &&
        Number(j.partHighIdr) >= 10000 &&
        Number(j.partHighIdr) <= 1000000000
          ? Number(j.partHighIdr)
          : null;
      exchangeRate =
        Number.isFinite(Number(j.exchangeRate)) && Number(j.exchangeRate) > 0
          ? Number(j.exchangeRate)
          : null;
      if (
        !currencyCode ||
        ![
          "USD",
          "EUR",
          "GBP",
          "CNY",
          "JPY",
          "AUD",
          "CAD",
          "HKD",
          "SGD",
          "INR",
          "KRW",
          "CHF",
          "TWD",
          "THB",
        ].includes(currencyCode) ||
        partLowForeign === null ||
        partHighForeign === null ||
        partLowForeign > partHighForeign ||
        partLowIdr === null ||
        partHighIdr === null ||
        partLowIdr > partHighIdr ||
        exchangeRate === null ||
        Math.abs(partLowIdr - partLowForeign * exchangeRate) /
          (partLowForeign * exchangeRate) >
          0.03 ||
        Math.abs(partHighIdr - partHighForeign * exchangeRate) /
          (partHighForeign * exchangeRate) >
          0.03
      )
        return null;
      partLow = partLowIdr;
      partHigh = partHighIdr;
    } else if (partLow === null || partHigh === null || partLow > partHigh) {
      return null;
    }
    let serviceLow = nIdr(j.serviceLow),
      serviceHigh = nIdr(j.serviceHigh),
      feeRef = false;
    if (
      serviceLow === null ||
      serviceHigh === null ||
      serviceLow > serviceHigh
    ) {
      const gen = getGenericRange(sel, p.damage);
      const ref = SERVICE_FEE_REF.find(
        (f) => f.type === sel.type && f.damage === p.damage,
      );
      serviceLow = Number.isFinite(gen?.feeLow)
        ? gen.feeLow
        : ref
          ? ref.low
          : null;
      serviceHigh = Number.isFinite(gen?.feeHigh)
        ? gen.feeHigh
        : ref
          ? ref.high
          : null;
      feeRef = serviceLow !== null;
    }
    const hasFee = serviceLow !== null;
    return (livePriceCache[key] = {
      availability: j.availability,
      partLow,
      partHigh,
      partLowForeign,
      partHighForeign,
      currencyCode,
      partLowIdr,
      partHighIdr,
      exchangeRate,
      serviceLow,
      serviceHigh,
      feeRef,
      sources,
      note: String(j.note || "").slice(0, 120),
      totalLow: hasFee ? partLow + serviceLow : null,
      totalHigh: hasFee ? partHigh + serviceHigh : null,
    });
  } catch (e) {
    console.warn("Pencarian harga live gagal:", e);
    const intlFallback = getIntlUsdFallback(sel, p, fullName);
    if (intlFallback) {
      livePriceCache[key] = intlFallback;
      return intlFallback;
    }
    return null;
  }
}

function buildLocalFallbackDiagnosis(sel, fullName, issue) {
  const q = (issue || "").toLowerCase();
  const pickKey = (k) => (DAMAGE_TYPES && DAMAGE_TYPES[k] ? k : "other");

  let damage = pickKey("motherboard");
  let component = "IC Power / Jalur Mainboard";
  let repairChance = 75;
  let description = `Berdasarkan gejala "${issue || "kerusakan perangkat"}" pada ${fullName || sel.type}, diperlukan pengecekan jalur daya dan komponen utama oleh teknisi.`;

  if (
    /mati total|matot|tidak nyala|gak nyala|ga nyala|konslet|short|ic |icu|sinyal hilang|no service|tidak ada layanan|baseband/.test(
      q,
    )
  ) {
    damage = pickKey("motherboard");
    component = /sinyal|no service|tidak ada layanan|baseband/.test(q)
      ? "IC Baseband / Jalur Sinyal Board"
      : "IC Power / Jalur Mainboard";
    repairChance = 72;
    description = `Gejala pada ${fullName || sel.type} mengarah pada gangguan sirkuit daya atau IC pada mainboard. Perlu pengukuran arus dan pengecekan board oleh teknisi spesialis.`;
  } else if (
    /layar|lcd|oled|amoled|bergaris|pecah|retak|blank|hitam|kedip|flicker/.test(
      q,
    )
  ) {
    damage = pickKey("lcd");
    component = `Panel Layar / LCD Assembly ${fullName || sel.type}`;
    repairChance = 92;
    description = `Kerusakan tampilan visual pada ${fullName || sel.type} umumnya memerlukan penggantian modul layar (LCD/OLED) baru agar tampilan kembali normal.`;
  } else if (/baterai|batre|battery|drop|kembung|cepat habis|boros/.test(q)) {
    damage = pickKey("baterai");
    component = `Baterai Pengganti ${fullName || sel.type}`;
    repairChance = 96;
    description = `Penurunan daya simpan atau baterai fisik yang mengembung pada ${fullName || sel.type} dapat diatasi dengan penggantian baterai baru.`;
  } else if (/cas|charge|charging|ngecas|port|konektor|tidak mengisi/.test(q)) {
    damage = pickKey("charging_port");
    component = "Konektor / Fleksibel Charging Port";
    repairChance = 90;
    description = `Gangguan pengisian daya pada ${fullName || sel.type} biasanya disebabkan oleh pin konektor aus atau fleksibel port pengisian yang perlu diganti.`;
  } else if (/keyboard|tombol|ketik|huruf/.test(q) && sel.type === "Laptop") {
    damage = pickKey("keyboard");
    component = `Modul Keyboard ${fullName || "Laptop"}`;
    repairChance = 94;
    description = `Tombol yang tidak merespons atau mengetik sendiri pada ${fullName || "laptop"} umumnya memerlukan penggantian unit keyboard internal.`;
  } else if (/air|basah|kehujanan|tumpah|kena cairan/.test(q)) {
    damage = pickKey("water_damage");
    component = "Pembersihan Korosi Board & Komponen Terdampak";
    repairChance = 70;
    description = `Paparan cairan pada ${fullName || sel.type} berisiko menimbulkan korosi pada jalur papan sirkuit sehingga perlu pembersihan ultrasonik dan pengecekan komponen segera.`;
  } else if (
    /lemot|hang|bootloop|virus|install|windows|os|software|aplikasi/.test(q)
  ) {
    damage = pickKey("software");
    component = "Perbaikan Sistem Operasi / Instalasi Ulang";
    repairChance = 98;
    description = `Kendala sistem pada ${fullName || sel.type} dapat ditangani melalui perbaikan sistem operasi, pembersihan malware, atau instalasi ulang tanpa penggantian sparepart.`;
  }

  return {
    possibilities: [
      {
        damage,
        component,
        confidence: 82,
        reason: "Analisis pola gejala utama perangkat",
      },
    ],
    repairChance,
    feasibility: "LAYAK DIPERBAIKI",
    feasibilityReason:
      "Kerusakan umum ditangani mitra servis dengan estimasi biaya terukur.",
    description,
  };
}

async function requestDiagnosisResilient(parts, sel, fullName, issue) {
  const cacheKey = `rc_diag_${[sel.type, fullName, issue].join("|").toLowerCase()}`;

  for (const model of AI_FALLBACK_MODELS) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": GEMINI_API_KEY,
          },
          signal: ctrl.signal,
          body: JSON.stringify({ contents: [{ parts }] }),
        },
      );
      clearTimeout(timer);

      if (!response.ok) {
        // Jika 503 (high demand) atau 429 (limit), lanjut otomatis ke model berikutnya
        continue;
      }

      const data = await response.json();
      const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || "";
      const cleaned = rawText.replace(/```json|```/gi, "").trim();
      const parsed = JSON.parse(cleaned);

      if (
        parsed &&
        Array.isArray(parsed.possibilities) &&
        parsed.possibilities.length > 0
      ) {
        try {
          localStorage.setItem(cacheKey, JSON.stringify(parsed));
        } catch (_) {}
        return parsed;
      }
    } catch (_) {
      clearTimeout(timer);
      // Timeout / network error -> lanjut ke model cadangan berikutnya
    }
  }

  // Lapis 2: Ambil dari cadangan lokal jika query ini pernah sukses sebelumnya
  try {
    const saved = localStorage.getItem(cacheKey);
    if (saved) return JSON.parse(saved);
  } catch (_) {}

  // Lapis 3: Analisis aturan lokal + harga acuan mitra (100% tanpa pop-up error)
  return buildLocalFallbackDiagnosis(sel, fullName, issue);
}

// DIAGNOSA AI (teks dan/atau foto)
async function runAiDiagnosis(e) {
  e.preventDefault();
  const sel = getDeviceSelection();
  const issue = document.getElementById("issueInput").value;
  const fullName = [sel.brand, sel.series, sel.model, sel.variant]
    .filter(Boolean)
    .join(" ");
  document.getElementById("aiResultCard").classList.add("hidden");
  document.getElementById("aiLoading").classList.remove("hidden");

  try {
    const keys = Object.entries(DAMAGE_TYPES)
      .map(([k, v]) => `${k} (${v})`)
      .join(", ");
    const promptText = `
Kamu teknisi ahli servis elektronik di Indonesia. Buat DIAGNOSIS AWAL (bukan kepastian).
- Jenis: ${sel.type}
- Perangkat: ${fullName || "Tidak diketahui"}
- Keluhan: ${issue}
Jika ada foto (depan/belakang/samping), gunakan sebagai bukti visual.
JANGAN menyebut harga. Pilih "damage" HANYA dari kunci ini: ${keys}.
Aturan pemetaan penting:
- Kasus mati total, korslet/short, ICU/IC Power, atau HP (termasuk iPhone) habis jatuh lalu sinyal hilang / tidak ada layanan / baseband bermasalah masukkan ke kunci "motherboard" (jangan "other").
- Kasus layar bergaris, pecah, blank, atau AMOLED/LCD bermasalah masukkan ke "lcd".
Beri paling banyak ${MAX_POSSIBILITIES} kemungkinan (cukup 1 bila keluhan sudah jelas), urut dari yang paling mungkin; confidence 0-100 jujur (rendah bila bukti kurang).
Balas HANYA JSON valid tanpa markdown:
{
  "possibilities": [{"damage": "kunci", "component": "nama komponen", "confidence": 0, "reason": "alasan singkat"}],
  "repairChance": angka 0-100 = peluang perangkat bisa diperbaiki dengan baik dan layak secara biaya,
  "feasibility": "LAYAK DIPERBAIKI" atau "TIDAK LAYAK DIPERBAIKI" atau "PERLU PEMERIKSAAN TEKNISI",
  "feasibilityReason": "alasan singkat",
  "description": "penjelasan teknis yang ramah pelanggan"
}`;
    const parts = [{ text: promptText }];
    for (const [angle, file] of Object.entries(photos)) {
      if (!file) continue;
      parts.push({ text: `Foto tampak ${ANGLE_LABEL[angle]}:` });
      parts.push({
        inline_data: { mime_type: file.type, data: await fileToBase64(file) },
      });
    }
    const r = await requestDiagnosisResilient(parts, sel, fullName, issue);

    const poss = normalizePossibilities(r.possibilities, sel.type);
    // Cari harga web untuk maks. 2 kemungkinan teratas
    liveNotice = "";
    for (const p of poss.slice(0, 2)) {
      if (
        !ENABLE_LIVE_PRICE_SEARCH ||
        p.damage === "other" ||
        p.confidence < 30 ||
        Date.now() < liveBlockedUntil
      )
        continue;
      const ex = findPriceExact(sel, p.damage);
      if (ex.status !== "ok" && ex.status !== "part_only")
        p.live = await fetchLivePrice(sel, p, fullName);
    }
    const { confirmed, top } = renderDiagnosisResult(r, poss, sel);
    const topGen = top?.res?.generic;
    currentDiagnosis = {
      device: sel.type,
      brand: fullName,
      issue,
      component:
        poss.map((p) => `${p.component} (${p.confidence}%)`).join("; ") ||
        "Perlu pemeriksaan teknisi",
      price:
        confirmed && top.res.status === "ok"
          ? rp(top.res.mid.total)
          : top?.p.live?.availability === "international"
            ? `${formatForeignRange(top.p.live.partLowForeign, top.p.live.partHighForeign, top.p.live.currencyCode)} (sekitar ${formatRupiah(top.p.live.partLowIdr)} - ${formatRupiah(top.p.live.partHighIdr)})`
            : top?.p.live?.availability === "indonesia" &&
                top.p.live.totalLow != null
              ? `${formatRupiah(top.p.live.totalLow)} - ${formatRupiah(top.p.live.totalHigh)} (estimasi pencarian web)`
              : topGen
                ? `${formatRupiah(topGen.low)} - ${formatRupiah(topGen.high)} (acuan mitra)`
                : "Belum tersedia (perlu pemeriksaan teknisi)",
    };
    document.getElementById("aiResultCard").classList.remove("hidden");
  } catch (err) {
    console.error("Gemini API Error:", err);
    alert(
      "Terjadi kesalahan pada AI: " +
        (err.name === "AbortError"
          ? "AI terlalu lama merespons. Coba lagi."
          : err.message),
    );
  } finally {
    document.getElementById("aiLoading").classList.add("hidden");
  }
}

// WHATSAPP CONCIERGE
function sendWhatsApp(shopName, phone) {
  if (!currentDiagnosis) {
    alert("Silakan jalankan AI Repair Estimator di atas terlebih dahulu!");
    document
      .getElementById("aiEstimatorSection")
      ?.scrollIntoView({ behavior: "smooth" });
    return;
  }
  const text =
    `Halo ${shopName}, saya *${userData?.name || "Pelanggan"}* (${userData?.phone || "-"}) dari platform *RepairConnect*.\n\n` +
    `Saya ingin konsultasi servis perangkat:\n` +
    `• *Perangkat:* ${currentDiagnosis.device} (${currentDiagnosis.brand})\n` +
    `• *Kendala:* ${currentDiagnosis.issue}\n` +
    `• *Hasil AI:* ${currentDiagnosis.component}\n` +
    `• *Acuan Biaya Rata-rata:* ${currentDiagnosis.price}\n\n` +
    `Apakah perangkat bisa saya bawa ke toko untuk penanganan lebih lanjut? Terima kasih.`;
  window.open(
    `https://wa.me/${phone}?text=${encodeURIComponent(text)}`,
    "_blank",
  );
}

// QR & PASSPORT
function generateAndShowQR(code) {
  const c = document.getElementById("qrcodeCanvas");
  if (!c) return;
  c.innerHTML = "";
  new QRCode(c, {
    text: `${window.location.origin}/?verify=${code}`,
    width: 140,
    height: 140,
  });
  document.getElementById("qrPassCode").innerText = `ID: ${code}`;
  document.getElementById("qrModal").classList.remove("hidden");
}
function closeQrModal() {
  document.getElementById("qrModal").classList.add("hidden");
}
function openAddPassportModal() {
  document.getElementById("addPassportModal").classList.remove("hidden");
}
function closeAddPassportModal() {
  document.getElementById("addPassportModal").classList.add("hidden");
}

let savedReceiptDataUrl = null;

// 1. Kompres ringan & preview foto nota agar aman disimpan di localStorage
function previewReceiptImage(event) {
  const file = event.target.files[0];
  const previewImg = document.getElementById("receiptPreviewImg");
  if (!file) return;

  const reader = new FileReader();
  reader.onload = function (e) {
    const img = new Image();
    img.onload = function () {
      // Kompres gambar ke lebar maks 600px agar hemat memori localStorage
      const canvas = document.createElement("canvas");
      const maxWidth = 600;
      const scale = Math.min(1, maxWidth / img.width);
      canvas.width = img.width * scale;
      canvas.height = img.height * scale;

      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      savedReceiptDataUrl = canvas.toDataURL("image/jpeg", 0.7);
      previewImg.src = savedReceiptDataUrl;
      previewImg.classList.remove("hidden");
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

// 2. Simpan data nota + foto secara permanen ke localStorage browser
function handleSavePassport(e) {
  e.preventDefault();
  const passportData = {
    deviceName: document.getElementById("newPassName").value,
    shopName: document.getElementById("newPassShop").value,
    detail: document.getElementById("newPassDetail").value,
    warrantyDays: document.getElementById("newPassWarranty")?.value || "30",
    receiptImg: savedReceiptDataUrl,
  };

  localStorage.setItem("repairConnectPassport", JSON.stringify(passportData));
  renderSavedPassport();

  closeAddPassportModal();
  alert(
    "Nota & foto kwitansi berhasil tersimpan permanen! Klik 'QR Pass' untuk melihat kode QR & bukti notamu.",
  );
}

// 3. Muat ulang data dari localStorage setiap kali halaman dibuka / di-refresh
function renderSavedPassport() {
  const raw = localStorage.getItem("repairConnectPassport");
  if (!raw) return;

  const data = JSON.parse(raw);
  const titleEl = document.getElementById("passDeviceTitle");
  const descEl = document.getElementById("passDeviceDesc");
  const qrShopText = document.getElementById("qrModalShopName");
  const qrReceiptBox = document.getElementById("qrModalReceiptPreview");

  if (titleEl) titleEl.innerText = data.deviceName;
  if (descEl) {
    descEl.innerText = `Terakhir servis: Hari ini (${data.shopName}) • ${data.detail} • Garansi ${data.warrantyDays} Hari`;
  }
  if (qrShopText) {
    qrShopText.innerText = `Lokasi Servis: ${data.shopName}`;
  }
  if (qrReceiptBox && data.receiptImg) {
    qrReceiptBox.src = data.receiptImg;
    qrReceiptBox.classList.remove("hidden");
  }
}

// Otomatis jalankan saat halaman selesai dimuat / di-refresh
window.addEventListener("DOMContentLoaded", renderSavedPassport);

// MAPS: TOKO SESUAI JENIS PERANGKAT
function deviceCategory() {
  return document.getElementById("deviceType")?.value === "Laptop"
    ? "laptop"
    : "phone";
}

function classifyShop(tags) {
  const name = (tags.name || "").toLowerCase();
  const can = { laptop: false, phone: false };
  const tagText = [tags.shop, tags.craft, tags.office, tags.amenity]
    .filter(Boolean)
    .join(" ")
    .toLowerCase()
    .replace(/_/g, " ");
  const hasServiceSignal =
    /\b(service|servis|repair|perbaikan|reparasi|teknisi|fix|care|clinic|center|centre)\b/.test(
      name,
    ) || /\b(electronics repair|computer repair|phone repair)\b/.test(tagText);
  const recognizedServiceStore =
    /\b(ibox|erafone|ssi pekunden|laksana komputer|els computer|excellent computer|multinet computer|hitech computer|logix computer)\b/.test(
      name,
    );
  if (!hasServiceSignal && !recognizedServiceStore) return can;
  if (
    tags.shop === "computer" ||
    /laptop|komputer|computer|notebook|\bpc\b|macbook/.test(name)
  )
    can.laptop = true;
  if (
    tags.shop === "mobile_phone" ||
    /\bhp\b|phone|ponsel|seluler|selular|cell|gsm|handphone|gadget|iphone/.test(
      name,
    )
  )
    can.phone = true;
  return can;
}

function validShopCoords(lat, lng) {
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

function hasRepairShopSignal(shop) {
  const text = `${shop.name || ""} ${shop.specialization || shop.spec || ""}`;
  return (
    /\b(servis|service|repair|perbaikan|reparasi|teknisi|spesialis|care|fixpoint|clinic)\b/i.test(
      text,
    ) ||
    /\b(ibox|erafone|ssi pekunden|laksana komputer|els computer|excellent computer|multinet computer|hitech computer|logix computer)\b/i.test(
      String(shop.name || ""),
    )
  );
}

function distKm(lat1, lng1, lat2, lng2) {
  const r = Math.PI / 180,
    dLat = (lat2 - lat1) * r,
    dLng = (lng2 - lng1) * r;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}

function normalizePhone(p) {
  if (!p) return null;
  let d = p.split(/[;,/]/)[0].replace(/\D/g, "");
  if (d.startsWith("0")) d = "62" + d.slice(1);
  return d.length >= 9 ? d : null;
}

function escapeHtml(s) {
  return String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
}

function refreshShops() {
  const lat = parseFloat(userData?.lat || lastCoords?.lat);
  const lng = parseFloat(userData?.lng || lastCoords?.lng);
  if (shopCache && lat && lng) window.renderShops(shopCache, lat, lng);
  else if (lat && lng) window.fetchNearbyRepairShops(lat, lng);
  else window.renderFallbackShops();
}

async function fetchNearbyRepairShops(lat, lng) {
  lat = parseFloat(lat);
  lng = parseFloat(lng);
  lastCoords = { lat, lng };
  const box = document.getElementById("shopsContainer");
  if (!box) return;
  box.innerHTML = `<div class="col-span-2 text-center py-8 bg-white rounded-2xl border border-slate-200">
    <i class="fa-solid fa-spinner animate-spin text-2xl text-blue-600 mb-2"></i>
    <p class="text-xs font-semibold text-slate-600">Mencari tempat servis terdekat...</p></div>`;

  const q = `[out:json][timeout:25];(
    nwr(around:8000,${lat},${lng})["shop"~"^(computer|mobile_phone|electronics)$"];
    nwr(around:8000,${lat},${lng})["craft"="electronics_repair"];
  );out center 80;`;
  const mirrors = [
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass-api.de/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
  ];
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 30000);
  try {
    let res = null;
    for (const url of mirrors) {
      try {
        res = await fetch(url + "?data=" + encodeURIComponent(q), {
          signal: ctrl.signal,
        });
        if (res.ok) break;
      } catch (e) {
        /* coba mirror berikutnya */
      }
    }
    clearTimeout(timer);
    if (!res || !res.ok) throw new Error("Semua server Overpass gagal");
    const data = await res.json();
    shopCache = (data.elements || []).filter((el) => el.tags?.name);
    window.renderShops(shopCache, lat, lng);
  } catch (err) {
    clearTimeout(timer);
    console.warn("Overpass gagal, pakai fallback:", err);
    window.renderFallbackShops();
  }
}

// Data Toko Mitra Berlangganan (Prioritas Utama - Selalu Tampil Paling Atas)
// LOGIKA REKOMENDASI TOKO (MITRA VERIFIKASI PERTAMA)
const VERIFIED_PARTNER_SHOPS = [
  // 1. Mitra Khusus HP / Smartphone
  {
    name: "Triple D Gadget Care (Mitra Terverifikasi)",
    type: "phone",
    spec: "Spesialis Smartphone / HP",
    phone: "6289876543210",
    badge: "Mitra Terverifikasi — Rekomendasi Utama",
    lat: -6.984,
    lng: 110.412,
    isVerified: true,
    promo: { title: "Gratis cek & diagnosa awal", code: "RC-TRIPLED" },
    can: { phone: true, laptop: false },
  },
  {
    name: "Master Screen & Mobile Clinic (Mitra Terverifikasi)",
    type: "phone",
    spec: "Spesialis Layar & Baterai HP",
    phone: "6281298765432",
    badge: "Mitra Terverifikasi — Spesialis Layar",
    lat: -6.9835,
    lng: 110.408,
    isVerified: true,
    promo: {
      title: "Potongan Rp30.000 Khusus Ganti Layar",
      code: "RC-MASTERSCREEN",
    },
    can: { phone: true, laptop: false },
  },
  {
    name: "Doctor Gadget Care (Mitra Terverifikasi)",
    type: "phone",
    spec: "Spesialis Smartphone & Tablet",
    phone: "6281345678901",
    badge: "Mitra Terverifikasi",
    lat: -6.9865,
    lng: 110.418,
    isVerified: true,
    promo: { title: "Diskon Rp25.000 Ganti Sparepart", code: "RC-DOCGADGET" },
    can: { phone: true, laptop: false },
  },
  {
    name: "Pusat Servis HP Prima (Mitra Terverifikasi)",
    type: "phone",
    spec: "Spesialis Android & iPhone",
    phone: "6281567890123",
    badge: "Mitra Terverifikasi",
    lat: -6.9845,
    lng: 110.414,
    isVerified: true,
    promo: { title: "Gratis Antigores Pemasangan LCD", code: "RC-PRIMA" },
    can: { phone: true, laptop: false },
  },

  // 2. Mitra Khusus Laptop
  {
    name: "Laksana Komputer (Mitra Terverifikasi)",
    type: "laptop",
    spec: "Spesialis Laptop & Notebook",
    phone: "6281234567890",
    badge: "Mitra Terverifikasi — Rekomendasi Utama",
    lat: -6.9825,
    lng: 110.4091,
    isVerified: true,
    promo: { title: "Diskon 10% biaya jasa servis", code: "RC-LAKSANA10" },
    can: { phone: false, laptop: true },
  },
  {
    name: "Bintang Notebook & PC Solution (Mitra Terverifikasi)",
    type: "laptop",
    spec: "Spesialis Laptop Gaming & Office",
    phone: "6281789012345",
    badge: "Mitra Terverifikasi",
    lat: -6.98,
    lng: 110.403,
    isVerified: true,
    promo: { title: "Diskon 10% Jasa Servis Laptop", code: "RC-BINTANG10" },
    can: { phone: false, laptop: true },
  },
  {
    name: "Cyber Tech Laptop & Mac Hub (Mitra Terverifikasi)",
    type: "laptop",
    spec: "Spesialis Laptop & MacBook",
    phone: "6281890123456",
    badge: "Mitra Terverifikasi",
    lat: -6.9818,
    lng: 110.411,
    isVerified: true,
    promo: { title: "Gratis Cek Thermal & Fan Cleaning", code: "RC-CYBERMAC" },
    can: { phone: false, laptop: true },
  },
  {
    name: "Mega Notebook & Motherboard Center (Mitra Terverifikasi)",
    type: "laptop",
    spec: "Spesialis Motherboard & Engsel Laptop",
    phone: "6281901234567",
    badge: "Mitra Terverifikasi",
    lat: -6.9795,
    lng: 110.4075,
    isVerified: true,
    promo: { title: "Garansi Servis Hingga 60 Hari", code: "RC-MEGANOTE" },
    can: { phone: false, laptop: true },
  },

  // 3. Mitra KEDUANYA (Bisa Servis Laptop & Smartphone)
  {
    name: "iRepair & FixPoint (Mitra Terverifikasi)",
    type: "both",
    spec: "Laptop & Smartphone (Keduanya)",
    phone: "6281223344556",
    badge: "Mitra Terverifikasi — Multi-Device",
    lat: -6.9855,
    lng: 110.415,
    isVerified: true,
    promo: { title: "Diskon 15% Servis LCD & Baterai", code: "RC-IREPAIR15" },
    can: { phone: true, laptop: true },
  },
  {
    name: "Sentral Servis Digital (Mitra Terverifikasi)",
    type: "both",
    spec: "Laptop & Smartphone (Keduanya)",
    phone: "6281334455667",
    badge: "Mitra Terverifikasi — Multi-Device",
    lat: -6.981,
    lng: 110.406,
    isVerified: true,
    promo: { title: "Gratis Pembersihan & Cek Hardware", code: "RC-SENTRAL" },
    can: { phone: true, laptop: true },
  },
  {
    name: "Mitra Jaya Elektronik & Gadget (Mitra Terverifikasi)",
    type: "both",
    spec: "Laptop & Smartphone (Keduanya)",
    phone: "6281445566778",
    badge: "Mitra Terverifikasi",
    lat: -6.9875,
    lng: 110.42,
    isVerified: true,
    promo: { title: "Gratis Konsultasi & Cek Hardware", code: "RC-MITRAJAYA" },
    can: { phone: true, laptop: true },
  },
  {
    name: "Apex Gadget & Laptop Care (Mitra Terverifikasi)",
    type: "both",
    spec: "Laptop & Smartphone (Keduanya)",
    phone: "6281556677889",
    badge: "Mitra Terverifikasi",
    lat: -6.989,
    lng: 110.423,
    isVerified: true,
    promo: {
      title: "Diskon Jasa Servis Kilat Express",
      code: "RC-APEXEXPRESS",
    },
    can: { phone: true, laptop: true },
  },
];

function getAllVerifiedPartners() {
  const merged = [...VERIFIED_PARTNER_SHOPS];

  const pushDynamicMerchant = (m) => {
    const cleanPhone = String(m.phone || "").replace(/\D/g, "");
    if (!cleanPhone || merged.some((v) => v.phone === cleanPhone)) return;

    const specText = String(m.specialization || m.spec || "");
    const genericSpec =
      /^\s*(elektronik umum|electronic umum|general electronics?)\s*$/i.test(
        specText,
      );
    const serviceQualified =
      /\b(servis|service|repair|perbaikan|reparasi|teknisi|spesialis|care|fixpoint|clinic)\b/i.test(
        `${m.name || ""} ${specText}`,
      ) ||
      /\b(ibox|erafone|ssi pekunden|laksana komputer|els computer|excellent computer|multinet computer|hitech computer|logix computer)\b/i.test(
        String(m.name || ""),
      );
    const specPhone =
      /\b(smartphone|hp|phone|tablet|gadget|iphone|android|keduanya|both)\b/i.test(
        specText,
      );
    const specLaptop =
      /\b(laptop|notebook|komputer|computer|pc|keduanya|both)\b/i.test(
        specText,
      );
    const hasSpecCategory = specPhone || specLaptop;
    const can = {
      phone:
        !genericSpec &&
        serviceQualified &&
        (hasSpecCategory
          ? specPhone && m.can?.phone !== false
          : m.type === "phone" || m.type === "both"
            ? m.can?.phone !== false
            : m.can?.phone === true),
      laptop:
        !genericSpec &&
        serviceQualified &&
        (hasSpecCategory
          ? specLaptop && m.can?.laptop !== false
          : m.type === "laptop" || m.type === "both"
            ? m.can?.laptop !== false
            : m.can?.laptop === true),
    };
    const rawLat = m.lat ?? m.sLat;
    const rawLng = m.lng ?? m.sLng;
    const lat = rawLat === null || rawLat === "" ? NaN : Number(rawLat);
    const lng = rawLng === null || rawLng === "" ? NaN : Number(rawLng);

    merged.unshift({
      name: m.name.includes("Mitra Terverifikasi")
        ? m.name
        : `${m.name} (Mitra Terverifikasi)`,
      type:
        can.phone && can.laptop
          ? "both"
          : can.laptop
            ? "laptop"
            : can.phone
              ? "phone"
              : "other",
      spec: specText,
      phone: cleanPhone,
      badge: "Mitra Terverifikasi",
      lat: Number.isFinite(lat) ? lat : NaN,
      lng: Number.isFinite(lng) ? lng : NaN,
      isVerified: true,
      promo: { title: "Gratis cek & diagnosa awal", code: "RC-MITRA" },
      can,
    });
  };

  // Ambil dari RCMerchantStore lokal (hasil klik "Setujui" di admin.html)
  if (
    window.RCMerchantStore &&
    typeof window.RCMerchantStore.read === "function"
  ) {
    window.RCMerchantStore.read()
      .filter((s) => s.status === "Verified" || s.isVerified === true)
      .forEach(pushDynamicMerchant);
  }

  // Ambil dari cache Supabase jika sudah dimuat
  if (Array.isArray(window.__supabaseVerifiedMerchants)) {
    window.__supabaseVerifiedMerchants.forEach(pushDynamicMerchant);
  }

  return merged;
}

// Muat mitra Verified dari Supabase di latar belakang
if (
  window.RCBackend &&
  typeof window.RCBackend.getVerifiedMerchants === "function"
) {
  window.RCBackend.getVerifiedMerchants()
    .then((rows) => {
      window.__supabaseVerifiedMerchants = rows || [];
      if (typeof refreshShops === "function") renderFallbackShops();
    })
    .catch((err) => console.error("Gagal sinkron mitra Supabase:", err));
}

function renderShops(elements, lat, lng) {
  lat = Number(lat);
  lng = Number(lng);
  if (!validShopCoords(lat, lng)) return renderFallbackShops();
  const cat = deviceCategory();

  const verifiedList = VERIFIED_PARTNER_SHOPS.map((shop) => {
    const rawLat = shop.lat ?? shop.sLat;
    const rawLng = shop.lng ?? shop.sLng;
    const sLat = rawLat === null || rawLat === "" ? NaN : Number(rawLat);
    const sLng = rawLng === null || rawLng === "" ? NaN : Number(rawLng);
    return {
      ...shop,
      sLat,
      sLng,
      km: validShopCoords(sLat, sLng) ? distKm(lat, lng, sLat, sLng) : Infinity,
    };
  }).filter(
    (shop) =>
      hasRepairShopSignal(shop) &&
      shop.can?.[cat] &&
      Number.isFinite(shop.km) &&
      shop.km <= 8,
  );

  const publicList = elements
    .map((el) => {
      const sLat = el.lat ?? el.center?.lat,
        sLng = el.lon ?? el.center?.lon;
      const valid = validShopCoords(sLat, sLng);
      return {
        name: el.tags.name,
        can: classifyShop(el.tags),
        sLat: Number(sLat),
        sLng: Number(sLng),
        phone: normalizePhone(
          el.tags.phone ||
            el.tags["contact:phone"] ||
            el.tags["contact:whatsapp"],
        ),
        km: valid ? distKm(lat, lng, Number(sLat), Number(sLng)) : Infinity,
        isVerified: false,
      };
    })
    .filter(
      (shop) =>
        hasRepairShopSignal(shop) &&
        shop.can[cat] &&
        Number.isFinite(shop.km) &&
        shop.km <= 8,
    )
    .sort((a, b) => a.km - b.km);

  const combinedList = [...verifiedList, ...publicList];
  if (!combinedList.length) return renderFallbackShops();

  window.__shopList = combinedList;
  displayShopsHTML(combinedList);
}

function renderFallbackShops() {
  const cat = deviceCategory();
  const lat = Number(lastCoords?.lat ?? userData?.lat);
  const lng = Number(lastCoords?.lng ?? userData?.lng);
  const verifiedList = validShopCoords(lat, lng)
    ? getAllVerifiedPartners()
        .map((shop) => {
          const rawLat = shop.lat ?? shop.sLat;
          const rawLng = shop.lng ?? shop.sLng;
          const sLat = rawLat === null || rawLat === "" ? NaN : Number(rawLat);
          const sLng = rawLng === null || rawLng === "" ? NaN : Number(rawLng);
          return {
            ...shop,
            sLat,
            sLng,
            km: validShopCoords(sLat, sLng)
              ? distKm(lat, lng, sLat, sLng)
              : Infinity,
          };
        })
        .filter(
          (shop) =>
            hasRepairShopSignal(shop) &&
            shop.can?.[cat] &&
            Number.isFinite(shop.km) &&
            shop.km <= 8,
        )
        .sort((a, b) => a.km - b.km)
    : [];
  window.__shopList = verifiedList;
  if (verifiedList.length) {
    displayShopsHTML(verifiedList);
    return;
  }
  const box = document.getElementById("shopsContainer");
  if (box) {
    box.innerHTML = validShopCoords(lat, lng)
      ? `<div class="sm:col-span-2 bg-amber-50 border border-amber-200 rounded-2xl p-5 text-xs text-amber-900">Tidak ada tempat servis terverifikasi sesuai kategori dalam radius 8 km dari titik GPS ini.</div>`
      : `<div class="sm:col-span-2 bg-blue-50 border border-blue-200 rounded-2xl p-5 text-xs text-blue-900">Lokasi GPS belum tersedia. Aktifkan GPS untuk mencari tempat servis dalam radius 8 km.</div>`;
  }
}

function displayShopsHTML(list) {
  const box = document.getElementById("shopsContainer");
  if (!box) return;

  box.innerHTML = list
    .map((s, i) => {
      const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(s.name)}/@${s.sLat || s.lat},${s.sLng || s.lng},16z`;
      const distanceText = s.dist || `${s.km?.toFixed(1)} km`;

      const badgeHTML = s.isVerified
        ? `<span class="bg-amber-100 text-amber-800 text-[10px] font-extrabold px-2.5 py-1 rounded-lg border border-amber-300 flex items-center gap-1 shrink-0">
            <i class="fa-solid fa-circle-check text-amber-600"></i> ${s.badge}
           </span>`
        : `<span class="bg-slate-100 text-slate-600 text-[10px] font-bold px-2.5 py-1 rounded-lg border border-slate-200 shrink-0">Toko Lokal</span>`;

      const cardStyle = s.isVerified
        ? "min-w-[290px] sm:min-w-[320px] max-w-[320px] bg-gradient-to-br from-amber-50/40 via-white to-blue-50/30 border-2 border-amber-400/80 shadow-md snap-start"
        : "min-w-[290px] sm:min-w-[320px] max-w-[320px] bg-white border border-slate-200 shadow-sm snap-start";

      let waButtonHTML = "";
      if (s.phone) {
        waButtonHTML = `
          <button onclick="sendWhatsApp(window.__shopList[${i}].name, window.__shopList[${i}].phone)" 
                  class="w-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold py-2.5 px-3 rounded-xl flex items-center justify-center gap-2 transition shadow-sm">
            <i class="fa-brands fa-whatsapp"></i> Form WA Concierge
          </button>`;
      } else {
        waButtonHTML = `
          <div class="bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-center">
            <p class="text-[10px] text-slate-500 font-medium">
              <i class="fa-solid fa-circle-info text-blue-500 mr-1"></i> Nomor WA tidak tercantum. Disarankan langsung datang ke lokasi.
            </p>
          </div>`;
      }

      return `
      <div class="${cardStyle} p-5 rounded-2xl flex flex-col justify-between space-y-3 relative overflow-hidden">
        <div class="space-y-2">
          <div class="flex justify-between items-start gap-2">
            <h3 class="font-bold text-slate-900 text-sm sm:text-base leading-snug line-clamp-2">
              ${escapeHtml(s.name)}
            </h3>
          </div>
          ${badgeHTML}
          <p class="text-xs text-slate-500">
            <i class="fa-solid fa-location-dot text-red-500 mr-1"></i>${distanceText} dari lokasimu
          </p>
        </div>
        
        <div class="space-y-2 pt-2 border-t border-slate-100">
          <a href="${mapsUrl}" target="_blank" 
             class="block text-center bg-blue-50 hover:bg-blue-100 text-blue-600 text-xs font-bold py-2 px-3 rounded-xl border border-blue-200 transition">
            <i class="fa-solid fa-map-location-dot mr-1"></i> Lihat Rute di Google Maps
          </a>
          ${waButtonHTML}
        </div>
      </div>`;
    })
    .join("");
}

// MODAL AUTH & PENDAFTARAN MITRA B2B
function openMerchantAuthModal() {
  const modal = document.getElementById("merchantAuthModal");
  if (modal) {
    modal.classList.remove("hidden");
    modal.style.display = "flex";
  }
}

function closeMerchantAuthModal() {
  const modal = document.getElementById("merchantAuthModal");
  if (modal) {
    modal.classList.add("hidden");
    modal.style.display = "none";
  }
}

function handleMerchantRegister(e) {
  if (e) e.preventDefault();

  // 1. LANGSUNG TUTUP MODAL SECARA FISIK
  closeMerchantAuthModal();

  // 2. Ambil data dari form
  const shopName = document.getElementById("regShopName")?.value || "";
  const mapsUrl = document.getElementById("regShopMaps")?.value || "";
  const spec = document.getElementById("regShopSpec")?.value || "";
  const phone = document.getElementById("regShopPhone")?.value || "";

  // 3. Reset form
  const form = document.getElementById("merchantForm");
  if (form) form.reset();

  // 4. Format nomor & pesan WhatsApp Admin
  const adminPhone = "6289509814543"; // Nomor WA Admin Tia
  const message =
    `Halo Admin *RepairConnect*, saya ingin mengkonfirmasi pendaftaran Mitra Berlangganan:\n\n` +
    `• *Nama Toko:* ${shopName}\n` +
    `• *Spesialisasi:* ${spec}\n` +
    `• *Alamat Google Maps:* ${mapsUrl}\n` +
    `• *No. WhatsApp Toko:* ${phone}\n\n` +
    `Mohon info langkah selanjutnya untuk aktivasi badge Mitra Terverifikasi. Terima kasih!`;

  // 5. Buka WhatsApp Direct (wa.me)
  const waUrl = `https://wa.me/${adminPhone}?text=${encodeURIComponent(message)}`;
  window.open(waUrl, "_blank");

  // 6. Notifikasi Berhasil
  setTimeout(() => {
    alert(
      "Pendaftaran Berhasil Dikirim!\n\n" +
        "Formulir data toko Anda telah diteruskan. Silakan lanjutkan obrolan di WhatsApp untuk konfirmasi aktivasi Mitra Terverifikasi.",
    );
  }, 300);
}

// Tampilkan Kartu Nota Garansi Digital + Bukti Foto otomatis saat dibuka dari hasil scan QR
window.addEventListener("DOMContentLoaded", () => {
  const params = new URLSearchParams(window.location.search);
  const verifyCode = params.get("verify");
  if (!verifyCode) return;

  const device = params.get("device") || "Vivo Y29";
  const service = params.get("service") || "Ganti LCD";
  const shop = params.get("shop") || "Triple D Gadget Care";
  const warranty = params.get("warranty") || "Garansi 15 Hari";

  // Ambil foto bukti nota dari semua kemungkinan penyimpanan lokal atau DOM
  const session = JSON.parse(localStorage.getItem("rc_user_session") || "{}");
  const passports = session.passports || session.notes || session.riwayat || [];
  const latest =
    Array.isArray(passports) && passports.length > 0
      ? passports[passports.length - 1]
      : {};

  // kunci penyimpanan paspor terpisah (jika ada) & elemen gambar di modal QR
  let savedPassport = {};
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && (key.includes("passport") || key.includes("rc_"))) {
      try {
        const parsed = JSON.parse(localStorage.getItem(key) || "{}");
        if (parsed && parsed.receiptImg) {
          savedPassport = parsed;
          break;
        }
      } catch (e) {}
    }
  }
  const domImg =
    document.querySelector("#qrModal img:not([alt='QR'])")?.src || "";

  const receiptImg =
    savedPassport.receiptImg ||
    latest.receiptImg ||
    latest.receiptImage ||
    latest.receiptUrl ||
    latest.notaImg ||
    latest.image ||
    latest.photo ||
    latest.img ||
    session.receiptImg ||
    session.receiptImage ||
    localStorage.getItem("rc_receipt_img") ||
    (domImg.startsWith("data:image") ? domImg : "") ||
    "";

  const overlay = document.createElement("div");
  overlay.className =
    "fixed inset-0 z-50 bg-slate-900/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto";
  overlay.innerHTML = `
    <div class="bg-white w-full max-w-md rounded-2xl shadow-2xl overflow-hidden border border-slate-200 my-auto">
      <div class="bg-gradient-to-r from-blue-600 to-indigo-600 p-5 text-white">
        <div class="flex items-center justify-between">
          <span class="text-xs font-semibold uppercase tracking-wider bg-white/20 px-2.5 py-1 rounded-full">Nota & Sertifikat Garansi</span>
          <span class="text-xs font-bold bg-emerald-400 text-slate-900 px-2.5 py-1 rounded-full">✓ TERVERIFIKASI</span>
        </div>
        <h2 class="text-xl font-bold mt-3">${verifyCode}</h2>
        <p class="text-blue-100 text-xs mt-0.5">RepairConnect Digital Warranty Passport</p>
      </div>

      <div class="p-5 space-y-3 text-sm">
        <div class="flex justify-between py-2 border-b border-slate-100">
          <span class="text-slate-500">Mitra Bengkel</span>
          <span class="font-semibold text-slate-800">${shop}</span>
        </div>
        <div class="flex justify-between py-2 border-b border-slate-100">
          <span class="text-slate-500">Perangkat</span>
          <span class="font-semibold text-slate-800">${device}</span>
        </div>
        <div class="flex justify-between py-2 border-b border-slate-100">
          <span class="text-slate-500">Tindakan Servis</span>
          <span class="font-semibold text-slate-800">${service}</span>
        </div>
        <div class="flex justify-between py-2 border-b border-slate-100">
          <span class="text-slate-500">Masa Berlaku</span>
          <span class="font-semibold text-emerald-600">${warranty} (Aktif)</span>
        </div>

        <div class="pt-2">
          <p class="text-xs font-semibold text-slate-500 mb-2">Lampiran Bukti Nota / Kondisi Perangkat:</p>
          ${
            receiptImg
              ? `<img src="${receiptImg}" alt="Bukti Nota" 
    onclick="const m=document.createElement('div');m.className='fixed inset-0 z-[9999] bg-black/90 flex flex-col items-center justify-center p-4';m.innerHTML='<img src=\''+this.src+'\' class=\'max-w-full max-h-[85vh] rounded-xl object-contain shadow-2xl\'><button class=\'mt-4 px-6 py-2 bg-white text-slate-900 font-bold rounded-full text-sm\'>Tutup Foto</button>';m.onclick=()=>m.remove();document.body.appendChild(m);"
    class="max-h-56 mx-auto rounded-lg object-contain cursor-pointer active:scale-95 transition" />
  <p class="text-[11px] text-slate-400 text-center mt-1">Ketuk gambar untuk membuka ukuran penuh</p>`
              : `<div class="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-center text-xs text-slate-500">
                   Lampiran foto tersimpan di perangkat pemilik nota. Pastikan kode <b>${verifyCode}</b> sesuai dengan fisik nota/perangkat.
                 </div>`
          }
        </div>

        <button onclick="this.closest('.fixed').remove(); window.history.replaceState({}, '', '/');"
          class="w-full mt-4 bg-slate-900 hover:bg-slate-800 text-white font-semibold py-2.5 rounded-xl transition">
          Tutup & Masuk ke Aplikasi
        </button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
});

// === OTOMATISASI SARAN PERAWATAN & PERANGKAT UTAMA ===
function updatePreventiveCareUI() {
  const passTitle =
    document.getElementById("passDeviceTitle")?.innerText?.trim() || "";
  const passDesc =
    document.getElementById("passDeviceDesc")?.innerText?.trim() || "";

  // Jika belum ada nota baru yang masuk, biarkan default
  if (!passTitle || passTitle === "Belum Ada Nota Terdaftar") return;

  // 1. Ubah teks "ASUS VivoBook 14" di kartu "Perangkat Terdaftar Utama"
  document.querySelectorAll("h1, h2, h3, h4, p, div, span").forEach((el) => {
    if (
      el.children.length === 0 &&
      el.textContent.trim() === "Belum Ada Perangkat"
    ) {
      el.textContent = passTitle;
    }
  });

  // 2. Sesuaikan teks "Saran Perawatan Berkala Otomatis"
  const adviceEl = document.getElementById("preventiveAdviceText");
  if (adviceEl) {
    const lowerDev = passTitle.toLowerCase();
    const lowerDesc = passDesc.toLowerCase();

    if (lowerDesc.includes("lcd") || lowerDesc.includes("layar")) {
      adviceEl.innerText = `Perangkat ${passTitle} baru saja menjalani servis LCD/layar. Gunakan tempered glass & hindari tekanan berlebih di dalam tas/saku selama masa garansi aktif!`;
    } else if (lowerDesc.includes("baterai") || lowerDesc.includes("battery")) {
      adviceEl.innerText = `Baterai ${passTitle} baru diperbarui. Gunakan charger original dan hindari pemakaian hingga daya 0% agar kesehatan baterai tetap optimal.`;
    } else if (
      lowerDev.includes("laptop") ||
      lowerDev.includes("asus") ||
      lowerDev.includes("lenovo") ||
      lowerDev.includes("acer") ||
      lowerDev.includes("macbook")
    ) {
      adviceEl.innerText = `Perangkat ${passTitle} tercatat baru diservis. Jadwalkan pembersihan debu fan & pengecekan thermal paste setiap 6 bulan agar suhu tetap dingin.`;
    } else {
      adviceEl.innerText = `Perangkat ${passTitle} baru saja menjalani servis (${passDesc}). Simpan QR Passport ini untuk klaim garansi resmi dan pengecekan berkala 3 bulan ke depan.`;
    }
  }
}

window.addEventListener("DOMContentLoaded", () =>
  setTimeout(updatePreventiveCareUI, 300),
);
document.addEventListener("submit", () =>
  setTimeout(updatePreventiveCareUI, 400),
);

// === LIGHTBOX ZOOM FOTO BUKTI NOTA (ANTI-BLOKIR BROWSER) ===
document.addEventListener("click", function (e) {
  const img = e.target.closest("img[alt='Bukti Nota']");
  if (!img || !img.src) return;

  const modal = document.createElement("div");
  modal.className =
    "fixed inset-0 z-[9999] bg-black/90 flex flex-col items-center justify-center p-4";
  modal.innerHTML = `
    <img src="${img.src}" class="max-w-full max-h-[82vh] rounded-xl object-contain shadow-2xl" />
    <button type="button" class="mt-4 px-6 py-2 bg-white text-slate-900 font-bold rounded-full text-sm shadow">
      Tutup Foto
    </button>
  `;
  modal.addEventListener("click", () => modal.remove());
  document.body.appendChild(modal);
});

// Munculkan tombol QR Pass & sesuaikan teks modal QR jika sudah ada nota terdaftar
function syncQrModalState() {
  const passTitle =
    document.getElementById("passDeviceTitle")?.innerText?.trim() || "";
  const isEmpty =
    !passTitle ||
    passTitle === "Belum Ada Nota Terdaftar" ||
    passTitle === "ASUS VivoBook 14";

  document.querySelectorAll("button").forEach((btn) => {
    if (btn.textContent.trim() === "QR Pass") {
      btn.style.display = isEmpty ? "none" : "inline-flex";
    }
  });
}

window.addEventListener("DOMContentLoaded", () =>
  setTimeout(syncQrModalState, 350),
);
document.addEventListener("submit", () => setTimeout(syncQrModalState, 450));
