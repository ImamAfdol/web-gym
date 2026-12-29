import { useEffect, useState } from "react";
import { supabase } from "../lib/supabaseClient";

// Helper untuk menerjemahkan pesan error Supabase Auth ke bahasa Indonesia yang ramah
function translateAuthError(err) {
  const raw = `${err?.message || ""} ${err?.code || ""}`.toLowerCase();

  if (
    raw.includes("user already registered") ||
    raw.includes("already registered") ||
    raw.includes("user_already_exists")
  ) {
    return "Email ini sudah terdaftar. Silakan langsung masuk atau klik Lupa Kata Sandi.";
  }
  if (
    raw.includes("invalid login credentials") ||
    raw.includes("invalid_credentials")
  ) {
    return "Email atau kata sandi salah. Silakan periksa kembali.";
  }
  if (raw.includes("email not confirmed")) {
    return "Email belum terverifikasi. Silakan periksa kotak masuk email Anda.";
  }
  if (raw.includes("token has expired") || raw.includes("otp_expired")) {
    return "Kode OTP sudah kedaluwarsa. Silakan tekan Kirim Ulang OTP.";
  }
  if (
    raw.includes("invalid token") ||
    raw.includes("token is invalid") ||
    raw.includes("otp_disabled")
  ) {
    return "Kode OTP tidak valid. Pastikan 6 digit angka yang dimasukkan sudah benar.";
  }
  if (
    raw.includes("rate limit") ||
    raw.includes("too many requests") ||
    raw.includes("for security purposes") ||
    raw.includes("over_email_send_rate_limit")
  ) {
    return "Terlalu banyak permintaan dalam waktu singkat. Tunggu beberapa saat sebelum mencoba lagi.";
  }
  if (
    raw.includes("new password should be different") ||
    raw.includes("same_password")
  ) {
    return "Kata sandi baru tidak boleh sama dengan kata sandi sebelumnya.";
  }
  if (
    raw.includes("password should be at least") ||
    raw.includes("weak_password")
  ) {
    return "Kata sandi terlalu lemah. Gunakan minimal 8 karakter yang diawali huruf besar.";
  }
  if (raw.includes("failed to fetch") || raw.includes("network")) {
    return "Koneksi bermasalah. Pastikan internet Anda aktif lalu coba lagi.";
  }

  return err?.message || "Terjadi kesalahan saat memproses permintaan.";
}

// Komponen helper untuk menghapus background putih pada logo-gym.jpg secara otomatis
function TransparentGymLogo({ className = "w-10 h-10 object-contain" }) {
  const [cleanSrc, setCleanSrc] = useState("/logo-gym.jpg");

  useEffect(() => {
    let isMounted = true;
    const img = new Image();
    img.src = "/logo-gym.jpg";

    img.onload = () => {
      try {
        const w = img.naturalWidth;
        const h = img.naturalHeight;
        if (!w || !h) return;

        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        ctx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, w, h);
        const data = imageData.data;

        const isNearWhite = (idx) =>
          data[idx] >= 225 && data[idx + 1] >= 225 && data[idx + 2] >= 225;

        const visited = new Uint8Array(w * h);
        const queue = new Int32Array(w * h);
        let head = 0;
        let tail = 0;

        const enqueue = (x, y) => {
          if (x < 0 || x >= w || y < 0 || y >= h) return;
          const pos = y * w + x;
          if (visited[pos]) return;
          const idx = pos * 4;
          if (isNearWhite(idx)) {
            visited[pos] = 1;
            queue[tail++] = pos;
          }
        };

        for (let x = 0; x < w; x++) {
          enqueue(x, 0);
          enqueue(x, h - 1);
        }
        for (let y = 0; y < h; y++) {
          enqueue(0, y);
          enqueue(w - 1, y);
        }

        while (head < tail) {
          const pos = queue[head++];
          const x = pos % w;
          const y = (pos - x) / w;
          data[pos * 4 + 3] = 0;

          enqueue(x + 1, y);
          enqueue(x - 1, y);
          enqueue(x, y + 1);
          enqueue(x, y - 1);
        }

        for (let y = 1; y < h - 1; y++) {
          for (let x = 1; x < w - 1; x++) {
            const pos = y * w + x;
            if (visited[pos]) continue;
            const idx = pos * 4;
            if (
              data[idx] >= 195 &&
              data[idx + 1] >= 195 &&
              data[idx + 2] >= 195
            ) {
              const hasTransparentNeighbor =
                visited[pos - 1] ||
                visited[pos + 1] ||
                visited[pos - w] ||
                visited[pos + w];
              if (hasTransparentNeighbor) {
                data[idx + 3] = 0;
              }
            }
          }
        }

        ctx.putImageData(imageData, 0, 0);

        let minX = w;
        let minY = h;
        let maxX = 0;
        let maxY = 0;
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            if (data[(y * w + x) * 4 + 3] > 0) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }

        if (maxX > minX && maxY > minY) {
          const cropW = maxX - minX + 1;
          const cropH = maxY - minY + 1;
          const croppedCanvas = document.createElement("canvas");
          croppedCanvas.width = cropW;
          croppedCanvas.height = cropH;
          const croppedCtx = croppedCanvas.getContext("2d");
          if (croppedCtx) {
            croppedCtx.drawImage(
              canvas,
              minX,
              minY,
              cropW,
              cropH,
              0,
              0,
              cropW,
              cropH,
            );
            if (isMounted) {
              setCleanSrc(croppedCanvas.toDataURL("image/png"));
            }
          }
        }
      } catch {
        // Tetap gunakan gambar asli jika canvas gagal memproses
      }
    };

    return () => {
      isMounted = false;
    };
  }, []);

  return <img src={cleanSrc} alt="Logo GYM" className={className} />;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const isWithinMax72Bytes = (str) => new TextEncoder().encode(str).length <= 72;

