import React, { useState, useEffect, useRef } from "react";
import { supabase } from "../lib/supabaseClient";

const resizeImageToDataUrl = (file, maxSize = 240, quality = 0.82) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = maxSize;
        canvas.height = maxSize;
        const ctx = canvas.getContext("2d");

        // Crop tengah agar rasio foto profil selalu 1:1 rapi
        const minSide = Math.min(img.width, img.height);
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

  const [isSaving, setIsSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState({ type: "", text: "" });

  // State opsional ubah password
  const [showPasswordBox, setShowPasswordBox] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPasswordText, setShowPasswordText] = useState(false);

  const fileInputRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return;

    setFullName(userName || "User");
    setStatusMsg({ type: "", text: "" });
    setShowPasswordBox(false);
    setNewPassword("");
    setConfirmPassword("");
    setShowPasswordText(false);

    const loadCurrentUser = async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) return;

      setUserId(user.id);
      setEmail(user.email || "");

      const metaName = user.user_metadata?.full_name;
      if (metaName && (!userName || userName === "User")) {
        setFullName(metaName);
      }

      const cachedAvatar = localStorage.getItem(`gym_avatar_${user.id}`);
      const metaAvatar = user.user_metadata?.avatar_url || "";
      setAvatarUrl(cachedAvatar || metaAvatar || "");
    };

    loadCurrentUser();
  }, [isOpen, userName]);

  if (!isOpen) return null;

  // Validasi kata sandi (manual tanpa auto-koreksi)
  const hasTypedPassword = newPassword.length > 0;
  const startsWithUppercase = /^[A-Z]/.test(newPassword);
  const hasMinLength = newPassword.length >= 8;
  const isConfirmTyped = confirmPassword.length > 0;
  const isConfirmMatch = isConfirmTyped && newPassword === confirmPassword;
  const wantsPasswordChange =
    showPasswordBox && (hasTypedPassword || isConfirmTyped);

  const handlePhotoChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setStatusMsg({
        type: "error",
        text: "Pilih file gambar (JPG, PNG, atau WebP).",
      });
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setStatusMsg({
        type: "error",
        text: "Ukuran foto maksimal 5 MB.",
      });
      return;
    }

    try {
      const compressedDataUrl = await resizeImageToDataUrl(file, 240, 0.82);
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
    setAvatarUrl("");
    setStatusMsg({ type: "", text: "" });
  };

  const handleSaveAll = async (e) => {
    e.preventDefault();
    const trimmedName = fullName.trim() || "User";
    setStatusMsg({ type: "", text: "" });

    // Validasi jika pengguna mengisi kolom kata sandi baru
    if (wantsPasswordChange) {
      if (!startsWithUppercase) {
        setStatusMsg({
          type: "error",
          text: "Kata sandi baru harus diawali huruf besar (A–Z).",
        });
        return;
      }
      if (!hasMinLength) {
        setStatusMsg({
          type: "error",
          text: "Kata sandi baru minimal 8 karakter.",
        });
        return;
      }
      if (newPassword !== confirmPassword) {
        setStatusMsg({
          type: "error",
          text: "Konfirmasi kata sandi tidak cocok.",
        });
        return;
      }
    }

    setIsSaving(true);

    try {
      if (userId) {
        if (avatarUrl) {
          localStorage.setItem(`gym_avatar_${userId}`, avatarUrl);
        } else {
          localStorage.removeItem(`gym_avatar_${userId}`);
        }

        const authUpdates = {
          data: {
            full_name: trimmedName,
            avatar_url: avatarUrl || null,
          },
        };

        if (wantsPasswordChange) {
          authUpdates.password = newPassword;
        }

        const { error: authError } =
          await supabase.auth.updateUser(authUpdates);
        if (authError) throw authError;

        await supabase
          .from("profiles")
          .update({ full_name: trimmedName })
          .eq("id", userId);
      }

      if (onUpdateUser) {
        onUpdateUser({ fullName: trimmedName, avatarUrl });
      }
      window.dispatchEvent(new Event("gym_profile_updated"));

      if (wantsPasswordChange) {
        setNewPassword("");
        setConfirmPassword("");
        setShowPasswordText(false);
        setShowPasswordBox(false);
        setStatusMsg({
          type: "success",
          text: "Perubahan profil & kata sandi baru berhasil disimpan.",
        });
        setTimeout(() => {
          onClose();
        }, 1000);
      } else {
        onClose();
      }
    } catch (err) {
      console.error("Gagal menyimpan perubahan:", err);
      setStatusMsg({
        type: "error",
        text: err.message || "Gagal menyimpan perubahan. Silakan coba lagi.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const initials = (fullName || "US").substring(0, 2).toUpperCase();

  return (
    <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-sm flex items-center justify-center p-4 font-sans">
      <div className="bg-white rounded-3xl max-w-md w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl border border-stone-200/80 text-stone-800">
        {/* HEADER */}
        <div className="px-6 py-4 border-b border-stone-100 flex items-center justify-between shrink-0 bg-white">
          <div>
            <h3 className="text-base font-black text-stone-900">
              Pengaturan Akun
            </h3>
            <p className="text-[11px] text-stone-400 font-medium">
              Foto profil, nama tampilan & keamanan akun
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-stone-100 text-stone-500 hover:bg-stone-200 flex items-center justify-center font-bold text-xs transition-colors cursor-pointer"
          >
            ✕
          </button>
        </div>

        {statusMsg.text && (
          <div
            role={statusMsg.type === "error" ? "alert" : "status"}
            className={`mx-6 mt-4 shrink-0 px-3.5 py-2.5 rounded-2xl text-xs font-bold border ${
              statusMsg.type === "error"
                ? "bg-red-50 border-red-200 text-red-700"
                : "bg-emerald-50 border-emerald-200 text-emerald-700"
            }`}
          >
            {statusMsg.text}
          </div>
        )}

        {/* FORM KONTEN */}
        <form
          onSubmit={handleSaveAll}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-6 space-y-5"
        >
          {/* FOTO PROFIL */}
          <div className="flex items-center space-x-4 bg-[#F9F8F3] p-3.5 rounded-2xl border border-stone-200/70">
            <div className="w-16 h-16 rounded-full bg-[#E3F2ED] text-[#047857] font-black flex items-center justify-center text-lg overflow-hidden border-2 border-white shadow-xs shrink-0">
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt="Foto Profil"
                  className="w-full h-full object-cover"
                />
              ) : (
                initials
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center space-x-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="text-xs font-bold bg-white border border-stone-200 px-3.5 py-1.5 rounded-xl text-stone-800 hover:border-emerald-500 hover:text-emerald-700 transition-colors cursor-pointer"
                >
                  {avatarUrl ? "Ganti Foto" : "Unggah Foto"}
                </button>
                {avatarUrl && (
                  <button
                    type="button"
                    onClick={handleRemovePhoto}
                    className="text-xs font-bold text-red-500 hover:text-red-700 px-2 py-1.5 cursor-pointer"
                  >
                    Hapus
                  </button>
                )}
              </div>
              <p className="text-[10px] text-stone-400">
                Format JPG/PNG, otomatis disesuaikan 1:1.
              </p>
            </div>
          </div>

          {/* NAMA LENGKAP */}
          <div>
            <label className="text-[10px] font-bold text-stone-500 uppercase block mb-1.5">
              Nama Tampilan
            </label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Masukkan nama lengkap"
              className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-stone-900 focus:outline-none focus:border-emerald-500"
            />
          </div>

          {/* INFO EMAIL & STATUS KEANGGOTAAN */}
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-stone-50 border border-stone-200/70 rounded-xl px-3.5 py-2.5">
              <span className="text-[10px] font-bold text-stone-400 uppercase block">
                Email Akun
              </span>
              <span className="text-xs font-semibold text-stone-700 block truncate mt-0.5">
                {email || "-"}
              </span>
            </div>

            <div className="bg-stone-50 border border-stone-200/70 rounded-xl px-3.5 py-2.5">
              <span className="text-[10px] font-bold text-stone-400 uppercase block">
                Status Member
              </span>
              <span
                className={`text-xs font-extrabold block mt-0.5 ${
                  isVip ? "text-[#047857]" : "text-stone-600"
                }`}
              >
                {isVip ? "Member Aktif VIP" : "Member Gratis"}
              </span>
            </div>
          </div>

          {/* UBAH KATA SANDI + PENGINGAT DI AWAL */}
          <div className="pt-1">
            {!showPasswordBox ? (
              <button
                type="button"
                onClick={() => setShowPasswordBox(true)}
                className="text-xs font-bold text-stone-600 hover:text-[#047857] transition-colors cursor-pointer"
              >
                Ubah Kata Sandi ›
              </button>
            ) : (
              <div className="bg-stone-50 border border-stone-200/80 rounded-2xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-extrabold text-stone-800">
                    Kata Sandi Baru
                  </span>
                  <div className="flex items-center space-x-3">
                    <button
                      type="button"
                      onClick={() => setShowPasswordText((prev) => !prev)}
                      className="text-[11px] font-bold text-emerald-700 hover:text-emerald-900 cursor-pointer"
                    >
                      {showPasswordText ? "Sembunyikan" : "Lihat"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowPasswordBox(false);
                        setNewPassword("");
                        setConfirmPassword("");
                        setShowPasswordText(false);
                      }}
                      className="text-[11px] font-bold text-stone-400 hover:text-stone-700 cursor-pointer"
                    >
                      Tutup
                    </button>
                  </div>
                </div>

                {/* PENGINGAT DI AWAL SEBELUM MENGETIK */}
                <div className="bg-amber-50 border border-amber-200/80 text-amber-900 rounded-xl px-3 py-2 text-[11px] font-semibold leading-snug">
                  Pengingat: Kata sandi baru wajib{" "}
                  <span className="font-extrabold">
                    diawali huruf besar (A–Z)
                  </span>{" "}
                  dan <span className="font-extrabold">minimal 8 karakter</span>
                  .
                </div>

                <input
                  type={showPasswordText ? "text" : "password"}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Masukkan kata sandi baru"
                  className={`w-full border rounded-xl px-3 py-2 text-xs font-medium focus:outline-none transition-colors ${
                    hasTypedPassword && (!startsWithUppercase || !hasMinLength)
                      ? "bg-red-50/50 border-red-400 text-red-900 focus:border-red-500"
                      : startsWithUppercase && hasMinLength
                        ? "bg-emerald-50/30 border-emerald-500 text-stone-900 focus:border-emerald-600"
                        : "bg-white border-stone-200 focus:border-emerald-500"
                  }`}
                />

                <input
                  type={showPasswordText ? "text" : "password"}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Ulangi kata sandi baru"
                  className={`w-full border rounded-xl px-3 py-2 text-xs font-medium focus:outline-none transition-colors ${
                    isConfirmTyped && !isConfirmMatch
                      ? "bg-red-50/50 border-red-400 text-red-900 focus:border-red-500"
                      : isConfirmMatch
                        ? "bg-emerald-50/30 border-emerald-500 text-stone-900 focus:border-emerald-600"
                        : "bg-white border-stone-200 focus:border-emerald-500"
                  }`}
                />

                {/* RINGKASAN STATUS KETENTUAN */}
                <div className="bg-white border border-stone-200/80 rounded-xl p-2.5 space-y-1">
                  <p className="text-[10px] font-extrabold text-stone-500 uppercase tracking-wider mb-1">
                    Ketentuan Kata Sandi:
                  </p>
                  <div
                    className={`flex items-center space-x-1.5 text-[11px] font-semibold ${
                      startsWithUppercase
                        ? "text-[#047857]"
                        : hasTypedPassword
                          ? "text-red-600"
                          : "text-stone-500"
                    }`}
                  >
                    <span>
                      {startsWithUppercase ? "✓" : hasTypedPassword ? "✕" : "•"}
                    </span>
                    <span>Diawali huruf besar (A–Z)</span>
                  </div>
                  <div
                    className={`flex items-center space-x-1.5 text-[11px] font-semibold ${
                      hasMinLength
                        ? "text-[#047857]"
                        : hasTypedPassword
                          ? "text-red-600"
                          : "text-stone-500"
                    }`}
                  >
                    <span>
                      {hasMinLength ? "✓" : hasTypedPassword ? "✕" : "•"}
                    </span>
                    <span>Minimal 8 karakter</span>
                  </div>
                  <div
                    className={`flex items-center space-x-1.5 text-[11px] font-semibold ${
                      isConfirmMatch
                        ? "text-[#047857]"
                        : isConfirmTyped
                          ? "text-red-600"
                          : "text-stone-500"
                    }`}
                  >
                    <span>
                      {isConfirmMatch ? "✓" : isConfirmTyped ? "✕" : "•"}
                    </span>
                    <span>Konfirmasi kata sandi cocok</span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* FOOTER AKSI: LOGOUT & SIMPAN PERUBAHAN */}
          <div className="sticky bottom-0 -mx-6 px-6 py-4 border-t border-stone-100 flex items-center justify-between gap-3 bg-white">
            <button
              type="button"
              onClick={() => {
                onClose();
                if (onLogout) onLogout();
              }}
              className="px-3.5 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-600 text-xs font-extrabold transition-colors cursor-pointer"
            >
              Keluar (Logout)
            </button>

            <div className="flex items-center space-x-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="px-4 py-2 bg-[#047857] hover:bg-[#065f46] text-white rounded-xl text-xs font-extrabold shadow-xs transition-all disabled:opacity-50 cursor-pointer"
              >
                {isSaving ? "Menyimpan..." : "Simpan Perubahan"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
