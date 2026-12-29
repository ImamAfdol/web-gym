import React, {
  useState,
  useEffect,
  useCallback,
  useRef,
  useMemo,
} from "react";
import { supabase } from "../lib/supabaseClient";

const DEFAULT_WORKOUT_IMAGE =
  "https://images.unsplash.com/photo-1534438327276-14e5300c3a48?q=80&w=1000&auto=format&fit=crop";

const STREAK_DAYS = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
const FULL_SCHEDULE_DAYS = [
  "Senin",
  "Selasa",
  "Rabu",
  "Kamis",
  "Jumat",
  "Sabtu",
  "Minggu",
];
const AUTO_COMPLETE_WORKOUT_THRESHOLD = 3;
const MAX_MISSED_EDITABLE_DAYS = 1;
const MAX_ALLOWED_MISSED_DAYS = 3; // Reset api ke 0 jika tidak latihan >= 3 hari berturut-turut
const DAYS_PER_FIRE_COLOR = 7; // Ganti warna api Mejikuhibiniu setiap 7 hari beruntun

const isCountableProgressRow = (row) => {
  if (!row) return false;
  if (row.exercise === "Sesi Latihan Harian Selesai") return true;
  if (row.category === "Kardio" || row.category === "Non-Beban / Bodyweight") {
    return true;
  }
  return (Number(row.sets) || 0) > 0;
};

const EMPTY_SCHEDULES = [];

const EMPTY_STREAK = {
  Sen: false,
  Sel: false,
  Rab: false,
  Kam: false,
  Jum: false,
  Sab: false,
};

// 7 Tingkat Warna Api Mejikuhibiniu (berubah setiap 7 hari beruntun untuk VIP)
const MEJIKUHIBINIU_LEVELS = [
  {
    name: "Merah",
    range: "Hari 1–7",
    color: "#EF4444",
    bg: "#FEF2F2",
    border: "#FCA5A5",
    text: "#B91C1C",
  },
  {
    name: "Jingga",
    range: "Hari 8–14",
    color: "#F97316",
    bg: "#FFF7ED",
    border: "#FDBA74",
    text: "#C2410C",
  },
  {
    name: "Kuning",
    range: "Hari 15–21",
    color: "#EAB308",
    bg: "#FEFCE8",
    border: "#FDE047",
    text: "#A16207",
  },
  {
    name: "Hijau",
    range: "Hari 22–28",
    color: "#10B981",
    bg: "#ECFDF5",
    border: "#6EE7B7",
    text: "#047857",
  },
  {
    name: "Biru",
    range: "Hari 29–35",
    color: "#3B82F6",
    bg: "#EFF6FF",
    border: "#93C5FD",
    text: "#1D4ED8",
  },
  {
    name: "Nila",
    range: "Hari 36–42",
    color: "#4F46E5",
    bg: "#EEF2FF",
    border: "#A5B4FC",
    text: "#3730A3",
  },
  {
    name: "Ungu",
    range: "Hari 43+",
    color: "#9333EA",
    bg: "#FAF5FF",
    border: "#D8B4FE",
    text: "#6B21A8",
  },
];

const getVipFireTierByStreak = (streak) => {
  if (!streak || streak <= 0) return null;
  const tierIndex = Math.min(
    Math.floor((streak - 1) / DAYS_PER_FIRE_COLOR),
    MEJIKUHIBINIU_LEVELS.length - 1,
  );
  return MEJIKUHIBINIU_LEVELS[tierIndex];
};

const createEmptyScheduleMap = () => ({
  Senin: [],
  Selasa: [],
  Rabu: [],
  Kamis: [],
  Jumat: [],
  Sabtu: [],
  Minggu: [],
});

const safeParseJson = (raw, fallback) => {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
};

// ==================== HELPER TANGGAL & STREAK API ====================
const APP_TIMEZONE = "Asia/Jakarta";

function formatLocalCalendarDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function toLocalDateStr(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function getWibWeekdayIndex(date = new Date()) {
  const dayShort = new Intl.DateTimeFormat("en-US", {
    timeZone: APP_TIMEZONE,
    weekday: "short",
  }).format(date);
  const map = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return map[dayShort] ?? date.getDay();
}

function getWibHour(date = new Date()) {
  const hourStr = new Intl.DateTimeFormat("en-US", {
    timeZone: APP_TIMEZONE,
    hour: "2-digit",
    hour12: false,
  }).format(date);
  const h = Number(hourStr);
  return Number.isFinite(h) ? h % 24 : date.getHours();
}

function normalizeToLocalDateStr(rawValue) {
  if (!rawValue) return null;
  if (rawValue instanceof Date && !Number.isNaN(rawValue.getTime())) {
    return toLocalDateStr(rawValue);
  }
  const str = String(rawValue).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return str;
  }
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    return toLocalDateStr(parsed);
  }
  return null;
}

function parseLocalDateStr(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d, 12, 0, 0);
}

// Selisih hari kalender antara earlierDateStr dan laterDateStr (0 = hari ini, 1 = 1 hari lalu, dst.)
function getCalendarDaysDiff(earlierDateStr, laterDateStr) {
  const earlier = parseLocalDateStr(earlierDateStr);
  const later = parseLocalDateStr(laterDateStr);
  const utcEarlier = Date.UTC(
    earlier.getFullYear(),
    earlier.getMonth(),
    earlier.getDate(),
  );
  const utcLater = Date.UTC(
    later.getFullYear(),
    later.getMonth(),
    later.getDate(),
  );
  return Math.round((utcLater - utcEarlier) / 86400000);
}

// Mengambil tanggal hari Senin ("YYYY-MM-DD") sebagai penanda minggu aktif (Senin - Minggu)
function getMondayWeekId(date = new Date()) {
  const d = parseLocalDateStr(toLocalDateStr(date));
  const day = d.getDay(); // 0 = Minggu, 1 = Senin ... 6 = Sabtu
  const diffToMonday = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diffToMonday);
  return formatLocalCalendarDate(d);
}

// Mengambil tanggal "YYYY-MM-DD" untuk masing-masing kotak hari ("Sen".."Sab") pada minggu berjalan
function getDateStrForWeekDay(dayKey, refDate = new Date()) {
  const idx = STREAK_DAYS.indexOf(dayKey);
  if (idx === -1) return toLocalDateStr(refDate);
  const monday = parseLocalDateStr(getMondayWeekId(refDate));
  monday.setDate(monday.getDate() + idx);
  return formatLocalCalendarDate(monday);
}

// Menurunkan status centang Sen–Sab langsung dari tanggal kalender minggu aktif (otomatis reset tiap Senin)
function deriveWeekStreakFromDates(workoutDates, refDate = new Date()) {
  const todayStr = toLocalDateStr(refDate);
  const validSet = new Set(
    (Array.isArray(workoutDates) ? workoutDates : [])
      .map(normalizeToLocalDateStr)
      .filter((d) => d && d <= todayStr),
  );

  const result = { ...EMPTY_STREAK };
  STREAK_DAYS.forEach((dayKey) => {
    const slotDateStr = getDateStrForWeekDay(dayKey, refDate);
    result[dayKey] = slotDateStr <= todayStr && validSet.has(slotDateStr);
  });
  return result;
}

function isSundayDateStr(dateStr) {
  return parseLocalDateStr(dateStr).getDay() === 0;
}

// Menghitung hari latihan (Senin–Sabtu) tanpa latihan di antara 2 tanggal
function countMissedWorkoutDaysBetween(earlierDateStr, laterDateStr) {
  const cursor = parseLocalDateStr(earlierDateStr);
  const end = parseLocalDateStr(laterDateStr);
  cursor.setDate(cursor.getDate() + 1);
  let missed = 0;
  while (cursor < end) {
    if (cursor.getDay() !== 0) missed++;
    cursor.setDate(cursor.getDate() + 1);
  }
  return missed;
}

// Hitung skor api beruntun (Minggu tidak dihitung); reset ke 0 jika tidak latihan >= 3 hari Senin–Sabtu
function calculateFireStreak(
  workoutDates,
  todayDate = new Date(),
  streakFloorDate = null,
) {
  if (!Array.isArray(workoutDates) || workoutDates.length === 0) return 0;

  const todayStr = toLocalDateStr(todayDate);
  const normFloor = normalizeToLocalDateStr(streakFloorDate);
  const uniqueSorted = Array.from(
    new Set(
      workoutDates
        .map(normalizeToLocalDateStr)
        .filter(
          (d) =>
            d &&
            d <= todayStr &&
            !isSundayDateStr(d) &&
            (!normFloor || d >= normFloor),
        ),
    ),
  ).sort();

  if (uniqueSorted.length === 0) return 0;

  const latestDateStr = uniqueSorted[uniqueSorted.length - 1];
  const missedSinceLast = countMissedWorkoutDaysBetween(
    latestDateStr,
    todayStr,
  );
  if (missedSinceLast >= MAX_ALLOWED_MISSED_DAYS) {
    return 0;
  }

  let streak = 1;
  for (let i = uniqueSorted.length - 1; i > 0; i--) {
    const currStr = uniqueSorted[i];
    const prevStr = uniqueSorted[i - 1];
    const gap = countMissedWorkoutDaysBetween(prevStr, currStr);
    if (gap < MAX_ALLOWED_MISSED_DAYS) {
      streak++;
    } else {
      break;
    }
  }

  return streak;
}

