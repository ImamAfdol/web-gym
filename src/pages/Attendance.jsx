import React, {
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
} from "react";
import jsQR from "jsqr";
import { supabase } from "../lib/supabaseClient";

const INACTIVITY_LIMIT_MS = 2 * 60 * 60 * 1000; // 2 jam tanpa aktivitas -> auto check-out
// 0 = Minggu, 1–4 = Senin–Kamis, 5 = Jumat, 6 = Sabtu (satuan menit dari 00.00)
const GYM_SCHEDULE = {
  0: [], // Minggu: Tutup (Latihan di rumah / gym lain)
  1: [
    [8 * 60, 12 * 60],
    [16 * 60, 23 * 60],
  ],
  2: [
    [8 * 60, 12 * 60],
    [16 * 60, 23 * 60],
  ],
  3: [
    [8 * 60, 12 * 60],
    [16 * 60, 23 * 60],
  ],
  4: [
    [8 * 60, 12 * 60],
    [16 * 60, 23 * 60],
  ],
  5: [
    [8 * 60, 11 * 60],
    [16 * 60, 23 * 60],
  ], // Jumat
  6: [
    [8 * 60, 12 * 60],
    [16 * 60, 18 * 60],
  ], // Sabtu
};

const getWibParts = (dateInput = new Date()) => {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(d);

  const map = {};
  parts.forEach((p) => {
    map[p.type] = p.value;
  });

  const dayMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const hourNum = Number(map.hour) % 24;
  return {
    day: dayMap[map.weekday] ?? d.getDay(),
    year: map.year,
    month: map.month,
    dayOfMonth: map.day,
    hour: hourNum,
    minute: Number(map.minute),
    hourStr: String(hourNum).padStart(2, "0"),
    minuteStr: map.minute,
  };
};