export default function Login({
  onLoginSuccess,
  onGoToHome,
  initialRegister = false,
  initialErrorMessage = "",
}) {
  const [isRegister, setIsRegister] = useState(Boolean(initialRegister));
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState(initialErrorMessage);

  // State Modal Sukses (muncul di tengah layar)
  const [successModal, setSuccessModal] = useState({
    open: false,
    title: "",
    message: "",
  });

  // State Modal Lupa Kata Sandi 3 Tahap: "email" | "otp" | "new_password"
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [forgotStep, setForgotStep] = useState("email");
  const [forgotEmail, setForgotEmail] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [forgotLoading, setForgotLoading] = useState(false);
  const [resendLoading, setResendLoading] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [forgotError, setForgotError] = useState("");

  // State Kata Sandi Baru (Tahap 3 OTP & fallback link recovery)
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmNewPassword, setShowConfirmNewPassword] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);

  useEffect(() => {
    setIsRegister(Boolean(initialRegister));
  }, [initialRegister]);

  // Sinkronisasi pesan error awal dari parent (mis. saat sesi berakhir)
  useEffect(() => {
    setErrorMessage(initialErrorMessage);
  }, [initialErrorMessage]);

  // Muat email/username yang disimpan jika "Ingat saya" sebelumnya aktif
  useEffect(() => {
    if (initialRegister) return;
    try {
      const isRemembered = localStorage.getItem("gym_remember_me") === "true";
      if (isRemembered) {
        const savedEmail = localStorage.getItem("gym_remembered_email") || "";
        setRememberMe(true);
        if (savedEmail) {
          setEmail(savedEmail);
        }
      }
    } catch {
      // Abaikan jika penyimpanan lokal tidak tersedia
    }
  }, [initialRegister]);

  // Hitung mundur tombol kirim ulang OTP
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  // ==================== VALIDASI REAL-TIME KATA SANDI ====================
  const isFirstCharCapital = password.length > 0 && /^[A-Z]/.test(password);
  const isMin8Chars = password.length >= 8;
  const isMax72Bytes = isWithinMax72Bytes(password);
  const isConfirmPasswordMatch =
    confirmPassword.length > 0 && password === confirmPassword;
  const isRegisterPasswordValid =
    isFirstCharCapital && isMin8Chars && isMax72Bytes && isConfirmPasswordMatch;
  const isPasswordValid = isRegister ? isRegisterPasswordValid : true;

  const isNewPassCapital = newPassword.length > 0 && /^[A-Z]/.test(newPassword);
  const isNewPassMin8 = newPassword.length >= 8;
  const isNewPassMax72 = isWithinMax72Bytes(newPassword);
  const isConfirmNewPasswordMatch =
    confirmNewPassword.length > 0 && newPassword === confirmNewPassword;
  const isNewPasswordValid =
    isNewPassCapital &&
    isNewPassMin8 &&
    isNewPassMax72 &&
    isConfirmNewPasswordMatch;

  // Kembali ke Beranda (paling atas) Landing Page
  const handleBackToLanding = () => {
    window.history.replaceState(
      null,
      "",
      window.location.pathname + window.location.search,
    );
    window.scrollTo({ top: 0, behavior: "auto" });
    if (onGoToHome) {
      onGoToHome();
    }
  };

  // Switch antara tab Masuk & Daftar
  const handleToggleAuthMode = () => {
    setIsRegister((prev) => !prev);
    setErrorMessage("");
    setConfirmPassword("");
    setShowConfirmPassword(false);
  };

  // Deteksi event PASSWORD_RECOVERY (fallback jika tautan recovery lama masih dipakai)
  useEffect(() => {
    let isMounted = true;
    const hasRecoveryUrl =
      window.location.hash.includes("type=recovery") ||
      window.location.search.includes("type=recovery");
    const hasRecoveryFlag =
      sessionStorage.getItem("password_recovery_mode") === "true";

    if (hasRecoveryUrl) {
      sessionStorage.setItem("password_recovery_mode", "true");
      setForgotStep("new_password");
      setShowForgotModal(true);
    } else if (hasRecoveryFlag) {
      supabase.auth
        .getSession()
        .then(({ data }) => {
          if (!isMounted) return;
          if (data?.session) {
            setForgotStep("new_password");
            setShowForgotModal(true);
          } else {
            sessionStorage.removeItem("password_recovery_mode");
          }
        })
        .catch(() => {
          sessionStorage.removeItem("password_recovery_mode");
        });
    }

    const { data: authListener } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") {
        sessionStorage.setItem("password_recovery_mode", "true");
        setForgotStep("new_password");
        setShowForgotModal(true);
      }
    });

    return () => {
      isMounted = false;
      authListener?.subscription?.unsubscribe();
    };
  }, []);

  // Buka Modal Lupa Kata Sandi dengan auto-fill email dari form Login
  const handleOpenForgotModal = () => {
    const trimmed = email.trim().toLowerCase();
    setForgotEmail(trimmed.includes("@") ? trimmed : "");
    setOtpCode("");
    setNewPassword("");
    setConfirmNewPassword("");
    setShowNewPassword(false);
    setShowConfirmNewPassword(false);
    setForgotError("");
    setForgotStep("email");
    setShowForgotModal(true);
  };

  // Tutup Modal Lupa Kata Sandi & bersihkan sesi recovery sementara jika dibatalkan
  const handleCloseForgotModal = async () => {
    if (forgotLoading || resendLoading || resetLoading) return;
    const wasRecoveryStep = forgotStep === "new_password";

    setShowForgotModal(false);
    setForgotError("");
    setOtpCode("");
    setNewPassword("");
    setConfirmNewPassword("");
    setShowNewPassword(false);
    setShowConfirmNewPassword(false);
    setForgotStep("email");

    if (wasRecoveryStep) {
      sessionStorage.removeItem("password_recovery_mode");
      window.history.replaceState(
        null,
        "",
        window.location.pathname + window.location.search,
      );
      try {
        await supabase.auth.signOut({ scope: "local" });
      } catch {
        // Abaikan jika sesi sudah tidak aktif
      }
    }
  };

  // Login / Register dengan Email & Password
  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setErrorMessage("");

    try {
      if (isRegister) {
        const cleanFullName = fullName.trim();
        if (!cleanFullName) {
          setErrorMessage("Nama lengkap wajib diisi.");
          setLoading(false);
          return;
        }

        if (!isFirstCharCapital || !isMin8Chars || !isMax72Bytes) {
          setErrorMessage(
            "Kata sandi wajib diawali huruf besar (kapital), minimal 8 karakter, dan maksimal 72 karakter.",
          );
          setLoading(false);
          return;
        }

        if (password !== confirmPassword) {
          setErrorMessage("Konfirmasi kata sandi tidak cocok.");
          setLoading(false);
          return;
        }

        const cleanEmail = email.trim().toLowerCase();
        if (!EMAIL_REGEX.test(cleanEmail)) {
          setErrorMessage(
            "Pendaftaran akun user wajib menggunakan alamat email lengkap (contoh: nama@gmail.com).",
          );
          setLoading(false);
          return;
        }

        // 1. SET PENANDA BAHWA SEDANG REGISTRASI
        sessionStorage.setItem("just_registered", "true");

        try {
          // 2. BUAT AKUN DI SUPABASE
          const { data, error } = await supabase.auth.signUp({
            email: cleanEmail,
            password: password,
            options: {
              data: {
                full_name: cleanFullName,
              },
            },
          });
          if (error) throw error;

          // Deteksi email sudah terdaftar saat mode Confirm Email aktif
          if (
            Array.isArray(data?.user?.identities) &&
            data.user.identities.length === 0
          ) {
            setErrorMessage(
              "Email ini sudah terdaftar. Silakan langsung masuk atau klik Lupa Kata Sandi.",
            );
            return;
          }

          const hasSession = Boolean(data?.session);

          // Hanya kirim kolom non-sensitif (tanpa role/is_vip) bila sesi sudah aktif.
          // Idealnya baris profiles dibuat otomatis oleh trigger handle_new_user di DB.
          if (hasSession && data?.user?.id) {
            const { error: profileError } = await supabase
              .from("profiles")
              .upsert(
                {
                  id: data.user.id,
                  email: cleanEmail,
                  full_name: cleanFullName,
                },
                { onConflict: "id", ignoreDuplicates: true },
              );
            if (profileError) {
              console.error("Gagal menyimpan profil:", profileError.message);
            }
          }

          // 3. BATALKAN SESI OTOMATIS (hanya jika signUp langsung membuat sesi)
          if (hasSession) {
            await supabase.auth.signOut({ scope: "local" });
          }

          // 4. ALIHKAN FORM KE TAB "MASUK"
          setIsRegister(false);
          setEmail(cleanEmail);
          setPassword("");
          setConfirmPassword("");
          setShowPassword(false);
          setShowConfirmPassword(false);

          // 5. TAMPILKAN MODAL SUKSES SESUAI STATUS VERIFIKASI EMAIL
          setSuccessModal({
            open: true,
            title: "REGISTRASI BERHASIL",
            message: hasSession
              ? `Akun ${cleanEmail} telah berhasil dibuat! Silakan masukkan kata sandi Anda pada kolom Masuk.`
              : `Akun ${cleanEmail} berhasil dibuat! Silakan cek kotak masuk atau folder spam email Anda untuk verifikasi sebelum masuk.`,
          });
        } finally {
          sessionStorage.removeItem("just_registered");
        }
      } else {
        // PROSES LOGIN MANUAL
        const rawInput = email.trim();

        // Hanya username admin yang boleh login tanpa @domain (tambah entri lain jika perlu)
        const ADMIN_USERNAME_EMAIL_MAP = new Map([
          ["adminimam", "adminimam@gmail.com"],
        ]);

        const normalizedInput = rawInput.trim().toLowerCase();
        let loginEmail = "";

        if (!normalizedInput.includes("@")) {
          const mappedAdminEmail =
            ADMIN_USERNAME_EMAIL_MAP.get(normalizedInput);
          if (!mappedAdminEmail) {
            setErrorMessage(
              "Masukkan alamat email lengkap yang valid (contoh: nama@gmail.com).",
            );
            setLoading(false);
            return;
          }
          loginEmail = mappedAdminEmail;
        } else {
          if (!EMAIL_REGEX.test(normalizedInput)) {
            setErrorMessage(
              "Masukkan alamat email lengkap yang valid (contoh: nama@gmail.com).",
            );
            setLoading(false);
            return;
          }
          loginEmail = normalizedInput;
        }

        const { data, error } = await supabase.auth.signInWithPassword({
          email: loginEmail,
          password: password,
        });
        if (error) throw error;

        try {
          if (rememberMe) {
            localStorage.setItem("gym_remember_me", "true");
            localStorage.setItem("gym_remembered_email", rawInput);
          } else {
            localStorage.removeItem("gym_remember_me");
            localStorage.removeItem("gym_remembered_email");
          }
        } catch {
          // Abaikan jika penyimpanan lokal tidak tersedia
        }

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
      if (isRegister) {
        sessionStorage.removeItem("just_registered");
      }
      setErrorMessage(translateAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  // ==================== LUPA KATA SANDI — TAHAP 1: KIRIM KODE OTP ====================
  const handleForgotEmailSubmit = async (e) => {
    e.preventDefault();
    const cleanForgotEmail = forgotEmail.trim().toLowerCase();
    if (!cleanForgotEmail || !EMAIL_REGEX.test(cleanForgotEmail)) {
      setForgotError(
        "Masukkan alamat email lengkap yang valid (contoh: nama@gmail.com).",
      );
      return;
    }

    setForgotLoading(true);
    setForgotError("");
    setErrorMessage("");

    try {
      const { error } =
        await supabase.auth.resetPasswordForEmail(cleanForgotEmail);
      if (error) throw error;

      setForgotEmail(cleanForgotEmail);
      setOtpCode("");
      setResendCooldown(60);
      setForgotStep("otp");

      setSuccessModal({
        open: true,
        title: "KODE OTP TERKIRIM",
        message: `Jika email ${cleanForgotEmail} terdaftar, kode OTP 6 digit telah dikirimkan. Silakan periksa kotak masuk atau folder spam Anda.`,
      });
    } catch (err) {
      setForgotError(translateAuthError(err));
    } finally {
      setForgotLoading(false);
    }
  };

  // Kirim Ulang Kode OTP (Tahap 2)
  const handleResendOtp = async () => {
    if (resendCooldown > 0 || resendLoading || forgotLoading) return;
    const cleanForgotEmail = forgotEmail.trim().toLowerCase();
    if (!cleanForgotEmail) return;

    setResendLoading(true);
    setForgotError("");

    try {
      const { error } =
        await supabase.auth.resetPasswordForEmail(cleanForgotEmail);
      if (error) throw error;

      setOtpCode("");
      setResendCooldown(60);
      setSuccessModal({
        open: true,
        title: "KODE OTP DIKIRIM ULANG",
        message: `Kode OTP baru telah dikirimkan jika email ${cleanForgotEmail} terdaftar. Silakan periksa kotak masuk atau folder spam Anda.`,
      });
    } catch (err) {
      setForgotError(translateAuthError(err));
    } finally {
      setResendLoading(false);
    }
  };

  // ==================== LUPA KATA SANDI — TAHAP 2: VERIFIKASI OTP ====================
  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    const cleanToken = otpCode.replace(/\D/g, "").trim();
    if (cleanToken.length !== 6) {
      setForgotError("Masukkan 6 digit kode OTP yang diterima di email Anda.");
      return;
    }

    setForgotLoading(true);
    setForgotError("");

    try {
      // Penanda agar App.jsx tidak otomatis menutup modal saat sesi recovery aktif
      sessionStorage.setItem("password_recovery_mode", "true");

      const { error } = await supabase.auth.verifyOtp({
        email: forgotEmail.trim().toLowerCase(),
        token: cleanToken,
        type: "recovery",
      });
      if (error) throw error;

      setOtpCode("");
      setForgotStep("new_password");

      setSuccessModal({
        open: true,
        title: "VERIFIKASI BERHASIL",
        message:
          "Kode OTP valid! Silakan buat kata sandi baru untuk mengamankan akun Anda.",
      });
    } catch (err) {
      sessionStorage.removeItem("password_recovery_mode");
      setForgotError(translateAuthError(err));
    } finally {
      setForgotLoading(false);
    }
  };

  // ==================== LUPA KATA SANDI — TAHAP 3: SIMPAN KATA SANDI BARU ====================
  const handleUpdateRecoveredPassword = async (e) => {
    e.preventDefault();
    if (!isNewPassCapital || !isNewPassMin8 || !isNewPassMax72) {
      setForgotError(
        "Kata sandi baru wajib diawali huruf besar, minimal 8 karakter, dan maksimal 72 karakter.",
      );
      return;
    }

    if (newPassword !== confirmNewPassword) {
      setForgotError("Konfirmasi kata sandi baru tidak cocok.");
      return;
    }

    setResetLoading(true);
    setForgotError("");

    try {
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });
      if (error) throw error;

      try {
        await supabase.auth.signOut();
      } catch {
        // Password sudah berubah; tetap lanjut bersihkan sesi lokal/state UI
      }
      sessionStorage.removeItem("password_recovery_mode");
      window.history.replaceState(
        null,
        "",
        window.location.pathname + window.location.search,
      );

      const savedEmail = forgotEmail.trim().toLowerCase();

      setShowForgotModal(false);
      setForgotStep("email");
      setOtpCode("");
      setNewPassword("");
      setConfirmNewPassword("");
      setShowNewPassword(false);
      setShowConfirmNewPassword(false);
      setIsRegister(false);
      if (savedEmail) {
        setEmail(savedEmail);
      }
      setPassword("");

      setSuccessModal({
        open: true,
        title: "KATA SANDI DIPERBARUI",
        message:
          "Kata sandi Anda berhasil diubah! Silakan masuk kembali menggunakan kata sandi baru Anda.",
      });
    } catch (err) {
      setForgotError(translateAuthError(err));
    } finally {
      setResetLoading(false);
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
      setErrorMessage(translateAuthError(err));
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex flex-col lg:flex-row font-sans selection:bg-emerald-500 selection:text-[#0A0A0A] overflow-x-hidden">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:ital,wght@0,300..800;1,300..800&display=swap');
        .font-sans-clean { font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif; }

        @keyframes fadeSlideUp {
          from {
            opacity: 0;
            transform: translateY(18px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        @keyframes cardAppear {
          from {
            opacity: 0;
            transform: translateY(24px) scale(0.97);
          }
          to {
            opacity: 1;
            transform: translateY(0) scale(1);
          }
        }

        @keyframes formSwitch {
          from {
            opacity: 0;
            transform: translateY(10px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        @keyframes fieldExpand {
          from {
            opacity: 0;
            transform: translateY(-8px) scale(0.98);
          }
          to {
            opacity: 1;
            transform: translateY(0) scale(1);
          }
        }

        @keyframes backdropFade {
          from { opacity: 0; }
          to { opacity: 1; }
        }

        @keyframes modalPop {
          from {
            opacity: 0;
            transform: translateY(18px) scale(0.94);
          }
          to {
            opacity: 1;
            transform: translateY(0) scale(1);
          }
        }

        .animate-login-1 { animation: fadeSlideUp 0.6s cubic-bezier(0.16, 1, 0.3, 1) both; }
        .animate-login-2 { animation: fadeSlideUp 0.65s cubic-bezier(0.16, 1, 0.3, 1) 0.1s both; }
        .animate-login-3 { animation: fadeSlideUp 0.65s cubic-bezier(0.16, 1, 0.3, 1) 0.2s both; }
        .animate-login-4 { animation: fadeSlideUp 0.65s cubic-bezier(0.16, 1, 0.3, 1) 0.3s both; }
        .animate-card-enter { animation: cardAppear 0.7s cubic-bezier(0.16, 1, 0.3, 1) 0.08s both; }
        .animate-form-switch { animation: formSwitch 0.38s cubic-bezier(0.16, 1, 0.3, 1) both; }
        .animate-field-expand { animation: fieldExpand 0.35s cubic-bezier(0.16, 1, 0.3, 1) both; }
        .animate-backdrop-fade { animation: backdropFade 0.25s ease-out both; }
        .animate-modal-pop { animation: modalPop 0.35s cubic-bezier(0.16, 1, 0.3, 1) both; }
      `}</style>

      {/* ==================== PANEL KIRI (BRANDING) ==================== */}
      <div className="hidden lg:flex lg:w-1/2 bg-[#0A0A0A] text-[#F9F8F3] p-8 lg:p-16 flex-col justify-between border-b lg:border-b-0 lg:border-r border-stone-800/80 relative overflow-hidden min-h-screen font-sans-clean">
        <div className="absolute -top-24 -left-24 w-96 h-96 bg-emerald-500/10 rounded-full blur-[120px] pointer-events-none"></div>

        {/* BAR ATAS PANEL KIRI: TOMBOL KEMBALI */}
        <div className="flex items-center z-10 relative -top-2 sm:-top-4 lg:-top-9 -ml-2 lg:-ml-7 animate-login-1">
          <button
            type="button"
            onClick={handleBackToLanding}
            className="inline-flex items-center gap-1.5 text-stone-200 hover:text-[#0A0A0A] bg-stone-900/90 hover:bg-emerald-400 border border-stone-800 hover:border-emerald-400 px-4 py-2 rounded-full text-xs font-bold transition-all shadow-md active:scale-95 cursor-pointer"
          >
            <span>←</span>
            <span>Kembali</span>
          </button>
        </div>

        <div className="space-y-6 z-10 my-auto py-8 max-w-lg">
          {/* LOGO GYM STATIS */}
          <div className="animate-login-1 flex items-center space-x-3 select-none pointer-events-none">
            <TransparentGymLogo className="w-10 h-10 object-contain" />
            <span className="text-2xl font-black tracking-widest text-[#F9F8F3]">
              GYM<span className="text-emerald-400">.</span>
            </span>
          </div>

          <div className="animate-login-1 inline-flex items-center space-x-2 bg-emerald-500/10 border border-emerald-500/20 px-3.5 py-1.5 rounded-full">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
            <span className="text-[10px] lg:text-xs font-extrabold uppercase tracking-widest text-emerald-400">
              Transformasi Kebugaran Terpusat
            </span>
          </div>

          <h1 className="animate-login-2 text-4xl lg:text-6xl font-black tracking-tight text-[#F9F8F3] leading-[1.05] uppercase">
            Transformasi fisik <br />
            dimulai <span className="text-emerald-400 italic">di sini.</span>
          </h1>

          <p className="animate-login-3 text-stone-400 text-xs sm:text-sm font-medium leading-relaxed">
            Satukan jadwal latihan, analisis nutrisi, dan konsultasi cerdas
            berbasis AI dalam satu ruang yang terstruktur dan profesional.
          </p>

          <div className="animate-login-4 bg-stone-900/90 border border-stone-800 p-5 rounded-2xl backdrop-blur-md shadow-2xl space-y-3 mt-8">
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

        <div className="text-xs text-stone-500 z-10 font-medium animate-login-4">
          © 2026 Gym AI Platform. All rights reserved.
        </div>
      </div>

      {/* ==================== PANEL KANAN (FORM FORMULIR) ==================== */}
      <div className="w-full lg:w-1/2 bg-[#EAE6DF] text-[#0A0A0A] p-6 sm:p-10 lg:p-12 flex flex-col justify-between min-h-screen relative overflow-hidden font-sans-clean">
        <div className="absolute top-1/4 right-1/4 w-80 h-80 bg-emerald-400/30 rounded-full blur-[120px] pointer-events-none"></div>
        <div className="absolute bottom-1/4 left-1/4 w-96 h-96 bg-white/70 rounded-full blur-[100px] pointer-events-none"></div>

        {/* BAR NAVIGASI ATAS: SWITCH MASUK / DAFTAR */}
        <div className="flex justify-end items-center text-xs font-semibold z-10 relative -top-2 sm:-top-4 lg:-top-5 lg:-mr-3 animate-login-1">
          <span className="text-stone-600 mr-2">
            {isRegister ? "Sudah punya akun?" : "Belum punya akun?"}
          </span>
          <button
            type="button"
            onClick={handleToggleAuthMode}
            className="text-emerald-600 hover:text-emerald-700 font-bold transition-all active:scale-95 cursor-pointer"
          >
            {isRegister ? "Masuk" : "Daftar sekarang"}
          </button>
        </div>

        {/* CARD FORM */}
        <div className="animate-card-enter max-w-md w-full mx-auto my-auto z-10 bg-[#F9F8F3]/85 backdrop-blur-2xl border border-white/80 p-7 sm:p-9 rounded-3xl shadow-[0_20px_60px_rgba(0,0,0,0.08)] space-y-5 transition-all">
          <div
            key={isRegister ? "header-register" : "header-login"}
            className="space-y-1.5 animate-form-switch"
          >
            <span className="text-[10px] text-emerald-600 font-extrabold uppercase tracking-[0.25em] block">
              {isRegister ? "Registrasi Member" : "Selamat Datang Kembali"}
            </span>
            <h2 className="text-2xl sm:text-3xl font-black text-[#0A0A0A] tracking-tight">
              {isRegister ? "Buat Akun Baru" : "Masuk ke Akunmu"}
            </h2>
            <p className="text-stone-500 text-xs font-medium leading-relaxed">
              {isRegister
                ? "Daftarkan akun member baru untuk mengakses panduan alat, log nutrisi, dan absensi QR."
                : "Lanjutkan progres latihan dan terhubung kembali dengan sistem kebugaranmu."}
            </p>
          </div>

          {errorMessage && (
            <div className="animate-field-expand bg-red-50 border border-red-200 text-red-600 text-xs font-bold p-3 rounded-xl flex items-center space-x-2">
              <span>⚠️</span>
              <span>{errorMessage}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {isRegister && (
              <div className="space-y-1 animate-field-expand">
                <label className="text-[#0A0A0A] text-xs font-bold block">
                  Nama Lengkap
                </label>
                <input
                  type="text"
                  required
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Nama lengkap Anda"
                  className="w-full bg-white/80 border border-stone-200 rounded-xl px-4 py-3 text-xs text-[#0A0A0A] focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition-all font-medium placeholder-stone-400"
                />
              </div>
            )}

            <div className="space-y-1">
              <label className="text-[#0A0A0A] text-xs font-bold block">
                Alamat Email
              </label>
              <input
                type={isRegister ? "email" : "text"}
                required
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@gmail.com"
                className="w-full bg-white/80 border border-stone-200 rounded-xl px-4 py-3 text-xs text-[#0A0A0A] focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition-all font-medium placeholder-stone-400"
              />
              {isRegister && (
                <p className="text-[10px] text-stone-500 font-medium pt-0.5 leading-snug">
                  Gunakan email aktif agar dapat menerima kode OTP jika lupa
                  kata sandi.
                </p>
              )}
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
                  autoComplete={
                    isRegister ? "new-password" : "current-password"
                  }
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className={`w-full bg-white/80 border rounded-xl px-4 py-3 text-xs text-[#0A0A0A] focus:outline-none transition-all font-medium placeholder-stone-400 pr-16 ${
                    isRegister && password.length > 0
                      ? isFirstCharCapital && isMin8Chars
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
                <div className="animate-field-expand pt-1.5 space-y-1 bg-stone-100/60 p-2.5 rounded-xl border border-stone-200/60">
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

            {/* FIELD KONFIRMASI KATA SANDI (KHUSUS DAFTAR) */}
            {isRegister && (
              <div className="space-y-1 animate-field-expand">
                <label className="text-[#0A0A0A] text-xs font-bold block">
                  Konfirmasi Kata Sandi
                </label>
                <div className="relative">
                  <input
                    type={showConfirmPassword ? "text" : "password"}
                    required
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Ulangi kata sandi Anda"
                    className={`w-full bg-white/80 border rounded-xl px-4 py-3 text-xs text-[#0A0A0A] focus:outline-none transition-all font-medium placeholder-stone-400 pr-16 ${
                      confirmPassword.length > 0
                        ? isConfirmPasswordMatch
                          ? "border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                          : "border-red-400 focus:ring-2 focus:ring-red-400/20"
                        : "border-stone-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    className="absolute right-4 top-1/2 -translate-y-1/2 text-[10px] font-bold text-emerald-600 hover:text-emerald-700 uppercase tracking-wider cursor-pointer"
                  >
                    {showConfirmPassword ? "Tutup" : "Lihat"}
                  </button>
                </div>
                {confirmPassword.length > 0 && (
                  <p
                    className={`text-[10px] font-bold flex items-center space-x-1.5 pt-0.5 ${
                      isConfirmPasswordMatch
                        ? "text-emerald-600"
                        : "text-red-500"
                    }`}
                  >
                    <span>{isConfirmPasswordMatch ? "✓" : "✕"}</span>
                    <span>
                      {isConfirmPasswordMatch
                        ? "Kata sandi cocok"
                        : "Kata sandi tidak cocok"}
                    </span>
                  </p>
                )}
              </div>
            )}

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
                  onClick={handleOpenForgotModal}
                  className="font-bold text-emerald-600 hover:text-emerald-700 transition-all active:scale-95 cursor-pointer"
                >
                  Lupa kata sandi?
                </button>
              )}
            </div>

            <button
              type="submit"
              disabled={loading || (isRegister && !isPasswordValid)}
              className="w-full bg-emerald-500 hover:bg-emerald-400 text-[#0A0A0A] font-extrabold py-3.5 rounded-xl text-xs transition-all shadow-lg shadow-emerald-500/20 tracking-wider uppercase mt-2 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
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
            className="w-full bg-white hover:bg-stone-50 border border-stone-200 text-[#0A0A0A] font-bold text-xs py-3 rounded-xl transition-all flex items-center justify-center space-x-2.5 shadow-sm active:scale-[0.98] disabled:opacity-50 cursor-pointer"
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

        <div className="text-center text-[10px] text-stone-500 font-medium pt-4 z-10 animate-login-4">
          Dengan masuk, kamu menyetujui Syarat Layanan dan Kebijakan Privasi.
        </div>
      </div>

      {/* MODAL LUPA KATA SANDI 3 TAHAP (INPUT EMAIL -> VERIFIKASI OTP -> SANDI BARU) */}
      {showForgotModal && (
        <div
          onClick={forgotStep === "email" ? handleCloseForgotModal : undefined}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 font-sans-clean animate-backdrop-fade"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-modal-pop bg-[#F9F8F3] border border-stone-200 rounded-3xl p-7 max-w-md w-full shadow-2xl space-y-5"
          >
            {/* Header Modal */}
            <div className="flex justify-between items-center border-b border-stone-200 pb-3">
              <div>
                <span className="text-[10px] font-extrabold text-emerald-600 uppercase tracking-widest block">
                  {forgotStep === "email"
                    ? "PEMULIHAN AKUN — TAHAP 1/3"
                    : forgotStep === "otp"
                      ? "VERIFIKASI KODE — TAHAP 2/3"
                      : "ATUR ULANG KEAMANAN — TAHAP 3/3"}
                </span>
                <h3 className="text-lg font-black text-[#0A0A0A]">
                  {forgotStep === "email"
                    ? "Lupa Kata Sandi?"
                    : forgotStep === "otp"
                      ? "Masukkan Kode OTP"
                      : "Buat Kata Sandi Baru"}
                </h3>
              </div>
              <button
                type="button"
                onClick={handleCloseForgotModal}
                className="w-8 h-8 rounded-full bg-stone-200 text-stone-600 hover:bg-stone-300 flex items-center justify-center font-bold text-xs active:scale-90 transition-transform cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Indikator Progres 3 Tahap */}
            <div className="flex items-center gap-2">
              {["Email", "OTP", "Sandi Baru"].map((label, idx) => {
                const stepOrder = ["email", "otp", "new_password"];
                const currentIdx = stepOrder.indexOf(forgotStep);
                const isActive = idx === currentIdx;
                const isDone = idx < currentIdx;

                return (
                  <div key={label} className="flex-1 space-y-1">
                    <div
                      className={`h-1.5 rounded-full transition-all ${
                        isDone || isActive ? "bg-emerald-500" : "bg-stone-200"
                      }`}
                    />
                    <span
                      className={`text-[9px] font-extrabold uppercase tracking-wider block text-center ${
                        isActive
                          ? "text-emerald-600"
                          : isDone
                            ? "text-stone-600"
                            : "text-stone-400"
                      }`}
                    >
                      {idx + 1}. {label}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Pesan Error Inline */}
            {forgotError && (
              <div className="animate-field-expand bg-red-50 border border-red-200 text-red-600 text-xs font-bold p-3 rounded-xl flex items-center space-x-2">
                <span>⚠️</span>
                <span>{forgotError}</span>
              </div>
            )}

            {/* TAHAP 1: INPUT EMAIL */}
            {forgotStep === "email" && (
              <form
                onSubmit={handleForgotEmailSubmit}
                className="space-y-4 animate-form-switch"
              >
                <p className="text-xs text-stone-600 leading-relaxed font-medium">
                  Masukkan alamat email aktif yang terdaftar. Kami akan
                  mengirimkan 6 digit kode OTP untuk verifikasi pemulihan akun.
                </p>

                <div>
                  <label className="text-xs font-bold text-[#0A0A0A] block mb-1">
                    Alamat Email Terdaftar
                  </label>
                  <input
                    type="email"
                    required
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    autoComplete="email"
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    placeholder="nama@gmail.com"
                    className="w-full bg-white border border-stone-300 rounded-xl px-4 py-3 text-xs text-[#0A0A0A] focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 font-medium"
                  />
                </div>

                <div className="flex items-center space-x-3 pt-2">
                  <button
                    type="button"
                    onClick={handleCloseForgotModal}
                    className="flex-1 bg-stone-200 hover:bg-stone-300 text-stone-800 font-bold py-3 rounded-xl text-xs transition-all uppercase tracking-wider active:scale-95 cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={forgotLoading}
                    className="flex-1 bg-emerald-500 hover:bg-emerald-400 text-[#0A0A0A] font-extrabold py-3 rounded-xl text-xs transition-all shadow-md uppercase tracking-wider disabled:opacity-50 active:scale-95 cursor-pointer"
                  >
                    {forgotLoading ? "Mengirim..." : "Kirim Kode OTP"}
                  </button>
                </div>
              </form>
            )}

            {/* TAHAP 2: VERIFIKASI 6 DIGIT OTP */}
            {forgotStep === "otp" && (
              <form
                onSubmit={handleVerifyOtp}
                className="space-y-4 animate-form-switch"
              >
                <p className="text-xs text-stone-600 leading-relaxed font-medium">
                  Masukkan 6 digit kode OTP yang dikirim ke{" "}
                  <span className="font-bold text-[#0A0A0A] break-all">
                    {forgotEmail}
                  </span>
                  .
                </p>

                <div>
                  <label className="text-xs font-bold text-[#0A0A0A] block mb-1.5">
                    Kode OTP (6 Digit)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    required
                    value={otpCode}
                    onChange={(e) =>
                      setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                    }
                    placeholder="••••••"
                    className="w-full bg-white border border-stone-300 rounded-xl px-4 py-3.5 text-center text-xl font-black tracking-[0.55em] text-[#0A0A0A] focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 placeholder-stone-300"
                  />
                </div>

                <div className="flex items-center justify-between text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => {
                      setForgotError("");
                      setOtpCode("");
                      setForgotStep("email");
                    }}
                    className="text-stone-500 hover:text-[#0A0A0A] transition-colors cursor-pointer"
                  >
                    ← Ganti Email
                  </button>
                  <button
                    type="button"
                    onClick={handleResendOtp}
                    disabled={resendCooldown > 0 || resendLoading}
                    className="text-emerald-600 hover:text-emerald-700 disabled:text-stone-400 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    {resendLoading
                      ? "Mengirim ulang..."
                      : resendCooldown > 0
                        ? `Kirim ulang (${resendCooldown}d)`
                        : "Kirim ulang OTP"}
                  </button>
                </div>

                <div className="flex items-center space-x-3 pt-2">
                  <button
                    type="button"
                    onClick={handleCloseForgotModal}
                    className="flex-1 bg-stone-200 hover:bg-stone-300 text-stone-800 font-bold py-3 rounded-xl text-xs transition-all uppercase tracking-wider active:scale-95 cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={forgotLoading || otpCode.length !== 6}
                    className="flex-1 bg-emerald-500 hover:bg-emerald-400 text-[#0A0A0A] font-extrabold py-3 rounded-xl text-xs transition-all shadow-md uppercase tracking-wider disabled:opacity-50 active:scale-95 cursor-pointer"
                  >
                    {forgotLoading ? "Memverifikasi..." : "Verifikasi OTP"}
                  </button>
                </div>
              </form>
            )}

            {/* TAHAP 3: BUAT KATA SANDI BARU + KONFIRMASI */}
            {forgotStep === "new_password" && (
              <form
                onSubmit={handleUpdateRecoveredPassword}
                className="space-y-4 animate-form-switch"
              >
                <p className="text-xs text-stone-600 leading-relaxed font-medium">
                  Masukkan kata sandi baru untuk akun Anda sesuai ketentuan
                  keamanan berikut.
                </p>

                <div>
                  <label className="text-xs font-bold text-[#0A0A0A] block mb-1">
                    Kata Sandi Baru
                  </label>
                  <div className="relative">
                    <input
                      type={showNewPassword ? "text" : "password"}
                      required
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="••••••••"
                      className={`w-full bg-white border rounded-xl px-4 py-3 text-xs text-[#0A0A0A] focus:outline-none font-medium pr-16 transition-all ${
                        newPassword.length > 0
                          ? isNewPassCapital && isNewPassMin8
                            ? "border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                            : "border-red-400 focus:ring-2 focus:ring-red-400/20"
                          : "border-stone-300 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword(!showNewPassword)}
                      className="absolute right-4 top-1/2 -translate-y-1/2 text-[10px] font-bold text-emerald-600 hover:text-emerald-700 uppercase tracking-wider cursor-pointer"
                    >
                      {showNewPassword ? "Tutup" : "Lihat"}
                    </button>
                  </div>

                  <div className="pt-2 mt-2 space-y-1 bg-stone-100/80 p-2.5 rounded-xl border border-stone-200/70">
                    <p className="text-[10px] font-extrabold text-stone-500 uppercase tracking-wider mb-1">
                      Syarat Kata Sandi:
                    </p>
                    <p
                      className={`text-[10px] font-bold flex items-center space-x-1.5 ${
                        newPassword.length === 0
                          ? "text-stone-400"
                          : isNewPassCapital
                            ? "text-emerald-600"
                            : "text-red-500"
                      }`}
                    >
                      <span>
                        {newPassword.length === 0
                          ? "○"
                          : isNewPassCapital
                            ? "✓"
                            : "✕"}
                      </span>
                      <span>Diawali dengan huruf besar (kapital)</span>
                    </p>
                    <p
                      className={`text-[10px] font-bold flex items-center space-x-1.5 ${
                        newPassword.length === 0
                          ? "text-stone-400"
                          : isNewPassMin8
                            ? "text-emerald-600"
                            : "text-red-500"
                      }`}
                    >
                      <span>
                        {newPassword.length === 0
                          ? "○"
                          : isNewPassMin8
                            ? "✓"
                            : "✕"}
                      </span>
                      <span>Minimal 8 karakter (huruf/angka)</span>
                    </p>
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold text-[#0A0A0A] block mb-1">
                    Konfirmasi Kata Sandi Baru
                  </label>
                  <div className="relative">
                    <input
                      type={showConfirmNewPassword ? "text" : "password"}
                      required
                      autoComplete="new-password"
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      placeholder="Ulangi kata sandi baru"
                      className={`w-full bg-white border rounded-xl px-4 py-3 text-xs text-[#0A0A0A] focus:outline-none font-medium pr-16 transition-all ${
                        confirmNewPassword.length > 0
                          ? isConfirmNewPasswordMatch
                            ? "border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                            : "border-red-400 focus:ring-2 focus:ring-red-400/20"
                          : "border-stone-300 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setShowConfirmNewPassword(!showConfirmNewPassword)
                      }
                      className="absolute right-4 top-1/2 -translate-y-1/2 text-[10px] font-bold text-emerald-600 hover:text-emerald-700 uppercase tracking-wider cursor-pointer"
                    >
                      {showConfirmNewPassword ? "Tutup" : "Lihat"}
                    </button>
                  </div>
                  {confirmNewPassword.length > 0 && (
                    <p
                      className={`text-[10px] font-bold flex items-center space-x-1.5 pt-1 ${
                        isConfirmNewPasswordMatch
                          ? "text-emerald-600"
                          : "text-red-500"
                      }`}
                    >
                      <span>{isConfirmNewPasswordMatch ? "✓" : "✕"}</span>
                      <span>
                        {isConfirmNewPasswordMatch
                          ? "Kata sandi cocok"
                          : "Kata sandi tidak cocok"}
                      </span>
                    </p>
                  )}
                </div>

                <div className="flex items-center space-x-3 pt-1">
                  <button
                    type="button"
                    onClick={handleCloseForgotModal}
                    className="flex-1 bg-stone-200 hover:bg-stone-300 text-stone-800 font-bold py-3.5 rounded-xl text-xs transition-all uppercase tracking-wider active:scale-95 cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={resetLoading || !isNewPasswordValid}
                    className="flex-1 bg-emerald-500 hover:bg-emerald-400 text-[#0A0A0A] font-extrabold py-3.5 rounded-xl text-xs transition-all shadow-md uppercase tracking-wider disabled:opacity-50 disabled:cursor-not-allowed active:scale-95 cursor-pointer"
                  >
                    {resetLoading ? "Menyimpan..." : "Simpan Sandi Baru"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* MODAL SUKSES KONFIRMASI (DI ATAS MODAL OTP) */}
      {successModal.open && (
        <div
          onClick={() =>
            setSuccessModal({ open: false, title: "", message: "" })
          }
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-backdrop-fade"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-modal-pop bg-[#F9F8F3] border border-stone-200 rounded-3xl p-6 max-w-sm w-full shadow-2xl space-y-4 text-center font-sans-clean"
          >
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
              type="button"
              onClick={() =>
                setSuccessModal({ open: false, title: "", message: "" })
              }
              className="w-full bg-[#0A0A0A] hover:bg-stone-800 text-[#F9F8F3] font-bold py-3 rounded-xl text-xs transition-all uppercase tracking-wider active:scale-95 cursor-pointer"
            >
              Mengerti
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