function formatAnnouncementDate(rawDate) {
  if (!rawDate) return "";
  const parsed = new Date(rawDate);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toLocaleDateString("id-ID", {
    timeZone: APP_TIMEZONE,
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export default function Home({
  isVip = false,
  userId = "",
  userName = "User",
  accountKey = "guest",
  nutritionData,
  onRestrictedClick,
  setActiveMenu,
  todayWorkout,
  workoutSchedules = EMPTY_SCHEDULES,
}) {
  // ==================== WAKTU & UCAPAN SALAM ====================
  const [dateTick, setDateTick] = useState(() => toLocalDateStr(new Date()));
  const daysMap = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
  const fullDaysMap = [
    "Minggu",
    "Senin",
    "Selasa",
    "Rabu",
    "Kamis",
    "Jumat",
    "Sabtu",
  ];
  const todayDateObj = useMemo(() => new Date(), [dateTick]);
  const todayIndex = getWibWeekdayIndex(todayDateObj);
  const todayKey = daysMap[todayIndex];
  const todayFullName = fullDaysMap[todayIndex];
  const isSunday = todayIndex === 0;
  const isWorkoutDayOfWeek = STREAK_DAYS.includes(todayKey);

  const getGreeting = () => {
    const hour = getWibHour(new Date());
    if (hour < 11) return "Selamat Pagi";
    if (hour < 15) return "Selamat Siang";
    if (hour < 18) return "Selamat Sore";
    return "Selamat Malam";
  };

  // ==================== 1. STATE HIDRASI, STREAK & PENGUMUMAN ====================
  const [resolvedUserId, setResolvedUserId] = useState(userId || "");
  const [waterIntake, setWaterIntake] = useState(0);
  const [targetWater, setTargetWater] = useState(2500);
  const [workoutDates, setWorkoutDates] = useState([]);
  const [streakFloorDate, setStreakFloorDate] = useState(null);

  const [inputWaterMl, setInputWaterMl] = useState(250);
  const [showWaterModal, setShowWaterModal] = useState(false);
  const [tempWaterTarget, setTempWaterTarget] = useState(2500);
  const [streakCount, setStreakCount] = useState(0);

  // Jadwal latihan yang tersinkron dengan halaman Training.jsx
  const [scheduleByDay, setScheduleByDay] = useState(createEmptyScheduleMap);

  // State Pengumuman dari Admin
  const [announcements, setAnnouncements] = useState([]);
  const [activeAnnouncementIdx, setActiveAnnouncementIdx] = useState(0);
  const [dismissedAnnouncementIds, setDismissedAnnouncementIds] = useState([]);
  const [expandedAnnouncementId, setExpandedAnnouncementId] = useState(null);
  const [highlightHydration, setHighlightHydration] = useState(false);

  useEffect(() => {
    const handleScrollToTarget = () => {
      const targetId = sessionStorage.getItem("gym_scroll_target");
      if (!targetId) return;
      sessionStorage.removeItem("gym_scroll_target");

      setTimeout(() => {
        const el = document.getElementById(targetId);
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
          if (targetId === "home-hydration-section") {
            setHighlightHydration(true);
            setTimeout(() => setHighlightHydration(false), 1800);
          }
        }
      }, 120);
    };

    handleScrollToTarget();
    window.addEventListener("gym_scroll_target_updated", handleScrollToTarget);
    return () => {
      window.removeEventListener(
        "gym_scroll_target_updated",
        handleScrollToTarget,
      );
    };
  }, []);

  const parsedInputMl = Math.max(0, parseInt(inputWaterMl, 10) || 0);
  const isCloudHydratedRef = useRef(false);
  const isTogglingStreakRef = useRef(false);
  const togglingCountRef = useRef(0);
  const isUpdatingWaterRef = useRef(false);
  const waterSyncTimerRef = useRef(null);
  const waterUnlockTimerRef = useRef(null);
  const manualUncheckedDatesRef = useRef(new Set());
  const prevTodayCompletedPropRef = useRef(Boolean(todayWorkout?.completed));
  const workoutDatesRef = useRef([]);
  const streakFloorDateRef = useRef(null);
  const fetchVersionRef = useRef(0);
  const lastDateRef = useRef(toLocalDateStr(new Date()));

  useEffect(() => {
    workoutDatesRef.current = workoutDates;
  }, [workoutDates]);

  useEffect(() => {
    streakFloorDateRef.current = streakFloorDate;
  }, [streakFloorDate]);

  // Status centang Sen–Sab selalu diturunkan dari tanggal kalender minggu berjalan (otomatis reset tiap Senin)
  const weekStreak = useMemo(
    () => deriveWeekStreakFromDates(workoutDates, todayDateObj),
    [workoutDates, todayDateObj],
  );

  // Pastikan userId Supabase terdeteksi baik dari prop maupun auth session
  useEffect(() => {
    if (userId) {
      setResolvedUserId(userId);
      return;
    }
    let mounted = true;
    supabase.auth.getUser().then(({ data }) => {
      if (mounted && data?.user?.id) {
        setResolvedUserId(data.user.id);
      } else if (mounted) {
        setResolvedUserId("");
      }
    });
    return () => {
      mounted = false;
    };
  }, [userId, accountKey]);

  const effectiveKey = (resolvedUserId || accountKey || "guest").toLowerCase();

  useEffect(() => {
    return () => {
      if (waterSyncTimerRef.current) {
        clearTimeout(waterSyncTimerRef.current);
        waterSyncTimerRef.current = null;
      }
      if (waterUnlockTimerRef.current) {
        clearTimeout(waterUnlockTimerRef.current);
        waterUnlockTimerRef.current = null;
      }
      isUpdatingWaterRef.current = false;
    };
  }, [effectiveKey]);

  const getStorageKeyVariants = useCallback(
    (uidOverride = resolvedUserId) => {
      const hasAccount = Boolean(
        uidOverride ||
        resolvedUserId ||
        userId ||
        (accountKey && accountKey !== "guest"),
      );
      const variants = new Set();
      [uidOverride, resolvedUserId, userId, accountKey, effectiveKey].forEach(
        (k) => {
          if (k && typeof k === "string") {
            if (hasAccount && k.toLowerCase() === "guest") return;
            variants.add(k);
            variants.add(k.toLowerCase());
          }
        },
      );
      if (variants.size === 0) variants.add("guest");
      return Array.from(variants);
    },
    [resolvedUserId, userId, accountKey, effectiveKey],
  );

  // Sinkronkan cache manualUncheckedDatesRef & streakFloorDate dengan localStorage per akun
  useEffect(() => {
    const savedUnchecked = safeParseJson(
      localStorage.getItem(`gym_manual_unchecked_${effectiveKey}`),
      [],
    );
    const legacyUncompleted = normalizeToLocalDateStr(
      localStorage.getItem(`gym_manual_uncompleted_date_${effectiveKey}`),
    );
    const nextSet = new Set(
      Array.isArray(savedUnchecked)
        ? savedUnchecked.map(normalizeToLocalDateStr).filter(Boolean)
        : [],
    );
    if (legacyUncompleted) nextSet.add(legacyUncompleted);
    manualUncheckedDatesRef.current = nextSet;

    const savedFloor = normalizeToLocalDateStr(
      localStorage.getItem(`gym_streak_floor_${effectiveKey}`),
    );
    streakFloorDateRef.current = savedFloor;
    setStreakFloorDate(savedFloor);
  }, [effectiveKey]);

  const persistManualUncheckedCache = useCallback(
    (uidOverride = resolvedUserId) => {
      const todayStr = toLocalDateStr(new Date());
      const list = Array.from(
        new Set(
          Array.from(manualUncheckedDatesRef.current)
            .map(normalizeToLocalDateStr)
            .filter(Boolean),
        ),
      ).sort();
      getStorageKeyVariants(uidOverride).forEach((k) => {
        localStorage.setItem(`gym_manual_unchecked_${k}`, JSON.stringify(list));
        if (list.includes(todayStr)) {
          localStorage.setItem(`gym_manual_uncompleted_date_${k}`, todayStr);
        } else {
          localStorage.removeItem(`gym_manual_uncompleted_date_${k}`);
        }
      });
    },
    [getStorageKeyVariants, resolvedUserId],
  );

  const updateStreakFloorDate = useCallback(
    (nextFloorDate, uidOverride = resolvedUserId) => {
      const normalized = normalizeToLocalDateStr(nextFloorDate);
      streakFloorDateRef.current = normalized;
      setStreakFloorDate(normalized);
      getStorageKeyVariants(uidOverride).forEach((k) => {
        if (normalized) {
          localStorage.setItem(`gym_streak_floor_${k}`, normalized);
        } else {
          localStorage.removeItem(`gym_streak_floor_${k}`);
        }
      });
    },
    [getStorageKeyVariants, resolvedUserId],
  );

  // ==================== CEK STATUS ABSENSI HARI INI (REAL-TIME) ====================
  const [hasCheckedInToday, setHasCheckedInToday] = useState(false);

  const attendanceReqRef = useRef(0);

  const checkTodayAttendance = useCallback(async () => {
    const reqId = ++attendanceReqRef.current;
    const nowStr = toLocalDateStr(new Date());

    const localAtt = safeParseJson(
      localStorage.getItem(`gym_attendance_${effectiveKey}`),
      [],
    );
    const foundLocal =
      Array.isArray(localAtt) &&
      localAtt.some(
        (log) => log?.date === nowStr || log?.check_in_date === nowStr,
      );

    if (!resolvedUserId) {
      setHasCheckedInToday(foundLocal);
      return;
    }

    const { data, error } = await supabase
      .from("gym_attendance_logs")
      .select("id, status")
      .eq("user_id", resolvedUserId)
      .eq("check_in_date", nowStr)
      .limit(1);

    if (reqId !== attendanceReqRef.current) return;

    if (error) {
      console.error("Gagal mengecek status absensi hari ini:", error.message);
      setHasCheckedInToday(foundLocal);
      return;
    }

    setHasCheckedInToday(Array.isArray(data) && data.length > 0);
  }, [resolvedUserId, effectiveKey]);

  useEffect(() => {
    checkTodayAttendance();

    if (!resolvedUserId) return undefined;

    const channel = supabase
      .channel(`home-attendance-${resolvedUserId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "gym_attendance_logs",
          filter: `user_id=eq.${resolvedUserId}`,
        },
        () => checkTodayAttendance(),
      )
      .subscribe();

    const onSync = () => checkTodayAttendance();
    window.addEventListener("gym_home_sync", onSync);
    window.addEventListener("focus", onSync);

    return () => {
      supabase.removeChannel(channel);
      window.removeEventListener("gym_home_sync", onSync);
      window.removeEventListener("focus", onSync);
    };
  }, [resolvedUserId, dateTick, checkTodayAttendance]);

  // ==================== MUAT PENGUMUMAN ADMIN (REAL-TIME) ====================
  const annReqRef = useRef(0);

  const fetchAnnouncements = useCallback(async () => {
    const reqId = ++annReqRef.current;
    try {
      const nowMs = Date.now();
      const { data, error } = await supabase
        .from("gym_announcements")
        .select("*")
        .eq("is_active", true)
        .in("target_page", ["home", "both"])
        .order("created_at", { ascending: false })
        .limit(30);

      if (reqId !== annReqRef.current) return;
      if (error) {
        console.error("Gagal memuat pengumuman Home:", error.message);
        return;
      }
      if (!Array.isArray(data)) return;

      const activeList = data
        .filter((item) => {
          if (item.is_active === false || item.status === "inactive")
            return false;
          const targetPage = String(item.target_page || "home")
            .toLowerCase()
            .trim();
          if (targetPage !== "home" && targetPage !== "both") return false;
          const expiryField =
            item.expires_at || item.expired_at || item.valid_until || null;
          if (expiryField) {
            const expiryDate = new Date(expiryField);
            if (
              !Number.isNaN(expiryDate.getTime()) &&
              expiryDate.getTime() < nowMs
            ) {
              return false;
            }
          }
          return Boolean(
            item.title ||
            item.judul ||
            item.content ||
            item.message ||
            item.isi,
          );
        })
        .slice(0, 10);

      setAnnouncements(activeList);
      setActiveAnnouncementIdx(0);
    } catch (err) {
      if (reqId === annReqRef.current) {
        console.error("Gagal memuat pengumuman:", err);
      }
    }
  }, []);

  useEffect(() => {
    fetchAnnouncements();

    const channel = supabase
      .channel("home-gym-announcements")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "gym_announcements" },
        () => {
          fetchAnnouncements();
        },
      )
      .subscribe();

    const expiryTimer = setInterval(() => {
      const nowMs = Date.now();
      setAnnouncements((prev) => {
        const next = prev.filter((item) => {
          const expiryField =
            item.expires_at || item.expired_at || item.valid_until || null;
          if (!expiryField) return true;
          const expiryDate = new Date(expiryField);
          return Number.isNaN(expiryDate.getTime())
            ? true
            : expiryDate.getTime() >= nowMs;
        });
        return next.length === prev.length ? prev : next;
      });
    }, 60000);

    return () => {
      annReqRef.current += 1;
      clearInterval(expiryTimer);
      supabase.removeChannel(channel);
    };
  }, [fetchAnnouncements]);

  const visibleAnnouncements = useMemo(
    () =>
      announcements.filter(
        (item, idx) =>
          !dismissedAnnouncementIds.includes(item.id ?? `ann_${idx}`),
      ),
    [announcements, dismissedAnnouncementIds],
  );

  const writeStreakLocalCache = useCallback(
    (
      cleanDates,
      derivedStreak,
      currentWeekId,
      uidOverride = resolvedUserId,
    ) => {
      getStorageKeyVariants(uidOverride).forEach((k) => {
        localStorage.setItem(`gym_week_streak_id_${k}`, currentWeekId);
        localStorage.setItem(
          `gym_week_streak_${k}`,
          JSON.stringify(derivedStreak),
        );
        localStorage.setItem(
          `gym_workout_dates_${k}`,
          JSON.stringify(cleanDates),
        );
        localStorage.setItem(
          `gym_completed_dates_${k}`,
          JSON.stringify(cleanDates),
        );
      });
    },
    [getStorageKeyVariants, resolvedUserId],
  );

  // Helper simpan perubahan Home langsung ke tabel Supabase `user_home_states`
  const persistHomeToSupabase = useCallback(
    async (overrides = {}, uidOverride = resolvedUserId) => {
      const activeUid = uidOverride || resolvedUserId;
      if (!activeUid) {
        if (!overrides.skipSyncEvent) {
          window.dispatchEvent(
            new CustomEvent("gym_home_local_change", {
              detail: { source: "home" },
            }),
          );
          window.dispatchEvent(
            new CustomEvent("gym_home_sync", { detail: { source: "home" } }),
          );
        }
        return;
      }

      const now = new Date();
      const todayStr = toLocalDateStr(now);
      const currentWeekId = getMondayWeekId(now);

      const nextWater =
        overrides.water_intake !== undefined
          ? overrides.water_intake
          : waterIntake;
      const nextTargetWater =
        overrides.target_water !== undefined
          ? overrides.target_water
          : targetWater;
      const rawDates =
        overrides.workout_dates !== undefined
          ? overrides.workout_dates
          : workoutDatesRef.current;
      const cleanDates = Array.from(
        new Set(
          (Array.isArray(rawDates) ? rawDates : [])
            .map(normalizeToLocalDateStr)
            .filter((d) => d && d <= todayStr),
        ),
      ).sort();

      const nextWeekStreak = deriveWeekStreakFromDates(cleanDates, now);
      const nextSchedule =
        overrides.user_schedule !== undefined
          ? overrides.user_schedule
          : scheduleByDay;
      const nextVip =
        overrides.is_vip !== undefined ? overrides.is_vip : Boolean(isVip);
      const nextStreakFloor =
        overrides.streak_floor_date !== undefined
          ? normalizeToLocalDateStr(overrides.streak_floor_date)
          : streakFloorDateRef.current;
      const nextManualUnchecked = Array.from(
        new Set(
          (overrides.manual_unchecked_dates !== undefined
            ? overrides.manual_unchecked_dates
            : Array.from(manualUncheckedDatesRef.current)
          )
            .map(normalizeToLocalDateStr)
            .filter(Boolean),
        ),
      ).sort();

      const computedFire = calculateFireStreak(
        cleanDates,
        now,
        nextStreakFloor,
      );
      const nextVipStreak =
        overrides.vip_streak !== undefined
          ? overrides.vip_streak
          : nextVip
            ? Math.ceil(computedFire / DAYS_PER_FIRE_COLOR)
            : 0;
      const safeVipStreak = Math.max(0, Number(nextVipStreak) || 0);
      getStorageKeyVariants(activeUid).forEach((k) => {
        localStorage.setItem(`gym_vip_streak_${k}`, String(safeVipStreak));
      });

      const nextWaterDate =
        overrides.water_date !== undefined
          ? overrides.water_date
          : localStorage.getItem(`gym_water_date_${effectiveKey}`) || todayStr;

      const { error } = await supabase.from("user_home_states").upsert(
        {
          user_id: activeUid,
          water_intake: Math.max(0, Number(nextWater) || 0),
          water_date: nextWaterDate,
          target_water: Math.max(100, Number(nextTargetWater) || 2500),
          week_streak: nextWeekStreak,
          week_streak_id: currentWeekId,
          workout_dates: cleanDates,
          user_schedule: nextSchedule,
          is_vip: nextVip,
          vip_streak: safeVipStreak,
          streak_floor_date: nextStreakFloor || null,
          manual_unchecked_dates: nextManualUnchecked,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" },
      );

      if (error) {
        console.error(
          "Gagal menyinkronkan user_home_states dari Home.jsx:",
          error.message,
        );
      }

      if (!overrides.skipSyncEvent) {
        window.dispatchEvent(
          new CustomEvent("gym_home_local_change", {
            detail: { source: "home" },
          }),
        );
        window.dispatchEvent(
          new CustomEvent("gym_home_sync", { detail: { source: "home" } }),
        );
      }
    },
    [
      resolvedUserId,
      effectiveKey,
      waterIntake,
      targetWater,
      scheduleByDay,
      isVip,
      getStorageKeyVariants,
    ],
  );

  // Muat riwayat tanggal latihan dari localStorage cache akun aktif (terkunci per YYYY-MM-DD)
  const loadStreakFromStorage = useCallback(() => {
    if (isTogglingStreakRef.current) return;

    const now = new Date();
    const todayStr = toLocalDateStr(now);
    const currentWeekId = getMondayWeekId(now);

    const savedUnchecked = safeParseJson(
      localStorage.getItem(`gym_manual_unchecked_${effectiveKey}`),
      [],
    );
    const legacyUncompleted = normalizeToLocalDateStr(
      localStorage.getItem(`gym_manual_uncompleted_date_${effectiveKey}`),
    );
    const refreshedUnchecked = new Set(
      Array.isArray(savedUnchecked)
        ? savedUnchecked.map(normalizeToLocalDateStr).filter(Boolean)
        : [],
    );
    if (legacyUncompleted) refreshedUnchecked.add(legacyUncompleted);
    manualUncheckedDatesRef.current = refreshedUnchecked;

    const savedFloor = normalizeToLocalDateStr(
      localStorage.getItem(`gym_streak_floor_${effectiveKey}`),
    );
    if (savedFloor !== streakFloorDateRef.current) {
      streakFloorDateRef.current = savedFloor;
      setStreakFloorDate(savedFloor);
    }

    const parsedDates = safeParseJson(
      localStorage.getItem(`gym_workout_dates_${effectiveKey}`),
      [],
    );
    const parsedCompletedDates = safeParseJson(
      localStorage.getItem(`gym_completed_dates_${effectiveKey}`),
      [],
    );

    const combinedRaw = [
      ...(Array.isArray(parsedDates) ? parsedDates : []),
      ...(Array.isArray(parsedCompletedDates) ? parsedCompletedDates : []),
    ];

    const uniqueDates = Array.from(
      new Set(
        combinedRaw
          .map(normalizeToLocalDateStr)
          .filter(
            (d) =>
              d && d <= todayStr && !manualUncheckedDatesRef.current.has(d),
          ),
      ),
    ).sort();

    const derivedStreak = deriveWeekStreakFromDates(uniqueDates, now);
    writeStreakLocalCache(uniqueDates, derivedStreak, currentWeekId);
    workoutDatesRef.current = uniqueDates;
    setWorkoutDates(uniqueDates);
  }, [effectiveKey, writeStreakLocalCache]);

  const loadScheduleFromStorage = useCallback(() => {
    const map = createEmptyScheduleMap();
    const possibleKeys = [
      `gym_user_schedule_${effectiveKey}`,
      `gym_workout_schedules_${effectiveKey}`,
      ...(effectiveKey === "guest"
        ? ["gym_user_schedule", "gym_workout_schedules"]
        : []),
    ];

    let foundRaw = null;
    for (const key of possibleKeys) {
      try {
        const raw = localStorage.getItem(key);
        if (raw) {
          foundRaw = JSON.parse(raw);
          break;
        }
      } catch {
        // abaikan jika JSON tidak valid
      }
    }

    if (foundRaw && typeof foundRaw === "object" && !Array.isArray(foundRaw)) {
      FULL_SCHEDULE_DAYS.forEach((day) => {
        map[day] = Array.isArray(foundRaw[day]) ? foundRaw[day] : [];
      });
    } else if (Array.isArray(foundRaw) && foundRaw.length > 0) {
      foundRaw.forEach((item) => {
        const matchedDay = FULL_SCHEDULE_DAYS.find(
          (d) =>
            d.toLowerCase() === (item?.day || "").toLowerCase() ||
            d.slice(0, 3).toLowerCase() === (item?.day || "").toLowerCase(),
        );
        if (matchedDay) {
          map[matchedDay].push(item);
        } else {
          map.Senin.push(item);
        }
      });
    } else if (Array.isArray(workoutSchedules) && workoutSchedules.length > 0) {
      workoutSchedules.forEach((item) => {
        if (item?.title === "Lower Body & Core" && !item?.isUserCreated) return;
        const matchedDay = FULL_SCHEDULE_DAYS.find(
          (d) => d.toLowerCase() === (item?.day || "").toLowerCase(),
        );
        if (matchedDay) {
          map[matchedDay].push(item);
        }
      });
    }

    setScheduleByDay(map);
  }, [effectiveKey, workoutSchedules]);

  const loadHydrationFromStorage = useCallback(() => {
    const todayStr = toLocalDateStr(new Date());
    if (!isUpdatingWaterRef.current) {
      const savedWaterDate = localStorage.getItem(
        `gym_water_date_${effectiveKey}`,
      );
      if (savedWaterDate && savedWaterDate !== todayStr) {
        setWaterIntake(0);
        localStorage.setItem(`gym_water_intake_${effectiveKey}`, "0");
        localStorage.setItem(`gym_water_date_${effectiveKey}`, todayStr);
      } else {
        const savedWater = Number(
          localStorage.getItem(`gym_water_intake_${effectiveKey}`),
        );
        setWaterIntake(
          Number.isFinite(savedWater) && savedWater >= 0 ? savedWater : 0,
        );
      }
    }

    const savedTarget = Number(
      localStorage.getItem(`gym_target_water_${effectiveKey}`),
    );
    setTargetWater(
      Number.isFinite(savedTarget) && savedTarget > 0 ? savedTarget : 2500,
    );
  }, [effectiveKey]);

  // 1. Muat cache lokal awal terlebih dahulu
  useEffect(() => {
    loadHydrationFromStorage();
    loadStreakFromStorage();
    loadScheduleFromStorage();
  }, [
    loadHydrationFromStorage,
    loadStreakFromStorage,
    loadScheduleFromStorage,
  ]);

  // 2. Tarik data dari Supabase (`user_home_states` & `workout_progress_logs` dari halaman Latihan)
  const fetchCloudHomeState = useCallback(async () => {
    if (isTogglingStreakRef.current) return;

    const requestVersion = ++fetchVersionRef.current;

    if (!resolvedUserId) {
      isCloudHydratedRef.current = false;
      return;
    }
    const now = new Date();
    const todayStr = toLocalDateStr(now);
    const currentWeekId = getMondayWeekId(now);

    const [homeRes, progressRes] = await Promise.all([
      supabase
        .from("user_home_states")
        .select("*")
        .eq("user_id", resolvedUserId)
        .maybeSingle(),
      supabase
        .from("workout_progress_logs")
        .select("id, workout_date, exercise, category, sets")
        .eq("user_id", resolvedUserId)
        .order("workout_date", { ascending: false })
        .limit(180),
    ]);

    // Abaikan hasil jika user sudah mengklik tombol hari saat fetch ini sedang berjalan
    if (
      isTogglingStreakRef.current ||
      requestVersion !== fetchVersionRef.current
    ) {
      return;
    }

    if (homeRes.error) {
      console.error("Gagal memuat user_home_states:", homeRes.error.message);
      isCloudHydratedRef.current = false;
      return;
    }
    if (progressRes.error) {
      console.error(
        "Gagal memuat workout_progress_logs:",
        progressRes.error.message,
      );
    }
    const data = homeRes.data;

    let resolvedWater =
      Number(localStorage.getItem(`gym_water_intake_${effectiveKey}`)) || 0;
    let resolvedTarget =
      Number(localStorage.getItem(`gym_target_water_${effectiveKey}`)) || 2500;
    let resolvedSchedule = safeParseJson(
      localStorage.getItem(`gym_user_schedule_${effectiveKey}`),
      createEmptyScheduleMap(),
    );

    if (data) {
      if (Array.isArray(data.manual_unchecked_dates)) {
        const cloudManualList = Array.from(
          new Set(
            data.manual_unchecked_dates
              .map(normalizeToLocalDateStr)
              .filter(Boolean),
          ),
        ).sort();
        manualUncheckedDatesRef.current = new Set(cloudManualList);
        persistManualUncheckedCache(resolvedUserId);
      }

      if (Object.prototype.hasOwnProperty.call(data, "streak_floor_date")) {
        const cloudFloor = normalizeToLocalDateStr(data.streak_floor_date);
        streakFloorDateRef.current = cloudFloor;
        setStreakFloorDate(cloudFloor);
        getStorageKeyVariants(resolvedUserId).forEach((k) => {
          if (cloudFloor) {
            localStorage.setItem(`gym_streak_floor_${k}`, cloudFloor);
          } else {
            localStorage.removeItem(`gym_streak_floor_${k}`);
          }
        });
      }

      const waterDateStr = normalizeToLocalDateStr(
        data.water_date || data.updated_at,
      );
      if (
        typeof data.water_intake === "number" &&
        !isUpdatingWaterRef.current
      ) {
        resolvedWater =
          waterDateStr && waterDateStr !== todayStr
            ? 0
            : Math.max(0, data.water_intake);
        setWaterIntake(resolvedWater);
        localStorage.setItem(
          `gym_water_intake_${effectiveKey}`,
          String(resolvedWater),
        );
        localStorage.setItem(`gym_water_date_${effectiveKey}`, todayStr);
      }

      if (typeof data.target_water === "number") {
        resolvedTarget = Math.max(100, data.target_water);
        setTargetWater(resolvedTarget);
        localStorage.setItem(
          `gym_target_water_${effectiveKey}`,
          String(resolvedTarget),
        );
      }

      if (data.user_schedule && typeof data.user_schedule === "object") {
        const normalizedSchedule = createEmptyScheduleMap();
        FULL_SCHEDULE_DAYS.forEach((day) => {
          normalizedSchedule[day] = Array.isArray(data.user_schedule[day])
            ? data.user_schedule[day]
            : [];
        });
        resolvedSchedule = normalizedSchedule;
        setScheduleByDay(normalizedSchedule);
        localStorage.setItem(
          `gym_user_schedule_${effectiveKey}`,
          JSON.stringify(normalizedSchedule),
        );
      }
    }

    // Gabungkan tanggal latihan selesai dari user_home_states, local cache, & workout_progress_logs
    const mergedDateSet = new Set();

    if (Array.isArray(data?.workout_dates)) {
      data.workout_dates.forEach((d) => {
        const norm = normalizeToLocalDateStr(d);
        if (
          norm &&
          norm <= todayStr &&
          !manualUncheckedDatesRef.current.has(norm)
        ) {
          mergedDateSet.add(norm);
        }
      });
    }

    const localCompletedCache = safeParseJson(
      localStorage.getItem(`gym_completed_dates_${effectiveKey}`),
      [],
    );
    if (Array.isArray(localCompletedCache)) {
      localCompletedCache.forEach((d) => {
        const norm = normalizeToLocalDateStr(d);
        if (
          norm &&
          norm <= todayStr &&
          !manualUncheckedDatesRef.current.has(norm)
        ) {
          mergedDateSet.add(norm);
        }
      });
    }

    // Hitung jumlah latihan selesai per tanggal dari workout_progress_logs
    const countByDate = {};
    if (Array.isArray(progressRes.data)) {
      progressRes.data.forEach((row) => {
        const norm = normalizeToLocalDateStr(row.workout_date);
        if (
          norm &&
          norm <= todayStr &&
          !manualUncheckedDatesRef.current.has(norm) &&
          isCountableProgressRow(row)
        ) {
          countByDate[norm] = (countByDate[norm] || 0) + 1;
          if (row.exercise === "Sesi Latihan Harian Selesai") {
            mergedDateSet.add(norm);
          }
        }
      });
    }

    Object.entries(countByDate).forEach(([dateKey, count]) => {
      if (
        count >= AUTO_COMPLETE_WORKOUT_THRESHOLD &&
        !manualUncheckedDatesRef.current.has(dateKey)
      ) {
        mergedDateSet.add(dateKey);
      }
    });

    if (
      isTogglingStreakRef.current ||
      requestVersion !== fetchVersionRef.current
    ) {
      return;
    }

    const mergedDates = Array.from(mergedDateSet).sort();
    const derivedStreak = deriveWeekStreakFromDates(mergedDates, now);

    workoutDatesRef.current = mergedDates;
    setWorkoutDates(mergedDates);
    writeStreakLocalCache(mergedDates, derivedStreak, currentWeekId);

    const prevCloudDates = Array.isArray(data?.workout_dates)
      ? Array.from(
          new Set(
            data.workout_dates
              .map(normalizeToLocalDateStr)
              .filter((d) => d && d <= todayStr),
          ),
        ).sort()
      : [];
    const prevCloudManual = Array.isArray(data?.manual_unchecked_dates)
      ? Array.from(
          new Set(
            data.manual_unchecked_dates
              .map(normalizeToLocalDateStr)
              .filter(Boolean),
          ),
        ).sort()
      : [];
    const currentManual = Array.from(
      new Set(
        Array.from(manualUncheckedDatesRef.current)
          .map(normalizeToLocalDateStr)
          .filter(Boolean),
      ),
    ).sort();
    const prevCloudFloor = normalizeToLocalDateStr(data?.streak_floor_date);
    const currentFloor = streakFloorDateRef.current || null;
    const cloudWaterDate = normalizeToLocalDateStr(
      data?.water_date || data?.updated_at,
    );
    const needsWaterReset = Boolean(
      data && cloudWaterDate && cloudWaterDate !== todayStr,
    );
    if (
      !data ||
      mergedDates.join(",") !== prevCloudDates.join(",") ||
      (data?.workout_dates?.length || 0) !== mergedDates.length ||
      data?.week_streak_id !== currentWeekId ||
      prevCloudManual.join(",") !== currentManual.join(",") ||
      prevCloudFloor !== currentFloor ||
      needsWaterReset
    ) {
      const fireDays = calculateFireStreak(mergedDates, now, currentFloor);
      const nextVipStreak = isVip
        ? Math.ceil(fireDays / DAYS_PER_FIRE_COLOR)
        : 0;
      getStorageKeyVariants(resolvedUserId).forEach((k) => {
        localStorage.setItem(`gym_vip_streak_${k}`, String(nextVipStreak));
      });
      const { error: syncErr } = await supabase.from("user_home_states").upsert(
        {
          user_id: resolvedUserId,
          water_intake: resolvedWater,
          water_date: todayStr,
          target_water: resolvedTarget,
          week_streak: derivedStreak,
          week_streak_id: currentWeekId,
          workout_dates: mergedDates,
          user_schedule: resolvedSchedule,
          is_vip: Boolean(isVip),
          vip_streak: nextVipStreak,
          streak_floor_date: currentFloor,
          manual_unchecked_dates: currentManual,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" },
      );

      if (syncErr) {
        console.error(
          "Gagal menyinkronkan awal user_home_states:",
          syncErr.message,
        );
      }
    }

    isCloudHydratedRef.current = true;
  }, [
    resolvedUserId,
    effectiveKey,
    isVip,
    writeStreakLocalCache,
    getStorageKeyVariants,
    persistManualUncheckedCache,
  ]);

  useEffect(() => {
    fetchCloudHomeState();
  }, [fetchCloudHomeState]);

  // Dengarkan sinkronisasi dari halaman lain (`Training`, `Attendance`, dll.) & pergantian hari
  useEffect(() => {
    const handleFullSync = (event) => {
      if (event?.detail?.source === "home" || isTogglingStreakRef.current) {
        return;
      }
      loadHydrationFromStorage();
      loadScheduleFromStorage();
      loadStreakFromStorage();
      fetchCloudHomeState();
    };
    const handleWorkoutCompletedExternal = (event) => {
      if (event?.detail?.source === "home" || isTogglingStreakRef.current) {
        return;
      }
      const todayStr = toLocalDateStr(new Date());
      manualUncheckedDatesRef.current.delete(todayStr);
      persistManualUncheckedCache();
      handleFullSync(event);
    };

    window.addEventListener("storage", handleFullSync);
    window.addEventListener("gym_home_sync", handleFullSync);
    window.addEventListener(
      "gym_workout_completed",
      handleWorkoutCompletedExternal,
    );
    window.addEventListener("focus", handleFullSync);
    const midnightWatcher = setInterval(() => {
      const latestDateStr = toLocalDateStr(new Date());
      if (latestDateStr !== lastDateRef.current) {
        lastDateRef.current = latestDateStr;
        setDateTick(latestDateStr);
        loadStreakFromStorage();
        loadHydrationFromStorage();
        fetchCloudHomeState();
        checkTodayAttendance();
      }
    }, 60000);

    return () => {
      window.removeEventListener("storage", handleFullSync);
      window.removeEventListener("gym_home_sync", handleFullSync);
      window.removeEventListener(
        "gym_workout_completed",
        handleWorkoutCompletedExternal,
      );
      window.removeEventListener("focus", handleFullSync);
      clearInterval(midnightWatcher);
    };
  }, [
    loadHydrationFromStorage,
    loadScheduleFromStorage,
    loadStreakFromStorage,
    fetchCloudHomeState,
    checkTodayAttendance,
    persistManualUncheckedCache,
  ]);

  const syncWaterValue = useCallback(
    (nextValue) => {
      isUpdatingWaterRef.current = true;
      setWaterIntake(nextValue);
      const todayStr = toLocalDateStr(new Date());

      getStorageKeyVariants().forEach((k) => {
        localStorage.setItem(`gym_water_intake_${k}`, String(nextValue));
        localStorage.setItem(`gym_water_date_${k}`, todayStr);
      });

      if (waterSyncTimerRef.current) {
        clearTimeout(waterSyncTimerRef.current);
      }
      if (waterUnlockTimerRef.current) {
        clearTimeout(waterUnlockTimerRef.current);
        waterUnlockTimerRef.current = null;
      }

      waterSyncTimerRef.current = setTimeout(async () => {
        waterSyncTimerRef.current = null;
        try {
          await persistHomeToSupabase({
            water_intake: nextValue,
            skipSyncEvent: true,
          });
          window.dispatchEvent(
            new CustomEvent("gym_home_local_change", {
              detail: { source: "home" },
            }),
          );
        } finally {
          waterUnlockTimerRef.current = setTimeout(() => {
            waterUnlockTimerRef.current = null;
            if (!waterSyncTimerRef.current) {
              isUpdatingWaterRef.current = false;
            }
          }, 300);
        }
      }, 350);
    },
    [getStorageKeyVariants, persistHomeToSupabase],
  );

  const handleAddWater = (amount) => {
    const validAmount = Number(amount);
    if (!Number.isFinite(validAmount) || validAmount <= 0) return;
    if (waterIntake >= targetWater) return;
    const next = Math.min(targetWater, waterIntake + validAmount);
    syncWaterValue(next);
  };

  const handleReduceWater = (amount) => {
    const validAmount = Number(amount);
    if (!Number.isFinite(validAmount) || validAmount <= 0) return;
    const next = Math.max(0, waterIntake - validAmount);
    syncWaterValue(next);
  };

  const handleSaveWaterTarget = (e) => {
    e.preventDefault();
    if (waterSyncTimerRef.current) {
      clearTimeout(waterSyncTimerRef.current);
      waterSyncTimerRef.current = null;
    }
    if (waterUnlockTimerRef.current) {
      clearTimeout(waterUnlockTimerRef.current);
      waterUnlockTimerRef.current = null;
    }
    isUpdatingWaterRef.current = false;
    const newTarget = Math.max(100, parseInt(tempWaterTarget, 10) || 2500);
    const todayStr = toLocalDateStr(new Date());
    setTargetWater(newTarget);
    getStorageKeyVariants().forEach((k) => {
      localStorage.setItem(`gym_target_water_${k}`, newTarget.toString());
    });
    persistHomeToSupabase({
      target_water: newTarget,
      water_intake: waterIntake,
      water_date: todayStr,
    });
    setShowWaterModal(false);
  };

  // Sinkronisasi otomatis hanya saat status `todayWorkout.completed` berubah menjadi true dari halaman Latihan
  useEffect(() => {
    const isNowCompleted = Boolean(todayWorkout?.completed);
    const wasCompleted = prevTodayCompletedPropRef.current;
    prevTodayCompletedPropRef.current = isNowCompleted;

    if (isNowCompleted && !wasCompleted && isWorkoutDayOfWeek) {
      const now = new Date();
      const todayStr = toLocalDateStr(now);
      const currentWeekId = getMondayWeekId(now);
      manualUncheckedDatesRef.current.delete(todayStr);
      persistManualUncheckedCache();

      setWorkoutDates((prevDates) => {
        if (prevDates.includes(todayStr)) return prevDates;
        const updatedDates = Array.from(
          new Set([...prevDates, todayStr]),
        ).sort();
        const updatedWeekStreak = deriveWeekStreakFromDates(updatedDates, now);

        workoutDatesRef.current = updatedDates;
        writeStreakLocalCache(updatedDates, updatedWeekStreak, currentWeekId);
        persistHomeToSupabase({
          week_streak: updatedWeekStreak,
          week_streak_id: currentWeekId,
          workout_dates: updatedDates,
        });
        return updatedDates;
      });
    }
  }, [
    todayWorkout?.completed,
    isWorkoutDayOfWeek,
    writeStreakLocalCache,
    persistHomeToSupabase,
    persistManualUncheckedCache,
  ]);

  // Hitung skor api beruntun (otomatis reset ke 0 jika tidak latihan >= 3 hari berturut-turut)
  useEffect(() => {
    const activeFireCount = calculateFireStreak(
      workoutDates,
      new Date(),
      streakFloorDate,
    );
    setStreakCount(activeFireCount);
    if (activeFireCount === 0 && streakFloorDate) {
      updateStreakFloorDate(null);
      if (
        isCloudHydratedRef.current &&
        !isTogglingStreakRef.current &&
        resolvedUserId
      ) {
        persistHomeToSupabase({
          streak_floor_date: null,
          skipSyncEvent: true,
        });
      }
    }
  }, [
    workoutDates,
    dateTick,
    streakFloorDate,
    updateStreakFloorDate,
    resolvedUserId,
    persistHomeToSupabase,
  ]);

  // Simpan langsung ke state, localStorage, & Supabase dalam 1x klik untuk Hari Ini dan 1 hari kemarin
  const toggleDayStreak = async (dayKey) => {
    if (!isVip) return;
    if (!STREAK_DAYS.includes(dayKey)) return;

    const now = new Date();
    const todayStr = toLocalDateStr(now);
    const currentWeekId = getMondayWeekId(now);
    const targetDateStr = getDateStrForWeekDay(dayKey, now);
    const diffDays = getCalendarDaysDiff(targetDateStr, todayStr);

    // Tolak hari masa depan (< 0) maupun hari yang sudah terlewat lebih dari 1 hari (> 1)
    if (diffDays < 0 || diffDays > MAX_MISSED_EDITABLE_DAYS) return;

    // Batalkan semua fetch cloud yang sedang berjalan agar tidak menimpa klik ini
    fetchVersionRef.current += 1;
    togglingCountRef.current += 1;
    isTogglingStreakRef.current = true;

    // 1. UPDATE OPTIMISTIS SEKETIKA (0ms) MENGGUNAKAN REF TERBARU
    const currentDates = workoutDatesRef.current;
    const prevStreakBeforeClick = calculateFireStreak(
      currentDates,
      now,
      streakFloorDateRef.current,
    );
    const currentWeekStatus = deriveWeekStreakFromDates(currentDates, now);
    const willBeCompleted = !currentWeekStatus[dayKey];

    if (willBeCompleted) {
      manualUncheckedDatesRef.current.delete(targetDateStr);
    } else {
      manualUncheckedDatesRef.current.add(targetDateStr);
    }
    persistManualUncheckedCache();

    const updatedDates = willBeCompleted
      ? Array.from(new Set([...currentDates, targetDateStr])).sort()
      : currentDates.filter((d) => d !== targetDateStr);
    const updatedWeekStreak = deriveWeekStreakFromDates(updatedDates, now);

    // Jika api padam (0) sebelum klik, mulai hitungan baru dari tanggal tersebut.
    // Jika hari ini sudah dicentang lalu menyusul kemarin, geser batas bawah ke kemarin
    // agar keduanya terhitung (2) tanpa menyambung riwayat lama sebelum jeda 3 hari.
    let nextFloorDate = streakFloorDateRef.current;
    if (
      willBeCompleted &&
      (prevStreakBeforeClick === 0 ||
        (nextFloorDate && targetDateStr < nextFloorDate))
    ) {
      nextFloorDate = targetDateStr;
      updateStreakFloorDate(nextFloorDate);
    } else if (
      !willBeCompleted &&
      calculateFireStreak(updatedDates, now, nextFloorDate) === 0 &&
      nextFloorDate
    ) {
      nextFloorDate = null;
      updateStreakFloorDate(null);
    }

    workoutDatesRef.current = updatedDates;
    setWorkoutDates(updatedDates);
    writeStreakLocalCache(updatedDates, updatedWeekStreak, currentWeekId);

    // 2. SINKRONKAN KE SUPABASE DI LATAR BELAKANG TANPA MENGHAMBAT UI
    try {
      let activeUid = resolvedUserId;
      if (!activeUid) {
        const { data } = await supabase.auth.getUser();
        activeUid = data?.user?.id || "";
        if (activeUid) {
          setResolvedUserId(activeUid);
          writeStreakLocalCache(
            updatedDates,
            updatedWeekStreak,
            currentWeekId,
            activeUid,
          );
          persistManualUncheckedCache(activeUid);
          updateStreakFloorDate(nextFloorDate, activeUid);
        }
      }

      await persistHomeToSupabase(
        {
          week_streak: updatedWeekStreak,
          week_streak_id: currentWeekId,
          workout_dates: updatedDates,
          streak_floor_date: nextFloorDate,
          manual_unchecked_dates: Array.from(manualUncheckedDatesRef.current),
          skipSyncEvent: true,
        },
        activeUid,
      );

      // Sinkronkan ke Progres pada tanggal yang diubah (hari ini / kompensasi 1 hari sebelum) & Absensi jika hari ini
      if (activeUid) {
        const progressStorageKey = `gym_progress_logs_${(activeUid || effectiveKey).toLowerCase()}`;
        const rawProgressLocal = safeParseJson(
          localStorage.getItem(progressStorageKey),
          [],
        );
        const existingProgressLocal = Array.isArray(rawProgressLocal)
          ? rawProgressLocal
          : [];

        if (willBeCompleted) {
          const { data: existingDateLogs, error: checkLogErr } = await supabase
            .from("workout_progress_logs")
            .select("id")
            .eq("user_id", activeUid)
            .eq("workout_date", targetDateStr)
            .limit(1);

          if (checkLogErr) {
            console.error(
              "Gagal memeriksa log latihan tanggal tersebut:",
              checkLogErr.message,
            );
          } else if (!existingDateLogs || existingDateLogs.length === 0) {
            const summaryLog = {
              id: Date.now(),
              date: targetDateStr,
              category: "Full Body / Sesi Harian",
              exercise: "Sesi Latihan Harian Selesai",
              weight: 0,
              sets: 1,
              reps: 1,
              totalVolume: 0,
              duration: 30,
            };

            const { data: insertedSummary, error: insertSummaryErr } =
              await supabase
                .from("workout_progress_logs")
                .insert({
                  user_id: activeUid,
                  workout_date: targetDateStr,
                  category: summaryLog.category,
                  exercise: summaryLog.exercise,
                  weight: 0,
                  sets: 1,
                  reps: 1,
                  total_volume: 0,
                  duration_minutes: 30,
                })
                .select("id")
                .maybeSingle();

            if (!insertSummaryErr) {
              if (insertedSummary?.id) {
                summaryLog.id = insertedSummary.id;
              }
              localStorage.setItem(
                progressStorageKey,
                JSON.stringify([summaryLog, ...existingProgressLocal]),
              );
            } else {
              console.error(
                "Gagal menyimpan ringkasan sesi harian:",
                insertSummaryErr.message,
              );
            }
          }

          if (targetDateStr === todayStr) {
            const nowIso = new Date().toISOString();
            const { error: attUpdateErr } = await supabase
              .from("gym_attendance_logs")
              .update({
                status: "checked_out",
                checked_out_at: nowIso,
                exit_reason: "workout_completed",
              })
              .eq("user_id", activeUid)
              .eq("check_in_date", todayStr)
              .eq("status", "inside");

            if (attUpdateErr) {
              console.error(
                "Gagal memperbarui status check-out absensi:",
                attUpdateErr.message,
              );
            } else {
              const attStorageKey = `gym_attendance_${(activeUid || effectiveKey).toLowerCase()}`;
              const cachedAttendance = safeParseJson(
                localStorage.getItem(attStorageKey),
                [],
              );
              if (
                Array.isArray(cachedAttendance) &&
                cachedAttendance.length > 0
              ) {
                const updatedAtt = cachedAttendance.map((log) =>
                  log.date === todayStr && log.status !== "checked_out"
                    ? {
                        ...log,
                        status: "checked_out",
                        checkedOutAt: nowIso,
                        exitReason: "workout_completed",
                      }
                    : log,
                );
                localStorage.setItem(attStorageKey, JSON.stringify(updatedAtt));
              }
            }
          }
        } else {
          const { error: delSummaryErr } = await supabase
            .from("workout_progress_logs")
            .delete()
            .eq("user_id", activeUid)
            .eq("workout_date", targetDateStr)
            .eq("exercise", "Sesi Latihan Harian Selesai");

          if (delSummaryErr) {
            console.error(
              "Gagal menghapus ringkasan sesi harian:",
              delSummaryErr.message,
            );
          } else {
            const filteredProgress = existingProgressLocal.filter(
              (item) =>
                !(
                  item.date === targetDateStr &&
                  item.exercise === "Sesi Latihan Harian Selesai"
                ),
            );
            localStorage.setItem(
              progressStorageKey,
              JSON.stringify(filteredProgress),
            );
          }
        }
      }

      window.dispatchEvent(
        new CustomEvent("gym_home_local_change", {
          detail: { source: "home" },
        }),
      );
      if (willBeCompleted) {
        window.dispatchEvent(
          new CustomEvent("gym_workout_completed", {
            detail: { source: "home" },
          }),
        );
      }
      window.dispatchEvent(
        new CustomEvent("gym_home_sync", { detail: { source: "home" } }),
      );
    } catch (err) {
      console.error("Gagal menyinkronkan streak latihan:", err);
    } finally {
      togglingCountRef.current = Math.max(0, togglingCountRef.current - 1);
      isTogglingStreakRef.current = togglingCountRef.current > 0;
    }
  };

  // Warna api: menyala jika streakCount > 0 (Mejikuhibiniu berubah tiap 7 hari untuk VIP, hijau emerald untuk non-VIP)
  const isFireLit = streakCount > 0;
  const activeFireTier =
    isFireLit && isVip ? getVipFireTierByStreak(streakCount) : null;

  // ==================== 2. DATA NUTRISI GLOBAL (KOSONG JIKA BELUM DIISI USER) ====================
  const targetCalories = Number(nutritionData?.targetCalories) || 0;
  const targetProtein = Number(nutritionData?.targetProtein) || 0;
  const foodLogs = nutritionData?.foodLogs || [];

  const totalCalories = Math.round(
    foodLogs.reduce((acc, item) => acc + (Number(item.cal) || 0), 0),
  );
  const totalProtein = foodLogs.reduce(
    (acc, item) => acc + (Number(item.protein) || 0),
    0,
  );
  const remainingCalories =
    targetCalories > 0 ? Math.max(0, targetCalories - totalCalories) : 0;
  const caloriePercentage =
    targetCalories > 0
      ? Math.min(100, Math.round((totalCalories / targetCalories) * 100))
      : 0;
  const proteinPercentage =
    targetProtein > 0
      ? Math.min(100, Math.round((totalProtein / targetProtein) * 100))
      : 0;

  // ==================== 3. PROGRAM HARI INI & JADWAL LATIHAN HARI INI ====================
  const todayScheduledWorkouts = FULL_SCHEDULE_DAYS.includes(todayFullName)
    ? scheduleByDay[todayFullName] || []
    : [];

  const validTodayWorkoutProp =
    todayWorkout &&
    (todayWorkout.title !== "Upper Body Strength." ||
      todayWorkout.isUserCreated)
      ? todayWorkout
      : null;

  const userTodayProgram =
    todayScheduledWorkouts.length > 0
      ? {
          title:
            todayScheduledWorkouts.length === 1
              ? todayScheduledWorkouts[0].title
              : `${todayScheduledWorkouts[0].title} (+${todayScheduledWorkouts.length - 1} lainnya)`,
          movementCount: todayScheduledWorkouts.length,
          durationMinutes: todayScheduledWorkouts[0].duration || null,
          targetMuscles: Array.from(
            new Set(
              todayScheduledWorkouts
                .map((w) => w.target || w.category)
                .filter(Boolean),
            ),
          ),
        }
      : validTodayWorkoutProp
        ? {
            title: validTodayWorkoutProp.title,
            movementCount:
              validTodayWorkoutProp.movementCount ||
              validTodayWorkoutProp.exercises?.length ||
              1,
            durationMinutes:
              validTodayWorkoutProp.durationMinutes ||
              validTodayWorkoutProp.duration ||
              null,
            targetMuscles:
              validTodayWorkoutProp.targetMuscles ||
              (validTodayWorkoutProp.target
                ? [validTodayWorkoutProp.target]
                : null),
          }
        : null;

  const allScheduledEntries = FULL_SCHEDULE_DAYS.flatMap((day) =>
    (scheduleByDay[day] || []).map((workout) => ({
      day,
      workout,
    })),
  );

  const todayDateStr = toLocalDateStr(todayDateObj);
  const isSundayCompleted =
    isSunday &&
    workoutDates.includes(todayDateStr) &&
    !manualUncheckedDatesRef.current.has(todayDateStr);

  // Pengumuman aktif saat ini
  const safeAnnIndex =
    visibleAnnouncements.length > 0
      ? Math.min(activeAnnouncementIdx, visibleAnnouncements.length - 1)
      : 0;
  const currentAnnouncement = visibleAnnouncements[safeAnnIndex] || null;

  return (
    <div className="space-y-6 font-sans text-stone-900 pb-12 max-w-7xl mx-auto">
      {/* ==================== 1. HEADER UTAMA ==================== */}
      <div className="bg-white rounded-3xl p-6 border border-stone-200/80 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center space-x-2 flex-wrap gap-y-1">
            <h1 className="text-3xl font-serif font-medium text-stone-900 tracking-tight">
              {getGreeting()},{" "}
              <span className="italic font-serif text-emerald-800">
                {userName}
              </span>
              .
            </h1>
          </div>
          <div className="flex items-center space-x-3 text-xs text-stone-500 font-medium">
            <span>
              {todayDateObj.toLocaleDateString("id-ID", {
                timeZone: APP_TIMEZONE,
                weekday: "long",
                day: "numeric",
                month: "long",
                year: "numeric",
              })}
            </span>
            <span>•</span>
            {isVip ? (
              <span className="text-emerald-700 font-bold">VIP Member</span>
            ) : (
              <button
                onClick={onRestrictedClick}
                className="bg-amber-500/10 hover:bg-amber-500/20 text-amber-800 font-bold px-3 py-1 rounded-full border border-amber-500/30 transition-all cursor-pointer inline-flex items-center space-x-1"
              >
                <span>Member Gratis</span>
                <span className="text-[10px] uppercase font-black text-amber-900">
                  · Upgrade VIP
                </span>
              </button>
            )}
          </div>
        </div>

        <div>
          {hasCheckedInToday ? (
            <div className="bg-emerald-50 border border-emerald-300 text-emerald-800 text-xs font-bold px-5 py-3.5 rounded-2xl shadow-2xs flex items-center space-x-2">
              <span className="w-5 h-5 rounded-full bg-emerald-600 text-white flex items-center justify-center text-[11px] font-black">
                ✓
              </span>
              <span>Sudah Absen Hari Ini</span>
            </div>
          ) : (
            <button
              onClick={() => {
                if (!isVip) {
                  if (onRestrictedClick) onRestrictedClick();
                  else if (setActiveMenu) setActiveMenu("Membership");
                  return;
                }
                if (setActiveMenu) setActiveMenu("Attendance");
              }}
              className="bg-[#112217] hover:bg-black text-white text-xs font-bold px-5 py-3.5 rounded-2xl shadow-sm transition-all flex items-center space-x-2 cursor-pointer"
            >
              <span className="text-sm">{isSunday ? "🏠" : "📷"}</span>
              <span>
                {isSunday ? "Kode absensi Home Workout" : "Scan QR absensi gym"}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* ==================== 1.5 BANNER PENGUMUMAN DARI ADMIN ==================== */}
      {currentAnnouncement &&
        (() => {
          const annId = currentAnnouncement.id ?? `ann_${safeAnnIndex}`;
          const annTitle =
            currentAnnouncement.title ||
            currentAnnouncement.judul ||
            "Pengumuman Gym";
          const annBody =
            currentAnnouncement.content ||
            currentAnnouncement.message ||
            currentAnnouncement.isi ||
            "";
          const annType = String(
            currentAnnouncement.tag ||
              currentAnnouncement.type ||
              currentAnnouncement.category ||
              currentAnnouncement.priority ||
              "INFO GYM",
          ).toUpperCase();
          const isUrgent =
            annType.includes("PENTING") ||
            annType.includes("DARURAT") ||
            annType.includes("LIBUR") ||
            currentAnnouncement.is_important === true;
          const annDate = formatAnnouncementDate(
            currentAnnouncement.created_at || currentAnnouncement.published_at,
          );
          const isExpanded = expandedAnnouncementId === annId;
          const isLongText = annBody.length > 180;

          return (
            <div
              className={`rounded-3xl p-5 sm:p-6 border shadow-xs transition-all ${
                isUrgent
                  ? "bg-amber-50/90 border-amber-300/80"
                  : "bg-white border-emerald-200/80"
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="flex items-start space-x-3.5 min-w-0 flex-1">
                  <div
                    className={`w-10 h-10 rounded-2xl flex items-center justify-center text-base shrink-0 font-bold ${
                      isUrgent
                        ? "bg-amber-500 text-white"
                        : "bg-[#E3F2ED] text-[#047857]"
                    }`}
                  >
                    📢
                  </div>

                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex items-center flex-wrap gap-2">
                      <span
                        className={`text-[10px] font-black uppercase tracking-widest px-2.5 py-0.5 rounded-full ${
                          isUrgent
                            ? "bg-amber-500/20 text-amber-900 border border-amber-400/50"
                            : "bg-emerald-50 text-emerald-800 border border-emerald-200"
                        }`}
                      >
                        {annType}
                      </span>
                      {annDate && (
                        <span className="text-[11px] text-stone-400 font-medium">
                          {annDate}
                        </span>
                      )}
                      {visibleAnnouncements.length > 1 && (
                        <span className="text-[10px] font-bold text-stone-500 bg-stone-100 px-2 py-0.5 rounded-full">
                          {safeAnnIndex + 1} / {visibleAnnouncements.length}
                        </span>
                      )}
                    </div>

                    <h3 className="text-base sm:text-lg font-serif font-bold text-stone-900 leading-snug">
                      {annTitle}
                    </h3>

                    {annBody && (
                      <p className="text-xs text-stone-600 leading-relaxed whitespace-pre-line">
                        {isLongText && !isExpanded
                          ? `${annBody.slice(0, 180)}...`
                          : annBody}
                      </p>
                    )}

                    {isLongText && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedAnnouncementId(isExpanded ? null : annId)
                        }
                        className="text-[11px] font-bold text-emerald-700 hover:text-emerald-900 cursor-pointer pt-0.5"
                      >
                        {isExpanded ? "Sembunyikan" : "Baca selengkapnya"}
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex items-center space-x-2 self-end sm:self-start shrink-0">
                  {visibleAnnouncements.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setActiveAnnouncementIdx((prev) =>
                            prev === 0
                              ? visibleAnnouncements.length - 1
                              : prev - 1,
                          )
                        }
                        title="Pengumuman sebelumnya"
                        className="w-8 h-8 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold flex items-center justify-center transition-colors cursor-pointer"
                      >
                        ‹
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setActiveAnnouncementIdx((prev) =>
                            prev === visibleAnnouncements.length - 1
                              ? 0
                              : prev + 1,
                          )
                        }
                        title="Pengumuman berikutnya"
                        className="w-8 h-8 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold flex items-center justify-center transition-colors cursor-pointer"
                      >
                        ›
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      setDismissedAnnouncementIds((prev) => [...prev, annId])
                    }
                    title="Tutup pengumuman"
                    className="w-8 h-8 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-500 hover:text-stone-800 text-xs font-bold flex items-center justify-center transition-colors cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

      {/* ==================== 2. GRID UTAMA ATAS ==================== */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* BANNER PROGRAM HARI INI (SESUAI JADWAL USER) */}
        <div className="lg:col-span-2 relative rounded-3xl overflow-hidden bg-[#112217] text-white p-8 flex flex-col justify-between min-h-[340px] shadow-lg">
          <div
            className="absolute inset-0 bg-cover bg-center opacity-30 mix-blend-luminosity scale-105"
            style={{ backgroundImage: `url("${DEFAULT_WORKOUT_IMAGE}")` }}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#112217] via-[#112217]/70 to-transparent" />

          <div className="relative z-10 flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center flex-wrap gap-2">
              <span className="bg-emerald-800/60 backdrop-blur-md text-emerald-200 border border-emerald-600/30 text-[10px] font-bold uppercase tracking-widest px-3.5 py-1.5 rounded-full">
                PROGRAM HARI INI · {todayFullName.toUpperCase()}
              </span>
              {isSunday && (
                <span className="bg-amber-500/20 backdrop-blur-md text-amber-200 border border-amber-400/40 text-[10px] font-bold uppercase tracking-widest px-3 py-1.5 rounded-full">
                  HOME WORKOUT (RUMAH / GYM LAIN)
                </span>
              )}
            </div>
            {((isWorkoutDayOfWeek && weekStreak[todayKey] === true) ||
              isSundayCompleted) && (
              <span className="bg-emerald-400 text-stone-950 text-xs font-black px-3 py-1 rounded-full">
                ✓ SELESAI
              </span>
            )}
          </div>

          {userTodayProgram ? (
            <div className="relative z-10 space-y-4 my-6">
              <h2 className="text-3xl sm:text-5xl font-serif font-bold tracking-tight text-white leading-tight">
                {userTodayProgram.title}
              </h2>
              <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-emerald-100/90">
                {userTodayProgram.movementCount && (
                  <span className="bg-emerald-950/60 border border-emerald-800/50 px-3 py-1.5 rounded-xl">
                    {userTodayProgram.movementCount} gerakan terjadwal
                  </span>
                )}
                {userTodayProgram.durationMinutes && (
                  <span className="bg-emerald-950/60 border border-emerald-800/50 px-3 py-1.5 rounded-xl">
                    {typeof userTodayProgram.durationMinutes === "number"
                      ? `${userTodayProgram.durationMinutes} menit`
                      : userTodayProgram.durationMinutes}
                  </span>
                )}
              </div>
              {userTodayProgram.targetMuscles &&
                userTodayProgram.targetMuscles.length > 0 && (
                  <div className="text-xs text-stone-300">
                    <span className="text-stone-400">Otot target:</span>{" "}
                    <span className="font-semibold text-emerald-200">
                      {userTodayProgram.targetMuscles.join(" · ")}
                    </span>
                  </div>
                )}
            </div>
          ) : (
            <div className="relative z-10 space-y-3 my-6">
              <h2 className="text-3xl sm:text-5xl font-serif font-bold tracking-tight text-white leading-tight">
                {isSunday
                  ? "Gedung gym tutup · Mode Home Workout."
                  : "Hari ini tidak ada program latihan."}
              </h2>
              <p className="text-xs sm:text-sm text-stone-300 max-w-md leading-relaxed">
                {isSunday
                  ? "Gedung gym tutup pada hari Minggu, namun kamu tetap bisa berolahraga di rumah atau gym lain menggunakan kode unik Home Workout maupun menambah jadwal hari Minggu di halaman Latihan."
                  : allScheduledEntries.length > 0
                    ? `Tidak ada jadwal latihan yang dipasang untuk hari ${todayFullName}. Kamu bisa beristirahat atau menambahkan jadwal di halaman Latihan.`
                    : "Buat jadwal latihanmu sendiri di halaman Latihan agar otomatis tampil sebagai program hari ini."}
              </p>
            </div>
          )}

          <div className="relative z-10 pt-2 flex flex-wrap items-center gap-3">
            <button
              onClick={() => setActiveMenu && setActiveMenu("Training")}
              className="bg-white hover:bg-stone-100 text-stone-900 font-bold text-xs px-6 py-3.5 rounded-2xl shadow-md transition-all flex items-center space-x-2 cursor-pointer"
            >
              <span>
                {userTodayProgram ? "Mulai latihan" : "Buat jadwal latihan"}
              </span>
              <span>➔</span>
            </button>
          </div>
        </div>

        {/* TARGET HARIAN NUTRISI */}
        <div className="bg-white rounded-3xl p-6 border border-stone-200/80 shadow-xs flex flex-col justify-between space-y-4">
          <div>
            <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
              TARGET HARIAN
            </span>
            <h3 className="text-xl font-serif font-bold text-stone-900">
              Nutrisi
            </h3>
          </div>

          <div className="flex flex-col items-center justify-center relative my-2">
            <div className="relative w-36 h-36 flex items-center justify-center">
              <svg
                className="w-full h-full transform -rotate-90"
                viewBox="0 0 36 36"
              >
                <path
                  className="text-stone-100"
                  strokeWidth="3.5"
                  stroke="currentColor"
                  fill="none"
                  d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                />
                {caloriePercentage > 0 && (
                  <path
                    className="text-emerald-700 transition-all duration-1000 ease-out"
                    strokeDasharray={`${caloriePercentage}, 100`}
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    stroke="currentColor"
                    fill="none"
                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                  />
                )}
              </svg>
              <div className="absolute text-center flex flex-col items-center">
                <span className="text-2xl font-black text-stone-900 tracking-tight">
                  {totalCalories.toLocaleString("id-ID")}
                </span>
                <span className="text-[10px] text-stone-400 font-medium">
                  /{" "}
                  {targetCalories > 0
                    ? `${targetCalories.toLocaleString("id-ID")} kkal`
                    : "— kkal"}
                </span>
              </div>
            </div>
            <p className="text-xs text-stone-500 mt-2 text-center">
              {targetCalories > 0 ? (
                <>
                  Tersisa{" "}
                  <span className="text-emerald-700 font-bold">
                    {remainingCalories.toLocaleString("id-ID")} kkal
                  </span>{" "}
                  hari ini
                </>
              ) : (
                "Belum ada target kalori harian"
              )}
            </p>
          </div>

          <div className="space-y-3 pt-3 border-t border-stone-100">
            <div className="space-y-1">
              <div className="flex justify-between text-xs font-bold">
                <span className="text-stone-700 font-medium">Protein</span>
                <span className="text-stone-900">
                  {Math.round(totalProtein)}g
                  {targetProtein > 0 ? ` · ${proteinPercentage}%` : " / — g"}
                </span>
              </div>
              <div className="w-full bg-stone-100 h-2 rounded-full overflow-hidden">
                <div
                  className="bg-emerald-700 h-full rounded-full transition-all duration-700"
                  style={{ width: `${proteinPercentage}%` }}
                />
              </div>
            </div>

            <button
              onClick={() => setActiveMenu && setActiveMenu("Nutrition")}
              className="w-full bg-[#112217] hover:bg-black text-white p-3.5 rounded-2xl flex items-center justify-between text-xs font-bold transition-all shadow-sm group cursor-pointer"
            >
              <span>Buka jurnal nutrisi lengkap</span>
              <span className="group-hover:translate-x-1 transition-transform">
                ➔
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* ==================== 3. BARIS TENGAH (HIDRASI & JADWAL LATIHAN HARI INI) ==================== */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* HIDRASI AIR MINUM */}
        <div
          id="home-hydration-section"
          className={`bg-white rounded-3xl p-6 border shadow-xs flex flex-col justify-between space-y-4 scroll-mt-24 transition-all duration-500 ${
            highlightHydration
              ? "border-cyan-500 ring-4 ring-cyan-500/20"
              : "border-stone-200/80"
          }`}
        >
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                HIDRASI HARIAN
              </span>
              <h3 className="text-xl font-serif font-bold text-stone-900">
                {waterIntake.toLocaleString("id-ID")} /{" "}
                {targetWater.toLocaleString("id-ID")} ml
              </h3>
            </div>
            <button
              onClick={() => {
                setTempWaterTarget(targetWater);
                setShowWaterModal(true);
              }}
              className="text-xs text-stone-400 hover:text-emerald-700 font-medium cursor-pointer"
            >
              Ubah target
            </button>
          </div>

          <div className="w-full bg-stone-100 h-2.5 rounded-full overflow-hidden">
            <div
              className="bg-cyan-500 h-full rounded-full transition-[width] duration-200"
              style={{
                width: `${
                  targetWater > 0 && waterIntake > 0
                    ? Math.min(100, (waterIntake / targetWater) * 100)
                    : 0
                }%`,
              }}
            />
          </div>

          <div>
            <label className="text-[10px] font-bold text-stone-500 uppercase block mb-1">
              Jumlah Air (ml)
            </label>
            <input
              type="number"
              min="50"
              max="5000"
              step="50"
              value={inputWaterMl}
              onChange={(e) => setInputWaterMl(e.target.value)}
              onBlur={() => {
                const valid = Math.max(1, parseInt(inputWaterMl, 10) || 250);
                setInputWaterMl(valid);
              }}
              className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3 py-2.5 text-xs text-stone-900 font-bold focus:outline-none focus:border-cyan-600"
            />
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={() => handleReduceWater(parsedInputMl)}
              disabled={waterIntake === 0 || parsedInputMl <= 0}
              className={`font-bold text-xs py-3 rounded-2xl border flex items-center justify-center ${
                waterIntake === 0 || parsedInputMl <= 0
                  ? "bg-stone-50 text-stone-300 border-stone-200/60 cursor-not-allowed"
                  : "bg-red-50 hover:bg-red-100 text-red-700 border-red-200/60 cursor-pointer"
              }`}
            >
              - {parsedInputMl} ml
            </button>
            <button
              type="button"
              onClick={() => handleAddWater(parsedInputMl)}
              disabled={parsedInputMl <= 0 || waterIntake >= targetWater}
              className={`font-bold text-xs py-3 rounded-2xl shadow-xs transition-colors flex items-center justify-center ${
                parsedInputMl <= 0 || waterIntake >= targetWater
                  ? "bg-stone-200 text-stone-400 cursor-not-allowed"
                  : "bg-cyan-600 hover:bg-cyan-700 text-white cursor-pointer"
              }`}
            >
              + {parsedInputMl} ml
            </button>
          </div>
        </div>

        {/* JADWAL LATIHAN HARI INI (SESUAI HARI BERJALAN) */}
        <div className="bg-white rounded-3xl p-6 border border-stone-200/80 shadow-xs flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                HARI INI · {todayFullName.toUpperCase()}
                {isSunday ? " (HOME WORKOUT)" : ""}
              </span>
              <h3 className="text-xl font-serif font-bold text-stone-900">
                Jadwal latihan
              </h3>
            </div>
            {todayScheduledWorkouts.length > 0 && (
              <span className="bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold px-2.5 py-1 rounded-full">
                {todayScheduledWorkouts.length} terjadwal
              </span>
            )}
          </div>

          {todayScheduledWorkouts.length > 0 ? (
            <div className="space-y-2 max-h-36 overflow-y-auto pr-1">
              {todayScheduledWorkouts.map((workout, idx) => (
                <div
                  key={`${todayFullName}_${workout.id || idx}_${idx}`}
                  className="rounded-2xl p-3 flex items-center justify-between gap-3 border bg-emerald-50/70 border-emerald-200"
                >
                  <div className="flex items-center space-x-3 min-w-0">
                    <span className="font-bold text-[11px] px-2.5 py-1.5 rounded-xl shrink-0 bg-[#0e4d35] text-white">
                      {todayFullName}
                    </span>
                    <div className="min-w-0">
                      <h4 className="text-xs font-bold text-stone-900 truncate">
                        {workout.title || workout.name}
                      </h4>
                      <p className="text-[11px] text-stone-500 font-medium truncate">
                        {[workout.category, workout.sets || workout.duration]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="bg-stone-50 rounded-2xl p-5 border border-dashed border-stone-200 text-center space-y-1">
              <p className="text-xs font-bold text-stone-700">
                {isSunday
                  ? "Belum ada jadwal Home Workout hari Minggu."
                  : "Hari ini tidak ada program latihan."}
              </p>
              <p className="text-[11px] text-stone-400">
                {isSunday
                  ? "Gedung gym tutup. Kamu bisa beristirahat atau pasang jadwal latihan mandiri hari Minggu di menu Latihan."
                  : `Tidak ada jadwal latihan yang dipasang untuk hari ${todayFullName}.`}
              </p>
            </div>
          )}

          <button
            onClick={() => setActiveMenu && setActiveMenu("Training")}
            className="w-full bg-stone-100 hover:bg-stone-200 text-stone-900 font-bold text-xs py-3.5 rounded-2xl transition-colors flex items-center justify-center space-x-2 cursor-pointer"
          >
            <span>
              {todayScheduledWorkouts.length > 0
                ? "Kelola semua jadwal"
                : "Buat jadwal latihan"}
            </span>
            <span>➔</span>
          </button>
        </div>
      </div>

      {/* ==================== 4. BARIS BAWAH ==================== */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* KONSISTENSI LATIHAN (MELEBAR PENUH SAAT SUDAH VIP AGAR SEJAJAR DENGAN BAGIAN ATAS) */}
        <div
          className={`${
            isVip ? "lg:col-span-3" : "lg:col-span-2"
          } bg-[#E6F0EC]/70 rounded-3xl p-6 border border-emerald-200/60 flex flex-col justify-between space-y-6`}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="text-[10px] font-bold text-emerald-800 uppercase tracking-widest block">
                KONSISTENSI LATIHAN
              </span>
              <h3 className="text-2xl font-serif font-bold text-stone-900 mt-0.5">
                {streakCount} hari beruntun
              </h3>
              <p className="text-xs text-stone-600 mt-1">
                {streakCount > 0
                  ? "Pertahankan ritmemu! Api otomatis padam jika tidak latihan 3 hari berturut-turut."
                  : "Mulai hari ini dan bangun ritmemu dari Senin sampai Sabtu."}
              </p>
            </div>

            {/* BADGE API BERUNTUN (MEJIKUHIBINIU BERUBAH TIAP 7 HARI UNTUK VIP) */}
            <div
              title={
                !isFireLit
                  ? "Api padam (0). Latihan hari ini untuk menyalakan kembali apimu!"
                  : activeFireTier
                    ? `Api VIP ${activeFireTier.name} (${activeFireTier.range} · ganti warna tiap 7 hari)`
                    : `Api aktif (${streakCount} hari beruntun)`
              }
              style={{
                backgroundColor: activeFireTier
                  ? activeFireTier.bg
                  : isFireLit
                    ? "#ECFDF5"
                    : "rgba(255, 255, 255, 0.85)",
                borderColor: activeFireTier
                  ? activeFireTier.border
                  : isFireLit
                    ? "#6EE7B7"
                    : "#A7F3D0",
                color: activeFireTier
                  ? activeFireTier.text
                  : isFireLit
                    ? "#047857"
                    : "#6B7280",
              }}
              className="border px-3.5 py-1.5 rounded-2xl font-bold text-xs flex items-center space-x-1.5 shadow-2xs transition-all shrink-0"
            >
              <svg
                className="w-4 h-4 shrink-0 transition-colors duration-500"
                viewBox="0 0 24 24"
                fill={
                  activeFireTier
                    ? activeFireTier.color
                    : isFireLit
                      ? "#0e4d35"
                      : "#9CA3AF"
                }
              >
                <path d="M12.95 2.13c-.36-.23-.82-.21-1.16.05-.34.26-.49.7-.37 1.11.49 1.72.18 3.24-.91 4.49-.38.43-.84.8-1.35 1.11-.19-1.15-.69-2.2-1.48-3.03-.31-.33-.78-.44-1.2-.28-.42.16-.71.55-.74 1-.16 2.38-.97 4.21-2.18 5.83C2.56 13.78 2 15.27 2 16.85 2 20.8 5.58 24 10 24c1.38 0 2.68-.31 3.82-.86C17.46 21.65 20 18.23 20 14.2c0-4.43-2.61-8.89-7.05-12.07zM11.5 20.5c-1.93 0-3.5-1.52-3.5-3.4 0-1.28.72-2.43 1.85-3.06.35-.19.78-.12 1.05.17.27.29.32.72.13 1.07-.18.33-.28.7-.28 1.09 0 1.16.96 2.1 2.15 2.1.62 0 1.2-.26 1.6-.71.26-.3.68-.41 1.05-.27.37.14.62.49.62.88 0 1.18-1.48 2.13-4.67 2.13z" />
              </svg>
              <span>{streakCount}</span>
              {activeFireTier && (
                <span className="text-[10px] font-extrabold uppercase tracking-wide pl-0.5">
                  · {activeFireTier.name}
                </span>
              )}
            </div>
          </div>

          {/* 6 KOLOM HARI BERURUTAN: SENIN - SABTU */}
          <div className="grid grid-cols-6 gap-2.5 text-center">
            {STREAK_DAYS.map((day) => {
              const slotDateStr = getDateStrForWeekDay(day, todayDateObj);
              const diffDays = getCalendarDaysDiff(slotDateStr, todayDateStr);
              const isToday = diffDays === 0;
              const isFutureDay = diffDays < 0;
              const isExpiredPastDay = diffDays > MAX_MISSED_EDITABLE_DAYS;
              const isDisabled = !isVip || isFutureDay || isExpiredPastDay;
              const isCompleted = !isFutureDay && weekStreak[day] === true;

              const tooltipText = !isVip
                ? "Aktifkan Membership untuk mencatat konsistensi latihan"
                : isFutureDay
                  ? `Hari ${day} belum tiba`
                  : isExpiredPastDay
                    ? `Hari ${day} sudah terlewat lebih dari ${MAX_MISSED_EDITABLE_DAYS} hari (tidak dapat diubah)`
                    : isToday
                      ? `Klik untuk ${isCompleted ? "membatalkan" : "menandai"} latihan hari ini (${day})`
                      : `Kompensasi 1 hari sebelum — klik untuk ${isCompleted ? "membatalkan" : "menandai"} latihan hari ${day}`;

              return (
                <button
                  key={day}
                  type="button"
                  disabled={isDisabled}
                  onClick={() => toggleDayStreak(day)}
                  title={tooltipText}
                  className={`flex flex-col items-center space-y-2 group rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 select-none ${
                    isDisabled
                      ? "cursor-not-allowed opacity-70"
                      : "cursor-pointer active:scale-[0.98]"
                  }`}
                >
                  <div
                    className={`w-full ${
                      isVip ? "py-4 sm:py-5" : "py-4"
                    } rounded-2xl flex items-center justify-center font-bold text-xs transition-all ${
                      isCompleted
                        ? isDisabled
                          ? "bg-emerald-800/90 text-white shadow-sm"
                          : "bg-emerald-800 group-hover:bg-emerald-900 text-white shadow-sm"
                        : isToday
                          ? isDisabled
                            ? "bg-emerald-700 text-white ring-2 ring-emerald-400 font-black"
                            : "bg-emerald-700 group-hover:bg-emerald-800 text-white ring-2 ring-emerald-400 font-black"
                          : isDisabled
                            ? "bg-emerald-950/5 border border-emerald-900/10 text-stone-400"
                            : "bg-emerald-950/5 group-hover:bg-emerald-950/15 border border-emerald-900/15 text-stone-500"
                    }`}
                  >
                    {isCompleted ? (
                      "✓"
                    ) : isToday ? (
                      <span className="text-[10px] font-black uppercase">
                        Hari Ini
                      </span>
                    ) : (
                      "✕"
                    )}
                  </div>
                  <span
                    className={`text-[11px] font-bold ${
                      isToday ? "text-emerald-900" : "text-stone-500"
                    }`}
                  >
                    {day}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between pt-2 border-t border-emerald-950/10 gap-2">
            {!isVip ? (
              <span className="text-xs text-stone-600 font-medium">
                Aktifkan Membership untuk mencatat sesi latihan dan menyalakan
                api konsistensi.
              </span>
            ) : isWorkoutDayOfWeek ? (
              <span className="text-xs text-stone-600 font-medium">
                {weekStreak[todayKey]
                  ? "🎉 Latihan hari ini sudah ditandai selesai! (Tersedia kompensasi 1 hari sebelum jika lupa menekan selesai)."
                  : `Belum latihan untuk hari ${todayFullName}? Selesaikan sesi latihanmu (atau selesaikan 3 latihan) di halaman Latihan. Tersedia kompensasi 1 hari sebelum jika lupa.`}
              </span>
            ) : (
              <div className="flex items-center justify-between w-full gap-2">
                <span className="text-xs text-stone-600 font-medium">
                  Hari Minggu (Home Workout) tidak dihitung dalam streak
                  Senin–Sabtu. Tersedia kompensasi centang 1 hari sebelumnya
                  (Sabtu) jika lupa menyelesaikan latihan kemarin.
                </span>
                <span className="bg-amber-100 text-amber-800 border border-amber-300/70 text-[10px] font-black uppercase tracking-wider px-3 py-1 rounded-full shrink-0">
                  Home Workout
                </span>
              </div>
            )}
          </div>
        </div>

        {/* PROMO / BANNER GYM VIP (HANYA TAMPIL JIKA BELUM MEMBER VIP) */}
        {!isVip && (
          <div className="bg-[#112217] text-white rounded-3xl p-6 border border-emerald-950 flex flex-col justify-between shadow-lg">
            <div className="space-y-3">
              <span className="text-[10px] font-bold text-emerald-400 uppercase tracking-widest block">
                GYM. VIP
              </span>
              <h3 className="text-2xl font-serif font-bold text-white tracking-tight leading-snug">
                Latihan lebih terarah dengan pelatih AI.
              </h3>
              <p className="text-xs text-stone-300 leading-relaxed">
                Rencana makan, modifikasi gerakan, dan laporan progres untuk
                member VIP.
              </p>
            </div>

            <div className="pt-6">
              <button
                onClick={onRestrictedClick}
                className="w-full bg-[#D4AF37] hover:bg-[#c29f30] text-stone-950 font-bold text-xs py-3.5 rounded-2xl transition-all shadow-md cursor-pointer text-center"
              >
                Upgrade ke VIP
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ==================== MODAL EDIT TARGET AIR MINUM ==================== */}
      {showWaterModal && (
        <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 space-y-5 shadow-2xl border border-stone-100">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <h3 className="text-base font-bold text-stone-900">
                Atur Target Air Harian
              </h3>
              <button
                onClick={() => setShowWaterModal(false)}
                className="w-8 h-8 rounded-full bg-stone-100 text-stone-500 hover:bg-stone-200 flex items-center justify-center font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveWaterTarget} className="space-y-4">
              <div>
                <label className="text-[10px] font-bold text-stone-500 uppercase block mb-1">
                  Target Minum Harian (ml)
                </label>
                <input
                  type="number"
                  required
                  min="500"
                  max="6000"
                  step="100"
                  value={tempWaterTarget}
                  onChange={(e) => setTempWaterTarget(e.target.value)}
                  className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3 py-2.5 text-xs text-stone-900 font-bold focus:outline-none focus:border-emerald-700"
                />
              </div>

              <button
                type="submit"
                className="w-full bg-[#112217] hover:bg-black text-white font-bold text-xs py-3.5 rounded-2xl shadow-sm transition-all cursor-pointer"
              >
                Simpan Target Air
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
