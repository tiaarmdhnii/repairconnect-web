// =====================================================================
// KONEKSI BACKEND SUPABASE (Alur Mitra: Daftar Email+WA+PIN -> Admin Verify -> Login & Reset PIN)
// =====================================================================
const SUPABASE_URL = "https://uawqcgqqteudwuknhxbq.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_aP3xQw0idt0iJXarVQREuA_pFrfVv7R";

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

window.RC_SUPABASE_URL = SUPABASE_URL;
window.RC_SUPABASE_ANON_KEY = SUPABASE_ANON_KEY;

// Normalisasi nomor HP/WA Indonesia ke format 628xxx
function normalizePhone62(raw) {
  let num = String(raw || "").replace(/\D/g, "");
  if (num.startsWith("0")) num = "62" + num.slice(1);
  if (num.startsWith("8")) num = "62" + num;
  return num;
}

window.RCBackend = {
  sb,
  normalizePhone62,

  // 1. Pendaftaran Mitra Baru (Status awal: Pending)
  async registerMerchant(payload) {
    const cleanPhone = normalizePhone62(payload.phone);
    const cleanEmail = String(payload.email || "")
      .trim()
      .toLowerCase();

    if (!cleanEmail || !cleanEmail.includes("@")) {
      throw new Error("Masukkan alamat email aktif yang valid.");
    }
    if (cleanPhone.length < 10) {
      throw new Error("Nomor WhatsApp tidak valid.");
    }
    if (!payload.loginPin || payload.loginPin.length < 4) {
      throw new Error("Buat PIN login minimal 4–6 angka.");
    }

    const { data, error } = await sb
      .from("merchants")
      .insert([
        {
          name: payload.name.trim(),
          email: cleanEmail,
          address: payload.address || "",
          city: payload.city || "Semarang",
          maps_url: payload.mapsUrl || null,
          lat: payload.lat || null,
          lng: payload.lng || null,
          phone: cleanPhone,
          login_pin: String(payload.loginPin).trim(),
          specialization: payload.specialization || "",
          status: "Pending",
        },
      ])
      .select()
      .single();

    if (error) {
      if (error.code === "23505") {
        throw new Error(
          "Email atau Nomor WhatsApp ini sudah terdaftar sebagai mitra.",
        );
      }
      throw error;
    }
    return data;
  },

  // 2. Login Mitra (Bisa pakai Email ATAU Nomor WA + PIN)
  async loginMerchant(rawIdentifier, pin) {
    const identifier = String(rawIdentifier || "").trim();
    if (!identifier) {
      throw new Error("Masukkan Email atau Nomor WhatsApp terdaftar.");
    }

    const isEmail = identifier.includes("@");
    let query = sb.from("merchants").select("*");

    if (isEmail) {
      query = query.ilike("email", identifier.toLowerCase());
    } else {
      const cleanPhone = normalizePhone62(identifier);
      query = query.eq("phone", cleanPhone);
    }

    const { data: rows, error } = await query.order("created_at", {
      ascending: false,
    });

    if (error) {
      throw new Error("Gagal memeriksa akun mitra: " + error.message);
    }

    const list = Array.isArray(rows) ? rows : [];
    const merchant =
      list.find((m) => m.status === "Verified") || list[0] || null;

    if (!merchant) {
      throw new Error(
        isEmail
          ? "Email belum terdaftar sebagai akun mitra."
          : "Nomor WhatsApp belum terdaftar sebagai mitra.",
      );
    }
    if (merchant.login_pin !== String(pin).trim()) {
      throw new Error("PIN login mitra salah.");
    }
    if (merchant.status !== "Verified") {
      throw new Error(
        "Akun toko Anda masih berstatus PENDING. Silakan tunggu verifikasi Admin RepairConnect via WhatsApp.",
      );
    }

    sessionStorage.setItem("rc_active_merchant", JSON.stringify(merchant));
    return merchant;
  },

  // 2b. Kirim Kode Verifikasi Reset PIN ke Email Mitra
  async sendMerchantResetOtp(rawEmail) {
    const cleanEmail = String(rawEmail || "")
      .trim()
      .toLowerCase();
    if (!cleanEmail || !cleanEmail.includes("@")) {
      throw new Error("Masukkan alamat email yang valid.");
    }

    const { data: merchant, error } = await sb
      .from("merchants")
      .select("id, name, email")
      .ilike("email", cleanEmail)
      .maybeSingle();

    if (error || !merchant) {
      throw new Error(
        "Email tersebut belum terdaftar pada akun mitra mana pun.",
      );
    }

    const { error: otpError } = await sb.auth.signInWithOtp({
      email: cleanEmail,
      options: { shouldCreateUser: true },
    });

    if (otpError) {
      throw new Error("Gagal mengirim kode ke email: " + otpError.message);
    }

    return merchant;
  },

  // 2c. Verifikasi Kode OTP Email & Simpan PIN Baru
  async resetMerchantPinWithOtp(rawEmail, otpCode, newPin) {
    const cleanEmail = String(rawEmail || "")
      .trim()
      .toLowerCase();
    const cleanOtp = String(otpCode || "").trim();
    const cleanNewPin = String(newPin || "").trim();

    if (cleanOtp.length < 6) {
      throw new Error("Masukkan 6 digit kode verifikasi dari email Anda.");
    }
    if (!/^\d{4,6}$/.test(cleanNewPin)) {
      throw new Error("PIN baru harus berupa 4–6 digit angka.");
    }

    const { error: verifyError } = await sb.auth.verifyOtp({
      email: cleanEmail,
      token: cleanOtp,
      type: "email",
    });

    if (verifyError) {
      throw new Error("Kode verifikasi salah atau sudah kedaluwarsa.");
    }

    const { error: updateError } = await sb
      .from("merchants")
      .update({ login_pin: cleanNewPin })
      .ilike("email", cleanEmail);

    // Bersihkan sesi auth sementara agar tidak bentrok dengan sesi pelanggan
    await sb.auth.signOut();

    if (updateError) {
      throw new Error("Gagal memperbarui PIN baru: " + updateError.message);
    }
  },

  getActiveMerchant() {
    try {
      return JSON.parse(sessionStorage.getItem("rc_active_merchant"));
    } catch {
      return null;
    }
  },

  logoutMerchant() {
    sessionStorage.removeItem("rc_active_merchant");
  },

  // 3. Fungsi Khusus Admin (Ambil Semua Mitra & Verifikasi Status)
  async getAllMerchantsForAdmin() {
    const { data, error } = await sb
      .from("merchants")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) throw error;
    return data || [];
  },

  async verifyMerchantByAdmin(merchantId, newStatus = "Verified") {
    const { error } = await sb
      .from("merchants")
      .update({ status: newStatus })
      .eq("id", merchantId);
    if (error) throw error;
  },

  async updateMerchantByAdmin(merchantId, updates) {
    const payload = { ...updates };
    if (payload.lat !== undefined) {
      payload.lat =
        payload.lat !== "" && payload.lat !== null ? Number(payload.lat) : null;
    }
    if (payload.lng !== undefined) {
      payload.lng =
        payload.lng !== "" && payload.lng !== null ? Number(payload.lng) : null;
    }
    const { error } = await sb
      .from("merchants")
      .update(payload)
      .eq("id", merchantId);
    if (error) throw error;
  },

  async deleteMerchantByAdmin(merchantId) {
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        String(merchantId || ""),
      );
    if (!isUuid) return;
    await sb.from("merchant_leads").delete().eq("merchant_id", merchantId);
    await sb.from("warranty_passes").delete().eq("merchant_id", merchantId);
    const { error } = await sb.from("merchants").delete().eq("id", merchantId);
    if (error) throw error;
  },

  // 4. Pelacakan Klik WA Pelanggan & Statistik Dashboard Mitra
  async getVerifiedMerchants() {
    const { data } = await sb
      .from("merchants")
      .select("*")
      .eq("status", "Verified");
    return data || [];
  },

  async recordWhatsAppClick({
    merchantId,
    customerName,
    customerPhone,
    deviceInfo,
    damageEstimate,
  }) {
    if (!merchantId) return;
    const cleanPhone = customerPhone ? normalizePhone62(customerPhone) : null;
    const baseRow = {
      merchant_id: merchantId,
      customer_name: customerName || "Calon Pelanggan Web",
      device_info: deviceInfo || "-",
      damage_estimate: damageEstimate || "-",
      status: "Klik WA",
    };

    const { error } = await sb
      .from("merchant_leads")
      .insert([{ ...baseRow, customer_phone: cleanPhone }]);

    if (error && /customer_phone/i.test(error.message || "")) {
      await sb.from("merchant_leads").insert([baseRow]);
    }
  },

  async getMerchantDashboardData(merchantId) {
    if (!merchantId) return { leads: [], warranties: [] };
    const [leadsRes, qrRes] = await Promise.all([
      sb
        .from("merchant_leads")
        .select("*")
        .eq("merchant_id", merchantId)
        .order("created_at", { ascending: false }),
      sb
        .from("warranty_passes")
        .select("*")
        .eq("merchant_id", merchantId)
        .order("created_at", { ascending: false }),
    ]);
    return { leads: leadsRes.data || [], warranties: qrRes.data || [] };
  },

  async confirmCustomerArrivalAndIssueQR(payload) {
    if (!payload || !payload.merchantId) {
      throw new Error("Sesi mitra tidak valid. Silakan login ulang.");
    }

    let customerPhone = null;
    if (payload.leadId) {
      const { data: leadRow } = await sb
        .from("merchant_leads")
        .select("*")
        .eq("id", payload.leadId)
        .maybeSingle();

      if (leadRow && leadRow.customer_phone) {
        customerPhone = leadRow.customer_phone;
      }

      await sb
        .from("merchant_leads")
        .update({ status: "Sudah Datang" })
        .eq("id", payload.leadId);
    }

    const randomCode =
      Math.random().toString(36).substring(2, 6).toUpperCase() +
      Date.now().toString(36).slice(-2).toUpperCase();
    const qrCodeId = `RC-QR-${randomCode}`;

    const baseRow = {
      merchant_id: payload.merchantId,
      qr_code_id: qrCodeId,
      customer_name: String(payload.customerName || "").trim(),
      device_model: String(payload.deviceModel || "").trim(),
      repair_detail: String(payload.repairDetail || "").trim(),
      warranty_months: Math.max(
        1,
        Math.round(Number(payload.warrantyMonths) || 1),
      ),
      total_cost: Number(payload.totalCost) || 0,
    };

    let { data, error } = await sb
      .from("warranty_passes")
      .insert([{ ...baseRow, customer_phone: customerPhone }])
      .select()
      .single();

    if (error && /customer_phone/i.test(error.message || "")) {
      const retry = await sb
        .from("warranty_passes")
        .insert([baseRow])
        .select()
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      throw new Error(
        error.message || "Gagal menerbitkan sertifikat garansi QR.",
      );
    }

    return data;
  },

  async updateWarrantyPass(passId, payload) {
    if (!passId) throw new Error("ID sertifikat garansi tidak ditemukan.");

    const updates = {
      customer_name: payload.customerName,
      device_model: payload.deviceModel,
      repair_detail: payload.repairDetail,
      warranty_months: Math.max(
        1,
        Math.round(Number(payload.warrantyMonths) || 1),
      ),
      total_cost: Number(payload.totalCost) || 0,
    };

    let query = sb.from("warranty_passes").update(updates).eq("id", passId);
    if (payload.merchantId) {
      query = query.eq("merchant_id", payload.merchantId);
    }

    const { data, error } = await query.select().single();
    if (error) {
      throw new Error(
        error.message ||
          "Gagal memperbarui sertifikat garansi (cek izin UPDATE di database).",
      );
    }
    return data;
  },

  async deleteWarrantyPass(passId, merchantId) {
    if (!passId) throw new Error("ID sertifikat garansi tidak ditemukan.");

    let query = sb.from("warranty_passes").delete().eq("id", passId);
    if (merchantId) {
      query = query.eq("merchant_id", merchantId);
    }

    const { error } = await query;
    if (error) {
      throw new Error(
        error.message ||
          "Gagal menghapus sertifikat garansi (cek izin DELETE di database).",
      );
    }
    return true;
  },

  // 5. Ambil Sertifikat Garansi QR untuk Dashboard Pelanggan & Scan QR
  async getCustomerWarrantyPasses({ phone, name }) {
    const cleanPhone = phone ? normalizePhone62(phone) : "";
    const cleanName = String(name || "").trim();
    if (!cleanPhone && !cleanName) return [];

    let rows = [];
    if (cleanPhone) {
      const resByPhone = await sb
        .from("warranty_passes")
        .select("*, merchants(name)")
        .eq("customer_phone", cleanPhone)
        .order("created_at", { ascending: false });
      if (!resByPhone.error && Array.isArray(resByPhone.data)) {
        rows = resByPhone.data;
      }
    }

    if (!rows.length && cleanName && cleanName.toLowerCase() !== "tamu") {
      const resByName = await sb
        .from("warranty_passes")
        .select("*, merchants(name)")
        .ilike("customer_name", cleanName)
        .order("created_at", { ascending: false });
      if (!resByName.error && Array.isArray(resByName.data)) {
        rows = resByName.data;
      }
    }

    return rows;
  },

  async getWarrantyPassByCode(qrCodeId) {
    const code = String(qrCodeId || "").trim();
    if (!code) return null;
    const { data, error } = await sb
      .from("warranty_passes")
      .select("*, merchants(name)")
      .eq("qr_code_id", code)
      .maybeSingle();
    if (error) return null;
    return data;
  },
};