const getLocalDateKey = (dateObj = new Date()) => {
  const { year, month, dayOfMonth } = getWibParts(dateObj);
  return `${year}-${month}-${dayOfMonth}`;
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

const formatCleanTime = (dateObj = new Date()) => {
  const { hourStr, minuteStr } = getWibParts(dateObj);
  return `${hourStr}.${minuteStr}`;
};

const formatTimeWIB = (isoOrDate) => {
  if (!isoOrDate) return "--.-- WIB";
  if (typeof isoOrDate === "string") {
    const simpleMatch = isoOrDate
      .trim()
      .match(/^(\d{1,2})[:.](\d{2})(?:[:.]\d{2})?$/);
    if (simpleMatch) {
      return `${simpleMatch[1].padStart(2, "0")}.${simpleMatch[2]} WIB`;
    }
  }
  const d = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return "--.-- WIB";
  const { hourStr, minuteStr } = getWibParts(d);
  return `${hourStr}.${minuteStr} WIB`;
};

const formatLongDateID = (dateObj = new Date()) => {
  return dateObj.toLocaleDateString("id-ID", {
    timeZone: "Asia/Jakarta",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
};

const formatMethodDisplayLabel = (rawMethod) => {
  const m = String(rawMethod || "")
    .toLowerCase()
    .trim();
  if (m === "qr_scan" || m === "qr" || m.includes("kamera qr")) {
    return "Scan QR + GPS";
  }
  if (m === "daily_code" || m === "code" || m.includes("kode harian")) {
    return "Kode Harian + GPS";
  }
  if (
    m === "home_workout" ||
    m === "sunday_weekly_code" ||
    m.includes("sunday") ||
    m.includes("weekly") ||
    m.includes("home workout") ||
    m.includes("mandiri")
  ) {
    return "Home Workout (Minggu)";
  }
  if (m === "manual_admin") {
    return "Manual Admin";
  }
  return rawMethod || "QR / Kode";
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

// Menghasilkan Kode Absensi Unik Khusus Hari Minggu per Akun (tanpa perlu pengaturan admin)
const generateSundayMemberCode = (seedStr, dateKey) => {
  const cleanSeed = `${String(seedStr || "guest")
    .trim()
    .toLowerCase()}|${dateKey}|SUNDAY-HOMEWORKOUT`;
  let hash = 2166136261;
  for (let i = 0; i < cleanSeed.length; i += 1) {
    hash ^= cleanSeed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const token = Math.abs(hash)
    .toString(36)
    .toUpperCase()
    .padStart(6, "0")
    .slice(0, 6);
  return `HW-${token}`;
};

// Menentukan status operasional absensi berdasarkan hari & jam (jadwal 2 sesi)
const getGymOperationalStatus = (now = new Date()) => {
  const { day, hour, minute } = getWibParts(now); // 0 = Minggu, 1 = Senin, ..., 6 = Sabtu (WIB)
  const currentMinutes = hour * 60 + minute;
  // Khusus Hari Minggu -> Mode Home Workout (terbuka sepanjang hari Minggu)
  if (day === 0) {
    return {
      mode: "sunday_home",
      isSunday: true,
      isClosedHours: false,
      isAvailable: true,
    };
  }

  // Senin - Sabtu sesuai sesi pada GYM_SCHEDULE
  const todaySessions = GYM_SCHEDULE[day] || [];
  const isOpenNow = todaySessions.some(
    ([start, end]) => currentMinutes >= start && currentMinutes < end,
  );

  if (!isOpenNow) {
    return {
      mode: "closed_hours",
      isSunday: false,
      isClosedHours: true,
      isAvailable: false,
    };
  }

  return {
    mode: "regular_gym",
    isSunday: false,
    isClosedHours: false,
    isAvailable: true,
  };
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
  isSuspended = false,
  userId = "",
  accountKey = "guest",
  userName = "",
  userEmail = "",
  setActiveMenu,
  onNavigate,
  onRestrictedClick,
}) {
  const [authUser, setAuthUser] = useState(null);
  const prevUidRef = useRef(null);
  const loadSeqRef = useRef(0);
  const [activeMode, setActiveMode] = useState("qr"); // "qr" | "code"
  const [codeDigits, setCodeDigits] = useState("GYM-");
  const [sundayCodeInput, setSundayCodeInput] = useState("HW-");
  const [attendanceLogs, setAttendanceLogs] = useState([]);
  const [isLoadingLogs, setIsLoadingLogs] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Status jam & hari operasional gym (diperbarui real-time setiap 15 detik)
  const [operationalStatus, setOperationalStatus] = useState(() =>
    getGymOperationalStatus(),
  );

  // Pesan status & pemberitahuan redirect dari Training.jsx
  const [feedbackError, setFeedbackError] = useState("");
  const [feedbackSuccess, setFeedbackSuccess] = useState("");
  const [redirectNotice, setRedirectNotice] = useState(() => {
    try {
      return sessionStorage.getItem("gym_checkin_required_notice") || "";
    } catch {
      return "";
    }
  });

  useEffect(() => {
    if (redirectNotice) {
      try {
        sessionStorage.removeItem("gym_checkin_required_notice");
      } catch {
        // Abaikan jika sessionStorage tidak tersedia
      }
    }
  }, [redirectNotice]);

  // State Kamera QR
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const scanIntervalRef = useRef(null);
  const isProcessingScanRef = useRef(false);
  const cameraSessionRef = useRef(0);
  const cameraPlayTimerRef = useRef(null);

  // State GPS Lokasi Gym
  const [gpsStatus, setGpsStatus] = useState("checking");
  const [userCoords, setUserCoords] = useState(null);

  // Identitas akun aktif
  const resolvedUid = authUser?.id || userId || null;
  const resolvedEmail = authUser?.email || userEmail || "";
  const resolvedDisplayName =
    userName ||
    authUser?.user_metadata?.username ||
    authUser?.user_metadata?.full_name ||
    (resolvedEmail ? resolvedEmail.split("@")[0] : "") ||
    (accountKey && accountKey !== "guest" ? accountKey : "Member");

  const storageKey = (
    resolvedUid ||
    accountKey ||
    resolvedDisplayName ||
    "guest"
  ).toLowerCase();

  const todayStr = getLocalDateKey();

  // Kode unik khusus hari Minggu milik member ini
  const personalSundayCode = useMemo(() => {
    return generateSundayMemberCode(
      resolvedUid || resolvedDisplayName || storageKey,
      todayStr,
    );
  }, [resolvedUid, resolvedDisplayName, storageKey, todayStr]);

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
    try {
      const savedId = localStorage.getItem(`gym_member_id_${storageKey}`);
      if (savedId && /^GYM-\d+$/.test(savedId)) return savedId;
    } catch {
      // Abaikan jika storage tidak tersedia
    }
    const generated = generateConsistentMemberId(
      resolvedUid || resolvedDisplayName || storageKey,
    );
    try {
      localStorage.setItem(`gym_member_id_${storageKey}`, generated);
    } catch {
      // Abaikan jika storage penuh / diblokir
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

  // Navigasi langsung ke Menu Membership VIP
  const handleGoToMembership = () => {
    if (typeof setActiveMenu === "function") {
      setActiveMenu("Membership");
    } else if (typeof onNavigate === "function") {
      onNavigate("Membership");
    } else if (typeof onRestrictedClick === "function") {
      onRestrictedClick();
    }
    window.dispatchEvent(
      new CustomEvent("gym_navigate", { detail: { menu: "Membership" } }),
    );
  };

  // Navigasi ke Halaman Riwayat Hadir (AttendanceHistory)
  const handleGoToAttendanceHistory = () => {
    if (typeof setActiveMenu === "function") {
      setActiveMenu("AttendanceHistory");
    } else if (typeof onNavigate === "function") {
      onNavigate("AttendanceHistory");
    }
    window.dispatchEvent(
      new CustomEvent("gym_navigate", {
        detail: { menu: "AttendanceHistory" },
      }),
    );
  };

  // Hentikan kamera QR secara aman
  const stopQrCamera = useCallback(() => {
    cameraSessionRef.current += 1;
    if (cameraPlayTimerRef.current) {
      clearTimeout(cameraPlayTimerRef.current);
      cameraPlayTimerRef.current = null;
    }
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

  // Pantau perubahan jam operasional & hari secara real-time
  useEffect(() => {
    const interval = setInterval(() => {
      setOperationalStatus(getGymOperationalStatus());
    }, 15000);
    return () => clearInterval(interval);
  }, []);

  // Matikan kamera jika status VIP dicabut, akun dibekukan, di luar jam buka, atau hari Minggu
  useEffect(() => {
    if (
      (!isVip ||
        isSuspended ||
        operationalStatus.isClosedHours ||
        operationalStatus.isSunday) &&
      isCameraActive
    ) {
      stopQrCamera();
    }
  }, [
    isVip,
    isSuspended,
    operationalStatus.isClosedHours,
    operationalStatus.isSunday,
    isCameraActive,
    stopQrCamera,
  ]);

  // Cek real-time apakah akun member dibekukan oleh admin di Supabase
  const verifyAccountNotSuspended = useCallback(
    async (uidToCheck) => {
      if (isSuspended) {
        return {
          suspended: true,
          reason:
            "Akun Anda sedang dibekukan oleh admin gym. Silakan hubungi admin.",
        };
      }
      const targetUid = uidToCheck || resolvedUid;
      if (!targetUid) return { suspended: false, reason: "" };

      try {
        const { data: prof } = await supabase
          .from("profiles")
          .select("is_suspended, suspended_reason, suspended_at")
          .eq("id", targetUid)
          .maybeSingle();

        if (prof?.is_suspended) {
          const msg =
            prof.suspended_reason ||
            "Akun Anda telah dibekukan oleh admin. Akses absensi dinonaktifkan.";
          window.dispatchEvent(
            new CustomEvent("gym_account_suspended", {
              detail: {
                reason: msg,
                suspendedAt: prof.suspended_at || new Date().toISOString(),
              },
            }),
          );
          return { suspended: true, reason: msg };
        }
      } catch {
        // Abaikan jika gagal mengecek jaringan, lanjutkan validasi standar
      }
      return { suspended: false, reason: "" };
    },
    [isSuspended, resolvedUid],
  );

  // Hanya reset state ketika benar-benar berganti akun / logout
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
  const updateCheckoutInSupabase = useCallback(
    async (filterCol, filterVal, nowIso, reason, dateFilter = null) => {
      let query = supabase
        .from("gym_attendance_logs")
        .update({
          status: "checked_out",
          checked_out_at: nowIso,
          exit_reason: reason,
        })
        .eq(filterCol, filterVal)
        .eq("status", "inside");

      if (dateFilter) {
        query = query.eq("check_in_date", dateFilter);
      }

      const { data: updatedRows, error } = await query.select(
        "id, status, checked_out_at, exit_reason",
      );
      if (error) {
        console.error("Gagal memperbarui check-out:", error.message);
        return { ok: false, alreadyCheckedOut: false, error };
      }
      if (!Array.isArray(updatedRows) || updatedRows.length === 0) {
        return { ok: true, alreadyCheckedOut: true, error: null };
      }
      return {
        ok: true,
        alreadyCheckedOut: false,
        row: updatedRows[0],
        error: null,
      };
    },
    [],
  );

  // Ambil data user Supabase & sinkronkan riwayat kehadiran
  const loadAttendanceData = useCallback(async () => {
    const reqSeq = ++loadSeqRef.current;
    setIsLoadingLogs(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (reqSeq !== loadSeqRef.current) return;

      setAuthUser(user || null);
      if (user?.id) {
        prevUidRef.current = user.id;
      }

      const activeUid = user?.id || null;

      if (activeUid) {
        const suspendStatus = await verifyAccountNotSuspended(activeUid);
        if (reqSeq !== loadSeqRef.current) return;
        if (suspendStatus.suspended) {
          stopQrCamera();
          setFeedbackError(suspendStatus.reason);
          return;
        }
      }

      const currentTodayStr = getLocalDateKey();

      // Muat cache lokal terlebih dahulu agar tampilan instan
      let cached = [];
      for (const k of getKeyVariants()) {
        try {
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
        } catch {
          // Abaikan jika storage tidak tersedia
        }
      }
      if (cached.length > 0 && reqSeq === loadSeqRef.current) {
        setAttendanceLogs(cached);
      }

      if (activeUid) {
        const { data: rows, error } = await supabase
          .from("gym_attendance_logs")
          .select("*")
          .eq("user_id", activeUid)
          .order("id", { ascending: false });

        if (reqSeq !== loadSeqRef.current) return;

        if (!error && Array.isArray(rows)) {
          const normalized = rows.map((row) => ({
            id: row.id,
            date: normalizeDateKey(row.check_in_date),
            checkedInAt:
              row.checked_in_at || row.check_in_time || row.created_at,
            checkedOutAt: row.checked_out_at || row.check_out_time || null,
            status: row.status || "inside",
            exitReason: row.exit_reason || null,
            method: formatMethodDisplayLabel(row.method),
          }));

          // Cek auto check-out jika diam selama 2 jam tanpa aktivitas
          const todayActive = normalized.find(
            (item) => item.date === currentTodayStr && item.status === "inside",
          );
          if (todayActive) {
            const checkedInMs = new Date(todayActive.checkedInAt).getTime();
            let savedActRaw = null;
            try {
              savedActRaw = localStorage.getItem(
                `gym_last_activity_${activeUid.toLowerCase()}`,
              );
            } catch {
              savedActRaw = null;
            }
            const savedActMs = savedActRaw
              ? Number(savedActRaw) || new Date(savedActRaw).getTime()
              : NaN;
            const lastActMs = !Number.isNaN(checkedInMs)
              ? !Number.isNaN(savedActMs)
                ? Math.max(savedActMs, checkedInMs)
                : checkedInMs
              : savedActMs;

            if (
              !Number.isNaN(lastActMs) &&
              Date.now() - lastActMs >= INACTIVITY_LIMIT_MS
            ) {
              const nowIso = new Date().toISOString();
              const res = await updateCheckoutInSupabase(
                "id",
                todayActive.id,
                nowIso,
                "inactivity_2h",
              );

              if (reqSeq !== loadSeqRef.current) return;

              if (res.ok && !res.alreadyCheckedOut) {
                todayActive.status = "checked_out";
                todayActive.checkedOutAt = res.row?.checked_out_at || nowIso;
                todayActive.exitReason =
                  res.row?.exit_reason || "inactivity_2h";
              }
            }
          }

          setAttendanceLogs(normalized);
          writeLocalAttendance(normalized);
        }
      }
    } catch (err) {
      console.error("Gagal memuat data kehadiran:", err);
    } finally {
      if (reqSeq === loadSeqRef.current) {
        setIsLoadingLogs(false);
      }
    }
  }, [
    userId,
    getKeyVariants,
    writeLocalAttendance,
    updateCheckoutInSupabase,
    verifyAccountNotSuspended,
    stopQrCamera,
  ]);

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
    window.addEventListener("gym_attendance_updated", handleSync);
    return () => {
      window.removeEventListener("storage", handleSync);
      window.removeEventListener("gym_workout_completed", handleSync);
      window.removeEventListener("gym_home_sync", handleSync);
      window.removeEventListener("gym_attendance_updated", handleSync);
    };
  }, [loadAttendanceData]);

  // Periksa status GPS perangkat saat halaman dibuka (hanya pada Senin-Sabtu)
  useEffect(() => {
    if (operationalStatus.isSunday) {
      setGpsStatus("not_required");
      return undefined;
    }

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
  }, [operationalStatus.isSunday]);

  const todayAttendance = attendanceLogs.find(
    (item) => normalizeDateKey(item.date) === todayStr,
  );
  const hasCheckedInToday = Boolean(todayAttendance);
  const isInsideGymToday = todayAttendance?.status === "inside";
  const isTodayHomeWorkout = Boolean(
    todayAttendance?.method?.toLowerCase().includes("home workout"),
  );

  // Pengecekan berkala tiap 1 menit untuk auto check-out bila diam 2 jam
  useEffect(() => {
    if (!isInsideGymToday || !todayAttendance) return undefined;

    const timer = setInterval(async () => {
      const activeTodayStr = getLocalDateKey();
      const keyPrimary = resolvedUid ? resolvedUid.toLowerCase() : storageKey;
      const checkedInMs = new Date(todayAttendance.checkedInAt).getTime();
      let savedActRaw = null;
      try {
        savedActRaw = localStorage.getItem(`gym_last_activity_${keyPrimary}`);
      } catch {
        savedActRaw = null;
      }
      const savedActMs = savedActRaw
        ? Number(savedActRaw) || new Date(savedActRaw).getTime()
        : NaN;
      const lastActMs = !Number.isNaN(checkedInMs)
        ? !Number.isNaN(savedActMs)
          ? Math.max(savedActMs, checkedInMs)
          : checkedInMs
        : savedActMs;

      if (
        !Number.isNaN(lastActMs) &&
        Date.now() - lastActMs >= INACTIVITY_LIMIT_MS
      ) {
        const nowIso = new Date().toISOString();
        let res = { ok: true, alreadyCheckedOut: false };
        if (resolvedUid) {
          const isServerId =
            todayAttendance.id &&
            !String(todayAttendance.id).startsWith("local_") &&
            !(
              typeof todayAttendance.id === "number" &&
              todayAttendance.id > 1e12
            );

          res = isServerId
            ? await updateCheckoutInSupabase(
                "id",
                todayAttendance.id,
                nowIso,
                "inactivity_2h",
              )
            : await updateCheckoutInSupabase(
                "user_id",
                resolvedUid,
                nowIso,
                "inactivity_2h",
                activeTodayStr,
              );
        }
        if (!res.ok) return;
        if (res.alreadyCheckedOut) {
          await loadAttendanceData();
          return;
        }

        const resolvedOutIso = res.row?.checked_out_at || nowIso;
        setAttendanceLogs((prev) => {
          const next = prev.map((log) =>
            normalizeDateKey(log.date) === activeTodayStr
              ? {
                  ...log,
                  status: "checked_out",
                  checkedOutAt: resolvedOutIso,
                  exitReason: "inactivity_2h",
                }
              : log,
          );
          writeLocalAttendance(next);
          return next;
        });

        window.dispatchEvent(new Event("storage"));
        window.dispatchEvent(new Event("gym_attendance_updated"));
        window.dispatchEvent(new Event("gym_home_sync"));
      }
    }, 60 * 1000);

    return () => clearInterval(timer);
  }, [
    isInsideGymToday,
    todayAttendance,
    resolvedUid,
    storageKey,
    todayStr,
    updateCheckoutInSupabase,
    writeLocalAttendance,
  ]);

  // Matikan kamera otomatis begitu status berubah menjadi sudah absen hari ini
  useEffect(() => {
    if (hasCheckedInToday && isCameraActive) {
      stopQrCamera();
    }
  }, [hasCheckedInToday, isCameraActive, stopQrCamera]);

  // Hitung jumlah hari hadir di bulan berjalan (WIB)
  const nowDate = new Date();
  const nowWib = getWibParts(nowDate);
  const currentMonthPrefix = `${nowWib.year}-${nowWib.month}`;
  const monthlyPresentCount = Array.from(
    new Set(
      attendanceLogs
        .map((log) => normalizeDateKey(log.date))
        .filter((d) => d.startsWith(currentMonthPrefix)),
    ),
  ).length;

  // Validasi radius lokasi gedung gym (hanya dipanggil saat Senin-Sabtu)
  const validateGymLocation = async () => {
    try {
      let gymLat = null;
      let gymLng = null;
      let maxRadiusMeters = 250;

      const { data: settingsRow, error: settingsErr } = await supabase
        .from("gym_settings")
        .select("*")
        .eq("id", 1)
        .maybeSingle();

      if (settingsErr) {
        return {
          ok: false,
          message:
            "Gagal memuat pengaturan lokasi gym dari server. Periksa koneksi dan coba lagi.",
        };
      }

      if (settingsRow?.gps_validation_enabled === false) {
        return { ok: true };
      }

      const rawLat = settingsRow?.latitude ?? settingsRow?.gym_lat;
      const rawLng = settingsRow?.longitude ?? settingsRow?.gym_lng;

      if (
        rawLat !== null &&
        rawLat !== undefined &&
        rawLat !== "" &&
        rawLng !== null &&
        rawLng !== undefined &&
        rawLng !== ""
      ) {
        gymLat = Number(rawLat);
        gymLng = Number(rawLng);
        const rawRadius =
          settingsRow.radius_meters ?? settingsRow.max_radius_meters;
        const parsedRadius = Number(rawRadius);
        if (
          rawRadius !== null &&
          rawRadius !== undefined &&
          rawRadius !== "" &&
          Number.isFinite(parsedRadius) &&
          parsedRadius > 0
        ) {
          maxRadiusMeters = parsedRadius;
        }
      }

      if (!Number.isFinite(gymLat) || !Number.isFinite(gymLng)) {
        return { ok: true };
      }

      let activeCoords = null;
      if ("geolocation" in navigator) {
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
      return {
        ok: false,
        message: "Gagal memverifikasi lokasi gym. Silakan coba lagi.",
      };
    }
  };
  // Validasi nilai QR yang terbaca kamera
  const validateQrPayload = async (rawQrValue) => {
    const cleaned = String(rawQrValue || "").trim();
    if (!cleaned) {
      return { ok: false, message: "QR code kosong atau tidak terbaca." };
    }

    const allowedQr = new Set(["GYM-OFFICIAL-CHECKIN-QR"]);

    try {
      const { data: settingRow, error: settingErr } = await supabase
        .from("gym_settings")
        .select("*")
        .eq("id", 1)
        .maybeSingle();

      if (!settingErr && settingRow) {
        [settingRow.qr_scanned_text, settingRow.qr_code, settingRow.official_qr]
          .filter(Boolean)
          .forEach((v) => allowedQr.add(String(v).trim().toUpperCase()));
      }
    } catch {
      // Tetap hanya terima token resmi default, jangan terima sembarang GYM-*
    }

    if (!allowedQr.has(cleaned.toUpperCase())) {
      return {
        ok: false,
        message: `QR "${cleaned}" bukan QR resmi check-in gym.`,
      };
    }

    return { ok: true };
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
      const currentTodayWib = getLocalDateKey();
      const { data: qrSession, error: sessionErr } = await supabase
        .from("gym_qr_sessions")
        .select("qr_token")
        .eq("valid_date", currentTodayWib)
        .eq("is_active", true)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (sessionErr) {
        return {
          ok: false,
          message: "Gagal memverifikasi kode harian ke server. Coba lagi.",
        };
      }

      if (qrSession?.qr_token) {
        const expectedSession = String(qrSession.qr_token).trim().toUpperCase();
        if (normalizedInput !== expectedSession) {
          return {
            ok: false,
            message: `Kode ${normalizedInput} tidak cocok dengan kode aktif hari ini.`,
          };
        }
        return { ok: true };
      }

      const { data: settingRow, error: settingErr } = await supabase
        .from("gym_settings")
        .select("*")
        .eq("id", 1)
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

      return {
        ok: false,
        message:
          "Belum ada kode harian aktif hari ini. Hubungi resepsionis atau gunakan scan QR.",
      };
    } catch {
      return {
        ok: false,
        message: "Gagal memverifikasi kode harian ke server. Coba lagi.",
      };
    }
  };

  // Proses utama Check-In (1x per hari per akun VIP)
  // methodCode standar untuk database: "qr_scan", "daily_code", atau "home_workout"
  const processCheckIn = async (
    methodCode,
    options = { qrValue: "", dailyCode: "", sundayCode: "" },
  ) => {
    if (!isVip) {
      handleGoToMembership();
      return;
    }
    if (hasCheckedInToday || isSubmitting) return;

    setFeedbackError("");
    setFeedbackSuccess("");
    setIsSubmitting(true);

    try {
      // Validasi real-time pembekuan akun sebelum proses check-in
      const suspendCheck = await verifyAccountNotSuspended(resolvedUid);
      if (suspendCheck.suspended) {
        stopQrCamera();
        setFeedbackError(suspendCheck.reason);
        return;
      }

      const liveOperational = getGymOperationalStatus();
      setOperationalStatus(liveOperational);

      if (methodCode === "home_workout") {
        // Validasi khusus absensi mandiri Hari Minggu (tanpa lokasi GPS)
        if (!liveOperational.isSunday) {
          setFeedbackError(
            "Kode Home Workout hanya berlaku pada hari Minggu saat gym tutup.",
          );
          return;
        }

        const cleanSundayInput = String(options.sundayCode || "")
          .trim()
          .toUpperCase();
        if (cleanSundayInput !== personalSundayCode) {
          setFeedbackError(
            `Kode tidak sesuai. Masukkan kode unik akunmu (${personalSundayCode}) yang tertera di halaman ini.`,
          );
          return;
        }
      } else {
        // Validasi hari & sesi operasional untuk absensi reguler gym (Sen–Kam 08.00–12.00 & 16.00–23.00, Jum 08.00–11.00 & 16.00–23.00, Sab 08.00–12.00 & 16.00–18.00 WIB)
        if (liveOperational.isSunday) {
          stopQrCamera();
          setFeedbackError(
            "Gym tutup pada hari Minggu. Gunakan Kode Absensi Home Workout pribadi Anda di halaman ini.",
          );
          return;
        }

        if (liveOperational.isClosedHours) {
          stopQrCamera();
          setFeedbackError(
            "Absensi gym sedang tutup (di luar jam sesi operasional). Silakan kembali saat sesi buka berikutnya.",
          );
          return;
        }

        const geoCheck = await validateGymLocation();
        if (!geoCheck.ok) {
          setFeedbackError(geoCheck.message);
          return;
        }

        if (methodCode === "qr_scan") {
          const qrCheck = await validateQrPayload(options.qrValue);
          if (!qrCheck.ok) {
            setFeedbackError(qrCheck.message);
            return;
          }
        } else if (methodCode === "daily_code") {
          const codeCheck = await validateDailyCodeWithAdmin(options.dailyCode);
          if (!codeCheck.ok) {
            setFeedbackError(codeCheck.message);
            return;
          }
        } else {
          setFeedbackError("Metode absensi tidak valid.");
          return;
        }
      }

      const {
        data: { user: activeUser },
        error: authCheckErr,
      } = await supabase.auth.getUser();
      if (authCheckErr || !activeUser?.id) {
        setFeedbackError(
          "Sesi login Anda tidak valid atau sudah berakhir. Silakan login ulang.",
        );
        return;
      }

      const nowObj = new Date();
      const activeTodayStr = getLocalDateKey(nowObj);
      const nowIso = nowObj.toISOString();
      const cleanTimeStr = formatCleanTime(nowObj);
      const safeMemberName =
        String(resolvedDisplayName || "Member").trim() || "Member";
      const tokenUsed = String(
        methodCode === "home_workout"
          ? options.sundayCode
          : methodCode === "daily_code"
            ? options.dailyCode
            : options.qrValue,
      )
        .trim()
        .toUpperCase();

      const newEntry = {
        id: `local_${Date.now()}`,
        date: activeTodayStr,
        checkedInAt: nowIso,
        checkedOutAt: null,
        status: "inside",
        exitReason: null,
        method: formatMethodDisplayLabel(methodCode),
      };

      const { data: existingToday, error: existingErr } = await supabase
        .from("gym_attendance_logs")
        .select("id")
        .eq("user_id", activeUser.id)
        .eq("check_in_date", activeTodayStr)
        .limit(1)
        .maybeSingle();

      if (existingErr) {
        console.error("Gagal memeriksa absensi hari ini:", existingErr);
        setFeedbackError(
          "Gagal memeriksa status kehadiran hari ini. Silakan coba lagi.",
        );
        return;
      }

      if (existingToday) {
        await loadAttendanceData();
        stopQrCamera();
        return;
      }

      const { data: insertedRow, error: insertErr } = await supabase
        .from("gym_attendance_logs")
        .insert({
          user_id: activeUser.id,
          member_name: safeMemberName,
          member_email: activeUser.email || resolvedEmail,
          is_vip: Boolean(isVip),
          check_in_date: activeTodayStr,
          check_in_time: cleanTimeStr,
          checked_in_at: nowIso,
          status: "inside",
          method: methodCode,
          qr_token_used: tokenUsed,
        })
        .select()
        .maybeSingle();

      if (insertErr) {
        if (insertErr.code === "23505") {
          await loadAttendanceData();
          stopQrCamera();
          return;
        }
        console.error("Gagal insert absensi ke Supabase:", insertErr);
        const safeMsg =
          insertErr.code === "P0001" && insertErr.message
            ? insertErr.message
            : "Gagal menyimpan absensi ke server. Silakan coba lagi.";
        setFeedbackError(safeMsg);
        return;
      }

      if (insertedRow) {
        newEntry.id = insertedRow.id;
      }

      setAttendanceLogs((prev) => {
        const updatedLogs = [
          newEntry,
          ...prev.filter(
            (item) => normalizeDateKey(item.date) !== activeTodayStr,
          ),
        ];
        writeLocalAttendance(updatedLogs);
        return updatedLogs;
      });

      getKeyVariants().forEach((k) => {
        try {
          localStorage.setItem(`gym_last_activity_${k}`, String(Date.now()));
        } catch {
          // Abaikan jika storage penuh / diblokir
        }
      });

      stopQrCamera();
      setCodeDigits("GYM-");
      setSundayCodeInput("HW-");
      setRedirectNotice("");
      setFeedbackSuccess(
        methodCode === "home_workout"
          ? "Absensi Home Workout Minggu berhasil! Menu Latihan sekarang terbuka."
          : "Check-in berhasil! Selamat berlatih di area gym.",
      );
      window.dispatchEvent(new Event("storage"));
      window.dispatchEvent(new Event("gym_attendance_updated"));
      window.dispatchEvent(new Event("gym_home_sync"));
    } catch (err) {
      console.error("Gagal memproses check-in:", err);
      setFeedbackError("Terjadi kendala saat mencatat kehadiran. Coba lagi.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Submit Kode Harian Senin-Sabtu (awalan GYM- tetap + angka dari user)
  const handleDailyCodeSubmit = async (e) => {
    e.preventDefault();
    if (!isVip) {
      handleGoToMembership();
      return;
    }
    if (
      isSuspended ||
      hasCheckedInToday ||
      isSubmitting ||
      operationalStatus.isClosedHours ||
      operationalStatus.isSunday
    ) {
      return;
    }

    const cleanDigits = codeDigits.replace(/^GYM-/i, "").replace(/\D/g, "");
    if (!cleanDigits) {
      setFeedbackError("Masukkan angka kode harian terlebih dahulu.");
      return;
    }

    const fullCode = `GYM-${cleanDigits}`;
    await processCheckIn("daily_code", { dailyCode: fullCode });
  };

  // Submit Kode Absensi Mandiri Khusus Hari Minggu
  const handleSundayCodeSubmit = async (e) => {
    e.preventDefault();
    if (!isVip) {
      handleGoToMembership();
      return;
    }
    if (
      isSuspended ||
      hasCheckedInToday ||
      isSubmitting ||
      !operationalStatus.isSunday
    ) {
      return;
    }

    const cleanSuffix = sundayCodeInput
      .replace(/^HW-/i, "")
      .replace(/[^A-Z0-9]/gi, "")
      .toUpperCase();
    if (!cleanSuffix) {
      setFeedbackError(
        "Masukkan kode unik Home Workout yang tertera di atas terlebih dahulu.",
      );
      return;
    }

    await processCheckIn("home_workout", { sundayCode: `HW-${cleanSuffix}` });
  };

  // Mulai Kamera Pemindai QR Otomatis (BarcodeDetector + fallback jsQR)
  const handleStartQrCamera = async () => {
    if (!isVip) {
      handleGoToMembership();
      return;
    }
    if (
      isSuspended ||
      isSubmitting ||
      hasCheckedInToday ||
      operationalStatus.isClosedHours ||
      operationalStatus.isSunday
    ) {
      return;
    }
    setCameraError("");
    setFeedbackError("");
    isProcessingScanRef.current = false;

    const currentSession = ++cameraSessionRef.current;

    const suspendCheck = await verifyAccountNotSuspended(resolvedUid);
    if (currentSession !== cameraSessionRef.current) return;
    if (suspendCheck.suspended) {
      setFeedbackError(suspendCheck.reason);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
        audio: false,
      });
      if (currentSession !== cameraSessionRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      setIsCameraActive(true);

      cameraPlayTimerRef.current = setTimeout(() => {
        if (currentSession !== cameraSessionRef.current) return;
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

      let isFrameScanning = false;

      scanIntervalRef.current = setInterval(async () => {
        if (
          isProcessingScanRef.current ||
          isFrameScanning ||
          currentSession !== cameraSessionRef.current ||
          !videoRef.current ||
          videoRef.current.readyState < 2
        ) {
          return;
        }
        isFrameScanning = true;

        try {
          let rawValue = "";

          if (detector) {
            const barcodes = await detector.detect(videoRef.current);
            if (currentSession !== cameraSessionRef.current) return;
            if (barcodes && barcodes.length > 0) {
              rawValue = String(barcodes[0].rawValue || "").trim();
            }
          }

          if (!rawValue && canvasCtx && videoRef.current?.videoWidth > 0) {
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

          if (currentSession !== cameraSessionRef.current) return;

          if (rawValue) {
            isProcessingScanRef.current = true;
            stopQrCamera();
            await processCheckIn("qr_scan", { qrValue: rawValue });
          }
        } catch {
          // Lanjutkan pemindaian frame berikutnya
        } finally {
          isFrameScanning = false;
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
      const activeTodayStr = getLocalDateKey();

      if (!resolvedUid) {
        setFeedbackError("Sesi login tidak aktif. Silakan login ulang.");
        return;
      }

      const isServerId =
        todayAttendance.id &&
        !String(todayAttendance.id).startsWith("local_") &&
        !(typeof todayAttendance.id === "number" && todayAttendance.id > 1e12);

      const res = isServerId
        ? await updateCheckoutInSupabase(
            "id",
            todayAttendance.id,
            nowIso,
            "manual_checkout",
          )
        : await updateCheckoutInSupabase(
            "user_id",
            resolvedUid,
            nowIso,
            "manual_checkout",
            activeTodayStr,
          );

      if (!res.ok) {
        setFeedbackError(
          "Gagal mencatat check-out ke server. Silakan coba lagi.",
        );
        return;
      }

      if (res.alreadyCheckedOut) {
        await loadAttendanceData();
        setFeedbackSuccess(
          "Sesi hari ini sudah tercatat check-out sebelumnya.",
        );
        return;
      }

      const resolvedOutIso = res.row?.checked_out_at || nowIso;
      const updatedLogs = attendanceLogs.map((log) =>
        normalizeDateKey(log.date) === activeTodayStr
          ? {
              ...log,
              status: "checked_out",
              checkedOutAt: resolvedOutIso,
              exitReason: "manual_checkout",
            }
          : log,
      );

      setAttendanceLogs(updatedLogs);
      writeLocalAttendance(updatedLogs);
      setFeedbackSuccess(
        `Check-out berhasil dicatat pada pukul ${formatTimeWIB(resolvedOutIso)}.`,
      );
      window.dispatchEvent(new Event("storage"));
      window.dispatchEvent(new Event("gym_attendance_updated"));
      window.dispatchEvent(new Event("gym_home_sync"));
    } catch (err) {
      console.error("Gagal check-out manual:", err);
      setFeedbackError("Gagal mencatat check-out. Silakan coba lagi.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const isScannerLocked =
    !isVip ||
    isSuspended ||
    hasCheckedInToday ||
    operationalStatus.isClosedHours;

  return (
    <div className="space-y-6 font-sans text-stone-900 pb-12 max-w-7xl mx-auto">
      {/* PEMBERITAHUAN AKUN DIBEKUKAN */}
      {isSuspended && (
        <div className="bg-red-50 border border-red-300 text-red-900 rounded-2xl px-4 py-3.5 text-xs font-bold shadow-2xs">
          Akun Anda sedang dibekukan oleh admin gym. Pemindai QR dan kode harian
          dinonaktifkan sementara.
        </div>
      )}

      {/* PEMBERITAHUAN WAJIB CHECK-IN DARI MENU TRAINING */}
      {redirectNotice && !hasCheckedInToday && !isSuspended && (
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
          {operationalStatus.isSunday
            ? "Hari Minggu gym tutup. Kamu tetap bisa latihan di rumah / gym lain—gunakan kode unik pribadi akunmu di bawah untuk mencatat absensi Home Workout agar menu Latihan terbuka."
            : "Presensi reguler dibuka Senin–Sabtu sesuai jam sesi operasional (Sen–Kam 08.00–12.00 & 16.00–23.00, Jum 08.00–11.00 & 16.00–23.00, Sab 08.00–12.00 & 16.00–18.00 WIB). Pindai kartu QR di meja kasir atau masukkan kode harian saat tiba di gym."}
        </p>
      </div>

      {/* GRID KONTEN UTAMA */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* KOLOM KIRI: PEMINDAI QR / KODE HARIAN ATAU MODE MINGGU / KUNCI VIP / STATUS HADIR */}
        <div className="lg:col-span-7 bg-white rounded-3xl p-6 sm:p-7 border border-stone-200/80 shadow-xs space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span className="text-[10px] font-black text-stone-400 uppercase tracking-widest block">
                {operationalStatus.isSunday
                  ? "ABSENSI MANDIRI HARI MINGGU"
                  : "PEMINDAI LOKASI GYM"}
              </span>
              <h2 className="text-xl font-serif font-bold text-stone-900">
                {operationalStatus.isSunday
                  ? "Kode Unik Home Workout"
                  : "Scan QR atau Kode Harian"}
              </h2>
            </div>

            {operationalStatus.isSunday ? (
              <span className="inline-flex items-center px-3.5 py-1.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-extrabold self-start sm:self-auto">
                GYM TUTUP · LATIHAN DI RUMAH / GYM LAIN
              </span>
            ) : (
              /* TOMBOL TAB KAMERA QR & KODE HARIAN (SENIN - SABTU) */
              <div
                title={
                  isSuspended
                    ? "Akun dibekukan oleh admin. Fitur absensi dinonaktifkan."
                    : !isVip
                      ? "Khusus Member VIP. Upgrade membership untuk membuka pemindai."
                      : operationalStatus.isClosedHours
                        ? "Di luar jam operasional sesi gym saat ini."
                        : hasCheckedInToday
                          ? "Kamu sudah absen hari ini. Pemindai & kode harian dinonaktifkan."
                          : "Pilih metode absen"
                }
                className={`inline-flex items-center p-1 rounded-2xl border transition-all self-start sm:self-auto ${
                  isScannerLocked
                    ? "bg-stone-200/80 border-stone-300/80 opacity-45 cursor-not-allowed select-none"
                    : "bg-stone-100 border-stone-200/80"
                }`}
              >
                <button
                  type="button"
                  disabled={isScannerLocked}
                  onClick={() => {
                    if (isScannerLocked) return;
                    setActiveMode("qr");
                    setFeedbackError("");
                  }}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
                    isScannerLocked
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
                  disabled={isScannerLocked}
                  onClick={() => {
                    if (isScannerLocked) return;
                    stopQrCamera();
                    setActiveMode("code");
                    setFeedbackError("");
                  }}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
                    isScannerLocked
                      ? "text-stone-500 bg-transparent cursor-not-allowed pointer-events-none"
                      : activeMode === "code"
                        ? "bg-white text-stone-900 shadow-2xs cursor-pointer"
                        : "text-stone-500 hover:text-stone-800 cursor-pointer"
                  }`}
                >
                  Kode Harian
                </button>
              </div>
            )}
          </div>

          {/* PESAN ERROR / SUKSES */}
          {feedbackError && (
            <div className="bg-red-50 border border-red-200 text-red-800 rounded-2xl px-4 py-3 text-xs font-bold">
              {feedbackError}
            </div>
          )}

          {feedbackSuccess && (
            <div className="bg-emerald-50 border border-emerald-200 text-[#0e4d35] rounded-2xl px-4 py-3 text-xs font-bold">
              ✓ {feedbackSuccess}
            </div>
          )}

          {/* KONTEN AREA UTAMA */}
          {!isVip ? (
            /* MODE TERKUNCI UNTUK AKUN GRATIS */
            <div className="bg-[#F7F5EE] border border-amber-200/80 rounded-3xl p-6 sm:p-8 text-center space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center mx-auto shadow-2xs">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="w-7 h-7"
                >
                  <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                  <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>
              </div>

              <div className="space-y-1.5 max-w-md mx-auto">
                <span className="text-[10px] font-black text-amber-800 uppercase tracking-widest block">
                  KHUSUS MEMBER VIP
                </span>
                <h3 className="text-xl sm:text-2xl font-serif font-bold text-stone-900">
                  Absensi QR &amp; Kode Harian Terkunci
                </h3>
                <p className="text-xs text-stone-600 leading-relaxed">
                  Fitur check-in area gym menggunakan pemindai kartu QR meja
                  resepsionis maupun kode harian hanya tersedia bagi anggota
                  Membership VIP aktif.
                </p>
              </div>

              <div className="pt-1 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={handleGoToMembership}
                  className="bg-[#0e4d35] hover:bg-[#093624] text-white text-xs font-bold px-6 py-3.5 rounded-2xl shadow-xs transition-all cursor-pointer"
                >
                  Upgrade ke Membership VIP →
                </button>
              </div>
            </div>
          ) : hasCheckedInToday ? (
            /* SUDAH ABSEN HARI INI */
            <div className="bg-[#EBF5F0] border border-emerald-900/10 rounded-3xl p-6 sm:p-8 text-center space-y-4">
              <div className="w-16 h-16 rounded-full bg-[#0e4d35] text-white flex items-center justify-center text-3xl mx-auto shadow-sm">
                ✓
              </div>

              <div className="space-y-1">
                <span className="text-[10px] font-black text-[#0e4d35] uppercase tracking-widest block">
                  {isInsideGymToday
                    ? isTodayHomeWorkout
                      ? "SUDAH HADIR ✓ · SESI HOME WORKOUT AKTIF"
                      : "SUDAH HADIR ✓ · BERADA DI AREA GYM"
                    : "SUDAH HADIR ✓ · SESI HARI INI SELESAI"}
                </span>
                <h3 className="text-2xl sm:text-3xl font-serif font-bold text-stone-900">
                  {isTodayHomeWorkout
                    ? `Selamat berlatih mandiri, ${resolvedDisplayName}!`
                    : `Selamat berlatih, ${resolvedDisplayName}!`}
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
                    {isSubmitting
                      ? "Memproses..."
                      : isTodayHomeWorkout
                        ? "Selesai Latihan (Check-Out)"
                        : "Keluar Gym (Check-Out)"}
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
          ) : operationalStatus.isClosedHours ? (
            /* SENIN - SABTU DI LUAR SESI OPERASIONAL (Sesi buka: Sen–Kam 08.00–12.00 & 16.00–23.00, Jum 08.00–11.00 & 16.00–23.00, Sab 08.00–12.00 & 16.00–18.00 WIB) */
            <div className="bg-stone-50 border border-stone-200/90 rounded-3xl p-6 sm:p-8 text-center space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-stone-200/80 text-stone-700 flex items-center justify-center mx-auto">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="w-7 h-7"
                >
                  <circle cx="12" cy="12" r="10" />
                  <polyline points="12 6 12 12 16 14" />
                </svg>
              </div>

              <div className="space-y-1.5 max-w-md mx-auto">
                <span className="text-[10px] font-black text-stone-500 uppercase tracking-widest block">
                  DI LUAR JAM OPERASIONAL
                </span>
                <h3 className="text-xl sm:text-2xl font-serif font-bold text-stone-900">
                  Absensi Gym Sedang Tutup
                </h3>
                <p className="text-xs text-stone-600 leading-relaxed">
                  Layanan presensi QR dan kode harian dibuka pada sesi:{" "}
                  <strong>Sen–Kam 08.00–12.00 &amp; 16.00–23.00</strong>,{" "}
                  <strong>Jum 08.00–11.00 &amp; 16.00–23.00</strong>, dan{" "}
                  <strong>Sab 08.00–12.00 &amp; 16.00–18.00 WIB</strong>.
                  Silakan check-in kembali saat sesi buka berikutnya.
                </p>
              </div>
            </div>
          ) : operationalStatus.isSunday ? (
            /* KHUSUS HARI MINGGU: KODE UNIK PRIBADI HOME WORKOUT (TANPA GPS) */
            <form
              onSubmit={handleSundayCodeSubmit}
              className="bg-[#F7F5EE] border border-amber-200/90 rounded-3xl p-6 space-y-4"
            >
              <div className="space-y-1">
                <span className="text-[10px] font-black text-amber-800 uppercase tracking-widest block">
                  GYM TUTUP (HARI MINGGU) · LATIHAN DI RUMAH / GYM LAIN
                </span>
                <h3 className="text-lg font-serif font-bold text-stone-900">
                  Absensi Mandiri &amp; Home Workout
                </h3>
                <p className="text-xs text-stone-600 leading-relaxed">
                  Gedung gym tutup setiap hari Minggu. Masukkan{" "}
                  <strong>Kode Unik Pribadi</strong> akunmu di bawah ini untuk
                  mencatat absensi mandiri dan membuka akses menu{" "}
                  <strong>Latihan</strong> di rumah / gym lain (tanpa lokasi
                  GPS).
                </p>
              </div>

              {/* KARTU KODE UNIK MILIK AKUN MEMBER */}
              <div className="bg-white border-2 border-dashed border-amber-300 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">
                    KODE UNIK AKUN ANDA HARI INI ({resolvedDisplayName})
                  </span>
                  <span className="text-xl font-extrabold tracking-widest text-[#0e4d35] mt-0.5 block">
                    {personalSundayCode}
                  </span>
                </div>

                <button
                  type="button"
                  disabled={isSuspended}
                  onClick={() => {
                    setSundayCodeInput(personalSundayCode);
                    setFeedbackError("");
                  }}
                  className="bg-[#EEF4F0] hover:bg-[#dcebe2] text-[#0e4d35] text-xs font-bold px-3.5 py-2 rounded-xl transition-all cursor-pointer self-start sm:self-auto"
                >
                  Gunakan Kode Ini
                </button>
              </div>

              {/* INPUT KONFIRMASI KODE MINGGU (AWALAN HW- OTOMATIS TERGABUNG) */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <input
                  type="text"
                  maxLength={9}
                  disabled={isSuspended}
                  value={sundayCodeInput}
                  onFocus={(e) => {
                    const len = e.target.value.length;
                    e.target.setSelectionRange(len, len);
                  }}
                  onClick={(e) => {
                    if (e.target.selectionStart < 3) {
                      e.target.setSelectionRange(3, 3);
                    }
                  }}
                  onChange={(e) => {
                    const suffix = e.target.value
                      .toUpperCase()
                      .replace(/^HW-?/i, "")
                      .replace(/[^A-Z0-9]/g, "")
                      .slice(0, 6);
                    setSundayCodeInput(`HW-${suffix}`);
                  }}
                  className="flex-1 bg-white border-2 border-stone-200 focus:border-[#0e4d35] rounded-2xl px-4 py-3 text-sm font-extrabold text-stone-900 focus:outline-none tracking-widest uppercase disabled:opacity-50"
                />

                <button
                  type="submit"
                  disabled={
                    isSuspended ||
                    isSubmitting ||
                    !sundayCodeInput.replace(/^HW-/i, "").trim()
                  }
                  className="bg-[#0e4d35] hover:bg-[#093624] disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-bold px-6 py-3.5 rounded-2xl shadow-xs transition-all cursor-pointer shrink-0"
                >
                  {isSubmitting ? "Memproses..." : "Absen & Buka Latihan ✓"}
                </button>
              </div>
            </form>
          ) : activeMode === "qr" ? (
            /* MODE 1: PEMINDAI KAMERA QR OTOMATIS (VIP SENIN-SABTU) */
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
                      disabled={isSuspended}
                      onClick={handleStartQrCamera}
                      className="bg-[#0e4d35] hover:bg-[#093624] disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-bold px-5 py-3 rounded-2xl shadow-xs transition-all cursor-pointer"
                    >
                      Buka Kamera Pemindai QR
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* MODE 2: INPUT KODE HARIAN DENGAN AWALAN TETAP GYM- (VIP SENIN-SABTU) */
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
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={10}
                  disabled={isSuspended}
                  value={codeDigits}
                  onFocus={(e) => {
                    const len = e.target.value.length;
                    e.target.setSelectionRange(len, len);
                  }}
                  onClick={(e) => {
                    if (e.target.selectionStart < 4) {
                      e.target.setSelectionRange(4, 4);
                    }
                  }}
                  onChange={(e) => {
                    const onlyDigits = e.target.value
                      .toUpperCase()
                      .replace(/^GYM-?/i, "")
                      .replace(/\D/g, "")
                      .slice(0, 6);
                    setCodeDigits(`GYM-${onlyDigits}`);
                  }}
                  className="flex-1 bg-white border-2 border-stone-200 focus:border-[#0e4d35] rounded-2xl px-4 py-3 text-sm font-extrabold text-stone-900 focus:outline-none tracking-widest uppercase disabled:opacity-50"
                />

                <button
                  type="submit"
                  disabled={
                    isSuspended ||
                    isSubmitting ||
                    !codeDigits.replace(/^GYM-/i, "").replace(/\D/g, "")
                  }
                  className="bg-[#0e4d35] hover:bg-[#093624] disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-bold px-6 py-3.5 rounded-2xl shadow-xs transition-all cursor-pointer shrink-0"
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
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-black text-stone-500 uppercase tracking-widest">
                STATUS HARI INI
              </span>
              <span
                className={`text-[10px] font-extrabold px-3 py-1 rounded-full uppercase tracking-wider ${
                  isSuspended
                    ? "bg-red-100 text-red-800"
                    : isVip
                      ? "bg-amber-100 text-amber-900"
                      : "bg-stone-100 text-stone-600"
                }`}
              >
                {isSuspended
                  ? "AKUN DIBEKUKAN"
                  : isVip
                    ? "MEMBER VIP"
                    : "AKUN GRATIS"}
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

            <div className="text-xs text-stone-600 font-medium flex items-center justify-between gap-2">
              <span>
                {hasCheckedInToday ? (
                  <>
                    Check-in hari ini:{" "}
                    <strong className="text-stone-900">
                      Pukul {formatTimeWIB(todayAttendance.checkedInAt)}
                    </strong>
                  </>
                ) : !isVip ? (
                  "Upgrade ke Membership VIP untuk mulai check-in."
                ) : operationalStatus.isSunday ? (
                  "Gym tutup (latihan di rumah / gym lain). Masukkan kode unik Home Workout di samping untuk membuka menu Latihan."
                ) : operationalStatus.isClosedHours ? (
                  "Absensi ditutup (di luar jam sesi operasional gym). Silakan kembali saat sesi buka berikutnya."
                ) : (
                  "Gym sedang buka (sesuai jadwal sesi hari ini). Scan QR atau masukkan kode harian."
                )}
              </span>
              {!operationalStatus.isSunday && gpsStatus === "denied" && (
                <span className="text-[10px] font-bold text-amber-700 shrink-0">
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
                {operationalStatus.isSunday
                  ? "Tiga langkah Home Workout"
                  : "Tiga langkah cepat"}
              </h3>
            </div>

            {operationalStatus.isSunday ? (
              <ol className="space-y-3 text-xs text-stone-600 leading-relaxed">
                <li className="flex items-start space-x-3">
                  <span className="w-6 h-6 rounded-full bg-[#E6F0EC] text-[#0e4d35] font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span>
                    Setiap hari Minggu gym tutup untuk{" "}
                    <strong className="text-stone-800">
                      latihan di rumah / gym lain
                    </strong>
                    , sehingga pengecekan lokasi GPS dinonaktifkan.
                  </span>
                </li>
                <li className="flex items-start space-x-3">
                  <span className="w-6 h-6 rounded-full bg-[#E6F0EC] text-[#0e4d35] font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span>
                    Masukkan{" "}
                    <strong className="text-stone-800">
                      Kode Unik Akun ({personalSundayCode})
                    </strong>{" "}
                    yang tertera di kotak sebelah kiri lalu konfirmasi hadir.
                  </span>
                </li>
                <li className="flex items-start space-x-3">
                  <span className="w-6 h-6 rounded-full bg-[#E6F0EC] text-[#0e4d35] font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                    3
                  </span>
                  <span>
                    Status berubah menjadi{" "}
                    <strong className="text-stone-800">Sudah Hadir ✓</strong>{" "}
                    dan menu <strong className="text-stone-800">Latihan</strong>{" "}
                    langsung terbuka untuk sesi latihan mandiri.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="space-y-3 text-xs text-stone-600 leading-relaxed">
                <li className="flex items-start space-x-3">
                  <span className="w-6 h-6 rounded-full bg-[#E6F0EC] text-[#0e4d35] font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span>
                    Pastikan status{" "}
                    <strong className="text-stone-800">Membership VIP</strong>{" "}
                    aktif dan kamu berada di{" "}
                    <strong className="text-stone-800">
                      lokasi gedung gym
                    </strong>{" "}
                    pada jam sesi operasional (
                    <strong className="text-stone-800">
                      Sen–Kam 08.00–12.00 &amp; 16.00–23.00, Jum 08.00–11.00
                      &amp; 16.00–23.00, Sab 08.00–12.00 &amp; 16.00–18.00 WIB
                    </strong>
                    ).
                  </span>
                </li>
                <li className="flex items-start space-x-3">
                  <span className="w-6 h-6 rounded-full bg-[#E6F0EC] text-[#0e4d35] font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span>
                    Pindai <strong className="text-stone-800">Kartu QR</strong>{" "}
                    di meja resepsionis atau ketik kode harian{" "}
                    <strong className="text-stone-800">GYM-***</strong> satu
                    kali saat datang.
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
            )}
          </div>

          {/* KARTU 3: KEHADIRAN BULAN INI -> LANGSUNG KE HALAMAN RIWAYAT HADIR */}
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
              onClick={handleGoToAttendanceHistory}
              className="bg-stone-50 hover:bg-[#E6F0EC] border border-stone-200 hover:border-emerald-300 text-stone-800 hover:text-[#0e4d35] text-xs font-bold px-4 py-2.5 rounded-2xl transition-all cursor-pointer"
            >
              Riwayat Hadir →
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
