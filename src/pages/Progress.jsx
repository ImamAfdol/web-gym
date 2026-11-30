import React, {
  useState,
  useEffect,
  useMemo,
  useRef,
  useCallback,
} from "react";
import { supabase } from "../lib/supabaseClient";

const WORKOUT_CATEGORIES = [
  "Semua Jenis",
  "Dada (Chest)",
  "Punggung (Back)",
  "Kaki (Legs)",
  "Bahu (Shoulders)",
  "Lengan (Arms)",
  "Core & Perut",
  "Kardio",
  "Non-Beban / Bodyweight",
];

const TIMEFRAME_OPTIONS = [
  { id: "daily", label: "Harian (7 Hari)" },
  { id: "monthly", label: "Bulanan" },
  { id: "yearly", label: "Tahunan" },
];

const NON_WEIGHT_CATEGORIES = [
  "Kardio",
  "Core & Perut",
  "Non-Beban / Bodyweight",
];

const MONTH_SHORT_ID = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

const getLocalDateKey = (dateObj = new Date()) => {
  const year = dateObj.getFullYear();
  const month = String(dateObj.getMonth() + 1).padStart(2, "0");
  const day = String(dateObj.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const formatIndoShortDate = (dateStr) => {
  if (!dateStr) return "-";
  const cleanDate = String(dateStr).split("T")[0];
  const parts = cleanDate.split("-").map(Number);

  const dateObj =
    parts.length === 3
      ? new Date(parts[0], parts[1] - 1, parts[2])
      : new Date(dateStr);

  if (Number.isNaN(dateObj.getTime())) return dateStr;

  return dateObj.toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

const mapHistoryItemToProgress = (item) => {
  const titleLower = (item.title || "").toLowerCase();
  let category = item.progressCategory || "Dada (Chest)";

  if (!item.progressCategory) {
    if (item.sessionMode === "cardio" || item.category === "Cardio") {
      category = "Kardio";
    } else if (item.sessionMode === "other") {
      category = "Non-Beban / Bodyweight";
    } else if (item.category === "Core" || titleLower.includes("twister")) {
      category = "Core & Perut";
    } else if (item.category === "Chest") {
      category = "Dada (Chest)";
    } else if (item.category === "Back") {
      category = "Punggung (Back)";
    } else if (item.category === "Shoulders") {
      category = "Bahu (Shoulders)";
    } else if (item.category === "Arms") {
      category = "Lengan (Arms)";
    } else if (item.category === "Legs" || item.category === "Lower Body") {
      category = "Kaki (Legs)";
    } else if (titleLower.includes("pulldown") || titleLower.includes("row")) {
      category = "Punggung (Back)";
    } else if (titleLower.includes("single cable")) {
      category = "Bahu (Shoulders)";
    } else if (titleLower.includes("dumbbell")) {
      category = "Lengan (Arms)";
    }
  }

  let durationMins = Number(item.durationMinutes) || 0;
  if (!durationMins && typeof item.duration === "string") {
    const [m, s] = item.duration.split(":").map(Number);
    const totalSecs = (m || 0) * 60 + (s || 0);
    durationMins = Math.max(1, Math.round(totalSecs / 60));
  }

  return {
    id: String(item.id || `${item.isoDate || getLocalDateKey()}-${item.title}`),
    date: item.isoDate || getLocalDateKey(),
    category,
    exercise: item.title || "Latihan",
    weight: Number(item.bestWeight) || 0,
    sets: Number(item.totalSets) || 1,
    reps: Number(item.bestReps) || 1,
    totalVolume: Number(item.totalVolume) || 0,
    duration: durationMins || 1,
  };
};

const mapRowToProgress = (row) => ({
  id: row.id,
  date: String(row.workout_date).split("T")[0],
  category: row.category,
  exercise: row.exercise,
  weight: Number(row.weight) || 0,
  sets: Number(row.sets) || 1,
  reps: Number(row.reps) || 1,
  totalVolume: Number(row.total_volume) || 0,
  duration: Number(row.duration_minutes) || 0,
});

const readLocalBackupLogs = (storageKey, historyStorageKey) => {
  const collected = [];
  const seenIds = new Set();

  const keysToCheck = [
    storageKey,
    historyStorageKey,
    "gym_progress_logs_guest",
    "gym_workout_history_guest",
  ];

  keysToCheck.forEach((key) => {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return;

      parsed.forEach((entry) => {
        const normalized = entry.exercise
          ? {
              id: String(entry.id || `${entry.date}-${entry.exercise}`),
              date: entry.date || getLocalDateKey(),
              category: entry.category || "Dada (Chest)",
              exercise: entry.exercise || "Latihan",
              weight: Number(entry.weight) || 0,
              sets: Number(entry.sets) || 1,
              reps: Number(entry.reps) || 1,
              totalVolume: Number(entry.totalVolume) || 0,
              duration: Number(entry.duration) || 1,
            }
          : mapHistoryItemToProgress(entry);

        if (!seenIds.has(normalized.id)) {
          seenIds.add(normalized.id);
          collected.push(normalized);
        }
      });
    } catch {
      // Abaikan JSON lokal yang rusak
    }
  });

  return collected;
};

export default function Progress({ accountKey = "guest", setActiveMenu }) {
  const storageKey = `gym_progress_logs_${accountKey}`;
  const historyStorageKey = `gym_workout_history_${accountKey}`;

  const [logs, setLogs] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [syncStatus, setSyncStatus] = useState("checking"); // "synced" | "local" | "checking"
  const [timeframe, setTimeframe] = useState("daily");
  const [selectedCategory, setSelectedCategory] = useState("Semua Jenis");

  const [isCategoryDropdownOpen, setIsCategoryDropdownOpen] = useState(false);
  const [isTimeframeDropdownOpen, setIsTimeframeDropdownOpen] = useState(false);
  const categoryDropdownRef = useRef(null);
  const timeframeDropdownRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (
        categoryDropdownRef.current &&
        !categoryDropdownRef.current.contains(event.target)
      ) {
        setIsCategoryDropdownOpen(false);
      }
      if (
        timeframeDropdownRef.current &&
        !timeframeDropdownRef.current.contains(event.target)
      ) {
        setIsTimeframeDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const isNonWeightCategory = NON_WEIGHT_CATEGORIES.includes(selectedCategory);

  const loadLogs = useCallback(async () => {
    setIsLoading(true);
    const localBackup = readLocalBackupLogs(storageKey, historyStorageKey);

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user) {
        const { data, error } = await supabase
          .from("workout_progress_logs")
          .select("*")
          .eq("user_id", user.id)
          .order("workout_date", { ascending: false })
          .order("created_at", { ascending: false });

        if (!error && Array.isArray(data)) {
          if (data.length === 0 && localBackup.length > 0) {
            const rowsToMigrate = localBackup.map((item) => ({
              user_id: user.id,
              workout_date: item.date,
              category: item.category,
              exercise: item.exercise,
              weight: item.weight,
              sets: item.sets,
              reps: item.reps,
              total_volume: item.totalVolume,
              duration_minutes: item.duration,
              client_ref_id: String(item.id),
            }));

            const { data: migratedData, error: migrateError } = await supabase
              .from("workout_progress_logs")
              .upsert(rowsToMigrate, {
                onConflict: "user_id,client_ref_id",
                ignoreDuplicates: true,
              })
              .select("*");

            if (!migrateError && Array.isArray(migratedData)) {
              const mappedMigrated = migratedData.map(mapRowToProgress);
              setLogs(mappedMigrated);
              localStorage.setItem(storageKey, JSON.stringify(mappedMigrated));
              localStorage.removeItem("gym_progress_logs_guest");
              localStorage.removeItem("gym_workout_history_guest");
              setSyncStatus("synced");
              setIsLoading(false);
              return;
            }
          }

          const dbMapped = data.map(mapRowToProgress);
          setLogs(dbMapped);
          localStorage.setItem(storageKey, JSON.stringify(dbMapped));
          setSyncStatus("synced");
          setIsLoading(false);
          return;
        }
      }
    } catch (err) {
      console.error("Gagal memuat progres dari Supabase:", err);
    }

    setLogs(localBackup);
    setSyncStatus("local");
    setIsLoading(false);
  }, [storageKey, historyStorageKey]);

  useEffect(() => {
    loadLogs();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(() => {
      loadLogs();
    });

    return () => {
      subscription?.unsubscribe();
    };
  }, [loadLogs]);

  const filteredByCategory = useMemo(() => {
    if (selectedCategory === "Semua Jenis") return logs;
    return logs.filter((item) => item.category === selectedCategory);
  }, [logs, selectedCategory]);

  const chartData = useMemo(() => {
    const now = new Date();

    if (timeframe === "daily") {
      const buckets = [];
      for (let i = 6; i >= 0; i--) {
        const d = new Date(now);
        d.setDate(now.getDate() - i);
        const key = getLocalDateKey(d);
        const label = d.toLocaleDateString("id-ID", {
          day: "2-digit",
          month: "short",
        });
        const dayLogs = filteredByCategory.filter((item) => item.date === key);
        const maxLoad = dayLogs.reduce(
          (max, item) => Math.max(max, Number(item.weight) || 0),
          0,
        );
        const totalDuration = dayLogs.reduce(
          (sum, item) => sum + (Number(item.duration) || 0),
          0,
        );

        buckets.push({
          key,
          label,
          fullLabel: d.toLocaleDateString("id-ID", {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric",
          }),
          weight: maxLoad,
          duration: totalDuration,
        });
      }
      return buckets;
    }

    if (timeframe === "monthly") {
      const currentYear = now.getFullYear();
      return MONTH_SHORT_ID.map((monthName, idx) => {
        const prefix = `${currentYear}-${String(idx + 1).padStart(2, "0")}`;
        const monthLogs = filteredByCategory.filter((item) =>
          item.date.startsWith(prefix),
        );
        const maxLoad = monthLogs.reduce(
          (max, item) => Math.max(max, Number(item.weight) || 0),
          0,
        );
        const totalDuration = monthLogs.reduce(
          (sum, item) => sum + (Number(item.duration) || 0),
          0,
        );

        return {
          key: prefix,
          label: monthName,
          fullLabel: `${monthName} ${currentYear}`,
          weight: maxLoad,
          duration: totalDuration,
        };
      });
    }

    const currentYear = now.getFullYear();
    const years = [];
    for (let y = currentYear - 4; y <= currentYear; y++) {
      const yearStr = String(y);
      const yearLogs = filteredByCategory.filter((item) =>
        item.date.startsWith(yearStr),
      );
      const maxLoad = yearLogs.reduce(
        (max, item) => Math.max(max, Number(item.weight) || 0),
        0,
      );
      const totalDuration = yearLogs.reduce(
        (sum, item) => sum + (Number(item.duration) || 0),
        0,
      );

      years.push({
        key: yearStr,
        label: yearStr,
        fullLabel: `Tahun ${yearStr}`,
        weight: maxLoad,
        duration: totalDuration,
      });
    }
    return years;
  }, [filteredByCategory, timeframe]);

  const summaryStats = useMemo(() => {
    const highestWeight = filteredByCategory.reduce(
      (max, item) => Math.max(max, Number(item.weight) || 0),
      0,
    );
    const totalDuration = filteredByCategory.reduce(
      (sum, item) => sum + (Number(item.duration) || 0),
      0,
    );
    const totalVolume = filteredByCategory.reduce(
      (sum, item) => sum + (Number(item.totalVolume) || 0),
      0,
    );
    return {
      highestWeight,
      totalDuration,
      totalVolume,
      totalSessions: filteredByCategory.length,
    };
  }, [filteredByCategory]);

  const maxChartWeight = Math.max(
    10,
    ...chartData.map((d) => Number(d.weight) || 0),
  );
  const maxChartDuration = Math.max(
    15,
    ...chartData.map((d) => Number(d.duration) || 0),
  );

  const activeTimeframeObj =
    TIMEFRAME_OPTIONS.find((opt) => opt.id === timeframe) ||
    TIMEFRAME_OPTIONS[0];

  const periodBadgeLabel =
    timeframe === "daily"
      ? "7 Hari Terakhir"
      : timeframe === "monthly"
        ? "Per Bulan"
        : "Per Tahun";

  return (
    <div className="space-y-6 font-sans text-stone-900 pb-12 max-w-6xl mx-auto">
      {/* HEADER HALAMAN */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <span className="text-[10px] font-black text-[#047857] uppercase tracking-widest block">
            PROGRES & STATISTIK
          </span>
          <h1 className="text-3xl sm:text-4xl font-serif font-bold text-stone-900 tracking-tight">
            Perkembangan{" "}
            <span className="italic font-serif text-[#047857]">Latihan.</span>
          </h1>
          <p className="text-xs sm:text-sm text-stone-500 max-w-xl">
            Statistik otomatis dari setiap sesi yang kamu selesaikan di menu
            Latihan—tersinkron di seluruh perangkatmu.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setActiveMenu && setActiveMenu("Training")}
          className="bg-[#E3F2ED] hover:bg-[#047857] text-[#047857] hover:text-white font-bold text-xs px-4 py-2.5 rounded-2xl transition-colors cursor-pointer self-start sm:self-auto"
        >
          Ke Menu Latihan ➔
        </button>
      </div>

      {/* FILTER CUSTOM DROPDOWN */}
      <div className="bg-white rounded-3xl p-4 sm:p-5 border border-stone-200/80 shadow-xs flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
          <div
            ref={categoryDropdownRef}
            className="relative flex-1 sm:flex-initial min-w-[220px]"
          >
            <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block mb-1.5">
              Jenis Latihan
            </span>
            <button
              type="button"
              onClick={() => {
                setIsCategoryDropdownOpen((prev) => !prev);
                setIsTimeframeDropdownOpen(false);
              }}
              className={`w-full px-4 py-2.5 rounded-2xl text-xs font-bold transition-all flex items-center justify-between space-x-2 cursor-pointer border ${
                isCategoryDropdownOpen
                  ? "bg-[#E3F2ED] text-[#047857] border-emerald-300 font-extrabold shadow-2xs"
                  : "bg-stone-50 text-stone-800 border-stone-200/90 hover:bg-stone-100/80"
              }`}
            >
              <span className="truncate">{selectedCategory}</span>
              <svg
                className={`w-3.5 h-3.5 shrink-0 transition-transform duration-200 ${
                  isCategoryDropdownOpen ? "rotate-180" : ""
                }`}
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M19 9l-7 7-7-7"
                />
              </svg>
            </button>

            {isCategoryDropdownOpen && (
              <div className="absolute left-0 mt-2 w-64 bg-white border border-stone-200/90 rounded-2xl shadow-xl p-1.5 space-y-1 z-50 max-h-72 overflow-y-auto">
                {WORKOUT_CATEGORIES.map((cat) => {
                  const isSubActive = selectedCategory === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        setSelectedCategory(cat);
                        setIsCategoryDropdownOpen(false);
                      }}
                      className={`w-full px-3.5 py-2.5 rounded-xl text-left flex items-center justify-between transition-colors cursor-pointer ${
                        isSubActive
                          ? "bg-[#E3F2ED] text-[#047857] hover:bg-[#047857] hover:text-white"
                          : "text-stone-700 hover:bg-[#047857] hover:text-white"
                      }`}
                    >
                      <span className="text-xs font-bold block truncate">
                        {cat}
                      </span>
                      {isSubActive && (
                        <span className="text-[11px] font-black shrink-0 ml-2">
                          ✓
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div
            ref={timeframeDropdownRef}
            className="relative flex-1 sm:flex-initial min-w-[180px]"
          >
            <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block mb-1.5">
              Periode Waktu
            </span>
            <button
              type="button"
              onClick={() => {
                setIsTimeframeDropdownOpen((prev) => !prev);
                setIsCategoryDropdownOpen(false);
              }}
              className={`w-full px-4 py-2.5 rounded-2xl text-xs font-bold transition-all flex items-center justify-between space-x-2 cursor-pointer border ${
                isTimeframeDropdownOpen
                  ? "bg-[#E3F2ED] text-[#047857] border-emerald-300 font-extrabold shadow-2xs"
                  : "bg-stone-50 text-stone-800 border-stone-200/90 hover:bg-stone-100/80"
              }`}
            >
              <span className="truncate">{activeTimeframeObj.label}</span>
              <svg
                className={`w-3.5 h-3.5 shrink-0 transition-transform duration-200 ${
                  isTimeframeDropdownOpen ? "rotate-180" : ""
                }`}
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M19 9l-7 7-7-7"
                />
              </svg>
            </button>

            {isTimeframeDropdownOpen && (
              <div className="absolute left-0 mt-2 w-52 bg-white border border-stone-200/90 rounded-2xl shadow-xl p-1.5 space-y-1 z-50">
                {TIMEFRAME_OPTIONS.map((opt) => {
                  const isSubActive = timeframe === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setTimeframe(opt.id);
                        setIsTimeframeDropdownOpen(false);
                      }}
                      className={`w-full px-3.5 py-2.5 rounded-xl text-left flex items-center justify-between transition-colors cursor-pointer ${
                        isSubActive
                          ? "bg-[#E3F2ED] text-[#047857] hover:bg-[#047857] hover:text-white"
                          : "text-stone-700 hover:bg-[#047857] hover:text-white"
                      }`}
                    >
                      <span className="text-xs font-bold block truncate">
                        {opt.label}
                      </span>
                      {isSubActive && (
                        <span className="text-[11px] font-black shrink-0 ml-2">
                          ✓
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 text-[11px] font-semibold text-stone-500 bg-[#F9F8F3] border border-stone-200/70 px-3.5 py-2.5 rounded-2xl self-start sm:self-end">
          <span
            className={`w-2 h-2 rounded-full ${
              syncStatus === "synced" ? "bg-emerald-500" : "bg-amber-400"
            }`}
          ></span>
          <span>
            {syncStatus === "synced"
              ? "Tersinkron ke Cloud Supabase"
              : "Tersimpan di Perangkat (Login untuk Sync)"}
          </span>
        </div>
      </div>

      {/* KARTU RINGKASAN */}
      <div
        className={`grid grid-cols-1 ${
          isNonWeightCategory ? "sm:grid-cols-2" : "sm:grid-cols-3"
        } gap-4`}
      >
        {!isNonWeightCategory && (
          <div className="bg-white rounded-3xl p-6 border border-stone-200/80 shadow-xs">
            <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
              BEBAN TERTINGGI (PR)
            </span>
            <p className="text-3xl font-serif font-bold text-stone-900 mt-1">
              {summaryStats.highestWeight.toLocaleString("id-ID")}{" "}
              <span className="text-xs font-sans font-semibold text-[#047857]">
                kg
              </span>
            </p>
            <p className="text-[11px] text-stone-500 mt-1">
              Total volume: {summaryStats.totalVolume.toLocaleString("id-ID")}{" "}
              kg
            </p>
          </div>
        )}

        <div className="bg-white rounded-3xl p-6 border border-stone-200/80 shadow-xs">
          <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
            TOTAL DURASI LATIHAN
          </span>
          <p className="text-3xl font-serif font-bold text-stone-900 mt-1">
            {summaryStats.totalDuration.toLocaleString("id-ID")}{" "}
            <span className="text-xs font-sans font-semibold text-[#047857]">
              menit
            </span>
          </p>
          <p className="text-[11px] text-stone-500 mt-1">
            Setara {(summaryStats.totalDuration / 60).toFixed(1)} jam latihan
          </p>
        </div>

        <div className="bg-[#E6F0EC]/75 rounded-3xl p-6 border border-emerald-200/70">
          <span className="text-[10px] font-bold text-emerald-800 uppercase tracking-widest block">
            SESI TERCATAT
          </span>
          <p className="text-3xl font-serif font-bold text-stone-900 mt-1">
            {summaryStats.totalSessions}{" "}
            <span className="text-xs font-sans font-semibold text-stone-600">
              latihan
            </span>
          </p>
          <p className="text-[11px] text-emerald-900/75 mt-1">
            Kategori: {selectedCategory}
          </p>
        </div>
      </div>

      {/* GRAFIK STATISTIK */}
      <div
        className={`grid grid-cols-1 ${
          isNonWeightCategory ? "" : "lg:grid-cols-2"
        } gap-6`}
      >
        {!isNonWeightCategory && (
          <div className="bg-white rounded-3xl p-6 border border-stone-200/80 shadow-xs space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                  STATISTIK BEBAN
                </span>
                <h2 className="text-lg font-serif font-bold text-stone-900">
                  Beban Angkatan Tertinggi (kg)
                </h2>
              </div>
              <span className="bg-[#E3F2ED] text-[#047857] text-[10px] font-extrabold px-2.5 py-1 rounded-full">
                {periodBadgeLabel}
              </span>
            </div>

            <div className="h-52 pt-6 flex items-end justify-between gap-2 border-b border-stone-100 pb-2">
              {chartData.map((bar) => {
                const heightPct =
                  bar.weight > 0
                    ? Math.max(
                        10,
                        Math.round((bar.weight / maxChartWeight) * 100),
                      )
                    : 4;
                return (
                  <div
                    key={bar.key}
                    title={`${bar.fullLabel}: ${bar.weight} kg`}
                    className="flex-1 flex flex-col items-center justify-end h-full group"
                  >
                    <span className="text-[10px] font-extrabold text-[#047857] mb-1.5 opacity-80 group-hover:opacity-100">
                      {bar.weight > 0 ? `${bar.weight}` : ""}
                    </span>
                    <div
                      style={{ height: `${heightPct}%` }}
                      className={`w-full max-w-[34px] rounded-t-xl transition-all duration-300 ${
                        bar.weight > 0
                          ? "bg-[#047857] group-hover:bg-[#065f46]"
                          : "bg-stone-100"
                      }`}
                    />
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-2 text-center">
              {chartData.map((bar) => (
                <span
                  key={`lbl-w-${bar.key}`}
                  className="flex-1 text-[10px] font-bold text-stone-500 truncate"
                >
                  {bar.label}
                </span>
              ))}
            </div>
          </div>
        )}

        <div className="bg-white rounded-3xl p-6 border border-stone-200/80 shadow-xs space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                STATISTIK WAKTU
              </span>
              <h2 className="text-lg font-serif font-bold text-stone-900">
                Durasi Latihan (Menit)
              </h2>
            </div>
            <span className="bg-stone-100 text-stone-700 text-[10px] font-extrabold px-2.5 py-1 rounded-full">
              {periodBadgeLabel}
            </span>
          </div>

          <div className="h-52 pt-6 flex items-end justify-between gap-2 border-b border-stone-100 pb-2">
            {chartData.map((bar) => {
              const heightPct =
                bar.duration > 0
                  ? Math.max(
                      10,
                      Math.round((bar.duration / maxChartDuration) * 100),
                    )
                  : 4;
              return (
                <div
                  key={`dur-${bar.key}`}
                  title={`${bar.fullLabel}: ${bar.duration} menit`}
                  className="flex-1 flex flex-col items-center justify-end h-full group"
                >
                  <span className="text-[10px] font-extrabold text-stone-700 mb-1.5 opacity-80 group-hover:opacity-100">
                    {bar.duration > 0 ? `${bar.duration}m` : ""}
                  </span>
                  <div
                    style={{ height: `${heightPct}%` }}
                    className={`w-full max-w-[34px] rounded-t-xl transition-all duration-300 ${
                      bar.duration > 0
                        ? "bg-emerald-500 group-hover:bg-[#047857]"
                        : "bg-stone-100"
                    }`}
                  />
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-2 text-center">
            {chartData.map((bar) => (
              <span
                key={`lbl-d-${bar.key}`}
                className="flex-1 text-[10px] font-bold text-stone-500 truncate"
              >
                {bar.label}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* LOG LATIHAN OTOMATIS */}
      <div className="bg-white rounded-3xl p-6 border border-stone-200/80 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
              LOG LATIHAN OTOMATIS
            </span>
            <h3 className="text-lg font-serif font-bold text-stone-900">
              Riwayat Aktivitas Latihan
            </h3>
          </div>
          <span className="text-xs font-bold text-stone-500">
            {filteredByCategory.length} catatan
          </span>
        </div>

        {isLoading ? (
          <div className="py-8 text-center text-xs font-bold text-stone-400">
            Menyinkronkan riwayat progres akun...
          </div>
        ) : filteredByCategory.length > 0 ? (
          <div className="divide-y divide-stone-100">
            {filteredByCategory.map((item) => {
              const showWeightBadge =
                !isNonWeightCategory &&
                !NON_WEIGHT_CATEGORIES.includes(item.category) &&
                item.weight > 0;

              return (
                <div
                  key={item.id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="bg-[#E3F2ED] text-[#047857] text-[10px] font-extrabold px-2.5 py-0.5 rounded-full">
                        {item.category}
                      </span>
                      <span className="text-[11px] text-stone-400 font-medium">
                        {formatIndoShortDate(item.date)}
                      </span>
                    </div>
                    <h4 className="text-sm font-bold text-stone-900">
                      {item.exercise}
                    </h4>
                  </div>

                  <div className="flex items-center gap-2.5 self-start sm:self-center">
                    <div className="bg-stone-50 border border-stone-200/80 px-3 py-1.5 rounded-xl text-xs font-bold text-stone-800">
                      {showWeightBadge
                        ? `${item.weight} kg · ${item.sets}×${item.reps}`
                        : `${item.sets} set · ${item.reps} rep`}
                    </div>
                    <div className="bg-emerald-50 border border-emerald-200/70 px-3 py-1.5 rounded-xl text-xs font-bold text-[#047857]">
                      {item.duration} menit
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="bg-stone-50 border border-dashed border-stone-200 rounded-2xl p-8 text-center space-y-3">
            <p className="text-xs font-bold text-stone-700">
              Belum ada sesi latihan tercatat untuk kategori ini.
            </p>
            <p className="text-[11px] text-stone-500 max-w-md mx-auto">
              Selesaikan sesi latihanmu di menu Latihan agar durasi dan beban
              angkatan otomatis muncul di sini.
            </p>
            <button
              type="button"
              onClick={() => setActiveMenu && setActiveMenu("Training")}
              className="inline-flex items-center bg-[#047857] hover:bg-[#065f46] text-white font-bold text-xs px-5 py-2.5 rounded-2xl transition-colors cursor-pointer"
            >
              Mulai Latihan Sekarang ➔
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
