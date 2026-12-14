import React, { useState, useEffect, useCallback } from "react";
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

const extractClockHHMM = (rawVal) => {
  if (!rawVal) return "";
  const str = String(rawVal).trim();
  const directClock = str.match(/(\d{2})[.:](\d{2})/);
  if (!str.includes("T") && !/^\d{4}-\d{2}-\d{2}/.test(str) && directClock) {
    return `${directClock[1]}:${directClock[2]}`;
  }
  const d = new Date(str);
  if (!Number.isNaN(d.getTime())) {
    const hours = String(d.getHours()).padStart(2, "0");
    const mins = String(d.getMinutes()).padStart(2, "0");
    return `${hours}:${mins}`;
  }
  return directClock ? `${directClock[1]}:${directClock[2]}` : "";
};

const formatFullIndoDate = (dateStr) => {
  if (!dateStr) return "-";
  const [y, m, d] = dateStr.split("-").map(Number);
  const dateObj = new Date(y, m - 1, d);
  if (Number.isNaN(dateObj.getTime())) return dateStr;
  return dateObj.toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
};

const formatCompactIndoDate = (dateStr) => {
  if (!dateStr) return "-";
  const [y, m, d] = dateStr.split("-").map(Number);
  const dateObj = new Date(y, m - 1, d);
  if (Number.isNaN(dateObj.getTime())) return dateStr;
  return dateObj.toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "short",
  });
};

