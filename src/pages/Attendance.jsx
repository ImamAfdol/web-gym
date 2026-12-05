import React, { useState, useEffect, useRef, useCallback } from "react";
import jsQR from "jsqr";
import { supabase } from "../lib/supabaseClient";

const INACTIVITY_LIMIT_MS = 2 * 60 * 60 * 1000; // 2 jam tanpa aktivitas -> auto check-out
const MONTH_NAMES_ID = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];
const CALENDAR_DAYS_HEADER = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];

const getLocalDateKey = (dateObj = new Date()) => {
  const year = dateObj.getFullYear();
  const month = String(dateObj.getMonth() + 1).padStart(2, "0");
  const day = String(dateObj.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const normalizeDateKey = (rawVal) => {
  if (!rawVal) return "";
  const str = String(rawVal).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    return str.slice(0, 10);
  }
  const d = new Date(str);
  if (!Number.isNaN(d.getTime())) {
    return getLocalDateKey(d);
  }
  return str;
};

const formatTimeWIB = (isoOrDate) => {
  if (!isoOrDate) return "--.-- WIB";
  const d = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return "--.-- WIB";
  const hours = String(d.getHours()).padStart(2, "0");
  const mins = String(d.getMinutes()).padStart(2, "0");
  return `${hours}.${mins} WIB`;
};

const formatLongDateID = (dateObj = new Date()) => {
  return dateObj.toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
};

const safeParseJson = (raw, fallback) => {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
};

// Menghasilkan ID Member unik & konsisten per akun
const generateConsistentMemberId = (seedStr) => {
  const cleanSeed = String(seedStr || "guest")
    .trim()
    .toLowerCase();
  let hash = 2166136261;
  for (let i = 0; i < cleanSeed.length; i += 1) {
    hash ^= cleanSeed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const num = 1000 + (Math.abs(hash) % 9000);
  return `GYM-${num}`;
};

// Hitung jarak Haversine dalam meter antara 2 titik koordinat GPS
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
  return R * c;
};

// Ambil koordinat GPS dengan fallback lokasi jaringan/Wi-Fi agar andal di laptop/PC
const fetchCurrentPositionWithFallback = () => {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) {
      resolve(null);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
      },
      (err) => {
        if (err && err.code === 1) {
          reject(err);
          return;
        }
        navigator.geolocation.getCurrentPosition(
          (fallbackPos) => {
            resolve({
              lat: fallbackPos.coords.latitude,
              lng: fallbackPos.coords.longitude,
            });
          },
          (fallbackErr) => {
            reject(fallbackErr);
          },
          { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
        );
      },
      { enableHighAccuracy: true, timeout: 5000, maximumAge: 60000 },
    );
  });
};

