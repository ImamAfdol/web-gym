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

const formatCompactIndoDate = (dateStr) => {
  if (!dateStr) return "-";
  const [y, m, d] = dateStr.split("-").map(Number);
  const dateObj = new Date(y, m - 1, d);
  return dateObj.toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "short",
  });
};

const formatColonTime = (timeStr) => {
  if (!timeStr) return "";
  return timeStr.replace(".", ":");
};

const mapRowToLog = (row) => {
  let checkOutTime = null;
  let durationMinutes = null;

  if (row.checked_out_at) {
    const outDate = new Date(row.checked_out_at);
    if (!Number.isNaN(outDate.getTime())) {
      checkOutTime = outDate.toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
      });

      if (row.checked_in_at) {
        const inDate = new Date(row.checked_in_at);
        if (!Number.isNaN(inDate.getTime())) {
          durationMinutes = Math.max(
            1,
            Math.round((outDate.getTime() - inDate.getTime()) / 60000),
          );
        }
      }
    }
  }

  return {
    date: row.check_in_date,
    time: row.check_in_time,
    checkOutTime,
    durationMinutes,
    method:
      row.method === "qr_scan"
        ? "Scan QR Meja Gym"
        : row.method === "daily_code"
          ? "Kode Harian Gym"
          : row.method || "Scan QR Meja Gym",
  };
};

