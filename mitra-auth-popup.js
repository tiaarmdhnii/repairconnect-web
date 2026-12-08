// =====================================================================
// ALUR MITRA TANPA EMAIL:
// 1. Form Gabung Mitra (+ PIN) -> Simpan ke Supabase (Status: Pending)
// 2. Pop-Up Login Mitra (Nomor WA + PIN) -> Cek Verified -> Dashboard Mitra
// =====================================================================
(function () {
  // Ekstrak Latitude & Longitude otomatis dari Link Google Maps atau Alamat Teks
  async function extractCoordsFromMapsOrAddress(
    mapsInput,
    cityFallback = "Semarang",
  ) {
    const text = String(mapsInput || "").trim();
    if (!text) return null;

    // 1. Cek pola koordinat langsung di URL Google Maps (@lat,lng atau ?q=lat,lng)
    const atMatch = text.match(/@(-?\d+\.\d+),\s*(-?\d+\.\d+)/);
    if (atMatch) {
      return { lat: parseFloat(atMatch[1]), lng: parseFloat(atMatch[2]) };
    }
    const qMatch = text.match(/[?&](?:q|ll)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/);
    if (qMatch) {
      return { lat: parseFloat(qMatch[1]), lng: parseFloat(qMatch[2]) };
    }

    // 2. Jika berupa teks alamat (bukan link pendek goo.gl), cari via OpenStreetMap Nominatim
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
    // A. Tambahkan kolom PIN Login ke form "Gabung Mitra RepairConnect"
    const partnerForm =
      document.getElementById("partnerRegForm") ||
      document.querySelector("#partnerModal form");

    if (partnerForm && !document.getElementById("regMitraPinInput")) {
      const submitBtn = partnerForm.querySelector("button[type='submit']");
      const pinWrapper = document.createElement("div");
      pinWrapper.style.cssText = "margin-top: 12px; margin-bottom: 12px;";
      pinWrapper.innerHTML = `
        <label style="display:block; font-size:12.5px; font-weight:700; color:#334155; margin-bottom:4px;">
          Buat PIN Login Mitra (6 Angka)
        </label>
        <input type="password" id="regMitraPinInput" maxlength="6" inputmode="numeric" pattern="[0-9]{4,6}" placeholder="Contoh: 123456" required
          style="width:100%; padding:10px 12px; border:1px solid #cbd5e1; border-radius:10px; font-size:14px; box-sizing:border-box;" />
        <small style="display:block; margin-top:4px; color:#64748b; font-size:11.5px;">
          PIN ini dipakai login ke Dashboard Mitra setelah diverifikasi Admin via WhatsApp.
        </small>
      `;

      // Sisipkan tepat sebelum kotak peringatan kuning atau tombol Kirim Form
      const infoBox = submitBtn ? submitBtn.previousElementSibling : null;
      if (infoBox && infoBox.tagName === "DIV") {
        partnerForm.insertBefore(pinWrapper, infoBox);
      } else if (submitBtn) {
        partnerForm.insertBefore(pinWrapper, submitBtn);
      } else {
        partnerForm.appendChild(pinWrapper);
      }

      // Auto-isi Latitude & Longitude saat kolom Link/Alamat Google Maps selesai diisi
      const formInputs = partnerForm.querySelectorAll("input");
      const mapsField = formInputs[4];
      const latField = formInputs[5];
      const lngField = formInputs[6];

      if (mapsField && latField && lngField) {
        mapsField.addEventListener("change", async () => {
          if (latField.value && lngField.value) return;
          const coords = await extractCoordsFromMapsOrAddress(
            mapsField.value,
            formInputs[1]?.value || "Semarang",
          );
          if (coords) {
            latField.value = coords.lat;
            lngField.value = coords.lng;
          }
        });
      }

      // Tangani submit pendaftaran mitra ke Supabase
      partnerForm.addEventListener(
        "submit",
        async (e) => {
          if (!window.RCBackend) return;
          e.preventDefault();
          e.stopImmediatePropagation();

          const inputs = partnerForm.querySelectorAll("input");
          const name = inputs[0]?.value?.trim();
          const city = inputs[1]?.value?.trim() || "Semarang";
          const address = inputs[3]?.value?.trim() || "";
          let lat =
            parseFloat(String(inputs[5]?.value || "").replace(",", ".")) ||
            null;
          let lng =
            parseFloat(String(inputs[6]?.value || "").replace(",", ".")) ||
            null;

          if (!lat || !lng) {
            const autoCoords = await extractCoordsFromMapsOrAddress(
              inputs[4]?.value || address,
              city,
            );
            if (autoCoords) {
              lat = autoCoords.lat;
              lng = autoCoords.lng;
            }
          }

          const spec =
            partnerForm.querySelector("select")?.value || "";
          const phone =
            partnerForm.querySelector("input[type='tel']")?.value ||
            inputs[inputs.length - 2]?.value;
          const pin = document.getElementById("regMitraPinInput").value;

          try {
            await window.RCBackend.registerMerchant({
              name,
              city,
              address,
              lat,
              lng,
              phone,
              specialization: spec,
              loginPin: pin,
            });

            const ADMIN_WA = "6281234567890"; // Ganti dengan nomor WhatsApp Admin RepairConnect
            const waText = encodeURIComponent(
              `Halo Admin RepairConnect, saya telah mendaftarkan toko servis baru:\n\n` +
                `• Nama Toko: ${name}\n` +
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

    // B. Suntikkan tautan "Login sebagai Mitra" di bawah pop-up Login Pelanggan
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
        "margin-top: 16px; padding-top: 12px; border-top: 1px dashed #cbd5e1; text-align: center;";
      triggerBox.innerHTML = `
        <span style="font-size: 12.5px; color: #64748b;">Pemilik toko servis? </span>
        <button type="button" id="openMitraLoginPopupBtn"
          style="background: none; border: none; padding: 0; color: #0f766e; font-size: 13px; font-weight: 700; cursor: pointer; text-decoration: underline;">
          Login sebagai Mitra
        </button>
      `;
      modalContent.appendChild(triggerBox);
    }

    // C. Pop-Up Login Mitra (Nomor WhatsApp + PIN, Tanpa Email)
    if (!document.getElementById("mitraLoginPopupModal")) {
      const mitraPopup = document.createElement("div");
      mitraPopup.id = "mitraLoginPopupModal";
      mitraPopup.style.cssText =
        "display: none; position: fixed; inset: 0; z-index: 10000; background: rgba(15, 23, 42, 0.65); align-items: center; justify-content: center; padding: 16px;";

      mitraPopup.innerHTML = `
        <div style="background: #ffffff; width: 100%; max-width: 410px; border-radius: 16px; padding: 24px; box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.25); position: relative;">
          <button type="button" id="closeMitraPopupBtn"
            style="position: absolute; top: 14px; right: 14px; width: 32px; height: 32px; border: none; border-radius: 8px; background: #f1f5f9; color: #475569; font-size: 18px; cursor: pointer;">
            &times;
          </button>

          <span style="display: inline-block; padding: 3px 10px; border-radius: 999px; background: #ccfbf1; color: #0f766e; font-size: 11px; font-weight: 700;">
            PORTAL KHUSUS MITRA TOKO
          </span>
          <h3 style="margin: 8px 0 4px; font-size: 20px; color: #0f172a;">Login Mitra Toko</h3>
          <p style="margin: 0 0 16px; font-size: 13px; color: #64748b;">
            Masukkan Nomor WhatsApp Business dan PIN yang telah diverifikasi Admin RepairConnect.
          </p>

          <form id="popupMitraLoginForm">
            <div style="margin-bottom: 12px;">
              <label style="display: block; font-size: 12.5px; font-weight: 600; color: #334155; margin-bottom: 4px;">
                Nomor WhatsApp Terdaftar
              </label>
              <input type="tel" id="popupMitraPhone" placeholder="Contoh: 085117555706" required
                style="width: 100%; padding: 10px 12px; border: 1px solid #cbd5e1; border-radius: 10px; font-size: 14px; box-sizing: border-box;" />
            </div>

            <div style="margin-bottom: 14px;">
              <label style="display: block; font-size: 12.5px; font-weight: 600; color: #334155; margin-bottom: 4px;">
                PIN Login Mitra
              </label>
              <input type="password" id="popupMitraPin" maxlength="6" inputmode="numeric" placeholder="Masukkan 6 digit PIN" required
                style="width: 100%; padding: 10px 12px; border: 1px solid #cbd5e1; border-radius: 10px; font-size: 14px; box-sizing: border-box;" />
            </div>

            <p id="popupMitraError" style="display: none; color: #dc2626; font-size: 12.5px; margin: 0 0 10px; line-height: 1.4;"></p>

            <button type="submit" id="popupMitraSubmitBtn"
              style="width: 100%; padding: 11px; border: none; border-radius: 10px; background: #0f766e; color: #ffffff; font-size: 14px; font-weight: 700; cursor: pointer;">
              Login
            </button>
          </form>

          <div style="margin-top: 14px; text-align: center;">
            <button type="button" id="backToCustomerLoginBtn"
              style="background: none; border: none; color: #64748b; font-size: 12.5px; cursor: pointer; text-decoration: underline;">
              &larr; Kembali ke Login Pelanggan
            </button>
          </div>
        </div>
      `;
      document.body.appendChild(mitraPopup);
    }

    const mitraPopupModal = document.getElementById("mitraLoginPopupModal");

    document
      .getElementById("openMitraLoginPopupBtn")
      .addEventListener("click", () => {
        customerAuthModal.style.display = "none";
        customerAuthModal.classList.remove("active", "open", "show");
        mitraPopupModal.style.display = "flex";
        document.getElementById("popupMitraPhone").focus();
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

    document
      .getElementById("popupMitraLoginForm")
      .addEventListener("submit", async (e) => {
        e.preventDefault();
        const phone = document.getElementById("popupMitraPhone").value;
        const pin = document.getElementById("popupMitraPin").value;
        const errEl = document.getElementById("popupMitraError");
        const btn = document.getElementById("popupMitraSubmitBtn");

        errEl.style.display = "none";
        btn.disabled = true;
        btn.textContent = "Memeriksa Status Verifikasi...";

        try {
          if (!window.RCBackend)
            throw new Error("Koneksi backend Supabase belum dimuat.");
          await window.RCBackend.loginMerchant(phone, pin);
          window.location.href = "mitra-dashboard.html";
        } catch (err) {
          errEl.textContent = err.message;
          errEl.style.display = "block";
          btn.disabled = false;
          btn.textContent = "Login";
        }
      });
  }

  window.addEventListener("DOMContentLoaded", setupMitraFlow);
})();