const normalizeMethodLabel = (method) => {
  const m = String(method || "")
    .toLowerCase()
    .trim();
  if (m === "qr_scan" || m.includes("scan qr")) return "Scan QR Meja Gym";
  if (m === "daily_code" || m.includes("kode harian")) return "Kode Harian Gym";
  if (m === "home_workout" || m.includes("home workout")) {
    return "Home Workout (Minggu)";
  }
  if (m === "manual_admin" || m.includes("manual admin")) return "Manual Admin";
  return method || "Scan QR Meja Gym";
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
    const inDate = new Date(checkedInAt);
    const outDate = new Date(checkedOutAt);
    if (!Number.isNaN(inDate.getTime()) && !Number.isNaN(outDate.getTime())) {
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
  const todayObj = new Date();
  const todayKey = getLocalDateKey(todayObj);

  const [authUser, setAuthUser] = useState(null);
  const [detectedVip, setDetectedVip] = useState(false);
  const [isCheckingAccess, setIsCheckingAccess] = useState(
    typeof isVip !== "boolean",
  );
  const [attendanceLogs, setAttendanceLogs] = useState([]);
  const [viewYear, setViewYear] = useState(todayObj.getFullYear());
  const [viewMonth, setViewMonth] = useState(todayObj.getMonth());
  const [selectedDateKey, setSelectedDateKey] = useState(todayKey);
  const [showAllHistoryModal, setShowAllHistoryModal] = useState(false);

  const resolvedUid = authUser?.id || userId || null;
  const effectiveIsVip = typeof isVip === "boolean" ? isVip : detectedVip;

  const getKeyVariants = useCallback(() => {
    return Array.from(
      new Set(
        [
          resolvedUid ? resolvedUid.toLowerCase() : null,
          userId ? userId.toLowerCase() : null,
          (accountKey || "guest").toLowerCase(),
        ].filter(Boolean),
      ),
    );
  }, [resolvedUid, userId, accountKey]);

  // Cadangan deteksi status VIP jika App.jsx belum meneruskan prop isVip
  useEffect(() => {
    if (typeof isVip === "boolean") {
      setIsCheckingAccess(false);
      return undefined;
    }

    let isMounted = true;
    const checkVipFallback = async () => {
      try {
        const variants = getKeyVariants();
        for (const k of variants) {
          const vipFlag =
            localStorage.getItem(`gym_is_vip_${k}`) ||
            localStorage.getItem(`gym_vip_${k}`);
          if (vipFlag === "true" || vipFlag === "1") {
            if (isMounted) {
              setDetectedVip(true);
              setIsCheckingAccess(false);
            }
            return;
          }
          const rawMembership = localStorage.getItem(`gym_membership_${k}`);
          if (rawMembership) {
            try {
              const parsed = JSON.parse(rawMembership);
              if (
                parsed?.isVip === true ||
                String(parsed?.status || "").toLowerCase() === "active" ||
                String(parsed?.tier || "")
                  .toLowerCase()
                  .includes("vip")
              ) {
                if (isMounted) {
                  setDetectedVip(true);
                  setIsCheckingAccess(false);
                }
                return;
              }
            } catch {
              // Abaikan error parse
            }
          }
        }

        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!isMounted) return;
        setAuthUser(user || null);

        const activeUid = user?.id || userId;
        if (activeUid) {
          if (
            user?.user_metadata?.is_vip === true ||
            String(
              user?.user_metadata?.membership_status || "",
            ).toLowerCase() === "vip"
          ) {
            setDetectedVip(true);
            setIsCheckingAccess(false);
            return;
          }

          const { data: profileRow } = await supabase
            .from("profiles")
            .select("*")
            .eq("id", activeUid)
            .maybeSingle();

          if (
            isMounted &&
            profileRow &&
            (profileRow.is_vip === true ||
              String(profileRow.membership_status || "").toLowerCase() ===
                "active" ||
              String(profileRow.role || "").toLowerCase() === "vip")
          ) {
            setDetectedVip(true);
          }
        }
      } catch {
        // Abaikan jika tabel tidak tersedia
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
    (logs) => {
      const serialized = JSON.stringify(logs);
      getKeyVariants().forEach((k) => {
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
    }
    window.dispatchEvent(
      new CustomEvent("gym_navigate", { detail: { menu: "Attendance" } }),
    );
  };

  // Navigasi ke Halaman Membership VIP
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

  const loadHistory = useCallback(async () => {
    let cachedLogs = [];
    for (const k of getKeyVariants()) {
      try {
        const raw = localStorage.getItem(`gym_attendance_${k}`);
        const parsed = raw ? JSON.parse(raw) : [];
        if (Array.isArray(parsed) && parsed.length > 0) {
          cachedLogs = parsed
            .map(mapAnyRecordToLog)
            .filter((item) => item.date);
          break;
        }
      } catch {
        // Abaikan error parse
      }
    }
    if (cachedLogs.length > 0) {
      setAttendanceLogs(cachedLogs);
    }

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      setAuthUser(user || null);
      const activeUid = user?.id || userId || null;

      if (activeUid) {
        const { data, error } = await supabase
          .from("gym_attendance_logs")
          .select("*")
          .eq("user_id", activeUid)
          .order("check_in_date", { ascending: false })
          .order("id", { ascending: false });

        if (!error && Array.isArray(data)) {
          const mapped = data
            .map(mapAnyRecordToLog)
            .filter((item) => item.date);
          const todayStr = getLocalDateKey();
          const cachedToday = cachedLogs.find((item) => item.date === todayStr);
          const serverHasToday = mapped.some((item) => item.date === todayStr);
          const finalLogs =
            !serverHasToday && cachedToday ? [cachedToday, ...mapped] : mapped;

          setAttendanceLogs(finalLogs);
          writeLocalAttendance(finalLogs);
        }
      }
    } catch (err) {
      console.error("Gagal memuat riwayat hadir dari Supabase:", err);
    }
  }, [getKeyVariants, userId, writeLocalAttendance]);

  useEffect(() => {
    if (!effectiveIsVip) return undefined;
    loadHistory();

    let channel = null;
    let isMounted = true;

    const setupRealtime = async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      const activeUid = user?.id || userId;
      if (!activeUid || !isMounted) return;

      channel = supabase
        .channel(`gym_attendance_history_${activeUid}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "gym_attendance_logs",
            filter: `user_id=eq.${activeUid}`,
          },
          () => {
            loadHistory();
          },
        )
        .subscribe();
    };

    setupRealtime();

    const handleSync = () => {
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
  }, [effectiveIsVip, loadHistory, userId]);

  useEffect(() => {
    if (!showAllHistoryModal) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        setShowAllHistoryModal(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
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
    const now = new Date();
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
    setSelectedDateKey(getLocalDateKey(now));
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

  const firstDayOfMonth = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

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
                      key={`${visit.date}_${idx}`}
                      onClick={() => setSelectedDateKey(visit.date)}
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
                        {visit.durationMinutes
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
                    {selectedRecord.time}
                    {selectedRecord.checkOutTime
                      ? ` – ${selectedRecord.checkOutTime}`
                      : " WIB"}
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
        <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-stone-100 max-h-[82vh] flex flex-col">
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
                  const endTime = visit.checkOutTime || null;

                  return (
                    <div
                      key={`all_${visit.date}_${idx}`}
                      className="bg-[#F9F8F3] border border-stone-200/80 rounded-2xl px-4 py-3 flex items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-xs font-extrabold text-stone-900">
                          {formatFullIndoDate(visit.date)}
                        </p>
                        <p className="text-[11px] text-stone-500 mt-0.5">
                          {endTime
                            ? `${startTime} – ${endTime} WIB`
                            : `Masuk ${startTime} WIB`}{" "}
                          · {visit.method}
                        </p>
                      </div>
                      <span className="text-xs font-extrabold text-[#0e4d35] shrink-0">
                        {visit.durationMinutes
                          ? `${visit.durationMinutes} mnt`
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
