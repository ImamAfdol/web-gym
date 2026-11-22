import React, { useState, useEffect, useRef, useCallback } from "react";
import { supabase } from "../lib/supabaseClient";

const GYM_DESK_CODE = "GYM001";
const VALID_GYM_QR_CODES = ["GYM-CHECKIN-MAIN", GYM_DESK_CODE];

const getLocalDateKey = (dateObj = new Date()) => {
  const year = dateObj.getFullYear();
  const month = String(dateObj.getMonth() + 1).padStart(2, "0");
  const day = String(dateObj.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const formatFullIndoDate = (dateStr) => {
  if (!dateStr) return "-";
  const [y, m, d] = dateStr.split("-").map(Number);
  const dateObj = new Date(y, m - 1, d);
  return dateObj.toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
};

const generateMemberId = (accountKey) => {
  if (!accountKey || accountKey === "guest") return "GYM-0001";
  let hash = 0;
  for (let i = 0; i < accountKey.length; i++) {
    hash = (hash * 31 + accountKey.charCodeAt(i)) % 9000;
  }
  return `GYM-${String(1000 + Math.abs(hash)).padStart(4, "0")}`;
};

const mapRowToLog = (row) => ({
  date: row.attendance_date,
  time: row.check_in_time,
  method: row.method || "Scan QR Meja Gym",
});

export default function Attendance({
  isVip = false,
  isAdmin = false,
  userName = "User",
  accountKey = "guest",
  setActiveMenu,
}) {
  const storageKey = `gym_attendance_${accountKey}`;
  const todayKey = getLocalDateKey();
  const memberId = generateMemberId(accountKey);

  const [attendanceLogs, setAttendanceLogs] = useState([]);
  const [isSyncing, setIsSyncing] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [scanMode, setScanMode] = useState("camera"); // "camera" | "manual"
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [manualCode, setManualCode] = useState("");
  const [feedbackMsg, setFeedbackMsg] = useState({ type: "", text: "" });

  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const scanIntervalRef = useRef(null);

  // Sinkronkan riwayat absensi langsung dari tabel attendance_logs berdasarkan user.id
  const syncAttendanceFromServer = useCallback(async () => {
    setIsSyncing(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user) {
        const { data, error } = await supabase
          .from("attendance_logs")
          .select("*")
          .eq("user_id", user.id)
          .order("attendance_date", { ascending: false });

        if (!error && Array.isArray(data)) {
          const mapped = data.map(mapRowToLog);
          setAttendanceLogs(mapped);
          localStorage.setItem(storageKey, JSON.stringify(mapped));
          setIsSyncing(false);
          return mapped;
        }
      }
    } catch (err) {
      console.error("Gagal menyinkronkan absensi dari Supabase:", err);
    }

    // Fallback cache hanya jika offline
    try {
      const raw = localStorage.getItem(storageKey);
      const parsed = raw ? JSON.parse(raw) : [];
      const safeList = Array.isArray(parsed) ? parsed : [];
      setAttendanceLogs(safeList);
      return safeList;
    } catch {
      setAttendanceLogs([]);
      return [];
    } finally {
      setIsSyncing(false);
    }
  }, [storageKey]);

  useEffect(() => {
    syncAttendanceFromServer();
  }, [syncAttendanceFromServer]);

  const stopCamera = () => {
    if (scanIntervalRef.current) {
      clearInterval(scanIntervalRef.current);
      scanIntervalRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setIsCameraActive(false);
  };

  useEffect(() => {
    return () => stopCamera();
  }, []);

  const todayRecord = attendanceLogs.find((item) => item.date === todayKey);
  const isCheckedInToday = Boolean(todayRecord);

  const recordCheckIn = async (methodLabel = "Scan QR Meja Gym") => {
    if (isSubmitting) return;
    const currentDateKey = getLocalDateKey();

    setIsSubmitting(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      // Wajibkan sesi login Supabase agar tidak tersimpan lokal saja
      if (!user) {
        setFeedbackMsg({
          type: "error",
          text: "Sesi akun belum terdeteksi. Silakan logout lalu login ulang agar absensi tersimpan ke akunmu.",
        });
        stopCamera();
        setIsSubmitting(false);
        return;
      }

      const now = new Date();
      const checkInTime = now.toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
      });

      const { error } = await supabase.from("attendance_logs").insert({
        user_id: user.id,
        user_email: user.email || "",
        user_name: userName,
        attendance_date: currentDateKey,
        check_in_time: checkInTime,
        method: methodLabel,
      });

      if (error) {
        // Jika sudah check-in dari browser/HP lain, tarik data terbaru dari server
        if (error.code === "23505") {
          await syncAttendanceFromServer();
          stopCamera();
          setManualCode("");
          setFeedbackMsg({
            type: "info",
            text: "Akunmu sudah tercatat check-in hari ini dari browser atau perangkat lain.",
          });
          setIsSubmitting(false);
          return;
        }
        throw error;
      }

      await syncAttendanceFromServer();
      stopCamera();
      setManualCode("");
      setFeedbackMsg({
        type: "success",
        text: `Check-in berhasil pada pukul ${checkInTime} WIB! Data tersimpan di akunmu dan berlaku di semua browser.`,
      });
    } catch (err) {
      console.error("Error check-in:", err);
      setFeedbackMsg({
        type: "error",
        text: `Gagal menyimpan check-in ke akun${err?.message ? `: ${err.message}` : ". Periksa koneksi internetmu."}`,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const startCameraScanner = async () => {
    if (isCheckedInToday) return;
    setCameraError("");
    setFeedbackMsg({ type: "", text: "" });

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError(
          "Browser ini tidak mendukung akses kamera atau belum menggunakan HTTPS. Gunakan tab Kode Meja.",
        );
        return;
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      streamRef.current = stream;
      setIsCameraActive(true);

      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 100);

      if ("BarcodeDetector" in window) {
        const detector = new window.BarcodeDetector({
          formats: ["qr_code"],
        });

        scanIntervalRef.current = setInterval(async () => {
          if (!videoRef.current || videoRef.current.readyState < 2) return;
          try {
            const barcodes = await detector.detect(videoRef.current);
            if (barcodes.length > 0) {
              const rawValue = (barcodes[0].rawValue || "")
                .trim()
                .toUpperCase();
              if (
                VALID_GYM_QR_CODES.includes(rawValue) ||
                rawValue.startsWith("GYM-")
              ) {
                recordCheckIn("Scan QR Meja Gym");
              }
            }
          } catch {
            // lanjutkan scanning frame berikutnya
          }
        }, 500);
      } else {
        setCameraError(
          "Browser ini belum mendukung pembacaan QR otomatis lewat kamera. Silakan masukkan kode meja di tab Kode Meja.",
        );
      }
    } catch {
      setCameraError(
        "Izin kamera ditolak atau perangkat tidak mendukung kamera. Gunakan tab Kode Meja.",
      );
      setIsCameraActive(false);
    }
  };

  const handleManualSubmit = (e) => {
    e.preventDefault();
    if (isCheckedInToday) return;
    const cleaned = manualCode.trim().toUpperCase();
    if (!cleaned) return;

    if (VALID_GYM_QR_CODES.includes(cleaned)) {
      recordCheckIn("Kode Meja Gym");
    } else {
      setFeedbackMsg({
        type: "error",
        text: "Kode meja tidak valid. Periksa kembali kode yang tertera di kartu QR meja resepsionis.",
      });
    }
  };

  const currentMonthPrefix = todayKey.slice(0, 7);
  const monthCheckInCount = attendanceLogs.filter((item) =>
    item.date.startsWith(currentMonthPrefix),
  ).length;

  const lastVisit = attendanceLogs[0] || null;

  return (
    <div className="space-y-6 font-sans text-stone-900 pb-12 max-w-6xl mx-auto">
      {/* HEADER HALAMAN */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <span className="text-[10px] font-black text-[#047857] uppercase tracking-widest block">
            ABSENSI & QR GYM
          </span>
          <h1 className="text-3xl sm:text-4xl font-serif font-bold text-stone-900 tracking-tight">
            Check-in tanpa{" "}
            <span className="italic font-serif text-[#047857]">antre.</span>
          </h1>
          <p className="text-xs sm:text-sm text-stone-500 max-w-xl">
            Pindai kartu QR yang tersedia di meja resepsionis gym saat tiba,
            kehadiran langsung tersinkron ke akunmu di semua perangkat.
          </p>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={() => setActiveMenu && setActiveMenu("AdminQR")}
            className="px-4 py-2.5 rounded-2xl text-xs font-extrabold bg-stone-900 hover:bg-[#047857] text-white transition-colors cursor-pointer self-start sm:self-end shrink-0"
          >
            Kelola & Cetak QR Meja (Admin) ➔
          </button>
        )}
      </div>

      {/* NOTIFIKASI FEEDBACK */}
      {feedbackMsg.text && (
        <div
          className={`rounded-2xl px-4 py-3.5 text-xs font-bold border flex items-center justify-between gap-3 ${
            feedbackMsg.type === "success"
              ? "bg-[#E3F2ED] border-emerald-300 text-[#047857]"
              : feedbackMsg.type === "error"
                ? "bg-red-50 border-red-200 text-red-700"
                : "bg-stone-100 border-stone-200 text-stone-700"
          }`}
        >
          <span>{feedbackMsg.text}</span>
          <button
            type="button"
            onClick={() => setFeedbackMsg({ type: "", text: "" })}
            className="text-xs font-black opacity-60 hover:opacity-100 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* GRID UTAMA 2 KOLOM */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* KOLOM KIRI: PEMINDAI QR MEJA GYM */}
        <div className="lg:col-span-7 bg-white rounded-3xl p-6 sm:p-7 border border-stone-200/80 shadow-xs space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-100 pb-4">
            <div>
              <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                PEMINDAI LOKASI GYM
              </span>
              <h2 className="text-lg font-serif font-bold text-stone-900">
                Scan QR Meja Resepsionis
              </h2>
            </div>

            <div className="inline-flex bg-stone-100 p-1 rounded-2xl border border-stone-200/70 self-start">
              <button
                type="button"
                onClick={() => {
                  setScanMode("camera");
                  setFeedbackMsg({ type: "", text: "" });
                }}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  scanMode === "camera"
                    ? "bg-white text-[#047857] shadow-2xs"
                    : "text-stone-500 hover:text-stone-800"
                }`}
              >
                Kamera QR
              </button>
              <button
                type="button"
                onClick={() => {
                  stopCamera();
                  setScanMode("manual");
                  setFeedbackMsg({ type: "", text: "" });
                }}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  scanMode === "manual"
                    ? "bg-white text-[#047857] shadow-2xs"
                    : "text-stone-500 hover:text-stone-800"
                }`}
              >
                Kode Meja
              </button>
            </div>
          </div>

          {isSyncing ? (
            <div className="py-14 text-center text-xs font-bold text-stone-400">
              Menyinkronkan status kehadiran akun...
            </div>
          ) : isCheckedInToday ? (
            <div className="bg-[#E3F2ED]/70 border border-emerald-200 rounded-3xl p-8 text-center space-y-4">
              <div className="w-16 h-16 rounded-full bg-[#047857] text-white flex items-center justify-center text-2xl font-black mx-auto shadow-sm">
                ✓
              </div>
              <div className="space-y-1">
                <span className="text-[10px] font-black text-[#047857] uppercase tracking-widest">
                  ABSENSI HARI INI TERCATAT
                </span>
                <h3 className="text-2xl font-serif font-bold text-stone-900">
                  Selamat berlatih, {userName}!
                </h3>
                <p className="text-xs text-stone-600">
                  {formatFullIndoDate(todayRecord.date)} · Masuk pukul{" "}
                  <span className="font-bold text-stone-900">
                    {todayRecord.time} WIB
                  </span>
                </p>
              </div>
              <div className="pt-2 flex items-center justify-center">
                <button
                  type="button"
                  onClick={() =>
                    setActiveMenu && setActiveMenu("AttendanceHistory")
                  }
                  className="bg-[#047857] hover:bg-[#065f46] text-white text-xs font-bold px-6 py-3 rounded-2xl shadow-xs transition-all cursor-pointer"
                >
                  Lihat Kalender Riwayat Hadir ➔
                </button>
              </div>
            </div>
          ) : scanMode === "camera" ? (
            <div className="space-y-4">
              <div className="relative rounded-3xl overflow-hidden bg-stone-950 aspect-[4/3] max-h-[340px] w-full flex flex-col items-center justify-center border border-stone-200">
                {isCameraActive ? (
                  <>
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                      <div className="w-52 h-52 border-2 border-emerald-400 rounded-3xl shadow-[0_0_0_9999px_rgba(0,0,0,0.45)] flex items-center justify-center">
                        <div className="w-full h-0.5 bg-emerald-400 animate-pulse" />
                      </div>
                    </div>
                    <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2">
                      <span className="bg-black/70 text-emerald-300 text-[11px] font-bold px-3 py-1.5 rounded-xl">
                        Arahkan kotak ke QR Meja Gym...
                      </span>
                      <button
                        type="button"
                        onClick={stopCamera}
                        className="bg-white/90 hover:bg-white text-stone-900 text-xs font-bold px-4 py-2 rounded-xl cursor-pointer"
                      >
                        Tutup Kamera
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="p-6 text-center space-y-4 max-w-sm">
                    <div className="w-16 h-16 rounded-2xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-400 flex items-center justify-center mx-auto">
                      <svg
                        className="w-8 h-8"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M3 7V5a2 2 0 012-2h2m10 0h2a2 2 0 012 2v2m0 10v2a2 2 0 01-2 2h-2M7 21H5a2 2 0 01-2-2v-2M7 7h3v3H7V7zm7 0h3v3h-3V7zM7 14h3v3H7v-3zm7 3h3m-3-3h1m2 0v3"
                        />
                      </svg>
                    </div>
                    <div className="space-y-1">
                      <p className="text-sm font-bold text-white">
                        Kamera Pemindai Siap
                      </p>
                      <p className="text-xs text-stone-400 leading-relaxed">
                        Arahkan kamera ke kartu QR yang tertempel di meja
                        resepsionis gym untuk mencatat kehadiranmu.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={startCameraScanner}
                      className="bg-[#047857] hover:bg-[#065f46] text-white font-bold text-xs px-6 py-3 rounded-2xl shadow-md transition-all cursor-pointer"
                    >
                      Aktifkan Kamera & Scan QR
                    </button>
                  </div>
                )}
              </div>

              {cameraError && (
                <div className="bg-amber-50 border border-amber-200 text-amber-800 rounded-2xl p-3.5 text-xs font-medium">
                  {cameraError}
                </div>
              )}
            </div>
          ) : (
            <form
              onSubmit={handleManualSubmit}
              className="bg-stone-50 border border-stone-200/80 rounded-3xl p-6 space-y-4"
            >
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-stone-900">
                  Input Kode Check-in Meja Gym
                </h3>
                <p className="text-xs text-stone-500">
                  Masukkan kode 6 karakter yang tertera di bagian bawah kartu QR
                  pada meja resepsionis gym.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value.toUpperCase())}
                  placeholder="Masukkan kode meja..."
                  maxLength={20}
                  className="flex-1 bg-white border border-stone-200 rounded-2xl px-4 py-3 text-sm font-mono font-bold uppercase tracking-wider text-stone-900 focus:outline-none focus:border-[#047857]"
                />
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="bg-[#047857] hover:bg-[#065f46] text-white font-bold text-xs px-6 py-3 rounded-2xl shadow-xs transition-all cursor-pointer shrink-0 disabled:opacity-50"
                >
                  {isSubmitting ? "Menyimpan..." : "Konfirmasi Hadir"}
                </button>
              </div>
            </form>
          )}
        </div>

        {/* KOLOM KANAN: STATUS HARI INI, CARA ABSEN, RINGKASAN BULAN INI */}
        <div className="lg:col-span-5 space-y-5">
          <div
            className={`rounded-3xl p-6 border space-y-4 transition-all ${
              isCheckedInToday
                ? "bg-[#E3F2ED] border-emerald-300"
                : "bg-[#E6F0EC]/75 border-emerald-200/70"
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="text-[10px] font-bold text-emerald-800 uppercase tracking-widest block">
                  STATUS HARI INI
                </span>
                <h3 className="text-2xl font-serif font-bold text-stone-900 mt-0.5">
                  {isCheckedInToday ? "Sudah Hadir ✓" : "Belum check-in"}
                </h3>
              </div>
              <span
                className={`text-[10px] font-black px-2.5 py-1 rounded-full uppercase ${
                  isVip
                    ? "bg-amber-100 text-amber-800 border border-amber-300"
                    : "bg-white text-stone-700 border border-stone-200"
                }`}
              >
                {isVip ? "VIP Member" : "Member Gratis"}
              </span>
            </div>

            <div className="bg-white/85 rounded-2xl p-3.5 border border-emerald-900/10 flex items-center justify-between text-xs">
              <div>
                <span className="text-stone-400 text-[10px] font-bold uppercase block">
                  AKUN TERHUBUNG
                </span>
                <span className="font-bold text-stone-900">{userName}</span>
              </div>
              <div className="text-right">
                <span className="text-stone-400 text-[10px] font-bold uppercase block">
                  ID MEMBER
                </span>
                <span className="font-mono font-bold text-[#047857]">
                  {memberId}
                </span>
              </div>
            </div>

            <p className="text-xs text-stone-600">
              {isCheckedInToday ? (
                <>
                  Check-in hari ini:{" "}
                  <span className="font-bold text-stone-900">
                    Pukul {todayRecord.time} WIB
                  </span>
                </>
              ) : lastVisit ? (
                <>
                  Kunjungan terakhir:{" "}
                  <span className="font-bold text-stone-800">
                    {formatFullIndoDate(lastVisit.date)} · {lastVisit.time}
                  </span>
                </>
              ) : (
                "Belum ada riwayat kunjungan tercatat pada akun ini."
              )}
            </p>

            {!isCheckedInToday && !isSyncing && (
              <button
                type="button"
                onClick={startCameraScanner}
                className="w-full bg-[#047857] hover:bg-[#065f46] text-white font-bold text-xs py-3.5 rounded-2xl shadow-xs transition-all cursor-pointer"
              >
                Scan QR Meja Gym
              </button>
            )}
          </div>

          <div className="bg-white rounded-3xl p-6 border border-stone-200/80 shadow-xs space-y-4">
            <div>
              <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                CARA ABSEN
              </span>
              <h3 className="text-lg font-serif font-bold text-stone-900">
                Tiga langkah cepat
              </h3>
            </div>

            <ol className="space-y-3 text-xs text-stone-600">
              <li className="flex items-start space-x-3">
                <span className="w-6 h-6 rounded-full bg-[#047857] text-white font-bold text-[11px] flex items-center justify-center shrink-0">
                  1
                </span>
                <span className="pt-0.5 leading-relaxed">
                  Buka halaman{" "}
                  <strong className="text-stone-800">Absensi & QR Gym</strong>{" "}
                  saat tiba di lokasi gym.
                </span>
              </li>
              <li className="flex items-start space-x-3">
                <span className="w-6 h-6 rounded-full bg-[#047857] text-white font-bold text-[11px] flex items-center justify-center shrink-0">
                  2
                </span>
                <span className="pt-0.5 leading-relaxed">
                  Arahkan kamera ke{" "}
                  <strong className="text-stone-800">
                    Kartu QR di meja resepsionis
                  </strong>{" "}
                  atau masukkan kode yang tertera di kartu meja.
                </span>
              </li>
              <li className="flex items-start space-x-3">
                <span className="w-6 h-6 rounded-full bg-[#047857] text-white font-bold text-[11px] flex items-center justify-center shrink-0">
                  3
                </span>
                <span className="pt-0.5 leading-relaxed">
                  Tunggu tanda hijau, kehadiran otomatis masuk ke kalender{" "}
                  <strong className="text-stone-800">Riwayat Hadir</strong>.
                </span>
              </li>
            </ol>
          </div>

          <div className="bg-white rounded-3xl p-6 border border-stone-200/80 shadow-xs flex items-center justify-between gap-4">
            <div>
              <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                KEHADIRAN BULAN INI
              </span>
              <p className="text-2xl font-serif font-bold text-stone-900 mt-0.5">
                {monthCheckInCount}{" "}
                <span className="text-xs font-sans font-medium text-stone-500">
                  hari hadir
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setActiveMenu && setActiveMenu("AttendanceHistory")
              }
              className="bg-stone-100 hover:bg-[#047857] text-stone-800 hover:text-white font-bold text-xs px-4 py-3 rounded-2xl transition-colors cursor-pointer shrink-0"
            >
              Kalender Hadir ➔
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ==================== HALAMAN KHUSUS ADMIN: KARTU QR & KODE MEJA ====================
export function AdminQrPanel({ isAdmin = false, setActiveMenu }) {
  if (!isAdmin) {
    return (
      <div className="bg-white rounded-3xl p-8 border border-stone-200/80 shadow-xs text-center space-y-3 max-w-md mx-auto my-10">
        <span className="inline-block bg-red-50 text-red-700 text-[10px] font-black uppercase tracking-widest px-3 py-1 rounded-full">
          AKSES TERBATAS
        </span>
        <h2 className="text-xl font-serif font-bold text-stone-900">
          Halaman Khusus Admin
        </h2>
        <p className="text-xs text-stone-500">
          Kartu QR dan kode check-in meja gym hanya dapat diakses oleh akun
          pengelola gym.
        </p>
        <button
          type="button"
          onClick={() => setActiveMenu && setActiveMenu("Attendance")}
          className="bg-[#047857] text-white text-xs font-bold px-5 py-2.5 rounded-xl cursor-pointer"
        >
          Kembali ke Absensi
        </button>
      </div>
    );
  }

  const qrImageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=260x260&margin=10&data=${encodeURIComponent(GYM_DESK_CODE)}`;

  return (
    <div className="space-y-6 font-sans text-stone-900 pb-12 max-w-4xl mx-auto">
      <div className="flex items-center justify-between gap-3">
        <div>
          <span className="text-[10px] font-black text-[#047857] uppercase tracking-widest block">
            PANEL ADMIN GYM
          </span>
          <h1 className="text-3xl font-serif font-bold text-stone-900">
            Kartu QR & Kode Meja Resepsionis
          </h1>
        </div>
        <button
          type="button"
          onClick={() => setActiveMenu && setActiveMenu("Attendance")}
          className="px-4 py-2 rounded-2xl text-xs font-bold bg-white border border-stone-200 text-stone-700 hover:bg-stone-100 cursor-pointer"
        >
          ← Ke Halaman Absensi
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center bg-white rounded-3xl p-6 sm:p-8 border border-stone-200/80 shadow-xs">
        <div className="bg-[#F9F8F3] border-2 border-stone-200 rounded-3xl p-6 text-center space-y-4">
          <div className="inline-flex items-center space-x-1.5 bg-[#047857] text-white text-[10px] font-black px-3.5 py-1 rounded-full uppercase tracking-widest">
            <span>⚡ GYM. SELF CHECK-IN</span>
          </div>

          <div className="w-52 h-52 mx-auto bg-white p-3 rounded-2xl border border-stone-200 shadow-2xs flex items-center justify-center">
            <img
              src={qrImageUrl}
              alt="QR Code Meja Gym"
              className="w-full h-full object-contain"
            />
          </div>

          <div className="space-y-1">
            <p className="text-sm font-bold text-stone-900">
              Scan untuk Absensi Harian
            </p>
            <p className="text-xs text-stone-500">
              Kode Meja:{" "}
              <span className="font-mono font-black text-[#047857] text-sm">
                {GYM_DESK_CODE}
              </span>
            </p>
          </div>
        </div>

        <div className="space-y-4">
          <span className="inline-block bg-[#E3F2ED] text-[#047857] text-[10px] font-black uppercase tracking-widest px-3 py-1 rounded-full">
            INSTRUKSI PENGELOLA
          </span>
          <h2 className="text-xl font-serif font-bold text-stone-900">
            Cetak dan tempel di meja resepsionis
          </h2>
          <p className="text-xs text-stone-600 leading-relaxed">
            Kartu QR di samping bersifat permanen dan dapat dipindai oleh
            seluruh member menggunakan HP masing-masing. Kode meja{" "}
            <strong className="font-mono text-stone-900">
              {GYM_DESK_CODE}
            </strong>{" "}
            dirahasiakan dari tampilan member agar hanya pengunjung di lokasi
            gym yang dapat menggunakannya.
          </p>

          <div className="pt-2 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => window.print()}
              className="bg-[#047857] hover:bg-[#065f46] text-white font-bold text-xs px-6 py-3 rounded-2xl shadow-xs transition-all cursor-pointer"
            >
              Cetak Kartu QR
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
