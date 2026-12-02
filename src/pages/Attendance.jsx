import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { supabase } from "../lib/supabaseClient";

const PERMANENT_QR_TOKEN = "GYM-OFFICIAL-CHECKIN-QR";

const JSQR_CDNS = [
  "https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.min.js",
  "https://unpkg.com/jsqr@1.4.0/dist/jsQR.js",
];

const ensureJsQrLoaded = () => {
  if (typeof window === "undefined") return Promise.resolve(null);
  if (window.jsQR) return Promise.resolve(window.jsQR);

  return new Promise((resolve) => {
    const loadFromIndex = (idx) => {
      if (idx >= JSQR_CDNS.length) {
        resolve(null);
        return;
      }
      const script = document.createElement("script");
      script.src = JSQR_CDNS[idx];
      script.async = true;
      script.dataset.jsqr = "true";
      script.onload = () => {
        if (window.jsQR) {
          resolve(window.jsQR);
        } else {
          loadFromIndex(idx + 1);
        }
      };
      script.onerror = () => loadFromIndex(idx + 1);
      document.head.appendChild(script);
    };

    loadFromIndex(0);
  });
};

// Tingkatkan kontras grayscale agar QR hijau/redup di layar HP menjadi hitam-putih tajam
const buildHighContrastImageData = (sourceImageData) => {
  const { width, height, data } = sourceImageData;
  const output = new ImageData(width, height);
  const dst = output.data;
  const lum = new Uint8Array(width * height);

  let minLum = 255;
  let maxLum = 0;

  for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
    const gray = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
    lum[p] = gray;
    if (gray < minLum) minLum = gray;
    if (gray > maxLum) maxLum = gray;
  }

  const range = Math.max(1, maxLum - minLum);
  for (let p = 0, i = 0; p < lum.length; p += 1, i += 4) {
    const stretched = Math.min(
      255,
      Math.max(0, Math.round(((lum[p] - minLum) * 255) / range)),
    );
    const boosted =
      stretched < 115
        ? Math.max(0, stretched - 35)
        : Math.min(255, stretched + 35);
    dst[i] = boosted;
    dst[i + 1] = boosted;
    dst[i + 2] = boosted;
    dst[i + 3] = 255;
  }

  return output;
};

const getTodayDateString = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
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

const formatMemberCode = (idOrKey) => {
  const clean = String(idOrKey || "9648").replace(/[^a-zA-Z0-9]/g, "");
  let sum = 0;
  for (let i = 0; i < clean.length; i += 1) {
    sum = (sum * 37 + clean.charCodeAt(i)) % 9000;
  }
  return `GYM-${1000 + Math.abs(sum)}`;
};

