import React, { useState, useEffect, useRef, useCallback } from "react";
import { supabase } from "../lib/supabaseClient";

const PERMANENT_QR_CODES = ["GYM-OFFICIAL-CHECKIN-QR", "GYM-CHECKIN-MAIN"];
const IDLE_TIMEOUT_MS = 2 * 60 * 60 * 1000; // Batas diam otomatis 2 jam

const getLocalDateKey = (dateObj = new Date()) => {
  const year = dateObj.getFullYear();
  const month = String(dateObj.getMonth() + 1).padStart(2, "0");
  const day = String(dateObj.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const getDeterministicDailyCode = (dateStr, salt = 0) => {
  const seedSource = `${dateStr}-GYM-DAILY-${salt}`;
  let hash = 0;
  for (let i = 0; i < seedSource.length; i += 1) {
    hash = (hash * 31 + seedSource.charCodeAt(i)) % 900;
  }
  const threeDigits = String(100 + Math.abs(hash)).slice(0, 3);
  return `GYM-${threeDigits}`;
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

const formatTimeFromIso = (isoStr) => {
  if (!isoStr) return "";
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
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

// Hitung jarak dalam meter antara dua titik koordinat (Rumus Haversine)
const calculateDistanceMeters = (lat1, lon1, lat2, lon2) => {
  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
};

const mapRowToLog = (row) => ({
  id: row.id,
  date: row.check_in_date,
  time: row.check_in_time,
  checkedInAt: row.checked_in_at || row.created_at || null,
  status: row.status || "inside",
  checkedOutAt: row.checked_out_at || null,
  method:
    row.method === "qr_scan"
      ? "Scan QR Meja Gym"
      : row.method === "daily_code"
        ? "Kode Harian Gym"
        : row.method || "Scan QR Meja Gym",
});

export default function Attendance({
  isVip = false,
  isAdmin = false,
  userId = "",
  userName = "User",
  accountKey = "guest",
  setActiveMenu,
}) {
  const resolvedAccountKey = (userId || accountKey || "guest").toLowerCase();
  const storageKey = `gym_attendance_${resolvedAccountKey}`;
  const fallbackStorageKey = `gym_attendance_${accountKey}`;
  const todayKey = getLocalDateKey();
  const memberId = generateMemberId(resolvedAccountKey);

  const [attendanceLogs, setAttendanceLogs] = useState([]);
  const [isSyncing, setIsSyncing] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCheckingOut, setIsCheckingOut] = useState(false);
  const [scanMode, setScanMode] = useState("camera"); // "camera" | "manual"
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [manualCode, setManualCode] = useState("");
  const [feedbackMsg, setFeedbackMsg] = useState({ type: "", text: "" });

  // Data Pengaturan Gym & Kode Harian dari Supabase
  const [gymSettings, setGymSettings] = useState(null);
  const [validDailyCode, setValidDailyCode] = useState(() =>
    getDeterministicDailyCode(todayKey, 0),
  );
  const [currentDistance, setCurrentDistance] = useState(null);

  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const scanIntervalRef = useRef(null);

  // Tampilkan pesan pengalihan jika pengguna mencoba memulai alat tanpa check-in
  useEffect(() => {
    const notice = sessionStorage.getItem("gym_checkin_required_notice");
    if (notice) {
      setFeedbackMsg({ type: "error", text: notice });
      sessionStorage.removeItem("gym_checkin_required_notice");
    }
  }, []);

  const persistLogsToCache = useCallback(
    (mappedLogs) => {
      try {
        const serialized = JSON.stringify(mappedLogs);
        localStorage.setItem(storageKey, serialized);
        if (fallbackStorageKey !== storageKey) {
          localStorage.setItem(fallbackStorageKey, serialized);
        }
      } catch {
        // Abaikan jika penyimpanan penuh
      }
    },
    [storageKey, fallbackStorageKey],
  );

  // Sinkronkan riwayat absensi, kode harian aktif, & koordinat gym dari Supabase
  const syncAttendanceFromServer = useCallback(async () => {
    setIsSyncing(true);
    try {
      const today = getLocalDateKey();
      const [userRes, qrRes, settingsRes] = await Promise.all([
        userId
          ? Promise.resolve({ data: { user: { id: userId } } })
          : supabase.auth.getUser(),
        supabase
          .from("gym_qr_sessions")
          .select("qr_token")
          .eq("valid_date", today)
          .eq("is_active", true)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase.from("gym_settings").select("*").eq("id", 1).maybeSingle(),
      ]);

      if (qrRes?.data?.qr_token) {
        setValidDailyCode(qrRes.data.qr_token.trim().toUpperCase());
      } else {
        setValidDailyCode(getDeterministicDailyCode(today, 0));
      }

      if (settingsRes?.data) {
        setGymSettings(settingsRes.data);
      }

      const activeUser = userRes?.data?.user;
      if (activeUser?.id) {
        const uid = activeUser.id;
        const uidKey = uid.toLowerCase();
        const nowIso = new Date().toISOString();

        // 1. Tutup otomatis sesi check-in dari hari sebelumnya
        await supabase
          .from("gym_attendance_logs")
          .update({
            status: "checked_out",
            checked_out_at: nowIso,
            exit_reason: "auto_day_reset",
          })
          .eq("user_id", uid)
          .eq("status", "inside")
          .lt("check_in_date", today);

        // 2. Cek apakah sesi hari ini masih berstatus "inside" dan sudah diam selama 2 jam
        const [{ data: insideToday }, { data: latestProgress }] =
          await Promise.all([
            supabase
              .from("gym_attendance_logs")
              .select("id, checked_in_at, created_at")
              .eq("user_id", uid)
              .eq("check_in_date", today)
              .eq("status", "inside")
              .limit(1)
              .maybeSingle(),
            supabase
              .from("workout_progress_logs")
              .select("created_at")
              .eq("user_id", uid)
              .eq("workout_date", today)
              .order("created_at", { ascending: false })
              .limit(1)
              .maybeSingle(),
          ]);

        if (insideToday) {
          const checkInMs = new Date(
            insideToday.checked_in_at || insideToday.created_at || nowIso,
          ).getTime();
          const latestWorkoutMs = latestProgress?.created_at
            ? new Date(latestProgress.created_at).getTime()
            : 0;
          const localActivityMs = Number(
            localStorage.getItem(`gym_last_activity_${uidKey}`) || 0,
          );

          const lastActivityMs = Math.max(
            Number.isNaN(checkInMs) ? 0 : checkInMs,
            Number.isNaN(latestWorkoutMs) ? 0 : latestWorkoutMs,
            Number.isNaN(localActivityMs) ? 0 : localActivityMs,
          );

          if (
            lastActivityMs > 0 &&
            Date.now() - lastActivityMs >= IDLE_TIMEOUT_MS
          ) {
            await supabase
              .from("gym_attendance_logs")
              .update({
                status: "checked_out",
                checked_out_at: nowIso,
                exit_reason: "auto_idle_timeout",
              })
              .eq("id", insideToday.id);
          }
        }

        const { data, error } = await supabase
          .from("gym_attendance_logs")
          .select("*")
          .eq("user_id", uid)
          .order("check_in_date", { ascending: false })
          .order("created_at", { ascending: false });

        if (!error && Array.isArray(data)) {
          const mapped = data.map(mapRowToLog);
          setAttendanceLogs(mapped);
          persistLogsToCache(mapped);
          setIsSyncing(false);
          return mapped;
        }
      } else {
        setAttendanceLogs([]);
        setIsSyncing(false);
        return [];
      }
    } catch (err) {
      console.error("Gagal menyinkronkan absensi dari Supabase:", err);
    }

    try {
      const raw =
        localStorage.getItem(storageKey) ||
        localStorage.getItem(fallbackStorageKey);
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
  }, [userId, storageKey, fallbackStorageKey, persistLogsToCache]);

  useEffect(() => {
    syncAttendanceFromServer();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(() => {
      setAttendanceLogs([]);
      setFeedbackMsg({ type: "", text: "" });
      syncAttendanceFromServer();
    });

    // Perbarui status otomatis jika halaman Latihan memicu auto check-out (alat ke-3 / ke-4 / dst.)
    const handleWorkoutCompleted = () => {
      syncAttendanceFromServer();
    };
    window.addEventListener("gym_workout_completed", handleWorkoutCompleted);

    return () => {
      subscription?.unsubscribe();
      window.removeEventListener(
        "gym_workout_completed",
        handleWorkoutCompleted,
      );
    };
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
  const isCurrentlyInside =
    Boolean(todayRecord) &&
    todayRecord.status !== "checked_out" &&
    !todayRecord.checkedOutAt;

  // Pantau batas diam 2 jam secara berkala selama member masih berstatus inside
  useEffect(() => {
    if (!isCurrentlyInside) return undefined;
    const idleCheckTimer = setInterval(() => {
      syncAttendanceFromServer();
    }, 60000);
    return () => clearInterval(idleCheckTimer);
  }, [isCurrentlyInside, syncAttendanceFromServer]);

  // Fungsi Keluar Gym (Check-Out): mencatat jam pulang kunjungan (otomatis via GPS / alat ke-3 / idle 2 jam / tombol opsional)
  const performCheckOut = useCallback(
    async (reason = "member_checkout", silent = false) => {
      if (!todayRecord?.id || isCheckingOut) return;
      setIsCheckingOut(true);
      try {
        const nowIso = new Date().toISOString();
        const { error } = await supabase
          .from("gym_attendance_logs")
          .update({
            status: "checked_out",
            checked_out_at: nowIso,
            exit_reason: reason,
          })
          .eq("id", todayRecord.id);

        if (!error) {
          await syncAttendanceFromServer();
          if (!silent) {
            setFeedbackMsg({
              type: "info",
              text:
                reason === "geofence_exit"
                  ? "Kamu terdeteksi meninggalkan area gym. Jam keluar kunjungan otomatis tercatat."
                  : "Jam keluar gym (Check-Out) berhasil dicatat.",
            });
          }
        }
      } finally {
        setIsCheckingOut(false);
      }
    },
    [todayRecord?.id, isCheckingOut, syncAttendanceFromServer],
  );

  // Auto Geofence Watcher: Deteksi otomatis di latar belakang jika member meninggalkan radius gedung gym
  useEffect(() => {
    if (
      !isCurrentlyInside ||
      !gymSettings?.latitude ||
      !gymSettings?.longitude ||
      !navigator.geolocation
    ) {
      return;
    }

    const gymLat = Number(gymSettings.latitude);
    const gymLng = Number(gymSettings.longitude);
    const allowedRadius = Number(gymSettings.radius_meters) || 80;

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const dist = calculateDistanceMeters(
          pos.coords.latitude,
          pos.coords.longitude,
          gymLat,
          gymLng,
        );
        setCurrentDistance(dist);

        if (dist > allowedRadius + 20) {
          performCheckOut("geofence_exit", false);
        }
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 15000, timeout: 10000 },
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, [isCurrentlyInside, gymSettings, performCheckOut]);

  // Validasi Lokasi GPS Sebelum Check-In
  const verifyUserWithinGymRadius = () =>
    new Promise((resolve) => {
      if (!gymSettings?.latitude || !gymSettings?.longitude) {
        resolve({ allowed: true, distance: null });
        return;
      }

      if (!navigator.geolocation) {
        resolve({
          allowed: false,
          reason:
            "Perangkat tidak mendukung GPS. Aktifkan layanan lokasi untuk absensi di gym.",
        });
        return;
      }

      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const dist = calculateDistanceMeters(
            pos.coords.latitude,
            pos.coords.longitude,
            Number(gymSettings.latitude),
            Number(gymSettings.longitude),
          );
          setCurrentDistance(dist);
          const maxDist = Number(gymSettings.radius_meters) || 80;

          if (dist <= maxDist) {
            resolve({ allowed: true, distance: dist });
          } else {
            resolve({
              allowed: false,
              reason: `Kamu berada ${dist} meter dari lokasi gym (maksimal radius ${maxDist}m). Silakan masuk ke area gym untuk check-in.`,
            });
          }
        },
        () => {
          resolve({
            allowed: false,
            reason:
              "Izin lokasi GPS ditolak. Izinkan akses lokasi pada browser agar sistem dapat memverifikasi keberadaanmu di gym.",
          });
        },
        { enableHighAccuracy: true, timeout: 10000 },
      );
    });

  // Simpan Check-In ke Supabase (gym_attendance_logs)
  const recordCheckIn = async (
    methodCode = "qr_scan",
    tokenUsed = "GYM-OFFICIAL-CHECKIN-QR",
  ) => {
    if (isSubmitting) return;
    const currentDateKey = getLocalDateKey();

    setIsSubmitting(true);
    setFeedbackMsg({ type: "", text: "" });

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      const activeUid = user?.id || userId;
      if (!activeUid) {
        setFeedbackMsg({
          type: "error",
          text: "Sesi akun belum terdeteksi. Silakan logout lalu login ulang agar absensi tersimpan ke akunmu.",
        });
        stopCamera();
        setIsSubmitting(false);
        return;
      }

      const { data: existingToday } = await supabase
        .from("gym_attendance_logs")
        .select("id")
        .eq("user_id", activeUid)
        .eq("check_in_date", currentDateKey)
        .limit(1)
        .maybeSingle();

      if (existingToday) {
        await syncAttendanceFromServer();
        stopCamera();
        setManualCode("");
        setFeedbackMsg({
          type: "info",
          text: "Akunmu sudah tercatat Sudah Hadir ✓ hari ini.",
        });
        setIsSubmitting(false);
        return;
      }

      const geoCheck = await verifyUserWithinGymRadius();
      if (!geoCheck.allowed) {
        stopCamera();
        setFeedbackMsg({
          type: "error",
          text: geoCheck.reason,
        });
        setIsSubmitting(false);
        return;
      }

      const now = new Date();
      const checkInTime = now.toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
      });

      const { error } = await supabase.from("gym_attendance_logs").insert({
        user_id: activeUid,
        member_name: userName,
        member_email: user?.email || "",
        is_vip: Boolean(isVip),
        check_in_date: currentDateKey,
        check_in_time: checkInTime,
        checked_in_at: now.toISOString(),
        status: "inside",
        method: methodCode,
        qr_token_used: tokenUsed,
      });

      if (error) {
        throw error;
      }

      localStorage.setItem(
        `gym_last_activity_${activeUid.toLowerCase()}`,
        String(Date.now()),
      );

      await syncAttendanceFromServer();
      stopCamera();
      setManualCode("");
      setFeedbackMsg({
        type: "success",
        text: `Check-in berhasil pada pukul ${checkInTime} WIB! Statusmu kini Sudah Hadir ✓ — silakan lanjut ke menu Latihan.`,
      });
    } catch (err) {
      console.error("Error check-in:", err);
      setFeedbackMsg({
        type: "error",
        text: `Gagal menyimpan check-in${err?.message ? `: ${err.message}` : ". Periksa koneksi internetmu."}`,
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
          "Browser ini tidak mendukung akses kamera atau belum menggunakan HTTPS. Gunakan tab Kode Harian.",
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
                PERMANENT_QR_CODES.includes(rawValue) ||
                rawValue === validDailyCode
              ) {
                recordCheckIn("qr_scan", rawValue);
              }
            }
          } catch {
            // lanjutkan scanning frame berikutnya
          }
        }, 500);
      } else {
        setCameraError(
          "Browser ini belum mendukung pembacaan QR otomatis lewat kamera. Silakan masukkan kode harian di tab Kode Harian.",
        );
      }
    } catch {
      setCameraError(
        "Izin kamera ditolak atau perangkat tidak mendukung kamera. Gunakan tab Kode Harian.",
      );
      setIsCameraActive(false);
    }
  };

  const handleManualSubmit = (e) => {
    e.preventDefault();
    if (isCheckedInToday) return;
    const cleaned = manualCode.trim().toUpperCase();
    if (!cleaned) return;

    if (cleaned === validDailyCode || PERMANENT_QR_CODES.includes(cleaned)) {
      recordCheckIn("daily_code", cleaned);
    } else {
      setFeedbackMsg({
        type: "error",
        text: "Kode harian tidak valid atau sudah kedaluwarsa. Periksa kode GYM-XXX hari ini di meja resepsionis.",
      });
    }
  };

  const currentMonthPrefix = todayKey.slice(0, 7);
  const monthCheckInCount = attendanceLogs.filter((item) =>
    item.date.startsWith(currentMonthPrefix),
  ).length;

  const lastVisit = attendanceLogs[0] || null;
  const formattedTodayCheckout = todayRecord?.checkedOutAt
    ? formatTimeFromIso(todayRecord.checkedOutAt)
    : "";

  return (
    <div className="space-y-6 font-sans text-stone-900 pb-12 max-w-6xl mx-auto">
      {/* HEADER HALAMAN */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <span className="text-[10px] font-black text-[#047857] uppercase tracking-widest block">
            ABSENSI &amp; QR GYM
          </span>
          <h1 className="text-3xl sm:text-4xl font-serif font-bold text-stone-900 tracking-tight">
            Check-in tanpa{" "}
            <span className="italic font-serif text-[#047857]">antre.</span>
          </h1>
          <p className="text-xs sm:text-sm text-stone-500 max-w-xl">
            Cukup 1 kali pindai kartu QR atau masukkan kode harian saat tiba di
            gym. Jam keluar tercatat otomatis saat menyelesaikan minimal 3 alat
            latihan, diam selama 2 jam, atau meninggalkan area gym.
          </p>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={() => setActiveMenu && setActiveMenu("AdminQR")}
            className="px-4 py-2.5 rounded-2xl text-xs font-extrabold bg-stone-900 hover:bg-[#047857] text-white transition-colors cursor-pointer self-start sm:self-end shrink-0"
          >
            Kelola &amp; Cetak QR Meja (Admin) ➔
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
                Scan QR atau Kode Harian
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
                Kode Harian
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
                  SUDAH HADIR ✓ ·{" "}
                  {isCurrentlyInside
                    ? "BERADA DI AREA GYM"
                    : "KUNJUNGAN SELESAI"}
                </span>
                <h3 className="text-2xl font-serif font-bold text-stone-900">
                  Selamat berlatih, {userName}!
                </h3>
                <p className="text-xs text-stone-600">
                  {formatFullIndoDate(todayRecord.date)} · Masuk pukul{" "}
                  <span className="font-bold text-stone-900">
                    {todayRecord.time} WIB
                  </span>
                  {!isCurrentlyInside && formattedTodayCheckout && (
                    <>
                      {" "}
                      · Keluar pukul{" "}
                      <span className="font-bold text-[#047857]">
                        {formattedTodayCheckout} WIB
                      </span>
                    </>
                  )}
                </p>
                {currentDistance !== null && isCurrentlyInside && (
                  <p className="text-[11px] text-[#047857] font-semibold">
                    📍 Jarak terdeteksi: {currentDistance}m dari titik gym
                    (keluar otomatis via GPS)
                  </p>
                )}
              </div>

              <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setActiveMenu && setActiveMenu("Training")}
                  className="bg-[#047857] hover:bg-[#065f46] text-white text-xs font-bold px-6 py-3 rounded-2xl shadow-xs transition-all cursor-pointer"
                >
                  Buka Menu Latihan ➔
                </button>
                {isCurrentlyInside && (
                  <button
                    type="button"
                    disabled={isCheckingOut}
                    onClick={() => performCheckOut("member_checkout", false)}
                    title="Opsional: tercatat otomatis saat menyelesaikan 3 alat latihan, diam 2 jam, atau meninggalkan area gym"
                    className="bg-white border border-stone-300 hover:bg-stone-100 text-stone-800 text-xs font-bold px-5 py-3 rounded-2xl transition-all cursor-pointer"
                  >
                    {isCheckingOut ? "Mencatat..." : "Keluar Gym (Check-Out)"}
                  </button>
                )}
              </div>

              <p className="text-[11px] text-stone-500">
                Jam keluar tercatat otomatis setelah menyelesaikan 3 alat
                latihan (dan otomatis diperbarui jika lanjut ke alat ke-4, ke-5,
                dst.) atau setelah diam 2 jam tanpa aktivitas.
              </p>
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
                      Aktifkan Kamera &amp; Scan QR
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
                  Input Kode Harian Gym (GYM-***)
                </h3>
                <p className="text-xs text-stone-500">
                  Masukkan kode harian 3 angka (contoh:{" "}
                  <span className="font-mono font-bold text-stone-700">
                    GYM-123
                  </span>
                  ) yang tertera di layar resepsionis gym hari ini.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value.toUpperCase())}
                  placeholder="GYM-***"
                  maxLength={25}
                  className="flex-1 bg-white border border-stone-200 rounded-2xl px-4 py-3 text-sm font-mono font-bold uppercase tracking-wider text-stone-900 focus:outline-none focus:border-[#047857]"
                />
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="bg-[#047857] hover:bg-[#065f46] text-white font-bold text-xs px-6 py-3 rounded-2xl shadow-xs transition-all cursor-pointer shrink-0 disabled:opacity-50"
                >
                  {isSubmitting ? "Memverifikasi..." : "Konfirmasi Hadir"}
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
                {isVip ? "Member Aktif" : "Belum Aktif"}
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
                  {!isCurrentlyInside && formattedTodayCheckout && (
                    <>
                      {" "}
                      · Keluar:{" "}
                      <span className="font-bold text-[#047857]">
                        {formattedTodayCheckout} WIB
                      </span>
                    </>
                  )}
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
                  Pastikan berada di{" "}
                  <strong className="text-stone-800">lokasi gedung gym</strong>{" "}
                  dengan layanan GPS aktif.
                </span>
              </li>
              <li className="flex items-start space-x-3">
                <span className="w-6 h-6 rounded-full bg-[#047857] text-white font-bold text-[11px] flex items-center justify-center shrink-0">
                  2
                </span>
                <span className="pt-0.5 leading-relaxed">
                  Pindai{" "}
                  <strong className="text-stone-800">
                    Kartu QR di meja resepsionis
                  </strong>{" "}
                  atau ketik kode harian{" "}
                  <strong className="text-stone-800">GYM-***</strong> satu kali
                  saat datang.
                </span>
              </li>
              <li className="flex items-start space-x-3">
                <span className="w-6 h-6 rounded-full bg-[#047857] text-white font-bold text-[11px] flex items-center justify-center shrink-0">
                  3
                </span>
                <span className="pt-0.5 leading-relaxed">
                  Status berubah menjadi{" "}
                  <strong className="text-stone-800">Sudah Hadir ✓</strong>.
                  Lanjutkan ke halaman{" "}
                  <strong className="text-stone-800">Latihan</strong> untuk
                  memulai alat dan mencatat progres.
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

  const qrImageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=260x260&margin=10&data=${encodeURIComponent("GYM-OFFICIAL-CHECKIN-QR")}`;

  return (
    <div className="space-y-6 font-sans text-stone-900 pb-12 max-w-4xl mx-auto">
      <div className="flex items-center justify-between gap-3">
        <div>
          <span className="text-[10px] font-black text-[#047857] uppercase tracking-widest block">
            PANEL ADMIN GYM
          </span>
          <h1 className="text-3xl font-serif font-bold text-stone-900">
            Kartu QR Meja Resepsionis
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

          <p className="text-sm font-bold text-stone-900">
            Scan untuk Absensi Harian
          </p>
        </div>

        <div className="space-y-4">
          <span className="inline-block bg-[#E3F2ED] text-[#047857] text-[10px] font-black uppercase tracking-widest px-3 py-1 rounded-full">
            INSTRUKSI PENGELOLA
          </span>
          <h2 className="text-xl font-serif font-bold text-stone-900">
            Cetak dan tempel di meja resepsionis
          </h2>
          <p className="text-xs text-stone-600 leading-relaxed">
            Kartu QR ini bersifat permanen dan dapat dipindai oleh seluruh
            member menggunakan HP masing-masing di lokasi gym.
          </p>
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
  );
}
