import React, { useState, useEffect, useCallback, useRef } from "react";
import { supabase } from "../lib/supabaseClient";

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

const SHORT_DAY_NAMES_ID = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
const APP_TIMEZONE = "Asia/Jakarta";

const getLocalDateKey = (dateObj = new Date()) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(dateObj);

const parseDateSafe = (rawVal) => {
  if (!rawVal) return null;
  if (rawVal instanceof Date) {
    return Number.isNaN(rawVal.getTime()) ? null : rawVal;
  }
  const str = String(rawVal).trim();
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(str)
    ? str.replace(" ", "T")
    : str;
  const d = new Date(normalized);
  return Number.isNaN(d.getTime()) ? null : d;
};

const normalizeDateKey = (rawVal) => {
  if (!rawVal) return "";
  const str = String(rawVal).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return str;
  }
  const d = parseDateSafe(str);
  if (d) {
    return getLocalDateKey(d);
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    return str.slice(0, 10);
  }
  return str;
};

const extractClockHHMM = (rawVal) => {
  if (!rawVal) return "";
  const str = String(rawVal).trim();
  const directClock = str.match(/(\d{1,2})[.:](\d{2})/);
  if (!str.includes("T") && !/^\d{4}-\d{2}-\d{2}/.test(str) && directClock) {
    return `${directClock[1].padStart(2, "0")}:${directClock[2]}`;
  }
  const d = parseDateSafe(str);
  if (d) {
    const formatted = new Intl.DateTimeFormat("en-GB", {
      timeZone: APP_TIMEZONE,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(d);
    return formatted.replace(/^24:/, "00:");
  }
  return directClock
    ? `${directClock[1].padStart(2, "0")}:${directClock[2]}`
    : "";
};

const parseCalendarDateNoonUTC = (dateStr) => {
  const [y, m, d] = String(dateStr || "")
    .split("-")
    .map(Number);
  if (!y || !m || !d) return null;
  return new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
};

const formatFullIndoDate = (dateStr) => {
  if (!dateStr) return "-";
  const dateObj = parseCalendarDateNoonUTC(dateStr);
  if (!dateObj || Number.isNaN(dateObj.getTime())) return dateStr;
  return dateObj.toLocaleDateString("id-ID", {
    timeZone: APP_TIMEZONE,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
};

const formatCompactIndoDate = (dateStr) => {
  if (!dateStr) return "-";
  const dateObj = parseCalendarDateNoonUTC(dateStr);
  if (!dateObj || Number.isNaN(dateObj.getTime())) return dateStr;
  return dateObj.toLocaleDateString("id-ID", {
    timeZone: APP_TIMEZONE,
    weekday: "long",
    day: "numeric",
    month: "short",
  });
};

const normalizeMethodLabel = (method) => {
  const m = String(method || "")
    .toLowerCase()
    .trim();
  if (
    m === "qr_scan" ||
    m === "qr" ||
    m.includes("scan qr") ||
    m.includes("kamera qr")
  ) {
    return "Scan QR Meja Gym";
  }
  if (m === "daily_code" || m === "code" || m.includes("kode harian")) {
    return "Kode Harian Gym";
  }
  if (
    m === "home_workout" ||
    m === "sunday_weekly_code" ||
    m.includes("home workout") ||
    m.includes("sunday") ||
    m.includes("weekly") ||
    m.includes("mandiri")
  ) {
    return "Home Workout (Minggu)";
  }
  if (m === "manual_admin" || m.includes("manual admin")) return "Manual Admin";
  return method || "Presensi Gym";
};

const isProfileVipActive = (profileRow) => {
  if (!profileRow || profileRow.is_suspended === true) return false;
  if (profileRow.is_vip !== true) return false;
  if (!profileRow.vip_until) return true;
  const rawUntil = String(profileRow.vip_until).trim();
  const expiryDate = /^\d{4}-\d{2}-\d{2}$/.test(rawUntil)
    ? new Date(`${rawUntil}T23:59:59.999+07:00`)
    : parseDateSafe(rawUntil);
  return Boolean(expiryDate && expiryDate.getTime() > Date.now());
};

const isHomeWorkoutMethod = (methodLabel) =>
  String(methodLabel || "")
    .toLowerCase()
    .includes("home workout");

const mapAnyRecordToLog = (row) => {
  const date = normalizeDateKey(row.check_in_date || row.date);
  const checkedInAt =
    row.checked_in_at ||
    row.checkedInAt ||
    row.created_at ||
    row.check_in_time ||
    null;
  const checkedOutAt =
    row.checked_out_at || row.checkedOutAt || row.check_out_time || null;

  const startClock =
    extractClockHHMM(checkedInAt) || extractClockHHMM(row.time) || "--:--";
  const endClock =
    extractClockHHMM(checkedOutAt) ||
    extractClockHHMM(row.checkOutTime) ||
    null;

  let durationMinutes =
    typeof row.durationMinutes === "number" ? row.durationMinutes : null;

  if (durationMinutes === null && checkedInAt && checkedOutAt) {
    const inDate = parseDateSafe(checkedInAt);
    const outDate = parseDateSafe(checkedOutAt);
    if (inDate && outDate && outDate.getTime() >= inDate.getTime()) {
      durationMinutes = Math.max(
        1,
        Math.round((outDate.getTime() - inDate.getTime()) / 60000),
      );
    }
  }

  return {
    id: row.id || date,
    date,
    checkedInAt,
    checkedOutAt,
    status: row.status || (checkedOutAt ? "checked_out" : "inside"),
    exitReason: row.exit_reason || row.exitReason || null,
    time: startClock,
    checkOutTime: endClock,
    durationMinutes,
    method: normalizeMethodLabel(row.method),
  };
};

export default function AttendanceHistory({
  isVip,
  userId = "",
  accountKey = "guest",
  setActiveMenu,
  onNavigate,
  onRestrictedClick,
}) {
  const [todayKey, setTodayKey] = useState(() => getLocalDateKey());

  const [authUserId, setAuthUserId] = useState("");
  const [detectedVip, setDetectedVip] = useState(false);
  const [isCheckingAccess, setIsCheckingAccess] = useState(
    typeof isVip !== "boolean",
  );
  const [attendanceLogs, setAttendanceLogs] = useState([]);
  const [viewYear, setViewYear] = useState(() => Number(todayKey.slice(0, 4)));
  const [viewMonth, setViewMonth] = useState(
    () => Number(todayKey.slice(5, 7)) - 1,
  );
  const [selectedDateKey, setSelectedDateKey] = useState(todayKey);
  const [showAllHistoryModal, setShowAllHistoryModal] = useState(false);
  const loadRequestIdRef = useRef(0);

  const resolvedUid = userId || authUserId || null;
  const effectiveIsVip = typeof isVip === "boolean" ? isVip : detectedVip;

  const getKeyVariants = useCallback(
    (extraUid = null) => {
      const uid = extraUid || resolvedUid || userId || null;
      const lowerAccount = (accountKey || "").toLowerCase();
      if (uid) {
        return Array.from(
          new Set(
            [
              uid.toLowerCase(),
              userId ? userId.toLowerCase() : null,
              lowerAccount && lowerAccount !== "guest" ? lowerAccount : null,
            ].filter(Boolean),
          ),
        );
      }
      return [lowerAccount || "guest"];
    },
    [resolvedUid, userId, accountKey],
  );

  // Cadangan deteksi status VIP jika App.jsx belum meneruskan prop isVip
  useEffect(() => {
    if (typeof isVip === "boolean") {
      setIsCheckingAccess(false);
      return undefined;
    }

    let isMounted = true;
    setDetectedVip(false);
    setIsCheckingAccess(true);
    const checkVipFallback = async () => {
      try {
        const {
          data: { user },
          error: authErr,
        } = await supabase.auth.getUser();
        if (!isMounted) return;

        if (authErr || !user?.id) {
          setAuthUserId("");
          setDetectedVip(false);
          return;
        }

        setAuthUserId((prev) => (prev === user.id ? prev : user.id));

        const { data: profileRow, error: profileErr } = await supabase
          .from("profiles")
          .select("is_vip, vip_until, is_suspended")
          .eq("id", user.id)
          .maybeSingle();

        if (!isMounted) return;
        setDetectedVip(!profileErr && isProfileVipActive(profileRow));
      } catch {
        if (isMounted) setDetectedVip(false);
      } finally {
        if (isMounted) {
          setIsCheckingAccess(false);
        }
      }
    };

    checkVipFallback();
    return () => {
      isMounted = false;
    };
  }, [isVip, getKeyVariants, userId]);

  const writeLocalAttendance = useCallback(
    (logs, extraUid = null) => {
      const serialized = JSON.stringify(logs);
      getKeyVariants(extraUid).forEach((k) => {
        try {
          localStorage.setItem(`gym_attendance_${k}`, serialized);
        } catch {
          // Abaikan jika storage penuh
        }
      });
    },
    [getKeyVariants],
  );

  // Navigasi ke Halaman Absensi & QR
  const handleGoToAttendance = () => {
    if (typeof setActiveMenu === "function") {
      setActiveMenu("Attendance");
    } else if (typeof onNavigate === "function") {
      onNavigate("Attendance");
    } else {
      window.dispatchEvent(
        new CustomEvent("gym_navigate", { detail: { menu: "Attendance" } }),
      );
    }
  };

  // Navigasi ke Halaman Membership VIP
  const handleGoToMembership = () => {
    if (typeof setActiveMenu === "function") {
      setActiveMenu("Membership");
    } else if (typeof onNavigate === "function") {
      onNavigate("Membership");
    } else if (typeof onRestrictedClick === "function") {
      onRestrictedClick();
    } else {
      window.dispatchEvent(
        new CustomEvent("gym_navigate", { detail: { menu: "Membership" } }),
      );
    }
  };

  const loadHistory = useCallback(async () => {
    const requestId = ++loadRequestIdRef.current;
    const latestTodayKey = getLocalDateKey();
    setTodayKey((prev) => (prev === latestTodayKey ? prev : latestTodayKey));

    // Pratinjau cache hanya jika ID akun eksplisit tersedia (cegah bocor antar akun)
    if (resolvedUid) {
      try {
        const raw = localStorage.getItem(
          `gym_attendance_${resolvedUid.toLowerCase()}`,
        );
        const parsed = raw ? JSON.parse(raw) : [];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setAttendanceLogs(
            parsed.map(mapAnyRecordToLog).filter((item) => item.date),
          );
        }
      } catch {
        // Abaikan error parse / storage
      }
    }

    try {
      const {
        data: { user },
        error: authErr,
      } = await supabase.auth.getUser();
      if (requestId !== loadRequestIdRef.current) return;

      if (authErr || !user?.id) {
        setAuthUserId("");
        setAttendanceLogs([]);
        return;
      }

      setAuthUserId((prev) => (prev === user.id ? prev : user.id));

      const { data, error } = await supabase
        .from("gym_attendance_logs")
        .select(
          "id, check_in_date, check_in_time, checked_in_at, checked_out_at, status, exit_reason, method, created_at",
        )
        .eq("user_id", user.id)
        .order("check_in_date", { ascending: false })
        .order("id", { ascending: false });

      if (requestId !== loadRequestIdRef.current) return;

      if (error) {
        console.error(
          "Gagal memuat riwayat hadir dari Supabase:",
          error.message,
        );
        return;
      }

      if (Array.isArray(data)) {
        const mapped = data.map(mapAnyRecordToLog).filter((item) => item.date);
        setAttendanceLogs(mapped);
        writeLocalAttendance(mapped, user.id);
      }
    } catch (err) {
      if (requestId === loadRequestIdRef.current) {
        console.error("Gagal memuat riwayat hadir dari Supabase:", err);
      }
    }
  }, [resolvedUid, writeLocalAttendance]);

  // Perbarui penanda hari ini secara berkala jika tab terbuka melewati tengah malam WIB
  useEffect(() => {
    const timer = setInterval(() => {
      const nextKey = getLocalDateKey();
      setTodayKey((prev) => (prev === nextKey ? prev : nextKey));
    }, 60 * 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!effectiveIsVip) {
      setAttendanceLogs([]);
      setShowAllHistoryModal(false);
      return undefined;
    }

    loadHistory();

    let channel = null;
    let isMounted = true;

    const setupRealtime = async () => {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user?.id || !isMounted) return;

        const topic = `gym_attendance_history_${user.id}_${Math.random()
          .toString(36)
          .slice(2, 8)}`;

        channel = supabase
          .channel(topic)
          .on(
            "postgres_changes",
            {
              event: "*",
              schema: "public",
              table: "gym_attendance_logs",
              filter: `user_id=eq.${user.id}`,
            },
            () => {
              loadHistory();
            },
          )
          .subscribe();
      } catch {
        // Sinkronisasi manual lewat event tetap berjalan bila realtime gagal
      }
    };

    setupRealtime();
    const handleSync = (e) => {
      if (
        e?.type === "storage" &&
        e?.key &&
        !e.key.startsWith("gym_attendance_")
      ) {
        return;
      }
      loadHistory();
    };
    window.addEventListener("storage", handleSync);
    window.addEventListener("gym_attendance_updated", handleSync);
    window.addEventListener("gym_workout_completed", handleSync);

    return () => {
      isMounted = false;
      if (channel) {
        supabase.removeChannel(channel);
      }
      window.removeEventListener("storage", handleSync);
      window.removeEventListener("gym_attendance_updated", handleSync);
      window.removeEventListener("gym_workout_completed", handleSync);
    };
  }, [effectiveIsVip, loadHistory]);

  useEffect(() => {
    if (!showAllHistoryModal) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        setShowAllHistoryModal(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [showAllHistoryModal]);

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((prev) => prev - 1);
    } else {
      setViewMonth((prev) => prev - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((prev) => prev + 1);
    } else {
      setViewMonth((prev) => prev + 1);
    }
  };

  const handleResetToToday = () => {
    const currentKey = getLocalDateKey();
    setTodayKey(currentKey);
    setViewYear(Number(currentKey.slice(0, 4)));
    setViewMonth(Number(currentKey.slice(5, 7)) - 1);
    setSelectedDateKey(currentKey);
  };

  const handleSelectVisitDate = (dateKey) => {
    if (!dateKey) return;
    setSelectedDateKey(dateKey);
    const [y, m] = dateKey.split("-").map(Number);
    if (y && m) {
      setViewYear(y);
      setViewMonth(m - 1);
    }
  };

  if (isCheckingAccess) {
    return (
      <div className="space-y-6 font-sans text-stone-900 pb-12 max-w-6xl mx-auto">
        <div className="bg-white rounded-3xl p-10 border border-stone-200/80 shadow-xs text-center text-xs font-bold text-stone-400">
          Memeriksa akses membership...
        </div>
      </div>
    );
  }

  // TAMPILAN TERKUNCI KHUSUS MEMBER VIP UNTUK AKUN GRATIS (1 TOMBOL SAJA)
  if (!effectiveIsVip) {
    return (
      <div className="space-y-6 font-sans text-stone-900 pb-12 max-w-6xl mx-auto">
        <div className="space-y-1.5">
          <span className="text-[10px] font-black text-[#0e4d35] uppercase tracking-widest block">
            KALENDER KEHADIRAN
          </span>
          <h1 className="text-3xl sm:text-4xl font-serif font-bold text-stone-900 tracking-tight">
            Riwayat{" "}
            <span className="italic font-serif text-[#0e4d35]">Hadir.</span>
          </h1>
          <p className="text-xs sm:text-sm text-stone-500">
            Pantau tanggal kehadiranmu di gym berdasarkan hari, bulan, dan
            tahun.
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
              Riwayat &amp; Kalender Kehadiran Terkunci
            </h2>
            <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
              Rekap kalender kehadiran bulanan, waktu check-in &amp; check-out,
              serta durasi latihan harian tersedia eksklusif untuk anggota
              Membership VIP aktif.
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

  const firstDayOfMonth = new Date(
    Date.UTC(viewYear, viewMonth, 1),
  ).getUTCDay();
  const daysInMonth = new Date(
    Date.UTC(viewYear, viewMonth + 1, 0),
  ).getUTCDate();

  const calendarCells = [];
  for (let i = 0; i < firstDayOfMonth; i++) {
    calendarCells.push(null);
  }
  for (let dayNum = 1; dayNum <= daysInMonth; dayNum++) {
    const dateKey = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-${String(dayNum).padStart(2, "0")}`;
    calendarCells.push({ dayNum, dateKey });
  }

  // Pertahankan catatan terbaru di urutan atas agar tidak tertimpa entri lama pada tanggal yang sama
  const attendanceMap = new Map();
  attendanceLogs.forEach((entry) => {
    if (entry?.date && !attendanceMap.has(entry.date)) {
      attendanceMap.set(entry.date, entry);
    }
  });

  const activeMonthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}`;
  const monthlyLogs = Array.from(attendanceMap.values()).filter((entry) =>
    entry.date.startsWith(activeMonthPrefix),
  );

  const selectedRecord = attendanceMap.get(selectedDateKey) || null;
  const recentVisits = attendanceLogs.slice(0, 4);

  return (
    <div className="space-y-6 font-sans text-stone-900 pb-12 max-w-6xl mx-auto">
      {/* HEADER HALAMAN */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <span className="text-[10px] font-black text-[#0e4d35] uppercase tracking-widest block">
            KALENDER KEHADIRAN
          </span>
          <h1 className="text-3xl sm:text-4xl font-serif font-bold text-stone-900 tracking-tight">
            Riwayat{" "}
            <span className="italic font-serif text-[#0e4d35]">Hadir.</span>
          </h1>
          <p className="text-xs sm:text-sm text-stone-500">
            Pantau tanggal kehadiranmu di gym maupun sesi latihan mandiri
            berdasarkan hari, bulan, dan tahun.
          </p>
        </div>

        <button
          type="button"
          onClick={handleGoToAttendance}
          className="bg-[#0e4d35] hover:bg-[#093624] text-white font-bold text-xs px-5 py-3 rounded-2xl shadow-xs transition-all cursor-pointer self-start sm:self-auto"
        >
          + Check-in Hari Ini
        </button>
      </div>

      {/* GRID KALENDER & PANEL KANAN */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* KALENDER UTAMA */}
        <div className="lg:col-span-7 bg-white rounded-3xl p-6 sm:p-7 border border-stone-200/80 shadow-xs space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 pb-4">
            <div>
              <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                PERIODE KALENDER
              </span>
              <h2 className="text-xl sm:text-2xl font-serif font-bold text-stone-900">
                {MONTH_NAMES_ID[viewMonth]} {viewYear}
              </h2>
            </div>

            <div className="flex items-center space-x-2">
              <button
                type="button"
                onClick={handlePrevMonth}
                title="Bulan sebelumnya"
                className="w-9 h-9 rounded-xl bg-stone-50 hover:bg-[#0e4d35] text-stone-700 hover:text-white border border-stone-200 font-bold text-xs flex items-center justify-center transition-colors cursor-pointer"
              >
                ‹
              </button>
              <button
                type="button"
                onClick={handleResetToToday}
                className="px-3.5 h-9 rounded-xl bg-stone-50 hover:bg-[#E6F0EC] text-stone-700 hover:text-[#0e4d35] border border-stone-200 font-bold text-xs transition-colors cursor-pointer"
              >
                Hari Ini
              </button>
              <button
                type="button"
                onClick={handleNextMonth}
                title="Bulan berikutnya"
                className="w-9 h-9 rounded-xl bg-stone-50 hover:bg-[#0e4d35] text-stone-700 hover:text-white border border-stone-200 font-bold text-xs flex items-center justify-center transition-colors cursor-pointer"
              >
                ›
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-2 text-center">
            {SHORT_DAY_NAMES_ID.map((dayName, idx) => (
              <div
                key={dayName}
                className={`text-[11px] font-extrabold uppercase tracking-wider py-1.5 ${
                  idx === 0 ? "text-red-500" : "text-stone-400"
                }`}
              >
                {dayName}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-2">
            {calendarCells.map((cell, index) => {
              if (!cell) {
                return (
                  <div
                    key={`empty-${index}`}
                    className="aspect-square rounded-2xl bg-stone-50/50"
                  />
                );
              }

              const { dayNum, dateKey } = cell;
              const record = attendanceMap.get(dateKey);
              const isAttended = Boolean(record);
              const isToday = dateKey === todayKey;
              const isSelected = dateKey === selectedDateKey;

              return (
                <button
                  key={dateKey}
                  type="button"
                  onClick={() => setSelectedDateKey(dateKey)}
                  title={`${formatFullIndoDate(dateKey)}${isAttended ? ` • Hadir (${record.time})` : ""}`}
                  className={`aspect-square rounded-2xl p-1.5 flex flex-col items-center justify-center relative transition-all cursor-pointer border group ${
                    isAttended
                      ? "bg-[#E6F0EC] border-emerald-300 text-[#0e4d35] hover:bg-[#0e4d35] hover:border-[#0e4d35] hover:text-white shadow-2xs"
                      : "bg-stone-50/70 border-stone-200/70 text-stone-700 hover:bg-[#0e4d35] hover:border-[#0e4d35] hover:text-white"
                  } ${isSelected ? "ring-2 ring-[#0e4d35] ring-offset-1" : ""}`}
                >
                  <span
                    className={`text-xs sm:text-sm font-extrabold leading-none ${
                      isToday ? "underline decoration-2 underline-offset-4" : ""
                    }`}
                  >
                    {dayNum}
                  </span>

                  {isAttended ? (
                    <span className="mt-1 text-[9px] font-black uppercase tracking-tighter bg-[#0e4d35] text-white group-hover:bg-white group-hover:text-[#0e4d35] px-1.5 py-0.5 rounded-full transition-colors">
                      Hadir
                    </span>
                  ) : isToday ? (
                    <span className="mt-1 text-[9px] font-bold text-stone-400 group-hover:text-emerald-100">
                      Hari ini
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          <div className="pt-3 border-t border-stone-100 flex flex-wrap items-center justify-between gap-3 text-[11px] text-stone-500 font-medium">
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center space-x-2">
                <span className="w-3.5 h-3.5 rounded-md bg-[#E6F0EC] border border-emerald-300 inline-block" />
                <span>Tercatat Hadir</span>
              </div>
              <div className="flex items-center space-x-2">
                <span className="w-3.5 h-3.5 rounded-md bg-[#0e4d35] inline-block" />
                <span>Hover / Terpilih</span>
              </div>
            </div>
            <span className="font-bold text-[#0e4d35]">
              {MONTH_NAMES_ID[viewMonth]}: {monthlyLogs.length} hari
            </span>
          </div>
        </div>

        {/* PANEL KANAN: KUNJUNGAN TERAKHIR (RIWAYAT SINGKAT) + DETAIL TANGGAL */}
        <div className="lg:col-span-5 space-y-5">
          {/* KARTU KUNJUNGAN TERAKHIR / RIWAYAT SINGKAT */}
          <div className="bg-white rounded-3xl p-6 border border-stone-200/80 shadow-xs space-y-4">
            <div>
              <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                KUNJUNGAN TERAKHIR
              </span>
              <h3 className="text-2xl font-serif font-bold text-stone-900 mt-0.5">
                Riwayat singkat
              </h3>
            </div>

            {recentVisits.length > 0 ? (
              <div className="space-y-2.5">
                {recentVisits.map((visit, idx) => {
                  const startTime = visit.time;
                  const isStillInsideToday =
                    visit.date === todayKey && visit.status === "inside";
                  const endTime = visit.checkOutTime
                    ? visit.checkOutTime
                    : isStillInsideToday
                      ? "Aktif"
                      : null;
                  const isHomeWorkout = isHomeWorkoutMethod(visit.method);

                  return (
                    <div
                      key={`${visit.id}_${visit.date}_${idx}`}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleSelectVisitDate(visit.date)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          handleSelectVisitDate(visit.date);
                        }
                      }}
                      className="bg-[#F5F3EC]/80 hover:bg-[#E6F0EC]/70 border border-stone-200/70 rounded-2xl px-4 py-3 flex items-center justify-between gap-3 transition-colors cursor-pointer"
                    >
                      <div>
                        <p className="text-xs font-extrabold text-stone-900">
                          {formatCompactIndoDate(visit.date)}
                        </p>
                        <p className="text-[11px] text-stone-500 font-medium mt-0.5">
                          {endTime ? `${startTime} – ${endTime}` : startTime}
                        </p>
                      </div>

                      <span className="text-xs font-extrabold text-[#0e4d35] shrink-0">
                        {visit.durationMinutes !== null &&
                        visit.durationMinutes !== undefined
                          ? `${visit.durationMinutes} mnt`
                          : isStillInsideToday
                            ? isHomeWorkout
                              ? "Home Workout"
                              : "Sedang di gym"
                            : "Hadir"}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="bg-[#F5F3EC]/70 border border-dashed border-stone-200 rounded-2xl p-5 text-center">
                <p className="text-xs text-stone-500 font-medium">
                  Belum ada riwayat kunjungan pada akun ini.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowAllHistoryModal(true)}
              className="w-full bg-[#F5F3EC] hover:bg-[#0e4d35] text-stone-900 hover:text-white border border-stone-200/80 font-bold text-xs py-3 rounded-2xl transition-colors cursor-pointer text-center"
            >
              Lihat semua riwayat →
            </button>
          </div>

          {/* KARTU DETAIL TANGGAL TERPILIH */}
          <div className="bg-white rounded-3xl p-6 border border-stone-200/80 shadow-xs space-y-3">
            <div>
              <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                DETAIL TANGGAL TERPILIH
              </span>
              <h3 className="text-base font-serif font-bold text-stone-900 mt-0.5">
                {formatFullIndoDate(selectedDateKey)}
              </h3>
            </div>

            {selectedRecord ? (
              <div className="bg-[#E6F0EC] border border-emerald-300 rounded-2xl p-3.5 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-[#0e4d35]">
                    ✓{" "}
                    {isHomeWorkoutMethod(selectedRecord.method)
                      ? "Home Workout (Minggu)"
                      : "Hadir di Gym"}
                  </span>
                  <span className="text-[11px] font-bold bg-white text-[#0e4d35] px-2.5 py-0.5 rounded-full">
                    {selectedRecord.checkOutTime
                      ? `${selectedRecord.time} – ${selectedRecord.checkOutTime} WIB`
                      : `${selectedRecord.time} WIB`}
                  </span>
                </div>
                <p className="text-[11px] text-emerald-900/80">
                  Metode: <strong>{selectedRecord.method}</strong>
                  {selectedRecord.durationMinutes
                    ? ` · Durasi ${selectedRecord.durationMinutes} menit`
                    : ""}
                </p>
              </div>
            ) : (
              <p className="text-xs text-stone-400">
                Tidak ada catatan check-in pada tanggal ini.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* MODAL LIHAT SEMUA RIWAYAT KUNJUNGAN */}
      {showAllHistoryModal && (
        <div
          className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowAllHistoryModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Semua Riwayat Kunjungan"
            className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-stone-100 max-h-[82vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-stone-100 pb-3 shrink-0">
              <div>
                <h3 className="text-base font-bold text-stone-900">
                  Semua Riwayat Kunjungan
                </h3>
                <p className="text-[11px] text-stone-400">
                  Total {attendanceLogs.length} kunjungan tercatat
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAllHistoryModal(false)}
                className="w-8 h-8 rounded-full bg-stone-100 text-stone-500 hover:bg-stone-200 flex items-center justify-center font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="overflow-y-auto overscroll-contain space-y-2 pr-1 flex-1">
              {attendanceLogs.length > 0 ? (
                attendanceLogs.map((visit, idx) => {
                  const startTime = visit.time;
                  const isStillInsideToday =
                    visit.date === todayKey && visit.status === "inside";
                  const isHomeWorkout = isHomeWorkoutMethod(visit.method);
                  const endTime = visit.checkOutTime
                    ? visit.checkOutTime
                    : isStillInsideToday
                      ? "Aktif"
                      : null;

                  return (
                    <div
                      key={`all_${visit.id}_${visit.date}_${idx}`}
                      className="bg-[#F9F8F3] border border-stone-200/80 rounded-2xl px-4 py-3 flex items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-xs font-extrabold text-stone-900">
                          {formatFullIndoDate(visit.date)}
                        </p>
                        <p className="text-[11px] text-stone-500 mt-0.5">
                          {endTime
                            ? `${startTime} – ${endTime}${visit.checkOutTime ? " WIB" : ""}`
                            : `Masuk ${startTime} WIB`}{" "}
                          · {visit.method}
                        </p>
                      </div>
                      <span className="text-xs font-extrabold text-[#0e4d35] shrink-0">
                        {visit.durationMinutes !== null &&
                        visit.durationMinutes !== undefined
                          ? `${visit.durationMinutes} mnt`
                          : isStillInsideToday
                            ? isHomeWorkout
                              ? "Home Workout"
                              : "Sedang di gym"
                            : "Hadir"}
                      </span>
                    </div>
                  );
                })
              ) : (
                <p className="text-xs text-stone-400 text-center py-8">
                  Belum ada catatan kunjungan.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