// backend-client_2.js
const LOGIN_LOGS_CACHE_KEY = "repairconnect_login_logs_cache_v1";

function getSupabaseClient() {
  if (typeof sb !== "undefined" && sb?.from) return sb;
  if (window.supabaseClient) return window.supabaseClient;
  if (typeof supabase !== "undefined" && supabase?.from) return supabase;
  return null;
}

async function recordUserLogin({ userName, phoneNumber }) {
  const cleanName = String(userName || "").trim() || "Pengguna Tanpa Nama";
  const cleanPhone = String(phoneNumber || "").trim() || "-";
  const loggedInAt = new Date().toISOString();

  const payload = {
    user_name: cleanName,
    phone_number: cleanPhone,
    logged_in_at: loggedInAt,
  };

  // Simpan juga ke cache lokal sebagai cadangan
  const cached = JSON.parse(localStorage.getItem(LOGIN_LOGS_CACHE_KEY) || "[]");
  cached.unshift({
    id: crypto.randomUUID?.() || String(Date.now()),
    ...payload,
  });
  localStorage.setItem(
    LOGIN_LOGS_CACHE_KEY,
    JSON.stringify(cached.slice(0, 200)),
  );

  const client = getSupabaseClient();
  if (!client) {
    console.warn(
      "Supabase client belum ditemukan, log hanya tersimpan di cache lokal.",
    );
    return { ok: false, data: payload, offline: true };
  }

  const { data, error } = await client
    .from("login_logs")
    .insert([payload])
    .select()
    .single();

  if (error) {
    console.error("Gagal insert ke tabel login_logs:", error.message);
    return { ok: false, error, data: payload };
  }

  return { ok: true, data };
}

async function fetchLoginLogsFromSupabase() {
  const client = getSupabaseClient();

  if (client) {
    const { data, error } = await client
      .from("login_logs")
      .select("id, user_name, phone_number, logged_in_at")
      .order("logged_in_at", { ascending: false });

    if (!error && Array.isArray(data)) {
      localStorage.setItem(LOGIN_LOGS_CACHE_KEY, JSON.stringify(data));
      return data;
    }

    console.warn(
      "Gagal mengambil data login_logs dari Supabase:",
      error?.message,
    );
  }

  return JSON.parse(localStorage.getItem(LOGIN_LOGS_CACHE_KEY) || "[]");
}

window.recordUserLogin = recordUserLogin;
window.fetchLoginLogsFromSupabase = fetchLoginLogsFromSupabase;
