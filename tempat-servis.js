(function () {
  const MAX_RADIUS_KM = 8;
  const TOMTOM_API_KEY =
    window.RC_TOMTOM_API_KEY ||
    document.querySelector('meta[name="tomtom-api-key"]')?.content ||
    "";
  const qs = new URLSearchParams(window.location.search);
  let storedCat = null;
  try {
    storedCat = localStorage.getItem("rc_selected_cat");
  } catch (error) {
    console.warn("Tidak dapat membaca kategori perangkat tersimpan:", error);
  }

  let activeCat = ["laptop", "phone"].includes(qs.get("cat"))
    ? qs.get("cat")
    : storedCat === "laptop"
      ? "laptop"
      : "phone";

  let radiusKm = Math.min(
    MAX_RADIUS_KM,
    Math.max(1, parseInt(qs.get("radius"), 10) || MAX_RADIUS_KM),
  );
  let searchQ = "";
  let userLat = null;
  let userLng = null;
  let gpsSource = "none";
  let rawCandidates = [];
  let cachedCoordKey = "";
  let allShops = [];
  let map = null;
  let markerLayer = null;
  let loading = false;
  let loadSequence = 0;
  const pendingControllers = new Set();

  const $ = (id) => document.getElementById(id);

  try {
    Object.keys(localStorage).forEach((key) => {
      if (key.startsWith("rc_maps_v") || key.startsWith("rc_osm_raw_v")) {
        localStorage.removeItem(key);
      }
    });
  } catch {}

  function norm(value) {
    return String(value || "")
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function escapeHtml(value) {
    return String(value || "").replace(
      /[&<>"']/g,
      (char) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[char],
    );
  }

  function serviceBadgeLabel(can) {
    if (can?.laptop && can?.phone) return "Servis HP & Laptop";
    if (can?.laptop) return "Servis Laptop & Komputer";
    return "Servis HP & Tablet";
  }

  function classifyShop(name, tags = {}) {
    const raw = String(name || "").trim();
    const normalized = norm(raw);
    const normalizedTags = [
      tags.shop,
      tags.craft,
      tags.office,
      tags.osm_key,
      tags.osm_value,
      tags.amenity,
      tags.class,
      tags.type,
      tags.tomtom_categories,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase()
      .replace(/_/g, " ");

    // Tolak nama generik tanpa nama usaha asli
    if (
      !raw ||
      /^(service|servis|repair|toko|counter|konter|pusat|center|centre)?\s*(hp|handphone|phone|ponsel|laptop|komputer|computer|elektronik|electronics?|service center|center|centre)$/i.test(
        raw,
      )
    ) {
      return { laptop: false, phone: false };
    }

    // Blokir usaha di luar servis HP & Laptop, kantor IT, toko retail, dan konter pulsa
    const excluded =
      /\b(pt|cv|tbk|persero|accessory|accessories|aksesoris|asesoris|casing|tempered glass|anti gores|antigores|pulsa|kuota|voucher|perdana|warung|food|makan|ayam|nasi|resto|restoran|restaurant|cafe|kafe|kopi|kuliner|cokelat|chocolate|bakso|mie|soto|sate|seblak|catering|bakery|roti|mart|maart|minimarket|supermarket|swalayan|laser cutting|laser|gravir|acrylic|akrilik|reklame|advertising|percetakan|printing|printer|proyektor|projector|copyshop|photocopy|fotocopy|fotokopi|atk|sekolah|smk|sma|smp|sd|universitas|kampus|institut|akademi|bimbel|kursus|klinik gigi|klinik pratama|apotek|apotik|puskesmas|rumah sakit|bank|atm|masjid|gereja|hotel|kost|kos|notaris|travel|tour|ekspedisi|bengkel motor|bengkel mobil|auto|honda|yamaha|suzuki|toyota|daihatsu|velg|aki|radiator|knalpot|dinamo|las|kulkas|mesin cuci|pompa|genset|ac|tv|kipas|kompor|televisi|sound system|audio|lampu|listrik|telkomsel|grapari|indosat|smartfren|xl center|optik|kacamata|sepatu|jam tangan|kunci|jok|furniture|mebel|sofa|bangunan|material|wedding|dhl|makita|maktec|lakoni|niko|bosch|kurir|courier|cargo|logistik|laundry|barber|salon|warnet|game net|esport|kamera|camera|software|developer|dev|agency|konsultan|consultant|inovasi|rakit pc)\b/;
    if (excluded.test(normalized)) {
      return { laptop: false, phone: false };
    }

    const badTag =
      /\b(restaurant|fast food|cafe|food|bar|pub|convenience|supermarket|grocery|kiosk|hotel|motel|guest house|hospital|clinic|pharmacy|school|university|bank|atm|fuel|car|motorcycle|industrial|manufacturing|printing|copyshop|clothes|shoes|furniture|office)\b/;
    if (badTag.test(normalizedTags)) {
      return { laptop: false, phone: false };
    }

    const hybridGadget =
      /\b(gadget|icolor|ifixit|fixpoint|dokter gadget|klinik gadget|ssi pekunden)\b/;
    const laptopSignal =
      /\b(laptop|notebook|komputer|computer|comp|pc|macbook|imac|motherboard|maccare|dr mac|klinik apple)\b/;
    const phoneSignal =
      /\b(hp|phone|handphone|hand phone|ponsel|smartphone|iphone|ipad|tablet|android)\b/;
    const phoneBrand =
      /\b(samsung|oppo|vivo|xiaomi|realme|infinix|tecno|itel|honor|huawei|redmi|poco)\b/;
    const computerBrand =
      /\b(asus|rog|lenovo|acer|dell|msi|axioo|advan|zyrex)\b/;
    const genericCounter =
      /\b(cellular|celluler|seluler|selular|konter|counter|cell)\b/;
    const serviceSignal =
      /\b(service|servis|repair|perbaikan|reparasi|teknisi|spesialis|specialist|lcd|ic|motherboard|sparepart|spare part|service center|servicecentre|care|fix|clinic|klinik|dokter|center|centre|icolor|ifixit|fixpoint|ssi pekunden)\b/;

    const hasServiceWord = serviceSignal.test(normalized);
    const isComputerTag = /\b(computer repair)\b/.test(normalizedTags);
    const isPhoneTag = /\b(phone repair)\b/.test(normalizedTags);
    const isRepairTag =
      /\b(electronics repair|computer repair|phone repair|repair shop)\b/.test(
        normalizedTags,
      );

    // Wajib ada sinyal jasa servis di nama atau kategori repair resmi
    if (!hasServiceWord && !isRepairTag) {
      return { laptop: false, phone: false };
    }

    const isHybrid =
      hybridGadget.test(normalized) ||
      (!laptopSignal.test(normalized) &&
        !phoneSignal.test(normalized) &&
        /\belectronics repair\b/.test(normalizedTags));
    const canLaptop =
      isHybrid ||
      laptopSignal.test(normalized) ||
      computerBrand.test(normalized) ||
      isComputerTag;

    const canPhone =
      isHybrid ||
      phoneSignal.test(normalized) ||
      phoneBrand.test(normalized) ||
      (genericCounter.test(normalized) && hasServiceWord) ||
      isPhoneTag;

    return {
      laptop: Boolean(canLaptop),
      phone: Boolean(canPhone),
    };
  }

  function distKm(lat1, lon1, lat2, lon2) {
    const radians = Math.PI / 180;
    const dLat = (lat2 - lat1) * radians;
    const dLng = (lon2 - lon1) * radians;
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(lat1 * radians) *
        Math.cos(lat2 * radians) *
        Math.sin(dLng / 2) ** 2;
    return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function validCoords(lat, lng) {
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

  function initMap(lat, lng) {
    const mapEl = $("map");
    if (!mapEl || typeof L === "undefined") return;
    if (!map) {
      map = L.map(mapEl).setView([lat, lng], 14);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "&copy; OpenStreetMap",
      }).addTo(map);
      markerLayer = L.layerGroup().addTo(map);
    } else {
      map.setView([lat, lng], 14);
    }
  }

  async function fetchJson(url, options = {}, timeoutMs = 10000) {
    const controller = new AbortController();
    pendingControllers.add(controller);
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        ...options,
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      return await response.json();
    } finally {
      clearTimeout(timer);
      pendingControllers.delete(controller);
    }
  }

  function abortPendingRequests() {
    pendingControllers.forEach((controller) => controller.abort());
    pendingControllers.clear();
  }

  async function fetchTomTomShops(lat, lng, onBatch) {
    if (!TOMTOM_API_KEY) {
      return [];
    }

    const radiusM = MAX_RADIUS_KM * 1000;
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

        const data = await fetchJson(url, {}, 9000);
        return (data?.results || [])
          .filter((item) => item?.poi?.name && item?.position)
          .map((item) => ({
            name: String(item.poi.name).trim(),
            address: String(item.address?.freeformAddress || "").trim(),
            phone: String(item.poi.phone || "").trim(),
            sLat: Number(item.position.lat),
            sLng: Number(item.position.lon),
            tags: {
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

  // Jalankan Overpass satu mirror per waktu agar tidak terkena rate-limit 429
  async function runOverpassSequential(query) {
    const endpoints = [
      "https://overpass-api.de/api/interpreter",
      "https://overpass.kumi.systems/api/interpreter",
      "https://overpass.private.coffee/api/interpreter",
    ];
    for (const endpoint of endpoints) {
      try {
        const data = await fetchJson(
          endpoint,
          {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: `data=${encodeURIComponent(query)}`,
          },
          10000,
        );
        if (Array.isArray(data?.elements)) {
          return data.elements;
        }
      } catch (err) {
        if (err?.name === "AbortError") throw err;
      }
    }
    return [];
  }

  async function fetchOverpassShops(lat, lng, onBatch) {
    const radiusM = MAX_RADIUS_KM * 1000;
    const around = `around:${radiusM},${lat},${lng}`;

    // Tahap 1: Kueri tag repair terindeks
    const tagQuery = `[out:json][timeout:10];(
      nwr(${around})["craft"~"^(electronics_repair|computer_repair|phone_repair)$"];
      nwr(${around})["repair"~"^(yes|mobile_phone|computer|electronics)$"];
    );out center 300;`;
    const tagEls = await runOverpassSequential(tagQuery);
    if (tagEls.length && typeof onBatch === "function") {
      onBatch(tagEls.map(elementToShop));
    }

    // Tahap 2: Kueri nama tempat yang mengandung kata kunci servis/repair
    const nameQuery = `[out:json][timeout:12];(
      node(${around})["name"~"(service|servis|repair|reparasi|teknisi|klinik|dokter|care|fix|icolor|ifixit|ssi pekunden)",i];
      way(${around})["name"~"(service|servis|repair|reparasi|teknisi|klinik|dokter|care|fix|icolor|ifixit|ssi pekunden)",i];
    );out center 300;`;
    const nameEls = await runOverpassSequential(nameQuery);
    if (nameEls.length && typeof onBatch === "function") {
      onBatch(nameEls.map(elementToShop));
    }

    return [...tagEls, ...nameEls].map(elementToShop);
  }

  async function fetchSupabaseVerifiedShops() {
    const backend = window.RCBackend;
    if (!backend?.sb || typeof backend.sb.from !== "function") return [];

    const controller = new AbortController();
    pendingControllers.add(controller);
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
      const { data, error } = await backend.sb
        .from("merchants")
        .select("*")
        .eq("status", "Verified")
        .abortSignal(controller.signal);
      if (error) throw error;
      return Array.isArray(data) ? data : [];
    } finally {
      clearTimeout(timer);
      pendingControllers.delete(controller);
    }
  }

  function localVerifiedShops() {
    if (!window.RCMerchantStore?.read) return [];
    return window.RCMerchantStore.read().filter(
      (shop) =>
        (shop.status === "Verified" || shop.isVerified === true) &&
        !String(shop.id || "").startsWith("default-") &&
        shop.id !== "legacy-official-triple-d",
    );
  }

  function verifiedShopForMap(shop, lat, lng) {
    const rawLat = shop.lat ?? shop.sLat;
    const rawLng = shop.lng ?? shop.sLng;
    const sLat = rawLat === null || rawLat === "" ? NaN : Number(rawLat);
    const sLng = rawLng === null || rawLng === "" ? NaN : Number(rawLng);
    const km =
      validCoords(lat, lng) && validCoords(sLat, sLng)
        ? distKm(lat, lng, sLat, sLng)
        : Infinity;
    const specialization = String(shop.specialization || shop.spec || "");
    const type = String(shop.type || "").toLowerCase();
    const specPhone =
      /\b(smartphone|hp|phone|tablet|gadget|iphone|android|keduanya|both)\b/i.test(
        specialization,
      );
    const specLaptop =
      /\b(laptop|notebook|komputer|computer|pc|macbook|keduanya|both)\b/i.test(
        specialization,
      );
    const hasSpecCategory = specPhone || specLaptop;

    const can = {
      phone: hasSpecCategory
        ? specPhone && shop.can?.phone !== false
        : type === "phone" || type === "both" || shop.can?.phone === true,
      laptop: hasSpecCategory
        ? specLaptop && shop.can?.laptop !== false
        : type === "laptop" || type === "both" || shop.can?.laptop === true,
    };

    return {
      ...shop,
      name: String(shop.name || "")
        .replace(/\s*\(mitra terverifikasi.*?\)/i, "")
        .trim(),
      address:
        shop.address || [shop.city, shop.province].filter(Boolean).join(", "),
      phone: shop.phone || "",
      sLat,
      sLng,
      km,
      can,
      tags: {},
      isVerified: true,
    };
  }

  function bboxForRadius(lat, lng) {
    const latDelta = MAX_RADIUS_KM / 111.32;
    const lngDelta =
      MAX_RADIUS_KM /
      (111.32 * Math.max(0.01, Math.cos((lat * Math.PI) / 180)));
    return {
      minLon: (lng - lngDelta).toFixed(5),
      minLat: (lat - latDelta).toFixed(5),
      maxLon: (lng + lngDelta).toFixed(5),
      maxLat: (lat + latDelta).toFixed(5),
    };
  }

  function elementToShop(element) {
    const tags = element.tags || {};
    const lat = Number(element.lat ?? element.center?.lat);
    const lng = Number(element.lon ?? element.center?.lon);
    return {
      name: String(tags.name || "").trim(),
      address:
        tags.address ||
        [
          tags["addr:street"],
          tags["addr:suburb"] || tags["addr:village"],
          tags["addr:city"],
        ]
          .filter(Boolean)
          .join(", "),
      phone: tags.phone || tags["contact:phone"] || "",
      sLat: lat,
      sLng: lng,
      tags,
    };
  }

  // Jalankan pencarian Photon secara bertahap (maks 2 paralel) agar tidak terkena 429
  async function fetchPhotonShops(lat, lng, onBatch) {
    const box = bboxForRadius(lat, lng);
    const bboxStr = `${box.minLon},${box.minLat},${box.maxLon},${box.maxLat}`;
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

    const allResults = [];
    for (let i = 0; i < keywords.length; i += 2) {
      const pair = keywords.slice(i, i + 2);
      const settled = await Promise.allSettled(
        pair.map(async (word) => {
          const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(word)}&lat=${lat}&lon=${lng}&bbox=${bboxStr}&limit=40`;
          const data = await fetchJson(url, {}, 7000);
          return (data.features || []).map((feature) => {
            const props = feature.properties || {};
            return {
              name: String(props.name || "").trim(),
              address: [
                props.street,
                props.district || props.suburb,
                props.city,
              ]
                .filter(Boolean)
                .join(", "),
              phone: props.phone || "",
              sLat: Number(feature.geometry?.coordinates?.[1]),
              sLng: Number(feature.geometry?.coordinates?.[0]),
              tags: {
                osm_key: props.osm_key || "",
                osm_value: props.osm_value || "",
              },
            };
          });
        }),
      );
      const batch = settled.flatMap((r) =>
        r.status === "fulfilled" ? r.value : [],
      );
      if (batch.length) {
        allResults.push(...batch);
        if (typeof onBatch === "function") onBatch(batch);
      }
    }
    return allResults;
  }

  // Pencarian tambahan dari Nominatim OSM dalam kotak 8 km
  async function fetchNominatimShops(lat, lng, onBatch) {
    const box = bboxForRadius(lat, lng);
    const viewbox = `${box.minLon},${box.maxLat},${box.maxLon},${box.minLat}`;
    const queries = [
      "servis hp",
      "service hp",
      "servis laptop",
      "service laptop",
      "service iphone",
    ];
    const results = [];

    for (const q of queries) {
      try {
        const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(q)}&bounded=1&viewbox=${viewbox}&limit=30`;
        const rows = await fetchJson(url, {}, 7000);
        const mapped = (Array.isArray(rows) ? rows : []).map((row) => ({
          name: String(
            row.name || row.display_name?.split(",")[0] || "",
          ).trim(),
          address: String(row.display_name || "")
            .split(",")
            .slice(1, 4)
            .join(",")
            .trim(),
          phone: "",
          sLat: Number(row.lat),
          sLng: Number(row.lon),
          tags: {
            class: row.class || "",
            type: row.type || "",
          },
        }));
        if (mapped.length) {
          results.push(...mapped);
          if (typeof onBatch === "function") onBatch(mapped);
        }
      } catch (err) {
        if (err?.name === "AbortError") throw err;
      }
    }
    return results;
  }

  function filterNearbyShops(candidates, lat, lng, category) {
    if (!validCoords(lat, lng)) return [];
    const seen = new Set();
    return candidates
      .map((shop) => {
        const capability = shop.isVerified
          ? shop.can
          : classifyShop(shop.name, shop.tags);
        return {
          ...shop,
          can: capability,
          km: distKm(lat, lng, shop.sLat, shop.sLng),
        };
      })
      .filter((shop) => {
        if (
          !shop.name ||
          !validCoords(shop.sLat, shop.sLng) ||
          !Number.isFinite(shop.km) ||
          shop.km > MAX_RADIUS_KM
        ) {
          return false;
        }
        if (!shop.can?.[category]) return false;

        const key = norm(shop.name);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .sort((a, b) => {
        if (a.isVerified !== b.isVerified) return a.isVerified ? -1 : 1;
        return a.km - b.km;
      });
  }

  function updateCategoryButtons() {
    const laptop = $("catLaptop");
    const phone = $("catPhone");
    const active = "px-4 py-2 rounded-lg bg-blue-600 text-white shadow-sm";
    const inactive = "px-4 py-2 rounded-lg text-slate-600 hover:bg-slate-200";
    if (laptop) laptop.className = activeCat === "laptop" ? active : inactive;
    if (phone) phone.className = activeCat === "phone" ? active : inactive;
  }

  function mapsSearchUrl(shop) {
    if (shop.isVerified && shop.mapsUrl) return shop.mapsUrl;
    const query = [shop.name, shop.address].filter(Boolean).join(", ");
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
  }

  function renderUI() {
    const listEl = $("list");
    const countEl = $("countInfo");
    const locEl = $("locInfo");

    const catDescription =
      activeCat === "laptop"
        ? "Servis Laptop & Komputer (termasuk toko HP & Laptop)"
        : "Servis HP & Tablet (termasuk toko HP & Laptop)";

    if (locEl) {
      locEl.textContent =
        gpsSource === "live"
          ? `GPS aktif (${userLat.toFixed(4)}, ${userLng.toFixed(4)}) • Menampilkan ${catDescription} dalam radius maksimal ${MAX_RADIUS_KM} km.`
          : gpsSource === "saved"
            ? `Lokasi GPS tersimpan (${userLat.toFixed(4)}, ${userLng.toFixed(4)}) • Menampilkan ${catDescription} (maks. ${MAX_RADIUS_KM} km).`
            : `Aktifkan GPS untuk melihat tempat servis HP & Laptop dalam radius maksimal ${MAX_RADIUS_KM} km.`;
    }

    const query = norm(searchQ);
    const filtered = allShops
      .filter((shop) => shop.km <= radiusKm && shop.km <= MAX_RADIUS_KM)
      .filter((shop) => shop.can?.[activeCat])
      .filter(
        (shop) =>
          !query ||
          norm(shop.name).includes(query) ||
          norm(shop.address).includes(query),
      )
      .sort((a, b) => {
        if (a.isVerified !== b.isVerified) return a.isVerified ? -1 : 1;
        return a.km - b.km;
      });

    if (countEl) {
      countEl.textContent = loading
        ? `${filtered.length} tempat servis ditemukan (memuat tambahan dari peta...)`
        : `${filtered.length} tempat servis ditemukan`;
    }

    if (map && markerLayer) {
      markerLayer.clearLayers();
      if (userLat !== null && userLng !== null) {
        L.circleMarker([userLat, userLng], {
          radius: 8,
          fillColor: "#2563eb",
          color: "#ffffff",
          weight: 2,
          fillOpacity: 1,
        })
          .bindPopup("Lokasi GPS Anda")
          .addTo(markerLayer);
      }
      filtered.forEach((shop) => {
        const mapsUrl = mapsSearchUrl(shop);
        L.marker([shop.sLat, shop.sLng])
          .bindPopup(
            `<b>${escapeHtml(shop.name)}</b><br><span style="font-size:11px;color:#1d4ed8;font-weight:600">${escapeHtml(serviceBadgeLabel(shop.can))}</span><br><span style="font-size:11px;color:#475569">${escapeHtml(shop.address || "")}</span><br><span style="font-size:11px;color:#ea580c;font-weight:700">${shop.km.toFixed(1)} km</span> • <a href="${mapsUrl}" target="_blank" rel="noopener">Buka Maps</a>`,
          )
          .addTo(markerLayer);
      });
    }

    if (!listEl) return;
    if (!filtered.length) {
      if (loading && userLat !== null && userLng !== null) {
        if (countEl) countEl.textContent = "Memuat tempat servis terdekat...";
        listEl.innerHTML = `<div class="bg-white border border-slate-200 rounded-2xl p-6 text-center text-xs text-slate-500">Memuat tempat servis terdekat dalam radius ${MAX_RADIUS_KM} km...</div>`;
        return;
      }
      listEl.innerHTML = `<div class="bg-white border border-slate-200 rounded-2xl p-6 text-center text-xs text-slate-500">${
        userLat === null || userLng === null
          ? "Lokasi GPS belum tersedia. Klik 'Gunakan lokasi saya' untuk melihat tempat servis terdekat."
          : `Tidak ada tempat servis ditemukan dalam radius maksimal ${radiusKm} km dari titik GPS ini.`
      }</div>`;
      return;
    }

    listEl.innerHTML = filtered
      .map((shop) => {
        const mapsUrl = mapsSearchUrl(shop);
        const rawPhone = String(shop.phone || "").replace(/[^0-9]/g, "");
        const waPhone = rawPhone.startsWith("0")
          ? `62${rawPhone.slice(1)}`
          : rawPhone;
        const label = serviceBadgeLabel(shop.can);
        const isBoth = shop.can?.laptop && shop.can?.phone;
        const badgeClass = isBoth
          ? "text-indigo-700 bg-indigo-50 border-indigo-200"
          : "text-blue-700 bg-blue-50 border-blue-100";
        const verifiedBadge = shop.isVerified
          ? `<span class="inline-block text-[10px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md mr-1">Mitra Terverifikasi</span>`
          : "";
        const waSection = waPhone
          ? `<a href="https://wa.me/${encodeURIComponent(waPhone)}?text=${encodeURIComponent(`Halo ${shop.name}, saya ingin bertanya mengenai servis perangkat di toko Anda.`)}" target="_blank" rel="noopener" class="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition">Hubungi via WhatsApp</a>`
          : `<div class="w-full text-center py-1.5 px-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-500">Nomor WA belum tercantum di peta publik</div>`;

        return `<div class="bg-white border ${shop.isVerified ? "border-emerald-300" : "border-slate-200"} rounded-2xl p-4 shadow-sm hover:border-blue-300 transition">
          <h3 class="text-sm font-extrabold text-slate-800">${escapeHtml(shop.name)}</h3>
          <div class="mt-1.5 flex flex-wrap gap-1">${verifiedBadge}<span class="inline-block text-[10px] font-bold ${badgeClass} border px-2 py-0.5 rounded-md">${label}</span></div>
          <p class="text-[11px] font-bold text-orange-600 mt-2">📍 ${shop.km.toFixed(1)} km dari titik GPS kamu</p>
          <p class="text-xs text-slate-500 mt-1 line-clamp-2">${escapeHtml(shop.address || "Alamat tersedia di Google Maps")}</p>
          <div class="mt-3 flex flex-col gap-2">
            <a href="${mapsUrl}" target="_blank" rel="noopener" class="w-full text-center py-2 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition">Lihat Rute di Google Maps</a>
            ${waSection}
          </div>
        </div>`;
      })
      .join("");
  }

  async function loadData(forceReload = false) {
    if (userLat === null || userLng === null) {
      const savedGps = loadGps();
      if (savedGps) {
        userLat = savedGps.lat;
        userLng = savedGps.lng;
      } else {
        allShops = [];
        loading = false;
        renderUI();
        return;
      }
    }

    initMap(userLat, userLng);
    const coordKey = `${userLat.toFixed(3)}_${userLng.toFixed(3)}`;

    if (!forceReload && cachedCoordKey === coordKey && rawCandidates.length) {
      allShops = filterNearbyShops(rawCandidates, userLat, userLng, activeCat);
      renderUI();
      return;
    }

    const sequence = ++loadSequence;
    abortPendingRequests();
    cachedCoordKey = coordKey;
    loading = true;

    const initialVerified = localVerifiedShops().map((shop) =>
      verifiedShopForMap(shop, userLat, userLng),
    );
    rawCandidates = [...initialVerified];
    allShops = filterNearbyShops(rawCandidates, userLat, userLng, activeCat);
    renderUI();

    const appendBatch = (shops) => {
      if (sequence !== loadSequence || !Array.isArray(shops) || !shops.length) {
        return;
      }
      rawCandidates = [...rawCandidates, ...shops];
      allShops = filterNearbyShops(rawCandidates, userLat, userLng, activeCat);
      renderUI();
    };

    const providers = [
      fetchSupabaseVerifiedShops().then((shops) =>
        appendBatch(
          shops.map((shop) => verifiedShopForMap(shop, userLat, userLng)),
        ),
      ),
      fetchTomTomShops(userLat, userLng, appendBatch),
      fetchOverpassShops(userLat, userLng, appendBatch),
      fetchPhotonShops(userLat, userLng, appendBatch),
      fetchNominatimShops(userLat, userLng, appendBatch),
    ];

    await Promise.allSettled(providers);

    if (sequence !== loadSequence) return;
    loading = false;
    renderUI();
  }

  function loadGps() {
    for (const key of ["rc_user_gps", "rc_last_coords"]) {
      try {
        const value = JSON.parse(localStorage.getItem(key) || "null");
        if (value && validCoords(value.lat, value.lng)) {
          return { lat: Number(value.lat), lng: Number(value.lng) };
        }
      } catch {}
    }
    return null;
  }

  function detectGps(forceReload = false) {
    const savedGps = loadGps();
    if (savedGps) {
      userLat = savedGps.lat;
      userLng = savedGps.lng;
      gpsSource = "saved";
      loadData(forceReload);
    } else {
      userLat = null;
      userLng = null;
      gpsSource = "none";
      allShops = [];
      loading = false;
      renderUI();
    }

    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const nextLat = position.coords.latitude;
        const nextLng = position.coords.longitude;
        if (!validCoords(nextLat, nextLng)) return;
        try {
          const coords = JSON.stringify({ lat: nextLat, lng: nextLng });
          localStorage.setItem("rc_user_gps", coords);
          localStorage.setItem("rc_last_coords", coords);
        } catch {}

        const movedKm =
          userLat !== null && userLng !== null
            ? distKm(userLat, userLng, nextLat, nextLng)
            : Infinity;
        userLat = nextLat;
        userLng = nextLng;
        gpsSource = "live";

        // Jangan membatalkan request yang sedang berjalan jika jarak GPS baru < 100 meter
        if (!forceReload && movedKm < 0.1 && cachedCoordKey) {
          allShops = filterNearbyShops(
            rawCandidates,
            userLat,
            userLng,
            activeCat,
          );
          renderUI();
          return;
        }
        loadData(forceReload);
      },
      () => {},
      { enableHighAccuracy: true, timeout: 7000 },
    );
  }

  window.setCategory = function (category) {
    activeCat = category === "laptop" ? "laptop" : "phone";
    try {
      localStorage.setItem("rc_selected_cat", activeCat);
      const url = new URL(window.location.href);
      url.searchParams.set("cat", activeCat);
      window.history.replaceState({}, "", url.toString());
    } catch {}
    updateCategoryButtons();
    return loadData(false);
  };

  window.setRadius = function (value) {
    radiusKm = Math.min(
      MAX_RADIUS_KM,
      Math.max(1, parseInt(value, 10) || MAX_RADIUS_KM),
    );
    renderUI();
  };

  window.filterShops = function (value) {
    searchQ = typeof value === "string" ? value : $("q")?.value || "";
    renderUI();
  };
  window.resetAndRender = window.filterShops;
  window.refreshGps = () => detectGps(true);
  window.locateMe = () => detectGps(true);
  window.setCat = window.setCategory;

  document.addEventListener("DOMContentLoaded", () => {
    const radiusSelect = $("radiusSel");
    if (radiusSelect) radiusSelect.value = String(radiusKm);
    updateCategoryButtons();
    detectGps(false);
  });
})();
