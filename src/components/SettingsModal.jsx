import React, { useState, useEffect, useRef } from "react";
import { supabase } from "../lib/supabaseClient";

const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_AVATAR_DATA_URL_LENGTH = 24000;

const isSafeAvatarUrl = (url) =>
  typeof url === "string" &&
  (/^data:image\/(jpeg|png|webp);base64,/i.test(url) ||
    url.startsWith("https://"));

const resizeImageToDataUrl = (file, maxSize = 128, quality = 0.68) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = maxSize;
        canvas.height = maxSize;
        const ctx = canvas.getContext("2d");
        const minSide = Math.min(img.width, img.height);
        if (!ctx || minSide <= 0) {
          reject(new Error("Gagal memproses gambar."));
          return;
        }

        // Crop tengah agar rasio foto profil selalu 1:1 rapi
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;

        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, maxSize, maxSize);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = () => reject(new Error("Gagal memproses gambar."));
      img.src = event.target?.result;
    };
    reader.onerror = () => reject(new Error("Gagal membaca file foto."));
    reader.readAsDataURL(file);
  });

export default function SettingsModal({
  isOpen,
  onClose,
  userName = "User",
  isVip = false,
  onLogout,
  onUpdateUser,
}) {
  const [userId, setUserId] = useState("");
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState(userName);
  const [avatarUrl, setAvatarUrl] = useState("");

  const [isLoadingUser, setIsLoadingUser] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState({ type: "", text: "" });

  const fileInputRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return undefined;

    let isMounted = true;
    setUserId("");
    setEmail("");
    setAvatarUrl("");
    setFullName(userName || "");
    setStatusMsg({ type: "", text: "" });
    setIsLoadingUser(true);

    const loadCurrentUser = async () => {
      try {
        const {
          data: { user },
          error,
        } = await supabase.auth.getUser();

        if (!isMounted) return;
        if (error || !user) {
          setStatusMsg({
            type: "error",
            text: "Gagal memuat data akun. Pastikan Anda masih login.",
          });
          return;
        }

        setUserId(user.id);
        setEmail(user.email || "");

        const meta = user.user_metadata || {};
        const metaName = meta.full_name;
        if (metaName && (!userName || userName === "User")) {
          setFullName(metaName);
        }

        // Utamakan foto terbaru dari Supabase agar sinkron lintas browser & device
        const hasMetaAvatar = Object.prototype.hasOwnProperty.call(
          meta,
          "avatar_url",
        );
        const metaAvatar = isSafeAvatarUrl(meta.avatar_url)
          ? meta.avatar_url
          : "";
        let cachedAvatar = "";
        try {
          const rawCached = localStorage.getItem(`gym_avatar_${user.id}`) || "";
          cachedAvatar = isSafeAvatarUrl(rawCached) ? rawCached : "";
        } catch {
          cachedAvatar = "";
        }

        if (hasMetaAvatar) {
          setAvatarUrl(metaAvatar);
          try {
            if (metaAvatar) {
              localStorage.setItem(`gym_avatar_${user.id}`, metaAvatar);
            } else {
              localStorage.removeItem(`gym_avatar_${user.id}`);
            }
          } catch {
            // Abaikan jika storage penuh / diblokir
          }
        } else {
          setAvatarUrl(cachedAvatar);
        }
      } catch {
        if (isMounted) {
          setStatusMsg({
            type: "error",
            text: "Gagal memuat data akun. Periksa koneksi Anda.",
          });
        }
      } finally {
        if (isMounted) setIsLoadingUser(false);
      }
    };

    loadCurrentUser();

    return () => {
      isMounted = false;
    };
  }, [isOpen, userName]);

  // Kunci scroll halaman & tutup modal dengan tombol Escape
  useEffect(() => {
    if (!isOpen) return undefined;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event) => {
      if (event.key === "Escape" && !isSaving) {
        onClose?.();
      }
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, isSaving, onClose]);

  if (!isOpen) return null;

  const handlePhotoChange = async (e) => {
    if (isSaving || isLoadingUser) return;
    const file = e.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setStatusMsg({
        type: "error",
        text: "Pilih file gambar berformat JPG, PNG, atau WebP.",
      });
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setStatusMsg({
        type: "error",
        text: "Ukuran foto maksimal 5 MB.",
      });
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    try {
      const compressedDataUrl = await resizeImageToDataUrl(file, 128, 0.68);
      if (compressedDataUrl.length > MAX_AVATAR_DATA_URL_LENGTH) {
        setStatusMsg({
          type: "error",
          text: "Ukuran hasil kompresi foto terlalu besar. Gunakan gambar yang lebih sederhana.",
        });
        return;
      }
      setAvatarUrl(compressedDataUrl);
      setStatusMsg({ type: "", text: "" });
    } catch (err) {
      setStatusMsg({
        type: "error",
        text: err.message || "Gagal mengunggah foto profil.",
      });
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleRemovePhoto = () => {
    if (isSaving || isLoadingUser) return;
    setAvatarUrl("");
    setStatusMsg({ type: "", text: "" });
  };

  const handleSaveAll = async (e) => {
    e.preventDefault();
    if (isSaving || isLoadingUser) return;

    const trimmedName = fullName.trim();
    if (!trimmedName) {
      setStatusMsg({
        type: "error",
        text: "Nama tampilan wajib diisi.",
      });
      return;
    }
    if (trimmedName.length > 80) {
      setStatusMsg({
        type: "error",
        text: "Nama tampilan maksimal 80 karakter.",
      });
      return;
    }

    setStatusMsg({ type: "", text: "" });
    setIsSaving(true);

    try {
      const {
        data: { user: activeUser },
        error: activeUserErr,
      } = await supabase.auth.getUser();
      if (activeUserErr || !activeUser?.id) {
        setStatusMsg({
          type: "error",
          text: "Sesi login Anda tidak valid. Silakan login ulang.",
        });
        return;
      }

      if (userId && activeUser.id !== userId) {
        setStatusMsg({
          type: "error",
          text: "Sesi akun telah berubah. Tutup dan buka kembali pengaturan akun.",
        });
        return;
      }

      const activeUserId = activeUser.id;
      const safeAvatar = isSafeAvatarUrl(avatarUrl) ? avatarUrl : "";

      // Perbarui profiles dulu agar tidak drift dengan auth.user_metadata bila DB menolak
      const { error: profileError } = await supabase
        .from("profiles")
        .update({
          full_name: trimmedName,
          updated_at: new Date().toISOString(),
        })
        .eq("id", activeUserId);
      if (profileError) throw profileError;

      const { error: authError } = await supabase.auth.updateUser({
        data: {
          full_name: trimmedName,
          avatar_url: safeAvatar || null,
        },
      });
      if (authError) throw authError;

      // Perbarui cache lokal setelah penyimpanan ke Supabase sukses
      try {
        if (safeAvatar) {
          localStorage.setItem(`gym_avatar_${activeUserId}`, safeAvatar);
        } else {
          localStorage.removeItem(`gym_avatar_${activeUserId}`);
        }
      } catch {
        // Abaikan jika storage penuh / diblokir
      }

      if (onUpdateUser) {
        onUpdateUser({ fullName: trimmedName, avatarUrl: safeAvatar });
      }
      window.dispatchEvent(new Event("gym_profile_updated"));
      onClose?.();
    } catch (err) {
      console.error("Gagal menyimpan perubahan:", err);
      setStatusMsg({
        type: "error",
        text: "Gagal menyimpan perubahan. Silakan coba lagi.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const initials = (fullName.trim() || "US").substring(0, 2).toUpperCase();
  const isBusy = isSaving || isLoadingUser;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 font-sans-clean">
      <style>{`
        @keyframes settingsOverlayIn {
          0% { opacity: 0; }
          100% { opacity: 1; }
        }
        .settings-overlay-in {
          animation: settingsOverlayIn 0.22s ease-out backwards;
        }
        @keyframes settingsModalIn {
          0% { opacity: 0; transform: translateY(16px) scale(0.96); }
          100% { opacity: 1; transform: translateY(0) scale(1); }
        }
        .settings-modal-in {
          animation: settingsModalIn 0.3s cubic-bezier(0.22, 1, 0.36, 1) backwards;
        }
        @keyframes settingsItemIn {
          0% { opacity: 0; transform: translateY(10px); }
          100% { opacity: 1; transform: translateY(0); }
        }
        .settings-item-in {
          animation: settingsItemIn 0.32s cubic-bezier(0.22, 1, 0.36, 1) backwards;
        }
      `}</style>

      {/* Backdrop Overlay terpisah agar tidak memutus backdrop-blur pada modal */}
      <div
        aria-hidden="true"
        onClick={() => {
          if (!isSaving) onClose?.();
        }}
        className="settings-overlay-in fixed inset-0 bg-stone-950/35 backdrop-blur-[2px]"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="settings-modal-in relative z-10 bg-white/85 backdrop-blur-xl backdrop-saturate-150 rounded-3xl max-w-md w-full max-h-[90vh] flex flex-col overflow-hidden shadow-[0_24px_60px_rgba(15,23,42,0.24)] border border-white/85 text-stone-900"
      >
        {/* HEADER GLASS */}
        <div className="px-6 py-4 bg-white/35 border-b border-stone-200/60 flex items-center justify-between shrink-0">
          <div>
            <h3
              id="settings-modal-title"
              className="text-base font-black text-stone-900 tracking-tight"
            >
              Pengaturan Akun
            </h3>
            <p className="text-[11px] text-stone-600 font-medium">
              Foto profil &amp; nama tampilan
            </p>
          </div>
          <button
            type="button"
            disabled={isSaving}
            onClick={() => {
              if (!isSaving) onClose?.();
            }}
            aria-label="Tutup pengaturan akun"
            className="w-9 h-9 rounded-xl bg-white/75 hover:bg-white border border-stone-200/70 active:scale-95 text-stone-700 flex items-center justify-center transition-all duration-200 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed group shrink-0"
          >
            <svg
              className="w-4 h-4 transition-transform duration-300 group-hover:rotate-90"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.3"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
        </div>

        {statusMsg.text && (
          <div
            role="alert"
            className="settings-item-in mx-6 mt-4 shrink-0 px-3.5 py-2.5 rounded-2xl text-xs font-bold border bg-red-50/95 border-red-200/90 text-red-800"
          >
            {statusMsg.text}
          </div>
        )}

        {/* FORM KONTEN + FOOTER GLASS */}
        <form onSubmit={handleSaveAll} className="flex flex-col min-h-0 flex-1">
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain glass-scroll p-6 space-y-5">
            {/* FOTO PROFIL */}
            <div
              style={{ animationDelay: "40ms" }}
              className="settings-item-in flex items-center space-x-4 bg-white/45 hover:bg-white/65 p-3.5 rounded-2xl border border-stone-200/60 hover:border-stone-200/90 shadow-xs transition-all duration-200"
            >
              <div
                onClick={() => {
                  if (!isBusy) fileInputRef.current?.click();
                }}
                title={isBusy ? "Tunggu sebentar..." : "Klik untuk ganti foto"}
                className={`w-16 h-16 rounded-full bg-[#E3F2ED] text-[#047857] font-black flex items-center justify-center text-lg overflow-hidden border-2 border-white shadow-xs shrink-0 transition-transform duration-200 ${
                  isBusy
                    ? "opacity-60 cursor-not-allowed"
                    : "cursor-pointer hover:scale-105"
                }`}
              >
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt="Foto Profil"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  initials
                )}
              </div>

              <div className="space-y-1.5 min-w-0">
                <div className="flex items-center flex-wrap gap-1.5">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={isBusy}
                    onChange={handlePhotoChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => fileInputRef.current?.click()}
                    className="text-xs font-bold bg-white/90 hover:bg-[#E3F2ED] border border-stone-200/80 hover:border-emerald-400/80 px-3.5 py-1.5 rounded-xl text-stone-900 hover:text-[#047857] active:scale-[0.97] transition-all duration-200 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {avatarUrl ? "Ganti Foto" : "Unggah Foto"}
                  </button>
                  {avatarUrl && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={handleRemovePhoto}
                      className="text-xs font-bold text-red-600 hover:text-red-700 hover:bg-red-50 px-2.5 py-1.5 rounded-xl active:scale-[0.97] transition-all duration-200 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      Hapus
                    </button>
                  )}
                </div>
                <p className="text-[10px] text-stone-600 font-medium">
                  Format JPG/PNG/WebP, maks. 5 MB, otomatis 1:1.
                </p>
              </div>
            </div>

            {/* NAMA LENGKAP */}
            <div
              style={{ animationDelay: "90ms" }}
              className="settings-item-in"
            >
              <label className="text-[10px] font-extrabold text-stone-600 uppercase tracking-wider block mb-1.5 px-0.5">
                Nama Tampilan
              </label>
              <input
                type="text"
                required
                maxLength={80}
                disabled={isBusy}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Masukkan nama lengkap"
                className="w-full bg-white/80 hover:bg-white focus:bg-white border border-stone-200/80 hover:border-emerald-400/70 focus:border-emerald-500 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-stone-900 placeholder:text-stone-400 focus:outline-none transition-all duration-200 disabled:opacity-60 disabled:cursor-not-allowed"
              />
            </div>

            {/* INFO EMAIL & STATUS KEANGGOTAAN */}
            <div
              style={{ animationDelay: "135ms" }}
              className="settings-item-in grid grid-cols-1 sm:grid-cols-2 gap-3"
            >
              <div className="bg-white/45 hover:bg-white/65 border border-stone-200/60 hover:border-stone-200/90 rounded-xl px-3.5 py-2.5 transition-all duration-200">
                <span className="text-[10px] font-extrabold text-stone-500 uppercase tracking-wider block">
                  Email Akun
                </span>
                <span className="text-xs font-semibold text-stone-900 block truncate mt-0.5">
                  {email || "-"}
                </span>
              </div>

              <div className="bg-white/45 hover:bg-white/65 border border-stone-200/60 hover:border-stone-200/90 rounded-xl px-3.5 py-2.5 transition-all duration-200">
                <span className="text-[10px] font-extrabold text-stone-500 uppercase tracking-wider block">
                  Status Member
                </span>
                <span
                  className={`text-xs font-extrabold block mt-0.5 ${
                    isVip ? "text-[#047857]" : "text-stone-700"
                  }`}
                >
                  {isVip ? "Member Aktif VIP" : "Member Gratis"}
                </span>
              </div>
            </div>
          </div>

          {/* FOOTER AKSI: LOGOUT & SIMPAN PERUBAHAN */}
          <div className="px-5 sm:px-6 py-4 border-t border-stone-200/60 bg-white/35 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
            <button
              type="button"
              disabled={isSaving}
              onClick={() => {
                if (isSaving) return;
                onClose?.();
                if (onLogout) onLogout();
              }}
              className="px-3.5 py-2 rounded-xl bg-red-50/95 hover:bg-red-500 border border-red-200/80 hover:border-red-500 text-red-600 hover:text-white text-xs font-extrabold active:scale-[0.97] transition-all duration-200 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Keluar (Logout)
            </button>

            <div className="flex items-center space-x-2">
              <button
                type="button"
                disabled={isSaving}
                onClick={() => onClose?.()}
                className="px-3.5 py-2 bg-white/80 hover:bg-white border border-stone-200/80 text-stone-800 rounded-xl text-xs font-bold active:scale-[0.97] transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isBusy}
                className="px-4 py-2 bg-[#047857] hover:bg-[#065f46] hover:shadow-md hover:shadow-emerald-900/20 text-white rounded-xl text-xs font-extrabold shadow-xs active:scale-[0.97] transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {isSaving
                  ? "Menyimpan..."
                  : isLoadingUser
                    ? "Memuat..."
                    : "Simpan Perubahan"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
