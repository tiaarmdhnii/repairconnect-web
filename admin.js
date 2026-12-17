(() => {
  const ADMIN_PIN = "rcadmin2026";
  const SESSION_KEY = "rc_admin_unlocked";
  const registrationParams = new URLSearchParams(location.search);
  const hasPendingRegistration = registrationParams.get("status") === "Pending";
  const submittedShopId = registrationParams.get("shopId");
  const $ = (id) => document.getElementById(id);

  let cachedShops = [];
  let cachedLoginLogs = [];
  let activeSectionId = "overview";
  let toastTimer;

  if (typeof window.fetchLoginLogsFromSupabase !== "function") {
    window.fetchLoginLogsFromSupabase = async function () {
      const sb = window.RCBackend?.sb || window.supabaseClient || null;
      if (!sb || typeof sb.from !== "function") return [];

      // Sesuaikan nama tabel log login bila berbeda (misalnya 'login_logs' atau 'user_login_logs')
      const { data, error } = await sb
        .from("login_logs")
        .select("*")
        .order("logged_in_at", { ascending: false });

      if (error) {
        console.warn("Gagal memuat log login dari Supabase:", error.message);
        return [];
      }

      return (Array.isArray(data) ? data : []).map((row) => ({
        user_name: row.user_name || row.full_name || row.name || "-",
        phone_number:
          row.phone_number || row.phone || row.whatsapp || row.wa || "-",
        logged_in_at:
          row.logged_in_at || row.created_at || row.login_at || Date.now(),
      }));
    };
  }

  const escapeHtml = (value) =>
    String(value ?? "").replace(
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

  const dateText = (value) => {
    const date = new Date(Number(value) || value || Date.now());
    return Number.isNaN(date.getTime())
      ? "-"
      : date.toLocaleString("id-ID", {
          dateStyle: "medium",
          timeStyle: "short",
        });
  };

  function showToast(message) {
    const toast = $("toast");
    toast.textContent = message;
    toast.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.add("hidden"), 3000);
  }

  function updateSyncBadge(isCloud) {
    const badge = $("syncStatus");
    if (!badge) return;
    badge.innerHTML = isCloud
      ? '<i class="fa-solid fa-cloud-check"></i> Tersinkron Supabase'
      : '<i class="fa-solid fa-circle-check"></i> Tersinkron lokal';
  }

  function categoryFor(specialization) {
    if (/keduanya|both/i.test(specialization))
      return { type: "both", can: { phone: true, laptop: true } };
    if (/smartphone|hp|phone|tablet|iphone/i.test(specialization))
      return { type: "phone", can: { phone: true, laptop: false } };
    if (/laptop|pc|komputer/i.test(specialization))
      return { type: "laptop", can: { phone: false, laptop: true } };
    return { type: "other", can: { phone: false, laptop: false } };
  }

  function normalizeSupabaseRow(row) {
    const spec = row.specialization || "";
    const cat = categoryFor(spec);
    return {
      ...row,
      id: String(row.id),
      name: String(row.name || "").trim(),
      city: row.city || "Semarang",
      province: row.province || "Jawa Tengah",
      address: row.address || "",
      mapsUrl: row.maps_url || row.mapsUrl || "",
      lat: row.lat ?? "",
      lng: row.lng ?? "",
      phone: String(row.phone || ""),
      specialization: spec,
      spec,
      type: cat.type,
      can: cat.can,
      status: row.status === "Verified" ? "Verified" : "Pending",
      isVerified: row.status === "Verified",
      source: "supabase",
      createdAt: row.created_at
        ? new Date(row.created_at).getTime()
        : Date.now(),
    };
  }

  async function fetchAllShops() {
    const localShops = window.RCMerchantStore ? RCMerchantStore.read() : [];
    if (
      !window.RCBackend ||
      typeof window.RCBackend.getAllMerchantsForAdmin !== "function"
    ) {
      updateSyncBadge(false);
      cachedShops = localShops;
      return cachedShops;
    }

    try {
      const rows = await window.RCBackend.getAllMerchantsForAdmin();
      const cloudShops = (Array.isArray(rows) ? rows : []).map(
        normalizeSupabaseRow,
      );
      const cloudPhones = new Set(
        cloudShops
          .map((s) => String(s.phone || "").replace(/\D/g, ""))
          .filter(Boolean),
      );

      // Gabungkan data cloud Supabase dengan data lokal non-duplikat
      const extraLocal = localShops.filter((s) => {
        const p = String(s.phone || "").replace(/\D/g, "");
        return !p || !cloudPhones.has(p);
      });

      cachedShops = [...cloudShops, ...extraLocal];
      updateSyncBadge(true);
      return cachedShops;
    } catch (err) {
      console.error("Gagal memuat data mitra dari Supabase:", err);
      updateSyncBadge(false);
      cachedShops = localShops;
      return cachedShops;
    }
  }

  function getShops() {
    return cachedShops;
  }

  async function unlockDashboard() {
    $("loginView").classList.add("hidden");
    $("dashboardView").classList.remove("hidden");
    await renderAll();

    const shops = getShops();
    const hasPending = shops.some((shop) => shop.status === "Pending");
    if (hasPendingRegistration || hasPending) {
      $("statusFilter").value = "Pending";
      renderMerchantRows(shops);
      switchAdminSection("merchants");
      $("merchants").scrollIntoView({ behavior: "smooth", block: "start" });
      if (submittedShopId) {
        const newShopRow = [...$("merchantRows").querySelectorAll("tr")].find(
          (row) =>
            [...row.querySelectorAll("button[data-id]")].some(
              (button) => button.dataset.id === submittedShopId,
            ),
        );
        setTimeout(
          () =>
            newShopRow?.scrollIntoView({ behavior: "smooth", block: "center" }),
          350,
        );
      }
      return;
    }

    const initialHashId = location.hash.replace(/^#/, "");
    if (initialHashId) {
      switchAdminSection(initialHashId, { scroll: true });
    } else {
      switchAdminSection("overview", { scroll: false });
    }
  }

  function renderStats(shops) {
    $("kpiTotal").textContent = shops.length;
    $("kpiVerified").textContent = shops.filter(
      (shop) => shop.status === "Verified",
    ).length;
    $("kpiPending").textContent = shops.filter(
      (shop) => shop.status === "Pending",
    ).length;
    $("kpiAreas").textContent = new Set(
      shops
        .map((shop) => `${shop.city}|${shop.province}`.toLowerCase())
        .filter(Boolean),
    ).size;
  }

  function renderCityFilter(shops) {
    const select = $("cityFilter");
    const selected = select.value;
    const cities = [
      ...new Set(shops.map((shop) => shop.city).filter(Boolean)),
    ].sort((a, b) => a.localeCompare(b, "id"));
    select.innerHTML =
      '<option value="">Semua kota / daerah</option>' +
      cities
        .map(
          (city) =>
            `<option value="${escapeHtml(city)}">${escapeHtml(city)}</option>`,
        )
        .join("");
    if (cities.includes(selected)) select.value = selected;
  }

  function filteredShops(shops) {
    const query = $("searchInput").value.trim().toLocaleLowerCase("id");
    const city = $("cityFilter").value;
    const status = $("statusFilter").value;
    return shops.filter((shop) => {
      const matchesName =
        !query || shop.name.toLocaleLowerCase("id").includes(query);
      return (
        matchesName &&
        (!city || shop.city === city) &&
        (!status || shop.status === status)
      );
    });
  }

  function renderMerchantRows(shops) {
    const results = filteredShops(shops);
    $("tableCount").textContent = `${results.length} dari ${shops.length}`;
    $("emptyMerchants").classList.toggle("hidden", results.length !== 0);
    $("merchantRows").innerHTML = results
      .map((shop) => {
        const verified = shop.status === "Verified";
        const area = [shop.city, shop.province].filter(Boolean).join(", ");
        const statusClass = verified
          ? "bg-emerald-50 text-emerald-800 border-emerald-200"
          : "bg-amber-50 text-amber-800 border-amber-200";
        const cloudBadge =
          shop.source === "supabase"
            ? '<span class="ml-1.5 inline-block rounded bg-blue-50 px-1.5 py-0.5 text-[9px] font-bold text-blue-700">Cloud</span>'
            : "";
        const contactText = [shop.email, shop.phone]
          .filter(Boolean)
          .join(" · ");
        return `<tr>
        <td class="px-3 py-3 align-top"><p class="font-bold text-slate-800">${escapeHtml(shop.name)}${cloudBadge}</p><p class="text-[10px] text-slate-500 mt-1">${escapeHtml(contactText || "Email & WA belum diisi")}</p></td>
        <td class="px-3 py-3 align-top text-slate-600">${escapeHtml(area || "-")}</td>
        <td class="px-3 py-3 align-top text-slate-600">${escapeHtml(shop.specialization || shop.spec || "-")}</td>
        <td class="px-3 py-3 align-top"><span class="inline-flex whitespace-nowrap border rounded-full px-2 py-1 text-[10px] font-bold ${statusClass}">${verified ? "Verified" : "Pending"}</span></td>
        <td class="px-3 py-3 align-top"><div class="flex flex-wrap gap-1.5">
          <button type="button" data-action="verify" data-id="${escapeHtml(shop.id)}" class="rounded-md px-2 py-1.5 text-[10px] font-bold ${verified ? "bg-slate-100 text-slate-400" : "bg-emerald-600 text-white hover:bg-emerald-700"}" ${verified ? "disabled" : ""}>${verified ? "Verified" : "Setujui"}</button>
          <button type="button" data-action="edit" data-id="${escapeHtml(shop.id)}" class="rounded-md px-2 py-1.5 text-[10px] font-bold border border-blue-200 text-blue-700 hover:bg-blue-50">Edit</button>
          <button type="button" data-action="delete" data-id="${escapeHtml(shop.id)}" class="rounded-md px-2 py-1.5 text-[10px] font-bold border border-rose-200 text-rose-700 hover:bg-rose-50">Hapus</button>
        </div></td>
      </tr>`;
      })
      .join("");
  }

  function collectPassportHistory() {
    const records = [];
    try {
      const requests = JSON.parse(
        localStorage.getItem("rc_passport_requests") || "[]",
      );
      if (Array.isArray(requests))
        records.push(
          ...requests.map((record) => ({
            ...record,
            kind: "Pengajuan toko",
            shopName: record.shopKey,
            createdAt: record.createdAt,
          })),
        );
    } catch (error) {}
    try {
      const history = JSON.parse(
        localStorage.getItem("rc_passport_history") || "[]",
      );
      if (Array.isArray(history))
        records.push(
          ...history.map((record) => ({
            ...record,
            kind: "QR Passport",
            shopName: record.shopName,
          })),
        );
    } catch (error) {}
    try {
      const legacy = JSON.parse(
        localStorage.getItem("repairConnectPassport") || "null",
      );
      if (
        legacy &&
        typeof legacy === "object" &&
        (legacy.deviceName || legacy.shopName)
      )
        records.push({
          ...legacy,
          id: legacy.id || legacy.code || "legacy-passport",
          kind: "Nota digital lama",
          shopName: legacy.shopName || legacy.shopKey,
          createdAt: legacy.createdAt || Date.now(),
        });
    } catch (error) {}

    const unique = new Map();
    records.forEach((record) => {
      const key =
        record.id ||
        record.code ||
        `${record.deviceName}|${record.shopName}|${record.createdAt}`;
      if (!unique.has(key)) unique.set(key, record);
    });
    return [...unique.values()].sort(
      (a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0),
    );
  }

  async function fetchCloudPassports() {
    if (!window.RCBackend?.sb) return [];
    try {
      const { data, error } = await window.RCBackend.sb
        .from("warranty_passes")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) {
        console.warn("Gagal memuat warranty_passes:", error.message);
        return [];
      }

      return (Array.isArray(data) ? data : []).map((row) => {
        const linkedMerchant = cachedShops.find(
          (s) => String(s.id) === String(row.merchant_id || ""),
        );
        const rawStatus = String(row.status || "active").toLowerCase();
        const normalizedStatus =
          rawStatus === "revoked" || rawStatus === "rejected"
            ? "rejected"
            : rawStatus === "pending"
              ? "pending"
              : "active";

        return {
          id: String(row.id || row.pass_code || row.code || Math.random()),
          code: row.pass_code || row.qr_code || row.code || "",
          deviceName:
            row.device_name ||
            row.device_model ||
            row.device ||
            "Perangkat Servis",
          shopName:
            row.merchant_name ||
            row.shop_name ||
            linkedMerchant?.name ||
            "Mitra Terverifikasi",
          detail:
            row.service_detail ||
            row.repair_detail ||
            row.issue_description ||
            row.detail ||
            (row.customer_name
              ? `Pelanggan: ${row.customer_name}`
              : "Garansi Digital QR"),
          warrantyDays: row.warranty_days || row.duration_days || null,
          status: normalizedStatus,
          kind: "QR Passport Cloud",
          createdAt: row.created_at
            ? new Date(row.created_at).getTime()
            : Date.now(),
        };
      });
    } catch (err) {
      console.warn("Error membaca warranty_passes:", err);
      return [];
    }
  }

  async function renderPassportRows() {
    const cloudRecords = await fetchCloudPassports();
    const localRecords = collectPassportHistory();

    const mergedMap = new Map();
    [...cloudRecords, ...localRecords].forEach((record) => {
      const key =
        record.code ||
        record.id ||
        `${record.deviceName}|${record.shopName}|${record.createdAt}`;
      if (!mergedMap.has(key)) mergedMap.set(key, record);
    });

    const records = [...mergedMap.values()].sort(
      (a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0),
    );

    $("passportCount").textContent = `${records.length} catatan`;
    $("passportRows").innerHTML = records.length
      ? records
          .map((record) => {
            const state =
              record.status === "verified" || record.status === "active"
                ? "Aktif / Terverifikasi"
                : record.status === "rejected"
                  ? "Ditolak"
                  : "Menunggu validasi";
            const stateClass =
              state === "Aktif / Terverifikasi"
                ? "text-emerald-700"
                : state === "Ditolak"
                  ? "text-rose-700"
                  : "text-amber-700";
            const cloudBadge =
              record.kind === "QR Passport Cloud"
                ? '<span class="ml-1.5 inline-block rounded bg-emerald-50 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700">Cloud</span>'
                : "";
            return `<article class="border border-slate-200 rounded-lg p-3 flex items-start justify-between gap-3"><div class="min-w-0"><p class="font-bold text-slate-800 truncate">${escapeHtml(record.deviceName || "Perangkat tidak dicatat")}${cloudBadge}</p><p class="text-[11px] text-slate-600 mt-1 truncate">${escapeHtml(record.shopName || "Nama toko tidak dicatat")} · ${escapeHtml(record.detail || "Detail servis tidak dicatat")}</p><p class="text-[10px] text-slate-400 mt-1">${escapeHtml(record.kind)} · ${escapeHtml(dateText(record.createdAt))}</p></div><div class="shrink-0 text-right"><p class="text-[10px] font-bold ${stateClass}">${state}</p><p class="text-[10px] text-slate-500 mt-1">${record.warrantyDays ? `${escapeHtml(record.warrantyDays)} hari garansi` : escapeHtml(record.code || "")}</p></div></article>`;
          })
          .join("")
      : '<p class="py-8 text-center text-xs text-slate-500">Belum ada riwayat nota digital tersimpan.</p>';
  }

  function normalizePersonKey(log) {
    const digitsOnly = String(log.phone_number || "").replace(/\D+/g, "");
    if (digitsOnly) return `phone:${digitsOnly}`;
    const cleanName = String(log.user_name || "")
      .trim()
      .toLowerCase();
    return cleanName ? `name:${cleanName}` : "";
  }

  function drawLoginLogRows(list) {
    const tbody = $("login-logs-tbody");
    if (!tbody) return;

    if (!list.length) {
      tbody.innerHTML =
        '<tr><td colspan="3" class="px-3 py-6 text-center text-zinc-500">Belum ada data log login yang cocok.</td></tr>';
      return;
    }

    tbody.innerHTML = list
      .map(
        (row) => `
      <tr class="hover:bg-[#faf9f5]">
        <td class="px-3 py-3 font-bold text-zinc-800">${escapeHtml(row.user_name || "-")}</td>
        <td class="px-3 py-3 font-mono-tech text-zinc-600">${escapeHtml(row.phone_number || "-")}</td>
        <td class="px-3 py-3 text-zinc-500">${escapeHtml(dateText(row.logged_in_at))}</td>
      </tr>`,
      )
      .join("");
  }

  function applyLoginLogFilter() {
    const q = ($("loginLogSearchInput")?.value || "")
      .trim()
      .toLocaleLowerCase("id");
    const filtered = !q
      ? cachedLoginLogs
      : cachedLoginLogs.filter((row) => {
          const nama = String(row.user_name || "").toLocaleLowerCase("id");
          const nomor = String(row.phone_number || "").toLocaleLowerCase("id");
          return nama.includes(q) || nomor.includes(q);
        });
    drawLoginLogRows(filtered);
  }

  async function renderLoginLogs() {
    const tbody = $("login-logs-tbody");
    const summaryEl = $("login-unique-summary");
    const uniqueBigEl = $("login-unique-count-big");
    const totalBigEl = $("login-total-sessions-big");
    const namesEl = $("login-unique-names");
    if (!tbody) return;

    const fetcher = window.fetchLoginLogsFromSupabase;
    if (typeof fetcher !== "function") {
      tbody.innerHTML =
        '<tr><td colspan="3" class="px-3 py-4 text-center text-rose-600">Fungsi fetchLoginLogsFromSupabase belum tersedia.</td></tr>';
      return;
    }

    const logs = await fetcher();
    const list = Array.isArray(logs) ? logs : [];
    cachedLoginLogs = list;

    const uniquePeople = new Map();
    list.forEach((log) => {
      const key = normalizePersonKey(log);
      const displayName = String(log.user_name || "").trim() || "Tanpa Nama";
      if (key && !uniquePeople.has(key)) {
        uniquePeople.set(key, displayName);
      }
    });

    if (summaryEl) {
      summaryEl.textContent = `${uniquePeople.size} orang (Total sesi: ${list.length})`;
    }
    if (uniqueBigEl) uniqueBigEl.textContent = String(uniquePeople.size);
    if (totalBigEl) totalBigEl.textContent = String(list.length);
    if (namesEl) {
      namesEl.textContent = uniquePeople.size
        ? [...uniquePeople.values()].join(", ")
        : "Belum ada pengguna";
    }

    applyLoginLogFilter();
  }

  async function renderAll() {
    const shops = await fetchAllShops();
    renderStats(shops);
    renderCityFilter(shops);
    renderMerchantRows(shops);
    await renderPassportRows();
    await renderLoginLogs();
  }

  function resetMerchantForm() {
    $("merchantForm").reset();
    $("merchantId").value = "";
    $("formTitle").textContent = "Tambah Mitra";
    $("merchantStatus").value = "Pending";
    $("cancelEditButton").classList.add("hidden");
  }

  function editMerchant(shop) {
    $("merchantId").value = shop.id;
    $("merchantName").value = shop.name || "";
    $("merchantCity").value = shop.city || "";
    $("merchantProvince").value = shop.province || "";
    $("merchantAddress").value = shop.address || "";
    $("merchantMaps").value = shop.mapsUrl || "";
    $("merchantLat").value = shop.lat ?? "";
    $("merchantLng").value = shop.lng ?? "";
    $("merchantPhone").value = shop.phone || "";
    const specialization = shop.specialization || shop.spec || "";
    const specSelect = $("merchantSpecialization");
    if (
      [...specSelect.options].some((option) => option.value === specialization)
    ) {
      specSelect.value = specialization;
    } else if (
      /keduanya|both/i.test(specialization) ||
      (/laptop/i.test(specialization) && /hp|smartphone/i.test(specialization))
    ) {
      specSelect.value = "Laptop & Smartphone (Keduanya)";
    } else if (/smartphone|hp|tablet/i.test(specialization)) {
      specSelect.value = "Smartphone / Tablet";
    } else if (/laptop|pc|komputer/i.test(specialization)) {
      specSelect.value = "Laptop / Notebook";
    } else {
      specSelect.value = "";
    }
    $("merchantStatus").value = shop.status;
    $("formTitle").textContent = "Edit Data Mitra";
    $("cancelEditButton").classList.remove("hidden");
    $("merchantFormPanel").scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }

  async function saveMerchant(event) {
    event.preventDefault();
    const rawPhone = $("merchantPhone").value.replace(/\D/g, "");
    const phone = window.RCBackend?.normalizePhone62
      ? window.RCBackend.normalizePhone62(rawPhone)
      : rawPhone;

    if (!/^628\d{7,12}$/.test(phone)) {
      showToast("Format WhatsApp harus 628 diikuti 7–12 angka.");
      $("merchantPhone").focus();
      return;
    }

    const specialization = $("merchantSpecialization").value;
    const category = categoryFor(specialization);
    const existing = getShops().find(
      (shop) => shop.id === $("merchantId").value,
    );

    const payload = {
      name: $("merchantName").value.trim(),
      email: existing?.email
        ? String(existing.email).trim().toLowerCase()
        : null,
      city: $("merchantCity").value.trim(),
      address: $("merchantAddress").value.trim(),
      maps_url: $("merchantMaps").value.trim(),
      lat: Number($("merchantLat").value) || null,
      lng: Number($("merchantLng").value) || null,
      phone,
      specialization,
      status: $("merchantStatus").value,
    };

    try {
      if (window.RCBackend?.sb) {
        if (existing && existing.source === "supabase") {
          const { error } = await window.RCBackend.sb
            .from("merchants")
            .update(payload)
            .eq("id", existing.id);
          if (error) throw error;
        } else {
          const { error } = await window.RCBackend.sb
            .from("merchants")
            .upsert(
              [{ ...payload, login_pin: existing?.login_pin || "rcadmin2026" }],
              { onConflict: "phone" },
            );
          if (error) throw error;
        }
      }

      if (window.RCMerchantStore) {
        RCMerchantStore.upsert({
          ...existing,
          ...payload,
          id: existing?.id || undefined,
          province: $("merchantProvince").value.trim(),
          mapsUrl: $("merchantMaps").value.trim(),
          spec: specialization,
          type: category.type,
          can: category.can,
          isVerified: payload.status === "Verified",
        });
      }

      resetMerchantForm();
      await renderAll();
      showToast("Data mitra tersimpan dan tersinkron ke Supabase.");
    } catch (error) {
      console.error("Gagal menyimpan mitra:", error);
      showToast("Gagal menyimpan ke Supabase: " + (error.message || "Error"));
    }
  }

  function distanceKm(lat1, lng1, lat2, lng2) {
    const toRad = (degrees) => (degrees * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const value =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return 6371 * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
  }

  function runRadiusTest(event) {
    event.preventDefault();
    const lat = Number($("testLat").value);
    const lng = Number($("testLng").value);
    const results = getShops()
      .filter(
        (shop) =>
          shop.status === "Verified" &&
          Number.isFinite(Number(shop.lat)) &&
          Number.isFinite(Number(shop.lng)),
      )
      .map((shop) => ({
        shop,
        km: distanceKm(lat, lng, Number(shop.lat), Number(shop.lng)),
      }))
      .filter((entry) => entry.km <= 8)
      .sort((a, b) => a.km - b.km);
    $("radiusResults").innerHTML = results.length
      ? `<p class="font-bold text-slate-700 mb-2">${results.length} mitra terverifikasi dalam radius 8 km</p>` +
        results
          .map(
            ({ shop, km }) =>
              `<div class="flex justify-between gap-3 border-t border-slate-100 py-2"><span class="font-semibold text-slate-700">${escapeHtml(shop.name)} <span class="font-normal text-slate-500">· ${escapeHtml(shop.city)}</span></span><span class="shrink-0 font-bold text-blue-700">${km.toFixed(2)} km</span></div>`,
          )
          .join("")
      : '<p class="rounded-lg bg-amber-50 border border-amber-200 p-3 text-amber-900">Tidak ada mitra Verified dalam radius 8 km dari titik uji.</p>';
  }

  async function parseMapsCoordinates() {
    const rawInput =
      $("merchantMaps").value.trim() || $("merchantAddress").value.trim();
    if (!rawInput) {
      return showToast(
        "Isi Link Google Maps, koordinat, atau Alamat Lengkap terlebih dahulu.",
      );
    }

    const match =
      rawInput.match(/@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/) ||
      rawInput.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/) ||
      rawInput.match(
        /[?&](?:q|query|destination|ll)=(-?\d+(?:\.\d+)?)[,%2C]+(-?\d+(?:\.\d+)?)/i,
      ) ||
      rawInput.match(/^\s*(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)\s*$/);

    if (match) {
      $("merchantLat").value = match[1];
      $("merchantLng").value = match[2];
      return showToast("Koordinat berhasil diambil.");
    }

    const btn = $("parseMapsButton");
    btn.disabled = true;
    btn.innerHTML =
      '<i class="fa-solid fa-spinner fa-spin mr-1"></i>Mencari...';

    try {
      const urlOnly = rawInput.match(/https?:\/\/\S+/i)?.[0] || rawInput;
      if (
        /^https?:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps)/i.test(urlOnly) &&
        window.RCBackend?.sb
      ) {
        const { data, error } = await window.RCBackend.sb.functions.invoke(
          "resolve-maps-url",
          {
            body: { url: urlOnly },
          },
        );
        if (!error && data?.lat && data?.lng) {
          $("merchantLat").value = data.lat;
          $("merchantLng").value = data.lng;
          return showToast(
            "Koordinat berhasil diekstrak dari link pendek Maps.",
          );
        }
      }

      const addressSource = !/^https?:\/\//i.test(rawInput)
        ? rawInput
        : $("merchantAddress").value.trim();
      const city = $("merchantCity").value.trim();

      if (addressSource || city) {
        const cleanedAddr = addressSource
          .replace(
            /\b(wilayah\s+sekitar|sekitar|dekat|depan|samping|belakang|seberang|area|kawasan)\b/gi,
            " ",
          )
          .replace(/\b(jln|jl)\.?\s*/gi, "Jalan ")
          .replace(/\s+/g, " ")
          .trim();

        const parts = cleanedAddr
          .split(",")
          .map((p) => p.trim())
          .filter((p) => p.length >= 3);

        const queries = [
          cleanedAddr && city ? `${cleanedAddr}, ${city}, Indonesia` : "",
          ...parts.map((p) =>
            city ? `${p}, ${city}, Indonesia` : `${p}, Indonesia`,
          ),
          city ? `${city}, Indonesia` : "",
        ].filter((v, i, arr) => Boolean(v) && arr.indexOf(v) === i);

        for (const q of queries) {
          try {
            const photonRes = await fetch(
              `https://photon.komoot.io/api/?limit=1&q=${encodeURIComponent(q)}`,
            );
            if (photonRes.ok) {
              const photonData = await photonRes.json();
              const coords = photonData?.features?.[0]?.geometry?.coordinates;
              if (Array.isArray(coords) && coords.length >= 2) {
                $("merchantLng").value = Number(coords[0]).toFixed(6);
                $("merchantLat").value = Number(coords[1]).toFixed(6);
                return showToast(
                  "Koordinat berhasil ditemukan dari alamat mitra.",
                );
              }
            }
          } catch (_) {}

          try {
            const nomRes = await fetch(
              `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`,
            );
            if (nomRes.ok) {
              const nomData = await nomRes.json();
              if (Array.isArray(nomData) && nomData.length > 0) {
                $("merchantLat").value = Number(nomData[0].lat).toFixed(6);
                $("merchantLng").value = Number(nomData[0].lon).toFixed(6);
                return showToast(
                  "Koordinat berhasil ditemukan dari alamat mitra.",
                );
              }
            }
          } catch (_) {}
        }
      }

      showToast(
        "Koordinat belum ditemukan. Tempel link panjang Google Maps atau angka lat, lng.",
      );
    } catch (err) {
      console.warn("Ekstraksi koordinat gagal:", err);
      showToast("Gagal membaca koordinat dari link.");
    } finally {
      btn.disabled = false;
      btn.innerHTML =
        '<i class="fa-solid fa-arrow-down-long mr-1"></i>Ambil dari link Maps';
    }
  }

  function useCurrentLocation() {
    if (!navigator.geolocation)
      return showToast("Browser ini tidak mendukung Geolocation.");
    $("currentLocationButton").disabled = true;
    $("currentLocationButton").innerHTML =
      '<i class="fa-solid fa-spinner fa-spin mr-1"></i>Mendeteksi';
    navigator.geolocation.getCurrentPosition(
      (position) => {
        $("merchantLat").value = position.coords.latitude;
        $("merchantLng").value = position.coords.longitude;
        $("currentLocationButton").disabled = false;
        $("currentLocationButton").innerHTML =
          '<i class="fa-solid fa-location-crosshairs mr-1"></i>Ambil koordinat saya';
        showToast("Koordinat perangkat berhasil diambil.");
      },
      (error) => {
        $("currentLocationButton").disabled = false;
        $("currentLocationButton").innerHTML =
          '<i class="fa-solid fa-location-crosshairs mr-1"></i>Ambil koordinat saya';
        showToast(error.message || "Izin lokasi tidak tersedia.");
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
    );
  }

  const toggleAdminPinBtn = $("toggleAdminPin");
  const adminPinInput = $("adminPin");

  if (toggleAdminPinBtn && adminPinInput) {
    toggleAdminPinBtn.addEventListener("click", () => {
      const isHidden = adminPinInput.type === "password";
      adminPinInput.type = isHidden ? "text" : "password";
      toggleAdminPinBtn.setAttribute(
        "aria-label",
        isHidden ? "Sembunyikan PIN" : "Tampilkan PIN",
      );
      toggleAdminPinBtn.innerHTML = isHidden
        ? '<i class="fa-solid fa-eye-slash text-sm"></i>'
        : '<i class="fa-solid fa-eye text-sm"></i>';
    });
  }

  $("loginForm").addEventListener("submit", (event) => {
    event.preventDefault();
    if ($("adminPin").value !== ADMIN_PIN) {
      $("loginError").textContent = "PIN tidak sesuai.";
      $("loginError").classList.remove("hidden");
      return;
    }
    sessionStorage.setItem(SESSION_KEY, "1");
    $("loginError").classList.add("hidden");
    unlockDashboard();
  });

  $("logoutButton").addEventListener("click", () => {
    sessionStorage.removeItem(SESSION_KEY);
    location.reload();
  });

  const mobileSidebar = $("mobileSidebar");
  const sidebarToggle = $("sidebarToggle");
  const adminNavLinks = [...document.querySelectorAll("[data-admin-nav]")];

  function setActiveNav(sectionId) {
    adminNavLinks.forEach((link) => {
      const active = link.hash === `#${sectionId}`;
      link.classList.toggle("bg-blue-50", active);
      link.classList.toggle("text-blue-800", active);
      link.classList.toggle("text-slate-600", !active);
      if (active) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    });
  }

  function closeMobileDrawer() {
    if (!mobileSidebar || !sidebarToggle) return;
    mobileSidebar.classList.add("hidden");
    sidebarToggle.setAttribute("aria-expanded", "false");
    sidebarToggle.setAttribute("aria-label", "Buka menu dashboard");
    sidebarToggle.title = "Buka menu dashboard";
    sidebarToggle.innerHTML = '<i class="fa-solid fa-bars"></i>';
  }

  function switchAdminSection(sectionId, { scroll = true } = {}) {
    const targetId = [
      "overview",
      "merchants",
      "radius",
      "passports",
      "login-logs",
    ].includes(sectionId)
      ? sectionId
      : "overview";
    activeSectionId = targetId;

    const isLogsTab = targetId === "login-logs";
    ["kpiSection", "merchants", "gpsAndPassportsGrid"].forEach((id) => {
      const el = $(id);
      if (el) el.classList.toggle("hidden", isLogsTab);
    });

    const logsSec = $("login-logs");
    if (logsSec) logsSec.classList.toggle("hidden", !isLogsTab);

    setActiveNav(targetId);

    if (isLogsTab) {
      renderLoginLogs();
      if (scroll) window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    if (scroll) {
      const targetEl = $(targetId);
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }
  }

  sidebarToggle.addEventListener("click", () => {
    const isOpen = mobileSidebar.classList.toggle("hidden") === false;
    sidebarToggle.setAttribute("aria-expanded", String(isOpen));
    sidebarToggle.setAttribute(
      "aria-label",
      isOpen ? "Tutup menu dashboard" : "Buka menu dashboard",
    );
    sidebarToggle.title = isOpen
      ? "Tutup menu dashboard"
      : "Buka menu dashboard";
    sidebarToggle.innerHTML = isOpen
      ? '<i class="fa-solid fa-xmark"></i>'
      : '<i class="fa-solid fa-bars"></i>';
  });

  adminNavLinks.forEach((link) =>
    link.addEventListener("click", (event) => {
      const targetId = link.hash.slice(1);
      if (targetId) {
        event.preventDefault();
        switchAdminSection(targetId, { scroll: true });
      }
      closeMobileDrawer();
    }),
  );

  $("backToDashboardFromLogsBtn")?.addEventListener("click", () => {
    switchAdminSection("overview", { scroll: true });
  });

  $("refreshLoginLogsBtn")?.addEventListener("click", async () => {
    await renderLoginLogs();
    showToast("Log login diperbarui.");
  });

  $("loginLogSearchInput")?.addEventListener("input", applyLoginLogFilter);

  const navObserver = new IntersectionObserver(
    (entries) => {
      if (activeSectionId === "login-logs") return;
      const visible = entries
        .filter((entry) => entry.isIntersecting)
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (visible[0]) {
        activeSectionId = visible[0].target.id;
        setActiveNav(visible[0].target.id);
      }
    },
    { rootMargin: "-18% 0px -68% 0px" },
  );
  ["overview", "merchants", "radius", "passports"].forEach((id) => {
    const section = $(id);
    if (section) navObserver.observe(section);
  });
  if (location.hash) setActiveNav(location.hash.slice(1));

  $("merchantForm").addEventListener("submit", saveMerchant);
  $("cancelEditButton").addEventListener("click", resetMerchantForm);
  $("radiusForm").addEventListener("submit", runRadiusTest);
  $("searchInput").addEventListener("input", () =>
    renderMerchantRows(getShops()),
  );
  ["cityFilter", "statusFilter"].forEach((id) =>
    $(id).addEventListener("change", () => renderMerchantRows(getShops())),
  );
  $("refreshButton").addEventListener("click", async () => {
    await renderAll();
    showToast("Data mitra berhasil disegarkan dari Supabase.");
  });
  $("parseMapsButton").addEventListener("click", parseMapsCoordinates);
  $("currentLocationButton").addEventListener("click", useCurrentLocation);

  $("merchantRows").addEventListener("click", async (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    const shop = getShops().find((entry) => entry.id === button.dataset.id);
    if (!shop) return;

    if (button.dataset.action === "edit") {
      editMerchant(shop);
      return;
    }

    if (button.dataset.action === "verify") {
      button.disabled = true;
      button.textContent = "Menyimpan...";
      try {
        if (window.RCBackend) {
          if (shop.source === "supabase") {
            await window.RCBackend.verifyMerchantByAdmin(shop.id, "Verified");
          } else {
            const cleanPhone = window.RCBackend.normalizePhone62
              ? window.RCBackend.normalizePhone62(shop.phone)
              : String(shop.phone || "").replace(/\D/g, "");
            const { data: existingCloud } = await window.RCBackend.sb
              .from("merchants")
              .select("id")
              .eq("phone", cleanPhone)
              .maybeSingle();

            if (existingCloud) {
              await window.RCBackend.verifyMerchantByAdmin(
                existingCloud.id,
                "Verified",
              );
            } else {
              await window.RCBackend.sb.from("merchants").insert([
                {
                  name: shop.name,
                  email: shop.email
                    ? String(shop.email).trim().toLowerCase()
                    : null,
                  address: shop.address || "",
                  city: shop.city || "Semarang",
                  lat: Number(shop.lat) || null,
                  lng: Number(shop.lng) || null,
                  phone: cleanPhone,
                  login_pin: shop.login_pin || "rcadmin2026",
                  specialization: shop.specialization || shop.spec || "",
                  status: "Verified",
                },
              ]);
            }
          }
        }

        if (window.RCMerchantStore) {
          RCMerchantStore.upsert({
            ...shop,
            status: "Verified",
            isVerified: true,
            badge: "Mitra Terverifikasi",
            verifiedAt: Date.now(),
          });
        }

        await renderAll();
        showToast(`${shop.name} berhasil diverifikasi & aktif di web.`);
      } catch (err) {
        console.error("Gagal verifikasi mitra:", err);
        button.disabled = false;
        button.textContent = "Setujui";
        showToast("Gagal verifikasi ke Supabase: " + (err.message || "Error"));
      }
      return;
    }

    if (
      button.dataset.action === "delete" &&
      confirm(`Hapus mitra ${shop.name}?`)
    ) {
      try {
        if (window.RCBackend?.deleteMerchantByAdmin) {
          await window.RCBackend.deleteMerchantByAdmin(shop.id);
        }
        if (window.RCMerchantStore) {
          RCMerchantStore.remove(shop.id);
        }
        await renderAll();
        showToast("Mitra dihapus dari database & daftar.");
      } catch (err) {
        console.error("Gagal menghapus mitra:", err);
        showToast("Gagal menghapus dari Supabase: " + (err.message || "Error"));
      }
    }
  });

  window.addEventListener("rc-passport-history-updated", renderPassportRows);

  window.renderLoginLogs = renderLoginLogs;
  window.switchAdminSection = switchAdminSection;

  if (sessionStorage.getItem(SESSION_KEY) === "1") unlockDashboard();
})();
