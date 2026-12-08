// =====================================================================
// KONEKSI BACKEND SUPABASE (Alur Mitra: Daftar WA+PIN -> Admin Verify -> Login)
// =====================================================================
const SUPABASE_URL = "https://uawqcgqqteudwuknhxbq.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_aP3xQw0idt0iJXarVQREuA_pFrfVv7R";

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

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
    if (cleanPhone.length < 10) throw new Error("Nomor WhatsApp tidak valid.");
    if (!payload.loginPin || payload.loginPin.length < 4) {
      throw new Error("Buat PIN login minimal 4–6 angka.");
    }

    const { data, error } = await sb
      .from("merchants")
      .insert([
        {
          name: payload.name.trim(),
          address: payload.address || "",
          city: payload.city || "Semarang",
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
      if (error.code === "23505")
        throw new Error("Nomor WhatsApp ini sudah terdaftar sebagai mitra.");
      throw error;
    }
    return data;
  },

  // 2. Login Mitra (Cek Nomor WA + PIN + Status Verified dari Admin)
  async loginMerchant(rawPhone, pin) {
    const cleanPhone = normalizePhone62(rawPhone);
    const { data: merchant, error } = await sb
      .from("merchants")
      .select("*")
      .eq("phone", cleanPhone)
      .single();

    if (error || !merchant) {
      throw new Error("Nomor WhatsApp belum terdaftar sebagai mitra.");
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
    deviceInfo,
    damageEstimate,
  }) {
    if (!merchantId) return;
    await sb.from("merchant_leads").insert([
      {
        merchant_id: merchantId,
        customer_name: customerName || "Calon Pelanggan Web",
        device_info: deviceInfo || "-",
        damage_estimate: damageEstimate || "-",
        status: "Klik WA",
      },
    ]);
  },

  async getMerchantDashboardData(merchantId) {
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
    if (payload.leadId) {
      await sb
        .from("merchant_leads")
        .update({ status: "Sudah Datang" })
        .eq("id", payload.leadId);
    }
    const qrCodeId = `RC-QR-${Date.now().toString(36).toUpperCase()}`;
    const { data, error } = await sb
      .from("warranty_passes")
      .insert([
        {
          qr_code_id: qrCodeId,
          merchant_id: payload.merchantId,
          customer_name: payload.customerName,
          device_model: payload.deviceModel,
          repair_detail: payload.repairDetail,
          warranty_months: Number(payload.warrantyMonths) || 1,
          total_cost: Number(payload.totalCost) || 0,
        },
      ])
      .select()
      .single();
    if (error) throw error;
    return data;
  },
};
