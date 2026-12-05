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

const INITIAL_VISIBLE_LOGS = 10;

const getLocalDateKey = (dateObj = new Date()) => {
  const year = dateObj.getFullYear();
  const month = String(dateObj.getMonth() + 1).padStart(2, "0");
  const day = String(dateObj.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const formatShortIndoDate = (dateStr) => {
  if (!dateStr) return "-";
  const parts = dateStr.split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return dateStr;
  const [y, m, d] = parts;
  const dateObj = new Date(y, m - 1, d);
  return dateObj.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
  });
};

const formatFullIndoDate = (dateStr) => {
  if (!dateStr) return "-";
  const parts = dateStr.split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return dateStr;
  const [y, m, d] = parts;
  const dateObj = new Date(y, m - 1, d);
  return dateObj.toLocaleDateString("id-ID", {
    weekday: "short",
    day: "numeric",
    month: "short",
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

const mapRowToProgressLog = (row) => ({
  id: row.id,
  date: row.workout_date || getLocalDateKey(),
  category: row.category || "Dada (Chest)",
  exercise: row.exercise || "Sesi Latihan",
  weight: Number(row.weight) || 0,
  sets: Number(row.sets) || 1,
  reps: Number(row.reps) || 1,
  totalVolume: Number(row.total_volume) || 0,
  duration: Number(row.duration_minutes) || 0,
});

export default function Progress({
  userId = "",
  accountKey = "guest",
  setActiveMenu,
}) {
  const [authUserId, setAuthUserId] = useState(userId || null);
  const [logs, setLogs] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [deletingId, setDeletingId] = useState(null);

  const [selectedCategory, setSelectedCategory] = useState("Semua Kategori");
  const [isCategoryDropdownOpen, setIsCategoryDropdownOpen] = useState(false);
  const [chartMetric, setChartMetric] = useState("weight"); // "weight" | "volume" | "duration"
  const [searchQuery, setSearchQuery] = useState("");
  const [hoveredPointIdx, setHoveredPointIdx] = useState(null);
  const [isLogsExpanded, setIsLogsExpanded] = useState(false);

  const categoryDropdownRef = useRef(null);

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
    if (userId) {
      setAuthUserId(userId);
    }
  }, [userId]);

  const storageKey = (
    authUserId ||
    userId ||
    accountKey ||
    "guest"
  ).toLowerCase();

  const persistLocalLogs = useCallback(
    (nextLogs) => {
      const serialized = JSON.stringify(nextLogs);
      try {
        localStorage.setItem(`gym_progress_logs_${storageKey}`, serialized);
        const fallbackKey = (accountKey || "guest").toLowerCase();
        if (fallbackKey !== storageKey) {
          localStorage.setItem(`gym_progress_logs_${fallbackKey}`, serialized);
        }
      } catch {
        // Abaikan jika penyimpanan penuh
      }
    },
    [storageKey, accountKey],
  );

  const readLocalLogs = useCallback(() => {
    const primary = safeParseJson(
      localStorage.getItem(`gym_progress_logs_${storageKey}`),
      null,
    );
    if (Array.isArray(primary)) return primary;

    const fallbackKey = (accountKey || "guest").toLowerCase();
    const fallback = safeParseJson(
      localStorage.getItem(`gym_progress_logs_${fallbackKey}`),
      [],
    );
    return Array.isArray(fallback) ? fallback : [];
  }, [storageKey, accountKey]);

  const syncProgressLogs = useCallback(async () => {
    setIsLoading(true);
    const cached = readLocalLogs();
    if (cached.length > 0) {
      setLogs(cached);
    }

    try {
      let activeUid = userId || authUserId;
      if (!activeUid) {
        const {
          data: { user },
        } = await supabase.auth.getUser();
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

        if (!error && Array.isArray(data)) {
          const mapped = data.map(mapRowToProgressLog);
          setLogs(mapped);
          persistLocalLogs(mapped);
          setIsLoading(false);
          return;
        }
      }
    } catch (err) {
      console.error("Gagal menyinkronkan progres latihan:", err);
    } finally {
      setIsLoading(false);
    }
  }, [userId, authUserId, readLocalLogs, persistLocalLogs]);

  useEffect(() => {
    syncProgressLogs();

    const handleRealtimeRefresh = () => {
      syncProgressLogs();
    };

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "TOKEN_REFRESHED") return;
      if (event === "SIGNED_OUT" || !session?.user?.id) {
        setAuthUserId(null);
        setLogs([]);
        return;
      }
      setAuthUserId(session.user.id);
      syncProgressLogs();
    });

    window.addEventListener("gym_workout_completed", handleRealtimeRefresh);
    window.addEventListener("gym_home_sync", handleRealtimeRefresh);
    window.addEventListener("storage", handleRealtimeRefresh);
    window.addEventListener("focus", handleRealtimeRefresh);

    return () => {
      subscription?.unsubscribe();
      window.removeEventListener(
        "gym_workout_completed",
        handleRealtimeRefresh,
      );
      window.removeEventListener("gym_home_sync", handleRealtimeRefresh);
      window.removeEventListener("storage", handleRealtimeRefresh);
      window.removeEventListener("focus", handleRealtimeRefresh);
    };
  }, [syncProgressLogs]);

  // Otomatis sesuaikan metrik grafik jika kategori non-beban dipilih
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

  // Hapus satu catatan progres dari Supabase & cache lokal
  const handleDeleteLog = async (logId) => {
    if (!logId || deletingId === logId) return;
    if (!confirm("Hapus catatan progres latihan ini?")) return;

    setDeletingId(logId);
    try {
      const activeUid = authUserId || userId;
      if (activeUid) {
        await supabase
          .from("workout_progress_logs")
          .delete()
          .eq("id", logId)
          .eq("user_id", activeUid);
      }

      const updated = logs.filter((item) => item.id !== logId);
      setLogs(updated);
      persistLocalLogs(updated);
    } catch (err) {
      console.error("Gagal menghapus log progres:", err);
    } finally {
      setDeletingId(null);
    }
  };

  // ==================== KALKULASI KPI RINGKASAN ====================
  const stats = useMemo(() => {
    const todayStr = getLocalDateKey();
    const currentMonthPrefix = todayStr.slice(0, 7);

    const totalSessions = logs.length;
    const monthSessions = logs.filter((l) =>
      String(l.date || "").startsWith(currentMonthPrefix),
    ).length;

    const uniqueDays = new Set(logs.map((l) => l.date).filter(Boolean)).size;

    return {
      totalSessions,
      monthSessions,
      uniqueDays,
    };
  }, [logs]);

  // ==================== FILTER LOG & DATA GRAFIK ====================
  const categoryFilteredLogs = useMemo(() => {
    return logs.filter((item) => {
      const matchesCat =
        selectedCategory === "Semua Kategori" ||
        item.category === selectedCategory;
      const matchesQuery =
        !searchQuery.trim() ||
        item.exercise.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.category.toLowerCase().includes(searchQuery.toLowerCase());
      return matchesCat && matchesQuery;
    });
  }, [logs, selectedCategory, searchQuery]);

  const hasMoreLogs = categoryFilteredLogs.length > INITIAL_VISIBLE_LOGS;
  const visibleLogs = isLogsExpanded
    ? categoryFilteredLogs
    : categoryFilteredLogs.slice(0, INITIAL_VISIBLE_LOGS);

  // Titik grafik dikelompokkan per tanggal (maksimal 12 tanggal terakhir, urut kronologis)
  const chartPoints = useMemo(() => {
    const sourceLogs =
      selectedCategory === "Semua Kategori"
        ? logs
        : logs.filter((l) => l.category === selectedCategory);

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

    const sortedChronological = Array.from(byDateMap.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-12);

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
  }, [logs, selectedCategory, chartMetric]);

  const chartGeometry = useMemo(() => {
    const width = 680;
    const height = 220;
    const padLeft = 44;
    const padRight = 22;
    const padTop = 22;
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

  return (
    <div className="space-y-6 font-sans text-stone-900 pb-12 max-w-7xl mx-auto">
      {/* HEADER HALAMAN */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <span className="text-[10px] font-black text-[#047857] uppercase tracking-widest block">
            PROGRES &amp; STATISTIK
          </span>
          <h1 className="text-3xl sm:text-4xl font-serif font-bold text-stone-900 tracking-tight">
            Perkembangan{" "}
            <span className="italic font-serif text-[#047857]">latihanmu.</span>
          </h1>
          <p className="text-xs sm:text-sm text-stone-500 max-w-xl">
            Setiap sesi yang selesai di menu Latihan otomatis tercatat di sini
            untuk memantau kenaikan beban, volume angkatan, dan durasi aktifmu.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setActiveMenu && setActiveMenu("Training")}
          className="bg-[#047857] hover:bg-[#065f46] text-white text-xs font-bold px-5 py-3 rounded-2xl shadow-xs transition-all cursor-pointer self-start sm:self-end shrink-0"
        >
          Mulai Latihan Baru ➔
        </button>
      </div>

      {/* 2 KARTU KPI RINGKASAN */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
          <p className="text-[11px] font-semibold text-[#047857]">
            {stats.monthSessions} sesi pada bulan ini
          </p>
        </div>

        <div className="bg-[#E3F2ED]/80 rounded-3xl p-5 border border-emerald-200/80 space-y-1">
          <span className="text-[10px] font-bold text-[#047857] uppercase tracking-widest block">
            HARI AKTIF BERLATIH
          </span>
          <p className="text-2xl sm:text-3xl font-serif font-bold text-stone-900">
            {stats.uniqueDays}{" "}
            <span className="text-xs font-sans font-semibold text-stone-600">
              hari
            </span>
          </p>
          <p className="text-[11px] font-semibold text-[#047857]">
            Tersinkron otomatis lintas perangkat
          </p>
        </div>
      </div>

      {/* GRAFIK PERKEMBANGAN LATIHAN */}
      <div className="bg-white rounded-3xl p-6 sm:p-7 border border-stone-200/80 shadow-xs space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-stone-100 pb-4">
          <div>
            <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
              GRAFIK TREN PERFORMA
            </span>
            <h2 className="text-xl font-serif font-bold text-stone-900">
              {metricLabel}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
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
                      ? "bg-white text-[#047857] shadow-2xs"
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
                    ? "bg-[#047857] text-white border-[#047857] shadow-xs"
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
                            ? "bg-[#047857] text-white"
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
              <span className="text-[10px] font-bold text-[#047857] uppercase tracking-wider block">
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
                <span className="font-serif font-bold text-base text-[#047857]">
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
              Belum ada data untuk kategori &quot;{selectedCategory}&quot;
            </p>
            <p className="text-xs text-stone-400 max-w-md mx-auto">
              Selesaikan latihan di halaman Latihan atau pilih kategori lain
              untuk melihat grafik perkembangan.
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
                  <stop offset="0%" stopColor="#047857" stopOpacity="0.24" />
                  <stop offset="100%" stopColor="#047857" stopOpacity="0.01" />
                </linearGradient>
              </defs>

              {/* GARIS GRID HORIZONTAL */}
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

              {/* AREA GRADIENT & GARIS UTAMA */}
              {chartGeometry.areaPath && (
                <path d={chartGeometry.areaPath} fill="url(#gymProgressArea)" />
              )}
              {chartGeometry.coords.length > 1 && (
                <path
                  d={chartGeometry.linePath}
                  fill="none"
                  stroke="#047857"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}

              {/* TITIK DATA & LABEL TANGGAL */}
              {chartGeometry.coords.map((pt, idx) => {
                const isSelected =
                  hoveredPointIdx !== null
                    ? hoveredPointIdx === idx
                    : idx === chartGeometry.coords.length - 1;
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
                      fill={isSelected ? "#047857" : "#ffffff"}
                      stroke="#047857"
                      strokeWidth="2.5"
                    />
                    <text
                      x={pt.x}
                      y={pt.y - 11}
                      textAnchor="middle"
                      className={`text-[10px] font-bold ${
                        isSelected ? "fill-[#047857]" : "fill-stone-500"
                      }`}
                    >
                      {pt.value}
                    </text>
                    <text
                      x={pt.x}
                      y={chartGeometry.height - 10}
                      textAnchor="middle"
                      className="fill-stone-500 text-[10px] font-semibold"
                    >
                      {formatShortIndoDate(pt.date)}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        )}
      </div>

      {/* TABEL RINCIAN LOG LATIHAN */}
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
            placeholder="Cari nama alat atau kategori..."
            className="w-full sm:w-64 bg-stone-50 border border-stone-200 rounded-2xl px-4 py-2 text-xs text-stone-800 placeholder-stone-400 focus:outline-none focus:border-[#047857] focus:bg-white"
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
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-stone-200/80 text-[10px] font-black text-stone-400 uppercase tracking-wider">
                    <th className="py-3 pr-4">TANGGAL</th>
                    <th className="py-3 px-4">ALAT / GERAKAN</th>
                    <th className="py-3 px-4">KATEGORI</th>
                    <th className="py-3 px-4">BEBAN / RINCIAN</th>
                    <th className="py-3 px-4">DURASI</th>
                    <th className="py-3 pl-4 text-right">AKSI</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 text-xs">
                  {visibleLogs.map((item) => {
                    const isDailySummary =
                      item.exercise === "Sesi Latihan Harian Selesai";
                    const hasWeight = Number(item.weight) > 0;

                    return (
                      <tr
                        key={item.id}
                        className="hover:bg-stone-50/80 transition-colors"
                      >
                        <td className="py-3.5 pr-4 font-semibold text-stone-700 whitespace-nowrap">
                          {formatFullIndoDate(item.date)}
                        </td>
                        <td className="py-3.5 px-4">
                          <span className="font-bold text-stone-900 block">
                            {item.exercise}
                          </span>
                          {isDailySummary && (
                            <span className="text-[10px] font-bold text-[#047857]">
                              Konfirmasi Sesi Harian
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span className="bg-[#E3F2ED] text-[#047857] text-[10px] font-bold px-2.5 py-1 rounded-full">
                            {item.category}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          {hasWeight ? (
                            <div>
                              <span className="font-extrabold text-stone-900">
                                {item.weight} kg
                              </span>
                              <span className="text-stone-500 ml-1.5">
                                ({item.sets} set × {item.reps} reps ·{" "}
                                {item.totalVolume.toLocaleString("id-ID")} kg)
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
                        </td>
                        <td className="py-3.5 px-4 font-bold text-stone-700 whitespace-nowrap">
                          {item.duration} mnt
                        </td>
                        <td className="py-3.5 pl-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            disabled={deletingId === item.id}
                            onClick={() => handleDeleteLog(item.id)}
                            title="Hapus catatan ini"
                            className="text-red-500 hover:bg-red-50 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-40"
                          >
                            {deletingId === item.id ? "..." : "Hapus"}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {hasMoreLogs && (
              <div className="border-t border-stone-100 pt-4 flex flex-col sm:flex-row items-center justify-between gap-3">
                <span className="text-[11px] font-medium text-stone-400">
                  Menampilkan {visibleLogs.length} dari{" "}
                  {categoryFilteredLogs.length} sesi tercatat
                </span>

                <button
                  type="button"
                  onClick={() => setIsLogsExpanded((prev) => !prev)}
                  className="inline-flex items-center gap-2 bg-stone-50 hover:bg-[#E3F2ED] text-stone-700 hover:text-[#047857] border border-stone-200/90 hover:border-emerald-200 px-4 py-2 rounded-2xl text-xs font-bold transition-all cursor-pointer"
                >
                  <span>
                    {isLogsExpanded
                      ? "Tampilkan lebih sedikit (10 terbaru)"
                      : `Tampilkan semua (${categoryFilteredLogs.length - INITIAL_VISIBLE_LOGS} lainnya)`}
                  </span>
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 20 20"
                    fill="currentColor"
                    className={`w-4 h-4 transition-transform duration-200 ${
                      isLogsExpanded ? "rotate-180" : ""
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
    </div>
  );
}
