import React, {
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from "react";
import { supabase } from "../lib/supabaseClient";

const PROGRESS_CATEGORIES = [
  "Semua Kategori",
  "Dada (Chest)",
  "Punggung (Back)",
  "Bahu (Shoulders)",
  "Lengan (Arms)",
  "Kaki (Legs)",
  "Core & Perut",
  "Kardio",
  "Non-Beban / Bodyweight",
  "Full Body / Sesi Harian",
];

const DURATION_ONLY_CATEGORIES = [
  "Kardio",
  "Non-Beban / Bodyweight",
  "Full Body / Sesi Harian",
];

const TIMEFRAME_OPTIONS = [
  { id: "7_sessions", label: "7 Sesi" },
  { id: "30_days", label: "30 Hari" },
  { id: "all", label: "Semua" },
];

const INITIAL_VISIBLE_LOGS = 5;

const getLocalDateKey = (dateObj = new Date()) => {
  const year = dateObj.getFullYear();
  const month = String(dateObj.getMonth() + 1).padStart(2, "0");
  const day = String(dateObj.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const parseLocalDate = (dateStr) => {
  if (!dateStr) return null;
  const parts = String(dateStr).slice(0, 10).split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  return new Date(parts[0], parts[1] - 1, parts[2]);
};

const formatShortIndoDate = (dateStr) => {
  const dateObj = parseLocalDate(dateStr);
  if (!dateObj) return dateStr || "-";
  return dateObj.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
  });
};

const formatFullIndoDate = (dateStr) => {
  const dateObj = parseLocalDate(dateStr);
  if (!dateObj) return dateStr || "-";
  return dateObj.toLocaleDateString("id-ID", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

const formatDurationDisplay = (totalMinutes) => {
  const mins = Math.max(0, Math.round(Number(totalMinutes) || 0));
  if (mins >= 60) {
    const hours = Math.floor(mins / 60);
    const remMins = mins % 60;
    return remMins > 0 ? `${hours} jam ${remMins} mnt` : `${hours} jam`;
  }
  return `${mins} mnt`;
};

const safeParseJson = (raw, fallback) => {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
};

const mapRowToProgressLog = (row) => ({
  id: row.id,
  date: String(row.workout_date || getLocalDateKey()).slice(0, 10),
  category: row.category || "Dada (Chest)",
  exercise: row.exercise || "Sesi Latihan",
  weight: Number(row.weight) || 0,
  sets: Number(row.sets) || 1,
  reps: Number(row.reps) || 1,
  totalVolume: Number(row.total_volume) || 0,
  duration: Number(row.duration_minutes) || 0,
});

export default function Progress({
  isVip = true,
  userId = "",
  accountKey = "guest",
  setActiveMenu,
  onNavigate,
  onRestrictedClick,
}) {
  const [authUserId, setAuthUserId] = useState(userId || null);
  const [logs, setLogs] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [deletingId, setDeletingId] = useState(null);
  const [logToDelete, setLogToDelete] = useState(null);
  const [toastMessage, setToastMessage] = useState("");

  const [selectedCategory, setSelectedCategory] = useState("Semua Kategori");
  const [isCategoryDropdownOpen, setIsCategoryDropdownOpen] = useState(false);
  const [chartMetric, setChartMetric] = useState("weight"); // "weight" | "volume" | "duration"
  const [chartTimeframe, setChartTimeframe] = useState("7_sessions"); // "7_sessions" | "30_days" | "all"
  const [searchQuery, setSearchQuery] = useState("");
  const [hoveredPointIdx, setHoveredPointIdx] = useState(null);
  const [isLogsExpanded, setIsLogsExpanded] = useState(false);
  const [isToggleAnimating, setIsToggleAnimating] = useState(false);

  const categoryDropdownRef = useRef(null);
  const hasAutoSelectedMetricRef = useRef(false);
  const fetchVersionRef = useRef(0);

  const toastTimerRef = useRef(null);

  const showToast = useCallback((msg) => {
    setToastMessage(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMessage(""), 3000);
  }, []);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (
        categoryDropdownRef.current &&
        !categoryDropdownRef.current.contains(event.target)
      ) {
        setIsCategoryDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    if (!logToDelete) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === "Escape" && !deletingId) {
        setLogToDelete(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [logToDelete, deletingId]);

  useEffect(() => {
    fetchVersionRef.current += 1;
    setAuthUserId(userId || null);
    setLogs([]);
    hasAutoSelectedMetricRef.current = false;
  }, [userId, accountKey]);

  const getKeyVariants = useCallback(() => {
    return Array.from(
      new Set(
        [
          authUserId ? authUserId.toLowerCase() : null,
          userId ? userId.toLowerCase() : null,
          (accountKey || "guest").toLowerCase(),
        ].filter(Boolean),
      ),
    );
  }, [authUserId, userId, accountKey]);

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

  const persistLocalLogs = useCallback(
    (nextLogs) => {
      const serialized = JSON.stringify(nextLogs);
      getKeyVariants().forEach((k) => {
        try {
          localStorage.setItem(`gym_progress_logs_${k}`, serialized);
        } catch {
          // Abaikan jika penyimpanan penuh
        }
      });
    },
    [getKeyVariants],
  );

  const readLocalLogs = useCallback(() => {
    for (const k of getKeyVariants()) {
      const parsed = safeParseJson(
        localStorage.getItem(`gym_progress_logs_${k}`),
        null,
      );
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
    return [];
  }, [getKeyVariants]);

  const syncProgressLogs = useCallback(async () => {
    const reqVersion = ++fetchVersionRef.current;
    setIsLoading(true);
    const cached = readLocalLogs();
    setLogs(cached);

    try {
      let activeUid = userId || authUserId;
      if (!activeUid) {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (reqVersion !== fetchVersionRef.current) return;
        activeUid = user?.id || null;
        if (activeUid) {
          setAuthUserId(activeUid);
        }
      }

      if (activeUid) {
        const { data, error } = await supabase
          .from("workout_progress_logs")
          .select("*")
          .eq("user_id", activeUid)
          .order("workout_date", { ascending: false })
          .order("id", { ascending: false });

        if (reqVersion !== fetchVersionRef.current) return;

        if (!error && Array.isArray(data)) {
          const mapped = data.map(mapRowToProgressLog);
          setLogs(mapped);
          persistLocalLogs(mapped);
        }
      }
    } catch (err) {
      console.error("Gagal menyinkronkan progres latihan:", err);
    } finally {
      if (reqVersion === fetchVersionRef.current) {
        setIsLoading(false);
      }
    }
  }, [userId, authUserId, readLocalLogs, persistLocalLogs]);

  // Otomatis tampilkan metrik durasi jika seluruh catatan member adalah non-beban / kardio
  useEffect(() => {
    if (hasAutoSelectedMetricRef.current || logs.length === 0) return;
    hasAutoSelectedMetricRef.current = true;
    const hasAnyWeightData = logs.some(
      (l) => Number(l.weight) > 0 || Number(l.totalVolume) > 0,
    );
    if (!hasAnyWeightData) {
      setChartMetric("duration");
    }
  }, [logs]);

  useEffect(() => {
    if (!isVip) return undefined;
    syncProgressLogs();

    let channel = null;
    let isMounted = true;

    const setupRealtime = async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      const activeUid = user?.id || userId || authUserId;
      if (!activeUid || !isMounted) return;

      channel = supabase
        .channel(`gym_progress_logs_${activeUid}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "workout_progress_logs",
            filter: `user_id=eq.${activeUid}`,
          },
          () => {
            syncProgressLogs();
          },
        )
        .subscribe();
    };

    setupRealtime();

    const handleRealtimeRefresh = () => {
      syncProgressLogs();
    };

    window.addEventListener("gym_workout_completed", handleRealtimeRefresh);
    window.addEventListener("gym_home_sync", handleRealtimeRefresh);
    window.addEventListener("storage", handleRealtimeRefresh);
    window.addEventListener("focus", handleRealtimeRefresh);

    return () => {
      isMounted = false;
      if (channel) {
        supabase.removeChannel(channel);
      }
      window.removeEventListener(
        "gym_workout_completed",
        handleRealtimeRefresh,
      );
      window.removeEventListener("gym_home_sync", handleRealtimeRefresh);
      window.removeEventListener("storage", handleRealtimeRefresh);
      window.removeEventListener("focus", handleRealtimeRefresh);
    };
  }, [isVip, syncProgressLogs, userId, authUserId]);

  const handleSelectCategory = (cat) => {
    setSelectedCategory(cat);
    setIsCategoryDropdownOpen(false);
    setHoveredPointIdx(null);
    setIsLogsExpanded(false);
    if (DURATION_ONLY_CATEGORIES.includes(cat)) {
      setChartMetric("duration");
    } else if (chartMetric === "duration") {
      setChartMetric("weight");
    }
  };

  // Konfirmasi hapus catatan progres dari Supabase & cache lokal
  const handleConfirmDeleteLog = async () => {
    const logId = logToDelete?.id;
    if (!logId || deletingId === logId) return;

    setDeletingId(logId);
    try {
      const activeUid = authUserId || userId;
      if (activeUid) {
        const { error } = await supabase
          .from("workout_progress_logs")
          .delete()
          .eq("id", logId)
          .eq("user_id", activeUid);

        if (error) {
          showToast(`Gagal menghapus catatan: ${error.message}`);
          return;
        }
      }

      const updated = logs.filter((item) => item.id !== logId);
      setLogs(updated);
      persistLocalLogs(updated);
      setLogToDelete(null);
      showToast("Catatan latihan berhasil dihapus.");
      window.dispatchEvent(
        new CustomEvent("gym_home_sync", { detail: { source: "progress" } }),
      );
    } catch (err) {
      console.error("Gagal menghapus log progres:", err);
      showToast("Terjadi kendala saat menghapus catatan.");
    } finally {
      setDeletingId(null);
    }
  };

  // Toggle buka/tutup daftar log dengan efek animasi klik tombol
  const handleToggleLogsExpand = () => {
    setIsToggleAnimating(true);
    setIsLogsExpanded((prev) => !prev);
    setTimeout(() => {
      setIsToggleAnimating(false);
    }, 320);
  };

  // ==================== KALKULASI 3 KPI RINGKASAN ====================
  const stats = useMemo(() => {
    const now = new Date();
    const todayStr = getLocalDateKey(now);
    const currentMonthPrefix = todayStr.slice(0, 7);

    const totalSessions = logs.length;
    const monthSessions = logs.filter((l) =>
      String(l.date || "").startsWith(currentMonthPrefix),
    ).length;
    const uniqueDays = new Set(logs.map((l) => l.date).filter(Boolean)).size;

    // Rentang minggu berjalan (Senin 00:00 s.d. Minggu 23:59)
    const dayOfWeek = now.getDay();
    const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const mondayStart = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + diffToMonday,
      0,
      0,
      0,
      0,
    );
    const sundayEnd = new Date(
      mondayStart.getFullYear(),
      mondayStart.getMonth(),
      mondayStart.getDate() + 6,
      23,
      59,
      59,
      999,
    );

    const prevMondayStart = new Date(
      mondayStart.getFullYear(),
      mondayStart.getMonth(),
      mondayStart.getDate() - 7,
      0,
      0,
      0,
      0,
    );
    const prevSundayEnd = new Date(
      mondayStart.getFullYear(),
      mondayStart.getMonth(),
      mondayStart.getDate() - 1,
      23,
      59,
      59,
      999,
    );

    let weeklyDurationMinutes = 0;
    let prevWeekDurationMinutes = 0;

    logs.forEach((log) => {
      const logDate = parseLocalDate(log.date);
      if (!logDate) return;
      const dur = Math.max(0, Number(log.duration) || 0);

      if (logDate >= mondayStart && logDate <= sundayEnd) {
        weeklyDurationMinutes += dur;
      } else if (logDate >= prevMondayStart && logDate <= prevSundayEnd) {
        prevWeekDurationMinutes += dur;
      }
    });

    return {
      totalSessions,
      monthSessions,
      uniqueDays,
      weeklyDurationMinutes,
      prevWeekDurationMinutes,
    };
  }, [logs]);

  // ==================== FILTER LOG BERDASARKAN AWALAN KATA ====================
  const categoryFilteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return logs.filter((item) => {
      const matchesCat =
        selectedCategory === "Semua Kategori" ||
        item.category === selectedCategory;

      if (!q) return matchesCat;

      const exerciseLower = String(item.exercise || "")
        .trim()
        .toLowerCase();
      const categoryLower = String(item.category || "")
        .trim()
        .toLowerCase();

      const startsWithMatch =
        exerciseLower.startsWith(q) || categoryLower.startsWith(q);

      const wordPrefixMatch =
        q.length >= 2 &&
        (exerciseLower.split(/[\s/()-]+/).some((word) => word.startsWith(q)) ||
          categoryLower.split(/[\s/()-]+/).some((word) => word.startsWith(q)));

      return matchesCat && (startsWithMatch || wordPrefixMatch);
    });
  }, [logs, selectedCategory, searchQuery]);

  const initialLogs = useMemo(
    () => categoryFilteredLogs.slice(0, INITIAL_VISIBLE_LOGS),
    [categoryFilteredLogs],
  );
  const extraLogs = useMemo(
    () => categoryFilteredLogs.slice(INITIAL_VISIBLE_LOGS),
    [categoryFilteredLogs],
  );
  const hasMoreLogs = extraLogs.length > 0;
  const displayedCount = isLogsExpanded
    ? categoryFilteredLogs.length
    : initialLogs.length;

  // ==================== DATA GRAFIK PERKEMBANGAN ====================
  const chartPoints = useMemo(() => {
    const now = new Date();
    const thirtyDaysAgo = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - 30,
      0,
      0,
      0,
      0,
    );

    const sourceLogs = logs.filter((l) => {
      const matchCat =
        selectedCategory === "Semua Kategori" ||
        l.category === selectedCategory;
      if (!matchCat) return false;

      if (chartTimeframe === "30_days") {
        const d = parseLocalDate(l.date);
        return d ? d >= thirtyDaysAgo : false;
      }
      return true;
    });

    const byDateMap = new Map();
    sourceLogs.forEach((log) => {
      if (!log.date) return;
      const prev = byDateMap.get(log.date) || {
        date: log.date,
        maxWeight: 0,
        totalVolume: 0,
        totalDuration: 0,
        exercises: [],
      };

      prev.maxWeight = Math.max(prev.maxWeight, Number(log.weight) || 0);
      prev.totalVolume += Number(log.totalVolume) || 0;
      prev.totalDuration += Number(log.duration) || 0;
      if (log.exercise && !prev.exercises.includes(log.exercise)) {
        prev.exercises.push(log.exercise);
      }
      byDateMap.set(log.date, prev);
    });

    let sortedChronological = Array.from(byDateMap.values()).sort((a, b) =>
      a.date.localeCompare(b.date),
    );

    if (chartTimeframe === "7_sessions") {
      sortedChronological = sortedChronological.slice(-7);
    }

    return sortedChronological.map((entry) => {
      const value =
        chartMetric === "volume"
          ? entry.totalVolume
          : chartMetric === "duration"
            ? entry.totalDuration
            : entry.maxWeight;
      return {
        ...entry,
        value,
      };
    });
  }, [logs, selectedCategory, chartMetric, chartTimeframe]);

  const chartGeometry = useMemo(() => {
    const width = 680;
    const height = 224;
    const padLeft = 44;
    const padRight = 24;
    const padTop = 26;
    const padBottom = 34;
    const innerW = width - padLeft - padRight;
    const innerH = height - padTop - padBottom;

    if (chartPoints.length === 0) {
      return {
        width,
        height,
        padLeft,
        padRight,
        padTop,
        padBottom,
        maxVal: 100,
        coords: [],
        linePath: "",
        areaPath: "",
      };
    }

    const rawMax = Math.max(...chartPoints.map((p) => p.value), 0);
    const maxVal = rawMax > 0 ? Math.ceil(rawMax * 1.15) : 10;

    const coords = chartPoints.map((pt, idx) => {
      const x =
        chartPoints.length === 1
          ? padLeft + innerW / 2
          : padLeft + (idx / (chartPoints.length - 1)) * innerW;
      const ratio = Math.min(Math.max(pt.value / maxVal, 0), 1);
      const y = padTop + innerH - ratio * innerH;
      return {
        ...pt,
        x,
        y,
      };
    });

    const linePath = coords
      .map(
        (c, i) => `${i === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`,
      )
      .join(" ");

    const baselineY = padTop + innerH;
    const areaPath =
      coords.length > 1
        ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${baselineY} L ${coords[0].x.toFixed(1)} ${baselineY} Z`
        : "";

    return {
      width,
      height,
      padLeft,
      padRight,
      padTop,
      padBottom,
      maxVal,
      coords,
      linePath,
      areaPath,
    };
  }, [chartPoints]);

  // ==================== TAMPILAN TERKUNCI KHUSUS MEMBER VIP (1 TOMBOL) ====================
  if (!isVip) {
    return (
      <div className="space-y-6 font-sans text-stone-900 pb-12 max-w-6xl mx-auto">
        <div className="space-y-1.5">
          <span className="text-[10px] font-black text-[#0e4d35] uppercase tracking-widest block">
            PROGRES &amp; STATISTIK
          </span>
          <h1 className="text-3xl sm:text-4xl font-serif font-bold text-stone-900 tracking-tight">
            Perkembangan{" "}
            <span className="italic font-serif text-[#0e4d35]">latihanmu.</span>
          </h1>
          <p className="text-xs sm:text-sm text-stone-500">
            Pantau grafik kenaikan beban angkatan, volume latihan, dan total
            durasi aktifmu di gym.
          </p>
        </div>

        <div className="bg-white rounded-3xl p-8 sm:p-12 border border-stone-200/80 shadow-xs text-center max-w-2xl mx-auto space-y-5">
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

          <div className="space-y-2 max-w-md mx-auto">
            <span className="text-[10px] font-black text-amber-800 uppercase tracking-widest block">
              AKSES KHUSUS MEMBER VIP
            </span>
            <h2 className="text-2xl sm:text-3xl font-serif font-bold text-stone-900">
              Grafik &amp; Statistik Progres Terkunci
            </h2>
            <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
              Pencatatan otomatis beban angkatan, grafik perkembangan per otot,
              serta rekap durasi latihan mingguan tersedia eksklusif untuk
              anggota Membership VIP aktif.
            </p>
          </div>

          <div className="pt-1 flex justify-center">
            <button
              type="button"
              onClick={handleGoToMembership}
              className="bg-[#0e4d35] hover:bg-[#093624] text-white font-bold text-xs px-7 py-3.5 rounded-2xl shadow-xs transition-all cursor-pointer"
            >
              Upgrade ke Membership VIP →
            </button>
          </div>
        </div>
      </div>
    );
  }

  const metricUnit = chartMetric === "duration" ? "mnt" : "kg";
  const metricLabel =
    chartMetric === "volume"
      ? "Total Volume Harian (kg)"
      : chartMetric === "duration"
        ? "Durasi Latihan Harian (menit)"
        : "Beban Angkatan Tertinggi (kg)";

  const activePoint =
    hoveredPointIdx !== null && chartGeometry.coords[hoveredPointIdx]
      ? chartGeometry.coords[hoveredPointIdx]
      : chartGeometry.coords[chartGeometry.coords.length - 1] || null;

  const weeklyDiff =
    stats.weeklyDurationMinutes - stats.prevWeekDurationMinutes;
  const weeklyComparisonText =
    stats.prevWeekDurationMinutes > 0
      ? weeklyDiff > 0
        ? `+${weeklyDiff} mnt dibanding minggu lalu`
        : weeklyDiff < 0
          ? `${Math.abs(weeklyDiff)} mnt lebih singkat dari minggu lalu`
          : "Sama seperti minggu lalu (Sen–Min)"
      : "Akumulasi minggu ini (Senin – Minggu)";

  const labelStep =
    chartGeometry.coords.length > 9
      ? Math.ceil(chartGeometry.coords.length / 7)
      : 1;

  const renderDesktopLogRow = (item, animDelayMs = 0, animateEntry = false) => {
    const isDailySummary = item.exercise === "Sesi Latihan Harian Selesai";
    const hasWeight = Number(item.weight) > 0;

    return (
      <div
        key={`desk_${item.id}`}
        style={
          animateEntry ? { animationDelay: `${animDelayMs}ms` } : undefined
        }
        className={`grid grid-cols-12 items-center px-3 py-3.5 rounded-2xl hover:bg-stone-50/90 transition-colors text-xs ${
          animateEntry ? "progress-row-reveal" : ""
        }`}
      >
        <div className="col-span-3 pr-3 font-semibold text-stone-700">
          {formatFullIndoDate(item.date)}
        </div>

        <div className="col-span-3 pr-3">
          <span className="font-bold text-stone-900 block">
            {item.exercise}
          </span>
          {isDailySummary && (
            <span className="text-[10px] font-bold text-[#0e4d35]">
              Konfirmasi Sesi Harian
            </span>
          )}
        </div>

        <div className="col-span-2 pr-2">
          <span className="inline-block bg-[#E6F0EC] text-[#0e4d35] text-[10px] font-bold px-2.5 py-1 rounded-full">
            {item.category}
          </span>
        </div>

        <div className="col-span-2 pr-2">
          {hasWeight ? (
            <div>
              <span className="font-extrabold text-stone-900 block">
                {item.weight} kg
              </span>
              <span className="text-[11px] text-stone-500">
                {item.sets} set × {item.reps} reps ·{" "}
                {item.totalVolume.toLocaleString("id-ID")} kg
              </span>
            </div>
          ) : (
            <span className="text-stone-500 font-medium">
              {isDailySummary
                ? "Sesi harian selesai"
                : item.category === "Kardio"
                  ? "Sesi Kardio"
                  : `${item.sets} ronde / mandiri`}
            </span>
          )}
        </div>

        <div className="col-span-1 font-bold text-stone-700">
          {item.duration} mnt
        </div>

        <div className="col-span-1 text-right">
          <button
            type="button"
            disabled={deletingId === item.id}
            onClick={() => setLogToDelete(item)}
            title="Hapus catatan ini"
            className="text-red-500 hover:bg-red-50 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-40"
          >
            {deletingId === item.id ? "..." : "Hapus"}
          </button>
        </div>
      </div>
    );
  };

  const renderMobileLogCard = (item, animDelayMs = 0, animateEntry = false) => {
    const isDailySummary = item.exercise === "Sesi Latihan Harian Selesai";
    const hasWeight = Number(item.weight) > 0;

    return (
      <div
        key={`mob_${item.id}`}
        style={
          animateEntry ? { animationDelay: `${animDelayMs}ms` } : undefined
        }
        className={`bg-[#F9F8F3] border border-stone-200/80 rounded-2xl p-4 space-y-2.5 text-xs ${
          animateEntry ? "progress-row-reveal" : ""
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <span className="text-[11px] font-semibold text-stone-500 block">
              {formatFullIndoDate(item.date)}
            </span>
            <h3 className="text-sm font-extrabold text-stone-900 mt-0.5">
              {item.exercise}
            </h3>
          </div>
          <span className="bg-[#E6F0EC] text-[#0e4d35] text-[10px] font-bold px-2.5 py-1 rounded-full shrink-0">
            {item.category}
          </span>
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-stone-200/70">
          <div className="text-stone-600 font-medium">
            {hasWeight ? (
              <span>
                <strong className="text-stone-900">{item.weight} kg</strong> ·{" "}
                {item.sets}×{item.reps} ({item.duration} mnt)
              </span>
            ) : (
              <span>
                {isDailySummary ? "Sesi harian" : `${item.sets} ronde`} ·{" "}
                <strong className="text-stone-900">{item.duration} mnt</strong>
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={deletingId === item.id}
            onClick={() => setLogToDelete(item)}
            className="text-red-500 hover:bg-red-50 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-40"
          >
            {deletingId === item.id ? "..." : "Hapus"}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6 font-sans text-stone-900 pb-12 max-w-7xl mx-auto">
      <style>{`
        @keyframes progressRowReveal {
          0% {
            opacity: 0;
            transform: translateY(-8px);
          }
          100% {
            opacity: 1;
            transform: translateY(0);
          }
        }
        .progress-row-reveal {
          animation: progressRowReveal 0.28s cubic-bezier(0.22, 1, 0.36, 1) both;
        }
      `}</style>

      {toastMessage && (
        <div className="fixed bottom-5 right-5 z-50 bg-[#0e382b] text-white text-xs font-bold px-4 py-3 rounded-2xl shadow-xl border border-emerald-700/60">
          ✓ {toastMessage}
        </div>
      )}

      {/* HEADER HALAMAN */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <span className="text-[10px] font-black text-[#0e4d35] uppercase tracking-widest block">
            PROGRES &amp; STATISTIK
          </span>
          <h1 className="text-3xl sm:text-4xl font-serif font-bold text-stone-900 tracking-tight">
            Perkembangan{" "}
            <span className="italic font-serif text-[#0e4d35]">latihanmu.</span>
          </h1>
          <p className="text-xs sm:text-sm text-stone-500 max-w-xl">
            Setiap sesi yang selesai di menu Latihan otomatis tercatat di sini
            untuk memantau kenaikan beban, volume angkatan, dan durasi aktifmu.
          </p>
        </div>

        <button
          type="button"
          onClick={handleGoToTraining}
          className="bg-[#0e4d35] hover:bg-[#093624] text-white text-xs font-bold px-5 py-3 rounded-2xl shadow-xs transition-all cursor-pointer self-start sm:self-end shrink-0"
        >
          Mulai Latihan Baru →
        </button>
      </div>

      {/* 3 KARTU KPI RINGKASAN */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-3xl p-5 border border-stone-200/80 shadow-xs space-y-1">
          <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
            TOTAL SESI TERCATAT
          </span>
          <p className="text-2xl sm:text-3xl font-serif font-bold text-stone-900">
            {stats.totalSessions}{" "}
            <span className="text-xs font-sans font-semibold text-stone-500">
              sesi
            </span>
          </p>
          <p className="text-[11px] font-semibold text-[#0e4d35]">
            {stats.monthSessions} sesi pada bulan ini
          </p>
        </div>

        <div className="bg-white rounded-3xl p-5 border border-stone-200/80 shadow-xs space-y-1">
          <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
            HARI AKTIF BERLATIH
          </span>
          <p className="text-2xl sm:text-3xl font-serif font-bold text-stone-900">
            {stats.uniqueDays}{" "}
            <span className="text-xs font-sans font-semibold text-stone-500">
              hari
            </span>
          </p>
          <p className="text-[11px] font-semibold text-[#0e4d35]">
            Tersinkron otomatis lintas perangkat
          </p>
        </div>

        <div className="bg-[#E6F0EC] rounded-3xl p-5 border border-emerald-900/15 space-y-1">
          <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
            DURASI GYM MINGGU INI
          </span>
          <p className="text-2xl sm:text-3xl font-serif font-bold text-stone-900">
            {formatDurationDisplay(stats.weeklyDurationMinutes)}
          </p>
          <p className="text-[11px] font-semibold text-[#0e4d35]">
            {weeklyComparisonText}
          </p>
        </div>
      </div>

      {/* GRAFIK PERKEMBANGAN LATIHAN */}
      <div className="bg-white rounded-3xl p-6 sm:p-7 border border-stone-200/80 shadow-xs space-y-5">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 border-b border-stone-100 pb-4">
          <div>
            <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
              GRAFIK TREN PERFORMA
            </span>
            <h2 className="text-xl font-serif font-bold text-stone-900">
              {metricLabel}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* FILTER RENTANG WAKTU GRAFIK */}
            <div className="inline-flex bg-stone-100 p-1 rounded-2xl border border-stone-200/70">
              {TIMEFRAME_OPTIONS.map((tf) => (
                <button
                  key={tf.id}
                  type="button"
                  onClick={() => {
                    setChartTimeframe(tf.id);
                    setHoveredPointIdx(null);
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    chartTimeframe === tf.id
                      ? "bg-white text-[#0e4d35] shadow-2xs"
                      : "text-stone-500 hover:text-stone-800"
                  }`}
                >
                  {tf.label}
                </button>
              ))}
            </div>

            {/* PILIHAN METRIK GRAFIK */}
            <div className="inline-flex bg-stone-100 p-1 rounded-2xl border border-stone-200/70">
              {[
                { id: "weight", label: "Beban (kg)" },
                { id: "volume", label: "Volume (kg)" },
                { id: "duration", label: "Durasi (mnt)" },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setChartMetric(m.id);
                    setHoveredPointIdx(null);
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    chartMetric === m.id
                      ? "bg-white text-[#0e4d35] shadow-2xs"
                      : "text-stone-500 hover:text-stone-800"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {/* CUSTOM DROPDOWN KATEGORI */}
            <div ref={categoryDropdownRef} className="relative">
              <button
                type="button"
                onClick={() => setIsCategoryDropdownOpen((prev) => !prev)}
                className={`px-4 py-2 rounded-2xl text-xs font-bold transition-all cursor-pointer shrink-0 flex items-center justify-between gap-2.5 border ${
                  selectedCategory !== "Semua Kategori"
                    ? "bg-[#0e4d35] text-white border-[#0e4d35] shadow-xs"
                    : "bg-stone-50 hover:bg-stone-100 text-stone-800 border-stone-200"
                }`}
              >
                <span>{selectedCategory}</span>
                <span
                  className={`text-[10px] transition-transform duration-150 ${
                    isCategoryDropdownOpen ? "rotate-180" : ""
                  }`}
                >
                  ▼
                </span>
              </button>

              {isCategoryDropdownOpen && (
                <div className="absolute right-0 mt-1.5 w-60 bg-white border border-stone-200 rounded-2xl shadow-xl p-1.5 space-y-1 z-30 max-h-72 overflow-y-auto">
                  {PROGRESS_CATEGORIES.map((cat) => {
                    const isActive = selectedCategory === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => handleSelectCategory(cat)}
                        className={`w-full px-3.5 py-2.5 rounded-xl text-left flex items-center justify-between transition-colors cursor-pointer ${
                          isActive
                            ? "bg-[#0e4d35] text-white"
                            : "text-stone-700 hover:bg-stone-100"
                        }`}
                      >
                        <span className="text-xs font-bold">{cat}</span>
                        {isActive && (
                          <span className="text-xs font-bold">✓</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* PANEL INFO TITIK AKTIF */}
        {activePoint && (
          <div className="bg-[#EEF4F0] border border-emerald-900/10 rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div>
              <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-wider block">
                SOROTAN SESI ({formatFullIndoDate(activePoint.date)})
              </span>
              <span className="font-bold text-stone-900">
                {activePoint.exercises.join(", ") || "Sesi Latihan"}
              </span>
            </div>
            <div className="flex items-center gap-4 shrink-0">
              <div>
                <span className="text-[10px] text-stone-500 block">
                  Nilai Grafik
                </span>
                <span className="font-serif font-bold text-base text-[#0e4d35]">
                  {activePoint.value.toLocaleString("id-ID")} {metricUnit}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-stone-500 block">Durasi</span>
                <span className="font-bold text-stone-800">
                  {activePoint.totalDuration} mnt
                </span>
              </div>
            </div>
          </div>
        )}

        {/* AREA SVG CHART */}
        {isLoading && logs.length === 0 ? (
          <div className="py-16 text-center text-xs font-bold text-stone-400">
            Memuat grafik progres latihan...
          </div>
        ) : chartGeometry.coords.length === 0 ? (
          <div className="bg-stone-50 border border-stone-200/70 rounded-3xl py-12 px-6 text-center space-y-2">
            <p className="text-sm font-bold text-stone-700">
              Belum ada data untuk filter &quot;{selectedCategory}&quot;
            </p>
            <p className="text-xs text-stone-400 max-w-md mx-auto">
              Selesaikan latihan di halaman Latihan atau ubah filter kategori
              dan rentang waktu untuk melihat grafik perkembangan.
            </p>
          </div>
        ) : (
          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${chartGeometry.width} ${chartGeometry.height}`}
              className="w-full h-56 min-w-[480px] select-none"
            >
              <defs>
                <linearGradient
                  id="gymProgressArea"
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop offset="0%" stopColor="#0e4d35" stopOpacity="0.24" />
                  <stop offset="100%" stopColor="#0e4d35" stopOpacity="0.01" />
                </linearGradient>
              </defs>

              {[0, 0.25, 0.5, 0.75, 1].map((step) => {
                const innerH =
                  chartGeometry.height -
                  chartGeometry.padTop -
                  chartGeometry.padBottom;
                const y = chartGeometry.padTop + innerH * (1 - step);
                const labelVal = Math.round(chartGeometry.maxVal * step);
                return (
                  <g key={step}>
                    <line
                      x1={chartGeometry.padLeft}
                      y1={y}
                      x2={chartGeometry.width - chartGeometry.padRight}
                      y2={y}
                      stroke="#e7e5e4"
                      strokeDasharray="4 4"
                      strokeWidth="1"
                    />
                    <text
                      x={chartGeometry.padLeft - 8}
                      y={y + 3.5}
                      textAnchor="end"
                      className="fill-stone-400 text-[10px] font-semibold"
                    >
                      {labelVal}
                    </text>
                  </g>
                );
              })}

              {chartGeometry.areaPath && (
                <path d={chartGeometry.areaPath} fill="url(#gymProgressArea)" />
              )}
              {chartGeometry.coords.length > 1 && (
                <path
                  d={chartGeometry.linePath}
                  fill="none"
                  stroke="#0e4d35"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}

              {chartGeometry.coords.map((pt, idx) => {
                const isSelected =
                  hoveredPointIdx !== null
                    ? hoveredPointIdx === idx
                    : idx === chartGeometry.coords.length - 1;
                const showDateLabel =
                  idx === 0 ||
                  idx === chartGeometry.coords.length - 1 ||
                  isSelected ||
                  idx % labelStep === 0;

                return (
                  <g
                    key={pt.date}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredPointIdx(idx)}
                    onClick={() => setHoveredPointIdx(idx)}
                  >
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={isSelected ? 7 : 5}
                      fill={isSelected ? "#0e4d35" : "#ffffff"}
                      stroke="#0e4d35"
                      strokeWidth="2.5"
                    />
                    <text
                      x={pt.x}
                      y={pt.y - 11}
                      textAnchor="middle"
                      className={`text-[10px] font-bold ${
                        isSelected ? "fill-[#0e4d35]" : "fill-stone-500"
                      }`}
                    >
                      {pt.value}
                    </text>
                    {showDateLabel && (
                      <text
                        x={pt.x}
                        y={chartGeometry.height - 10}
                        textAnchor="middle"
                        className="fill-stone-500 text-[10px] font-semibold"
                      >
                        {formatShortIndoDate(pt.date)}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        )}
      </div>

      {/* RIWAYAT & RINCIAN SESI (AWAL 5 BARIS + ANIMASI HALUS) */}
      <div className="bg-white rounded-3xl p-6 sm:p-7 border border-stone-200/80 shadow-xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-100 pb-4">
          <div>
            <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
              LOG LATIHAN TERCATAT
            </span>
            <h2 className="text-xl font-serif font-bold text-stone-900">
              Riwayat &amp; rincian sesi ({categoryFilteredLogs.length})
            </h2>
          </div>

          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setIsLogsExpanded(false);
            }}
            placeholder="Cari awalan alat atau kategori..."
            className="w-full sm:w-64 bg-stone-50 border border-stone-200 rounded-2xl px-4 py-2 text-xs text-stone-800 placeholder-stone-400 focus:outline-none focus:border-[#0e4d35] focus:bg-white"
          />
        </div>

        {categoryFilteredLogs.length === 0 ? (
          <div className="text-center py-10 space-y-2">
            <p className="text-sm font-bold text-stone-700">
              Belum ada catatan latihan yang cocok
            </p>
            <p className="text-xs text-stone-400">
              Gunakan alat di halaman Latihan lalu klik &quot;Simpan &amp;
              Selesai Latihan&quot; untuk menambahkan progres otomatis.
            </p>
          </div>
        ) : (
          <>
            {/* TAMPILAN DESKTOP (TABLE GRID RAPI) */}
            <div className="hidden md:block">
              <div className="grid grid-cols-12 px-3 pb-3 border-b border-stone-200/80 text-[10px] font-black text-stone-400 uppercase tracking-wider">
                <div className="col-span-3 pr-3">TANGGAL</div>
                <div className="col-span-3 pr-3">ALAT / GERAKAN</div>
                <div className="col-span-2 pr-2">KATEGORI</div>
                <div className="col-span-2 pr-2">BEBAN / RINCIAN</div>
                <div className="col-span-1">DURASI</div>
                <div className="col-span-1 text-right">AKSI</div>
              </div>

              <div className="divide-y divide-stone-100">
                {initialLogs.map((item) => renderDesktopLogRow(item))}
              </div>

              {hasMoreLogs && (
                <div
                  className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${
                    isLogsExpanded
                      ? "grid-rows-[1fr] opacity-100"
                      : "grid-rows-[0fr] opacity-0 pointer-events-none"
                  }`}
                >
                  <div className="overflow-hidden divide-y divide-stone-100 border-t border-stone-100">
                    {extraLogs.map((item, idx) =>
                      renderDesktopLogRow(
                        item,
                        Math.min(idx * 35, 220),
                        isLogsExpanded,
                      ),
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* TAMPILAN HP / MOBILE (KARTU VERTIKAL BERSIH) */}
            <div className="md:hidden space-y-2.5">
              {initialLogs.map((item) => renderMobileLogCard(item))}

              {hasMoreLogs && (
                <div
                  className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${
                    isLogsExpanded
                      ? "grid-rows-[1fr] opacity-100"
                      : "grid-rows-[0fr] opacity-0 pointer-events-none"
                  }`}
                >
                  <div className="overflow-hidden space-y-2.5 pt-0.5">
                    {extraLogs.map((item, idx) =>
                      renderMobileLogCard(
                        item,
                        Math.min(idx * 35, 220),
                        isLogsExpanded,
                      ),
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* FOOTER & TOMBOL EKSPANSI BERANIMASI */}
            {hasMoreLogs && (
              <div className="border-t border-stone-100 pt-4 flex flex-col sm:flex-row items-center justify-between gap-3">
                <span className="text-[11px] font-medium text-stone-400">
                  Menampilkan {displayedCount} dari{" "}
                  {categoryFilteredLogs.length} sesi tercatat
                </span>

                <button
                  type="button"
                  onClick={handleToggleLogsExpand}
                  className={`group inline-flex items-center gap-2 bg-stone-50 hover:bg-[#E6F0EC] text-stone-700 hover:text-[#0e4d35] border border-stone-200/90 hover:border-emerald-300 px-4 py-2 rounded-full text-xs font-bold transition-all duration-200 ease-out hover:-translate-y-0.5 hover:shadow-xs active:scale-95 cursor-pointer ${
                    isToggleAnimating
                      ? "ring-2 ring-[#0e4d35]/25 scale-[0.98]"
                      : ""
                  }`}
                >
                  <span>
                    {isLogsExpanded
                      ? `Tampilkan lebih sedikit (${INITIAL_VISIBLE_LOGS} terbaru)`
                      : `Tampilkan semua (${extraLogs.length} lainnya)`}
                  </span>
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 20 20"
                    fill="currentColor"
                    className={`w-4 h-4 transition-transform duration-300 ease-out ${
                      isLogsExpanded
                        ? "rotate-180"
                        : "group-hover:translate-y-0.5"
                    }`}
                  >
                    <path
                      fillRule="evenodd"
                      d="M5.22 8.22a.75.75 0 0 1 1.06 0L10 11.94l3.72-3.72a.75.75 0 1 1 1.06 1.06l-4.25 4.25a.75.75 0 0 1-1.06 0L5.22 9.28a.75.75 0 0 1 0-1.06Z"
                      clipRule="evenodd"
                    />
                  </svg>
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* MODAL KONFIRMASI HAPUS CATATAN LATIHAN */}
      {logToDelete && (
        <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 space-y-4 shadow-2xl border border-stone-100">
            <div className="space-y-1.5">
              <span className="text-[10px] font-black text-red-600 uppercase tracking-widest block">
                KONFIRMASI HAPUS
              </span>
              <h3 className="text-lg font-serif font-bold text-stone-900">
                Hapus catatan latihan ini?
              </h3>
              <p className="text-xs text-stone-500 leading-relaxed">
                Catatan{" "}
                <strong className="text-stone-800">
                  {logToDelete.exercise}
                </strong>{" "}
                pada{" "}
                <strong className="text-stone-800">
                  {formatFullIndoDate(logToDelete.date)}
                </strong>{" "}
                akan dihapus permanen dari riwayat progresmu.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                disabled={Boolean(deletingId)}
                onClick={() => setLogToDelete(null)}
                className="px-4 py-2.5 rounded-2xl text-xs font-bold text-stone-600 bg-stone-100 hover:bg-stone-200 transition-colors cursor-pointer disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={Boolean(deletingId)}
                onClick={handleConfirmDeleteLog}
                className="px-5 py-2.5 rounded-2xl text-xs font-bold text-white bg-red-600 hover:bg-red-700 transition-colors cursor-pointer disabled:opacity-50"
              >
                {deletingId ? "Menghapus..." : "Ya, Hapus"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