export default function AttendanceHistory({
  accountKey = "guest",
  setActiveMenu,
}) {
  const storageKey = `gym_attendance_${accountKey}`;
  const todayObj = new Date();
  const todayKey = getLocalDateKey(todayObj);

  const [attendanceLogs, setAttendanceLogs] = useState([]);
  const [isCloudSynced, setIsCloudSynced] = useState(false);
  const [viewYear, setViewYear] = useState(todayObj.getFullYear());
  const [viewMonth, setViewMonth] = useState(todayObj.getMonth());
  const [selectedDateKey, setSelectedDateKey] = useState(todayKey);
  const [showAllHistoryModal, setShowAllHistoryModal] = useState(false);

  const loadHistory = useCallback(async () => {
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user) {
        const { data, error } = await supabase
          .from("gym_attendance_logs")
          .select("*")
          .eq("user_id", user.id)
          .order("check_in_date", { ascending: false })
          .order("created_at", { ascending: false });

        if (!error && Array.isArray(data)) {
          const mapped = data.map(mapRowToLog);
          setAttendanceLogs(mapped);
          localStorage.setItem(storageKey, JSON.stringify(mapped));
          setIsCloudSynced(true);
          return;
        }
      }
    } catch (err) {
      console.error("Gagal memuat riwayat hadir dari Supabase:", err);
    }

    try {
      const raw = localStorage.getItem(storageKey);
      const parsed = raw ? JSON.parse(raw) : [];
      setAttendanceLogs(Array.isArray(parsed) ? parsed : []);
    } catch {
      setAttendanceLogs([]);
    }
    setIsCloudSynced(false);
  }, [storageKey]);

  useEffect(() => {
    loadHistory();

    let channel = null;
    let isMounted = true;

    const setupRealtime = async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user || !isMounted) return;

      channel = supabase
        .channel(`gym_attendance_history_${user.id}`)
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
    };

    setupRealtime();

    return () => {
      isMounted = false;
      if (channel) {
        supabase.removeChannel(channel);
      }
    };
  }, [loadHistory]);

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

  const attendanceMap = new Map(
    attendanceLogs.map((entry) => [entry.date, entry]),
  );

  const activeMonthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}`;
  const monthlyLogs = attendanceLogs.filter((entry) =>
    entry.date.startsWith(activeMonthPrefix),
  );

  const selectedRecord = attendanceMap.get(selectedDateKey) || null;
  const recentVisits = attendanceLogs.slice(0, 4);

  return (
    <div className="space-y-6 font-sans text-stone-900 pb-12 max-w-6xl mx-auto">
      {/* SUB-NAVIGASI CEPAT ABSENSI & RIWAYAT */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveMenu && setActiveMenu("Attendance")}
            className="px-4 py-2 rounded-full text-xs font-bold bg-white text-stone-600 hover:bg-[#E3F2ED] hover:text-[#047857] border border-stone-200/80 transition-colors cursor-pointer"
          >
            Absensi &amp; QR Gym
          </button>
          <button
            type="button"
            className="px-4 py-2 rounded-full text-xs font-extrabold bg-[#047857] text-white shadow-xs cursor-pointer"
          >
            Riwayat Hadir
          </button>
        </div>

        {isCloudSynced && (
          <span className="text-[10px] font-bold bg-emerald-50 text-[#047857] border border-emerald-200/80 px-3 py-1 rounded-full">
            Tersinkron Cloud
          </span>
        )}
      </div>

      {/* HEADER HALAMAN */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <span className="text-[10px] font-black text-[#047857] uppercase tracking-widest block">
            KALENDER KEHADIRAN
          </span>
          <h1 className="text-3xl sm:text-4xl font-serif font-bold text-stone-900 tracking-tight">
            Riwayat{" "}
            <span className="italic font-serif text-[#047857]">Hadir.</span>
          </h1>
          <p className="text-xs sm:text-sm text-stone-500">
            Pantau tanggal kehadiranmu di gym berdasarkan hari, bulan, dan
            tahun.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setActiveMenu && setActiveMenu("Attendance")}
          className="bg-[#047857] hover:bg-[#065f46] text-white font-bold text-xs px-5 py-3 rounded-2xl shadow-xs transition-all cursor-pointer self-start sm:self-auto"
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
                className="w-9 h-9 rounded-xl bg-stone-50 hover:bg-[#047857] text-stone-700 hover:text-white border border-stone-200 font-bold text-xs flex items-center justify-center transition-colors cursor-pointer"
              >
                ‹
              </button>
              <button
                type="button"
                onClick={handleResetToToday}
                className="px-3.5 h-9 rounded-xl bg-stone-50 hover:bg-[#E3F2ED] text-stone-700 hover:text-[#047857] border border-stone-200 font-bold text-xs transition-colors cursor-pointer"
              >
                Hari Ini
              </button>
              <button
                type="button"
                onClick={handleNextMonth}
                title="Bulan berikutnya"
                className="w-9 h-9 rounded-xl bg-stone-50 hover:bg-[#047857] text-stone-700 hover:text-white border border-stone-200 font-bold text-xs flex items-center justify-center transition-colors cursor-pointer"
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
                  title={`${formatFullIndoDate(dateKey)}${isAttended ? ` • Hadir (${formatColonTime(record.time)})` : ""}`}
                  className={`aspect-square rounded-2xl p-1.5 flex flex-col items-center justify-center relative transition-all cursor-pointer border group ${
                    isAttended
                      ? "bg-[#E3F2ED] border-emerald-300 text-[#047857] hover:bg-[#047857] hover:border-[#047857] hover:text-white shadow-2xs"
                      : "bg-stone-50/70 border-stone-200/70 text-stone-700 hover:bg-[#047857] hover:border-[#047857] hover:text-white"
                  } ${isSelected ? "ring-2 ring-[#047857] ring-offset-1" : ""}`}
                >
                  <span
                    className={`text-xs sm:text-sm font-extrabold leading-none ${
                      isToday ? "underline decoration-2 underline-offset-4" : ""
                    }`}
                  >
                    {dayNum}
                  </span>

                  {isAttended ? (
                    <span className="mt-1 text-[9px] font-black uppercase tracking-tighter bg-[#047857] text-white group-hover:bg-white group-hover:text-[#047857] px-1.5 py-0.5 rounded-full transition-colors">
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
                <span className="w-3.5 h-3.5 rounded-md bg-[#E3F2ED] border border-emerald-300 inline-block" />
                <span>Hadir di Gym</span>
              </div>
              <div className="flex items-center space-x-2">
                <span className="w-3.5 h-3.5 rounded-md bg-[#047857] inline-block" />
                <span>Hover / Terpilih</span>
              </div>
            </div>
            <span className="font-bold text-[#047857]">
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
                  const startTime = formatColonTime(visit.time);
                  const endTime = visit.checkOutTime
                    ? formatColonTime(visit.checkOutTime)
                    : visit.date === todayKey
                      ? "Aktif"
                      : null;

                  return (
                    <div
                      key={`${visit.date}_${idx}`}
                      onClick={() => setSelectedDateKey(visit.date)}
                      className="bg-[#F5F3EC]/80 hover:bg-[#E3F2ED]/60 border border-stone-200/70 rounded-2xl px-4 py-3 flex items-center justify-between gap-3 transition-colors cursor-pointer"
                    >
                      <div>
                        <p className="text-xs font-extrabold text-stone-900">
                          {formatCompactIndoDate(visit.date)}
                        </p>
                        <p className="text-[11px] text-stone-500 font-medium mt-0.5">
                          {endTime ? `${startTime} – ${endTime}` : startTime}
                        </p>
                      </div>

                      <span className="text-xs font-extrabold text-[#047857] shrink-0">
                        {visit.durationMinutes
                          ? `${visit.durationMinutes} mnt`
                          : visit.date === todayKey
                            ? "Sedang di gym"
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
              className="w-full bg-[#F5F3EC] hover:bg-[#047857] text-stone-900 hover:text-white border border-stone-200/80 font-bold text-xs py-3 rounded-2xl transition-colors cursor-pointer text-center"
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
              <div className="bg-[#E3F2ED] border border-emerald-300 rounded-2xl p-3.5 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-[#047857]">
                    ✓ Hadir di Gym
                  </span>
                  <span className="text-[11px] font-bold bg-white text-[#047857] px-2.5 py-0.5 rounded-full">
                    {formatColonTime(selectedRecord.time)}
                    {selectedRecord.checkOutTime
                      ? ` – ${formatColonTime(selectedRecord.checkOutTime)}`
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

            <div className="overflow-y-auto space-y-2 pr-1 flex-1">
              {attendanceLogs.length > 0 ? (
                attendanceLogs.map((visit, idx) => {
                  const startTime = formatColonTime(visit.time);
                  const endTime = visit.checkOutTime
                    ? formatColonTime(visit.checkOutTime)
                    : null;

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
                      <span className="text-xs font-extrabold text-[#047857] shrink-0">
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
