// =====================================================================
// ALUR MITRA (EMAIL + WA + PIN):
// 1. Form Gabung Mitra (+ Email & PIN) -> Simpan ke Supabase (Status: Pending)
// 2. Pop-Up Login Mitra (Email/WA + PIN) -> Cek Verified -> Dashboard Mitra
// 3. Lupa PIN -> Kirim Kode OTP ke Email -> Verifikasi & Simpan PIN Baru
// =====================================================================
(function () {
  async function extractCoordsFromMapsOrAddress(
    mapsInput,
    cityFallback = "Semarang",
  ) {
    const text = String(mapsInput || "").trim();
    if (!text) return null;

    const atMatch = text.match(/@(-?\d+\.\d+),\s*(-?\d+\.\d+)/);
    if (atMatch) {
      return { lat: parseFloat(atMatch[1]), lng: parseFloat(atMatch[2]) };
    }
    const qMatch = text.match(/[?&](?:q|ll)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/);
    if (qMatch) {
      return { lat: parseFloat(qMatch[1]), lng: parseFloat(qMatch[2]) };
    }

    if (!text.startsWith("http")) {
      try {
        const query = encodeURIComponent(`${text}, ${cityFallback}, Indonesia`);
        const res = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${query}`,
        );
        const data = await res.json();
        if (Array.isArray(data) && data.length > 0) {
          return {
            lat: parseFloat(data[0].lat),
            lng: parseFloat(data[0].lon),
          };
        }
      } catch (err) {
        console.warn("Geocoding alamat gagal:", err);
      }
    }

    return null;
  }

  function setupMitraFlow() {
    // A. Tambahkan kolom Email & PIN Login ke form "Gabung Mitra RepairConnect"
    const partnerForm =
      document.getElementById("partnerRegForm") ||
      document.querySelector("#partnerModal form");

    if (partnerForm && !document.getElementById("regMitraPinInput")) {
      // Simpan referensi input bawaan sebelum menyisipkan kolom baru
      const originalInputs = Array.from(partnerForm.querySelectorAll("input"));
      const submitBtn = partnerForm.querySelector("button[type='submit']");

      const credentialsWrapper = document.createElement("div");
      credentialsWrapper.style.cssText =
        "margin-top: 12px; margin-bottom: 12px; display: grid; gap: 10px;";
      credentialsWrapper.innerHTML = `
        <div>
          <label style="display:block; font-size:12px; font-weight:700; color:#3f3f46; margin-bottom:5px;">
            Email Aktif Mitra (Untuk Login &amp; Reset PIN)
          </label>
          <input type="email" id="regMitraEmailInput" placeholder="Contoh: bengkel@gmail.com" required
            style="width:100%; padding:10px 12px; background:#faf9f5; border:1px solid #d4cfc2; border-radius:12px; font-size:13px; color:#18181b; box-sizing:border-box; outline:none;" />
        </div>
        <div>
          <label style="display:block; font-size:12px; font-weight:700; color:#3f3f46; margin-bottom:5px;">
            Buat PIN Login Mitra (6 Angka)
          </label>
          <input type="password" id="regMitraPinInput" maxlength="6" inputmode="numeric" pattern="[0-9]{4,6}" placeholder="Contoh: 123456" required
            style="width:100%; padding:10px 12px; background:#faf9f5; border:1px solid #d4cfc2; border-radius:12px; font-size:13px; color:#18181b; letter-spacing:0.15em; box-sizing:border-box; outline:none;" />
          <small style="display:block; margin-top:5px; color:#71717a; font-size:11px; line-height:1.4;">
            Email &amp; PIN ini dipakai untuk login ke Dashboard Mitra dan pemulihan akun jika lupa PIN.
          </small>
        </div>
      `;

      const infoBox = submitBtn ? submitBtn.previousElementSibling : null;
      if (infoBox && infoBox.tagName === "DIV") {
        partnerForm.insertBefore(credentialsWrapper, infoBox);
      } else if (submitBtn) {
        partnerForm.insertBefore(credentialsWrapper, submitBtn);
      } else {
        partnerForm.appendChild(credentialsWrapper);
      }

      const mapsField = originalInputs[4];
      const latField = originalInputs[5];
      const lngField = originalInputs[6];

      if (mapsField && latField && lngField) {
        mapsField.addEventListener("change", async () => {
          if (latField.value && lngField.value) return;
          const coords = await extractCoordsFromMapsOrAddress(
            mapsField.value,
            originalInputs[1]?.value || "Semarang",
          );
          if (coords) {
            latField.value = coords.lat;
            lngField.value = coords.lng;
          }
        });
      }

      partnerForm.addEventListener(
        "submit",
        async (e) => {
          if (!window.RCBackend) return;
          e.preventDefault();
          e.stopImmediatePropagation();

          const name = originalInputs[0]?.value?.trim();
          const city = originalInputs[1]?.value?.trim() || "Semarang";
          const address = originalInputs[3]?.value?.trim() || "";
          let lat =
            parseFloat(
              String(originalInputs[5]?.value || "").replace(",", "."),
            ) || null;
          let lng =
            parseFloat(
              String(originalInputs[6]?.value || "").replace(",", "."),
            ) || null;

          if (!lat || !lng) {
            const autoCoords = await extractCoordsFromMapsOrAddress(
              originalInputs[4]?.value || address,
              city,
            );
            if (autoCoords) {
              lat = autoCoords.lat;
              lng = autoCoords.lng;
            }
          }

          const spec = partnerForm.querySelector("select")?.value || "";
          const phone =
            partnerForm.querySelector("input[type='tel']")?.value ||
            originalInputs[originalInputs.length - 1]?.value;
          const email = document.getElementById("regMitraEmailInput").value;
          const pin = document.getElementById("regMitraPinInput").value;

          try {
            await window.RCBackend.registerMerchant({
              name,
              email,
              city,
              address,
              lat,
              lng,
              phone,
              specialization: spec,
              loginPin: pin,
            });

            const ADMIN_WA = "6281234567890";
            const waText = encodeURIComponent(
              `Halo Admin RepairConnect, saya telah mendaftarkan toko servis baru:\n\n` +
                `• Nama Toko: ${name}\n` +
                `• Email Mitra: ${email}\n` +
                `• Kota: ${city}\n` +
                `• No. WA Toko: ${phone}\n` +
                `• Spesialisasi: ${spec}\n\n` +
                `Mohon bantuannya untuk verifikasi akun mitra kami. Terima kasih.`,
            );

            alert(
              "Data pendaftaran berhasil tersimpan! Anda akan diarahkan ke WhatsApp Admin untuk konfirmasi verifikasi.",
            );
            partnerForm.reset();
            const partnerModal = document.getElementById("partnerModal");
            if (partnerModal) partnerModal.style.display = "none";

            window.open(`https://wa.me/${ADMIN_WA}?text=${waText}`, "_blank");
          } catch (err) {
            alert("Gagal mendaftar mitra: " + err.message);
          }
        },
        true,
      );
    }

    // B. Tautan "Login sebagai Mitra" di bawah pop-up Login Pelanggan
    const customerAuthModal = document.getElementById("authModal");
    if (!customerAuthModal) return;

    if (!document.getElementById("triggerMitraPopupBox")) {
      const modalContent =
        customerAuthModal.querySelector(
          ".modal-content, .auth-card, .modal-body",
        ) ||
        customerAuthModal.firstElementChild ||
        customerAuthModal;

      const triggerBox = document.createElement("div");
      triggerBox.id = "triggerMitraPopupBox";
      triggerBox.style.cssText =
        "margin-top: 16px; padding-top: 14px; border-top: 1px dashed #d4cfc2; text-align: center;";
      triggerBox.innerHTML = `
        <span style="font-size: 12px; color: #71717a;">Pemilik toko servis? </span>
        <button type="button" id="openMitraLoginPopupBtn"
          style="background: none; border: none; padding: 0; color: #134e4a; font-size: 12.5px; font-weight: 700; cursor: pointer; text-decoration: underline;">
          Login sebagai Mitra
        </button>
      `;
      modalContent.appendChild(triggerBox);
    }

    // C. Pop-Up Login Mitra (Email/WA + PIN) & Reset PIN via Email
    if (!document.getElementById("mitraLoginPopupModal")) {
      const mitraPopup = document.createElement("div");
      mitraPopup.id = "mitraLoginPopupModal";
      mitraPopup.style.cssText =
        "display: none; position: fixed; inset: 0; z-index: 10000; background: rgba(24, 24, 27, 0.55); backdrop-filter: blur(4px); align-items: center; justify-content: center; padding: 16px;";

      mitraPopup.innerHTML = `
        <div style="background: #ffffff; border: 1px solid #e5e2d9; width: 100%; max-width: 420px; border-radius: 24px; padding: 28px; box-shadow: 0 24px 48px -12px rgba(24, 24, 27, 0.25); position: relative;">
          <button type="button" id="closeMitraPopupBtn"
            style="position: absolute; top: 16px; right: 16px; width: 32px; height: 32px; border: 1px solid #e5e2d9; border-radius: 9999px; background: #faf9f5; color: #52525b; font-size: 16px; cursor: pointer; display: flex; align-items: center; justify-content: center;">
            &times;
          </button>

          <!-- MODE 1: LOGIN MITRA -->
          <div id="mitraLoginSection">
            <span style="display: inline-block; padding: 4px 10px; border-radius: 999px; background: #e6f2f1; color: #134e4a; font-size: 10px; font-weight: 700; letter-spacing: 0.06em;">
              PORTAL KHUSUS MITRA TOKO
            </span>
            <h3 style="margin: 10px 0 4px; font-size: 20px; font-weight: 800; color: #18181b;">Login Mitra Toko</h3>
            <p style="margin: 0 0 18px; font-size: 12.5px; color: #71717a; line-height: 1.5;">
              Masukkan Email atau Nomor WhatsApp Business serta PIN yang telah diverifikasi Admin RepairConnect.
            </p>

            <form id="popupMitraLoginForm">
              <div style="margin-bottom: 12px;">
                <label style="display: block; font-size: 12px; font-weight: 700; color: #3f3f46; margin-bottom: 5px;">
                  Email atau Nomor WhatsApp Terdaftar
                </label>
                <input type="text" id="popupMitraIdentifier" placeholder="bengkel@gmail.com atau +6281234567890" required
                  style="width: 100%; padding: 10px 12px; background: #faf9f5; border: 1px solid #d4cfc2; border-radius: 12px; font-size: 13.5px; color: #18181b; box-sizing: border-box;" />
              </div>

              <div style="margin-bottom: 8px;">
                <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 5px;">
                  <label style="font-size: 12px; font-weight: 700; color: #3f3f46;">
                    PIN Login Mitra
                  </label>
                  <button type="button" id="openResetPinViewBtn"
                    style="background: none; border: none; padding: 0; color: #c2592b; font-size: 11.5px; font-weight: 700; cursor: pointer;">
                    Lupa PIN? Reset via Email
                  </button>
                </div>
                <input type="password" id="popupMitraPin" maxlength="6" inputmode="numeric" placeholder="Masukkan 6 digit PIN" required
                  style="width: 100%; padding: 10px 12px; background: #faf9f5; border: 1px solid #d4cfc2; border-radius: 12px; font-size: 13.5px; color: #18181b; letter-spacing: 0.2em; box-sizing: border-box;" />
              </div>

              <p id="popupMitraError" style="display: none; color: #be123c; background: #fff1f2; border: 1px solid #fecdd3; border-radius: 10px; padding: 8px 10px; font-size: 12px; margin: 10px 0 12px; line-height: 1.4;"></p>

              <button type="submit" id="popupMitraSubmitBtn"
                style="width: 100%; margin-top: 8px; padding: 12px; border: none; border-radius: 12px; background: #134e4a; color: #ffffff; font-size: 13.5px; font-weight: 700; cursor: pointer;">
                Login ke Portal Mitra
              </button>
            </form>

            <div style="margin-top: 14px; text-align: center;">
              <button type="button" id="backToCustomerLoginBtn"
                style="background: none; border: none; color: #71717a; font-size: 12px; cursor: pointer; text-decoration: underline;">
                &larr; Kembali ke Login Pelanggan
              </button>
            </div>
          </div>

          <!-- MODE 2: RESET PIN VIA EMAIL -->
          <div id="mitraResetSection" style="display: none;">
            <span style="display: inline-block; padding: 4px 10px; border-radius: 999px; background: #fdf1eb; color: #9a441e; font-size: 10px; font-weight: 700; letter-spacing: 0.06em;">
              PEMULIHAN AKUN MITRA
            </span>
            <h3 style="margin: 10px 0 4px; font-size: 20px; font-weight: 800; color: #18181b;">Reset PIN via Email</h3>
            <p style="margin: 0 0 16px; font-size: 12.5px; color: #71717a; line-height: 1.5;">
              Masukkan email toko yang terdaftar. Kami akan mengirimkan 6 digit kode verifikasi untuk membuat PIN baru.
            </p>

            <div style="margin-bottom: 12px;">
              <label style="display: block; font-size: 12px; font-weight: 700; color: #3f3f46; margin-bottom: 5px;">
                Email Terdaftar Mitra
              </label>
              <div style="display: flex; gap: 8px;">
                <input type="email" id="resetMitraEmail" placeholder="bengkel@gmail.com"
                  style="flex: 1; padding: 10px 12px; background: #faf9f5; border: 1px solid #d4cfc2; border-radius: 12px; font-size: 13px; color: #18181b; box-sizing: border-box;" />
                <button type="button" id="sendResetOtpBtn"
                  style="padding: 10px 14px; border: none; border-radius: 12px; background: #c2592b; color: #ffffff; font-size: 12px; font-weight: 700; cursor: pointer; white-space: nowrap;">
                  Kirim Kode
                </button>
              </div>
            </div>

            <form id="confirmResetPinForm" style="display: none; margin-top: 14px; padding-top: 14px; border-top: 1px dashed #d4cfc2;">
              <div style="margin-bottom: 10px;">
                <label style="display: block; font-size: 12px; font-weight: 700; color: #3f3f46; margin-bottom: 5px;">
                  Kode Verifikasi dari Email (6 Digit)
                </label>
                <input type="text" id="resetMitraOtp" maxlength="8" inputmode="numeric" placeholder="Masukkan kode OTP email" required
                  style="width: 100%; padding: 10px 12px; background: #faf9f5; border: 1px solid #d4cfc2; border-radius: 12px; font-size: 13.5px; color: #18181b; letter-spacing: 0.2em; box-sizing: border-box;" />
              </div>

              <div style="margin-bottom: 12px;">
                <label style="display: block; font-size: 12px; font-weight: 700; color: #3f3f46; margin-bottom: 5px;">
                  Buat PIN Baru (6 Angka)
                </label>
                <input type="password" id="resetMitraNewPin" maxlength="6" inputmode="numeric" pattern="[0-9]{4,6}" placeholder="Contoh: 654321" required
                  style="width: 100%; padding: 10px 12px; background: #faf9f5; border: 1px solid #d4cfc2; border-radius: 12px; font-size: 13.5px; color: #18181b; letter-spacing: 0.2em; box-sizing: border-box;" />
              </div>

              <button type="submit" id="confirmResetPinBtn"
                style="width: 100%; padding: 11px; border: none; border-radius: 12px; background: #134e4a; color: #ffffff; font-size: 13px; font-weight: 700; cursor: pointer;">
                Simpan PIN Baru
              </button>
            </form>

            <p id="resetMitraStatus" style="display: none; font-size: 12px; margin: 10px 0 0; padding: 8px 10px; border-radius: 10px; line-height: 1.4;"></p>

            <div style="margin-top: 14px; text-align: center;">
              <button type="button" id="backToMitraLoginBtn"
                style="background: none; border: none; color: #71717a; font-size: 12px; cursor: pointer; text-decoration: underline;">
                &larr; Kembali ke Login Mitra
              </button>
            </div>
          </div>
        </div>
      `;
      document.body.appendChild(mitraPopup);
    }

    const mitraPopupModal = document.getElementById("mitraLoginPopupModal");
    const loginSection = document.getElementById("mitraLoginSection");
    const resetSection = document.getElementById("mitraResetSection");

    document
      .getElementById("openMitraLoginPopupBtn")
      .addEventListener("click", () => {
        customerAuthModal.style.display = "none";
        customerAuthModal.classList.remove("active", "open", "show");
        loginSection.style.display = "block";
        resetSection.style.display = "none";
        mitraPopupModal.style.display = "flex";
        document.getElementById("popupMitraIdentifier").focus();
      });

    document
      .getElementById("closeMitraPopupBtn")
      .addEventListener("click", () => {
        mitraPopupModal.style.display = "none";
      });

    document
      .getElementById("backToCustomerLoginBtn")
      .addEventListener("click", () => {
        mitraPopupModal.style.display = "none";
        customerAuthModal.style.display = "flex";
      });

    // Beralih ke tampilan Reset PIN via Email
    document
      .getElementById("openResetPinViewBtn")
      .addEventListener("click", () => {
        const typedVal = document
          .getElementById("popupMitraIdentifier")
          .value.trim();
        if (typedVal.includes("@")) {
          document.getElementById("resetMitraEmail").value = typedVal;
        }
        document.getElementById("resetMitraStatus").style.display = "none";
        loginSection.style.display = "none";
        resetSection.style.display = "block";
        document.getElementById("resetMitraEmail").focus();
      });

    document
      .getElementById("backToMitraLoginBtn")
      .addEventListener("click", () => {
        resetSection.style.display = "none";
        loginSection.style.display = "block";
      });

    // Kirim Kode OTP ke Email
    document
      .getElementById("sendResetOtpBtn")
      .addEventListener("click", async () => {
        const email = document.getElementById("resetMitraEmail").value;
        const btn = document.getElementById("sendResetOtpBtn");
        const statusEl = document.getElementById("resetMitraStatus");

        statusEl.style.display = "none";
        btn.disabled = true;
        btn.textContent = "Mengirim...";

        try {
          if (!window.RCBackend)
            throw new Error("Koneksi backend Supabase belum dimuat.");
          await window.RCBackend.sendMerchantResetOtp(email);

          statusEl.style.cssText =
            "display: block; color: #065f46; background: #ecfdf5; border: 1px solid #a7f3d0; font-size: 12px; margin: 10px 0 0; padding: 8px 10px; border-radius: 10px; line-height: 1.4;";
          statusEl.textContent =
            "Kode verifikasi terkirim! Cek kotak masuk atau folder Spam email Anda.";
          document.getElementById("confirmResetPinForm").style.display =
            "block";
        } catch (err) {
          statusEl.style.cssText =
            "display: block; color: #be123c; background: #fff1f2; border: 1px solid #fecdd3; font-size: 12px; margin: 10px 0 0; padding: 8px 10px; border-radius: 10px; line-height: 1.4;";
          statusEl.textContent = err.message;
        } finally {
          btn.disabled = false;
          btn.textContent = "Kirim Kode";
        }
      });

    // Verifikasi Kode OTP & Simpan PIN Baru
    document
      .getElementById("confirmResetPinForm")
      .addEventListener("submit", async (e) => {
        e.preventDefault();
        const email = document.getElementById("resetMitraEmail").value;
        const otp = document.getElementById("resetMitraOtp").value;
        const newPin = document.getElementById("resetMitraNewPin").value;
        const btn = document.getElementById("confirmResetPinBtn");
        const statusEl = document.getElementById("resetMitraStatus");

        btn.disabled = true;
        btn.textContent = "Menyimpan PIN...";

        try {
          await window.RCBackend.resetMerchantPinWithOtp(email, otp, newPin);
          alert(
            "PIN baru berhasil disimpan! Silakan login menggunakan PIN baru Anda.",
          );
          document.getElementById("confirmResetPinForm").reset();
          document.getElementById("popupMitraIdentifier").value = email;
          document.getElementById("popupMitraPin").value = "";
          resetSection.style.display = "none";
          loginSection.style.display = "block";
        } catch (err) {
          statusEl.style.cssText =
            "display: block; color: #be123c; background: #fff1f2; border: 1px solid #fecdd3; font-size: 12px; margin: 10px 0 0; padding: 8px 10px; border-radius: 10px; line-height: 1.4;";
          statusEl.textContent = err.message;
        } finally {
          btn.disabled = false;
          btn.textContent = "Simpan PIN Baru";
        }
      });

    // Submit Login Mitra (Email atau Nomor WA + PIN)
    document
      .getElementById("popupMitraLoginForm")
      .addEventListener("submit", async (e) => {
        e.preventDefault();
        const identifier = document.getElementById(
          "popupMitraIdentifier",
        ).value;
        const pin = document.getElementById("popupMitraPin").value;
        const errEl = document.getElementById("popupMitraError");
        const btn = document.getElementById("popupMitraSubmitBtn");

        errEl.style.display = "none";
        btn.disabled = true;
        btn.textContent = "Memeriksa Status Verifikasi...";

        try {
          if (!window.RCBackend)
            throw new Error("Koneksi backend Supabase belum dimuat.");
          await window.RCBackend.loginMerchant(identifier, pin);
          window.location.href = "mitra-dashboard.html";
        } catch (err) {
          errEl.textContent = err.message;
          errEl.style.display = "block";
          btn.disabled = false;
          btn.textContent = "Login ke Portal Mitra";
        }
      });
  }

  window.addEventListener("DOMContentLoaded", setupMitraFlow);
})();
