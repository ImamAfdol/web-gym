import { useState } from "react";
import { supabase } from "../lib/supabaseClient";

export default function Login({ onLoginSuccess, onGoToHome }) {
  const [isRegister, setIsRegister] = useState(false);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  // State Modal Sukses
  const [successModal, setSuccessModal] = useState({
    open: false,
    title: "",
    message: "",
  });

  // State Modal Lupa Kata Sandi
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotLoading, setForgotLoading] = useState(false);

  // ==================== VALIDASI REAL-TIME KATA SANDI ====================
  const isFirstCharCapital = password.length > 0 && /^[A-Z]/.test(password);
  const isMin8Chars = password.length >= 8;
  const isPasswordValid = isRegister ? isFirstCharCapital && isMin8Chars : true;

  // Login / Register dengan Email & Password
  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setErrorMessage("");

    try {
      if (isRegister) {
        if (!isFirstCharCapital || !isMin8Chars) {
          setErrorMessage(
            "Kata sandi wajib diawali huruf besar (kapital) dan memiliki minimal 8 karakter.",
          );
          setLoading(false);
          return;
        }

        const cleanEmail = email.trim();
        if (!cleanEmail.includes("@")) {
          setErrorMessage(
            "Pendaftaran akun user wajib menggunakan alamat email lengkap (contoh: nama@gmail.com).",
          );
          setLoading(false);
          return;
        }

        // 1. SET PENANDA BAHWA SEDANG REGISTRASI
        sessionStorage.setItem("just_registered", "true");

        // 2. BUAT AKUN DI SUPABASE
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password: password,
          options: {
            data: {
              full_name: fullName,
            },
          },
        });
        if (error) throw error;

        if (data?.user?.id) {
          await supabase.from("profiles").upsert({
            id: data.user.id,
            email: cleanEmail,
            full_name: fullName,
            role: "member",
            is_vip: false,
          });
        }

        // 3. BATALKAN SESI OTOMATIS
        await supabase.auth.signOut();

        // 4. ALIHKAN FORM KE TAB "MASUK"
        setIsRegister(false);
        setPassword("");

        // 5. TAMPILKAN MODAL SUKSES
        setSuccessModal({
          open: true,
          title: "REGISTRASI BERHASIL",
          message: `Akun ${cleanEmail} telah berhasil dibuat! Silakan masukkan email dan kata sandi Anda pada kolom Masuk.`,
        });
      } else {
        // PROSES LOGIN MANUAL
        const rawInput = email.trim();
        const isAdminShortcut = rawInput.toLowerCase() === "adminimam";

        if (!isAdminShortcut && !rawInput.includes("@")) {
          setErrorMessage(
            "Akun user wajib menggunakan email lengkap (contoh: nama@gmail.com).",
          );
          setLoading(false);
          return;
        }

        const loginEmail = isAdminShortcut ? "AdminImam@gmail.com" : rawInput;

        const { data, error } = await supabase.auth.signInWithPassword({
          email: loginEmail,
          password: password,
        });
        if (error) throw error;

        const userFullName =
          data.user?.user_metadata?.full_name || loginEmail.split("@")[0];

        if (onLoginSuccess) {
          onLoginSuccess({
            email: data.user.email,
            fullName: userFullName,
            id: data.user.id,
          });
        }
      }
    } catch (err) {
      setErrorMessage(
        err.message || "Terjadi kesalahan saat memproses permintaan.",
      );
    } finally {
      setLoading(false);
    }
  };

  // Handler Lupa Kata Sandi via Supabase
  const handleForgotPasswordSubmit = async (e) => {
    e.preventDefault();
    if (!forgotEmail) return;

    setForgotLoading(true);
    setErrorMessage("");

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(forgotEmail, {
        redirectTo: `${window.location.origin}/reset-password`,
      });

      if (error) throw error;

      setShowForgotModal(false);
      setSuccessModal({
        open: true,
        title: "PEMULIHAN KATA SANDI",
        message: `Tautan untuk mengatur ulang kata sandi telah dikirimkan ke email ${forgotEmail}. Silakan periksa kotak masuk atau folder spam Anda.`,
      });
      setForgotEmail("");
    } catch (err) {
      alert(err.message || "Gagal mengirimkan email pemulihan kata sandi.");
    } finally {
      setForgotLoading(false);
    }
  };

  // Login / Register dengan Akun Google
  const handleGoogleLogin = async () => {
    try {
      setLoading(true);
      setErrorMessage("");
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: window.location.origin,
        },
      });
      if (error) throw error;
    } catch (err) {
      setErrorMessage(err.message || "Gagal terhubung dengan akun Google.");
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex flex-col lg:flex-row font-sans selection:bg-emerald-500 selection:text-[#0A0A0A] overflow-x-hidden">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:ital,wght@0,300..800;1,300..800&display=swap');
        .font-sans-clean { font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif; }
      `}</style>

      {/* ==================== PANEL KIRI (BRANDING) ==================== */}
      <div className="lg:w-1/2 w-full bg-[#0A0A0A] text-[#F9F8F3] p-8 lg:p-16 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-stone-800/80 relative overflow-hidden min-h-screen font-sans-clean">
        <div className="absolute -top-24 -left-24 w-96 h-96 bg-emerald-500/10 rounded-full blur-[120px] pointer-events-none"></div>

        <div className="flex items-center space-x-3 z-10">
          <div
            onClick={onGoToHome}
            className="flex items-center space-x-3 cursor-pointer group"
          >
            <div className="w-9 h-9 rounded-full bg-[#F9F8F3] text-[#0A0A0A] flex items-center justify-center font-black text-sm shadow-md group-hover:bg-emerald-400 transition-colors">
              ⚡
            </div>
            <span className="text-2xl font-black tracking-widest text-[#F9F8F3]">
              GYM<span className="text-emerald-400">.</span>
            </span>
          </div>
        </div>

        <div className="space-y-6 z-10 my-auto py-12 max-w-lg">
          <div className="inline-flex items-center space-x-2 bg-emerald-500/10 border border-emerald-500/20 px-3.5 py-1.5 rounded-full">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
            <span className="text-[10px] lg:text-xs font-extrabold uppercase tracking-widest text-emerald-400">
              Transformasi Kebugaran Terpusat
            </span>
          </div>

          <h1 className="text-4xl lg:text-6xl font-black tracking-tight text-[#F9F8F3] leading-[1.05] uppercase">
            Transformasi fisik <br />
            dimulai <span className="text-emerald-400 italic">di sini.</span>
          </h1>

          <p className="text-stone-400 text-xs sm:text-sm font-medium leading-relaxed">
            Satukan jadwal latihan, analisis nutrisi, dan konsultasi cerdas
            berbasis AI dalam satu ruang yang terstruktur dan profesional.
          </p>

          <div className="bg-stone-900/90 border border-stone-800 p-5 rounded-2xl backdrop-blur-md shadow-2xl space-y-3 mt-8">
            <p className="text-xs sm:text-sm text-stone-300 italic font-medium leading-relaxed">
              "Platform manajemen gym ini sangat membantu menyusun program
              latihan harian dengan akurat dan efisien."
            </p>
            <div className="flex items-center space-x-3 pt-1">
              <div className="w-9 h-9 rounded-full bg-emerald-400 text-[#0A0A0A] font-black flex items-center justify-center text-xs shadow-md">
                IM
              </div>
              <div>
                <div className="text-xs font-bold text-white">Imam Afdol</div>
                <div className="text-[10px] text-stone-500 font-semibold">
                  Mahasiswa &amp; Developer
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="text-xs text-stone-500 z-10 font-medium">
          © 2026 Gym AI Platform. All rights reserved.
        </div>
      </div>

      {/* ==================== PANEL KANAN (FORM FORMULIR) ==================== */}
      <div className="lg:w-1/2 w-full bg-[#EAE6DF] text-[#0A0A0A] p-6 sm:p-10 lg:p-12 flex flex-col justify-between min-h-screen relative overflow-hidden font-sans-clean">
        <div className="absolute top-1/4 right-1/4 w-80 h-80 bg-emerald-400/30 rounded-full blur-[120px] pointer-events-none"></div>
        <div className="absolute bottom-1/4 left-1/4 w-96 h-96 bg-white/70 rounded-full blur-[100px] pointer-events-none"></div>

        <div className="flex justify-end items-center text-xs font-semibold z-10 relative -top-2 sm:-top-4">
          <span className="text-stone-600 mr-2">
            {isRegister ? "Sudah punya akun?" : "Belum punya akun?"}
          </span>
          <button
            type="button"
            onClick={() => {
              setIsRegister(!isRegister);
              setErrorMessage("");
            }}
            className="text-emerald-600 hover:text-emerald-700 font-bold transition-colors cursor-pointer"
          >
            {isRegister ? "Masuk" : "Daftar sekarang"}
          </button>
        </div>

        {/* CARD FORM */}
        <div className="max-w-md w-full mx-auto my-auto z-10 bg-[#F9F8F3]/85 backdrop-blur-2xl border border-white/80 p-7 sm:p-9 rounded-3xl shadow-[0_20px_60px_rgba(0,0,0,0.08)] space-y-5 transition-all">
          <div className="space-y-1.5">
            <span className="text-[10px] text-emerald-600 font-extrabold uppercase tracking-[0.25em] block">
              {isRegister ? "Registrasi Member" : "Selamat Datang Kembali"}
            </span>
            <h2 className="text-2xl sm:text-3xl font-black text-[#0A0A0A] tracking-tight">
              {isRegister ? "Buat Akun Baru" : "Masuk ke Akunmu"}
            </h2>
            <p className="text-stone-500 text-xs font-medium leading-relaxed">
              Lanjutkan progres latihan dan terhubung kembali dengan sistem
              kebugaranmu.
            </p>
          </div>

          {errorMessage && (
            <div className="bg-red-50 border border-red-200 text-red-600 text-xs font-bold p-3 rounded-xl flex items-center space-x-2">
              <span>⚠️</span>
              <span>{errorMessage}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {isRegister && (
              <div className="space-y-1">
                <label className="text-[#0A0A0A] text-xs font-bold block">
                  Nama Lengkap
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Nama lengkap Anda"
                  className="w-full bg-white/80 border border-stone-200 rounded-xl px-4 py-3 text-xs text-[#0A0A0A] focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition-all font-medium placeholder-stone-400"
                />
              </div>
            )}

            <div className="space-y-1">
              <label className="text-[#0A0A0A] text-xs font-bold block">
                {isRegister ? "Alamat Email" : "Email User / Username Admin"}
              </label>
              <input
                type={isRegister ? "email" : "text"}
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={
                  isRegister
                    ? "nama@gmail.com"
                    : "nama@gmail.com atau adminimam"
                }
                className="w-full bg-white/80 border border-stone-200 rounded-xl px-4 py-3 text-xs text-[#0A0A0A] focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition-all font-medium placeholder-stone-400"
              />
            </div>

            {/* FIELD KATA SANDI DENGAN INDIKATOR STATUS REAL-TIME */}
            <div className="space-y-1">
              <div className="flex justify-between items-center">
                <label className="text-[#0A0A0A] text-xs font-bold block">
                  Kata Sandi
                </label>
              </div>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className={`w-full bg-white/80 border rounded-xl px-4 py-3 text-xs text-[#0A0A0A] focus:outline-none transition-all font-medium placeholder-stone-400 pr-16 ${
                    isRegister && password.length > 0
                      ? isPasswordValid
                        ? "border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                        : "border-red-400 focus:ring-2 focus:ring-red-400/20"
                      : "border-stone-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-[10px] font-bold text-emerald-600 hover:text-emerald-700 uppercase tracking-wider cursor-pointer"
                >
                  {showPassword ? "Tutup" : "Lihat"}
                </button>
              </div>

              {isRegister && (
                <div className="pt-1.5 space-y-1 bg-stone-100/60 p-2.5 rounded-xl border border-stone-200/60">
                  <p className="text-[10px] font-extrabold text-stone-500 uppercase tracking-wider mb-1">
                    Syarat Kata Sandi:
                  </p>
                  <p
                    className={`text-[10px] font-bold flex items-center space-x-1.5 transition-colors ${
                      password.length === 0
                        ? "text-stone-400"
                        : isFirstCharCapital
                          ? "text-emerald-600"
                          : "text-red-500"
                    }`}
                  >
                    <span>
                      {password.length === 0
                        ? "○"
                        : isFirstCharCapital
                          ? "✓"
                          : "✕"}
                    </span>
                    <span>Diawali dengan huruf besar (kapital)</span>
                  </p>
                  <p
                    className={`text-[10px] font-bold flex items-center space-x-1.5 transition-colors ${
                      password.length === 0
                        ? "text-stone-400"
                        : isMin8Chars
                          ? "text-emerald-600"
                          : "text-red-500"
                    }`}
                  >
                    <span>
                      {password.length === 0 ? "○" : isMin8Chars ? "✓" : "✕"}
                    </span>
                    <span>Minimal 8 karakter (huruf/angka)</span>
                  </p>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between text-xs pt-1">
              <label className="flex items-center space-x-2 cursor-pointer font-medium text-stone-600">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={() => setRememberMe(!rememberMe)}
                  className="w-4 h-4 rounded border-stone-300 text-emerald-500 focus:ring-emerald-500 accent-emerald-500"
                />
                <span>Ingat saya</span>
              </label>
              {!isRegister && (
                <button
                  type="button"
                  onClick={() => {
                    setForgotEmail(email.includes("@") ? email : "");
                    setShowForgotModal(true);
                  }}
                  className="font-bold text-emerald-600 hover:text-emerald-700 transition-colors cursor-pointer"
                >
                  Lupa kata sandi?
                </button>
              )}
            </div>

            <button
              type="submit"
              disabled={loading || (isRegister && !isPasswordValid)}
              className="w-full bg-emerald-500 hover:bg-emerald-400 text-[#0A0A0A] font-extrabold py-3.5 rounded-xl text-xs transition-all shadow-lg shadow-emerald-500/20 tracking-wider uppercase mt-2 active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {loading
                ? "MEMPROSES..."
                : isRegister
                  ? "DAFTAR AKUN BARU"
                  : "MASUK KE PLATFORM"}
            </button>
          </form>

          {/* PEMISAH */}
          <div className="relative flex items-center justify-center py-1">
            <div className="w-full border-t border-stone-300/80"></div>
            <span className="bg-transparent backdrop-blur-md px-3 text-[10px] font-extrabold uppercase tracking-widest text-stone-400 absolute">
              Atau Lanjutkan Dengan
            </span>
          </div>

          {/* TOMBOL GOOGLE */}
          <button
            type="button"
            onClick={handleGoogleLogin}
            disabled={loading}
            className="w-full bg-white hover:bg-stone-50 border border-stone-200 text-[#0A0A0A] font-bold text-xs py-3 rounded-xl transition-all flex items-center justify-center space-x-2.5 shadow-sm active:scale-[0.99] disabled:opacity-50 cursor-pointer"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.66-5.17 3.66-9.17z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.13C3.26 21.3 7.31 24 12 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.25-.72-.38-1.49-.38-2.24s.13-1.52.38-2.24V6.63H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.37l3.99-3.13z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.63l3.99 3.13c.95-2.85 3.6-4.96 6.72-4.96z"
              />
            </svg>
            <span>Google</span>
          </button>
        </div>

        <div className="text-center text-[10px] text-stone-500 font-medium pt-4 z-10">
          Dengan masuk, kamu menyetujui Syarat Layanan dan Kebijakan Privasi.
        </div>
      </div>

      {/* MODAL 1: SUKSES KONFIRMASI */}
      {successModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-[#F9F8F3] border border-stone-200 rounded-3xl p-6 max-w-sm w-full shadow-2xl space-y-4 text-center font-sans-clean animate-in fade-in zoom-in duration-200">
            <div className="w-12 h-12 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto text-xl font-bold">
              ✓
            </div>
            <div>
              <h3 className="text-sm font-black tracking-widest text-[#0A0A0A] uppercase">
                {successModal.title}
              </h3>
              <p className="text-xs text-stone-600 font-medium mt-2 leading-relaxed">
                {successModal.message}
              </p>
            </div>
            <button
              onClick={() =>
                setSuccessModal({ open: false, title: "", message: "" })
              }
              className="w-full bg-[#0A0A0A] hover:bg-stone-800 text-[#F9F8F3] font-bold py-3 rounded-xl text-xs transition-all uppercase tracking-wider cursor-pointer"
            >
              Mengerti
            </button>
          </div>
        </div>
      )}

      {/* MODAL 2: FORM LUPA KATA SANDI */}
      {showForgotModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 font-sans-clean">
          <div className="bg-[#F9F8F3] border border-stone-200 rounded-3xl p-7 max-w-md w-full shadow-2xl space-y-5 animate-in fade-in zoom-in duration-200">
            <div className="flex justify-between items-center border-b border-stone-200 pb-3">
              <div>
                <span className="text-[10px] font-extrabold text-emerald-600 uppercase tracking-widest block">
                  PEMULIHAN AKUN
                </span>
                <h3 className="text-lg font-black text-[#0A0A0A]">
                  Lupa Kata Sandi?
                </h3>
              </div>
              <button
                onClick={() => setShowForgotModal(false)}
                className="w-8 h-8 rounded-full bg-stone-200 text-stone-600 hover:bg-stone-300 flex items-center justify-center font-bold text-xs cursor-pointer"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-stone-600 leading-relaxed font-medium">
              Masukkan alamat email terdaftar Anda. Kami akan mengirimkan
              instruksi dan tautan untuk membuat kata sandi baru.
            </p>

            <form onSubmit={handleForgotPasswordSubmit} className="space-y-4">
              <div>
                <label className="text-xs font-bold text-[#0A0A0A] block mb-1">
                  Alamat Email Terdaftar
                </label>
                <input
                  type="email"
                  required
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  placeholder="nama@gmail.com"
                  className="w-full bg-white border border-stone-300 rounded-xl px-4 py-3 text-xs text-[#0A0A0A] focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 font-medium"
                />
              </div>

              <div className="flex items-center space-x-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowForgotModal(false)}
                  className="flex-1 bg-stone-200 hover:bg-stone-300 text-stone-800 font-bold py-3 rounded-xl text-xs transition-all uppercase tracking-wider cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={forgotLoading}
                  className="flex-1 bg-emerald-500 hover:bg-emerald-400 text-[#0A0A0A] font-extrabold py-3 rounded-xl text-xs transition-all shadow-md uppercase tracking-wider disabled:opacity-50 cursor-pointer"
                >
                  {forgotLoading ? "Mengirim..." : "Kirim Tautan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