export default function Attendance({
  isVip = false,
  userId = "",
  accountKey = "guest",
  userName = "",
  userEmail = "",
  setActiveMenu,
  onNavigate,
}) {
  const [authUser, setAuthUser] = useState(null);
  const prevUidRef = useRef(null);
  const [activeMode, setActiveMode] = useState("qr"); // "qr" | "code"
  const [codeDigits, setCodeDigits] = useState("");
  const [attendanceLogs, setAttendanceLogs] = useState([]);
  const [isLoadingLogs, setIsLoadingLogs] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Pesan status & pemberitahuan redirect dari Training.jsx
  const [feedbackError, setFeedbackError] = useState("");
  const [feedbackSuccess, setFeedbackSuccess] = useState("");
  const [redirectNotice, setRedirectNotice] = useState(() => {
    const msg = sessionStorage.getItem("gym_checkin_required_notice") || "";
    if (msg) {
      sessionStorage.removeItem("gym_checkin_required_notice");
    }
    return msg;
  });

  // State Kamera QR
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const scanIntervalRef = useRef(null);
  const isProcessingScanRef = useRef(false);

  // State GPS Lokasi Gym
  const [gpsStatus, setGpsStatus] = useState("checking");
  const [userCoords, setUserCoords] = useState(null);

  // State Modal Kalender Hadir
  const [showCalendarModal, setShowCalendarModal] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState(() => new Date());

  // Identitas akun aktif
  const resolvedUid = authUser?.id || userId || null;
  const resolvedDisplayName =
    userName ||
    authUser?.user_metadata?.username ||
    authUser?.user_metadata?.full_name ||
    (authUser?.email ? authUser.email.split("@")[0] : "") ||
    (userEmail ? userEmail.split("@")[0] : "") ||
    (accountKey && accountKey !== "guest" ? accountKey : "Member");

  const storageKey = (
    resolvedUid ||
    accountKey ||
    resolvedDisplayName ||
    "guest"
  ).toLowerCase();

  const getKeyVariants = useCallback(() => {
    return Array.from(
      new Set(
        [
          resolvedUid ? resolvedUid.toLowerCase() : null,
          storageKey,
          (accountKey || "guest").toLowerCase(),
        ].filter(Boolean),
      ),
    );
  }, [resolvedUid, storageKey, accountKey]);

  const memberId = (() => {
    const savedId = localStorage.getItem(`gym_member_id_${storageKey}`);
    if (savedId && /^GYM-\d+$/.test(savedId)) return savedId;
    const generated = generateConsistentMemberId(
      resolvedUid || resolvedDisplayName || storageKey,
    );
    try {
      localStorage.setItem(`gym_member_id_${storageKey}`, generated);
    } catch {
      // Abaikan jika storage penuh
    }
    return generated;
  })();

  const writeLocalAttendance = useCallback(
    (logs) => {
      const serialized = JSON.stringify(logs);
      getKeyVariants().forEach((k) => {
        try {
          localStorage.setItem(`gym_attendance_${k}`, serialized);
        } catch {
          // Abaikan
        }
      });
    },
    [getKeyVariants],
  );

  // Navigasi ke Menu Latihan (Training)
  const handleGoToTraining = () => {
    if (typeof setActiveMenu === "function") {
      setActiveMenu("Training");
    } else if (typeof onNavigate === "function") {
      onNavigate("Training");
    }
    window.dispatchEvent(
      new CustomEvent("gym_navigate", { detail: { menu: "Training" } }),
    );
  };

  // Hentikan kamera QR secara aman
  const stopQrCamera = useCallback(() => {
    if (scanIntervalRef.current) {
      clearInterval(scanIntervalRef.current);
      scanIntervalRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    isProcessingScanRef.current = false;
    setIsCameraActive(false);
    setCameraError("");
  }, []);

  useEffect(() => {
    return () => {
      stopQrCamera();
    };
  }, [stopQrCamera]);

  // Hanya reset state ketika benar-benar berganti akun / logout (bukan saat pindah tab/window)
  useEffect(() => {
    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        const nextUser = session?.user || null;
        const nextUid = nextUser?.id || null;
        setAuthUser(nextUser);

        if (prevUidRef.current !== null && prevUidRef.current !== nextUid) {
          setAttendanceLogs([]);
          setFeedbackError("");
          setFeedbackSuccess("");
        }
        prevUidRef.current = nextUid;
      },
    );
    return () => {
      listener?.subscription?.unsubscribe();
    };
  }, []);

  // Helper update status check-out di Supabase secara aman
  const updateCheckoutInSupabase = async (
    filterCol,
    filterVal,
    nowIso,
    reason,
  ) => {
    const { error } = await supabase
      .from("gym_attendance_logs")
      .update({
        status: "checked_out",
        check_out_time: nowIso,
        checked_out_at: nowIso,
        exit_reason: reason,
      })
      .eq(filterCol, filterVal)
      .eq("status", "inside");

    if (error) {
      await supabase
        .from("gym_attendance_logs")
        .update({
          status: "checked_out",
          checked_out_at: nowIso,
          exit_reason: reason,
        })
        .eq(filterCol, filterVal)
        .eq("status", "inside");
    }
  };

  // Ambil data user Supabase & sinkronkan riwayat kehadiran
  const loadAttendanceData = useCallback(async () => {
    setIsLoadingLogs(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      setAuthUser(user || null);
      if (user?.id) {
        prevUidRef.current = user.id;
      }

      const activeUid = user?.id || userId || null;
      const todayStr = getLocalDateKey();

      // Muat cache lokal terlebih dahulu agar tampilan instan
      let cached = [];
      for (const k of getKeyVariants()) {
        const parsed = safeParseJson(
          localStorage.getItem(`gym_attendance_${k}`),
          [],
        );
        if (Array.isArray(parsed) && parsed.length > 0) {
          cached = parsed.map((item) => ({
            ...item,
            date: normalizeDateKey(item.date),
          }));
          break;
        }
      }
      if (cached.length > 0) {
        setAttendanceLogs(cached);
      }

      if (activeUid) {
        const { data: rows, error } = await supabase
          .from("gym_attendance_logs")
          .select("*")
          .eq("user_id", activeUid)
          .order("id", { ascending: false });

        if (!error && Array.isArray(rows)) {
          const normalized = rows.map((row) => ({
            id: row.id,
            date: normalizeDateKey(row.check_in_date),
            checkedInAt:
              row.check_in_time || row.checked_in_at || row.created_at,
            checkedOutAt: row.check_out_time || row.checked_out_at || null,
            status: row.status || "inside",
            exitReason: row.exit_reason || null,
            method: row.method || "QR / Kode",
          }));

          // Cek auto check-out jika diam selama 2 jam tanpa aktivitas
          const todayActive = normalized.find(
            (item) => item.date === todayStr && item.status === "inside",
          );
          if (todayActive) {
            const lastActRaw =
              localStorage.getItem(
                `gym_last_activity_${activeUid.toLowerCase()}`,
              ) || todayActive.checkedInAt;
            const lastActMs = Number(lastActRaw)
              ? Number(lastActRaw)
              : new Date(lastActRaw).getTime();

            if (
              !Number.isNaN(lastActMs) &&
              Date.now() - lastActMs >= INACTIVITY_LIMIT_MS
            ) {
              const nowIso = new Date().toISOString();
              await updateCheckoutInSupabase(
                "id",
                todayActive.id,
                nowIso,
                "inactivity_2h",
              );

              todayActive.status = "checked_out";
              todayActive.checkedOutAt = nowIso;
              todayActive.exitReason = "inactivity_2h";
            }
          }

          // Pertahankan data absen hari ini dari cache jika policy SELECT Supabase belum aktif
          const cachedToday = cached.find((item) => item.date === todayStr);
          const serverHasToday = normalized.some(
            (item) => item.date === todayStr,
          );
          const finalLogs =
            !serverHasToday && cachedToday
              ? [cachedToday, ...normalized]
              : normalized;

          setAttendanceLogs(finalLogs);
          writeLocalAttendance(finalLogs);
        }
      }
    } catch (err) {
      console.error("Gagal memuat data kehadiran:", err);
    } finally {
      setIsLoadingLogs(false);
    }
  }, [userId, authUser?.id, getKeyVariants, writeLocalAttendance]);

  useEffect(() => {
    loadAttendanceData();
  }, [loadAttendanceData]);

  // Dengarkan sinkronisasi dari Training.jsx & perubahan tab
  useEffect(() => {
    const handleSync = () => {
      loadAttendanceData();
    };
    window.addEventListener("storage", handleSync);
    window.addEventListener("gym_workout_completed", handleSync);
    window.addEventListener("gym_home_sync", handleSync);
    return () => {
      window.removeEventListener("storage", handleSync);
      window.removeEventListener("gym_workout_completed", handleSync);
      window.removeEventListener("gym_home_sync", handleSync);
    };
  }, [loadAttendanceData]);

  // Periksa status GPS perangkat saat halaman dibuka
  useEffect(() => {
    let isMounted = true;
    fetchCurrentPositionWithFallback()
      .then((coords) => {
        if (!isMounted) return;
        if (coords) {
          setUserCoords(coords);
        }
        setGpsStatus("ready");
      })
      .catch((err) => {
        if (!isMounted) return;
        setGpsStatus(err?.code === 1 ? "denied" : "unavailable");
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const todayStr = getLocalDateKey();
  const todayAttendance = attendanceLogs.find(
    (item) => normalizeDateKey(item.date) === todayStr,
  );
  const hasCheckedInToday = Boolean(todayAttendance);
  const isInsideGymToday = todayAttendance?.status === "inside";

  // Matikan kamera otomatis begitu status berubah menjadi sudah absen hari ini
  useEffect(() => {
    if (hasCheckedInToday && isCameraActive) {
      stopQrCamera();
    }
  }, [hasCheckedInToday, isCameraActive, stopQrCamera]);

  // Hitung jumlah hari hadir di bulan berjalan
  const nowDate = new Date();
  const currentMonthPrefix = `${nowDate.getFullYear()}-${String(
    nowDate.getMonth() + 1,
  ).padStart(2, "0")}`;
  const monthlyPresentCount = Array.from(
    new Set(
      attendanceLogs
        .map((log) => normalizeDateKey(log.date))
        .filter((d) => d.startsWith(currentMonthPrefix)),
    ),
  ).length;

  // Validasi radius lokasi gedung gym
  const validateGymLocation = async () => {
    try {
      let gymLat = null;
      let gymLng = null;
      let maxRadiusMeters = 250;

      const localGymGeo = safeParseJson(
        localStorage.getItem("gym_location_config"),
        null,
      );
      if (localGymGeo?.lat && localGymGeo?.lng) {
        gymLat = Number(localGymGeo.lat);
        gymLng = Number(localGymGeo.lng);
        if (localGymGeo.radius) maxRadiusMeters = Number(localGymGeo.radius);
      } else {
        const { data: settingsRow } = await supabase
          .from("gym_settings")
          .select("*")
          .limit(1)
          .maybeSingle();

        const rawLat = settingsRow?.latitude ?? settingsRow?.gym_lat;
        const rawLng = settingsRow?.longitude ?? settingsRow?.gym_lng;

        if (rawLat && rawLng) {
          gymLat = Number(rawLat);
          gymLng = Number(rawLng);
          if (settingsRow.max_radius_meters) {
            maxRadiusMeters = Number(settingsRow.max_radius_meters);
          }
        }
      }

      if (!gymLat || !gymLng) {
        return { ok: true };
      }

      let activeCoords = userCoords;
      if (!activeCoords && "geolocation" in navigator) {
        try {
          activeCoords = await fetchCurrentPositionWithFallback();
          if (activeCoords) {
            setUserCoords(activeCoords);
            setGpsStatus("ready");
          }
        } catch (geoErr) {
          if (geoErr?.code === 1) {
            setGpsStatus("denied");
            return {
              ok: false,
              message:
                "Izin lokasi di browser diblokir. Klik ikon pengaturan di sebelah kiri alamat web lalu izinkan Location, kemudian coba lagi.",
            };
          }
          setGpsStatus("unavailable");
          return {
            ok: false,
            message:
              "Layanan GPS belum aktif. Aktifkan Location di pengaturan Windows/perangkat terlebih dahulu untuk absen di area gym.",
          };
        }
      }

      if (!activeCoords) {
        return {
          ok: false,
          message:
            "Layanan GPS belum aktif. Aktifkan lokasi perangkat terlebih dahulu untuk absen di area gym.",
        };
      }

      const distance = calculateDistanceMeters(
        activeCoords.lat,
        activeCoords.lng,
        gymLat,
        gymLng,
      );

      if (distance > maxRadiusMeters) {
        setGpsStatus("out_of_range");
        return {
          ok: false,
          message: `Posisi kamu berada ${Math.round(distance)} m dari area gym (batas maksimal ${maxRadiusMeters} m).`,
        };
      }

      return { ok: true };
    } catch {
      return { ok: true };
    }
  };

  // Validasi nilai QR yang terbaca kamera
  const validateQrPayload = async (rawQrValue) => {
    const cleaned = String(rawQrValue || "").trim();
    if (!cleaned) {
      return { ok: false, message: "QR code kosong atau tidak terbaca." };
    }

    try {
      const { data: settingRow, error: settingErr } = await supabase
        .from("gym_settings")
        .select("*")
        .limit(1)
        .maybeSingle();

      if (!settingErr && settingRow) {
        const allowedQr = [
          settingRow.qr_scanned_text,
          settingRow.qr_code,
          settingRow.official_qr,
          "GYM-OFFICIAL-CHECKIN-QR",
        ]
          .filter(Boolean)
          .map((v) => String(v).trim().toUpperCase());

        if (!allowedQr.includes(cleaned.toUpperCase())) {
          return {
            ok: false,
            message: `QR "${cleaned}" bukan QR resmi check-in gym.`,
          };
        }
        return { ok: true };
      }
    } catch {
      // Lanjut ke validasi default
    }

    if (cleaned.toUpperCase().startsWith("GYM-")) {
      return { ok: true };
    }

    return {
      ok: false,
      message: "QR code tidak dikenali sebagai QR check-in gym.",
    };
  };

  // Validasi kode harian manual GYM-xxx
  const validateDailyCodeWithAdmin = async (fullCode) => {
    const normalizedInput = fullCode.trim().toUpperCase();
    if (!/^GYM-\d{1,8}$/.test(normalizedInput)) {
      return {
        ok: false,
        message: "Masukkan angka kode harian yang valid dari meja resepsionis.",
      };
    }

    try {
      const { data: settingRow, error: settingErr } = await supabase
        .from("gym_settings")
        .select("*")
        .limit(1)
        .maybeSingle();

      if (!settingErr && settingRow?.daily_code) {
        const expected = String(settingRow.daily_code).trim().toUpperCase();
        const formattedExpected = expected.startsWith("GYM-")
          ? expected
          : `GYM-${expected}`;
        if (normalizedInput !== formattedExpected) {
          return {
            ok: false,
            message: `Kode ${normalizedInput} tidak cocok dengan kode aktif hari ini.`,
          };
        }
        return { ok: true };
      }

      const localAdminCode =
        localStorage.getItem("gym_daily_code") ||
        localStorage.getItem("gym_admin_daily_code");
      if (localAdminCode) {
        const expectedLocal = localAdminCode.trim().toUpperCase();
        const formattedLocal = expectedLocal.startsWith("GYM-")
          ? expectedLocal
          : `GYM-${expectedLocal}`;
        if (normalizedInput !== formattedLocal) {
          return {
            ok: false,
            message: `Kode ${normalizedInput} tidak cocok dengan kode harian hari ini.`,
          };
        }
      }

      return { ok: true };
    } catch {
      return { ok: true };
    }
  };

  // Proses utama Check-In (1x per hari per akun)
  const processCheckIn = async (
    methodLabel,
    options = { qrValue: "", dailyCode: "" },
  ) => {
    if (hasCheckedInToday || isSubmitting) return;

    setFeedbackError("");
    setFeedbackSuccess("");
    setIsSubmitting(true);

    try {
      const geoCheck = await validateGymLocation();
      if (!geoCheck.ok) {
        setFeedbackError(geoCheck.message);
        return;
      }

      if (options.qrValue) {
        const qrCheck = await validateQrPayload(options.qrValue);
        if (!qrCheck.ok) {
          setFeedbackError(qrCheck.message);
          return;
        }
      }

      if (options.dailyCode) {
        const codeCheck = await validateDailyCodeWithAdmin(options.dailyCode);
        if (!codeCheck.ok) {
          setFeedbackError(codeCheck.message);
          return;
        }
      }

      const nowIso = new Date().toISOString();
      const safeMemberName =
        String(resolvedDisplayName || "Member").trim() || "Member";

      const newEntry = {
        id: Date.now(),
        date: todayStr,
        checkedInAt: nowIso,
        checkedOutAt: null,
        status: "inside",
        exitReason: null,
        method: methodLabel,
      };

      if (resolvedUid) {
        const { data: existingToday } = await supabase
          .from("gym_attendance_logs")
          .select("id")
          .eq("user_id", resolvedUid)
          .eq("check_in_date", todayStr)
          .limit(1)
          .maybeSingle();

        if (existingToday) {
          await loadAttendanceData();
          stopQrCamera();
          return;
        }

        const { data: insertedRow, error: insertErr } = await supabase
          .from("gym_attendance_logs")
          .insert({
            user_id: resolvedUid,
            member_name: safeMemberName,
            check_in_date: todayStr,
            check_in_time: nowIso,
            checked_in_at: nowIso,
            status: "inside",
            method: methodLabel,
          })
          .select()
          .maybeSingle();

        if (insertErr) {
          console.error("Gagal insert absensi ke Supabase:", insertErr);
          const detailMsg = [
            insertErr.message,
            insertErr.details,
            insertErr.hint,
          ]
            .filter(Boolean)
            .join(" — ");
          setFeedbackError(
            `Gagal menyimpan absensi ke server: ${detailMsg || "Periksa izin akses (RLS) akun Anda."}`,
          );
          return;
        }

        if (insertedRow) {
          newEntry.id = insertedRow.id;
        }
      }

      const updatedLogs = [
        newEntry,
        ...attendanceLogs.filter(
          (item) => normalizeDateKey(item.date) !== todayStr,
        ),
      ];
      setAttendanceLogs(updatedLogs);
      writeLocalAttendance(updatedLogs);

      getKeyVariants().forEach((k) => {
        localStorage.setItem(`gym_last_activity_${k}`, String(Date.now()));
      });

      stopQrCamera();
      setCodeDigits("");
      setRedirectNotice("");
      setFeedbackSuccess("Check-in berhasil! Selamat berlatih di area gym.");
      window.dispatchEvent(new Event("storage"));
    } catch (err) {
      console.error("Gagal memproses check-in:", err);
      setFeedbackError("Terjadi kendala saat mencatat kehadiran. Coba lagi.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Submit Kode Harian (awalan GYM- tetap + angka dari user)
  const handleDailyCodeSubmit = async (e) => {
    e.preventDefault();
    if (hasCheckedInToday || isSubmitting) return;

    const cleanDigits = codeDigits.replace(/\D/g, "");
    if (!cleanDigits) {
      setFeedbackError("Masukkan angka kode harian terlebih dahulu.");
      return;
    }

    const fullCode = `GYM-${cleanDigits}`;
    await processCheckIn(`Kode Harian (${fullCode})`, { dailyCode: fullCode });
  };

  // Mulai Kamera Pemindai QR Otomatis (BarcodeDetector + fallback jsQR)
  const handleStartQrCamera = async () => {
    if (hasCheckedInToday) return;
    setCameraError("");
    setFeedbackError("");
    isProcessingScanRef.current = false;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
        audio: false,
      });
      streamRef.current = stream;
      setIsCameraActive(true);

      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 100);

      const detector =
        "BarcodeDetector" in window
          ? new window.BarcodeDetector({ formats: ["qr_code"] })
          : null;
      const canvasEl = document.createElement("canvas");
      const canvasCtx = canvasEl.getContext("2d", {
        willReadFrequently: true,
      });

      scanIntervalRef.current = setInterval(async () => {
        if (
          isProcessingScanRef.current ||
          !videoRef.current ||
          videoRef.current.readyState < 2
        ) {
          return;
        }

        try {
          let rawValue = "";

          if (detector) {
            const barcodes = await detector.detect(videoRef.current);
            if (barcodes && barcodes.length > 0) {
              rawValue = String(barcodes[0].rawValue || "").trim();
            }
          }

          if (!rawValue && canvasCtx && videoRef.current.videoWidth > 0) {
            const vw = videoRef.current.videoWidth;
            const vh = videoRef.current.videoHeight;
            const maxDim = 640;
            const scale = Math.min(1, maxDim / Math.max(vw, vh));
            const targetW = Math.floor(vw * scale);
            const targetH = Math.floor(vh * scale);

            canvasEl.width = targetW;
            canvasEl.height = targetH;
            canvasCtx.drawImage(videoRef.current, 0, 0, targetW, targetH);

            const imageData = canvasCtx.getImageData(0, 0, targetW, targetH);
            const decoded = jsQR(
              imageData.data,
              imageData.width,
              imageData.height,
              { inversionAttempts: "attemptBoth" },
            );
            if (decoded?.data) {
              rawValue = String(decoded.data || "").trim();
            }
          }

          if (rawValue) {
            isProcessingScanRef.current = true;
            stopQrCamera();
            await processCheckIn("Kamera QR", { qrValue: rawValue });
          }
        } catch {
          // Lanjutkan pemindaian frame berikutnya
        }
      }, 350);
    } catch {
      setCameraError(
        "Kamera tidak dapat diakses. Izinkan akses kamera di browser atau gunakan tab Kode Harian.",
      );
      setIsCameraActive(false);
    }
  };

  // Proses Keluar Gym Manual (Check-Out)
  const handleManualCheckOut = async () => {
    if (!todayAttendance || !isInsideGymToday || isSubmitting) return;
    setIsSubmitting(true);
    setFeedbackError("");

    try {
      const nowIso = new Date().toISOString();

      if (resolvedUid) {
        if (todayAttendance.id && typeof todayAttendance.id === "number") {
          await updateCheckoutInSupabase(
            "id",
            todayAttendance.id,
            nowIso,
            "manual_checkout",
          );
        } else {
          await updateCheckoutInSupabase(
            "user_id",
            resolvedUid,
            nowIso,
            "manual_checkout",
          );
        }
      }

      const updatedLogs = attendanceLogs.map((log) =>
        normalizeDateKey(log.date) === todayStr
          ? {
              ...log,
              status: "checked_out",
              checkedOutAt: nowIso,
              exitReason: "manual_checkout",
            }
          : log,
      );

      setAttendanceLogs(updatedLogs);
      writeLocalAttendance(updatedLogs);
      setFeedbackSuccess(
        `Check-out berhasil dicatat pada pukul ${formatTimeWIB(nowIso)}.`,
      );
      window.dispatchEvent(new Event("storage"));
    } catch (err) {
      console.error("Gagal check-out manual:", err);
      setFeedbackError("Gagal mencatat check-out. Silakan coba lagi.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Pembantu render Kalender Hadir Bulanan
  const renderMonthlyCalendarDays = () => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstDayIndex = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const presentMap = new Map();
    attendanceLogs.forEach((log) => {
      const key = normalizeDateKey(log.date);
      if (key) presentMap.set(key, log);
    });

    const cells = [];
    for (let i = 0; i < firstDayIndex; i += 1) {
      cells.push(<div key={`empty-${i}`} className="h-10" />);
    }

    for (let day = 1; day <= daysInMonth; day += 1) {
      const dateKey = `${year}-${String(month + 1).padStart(2, "0")}-${String(
        day,
      ).padStart(2, "0")}`;
      const logForDay = presentMap.get(dateKey);
      const isTodayCell = dateKey === todayStr;

      cells.push(
        <div
          key={dateKey}
          title={
            logForDay
              ? `Hadir • Masuk ${formatTimeWIB(logForDay.checkedInAt)}${
                  logForDay.checkedOutAt
                    ? ` • Keluar ${formatTimeWIB(logForDay.checkedOutAt)}`
                    : ""
                }`
              : dateKey
          }
          className={`h-10 rounded-xl flex flex-col items-center justify-center text-xs font-bold border transition-all ${
            logForDay
              ? "bg-[#0e4d35] text-white border-[#0e4d35] shadow-2xs"
              : isTodayCell
                ? "bg-emerald-50 text-[#0e4d35] border-emerald-400"
                : "bg-stone-50/70 text-stone-600 border-stone-200/70"
          }`}
        >
          <span>{day}</span>
          {logForDay && (
            <span className="text-[8px] leading-none text-emerald-200 mt-0.5">
              ✓
            </span>
          )}
        </div>,
      );
    }

    return cells;
  };

  return (
    <div className="space-y-6 font-sans text-stone-900 pb-12 max-w-7xl mx-auto">
      {/* PEMBERITAHUAN WAJIB CHECK-IN DARI MENU TRAINING */}
      {redirectNotice && !hasCheckedInToday && (
        <div className="bg-amber-50 border border-amber-300 text-amber-900 rounded-2xl px-4 py-3.5 text-xs font-bold flex items-center justify-between gap-3 shadow-2xs">
          <span>{redirectNotice}</span>
          <button
            type="button"
            onClick={() => setRedirectNotice("")}
            className="text-amber-700 hover:text-amber-950 font-black cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* HEADER HALAMAN */}
      <div className="space-y-1.5">
        <div className="flex items-center space-x-2">
          <span className="text-[10px] font-black text-[#0e4d35] uppercase tracking-widest">
            ABSENSI &amp; KEHADIRAN GYM
          </span>
          {isLoadingLogs && (
            <span className="text-[10px] font-bold text-stone-400">
              • Memuat data...
            </span>
          )}
        </div>
        <h1 className="text-3xl sm:text-4xl font-serif font-bold text-stone-900 tracking-tight">
          Kehadiran{" "}
          <span className="italic font-serif text-[#0e4d35]">harian</span> gym.
        </h1>
        <p className="text-xs text-stone-500 max-w-2xl leading-relaxed">
          Cukup 1 kali pindai kartu QR di meja kasir atau masukkan kode harian
          saat tiba di gym. Jam keluar tercatat otomatis saat menyelesaikan
          minimal 3 alat latihan, diam selama 2 jam, atau meninggalkan area gym.
        </p>
      </div>

      {/* GRID KONTEN UTAMA */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* KOLOM KIRI: PEMINDAI QR / KODE HARIAN ATAU STATUS SUDAH HADIR */}
        <div className="lg:col-span-7 bg-white rounded-3xl p-6 sm:p-7 border border-stone-200/80 shadow-xs space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span className="text-[10px] font-black text-stone-400 uppercase tracking-widest block">
                PEMINDAI LOKASI GYM
              </span>
              <h2 className="text-xl font-serif font-bold text-stone-900">
                Scan QR atau Kode Harian
              </h2>
            </div>

            {/* TOMBOL TAB KAMERA QR & KODE HARIAN */}
            <div
              title={
                hasCheckedInToday
                  ? "Kamu sudah absen hari ini. Pemindai & kode harian dinonaktifkan."
                  : "Pilih metode absen"
              }
              className={`inline-flex items-center p-1 rounded-2xl border transition-all self-start sm:self-auto ${
                hasCheckedInToday
                  ? "bg-stone-200/80 border-stone-300/80 opacity-45 cursor-not-allowed select-none"
                  : "bg-stone-100 border-stone-200/80"
              }`}
            >
              <button
                type="button"
                disabled={hasCheckedInToday}
                onClick={() => {
                  if (hasCheckedInToday) return;
                  setActiveMode("qr");
                  setFeedbackError("");
                }}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  hasCheckedInToday
                    ? "text-stone-500 bg-transparent cursor-not-allowed pointer-events-none"
                    : activeMode === "qr"
                      ? "bg-white text-stone-900 shadow-2xs cursor-pointer"
                      : "text-stone-500 hover:text-stone-800 cursor-pointer"
                }`}
              >
                Kamera QR
              </button>

              <button
                type="button"
                disabled={hasCheckedInToday}
                onClick={() => {
                  if (hasCheckedInToday) return;
                  stopQrCamera();
                  setActiveMode("code");
                  setFeedbackError("");
                }}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  hasCheckedInToday
                    ? "text-stone-500 bg-transparent cursor-not-allowed pointer-events-none"
                    : activeMode === "code"
                      ? "bg-white text-stone-900 shadow-2xs cursor-pointer"
                      : "text-stone-500 hover:text-stone-800 cursor-pointer"
                }`}
              >
                Kode Harian
              </button>
            </div>
          </div>

          {/* PESAN ERROR / SUKSES */}
          {feedbackError && (
            <div className="bg-red-50 border border-red-200 text-red-800 rounded-2xl px-4 py-3 text-xs font-bold">
              {feedbackError}
            </div>
          )}

          {feedbackSuccess && !hasCheckedInToday && (
            <div className="bg-emerald-50 border border-emerald-200 text-[#0e4d35] rounded-2xl px-4 py-3 text-xs font-bold">
              ✓ {feedbackSuccess}
            </div>
          )}

          {/* KONTEN AREA UTAMA: SUDAH ABSEN VS BELUM ABSEN */}
          {hasCheckedInToday ? (
            <div className="bg-[#EBF5F0] border border-emerald-900/10 rounded-3xl p-6 sm:p-8 text-center space-y-4">
              <div className="w-16 h-16 rounded-full bg-[#0e4d35] text-white flex items-center justify-center text-3xl mx-auto shadow-sm">
                ✓
              </div>

              <div className="space-y-1">
                <span className="text-[10px] font-black text-[#0e4d35] uppercase tracking-widest block">
                  {isInsideGymToday
                    ? "SUDAH HADIR ✓ · BERADA DI AREA GYM"
                    : "SUDAH HADIR ✓ · SESI HARI INI SELESAI"}
                </span>
                <h3 className="text-2xl sm:text-3xl font-serif font-bold text-stone-900">
                  Selamat berlatih, {resolvedDisplayName}!
                </h3>
                <p className="text-xs text-stone-600 font-medium">
                  {formatLongDateID(nowDate)} · Masuk pukul{" "}
                  {formatTimeWIB(todayAttendance.checkedInAt)}
                  {!isInsideGymToday && todayAttendance.checkedOutAt
                    ? ` · Keluar pukul ${formatTimeWIB(todayAttendance.checkedOutAt)}`
                    : ""}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleGoToTraining}
                  className="bg-[#0e4d35] hover:bg-[#093624] text-white text-xs font-bold px-5 py-3 rounded-2xl shadow-xs transition-all cursor-pointer"
                >
                  Buka Menu Latihan →
                </button>

                {isInsideGymToday ? (
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={handleManualCheckOut}
                    className="bg-white hover:bg-stone-50 text-stone-800 border border-stone-200 text-xs font-bold px-5 py-3 rounded-2xl transition-all cursor-pointer disabled:opacity-50"
                  >
                    {isSubmitting ? "Memproses..." : "Keluar Gym (Check-Out)"}
                  </button>
                ) : (
                  <span className="bg-white/90 text-[#0e4d35] border border-emerald-200 text-xs font-bold px-4 py-3 rounded-2xl">
                    ✓ Sudah Check-Out Hari Ini
                  </span>
                )}
              </div>

              <p className="text-[11px] text-stone-500 max-w-md mx-auto leading-relaxed pt-1">
                Jam keluar tercatat otomatis setelah menyelesaikan 3 alat
                latihan (dan otomatis diperbarui jika lanjut ke alat ke-4, ke-5,
                dst.) atau setelah diam 2 jam tanpa aktivitas.
              </p>
            </div>
          ) : activeMode === "qr" ? (
            /* MODE 1: PEMINDAI KAMERA QR OTOMATIS */
            <div className="bg-stone-50 border border-stone-200/80 rounded-3xl p-6 text-center space-y-4">
              {isCameraActive ? (
                <div className="space-y-3">
                  <div className="relative w-full max-w-sm h-64 mx-auto rounded-2xl overflow-hidden bg-black border-2 border-[#0e4d35] shadow-sm">
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-6 border-2 border-emerald-400/80 rounded-2xl pointer-events-none" />
                    <span className="absolute bottom-2.5 left-1/2 -translate-x-1/2 bg-black/75 text-white text-[10px] font-bold px-3 py-1 rounded-full whitespace-nowrap">
                      {isSubmitting
                        ? "Memproses check-in..."
                        : "Arahkan kamera ke Kartu QR — otomatis terbaca"}
                    </span>
                  </div>

                  <div className="flex items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={stopQrCamera}
                      className="bg-white hover:bg-stone-100 text-stone-700 border border-stone-200 text-xs font-bold px-4 py-2.5 rounded-xl transition-all cursor-pointer"
                    >
                      Tutup Kamera
                    </button>
                  </div>
                </div>
              ) : (
                <div className="py-6 space-y-4">
                  <div className="w-16 h-16 rounded-2xl bg-[#E6F0EC] text-[#0e4d35] flex items-center justify-center mx-auto">
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="w-7 h-7"
                    >
                      <path d="M3 7V5a2 2 0 0 1 2-2h2" />
                      <path d="M17 3h2a2 2 0 0 1 2 2v2" />
                      <path d="M21 17v2a2 2 0 0 1-2 2h-2" />
                      <path d="M7 21H5a2 2 0 0 1-2-2v-2" />
                      <rect x="7" y="7" width="4" height="4" rx="0.5" />
                      <rect x="13" y="7" width="4" height="4" rx="0.5" />
                      <rect x="7" y="13" width="4" height="4" rx="0.5" />
                      <path d="M13 13h4v4h-4" />
                    </svg>
                  </div>
                  <div className="space-y-1 max-w-sm mx-auto">
                    <h3 className="text-base font-serif font-bold text-stone-900">
                      Pindai Kartu QR Meja Kasir
                    </h3>
                    <p className="text-xs text-stone-500 leading-relaxed">
                      Aktifkan kamera dan arahkan ke kode QR yang tersedia di
                      resepsionis untuk mencatat kehadiran hari ini secara
                      otomatis.
                    </p>
                  </div>

                  {cameraError && (
                    <p className="text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2 max-w-md mx-auto">
                      {cameraError}
                    </p>
                  )}

                  <div className="flex items-center justify-center">
                    <button
                      type="button"
                      onClick={handleStartQrCamera}
                      className="bg-[#0e4d35] hover:bg-[#093624] text-white text-xs font-bold px-5 py-3 rounded-2xl shadow-xs transition-all cursor-pointer"
                    >
                      Buka Kamera Pemindai QR
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* MODE 2: INPUT KODE HARIAN DENGAN AWALAN TETAP GYM- */
            <form
              onSubmit={handleDailyCodeSubmit}
              className="bg-stone-50 border border-stone-200/80 rounded-3xl p-6 space-y-4"
            >
              <div className="space-y-1">
                <span className="text-[10px] font-black text-[#0e4d35] uppercase tracking-widest block">
                  INPUT KODE HARIAN RESEPSIONIS
                </span>
                <h3 className="text-base font-serif font-bold text-stone-900">
                  Masukkan Angka Kode Harian
                </h3>
                <p className="text-xs text-stone-500">
                  Awalan <strong>GYM-</strong> sudah terpasang otomatis. Cukup
                  ketikkan angka yang diberikan admin/kasir.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <div className="flex-1 flex items-center bg-white border-2 border-stone-200 focus-within:border-[#0e4d35] rounded-2xl overflow-hidden transition-all">
                  <span className="px-4 py-3 bg-[#EEF4F0] text-[#0e4d35] font-extrabold text-sm tracking-wider border-r border-stone-200 select-none">
                    GYM-
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={6}
                    value={codeDigits}
                    onChange={(e) => {
                      const onlyDigits = e.target.value.replace(/\D/g, "");
                      setCodeDigits(onlyDigits);
                    }}
                    placeholder="Contoh: 123"
                    className="w-full px-3.5 py-3 text-sm font-bold text-stone-900 placeholder-stone-400 focus:outline-none tracking-widest"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting || !codeDigits.trim()}
                  className="bg-[#0e4d35] hover:bg-[#093624] disabled:opacity-45 text-white text-xs font-bold px-6 py-3.5 rounded-2xl shadow-xs transition-all cursor-pointer shrink-0"
                >
                  {isSubmitting ? "Memeriksa..." : "Konfirmasi Hadir ✓"}
                </button>
              </div>
            </form>
          )}
        </div>

        {/* KOLOM KANAN: STATUS HARI INI, CARA ABSEN & KEHADIRAN BULAN INI */}
        <div className="lg:col-span-5 space-y-5">
          {/* KARTU 1: STATUS HARI INI */}
          <div
            className={`rounded-3xl p-6 border space-y-4 transition-all ${
              hasCheckedInToday
                ? "bg-[#EBF5F0] border-emerald-900/15"
                : "bg-white border-stone-200/80 shadow-xs"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black text-stone-500 uppercase tracking-widest">
                STATUS HARI INI
              </span>
              <span className="bg-amber-100 text-amber-900 text-[10px] font-extrabold px-3 py-1 rounded-full uppercase tracking-wider">
                {isVip ? "MEMBER VIP" : "MEMBER AKTIF"}
              </span>
            </div>

            <div className="text-2xl font-serif font-bold text-stone-900">
              {hasCheckedInToday ? "Sudah Hadir ✓" : "Belum Absen"}
            </div>

            <div className="bg-white/95 rounded-2xl p-4 border border-stone-200/70 flex items-center justify-between gap-2">
              <div>
                <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">
                  AKUN TERHUBUNG
                </span>
                <span className="text-sm font-bold text-stone-900">
                  {resolvedDisplayName}
                </span>
              </div>
              <div className="text-right">
                <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">
                  ID MEMBER
                </span>
                <span className="text-sm font-extrabold text-[#0e4d35]">
                  {memberId}
                </span>
              </div>
            </div>

            <div className="text-xs text-stone-600 font-medium flex items-center justify-between">
              <span>
                {hasCheckedInToday ? (
                  <>
                    Check-in hari ini:{" "}
                    <strong className="text-stone-900">
                      Pukul {formatTimeWIB(todayAttendance.checkedInAt)}
                    </strong>
                  </>
                ) : (
                  "Silakan scan QR atau masukkan kode harian saat tiba."
                )}
              </span>
              {gpsStatus === "denied" && (
                <span className="text-[10px] font-bold text-amber-700">
                  GPS Diblokir
                </span>
              )}
            </div>
          </div>

          {/* KARTU 2: TIGA LANGKAH CEPAT */}
          <div className="bg-white rounded-3xl p-6 border border-stone-200/80 shadow-xs space-y-4">
            <div>
              <span className="text-[10px] font-black text-stone-400 uppercase tracking-widest block">
                CARA ABSEN
              </span>
              <h3 className="text-lg font-serif font-bold text-stone-900">
                Tiga langkah cepat
              </h3>
            </div>

            <ol className="space-y-3 text-xs text-stone-600 leading-relaxed">
              <li className="flex items-start space-x-3">
                <span className="w-6 h-6 rounded-full bg-[#E6F0EC] text-[#0e4d35] font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                  1
                </span>
                <span>
                  Pastikan berada di{" "}
                  <strong className="text-stone-800">lokasi gedung gym</strong>{" "}
                  dengan layanan GPS aktif.
                </span>
              </li>
              <li className="flex items-start space-x-3">
                <span className="w-6 h-6 rounded-full bg-[#E6F0EC] text-[#0e4d35] font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                  2
                </span>
                <span>
                  Pindai <strong className="text-stone-800">Kartu QR</strong> di
                  meja resepsionis atau ketik kode harian{" "}
                  <strong className="text-stone-800">GYM-***</strong> satu kali
                  saat datang.
                </span>
              </li>
              <li className="flex items-start space-x-3">
                <span className="w-6 h-6 rounded-full bg-[#E6F0EC] text-[#0e4d35] font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                  3
                </span>
                <span>
                  Status berubah menjadi{" "}
                  <strong className="text-stone-800">Sudah Hadir ✓</strong>.
                  Lanjutkan ke halaman{" "}
                  <strong className="text-stone-800">Latihan</strong> untuk
                  memulai alat dan mencatat progres.
                </span>
              </li>
            </ol>
          </div>

          {/* KARTU 3: KEHADIRAN BULAN INI */}
          <div className="bg-white rounded-3xl p-6 border border-stone-200/80 shadow-xs flex items-center justify-between gap-3">
            <div>
              <span className="text-[10px] font-black text-stone-400 uppercase tracking-widest block">
                KEHADIRAN BULAN INI
              </span>
              <div className="flex items-baseline space-x-1.5 mt-1">
                <span className="text-3xl font-serif font-bold text-stone-900">
                  {monthlyPresentCount}
                </span>
                <span className="text-xs font-medium text-stone-500">
                  hari hadir
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setCalendarMonth(new Date());
                setShowCalendarModal(true);
              }}
              className="bg-stone-50 hover:bg-stone-100 border border-stone-200 text-stone-800 text-xs font-bold px-4 py-2.5 rounded-2xl transition-all cursor-pointer"
            >
              Kalender Hadir →
            </button>
          </div>
        </div>
      </div>

      {/* MODAL KALENDER KEHADIRAN BULANAN */}
      {showCalendarModal && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 border border-stone-200 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div>
                <span className="text-[10px] font-black text-[#0e4d35] uppercase tracking-widest block">
                  REKAP ABSENSI
                </span>
                <h3 className="text-xl font-serif font-bold text-stone-900">
                  Kalender Kehadiran
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCalendarModal(false)}
                className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 text-stone-600 font-bold text-xs flex items-center justify-center cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() =>
                  setCalendarMonth(
                    new Date(
                      calendarMonth.getFullYear(),
                      calendarMonth.getMonth() - 1,
                      1,
                    ),
                  )
                }
                className="px-3 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-xs font-bold text-stone-700 cursor-pointer"
              >
                ‹ Sebelumnya
              </button>
              <span className="text-sm font-serif font-bold text-stone-900">
                {MONTH_NAMES_ID[calendarMonth.getMonth()]}{" "}
                {calendarMonth.getFullYear()}
              </span>
              <button
                type="button"
                onClick={() =>
                  setCalendarMonth(
                    new Date(
                      calendarMonth.getFullYear(),
                      calendarMonth.getMonth() + 1,
                      1,
                    ),
                  )
                }
                className="px-3 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-xs font-bold text-stone-700 cursor-pointer"
              >
                Berikutnya ›
              </button>
            </div>

            <div className="grid grid-cols-7 gap-1.5 text-center">
              {CALENDAR_DAYS_HEADER.map((d) => (
                <span
                  key={d}
                  className="text-[10px] font-bold text-stone-400 uppercase py-1"
                >
                  {d}
                </span>
              ))}
              {renderMonthlyCalendarDays()}
            </div>

            <div className="pt-2 border-t border-stone-100 flex items-center justify-between text-xs text-stone-500">
              <span>
                Total hadir bulan ini:{" "}
                <strong className="text-stone-900">
                  {monthlyPresentCount} hari
                </strong>
              </span>
              <button
                type="button"
                onClick={() => setShowCalendarModal(false)}
                className="bg-[#0e4d35] text-white font-bold px-4 py-2 rounded-xl cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