const formatLastVisitIndo = (log) => {
  if (!log) return "Belum ada riwayat kunjungan";
  const datePart = log.check_in_date
    ? new Date(`${log.check_in_date}T00:00:00`).toLocaleDateString("id-ID", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : "Hari ini";
  const timePart = log.check_in_time ? ` · ${log.check_in_time}` : "";
  return `${datePart}${timePart}`;
};

const formatCheckInBannerDate = (log) => {
  const dateStr = log?.check_in_date || getTodayDateString();
  const datePart = new Date(`${dateStr}T00:00:00`).toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const timePart = log?.check_in_time ? `${log.check_in_time} WIB` : "-";
  return `${datePart} · Masuk pukul ${timePart}`;
};

const formatTimeOnlyWib = (isoString) => {
  if (!isoString) return "";
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
  })} WIB`;
};

const calculateDistanceMeters = (lat1, lon1, lat2, lon2) => {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371000;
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

export default function Attendance({
  isVip = false,
  userId = "",
  userName = "Member",
  accountKey = "guest",
  setActiveMenu,
}) {
  const [activeTab, setActiveTab] = useState("qr"); // "qr" | "code"
  const [dailyCodeInput, setDailyCodeInput] = useState("");
  const [gymSettings, setGymSettings] = useState(null);
  const [expectedDailyCode, setExpectedDailyCode] = useState(() =>
    getDeterministicDailyCode(getTodayDateString(), 0),
  );

  const [todayAttendance, setTodayAttendance] = useState(null);
  const [lastAttendance, setLastAttendance] = useState(null);
  const [attendanceLogs, setAttendanceLogs] = useState([]);
  const [isLoadingStatus, setIsLoadingStatus] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusBanner, setStatusBanner] = useState(null);

  const [userCoords, setUserCoords] = useState(null);
  const [distanceMeters, setDistanceMeters] = useState(null);

  const [isCameraActive, setIsCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const scanTimerRef = useRef(null);
  const scanLockRef = useRef(false);

  useEffect(() => {
    ensureJsQrLoaded();
  }, []);

  const stopCamera = useCallback(() => {
    if (scanTimerRef.current) {
      clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsCameraActive(false);
    scanLockRef.current = false;
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const loadAttendanceData = useCallback(async () => {
    setIsLoadingStatus(true);
    try {
      const today = getTodayDateString();
      const [settingsRes, qrRes, logsRes] = await Promise.all([
        supabase.from("gym_settings").select("*").eq("id", 1).maybeSingle(),
        supabase
          .from("gym_qr_sessions")
          .select("qr_token")
          .eq("valid_date", today)
          .eq("is_active", true)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
        userId
          ? supabase
              .from("gym_attendance_logs")
              .select("*")
              .eq("user_id", userId)
              .order("created_at", { ascending: false })
              .limit(60)
          : Promise.resolve({ data: [] }),
      ]);

      if (settingsRes?.data) {
        setGymSettings(settingsRes.data);
      }
      if (qrRes?.data?.qr_token) {
        setExpectedDailyCode(qrRes.data.qr_token);
      }

      const logsList = Array.isArray(logsRes?.data) ? logsRes.data : [];
      setAttendanceLogs(logsList);

      const todayLog =
        logsList.find((item) => item.check_in_date === today) || null;
      const previousLog =
        logsList.find((item) => item.check_in_date !== today) ||
        todayLog ||
        null;

      setTodayAttendance(todayLog);
      setLastAttendance(previousLog);
    } catch (err) {
      console.error("Gagal memuat data absensi:", err);
    } finally {
      setIsLoadingStatus(false);
    }
  }, [userId]);

  useEffect(() => {
    loadAttendanceData();
  }, [loadAttendanceData]);

  // Hitung total hari hadir pada bulan berjalan
  const monthlyAttendanceCount = useMemo(() => {
    const currentMonthPrefix = getTodayDateString().slice(0, 7); // YYYY-MM
    const uniqueDates = new Set();

    attendanceLogs.forEach((log) => {
      if (
        log?.check_in_date &&
        String(log.check_in_date).startsWith(currentMonthPrefix)
      ) {
        uniqueDates.add(log.check_in_date);
      }
    });

    if (
      todayAttendance?.check_in_date &&
      String(todayAttendance.check_in_date).startsWith(currentMonthPrefix)
    ) {
      uniqueDates.add(todayAttendance.check_in_date);
    }

    return uniqueDates.size;
  }, [attendanceLogs, todayAttendance]);

  const refreshUserLocation = useCallback(() => {
    return new Promise((resolve) => {
      if (!navigator.geolocation) {
        resolve(null);
        return;
      }

      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const coords = {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
          };
          setUserCoords(coords);

          if (
            gymSettings &&
            gymSettings.latitude !== null &&
            gymSettings.latitude !== "" &&
            gymSettings.longitude !== null &&
            gymSettings.longitude !== ""
          ) {
            const dist = calculateDistanceMeters(
              coords.lat,
              coords.lng,
              Number(gymSettings.latitude),
              Number(gymSettings.longitude),
            );
            setDistanceMeters(dist);
          } else {
            setDistanceMeters(0);
          }

          resolve(coords);
        },
        () => {
          resolve(null);
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 },
      );
    });
  }, [gymSettings]);

  useEffect(() => {
    refreshUserLocation();
  }, [refreshUserLocation]);

  const syncLocalAttendanceHistory = useCallback(
    (dateStr, timeStr) => {
      try {
        const histKey = `gym_attendance_history_${accountKey}`;
        const existing = JSON.parse(localStorage.getItem(histKey) || "[]");
        const filtered = Array.isArray(existing)
          ? existing.filter((item) => item?.date !== dateStr)
          : [];
        filtered.unshift({
          date: dateStr,
          time: timeStr,
          status: "Hadir",
        });
        localStorage.setItem(histKey, JSON.stringify(filtered));
        window.dispatchEvent(new Event("gym_home_local_change"));
      } catch {
        // Abaikan jika storage penuh
      }
    },
    [accountKey],
  );

  const submitCheckIn = useCallback(
    async ({ method, tokenUsed }) => {
      if (isSubmitting) return;
      setIsSubmitting(true);
      setStatusBanner(null);

      try {
        if (!userId) {
          throw new Error("Sesi login tidak ditemukan. Silakan login ulang.");
        }

        if (todayAttendance && todayAttendance.status !== "checked_out") {
          setStatusBanner({
            type: "info",
            text: `Kamu sudah check-in hari ini pada pukul ${todayAttendance.check_in_time}.`,
          });
          return;
        }

        const normalizedToken = (tokenUsed || "").trim().toUpperCase();
        if (method === "qr_scan") {
          if (normalizedToken !== PERMANENT_QR_TOKEN) {
            throw new Error(
              `Kode QR tidak dikenali (${normalizedToken || "kosong"}). Pastikan memindai QR resmi di meja kasir GYM.`,
            );
          }
        } else {
          const validDaily = (expectedDailyCode || "").trim().toUpperCase();
          if (!normalizedToken || normalizedToken !== validDaily) {
            throw new Error(
              "Kode harian tidak cocok. Periksa kode 3 angka hari ini di meja kasir.",
            );
          }
        }

        const latestCoords = userCoords || (await refreshUserLocation());
        const hasGymCoords =
          gymSettings &&
          gymSettings.latitude !== null &&
          gymSettings.latitude !== "" &&
          gymSettings.longitude !== null &&
          gymSettings.longitude !== "";

        if (hasGymCoords) {
          if (!latestCoords) {
            throw new Error(
              "Akses lokasi GPS wajib diaktifkan di browser untuk memverifikasi kehadiran di gym.",
            );
          }
          const dist = calculateDistanceMeters(
            latestCoords.lat,
            latestCoords.lng,
            Number(gymSettings.latitude),
            Number(gymSettings.longitude),
          );
          setDistanceMeters(dist);
          const allowedRadius = Number(gymSettings.radius_meters) || 80;
          if (dist > allowedRadius) {
            throw new Error(
              `Kamu berada ${dist} meter dari lokasi gym (maksimal ${allowedRadius} meter). Dekati area gym lalu coba lagi.`,
            );
          }
        }

        const {
          data: { user },
        } = await supabase.auth.getUser();

        const todayStr = getTodayDateString();
        const timeString = new Date().toLocaleTimeString("id-ID", {
          hour: "2-digit",
          minute: "2-digit",
        });

        const { data: insertedLog, error: insertErr } = await supabase
          .from("gym_attendance_logs")
          .insert([
            {
              user_id: userId,
              member_name: userName || user?.email || "Member Gym",
              member_email: user?.email || "",
              is_vip: Boolean(isVip),
              check_in_date: todayStr,
              check_in_time: timeString,
              checked_in_at: new Date().toISOString(),
              status: "inside",
              method,
              qr_token_used: normalizedToken,
            },
          ])
          .select()
          .single();

        if (insertErr) {
          throw new Error(`Gagal mencatat kehadiran: ${insertErr.message}`);
        }

        setTodayAttendance(insertedLog);
        setLastAttendance(insertedLog);
        setAttendanceLogs((prev) => [
          insertedLog,
          ...prev.filter((item) => item.id !== insertedLog.id),
        ]);
        setDailyCodeInput("");
        syncLocalAttendanceHistory(todayStr, timeString);
      } catch (err) {
        setStatusBanner({
          type: "error",
          text: err.message || "Gagal melakukan check-in.",
        });
      } finally {
        setIsSubmitting(false);
      }
    },
    [
      isSubmitting,
      userId,
      todayAttendance,
      expectedDailyCode,
      userCoords,
      refreshUserLocation,
      gymSettings,
      userName,
      isVip,
      syncLocalAttendanceHistory,
    ],
  );

  const handleSelfCheckOut = async () => {
    if (!todayAttendance?.id || isSubmitting) return;
    setIsSubmitting(true);
    try {
      const nowIso = new Date().toISOString();
      const { error } = await supabase
        .from("gym_attendance_logs")
        .update({
          status: "checked_out",
          checked_out_at: nowIso,
          exit_reason: "member_checkout",
        })
        .eq("id", todayAttendance.id);

      if (error) {
        throw new Error(error.message);
      }

      setTodayAttendance((prev) => ({
        ...prev,
        status: "checked_out",
        checked_out_at: nowIso,
      }));
      setAttendanceLogs((prev) =>
        prev.map((item) =>
          item.id === todayAttendance.id
            ? { ...item, status: "checked_out", checked_out_at: nowIso }
            : item,
        ),
      );
      setStatusBanner({
        type: "info",
        text: "Check-out berhasil dicatat. Terima kasih sudah berlatih hari ini!",
      });
    } catch (err) {
      setStatusBanner({
        type: "error",
        text: `Gagal check-out: ${err.message}`,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStartCamera = async () => {
    setCameraError("");
    setStatusBanner(null);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        "Browser ini tidak mendukung akses kamera. Gunakan tab 'Kode Harian' di sebelah.",
      );
      return;
    }

    try {
      const [jsQrDecoder, stream] = await Promise.all([
        ensureJsQrLoaded(),
        navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: "environment",
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        }),
      ]);

      streamRef.current = stream;
      setIsCameraActive(true);

      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 100);

      const nativeDetector =
        "BarcodeDetector" in window
          ? new window.BarcodeDetector({ formats: ["qr_code"] })
          : null;

      if (!jsQrDecoder && !nativeDetector) {
        setCameraError(
          "Modul pemindai QR belum termuat (periksa koneksi internet) atau gunakan tab 'Kode Harian'.",
        );
        return;
      }

      scanTimerRef.current = setInterval(async () => {
        if (
          scanLockRef.current ||
          !videoRef.current ||
          !canvasRef.current ||
          videoRef.current.readyState < 2
        ) {
          return;
        }

        const video = videoRef.current;
        const canvas = canvasRef.current;
        const vw = video.videoWidth;
        const vh = video.videoHeight;
        if (!vw || !vh) return;

        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return;

        let detectedValue = "";

        const minSide = Math.min(vw, vh);
        const cropSize = Math.round(minSide * 0.78);
        const sx = Math.round((vw - cropSize) / 2);
        const sy = Math.round((vh - cropSize) / 2);
        const targetSize = 380;

        canvas.width = targetSize;
        canvas.height = targetSize;
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(
          video,
          sx,
          sy,
          cropSize,
          cropSize,
          0,
          0,
          targetSize,
          targetSize,
        );

        if (jsQrDecoder) {
          const centerImg = ctx.getImageData(0, 0, targetSize, targetSize);
          const pass1 = jsQrDecoder(centerImg.data, targetSize, targetSize, {
            inversionAttempts: "attemptBoth",
          });
          if (pass1?.data) {
            detectedValue = pass1.data;
          } else {
            const highContrastImg = buildHighContrastImageData(centerImg);
            const pass2 = jsQrDecoder(
              highContrastImg.data,
              targetSize,
              targetSize,
              {
                inversionAttempts: "attemptBoth",
              },
            );
            if (pass2?.data) {
              detectedValue = pass2.data;
            }
          }
        }

        if (!detectedValue) {
          const scale = Math.min(1, 640 / Math.max(vw, vh));
          const fw = Math.round(vw * scale);
          const fh = Math.round(vh * scale);
          canvas.width = fw;
          canvas.height = fh;
          ctx.drawImage(video, 0, 0, fw, fh);

          if (jsQrDecoder) {
            const fullImg = ctx.getImageData(0, 0, fw, fh);
            const pass3 = jsQrDecoder(fullImg.data, fw, fh, {
              inversionAttempts: "attemptBoth",
            });
            if (pass3?.data) detectedValue = pass3.data;
          } else if (nativeDetector) {
            try {
              const barcodes = await nativeDetector.detect(canvas);
              if (barcodes?.[0]?.rawValue) detectedValue = barcodes[0].rawValue;
            } catch {
              // Abaikan error deteksi frame tunggal
            }
          }
        }

        if (detectedValue) {
          scanLockRef.current = true;
          stopCamera();
          await submitCheckIn({
            method: "qr_scan",
            tokenUsed: detectedValue,
          });
        }
      }, 220);
    } catch (err) {
      setCameraError(
        `Tidak dapat membuka kamera: ${err.message}. Pastikan izin kamera diizinkan.`,
      );
      stopCamera();
    }
  };

  const handleDailyCodeSubmit = (e) => {
    e.preventDefault();
    submitCheckIn({
      method: "daily_code",
      tokenUsed: dailyCodeInput,
    });
  };

  const isAlreadyCheckedIn = Boolean(todayAttendance);
  const isCurrentlyInside =
    todayAttendance &&
    todayAttendance.status !== "checked_out" &&
    !todayAttendance.checked_out_at;

  const memberCode = formatMemberCode(userId || accountKey);

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12 font-sans text-stone-900">
      {/* HEADER */}
      <div className="space-y-1.5">
        <span className="text-[10px] font-bold text-[#047857] uppercase tracking-widest block">
          ABSENSI &amp; QR GYM
        </span>
        <h1 className="text-3xl sm:text-4xl font-serif font-bold text-stone-900 tracking-tight">
          Check-in tanpa{" "}
          <span className="italic font-normal text-[#047857]">antre.</span>
        </h1>
        <p className="text-xs sm:text-sm text-stone-500 font-medium max-w-2xl leading-relaxed">
          Cukup 1 kali pindai kartu QR di meja kasir atau masukkan kode harian
          saat tiba di gym. Jam keluar tercatat otomatis saat menyelesaikan
          minimal 3 alat latihan, diam selama 2 jam, atau meninggalkan area gym.
        </p>
      </div>

      {/* BANNER NOTIFIKASI */}
      {statusBanner && (
        <div
          className={`rounded-2xl px-5 py-3.5 text-xs font-bold flex items-center justify-between gap-3 border ${
            statusBanner.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-[#047857]"
              : statusBanner.type === "error"
                ? "bg-red-50 border-red-200 text-red-700"
                : "bg-amber-50 border-amber-200 text-amber-800"
          }`}
        >
          <span>
            {statusBanner.type === "success"
              ? "✓ "
              : statusBanner.type === "error"
                ? "⚠️ "
                : "ℹ️ "}
            {statusBanner.text}
          </span>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="opacity-60 hover:opacity-100 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* GRID UTAMA: KIRI (PEMINDAI LOKASI GYM) & KANAN (STATUS + LANGKAH + KEHADIRAN BULAN INI) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* KOLOM KIRI */}
        <div className="lg:col-span-7 bg-white rounded-3xl p-6 sm:p-7 border border-stone-200/80 shadow-2xs space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                PEMINDAI LOKASI GYM
              </span>
              <h2 className="text-xl font-serif font-bold text-stone-900 mt-0.5">
                Scan QR atau Kode Harian
              </h2>
            </div>

            <div className="bg-[#F4F2EC] p-1 rounded-full flex items-center">
              <button
                type="button"
                onClick={() => setActiveTab("qr")}
                className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                  activeTab === "qr"
                    ? "bg-white text-stone-900 shadow-2xs"
                    : "text-stone-500 hover:text-stone-800"
                }`}
              >
                Kamera QR
              </button>
              <button
                type="button"
                onClick={() => {
                  stopCamera();
                  setActiveTab("code");
                }}
                className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                  activeTab === "code"
                    ? "bg-white text-stone-900 shadow-2xs"
                    : "text-stone-500 hover:text-stone-800"
                }`}
              >
                Kode Harian
              </button>
            </div>
          </div>

          {isAlreadyCheckedIn ? (
            <div className="bg-[#EAF6F1] border border-emerald-200/80 rounded-3xl px-6 py-10 text-center flex flex-col items-center justify-center space-y-5">
              <div className="w-14 h-14 rounded-full bg-[#047857] text-white flex items-center justify-center text-2xl font-bold shadow-xs">
                ✓
              </div>

              <div className="space-y-1.5">
                <span className="text-[10px] font-extrabold text-[#047857] uppercase tracking-widest block">
                  {isCurrentlyInside
                    ? "SUDAH HADIR ✓ · BERADA DI AREA GYM"
                    : "SUDAH CHECK-OUT · SESI HARI INI SELESAI"}
                </span>
                <h3 className="text-2xl sm:text-3xl font-serif font-bold text-stone-900">
                  {isCurrentlyInside
                    ? `Selamat berlatih, ${userName}!`
                    : `Terima kasih, ${userName}!`}
                </h3>
                <p className="text-xs text-stone-600 font-medium">
                  {formatCheckInBannerDate(todayAttendance)}
                  {!isCurrentlyInside && todayAttendance?.checked_out_at
                    ? ` · Keluar pukul ${formatTimeOnlyWib(todayAttendance.checked_out_at)}`
                    : ""}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    if (typeof setActiveMenu === "function") {
                      setActiveMenu("Workout");
                    }
                  }}
                  className="bg-[#047857] hover:bg-[#065f46] text-white font-bold text-xs px-6 py-3 rounded-2xl transition-all cursor-pointer shadow-2xs"
                >
                  Buka Menu Latihan →
                </button>

                {isCurrentlyInside ? (
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={handleSelfCheckOut}
                    className="bg-white hover:bg-stone-50 text-stone-800 border border-stone-200 font-bold text-xs px-6 py-3 rounded-2xl transition-all cursor-pointer disabled:opacity-50"
                  >
                    {isSubmitting ? "Memproses..." : "Keluar Gym (Check-Out)"}
                  </button>
                ) : (
                  <span className="bg-white/80 text-stone-500 border border-stone-200/80 font-bold text-xs px-5 py-3 rounded-2xl">
                    Sudah Check-Out ✓
                  </span>
                )}
              </div>

              <p className="text-[11px] text-stone-500 max-w-md leading-relaxed pt-1">
                Jam keluar tercatat otomatis setelah menyelesaikan 3 alat
                latihan (dan otomatis diperbarui jika lanjut ke alat ke-4, ke-5,
                dst.) atau setelah diam 2 jam tanpa aktivitas.
              </p>
            </div>
          ) : activeTab === "qr" ? (
            <div className="space-y-4">
              {!isCameraActive ? (
                <div className="bg-[#070807] text-white rounded-3xl px-6 py-12 text-center flex flex-col items-center justify-center space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-[#102d22] border border-emerald-700/40 text-emerald-400 flex items-center justify-center text-xl">
                    ▣
                  </div>
                  <div className="space-y-1 max-w-sm">
                    <h3 className="text-base font-bold text-white">
                      Kamera Pemindai Siap
                    </h3>
                    <p className="text-xs text-stone-400 leading-relaxed">
                      Arahkan kamera ke kartu QR yang tertempel di meja kasir
                      gym untuk mencatat kehadiranmu.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={handleStartCamera}
                    className="bg-[#047857] hover:bg-[#065f46] text-white font-bold text-xs px-6 py-3 rounded-2xl transition-all cursor-pointer disabled:opacity-50"
                  >
                    Aktifkan Kamera &amp; Scan QR
                  </button>
                </div>
              ) : (
                <div className="bg-[#070807] text-white rounded-3xl p-6 text-center space-y-3">
                  <div className="relative rounded-2xl overflow-hidden bg-black aspect-square max-w-xs mx-auto border-2 border-emerald-500">
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      className="w-full h-full object-cover"
                    />
                    <canvas ref={canvasRef} className="hidden" />
                    <div className="absolute inset-8 border-2 border-white/70 rounded-xl pointer-events-none" />
                  </div>
                  <p className="text-xs text-stone-300">
                    Arahkan kamera ke kartu QR di meja kasir (jarak 30–40 cm)...
                  </p>
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="bg-stone-800 hover:bg-stone-700 text-white font-bold text-xs px-5 py-2 rounded-xl cursor-pointer"
                  >
                    Tutup Kamera
                  </button>
                </div>
              )}

              {cameraError && (
                <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-2xl p-3.5 text-xs font-medium">
                  {cameraError}
                </div>
              )}
            </div>
          ) : (
            <form
              onSubmit={handleDailyCodeSubmit}
              className="bg-[#F7F5EE] rounded-3xl p-6 border border-stone-200/80 space-y-4"
            >
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-stone-900">
                  Input Kode Harian Gym
                </h3>
                <p className="text-xs text-stone-500">
                  Masukkan kode 3 angka harian yang tampil di meja kasir
                  (contoh: <strong className="text-stone-800">GYM-123</strong>).
                </p>
              </div>
              <input
                type="text"
                required
                placeholder="GYM-XXX"
                value={dailyCodeInput}
                onChange={(e) =>
                  setDailyCodeInput(e.target.value.toUpperCase())
                }
                className="w-full bg-white border border-stone-200 rounded-2xl px-4 py-3 font-mono text-base font-black tracking-widest text-[#047857] uppercase focus:outline-none focus:border-[#047857]"
              />
              <button
                type="submit"
                disabled={isSubmitting || !dailyCodeInput.trim()}
                className="w-full bg-[#047857] hover:bg-[#065f46] text-white font-bold text-xs py-3 rounded-2xl transition-all cursor-pointer disabled:opacity-50"
              >
                {isSubmitting ? "Memverifikasi..." : "Konfirmasi Check-In ✓"}
              </button>
            </form>
          )}
        </div>

        {/* KOLOM KANAN */}
        <div className="lg:col-span-5 space-y-5">
          {/* KARTU 1: STATUS HARI INI */}
          <div className="bg-[#E6F6EF] rounded-3xl p-6 border border-emerald-200/90 shadow-2xs space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold text-stone-500 uppercase tracking-widest">
                STATUS HARI INI
              </span>
              <span className="bg-[#FDF3D7] text-[#9A6700] text-[10px] font-extrabold px-3 py-1 rounded-full uppercase tracking-wide">
                {isVip ? "MEMBER AKTIF" : "MEMBER"}
              </span>
            </div>

            <h3 className="text-2xl font-serif font-bold text-stone-900">
              {isLoadingStatus
                ? "Memeriksa status..."
                : isCurrentlyInside
                  ? "Sudah Hadir ✓"
                  : isAlreadyCheckedIn
                    ? "Sudah Check-Out"
                    : "Belum check-in"}
            </h3>

            <div className="bg-white rounded-2xl p-4 border border-emerald-100 flex items-center justify-between gap-3">
              <div>
                <span className="text-[9px] font-bold text-stone-400 uppercase tracking-wider block">
                  AKUN TERHUBUNG
                </span>
                <p className="text-xs font-bold text-stone-900 mt-0.5">
                  {userName}
                </p>
              </div>
              <div className="text-right">
                <span className="text-[9px] font-bold text-stone-400 uppercase tracking-wider block">
                  ID MEMBER
                </span>
                <p className="text-xs font-mono font-extrabold text-[#047857] mt-0.5">
                  {memberCode}
                </p>
              </div>
            </div>

            {isAlreadyCheckedIn ? (
              <p className="text-xs text-stone-600">
                Check-in hari ini:{" "}
                <strong className="text-stone-900 font-bold">
                  Pukul {todayAttendance?.check_in_time || "-"} WIB
                </strong>
              </p>
            ) : (
              <>
                <p className="text-[11px] text-stone-500">
                  Kunjungan terakhir:{" "}
                  <strong className="text-stone-700 font-semibold">
                    {formatLastVisitIndo(lastAttendance)}
                  </strong>
                </p>

                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => {
                    setActiveTab("qr");
                    handleStartCamera();
                  }}
                  className="w-full bg-[#047857] hover:bg-[#065f46] text-white font-bold text-xs py-3.5 rounded-2xl transition-all cursor-pointer disabled:opacity-60"
                >
                  Scan QR Meja Gym
                </button>

                {typeof setActiveMenu === "function" && (
                  <div className="pt-1 flex items-center justify-between text-[11px] font-bold text-[#047857]">
                    <button
                      type="button"
                      onClick={() => {
                        refreshUserLocation();
                        setStatusBanner({
                          type: "info",
                          text:
                            distanceMeters !== null
                              ? `Jarak lokasi saat ini: ${distanceMeters}m${
                                  userCoords
                                    ? ` (${userCoords.lat.toFixed(4)}, ${userCoords.lng.toFixed(4)})`
                                    : ""
                                }`
                              : "Memperbarui status lokasi GPS...",
                        });
                      }}
                      className="hover:underline cursor-pointer"
                    >
                      Cek Status GPS
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveMenu("AttendanceHistory")}
                      className="hover:underline cursor-pointer"
                    >
                      Riwayat Hadir →
                    </button>
                  </div>
                )}
              </>
            )}
          </div>

          {/* KARTU 2: TIGA LANGKAH CEPAT */}
          <div className="bg-white rounded-3xl p-6 border border-stone-200/80 shadow-2xs space-y-4">
            <div>
              <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                CARA ABSEN
              </span>
              <h3 className="text-lg font-serif font-bold text-stone-900 mt-0.5">
                Tiga langkah cepat
              </h3>
            </div>

            <div className="space-y-3.5 text-xs text-stone-600">
              <div className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-[#E3F2ED] text-[#047857] font-extrabold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                  1
                </span>
                <p className="leading-relaxed">
                  Pastikan berada di{" "}
                  <strong className="text-stone-900">lokasi gedung gym</strong>{" "}
                  dengan layanan GPS aktif.
                </p>
              </div>

              <div className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-[#E3F2ED] text-[#047857] font-extrabold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                  2
                </span>
                <p className="leading-relaxed">
                  Pindai <strong className="text-stone-900">Kartu QR</strong> di
                  meja resepsionis atau ketik kode harian{" "}
                  <strong className="text-stone-900">GYM-***</strong> satu kali
                  saat datang.
                </p>
              </div>

              <div className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-[#E3F2ED] text-[#047857] font-extrabold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                  3
                </span>
                <p className="leading-relaxed">
                  Status berubah menjadi{" "}
                  <strong className="text-stone-900">Sudah Hadir ✓</strong>.
                  Lanjutkan ke halaman{" "}
                  <strong className="text-stone-900">Latihan</strong> untuk
                  memulai alat dan mencatat progres.
                </p>
              </div>
            </div>
          </div>

          {/* KARTU 3: KEHADIRAN BULAN INI */}
          <div className="bg-white rounded-3xl p-6 border border-stone-200/80 shadow-2xs flex items-center justify-between gap-4">
            <div className="space-y-1">
              <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                KEHADIRAN BULAN INI
              </span>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-serif font-bold text-stone-900">
                  {monthlyAttendanceCount}
                </span>
                <span className="text-xs font-medium text-stone-500">
                  hari hadir
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                if (typeof setActiveMenu === "function") {
                  setActiveMenu("AttendanceHistory");
                }
              }}
              className="bg-[#F4F2EC] hover:bg-stone-200/80 text-stone-800 border border-stone-200/80 font-bold text-xs px-4 py-2.5 rounded-2xl transition-all cursor-pointer shrink-0"
            >
              Kalender Hadir →
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
