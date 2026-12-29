import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { supabase } from "../lib/supabaseClient";

const VALID_NAV_IDS = [
  "dashboard",
  "members",
  "qr",
  "announcements",
  "payments",
  "reports",
  "settings",
];

const ADMIN_NAV_STORAGE_KEY = "gym_admin_active_nav";
const PERMANENT_QR_TOKEN = "GYM-OFFICIAL-CHECKIN-QR";
const GYM_SETTINGS_COLUMNS =
  "id, gym_name, gym_address, whatsapp_number, operational_hours, instagram_url, tiktok_url, latitude, longitude, radius_meters, auto_checkout_minutes, gps_validation_enabled, updated_at";

function normalizeSocialUrl(raw) {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return "";
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed) && !/^https?:\/\//i.test(trimmed)) {
    return "";
  }
  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (
      (parsed.protocol !== "http:" && parsed.protocol !== "https:") ||
      !parsed.hostname.includes(".")
    ) {
      return "";
    }
    return parsed.toString();
  } catch {
    return "";
  }
}
const GYM_SETTINGS_CORE_COLUMNS =
  "id, gym_name, gym_address, latitude, longitude, radius_meters, auto_checkout_minutes, updated_at";
const PAID_STATUSES = [
  "verified",
  "settlement",
  "capture",
  "paid",
  "success",
  "active",
];

const GRACE_PERIOD_MS = 30 * 24 * 60 * 60 * 1000;
const GYM_CLOSING_HOUR = 23;
const WIB_TZ = "Asia/Jakarta";

const isDailyPlanName = (planName) =>
  String(planName || "")
    .toLowerCase()
    .includes("harian");

const isMonthlyPlanName = (planName, durationDays = 0) => {
  const lower = String(planName || "").toLowerCase();
  return (
    lower.includes("member baru") ||
    lower.includes("member lama") ||
    Number(durationDays) >= 28
  );
};

const isMemberVipActive = (member) =>
  Boolean(member?.is_vip) &&
  (!member?.vip_until || new Date(member.vip_until).getTime() > Date.now());

const getWibDateParts = (dateInput = new Date()) => {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: WIB_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(d);
  const map = {};
  for (const part of parts) {
    if (part.type !== "literal") map[part.type] = Number(part.value);
  }
  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour: map.hour ?? 0,
  };
};

const getWibMidnightUtcMs = (dateInput = new Date(), addDays = 0) => {
  const wib = getWibDateParts(dateInput);
  if (!wib) return Date.now();
  return (
    Date.UTC(wib.year, wib.month - 1, wib.day + addDays, 0, 0, 0, 0) -
    7 * 60 * 60 * 1000
  );
};

const resolvePaymentExpiryIso = (tx) => {
  if (!tx) return null;
  if (tx.vip_until) {
    const parsed = new Date(tx.vip_until);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }
  if (tx.created_at) {
    const days = Math.max(1, Number(tx.duration_days) || 30);
    return new Date(getWibMidnightUtcMs(tx.created_at, days)).toISOString();
  }
  return null;
};

const clearAdminHashFromUrl = () => {
  if (typeof window === "undefined") return;
  const currentHash = window.location.hash.replace(/^#/, "").trim();
  if (VALID_NAV_IDS.includes(currentHash)) {
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${window.location.search}`,
    );
  }
};

const getInitialAdminNav = () => {
  if (typeof window !== "undefined") {
    clearAdminHashFromUrl();
    const savedNav = localStorage.getItem(ADMIN_NAV_STORAGE_KEY);
    if (savedNav && VALID_NAV_IDS.includes(savedNav)) return savedNav;
  }
  return "dashboard";
};

const getTodayDateString = () => {
  const wib = getWibDateParts(new Date());
  if (!wib) return "";
  return `${wib.year}-${String(wib.month).padStart(2, "0")}-${String(wib.day).padStart(2, "0")}`;
};

const getLocalDateString = (value) => {
  if (!value) return "";
  const trimmed = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const wib = getWibDateParts(value);
  if (!wib) return trimmed.slice(0, 10);
  return `${wib.year}-${String(wib.month).padStart(2, "0")}-${String(wib.day).padStart(2, "0")}`;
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

const getMidnightExpiryIso = (daysToAdd = 30) =>
  new Date(getWibMidnightUtcMs(new Date(), daysToAdd)).toISOString();

const generateTempPassword = (length = 10) => {
  const upperChars = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const allChars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const safeLength = Math.max(8, length);
  const randomBytes = new Uint32Array(safeLength);
  window.crypto.getRandomValues(randomBytes);

  const firstChar = upperChars[randomBytes[0] % upperChars.length];
  const restChars = Array.from(
    randomBytes.slice(1),
    (n) => allChars[n % allChars.length],
  ).join("");
  return firstChar + restChars;
};

const formatVipUntilIndo = (
  value,
  isVipActive = true,
  { isDaily = false } = {},
) => {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  const dateLabel = d.toLocaleDateString("id-ID", {
    timeZone: WIB_TZ,
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const now = new Date();
  const diffMs = d.getTime() - now.getTime();
  if (diffMs > 0) {
    let remainingDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
    if (isDaily) {
      const wib = getWibDateParts(now);
      if (wib && wib.hour >= GYM_CLOSING_HOUR) {
        const tomorrowMidnightMs = getWibMidnightUtcMs(now, 1);
        if (d.getTime() > tomorrowMidnightMs) {
          remainingDays = Math.max(
            1,
            Math.round(
              (d.getTime() - tomorrowMidnightMs) / (1000 * 60 * 60 * 24),
            ),
          );
        }
      }
    }
    if (!isVipActive) {
      return `Dijeda · Sisa ${remainingDays} hari (${dateLabel})`;
    }
    return `${dateLabel} (${remainingDays} hari lagi)`;
  }
  return `${dateLabel} (Kedaluwarsa)`;
};

const formatDateTimeIndo = (value) => {
  if (!value) return "-";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleString("id-ID", {
    timeZone: WIB_TZ,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const formatDateOnlyIndo = (dateStr) => {
  if (!dateStr) return "Tanpa batas waktu";
  const cleanDate = String(dateStr).slice(0, 10);
  const d = new Date(`${cleanDate}T23:59:59+07:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("id-ID", {
    timeZone: WIB_TZ,
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

const formatHariTanggalBulan = (dateStr) => {
  if (!dateStr) return "-";
  const cleanDate = String(dateStr).slice(0, 10);
  const d = new Date(`${cleanDate}T12:00:00+07:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("id-ID", {
    timeZone: WIB_TZ,
    weekday: "long",
    day: "numeric",
    month: "long",
  });
};

const formatCheckInTimeOnly = (log) => {
  const raw = log?.check_in_time || log?.checked_in_at || log?.created_at;
  if (!raw) return "-";
  const str = String(raw).trim();

  const simpleMatch = str.match(/^(\d{1,2})[:.](\d{2})(?:[:.]\d{2})?$/);
  if (simpleMatch) {
    return `${simpleMatch[1].padStart(2, "0")}.${simpleMatch[2]}`;
  }

  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toLocaleTimeString("id-ID", {
      timeZone: WIB_TZ,
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  return str;
};

const isSundayDateString = (dateStr) => {
  if (!dateStr) return false;
  const cleanDate = String(dateStr).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) return false;
  const [y, m, d] = cleanDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() === 0;
};

const isSundayWeeklyAttendance = (log) => {
  if (!log) return false;
  const m = String(log.method || "")
    .toLowerCase()
    .trim();
  if (
    m === "home_workout" ||
    m === "sunday_code" ||
    m === "weekly_code" ||
    m === "sunday_weekly_code" ||
    m === "personal_code" ||
    m === "member_code" ||
    m.includes("home workout") ||
    m.includes("minggu") ||
    m.includes("sunday") ||
    m.includes("weekly")
  ) {
    return true;
  }
  return (
    isSundayDateString(log.check_in_date) &&
    m !== "manual_admin" &&
    m !== "qr_scan" &&
    m !== "daily_code"
  );
};

const formatAttendanceMethodLabel = (method, log = null) => {
  const m = String(method || "")
    .toLowerCase()
    .trim();
  if (
    m === "home_workout" ||
    m === "sunday_code" ||
    m === "weekly_code" ||
    m === "sunday_weekly_code" ||
    m === "personal_code" ||
    m === "member_code" ||
    m.includes("home workout") ||
    m.includes("minggu") ||
    m.includes("sunday") ||
    m.includes("weekly") ||
    (log && isSundayWeeklyAttendance(log))
  ) {
    return "Kode Mingguan Akun (Hari Minggu)";
  }
  if (m === "qr_scan" || m === "qr" || m.includes("kamera qr")) {
    return "Scan QR + GPS";
  }
  if (m === "daily_code" || m === "code" || m.includes("kode harian")) {
    return "Kode Harian + GPS";
  }
  if (m === "manual_admin") {
    return log && isSundayDateString(log.check_in_date)
      ? "Manual Admin (Hari Minggu)"
      : "Manual Admin";
  }
  return "Absensi Member (QR / Kode)";
};

const formatRupiahShort = (amount) => {
  const num = Number(amount) || 0;
  if (num >= 1_000_000) {
    return `Rp ${(num / 1_000_000).toFixed(1).replace(".", ",")} jt`;
  }
  return `Rp ${num.toLocaleString("id-ID")}`;
};

const formatRupiahFull = (amount) =>
  `Rp ${(Number(amount) || 0).toLocaleString("id-ID")}`;

const isCashPayment = (pay) =>
  String(pay?.payment_type || "").toLowerCase() === "cash" ||
  String(pay?.payment_method || "")
    .toLowerCase()
    .includes("cash");

const formatPaymentMethodLabel = (pay) => {
  const rawType = String(pay?.payment_type || "").toLowerCase();
  const rawMethod = String(pay?.payment_method || "");
  if (isCashPayment(pay)) {
    return "Tunai (Cash Kasir)";
  }
  if (rawType === "credit_card") return "Midtrans · Kartu Kredit/Debit";
  if (rawType === "bank_transfer" || rawType === "echannel") {
    return "Midtrans · Transfer Bank (VA)";
  }
  if (rawType === "qris" || rawType === "gopay" || rawType === "shopeepay") {
    return `Midtrans · ${rawType.toUpperCase()}`;
  }
  return rawMethod || "Midtrans Online";
};

const matchesTextByPrefix = (candidates = [], rawQuery = "") => {
  const q = String(rawQuery || "")
    .toLowerCase()
    .trim();
  if (!q) return true;

  return candidates.some((val) => {
    const clean = String(val || "")
      .toLowerCase()
      .trim();
    if (!clean) return false;
    if (clean.startsWith(q)) return true;
    const words = clean.split(/[\s._-]+/).filter(Boolean);
    return words.some((w) => w.startsWith(q));
  });
};

const matchesMemberQuery = (member, rawQuery) => {
  const q = String(rawQuery || "")
    .toLowerCase()
    .trim();
  if (!q) return true;
  const fullName = String(member?.full_name || "");
  const fullEmail = String(member?.email || "");
  const emailUsername = fullEmail.split("@")[0] || "";

  if (q.includes("@")) {
    return fullEmail.toLowerCase().includes(q);
  }
  return matchesTextByPrefix([fullName, emailUsername], q);
};

function AdminDropdown({
  value,
  options,
  onChange,
  placeholder = "Pilih opsi...",
  className = "",
}) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const selectedOption = options.find((opt) => opt.value === value);

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="w-full bg-[#F4F2EC] hover:bg-[#ebe7dd] border border-stone-200/80 rounded-2xl px-4 py-2.5 text-xs font-bold text-stone-800 flex items-center justify-between gap-2 transition-all cursor-pointer"
      >
        <span className="truncate">
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <svg
          className={`w-3.5 h-3.5 text-stone-500 shrink-0 transition-transform duration-200 ${
            isOpen ? "rotate-180" : ""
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

      {isOpen && (
        <div className="animate-dropdownPop absolute right-0 left-0 mt-1.5 bg-white border border-stone-200/90 rounded-2xl shadow-xl p-1.5 space-y-1 z-40 max-h-60 overflow-y-auto">
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  onChange(opt.value);
                  setIsOpen(false);
                }}
                className={`w-full px-3.5 py-2.5 rounded-xl text-left text-xs font-bold flex items-center justify-between transition-colors cursor-pointer ${
                  isSelected
                    ? "bg-[#0e4d35] text-white"
                    : "text-stone-700 hover:bg-[#E3F1EA] hover:text-[#0e4d35]"
                }`}
              >
                <span className="truncate">{opt.label}</span>
                {isSelected && <span className="text-[10px]">✓</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function AnnouncementCalendarDropdown({ valueDateStr, onChangeDateStr }) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef(null);

  const initialDate = useMemo(() => {
    if (valueDateStr && /^\d{4}-\d{2}-\d{2}$/.test(valueDateStr)) {
      const [y, m] = valueDateStr.split("-").map(Number);
      return { year: y, month: m - 1 };
    }
    const wib = getWibDateParts(new Date());
    return wib
      ? { year: wib.year, month: wib.month - 1 }
      : { year: new Date().getFullYear(), month: new Date().getMonth() };
  }, [valueDateStr]);

  const [viewYear, setViewYear] = useState(initialDate.year);
  const [viewMonth, setViewMonth] = useState(initialDate.month);

  useEffect(() => {
    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const todayStr = getTodayDateString();

  const applyPresetDays = (days) => {
    if (days === null) {
      onChangeDateStr("");
      setIsOpen(false);
      return;
    }
    const targetMs = getWibMidnightUtcMs(new Date(), days);
    const targetWib = getWibDateParts(targetMs);
    if (!targetWib) return;
    const formatted = `${targetWib.year}-${String(targetWib.month).padStart(
      2,
      "0",
    )}-${String(targetWib.day).padStart(2, "0")}`;
    onChangeDateStr(formatted);
    setViewYear(targetWib.year);
    setViewMonth(targetWib.month - 1);
    setIsOpen(false);
  };

  const monthLabel = new Date(
    Date.UTC(viewYear, viewMonth, 15),
  ).toLocaleDateString("id-ID", {
    timeZone: WIB_TZ,
    month: "long",
    year: "numeric",
  });

  const firstDayOfMonth = new Date(
    Date.UTC(viewYear, viewMonth, 1),
  ).getUTCDay();
  const startOffset = firstDayOfMonth === 0 ? 6 : firstDayOfMonth - 1;
  const daysInMonth = new Date(
    Date.UTC(viewYear, viewMonth + 1, 0),
  ).getUTCDate();

  const calendarCells = [];
  for (let i = 0; i < startOffset; i += 1) {
    calendarCells.push(null);
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    const cellDateStr = `${viewYear}-${String(viewMonth + 1).padStart(
      2,
      "0",
    )}-${String(day).padStart(2, "0")}`;
    calendarCells.push({ day, dateStr: cellDateStr });
  }

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="w-full bg-[#F4F2EC] hover:bg-[#ebe7dd] border border-stone-200/80 rounded-2xl px-4 py-2.5 text-xs font-bold text-stone-800 flex items-center justify-between gap-2 transition-all cursor-pointer"
      >
        <span className="truncate">
          {valueDateStr
            ? `Berlaku s/d ${formatDateOnlyIndo(valueDateStr)}`
            : "Tanpa batas waktu (Aktif terus)"}
        </span>
        <svg
          className={`w-3.5 h-3.5 text-stone-500 shrink-0 transition-transform duration-200 ${
            isOpen ? "rotate-180" : ""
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

      {isOpen && (
        <div className="animate-dropdownPop absolute left-0 mt-1.5 w-80 bg-white border border-stone-200/90 rounded-2xl shadow-2xl p-3.5 z-50 space-y-3">
          <div className="flex flex-wrap gap-1.5 border-b border-stone-100 pb-2.5">
            {[
              { label: "1 Hari", days: 1 },
              { label: "3 Hari", days: 3 },
              { label: "7 Hari", days: 7 },
              { label: "30 Hari", days: 30 },
              { label: "Tanpa Batas", days: null },
            ].map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => applyPresetDays(preset.days)}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-bold cursor-pointer transition-colors ${
                  preset.days === null && !valueDateStr
                    ? "bg-[#0e4d35] text-white"
                    : "bg-[#F4F2EC] hover:bg-[#E3F1EA] text-stone-700 hover:text-[#0e4d35]"
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between px-1">
            <button
              type="button"
              onClick={handlePrevMonth}
              className="w-7 h-7 rounded-lg bg-[#F4F2EC] hover:bg-stone-200 text-stone-700 text-xs font-bold flex items-center justify-center cursor-pointer"
            >
              ‹
            </button>
            <span className="text-xs font-bold text-stone-900 capitalize">
              {monthLabel}
            </span>
            <button
              type="button"
              onClick={handleNextMonth}
              className="w-7 h-7 rounded-lg bg-[#F4F2EC] hover:bg-stone-200 text-stone-700 text-xs font-bold flex items-center justify-center cursor-pointer"
            >
              ›
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center">
            {["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"].map((dName) => (
              <span
                key={dName}
                className="text-[10px] font-bold text-stone-400 py-1"
              >
                {dName}
              </span>
            ))}

            {calendarCells.map((cell, idx) => {
              if (!cell) {
                return <span key={`empty-${idx}`} className="h-7" />;
              }
              const isPast = cell.dateStr < todayStr;
              const isSelected = cell.dateStr === valueDateStr;
              const isToday = cell.dateStr === todayStr;

              return (
                <button
                  key={cell.dateStr}
                  type="button"
                  disabled={isPast}
                  onClick={() => {
                    onChangeDateStr(cell.dateStr);
                    setIsOpen(false);
                  }}
                  className={`h-7 rounded-lg text-[11px] font-bold transition-colors ${
                    isPast
                      ? "text-stone-300 cursor-not-allowed"
                      : isSelected
                        ? "bg-[#0e4d35] text-white cursor-pointer"
                        : isToday
                          ? "bg-[#E3F1EA] text-[#0e4d35] cursor-pointer"
                          : "text-stone-700 hover:bg-[#F4F2EC] cursor-pointer"
                  }`}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminDashboard({
  isAdmin = false,
  userId = "",
  adminEmail = "",
  onLogout,
}) {
  const [activeNav, setActiveNavState] = useState(getInitialAdminNav);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [dbError, setDbError] = useState("");
  const [toastMessage, setToastMessage] = useState("");
  const [printMode, setPrintMode] = useState("report");

  const [isBellOpen, setIsBellOpen] = useState(false);
  const [seenMidtransIds, setSeenMidtransIds] = useState(() => {
    try {
      const saved = localStorage.getItem("gym_admin_seen_midtrans");
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const bellDropdownRef = useRef(null);

  const [isAllTodayCheckInModalOpen, setIsAllTodayCheckInModalOpen] =
    useState(false);
  const [dashboardCheckInSearch, setDashboardCheckInSearch] = useState("");

  useEffect(() => {
    const handleOutside = (e) => {
      if (
        bellDropdownRef.current &&
        !bellDropdownRef.current.contains(e.target)
      ) {
        setIsBellOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const setActiveNav = useCallback((nextNav) => {
    const resolved = VALID_NAV_IDS.includes(nextNav) ? nextNav : "dashboard";
    setActiveNavState(resolved);
    setIsBellOpen(false);
    try {
      localStorage.setItem(ADMIN_NAV_STORAGE_KEY, resolved);
      clearAdminHashFromUrl();
    } catch {
      // Abaikan jika browser membatasi storage
    }
  }, []);

  useEffect(() => {
    clearAdminHashFromUrl();
  }, []);

  const handleAdminLogout = () => {
    clearAdminHashFromUrl();
    if (typeof onLogout === "function") {
      onLogout();
    }
  };

  const cleanAdminDisplayName = useMemo(() => {
    const raw = String(adminEmail || "").trim();
    if (!raw) return "Akses penuh";
    return raw.replace(/@gmail\.com$/i, "");
  }, [adminEmail]);

  // Data Utama
  const [members, setMembers] = useState([]);
  const [todayLogs, setTodayLogs] = useState([]);
  const [allLogs, setAllLogs] = useState([]);
  const [payments, setPayments] = useState([]);
  const [announcements, setAnnouncements] = useState([]);
  const [gymSettings, setGymSettings] = useState({
    gym_name: "GYM.",
    gym_address: "",
    whatsapp_number: "",
    operational_hours:
      "Sen–Kam 08.00–12.00 & 16.00–23.00 · Jum 08.00–11.00 & 16.00–23.00 · Sab 08.00–12.00 & 16.00–18.00 WIB · Minggu: Tutup (Latihan di rumah / gym lain)",
    instagram_url: "",
    tiktok_url: "",
    latitude: "",
    longitude: "",
    radius_meters: 80,
    auto_checkout_minutes: 120,
    gps_validation_enabled: true,
  });

  // State Halaman QR & Absensi
  const [dailySalt, setDailySalt] = useState(() => {
    const saved = localStorage.getItem(
      `gym_daily_salt_${getTodayDateString()}`,
    );
    return saved ? Number(saved) : 0;
  });
  const [activeDailyCode, setActiveDailyCode] = useState(() =>
    getDeterministicDailyCode(getTodayDateString(), 0),
  );
  const [isSyncingCode, setIsSyncingCode] = useState(false);
  const [isCheckingInManual, setIsCheckingInManual] = useState(false);
  const [manualMemberId, setManualMemberId] = useState("");
  const [manualMemberQuery, setManualMemberQuery] = useState("");
  const [isManualDropdownOpen, setIsManualDropdownOpen] = useState(false);
  const [qrAttendanceSearch, setQrAttendanceSearch] = useState("");
  const manualDropdownRef = useRef(null);
  const [chartRange, setChartRange] = useState("week");

  useEffect(() => {
    const handleOutside = (e) => {
      if (
        manualDropdownRef.current &&
        !manualDropdownRef.current.contains(e.target)
      ) {
        setIsManualDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  // State Halaman Member (VIP, Bekukan Akun, & Hapus Akun Kosong)
  const [memberFilter, setMemberFilter] = useState("all");
  const [memberSearch, setMemberSearch] = useState("");
  const [vipConfirmModal, setVipConfirmModal] = useState(null);
  const [isUpdatingVip, setIsUpdatingVip] = useState(false);
  const [suspendConfirmModal, setSuspendConfirmModal] = useState(null);
  const [suspendReasonInput, setSuspendReasonInput] = useState("");
  const [isUpdatingSuspend, setIsUpdatingSuspend] = useState(false);
  const [deleteMemberModal, setDeleteMemberModal] = useState(null);
  const [isDeletingMember, setIsDeletingMember] = useState(false);
  const [resetPasswordModal, setResetPasswordModal] = useState(null);
  const [newPasswordInput, setNewPasswordInput] = useState("");
  const [confirmPasswordInput, setConfirmPasswordInput] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [resetPasswordError, setResetPasswordError] = useState("");
  const [isResettingPassword, setIsResettingPassword] = useState(false);

  // State Halaman Pengumuman
  const [annTitle, setAnnTitle] = useState("");
  const [annTag, setAnnTag] = useState("INFO GYM");
  const [annTarget, setAnnTarget] = useState("home");
  const [annExpireDate, setAnnExpireDate] = useState("");
  const [annContent, setAnnContent] = useState("");
  const [isSavingAnn, setIsSavingAnn] = useState(false);

  // State Halaman Membership & Pembayaran
  const [paymentSearch, setPaymentSearch] = useState("");
  const [paymentStatusFilter, setPaymentStatusFilter] = useState("all");
  const [paymentConfirmModal, setPaymentConfirmModal] = useState(null);
  const [receiptPreview, setReceiptPreview] = useState(null);
  const [isProcessingPaymentAction, setIsProcessingPaymentAction] =
    useState(false);

  // State Halaman Laporan
  const [reportPeriod, setReportPeriod] = useState("month");
  const [reportTab, setReportTab] = useState("finance");
  const [isReportTableExpanded, setIsReportTableExpanded] = useState(false);

  useEffect(() => {
    setIsReportTableExpanded(false);
  }, [reportPeriod, reportTab]);

  // State Halaman Pengaturan
  const [isGettingGps, setIsGettingGps] = useState(false);
  const [isSavingSettings, setIsSavingSettings] = useState(false);

  const dailySaltRef = useRef(dailySalt);
  const fetchSeqRef = useRef(0);
  const toastTimerRef = useRef(null);

  useEffect(() => {
    dailySaltRef.current = dailySalt;
  }, [dailySalt]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const showToast = useCallback((msg) => {
    setToastMessage(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMessage(""), 3400);
  }, []);

  const ensureDailyCodeInDb = useCallback(
    async (codeToSync) => {
      try {
        const today = getTodayDateString();
        const { data: existing, error: existingErr } = await supabase
          .from("gym_qr_sessions")
          .select("*")
          .eq("valid_date", today)
          .eq("is_active", true)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (existingErr) {
          console.error("Gagal membaca kode harian:", existingErr.message);
          return;
        }

        if (existing?.qr_token) {
          setActiveDailyCode(existing.qr_token);
          return;
        }

        const { data: inserted, error: insertErr } = await supabase
          .from("gym_qr_sessions")
          .insert([
            {
              qr_token: codeToSync,
              location_name: "Resepsionis Utama",
              is_active: true,
              valid_date: today,
              created_by: userId || null,
            },
          ])
          .select()
          .maybeSingle();

        if (insertErr) {
          console.error("Gagal membuat kode harian:", insertErr.message);
          return;
        }

        if (inserted?.qr_token) {
          setActiveDailyCode(inserted.qr_token);
        }
      } catch (err) {
        console.error("Sinkronisasi kode harian:", err);
      }
    },
    [userId],
  );

  const ensureFreshSession = useCallback(async () => {
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const expiresAtMs = (session?.expires_at || 0) * 1000;
      if (session && expiresAtMs - Date.now() < 120_000) {
        await supabase.auth.refreshSession();
      }
    } catch {
      // Abaikan jika refresh berjalan di latar belakang
    }
  }, []);

  const fetchAllRows = async (buildQuery, pageSize = 1000) => {
    const allRows = [];
    let from = 0;
    while (true) {
      const { data, error } = await buildQuery().range(
        from,
        from + pageSize - 1,
      );
      if (error) return { data: null, error };
      if (!data || data.length === 0) break;
      allRows.push(...data);
      if (data.length < pageSize) break;
      from += pageSize;
    }
    return { data: allRows, error: null };
  };

  const fetchAllAdminData = useCallback(
    async (silent = false) => {
      if (!isAdmin) return;
      const seq = ++fetchSeqRef.current;
      if (!silent) setIsLoading(true);
      setDbError("");

      try {
        await ensureFreshSession();
        if (seq !== fetchSeqRef.current) return;
        const today = getTodayDateString();

        const runQueries = async () =>
          Promise.all([
            fetchAllRows(() =>
              supabase
                .from("profiles")
                .select("*")
                .neq("role", "admin")
                .order("created_at", { ascending: false }),
            ),
            fetchAllRows(() =>
              supabase
                .from("gym_attendance_logs")
                .select("*")
                .eq("check_in_date", today)
                .order("created_at", { ascending: false }),
            ),
            fetchAllRows(() =>
              supabase
                .from("gym_attendance_logs")
                .select("*")
                .order("created_at", { ascending: false }),
            ),
            fetchAllRows(() =>
              supabase
                .from("gym_payments")
                .select("*")
                .order("created_at", { ascending: false }),
            ),
            supabase
              .from("gym_announcements")
              .select("*")
              .order("created_at", { ascending: false }),
            supabase
              .from("gym_settings")
              .select(GYM_SETTINGS_COLUMNS)
              .eq("id", 1)
              .maybeSingle(),
          ]);

        let [
          membersRes,
          todayLogsRes,
          allLogsRes,
          paymentsRes,
          annRes,
          settingsRes,
        ] = await runQueries();

        const rawErrors = [
          membersRes.error,
          todayLogsRes.error,
          allLogsRes.error,
          paymentsRes.error,
          annRes.error,
          settingsRes.error,
        ].filter(Boolean);

        if (
          rawErrors.some((err) =>
            String(err.message || "")
              .toLowerCase()
              .includes("jwt"),
          )
        ) {
          await supabase.auth.refreshSession();
          [
            membersRes,
            todayLogsRes,
            allLogsRes,
            paymentsRes,
            annRes,
            settingsRes,
          ] = await runQueries();
        }

        if (seq !== fetchSeqRef.current) return;

        const finalErrors = [
          membersRes.error,
          todayLogsRes.error,
          allLogsRes.error,
          paymentsRes.error,
          annRes.error,
          settingsRes.error,
        ].filter(Boolean);

        if (finalErrors.length > 0) {
          setDbError(`Kendala memuat data: ${finalErrors[0].message}`);
        }

        if (!membersRes.error) setMembers(membersRes.data || []);
        if (!todayLogsRes.error) setTodayLogs(todayLogsRes.data || []);
        if (!allLogsRes.error) setAllLogs(allLogsRes.data || []);
        if (!paymentsRes.error) setPayments(paymentsRes.data || []);
        if (!annRes.error) setAnnouncements(annRes.data || []);

        const fallbackAddress = localStorage.getItem("gym_saved_address") || "";
        if (!silent && !settingsRes.error && settingsRes.data) {
          setGymSettings({
            gym_name: settingsRes.data.gym_name || "GYM.",
            gym_address:
              settingsRes.data.gym_address !== undefined &&
              settingsRes.data.gym_address !== null
                ? settingsRes.data.gym_address
                : fallbackAddress,
            whatsapp_number: settingsRes.data.whatsapp_number || "",
            instagram_url: settingsRes.data.instagram_url || "",
            tiktok_url: settingsRes.data.tiktok_url || "",
            operational_hours:
              settingsRes.data.operational_hours ||
              "Sen–Kam 08.00–12.00 & 16.00–23.00 · Jum 08.00–11.00 & 16.00–23.00 · Sab 08.00–12.00 & 16.00–18.00 WIB · Minggu: Tutup (Latihan di rumah / gym lain)",
            latitude: settingsRes.data.latitude ?? "",
            longitude: settingsRes.data.longitude ?? "",
            radius_meters: settingsRes.data.radius_meters ?? 80,
            auto_checkout_minutes:
              settingsRes.data.auto_checkout_minutes ?? 120,
            gps_validation_enabled:
              settingsRes.data.gps_validation_enabled !== undefined &&
              settingsRes.data.gps_validation_enabled !== null
                ? Boolean(settingsRes.data.gps_validation_enabled)
                : true,
          });
        }

        const savedTodaySalt = localStorage.getItem(`gym_daily_salt_${today}`);
        const effectiveSalt = savedTodaySalt ? Number(savedTodaySalt) || 0 : 0;
        if (effectiveSalt !== dailySaltRef.current) {
          dailySaltRef.current = effectiveSalt;
          setDailySalt(effectiveSalt);
        }
        const defaultCode = getDeterministicDailyCode(today, effectiveSalt);
        await ensureDailyCodeInDb(defaultCode);
      } catch (err) {
        console.error("Gagal memuat dashboard admin:", err);
        if (!silent && seq === fetchSeqRef.current) {
          setDbError("Terjadi kendala saat menghubungkan ke server.");
        }
      } finally {
        if (!silent && seq === fetchSeqRef.current) setIsLoading(false);
      }
    },
    [isAdmin, ensureDailyCodeInDb, ensureFreshSession],
  );

  useEffect(() => {
    fetchAllAdminData(false);

    let realtimeTimer = null;
    const scheduleSilentRefresh = () => {
      if (realtimeTimer) clearTimeout(realtimeTimer);
      realtimeTimer = setTimeout(() => {
        fetchAllAdminData(true);
      }, 600);
    };

    const attendanceChannel = supabase
      .channel("admin-gym-attendance-sync")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "gym_attendance_logs" },
        scheduleSilentRefresh,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "gym_payments" },
        scheduleSilentRefresh,
      )
      .subscribe();

    const interval = setInterval(() => {
      fetchAllAdminData(true);
    }, 20000);

    return () => {
      if (realtimeTimer) clearTimeout(realtimeTimer);
      clearInterval(interval);
      supabase.removeChannel(attendanceChannel);
    };
  }, [fetchAllAdminData]);

  // ==================== KALKULASI KPI & NOTIFIKASI REAL-TIME ====================
  const nowMs = Date.now();
  const todayStr = getTodayDateString();
  const currentMonthPrefix = todayStr.slice(0, 7);
  const isSundayToday = isSundayDateString(todayStr);

  const autoTimeoutMs =
    (Number(gymSettings.auto_checkout_minutes) || 120) * 60 * 1000;

  const isLogStillInside = useCallback(
    (log) => {
      if (!log || log.status === "checked_out" || log.checked_out_at) {
        return false;
      }
      const checkInTs = new Date(log.checked_in_at || log.created_at).getTime();
      if (!Number.isNaN(checkInTs) && Date.now() - checkInTs > autoTimeoutMs) {
        return false;
      }
      return true;
    },
    [autoTimeoutMs],
  );

  const currentlyInsideLogs = todayLogs.filter(isLogStillInside);

  const insideCount = currentlyInsideLogs.length;
  const sevenDaysAgoMs = nowMs - 7 * 24 * 60 * 60 * 1000;
  const newAccountsThisWeek = members.filter(
    (m) => new Date(m.created_at).getTime() >= sevenDaysAgoMs,
  ).length;

  const vipMembersCount = members.filter(
    (m) => isMemberVipActive(m) && !m.is_suspended,
  ).length;

  const monthlyRevenue = payments
    .filter(
      (p) =>
        PAID_STATUSES.includes(String(p.status || "").toLowerCase()) &&
        getLocalDateString(p.created_at).startsWith(currentMonthPrefix),
    )
    .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

  const monthlyLogsCount = allLogs.filter((l) =>
    String(l.check_in_date || "").startsWith(currentMonthPrefix),
  ).length;

  // Notifikasi, badge sidebar, dan tugas admin hanya menghitung CASH pending
  const pendingPayments = payments.filter(
    (p) =>
      String(p.status || "").toLowerCase() === "pending" && isCashPayment(p),
  );

  const unreadMidtransToday = payments.filter((p) => {
    const statusLower = String(p.status || "").toLowerCase();
    const isPaid = PAID_STATUSES.includes(statusLower);
    const isCash = isCashPayment(p);
    const isToday = getLocalDateString(p.created_at) === todayStr;
    const txKey = String(p.id || p.order_id);
    return isPaid && !isCash && isToday && !seenMidtransIds.includes(txKey);
  });

  const totalBellNotifications =
    pendingPayments.length + unreadMidtransToday.length;

  const handleMarkMidtransSeen = () => {
    const newIds = Array.from(
      new Set([
        ...seenMidtransIds,
        ...unreadMidtransToday.map((p) => String(p.id || p.order_id)),
      ]),
    );
    setSeenMidtransIds(newIds);
    try {
      localStorage.setItem("gym_admin_seen_midtrans", JSON.stringify(newIds));
    } catch {
      // Abaikan
    }
  };

  // Kalkulasi Grafik Kunjungan
  const wibNow = getWibDateParts(new Date());
  const currentDow = wibNow
    ? new Date(Date.UTC(wibNow.year, wibNow.month - 1, wibNow.day)).getUTCDay()
    : new Date().getDay();
  const diffToMonday = currentDow === 0 ? 6 : currentDow - 1;
  const mondayUtc = wibNow
    ? new Date(
        Date.UTC(wibNow.year, wibNow.month - 1, wibNow.day - diffToMonday),
      )
    : new Date();
  const startOfWeekStr = `${mondayUtc.getUTCFullYear()}-${String(
    mondayUtc.getUTCMonth() + 1,
  ).padStart(2, "0")}-${String(mondayUtc.getUTCDate()).padStart(2, "0")}`;

  const filteredChartLogs = allLogs.filter((l) => {
    if (!l.check_in_date) return false;
    if (chartRange === "week") {
      return l.check_in_date >= startOfWeekStr;
    }
    return l.check_in_date.startsWith(currentMonthPrefix);
  });

  const dayLabels = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];
  const dailyChartData = dayLabels.map((label, idx) => {
    const targetDow = idx === 6 ? 0 : idx + 1;
    const count = filteredChartLogs.filter((l) => {
      const cleanDate = String(l.check_in_date || "").slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) return false;
      const [y, m, d] = cleanDate.split("-").map(Number);
      return new Date(Date.UTC(y, m - 1, d)).getUTCDay() === targetDow;
    }).length;
    const isToday = currentDow === targetDow;
    return { label, count, isToday };
  });
  const maxChartVal = Math.max(10, ...dailyChartData.map((d) => d.count));

  // ==================== FILTER & DATA HALAMAN LAPORAN ====================
  const reportPayments = useMemo(() => {
    return payments.filter((p) => {
      const isPaid = PAID_STATUSES.includes(
        String(p.status || "").toLowerCase(),
      );
      if (!isPaid) return false;
      const createdLocal = getLocalDateString(p.created_at);
      if (reportPeriod === "today") return createdLocal === todayStr;
      if (reportPeriod === "month")
        return createdLocal.startsWith(currentMonthPrefix);
      return true;
    });
  }, [payments, reportPeriod, todayStr, currentMonthPrefix]);

  const reportLogs = useMemo(() => {
    return allLogs.filter((l) => {
      const dStr = String(l.check_in_date || "");
      if (reportPeriod === "today") return dStr === todayStr;
      if (reportPeriod === "month") return dStr.startsWith(currentMonthPrefix);
      return true;
    });
  }, [allLogs, reportPeriod, todayStr, currentMonthPrefix]);

  const reportRevenueTotal = useMemo(
    () => reportPayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0),
    [reportPayments],
  );

  const packageBreakdown = useMemo(() => {
    const groups = [
      {
        id: "new_member",
        label: "Member Baru",
        desc: "Paket registrasi + bulan ke-1",
        count: 0,
        total: 0,
      },
      {
        id: "renewal",
        label: "Member Lama",
        desc: "Perpanjangan bulanan",
        count: 0,
        total: 0,
      },
      {
        id: "daily",
        label: "Harian (Visit)",
        desc: "Tiket akses kunjungan harian",
        count: 0,
        total: 0,
      },
    ];

    reportPayments.forEach((p) => {
      const nameLower = String(p.plan_name || "").toLowerCase();
      const amt = Number(p.amount) || 0;
      if (nameLower.includes("member lama")) {
        groups[1].count += 1;
        groups[1].total += amt;
      } else if (nameLower.includes("harian")) {
        groups[2].count += 1;
        groups[2].total += amt;
      } else {
        groups[0].count += 1;
        groups[0].total += amt;
      }
    });

    return groups;
  }, [reportPayments]);

  const reportPeriodLabel =
    reportPeriod === "today"
      ? `Hari Ini (${todayStr})`
      : reportPeriod === "month"
        ? `Bulan Ini (${currentMonthPrefix})`
        : "Semua Waktu";

  const activeReportListCount =
    reportTab === "finance" ? reportPayments.length : reportLogs.length;

  const displayedReportPayments = isReportTableExpanded
    ? reportPayments
    : reportPayments.slice(0, 5);

  const displayedReportLogs = isReportTableExpanded
    ? reportLogs
    : reportLogs.slice(0, 5);

  // ==================== EXPORT EXCEL (.XLS) & PRINT ====================
  const escapeExcelHtml = (raw) => {
    const str = String(raw ?? "");
    const safe = /^[=+\-@\t\r]/.test(str) && str !== "-" ? `'${str}` : str;
    return safe
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  };

  const handleExportExcel = () => {
    const reportHtml = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
      <head><meta charset="UTF-8" /></head>
      <body>
        <h2>LAPORAN OPERASIONAL ${escapeExcelHtml(gymSettings.gym_name)} — ${escapeExcelHtml(reportPeriodLabel)}</h2>
        <table border="1">
          <tr><th>Total Pendapatan</th><th>Transaksi Lunas</th><th>Total Kunjungan Bulan Ini</th><th>Member VIP Aktif</th></tr>
          <tr><td>Rp ${reportRevenueTotal.toLocaleString("id-ID")}</td><td>${reportPayments.length} transaksi</td><td>${monthlyLogsCount} kunjungan</td><td>${vipMembersCount} dari ${members.length} akun</td></tr>
        </table>
        <br/>
        <h3>RINCIAN TRANSAKSI KEUANGAN (${escapeExcelHtml(reportPeriodLabel)})</h3>
        <table border="1">
          <tr><th>No. Invoice</th><th>Tanggal</th><th>Nama Member</th><th>Paket</th><th>Metode</th><th>Nominal</th></tr>
          ${
            reportPayments.length === 0
              ? `<tr><td colspan="6">Belum ada transaksi lunas pada periode ini</td></tr>`
              : reportPayments
                  .map(
                    (p) =>
                      `<tr><td>${escapeExcelHtml(p.order_id || "-")}</td><td>${escapeExcelHtml(formatDateTimeIndo(p.created_at))}</td><td>${escapeExcelHtml(p.member_name || "-")}</td><td>${escapeExcelHtml(p.plan_name || "-")}</td><td>${escapeExcelHtml(formatPaymentMethodLabel(p))}</td><td>Rp ${(Number(p.amount) || 0).toLocaleString("id-ID")}</td></tr>`,
                  )
                  .join("")
          }
        </table>
        <br/>
        <h3>DAFTAR KEHADIRAN (${escapeExcelHtml(reportPeriodLabel)})</h3>
        <table border="1">
          <tr><th>Tanggal</th><th>Nama Member</th><th>Email</th><th>Status VIP</th><th>Jam Masuk</th><th>Metode</th></tr>
          ${
            reportLogs.length === 0
              ? `<tr><td colspan="6">Belum ada kehadiran pada periode ini</td></tr>`
              : reportLogs
                  .map(
                    (l) => `<tr>
                      <td>${escapeExcelHtml(formatHariTanggalBulan(l.check_in_date))}</td>
                      <td>${escapeExcelHtml(l.member_name)}</td>
                      <td>${escapeExcelHtml(l.member_email || "-")}</td>
                      <td>${l.is_vip ? "VIP" : "Gratis"}</td>
                      <td>${escapeExcelHtml(formatCheckInTimeOnly(l))}</td>
                      <td>${escapeExcelHtml(
                        `${formatAttendanceMethodLabel(l.method, l)}${
                          isSundayWeeklyAttendance(l) && l.qr_token_used
                            ? ` (${l.qr_token_used})`
                            : ""
                        }`,
                      )}</td>
                    </tr>`,
                  )
                  .join("")
          }
        </table>
      </body>
      </html>
    `;

    const blob = new Blob([reportHtml], {
      type: "application/vnd.ms-excel;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `Laporan-GYM-${reportPeriod}-${todayStr}.xls`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast("Laporan Excel berhasil diunduh!");
  };

  const handlePrintQrPoster = () => {
    setPrintMode("qr");
    setTimeout(() => {
      window.print();
    }, 150);
  };

  const handlePrintReportPdf = () => {
    const wasExpanded = isReportTableExpanded;
    setPrintMode("report");
    if (!wasExpanded) setIsReportTableExpanded(true);
    const restoreAfterPrint = () => {
      if (!wasExpanded) setIsReportTableExpanded(false);
      window.removeEventListener("afterprint", restoreAfterPrint);
    };
    window.addEventListener("afterprint", restoreAfterPrint);
    setTimeout(() => {
      window.print();
    }, 180);
  };

  // ==================== HANDLER KODE HARIAN & ABSENSI ====================
  const handleRegenerateDailyCode = async () => {
    setIsSyncingCode(true);
    try {
      await ensureFreshSession();
      const today = getTodayDateString();
      let nextSalt = dailySaltRef.current + 1 + Math.floor(Math.random() * 50);
      let nextCode = getDeterministicDailyCode(today, nextSalt);
      let attempt = 1;
      while (nextCode === activeDailyCode && attempt < 10) {
        nextSalt += 1 + attempt;
        nextCode = getDeterministicDailyCode(today, nextSalt);
        attempt += 1;
      }

      const { data: activeRows, error: fetchActiveErr } = await supabase
        .from("gym_qr_sessions")
        .select("id")
        .eq("is_active", true);

      if (fetchActiveErr) {
        showToast(`Gagal membaca kode aktif: ${fetchActiveErr.message}`);
        return;
      }

      const prevActiveIds = (activeRows || []).map((r) => r.id);
      if (prevActiveIds.length > 0) {
        const { error: deactivateErr } = await supabase
          .from("gym_qr_sessions")
          .update({ is_active: false })
          .in("id", prevActiveIds);

        if (deactivateErr) {
          showToast(`Gagal menonaktifkan kode lama: ${deactivateErr.message}`);
          return;
        }
      }

      const { data, error } = await supabase
        .from("gym_qr_sessions")
        .insert([
          {
            qr_token: nextCode,
            location_name: "Resepsionis Utama",
            is_active: true,
            valid_date: today,
            created_by: userId || null,
          },
        ])
        .select()
        .single();

      if (!error && data) {
        dailySaltRef.current = nextSalt;
        setDailySalt(nextSalt);
        localStorage.setItem(`gym_daily_salt_${today}`, String(nextSalt));
        setActiveDailyCode(data.qr_token);
        showToast(`Kode harian diperbarui menjadi ${data.qr_token}`);
      } else if (error) {
        if (prevActiveIds.length > 0) {
          await supabase
            .from("gym_qr_sessions")
            .update({ is_active: true })
            .in("id", prevActiveIds);
        }
        showToast(`Gagal memperbarui kode: ${error.message}`);
      }
    } finally {
      setIsSyncingCode(false);
    }
  };

  const manualFilteredMembers = useMemo(() => {
    return members.filter(
      (m) => !m.is_suspended && matchesMemberQuery(m, manualMemberQuery),
    );
  }, [members, manualMemberQuery]);

  const filteredQrTodayLogs = useMemo(() => {
    if (!qrAttendanceSearch.trim()) return todayLogs;
    return todayLogs.filter((l) => {
      const emailUser = String(l.member_email || "").split("@")[0];
      return matchesTextByPrefix(
        [l.member_name, emailUser],
        qrAttendanceSearch,
      );
    });
  }, [todayLogs, qrAttendanceSearch]);

  const filteredDashboardModalLogs = useMemo(() => {
    if (!dashboardCheckInSearch.trim()) return todayLogs;
    return todayLogs.filter((l) => {
      const emailUser = String(l.member_email || "").split("@")[0];
      return matchesTextByPrefix(
        [l.member_name, emailUser],
        dashboardCheckInSearch,
      );
    });
  }, [todayLogs, dashboardCheckInSearch]);

  const handleManualCheckIn = async (e) => {
    e.preventDefault();
    if (!manualMemberId || isCheckingInManual) return;
    const targetMember = members.find((m) => m.id === manualMemberId);
    if (!targetMember) return;

    if (targetMember.is_suspended) {
      showToast(
        `Akun ${targetMember.full_name || targetMember.email} sedang dibekukan dan tidak dapat check-in.`,
      );
      return;
    }

    const alreadyInside = currentlyInsideLogs.some(
      (l) => l.user_id === targetMember.id,
    );
    if (alreadyInside) {
      showToast(
        `${targetMember.full_name || targetMember.email} masih tercatat di dalam gym.`,
      );
      return;
    }

    setIsCheckingInManual(true);
    try {
      await ensureFreshSession();
      const timeString = new Date().toLocaleTimeString("id-ID", {
        timeZone: WIB_TZ,
        hour: "2-digit",
        minute: "2-digit",
      });

      const { data, error } = await supabase
        .from("gym_attendance_logs")
        .insert([
          {
            user_id: targetMember.id,
            member_name:
              targetMember.full_name || targetMember.email || "Member Gym",
            member_email: targetMember.email || "",
            is_vip: isMemberVipActive(targetMember),
            check_in_date: getTodayDateString(),
            check_in_time: timeString,
            checked_in_at: new Date().toISOString(),
            status: "inside",
            method: "manual_admin",
            qr_token_used: isSundayToday ? "MINGGU-ADMIN" : activeDailyCode,
          },
        ])
        .select()
        .single();

      if (error) {
        showToast(`Gagal check-in: ${error.message}`);
      } else if (data) {
        setTodayLogs((prev) =>
          prev.some((x) => x.id === data.id) ? prev : [data, ...prev],
        );
        setAllLogs((prev) =>
          prev.some((x) => x.id === data.id) ? prev : [data, ...prev],
        );
        setManualMemberId("");
        setManualMemberQuery("");
        showToast(`Check-in berhasil untuk ${data.member_name}`);
      }
    } finally {
      setIsCheckingInManual(false);
    }
  };

  const handleForceCheckOut = async (logId) => {
    await ensureFreshSession();
    const nowIso = new Date().toISOString();
    const { data: updatedLog, error } = await supabase
      .from("gym_attendance_logs")
      .update({
        status: "checked_out",
        checked_out_at: nowIso,
        exit_reason: "admin_checkout",
      })
      .eq("id", logId)
      .eq("status", "inside")
      .select("id")
      .maybeSingle();

    if (error) {
      showToast(`Gagal menandai keluar: ${error.message}`);
      return;
    }
    if (!updatedLog) {
      showToast("Member sudah check-out atau akses ditolak.");
      return;
    }

    const applyCheckout = (item) =>
      item.id === logId
        ? {
            ...item,
            status: "checked_out",
            checked_out_at: nowIso,
            exit_reason: "admin_checkout",
          }
        : item;

    setTodayLogs((prev) => prev.map(applyCheckout));
    setAllLogs((prev) => prev.map(applyCheckout));
    showToast("Member ditandai sudah keluar gym.");
  };

  const syncMemberHomeVipFlag = useCallback(async (targetUserId, nextVip) => {
    if (!targetUserId) return;
    try {
      const { data: existingHome, error: fetchErr } = await supabase
        .from("user_home_states")
        .select("user_id")
        .eq("user_id", targetUserId)
        .maybeSingle();

      if (fetchErr) {
        console.error(
          "Gagal membaca user_home_states member:",
          fetchErr.message,
        );
        return;
      }

      if (existingHome) {
        const { error: updateErr } = await supabase
          .from("user_home_states")
          .update({ is_vip: nextVip })
          .eq("user_id", targetUserId);
        if (updateErr) {
          console.error(
            "Gagal memperbarui flag VIP user_home_states:",
            updateErr.message,
          );
        }
      }
    } catch (err) {
      console.error("Sinkronisasi flag VIP user_home_states:", err);
    }
  }, []);

  // ==================== HANDLER KONFIRMASI TOGGLE VIP MEMBER ====================
  const handleConfirmToggleVip = async () => {
    if (!vipConfirmModal || isUpdatingVip) return;
    const { member, nextVip } = vipConfirmModal;
    const isStillRemaining =
      Boolean(member.vip_until) &&
      new Date(member.vip_until).getTime() > Date.now();
    setIsUpdatingVip(true);

    try {
      await ensureFreshSession();
      if (nextVip && !isStillRemaining) {
        showToast(
          "Masa aktif VIP member ini sudah habis. Perbarui lewat transaksi baru.",
        );
        return;
      }
      const nextExpiry = isStillRemaining ? member.vip_until : null;

      const { data: updatedRow, error } = await supabase
        .from("profiles")
        .update({
          is_vip: nextVip,
          vip_until: nextExpiry,
          updated_at: new Date().toISOString(),
        })
        .eq("id", member.id)
        .select("id")
        .maybeSingle();

      if (error) {
        showToast(`Gagal mengubah status VIP: ${error.message}`);
      } else if (!updatedRow) {
        showToast(
          "Perubahan status VIP tidak tersimpan. Pastikan hak akses admin aktif.",
        );
      } else {
        await syncMemberHomeVipFlag(member.id, nextVip);

        setMembers((prev) =>
          prev.map((m) =>
            m.id === member.id
              ? { ...m, is_vip: nextVip, vip_until: nextExpiry }
              : m,
          ),
        );
        showToast(
          nextVip
            ? `Akses VIP milik ${member.full_name || member.email} berhasil diaktifkan kembali.`
            : `Akses VIP milik ${member.full_name || member.email} berhasil dijeda.`,
        );
      }
    } finally {
      setIsUpdatingVip(false);
      setVipConfirmModal(null);
    }
  };

  // ==================== HANDLER BEKUKAN / PULIHKAN AKUN MEMBER ====================
  const handleConfirmSuspendMember = async () => {
    if (!suspendConfirmModal || isUpdatingSuspend) return;
    const { member, nextSuspended } = suspendConfirmModal;
    setIsUpdatingSuspend(true);

    try {
      await ensureFreshSession();
      const cleanedReason = nextSuspended
        ? suspendReasonInput.trim() || "Pelanggaran tata tertib gym"
        : null;
      const suspendedAt = nextSuspended ? new Date().toISOString() : null;

      const { data: updatedRow, error } = await supabase
        .from("profiles")
        .update({
          is_suspended: nextSuspended,
          suspended_reason: cleanedReason,
          suspended_at: suspendedAt,
          updated_at: new Date().toISOString(),
        })
        .eq("id", member.id)
        .select("id")
        .maybeSingle();

      if (error) {
        showToast(`Gagal memperbarui status akun: ${error.message}`);
      } else if (!updatedRow) {
        showToast("Perubahan status akun ditolak atau data tidak ditemukan.");
      } else {
        setMembers((prev) =>
          prev.map((m) =>
            m.id === member.id
              ? {
                  ...m,
                  is_suspended: nextSuspended,
                  suspended_reason: cleanedReason,
                  suspended_at: suspendedAt,
                }
              : m,
          ),
        );
        showToast(
          nextSuspended
            ? `Akun milik ${member.full_name || member.email} berhasil dibekukan.`
            : `Akun milik ${member.full_name || member.email} berhasil dipulihkan.`,
        );
      }
    } finally {
      setIsUpdatingSuspend(false);
      setSuspendConfirmModal(null);
      setSuspendReasonInput("");
    }
  };

  // ==================== HANDLER HAPUS AKUN KOSONG (TANPA AKTIVITAS) ====================
  const handleConfirmDeleteEmptyMember = async () => {
    if (!deleteMemberModal || isDeletingMember) return;
    const target = deleteMemberModal;
    setIsDeletingMember(true);

    try {
      await ensureFreshSession();
      const { error } = await supabase.rpc("admin_delete_empty_member", {
        target_user_id: target.id,
      });

      if (error) {
        showToast(`Gagal menghapus akun: ${error.message}`);
      } else {
        setMembers((prev) => prev.filter((m) => m.id !== target.id));
        showToast(
          `Akun kosong milik ${target.full_name || target.email} berhasil dihapus permanen.`,
        );
      }
    } finally {
      setIsDeletingMember(false);
      setDeleteMemberModal(null);
    }
  };

  // ==================== HANDLER RESET PASSWORD MEMBER ====================
  const openResetPasswordModal = (member) => {
    setResetPasswordModal(member);
    setNewPasswordInput("");
    setConfirmPasswordInput("");
    setShowNewPassword(false);
    setResetPasswordError("");
  };

  const closeResetPasswordModal = () => {
    if (isResettingPassword) return;
    setResetPasswordModal(null);
    setNewPasswordInput("");
    setConfirmPasswordInput("");
    setShowNewPassword(false);
    setResetPasswordError("");
  };

  const handleGenerateTempPassword = () => {
    const tempPassword = generateTempPassword(10);
    setNewPasswordInput(tempPassword);
    setConfirmPasswordInput(tempPassword);
    setShowNewPassword(true);
    setResetPasswordError("");
  };

  const handleCopyTempPassword = async () => {
    if (!newPasswordInput) return;
    try {
      await navigator.clipboard.writeText(newPasswordInput);
      showToast("Password sementara disalin ke clipboard.");
    } catch {
      showToast("Gagal menyalin otomatis. Silakan salin manual.");
    }
  };

  const handleConfirmResetPassword = async (e) => {
    e.preventDefault();
    if (!resetPasswordModal || isResettingPassword) return;

    setResetPasswordError("");

    if (!newPasswordInput) {
      setResetPasswordError("Password baru wajib diisi.");
      return;
    }
    const passwordBytes = new TextEncoder().encode(newPasswordInput).length;
    if (newPasswordInput.length < 8) {
      setResetPasswordError("Password baru minimal 8 karakter.");
      return;
    }
    if (passwordBytes > 72) {
      setResetPasswordError("Password baru maksimal 72 byte.");
      return;
    }
    if (!/^[A-Z]/.test(newPasswordInput)) {
      setResetPasswordError("Password baru harus diawali huruf besar (A–Z).");
      return;
    }
    if (newPasswordInput !== confirmPasswordInput) {
      setResetPasswordError("Konfirmasi password tidak cocok.");
      return;
    }

    setIsResettingPassword(true);
    try {
      await ensureFreshSession();

      const { data, error } = await supabase.functions.invoke(
        "admin-reset-password",
        {
          body: {
            targetUserId: resetPasswordModal.id,
            newPassword: newPasswordInput,
          },
        },
      );

      if (error) {
        let errMsg = error.message || "Gagal mereset password member.";
        try {
          if (error.context && typeof error.context.json === "function") {
            const errBody = await error.context.json();
            if (errBody?.error) errMsg = errBody.error;
          }
        } catch {
          // Gunakan pesan error default
        }
        setResetPasswordError(errMsg);
        return;
      }

      if (data?.error) {
        setResetPasswordError(data.error);
        return;
      }

      showToast(
        `Password milik ${resetPasswordModal.full_name || resetPasswordModal.email} berhasil direset.`,
      );
      setResetPasswordModal(null);
      setNewPasswordInput("");
      setConfirmPasswordInput("");
      setShowNewPassword(false);
      setResetPasswordError("");
    } catch (err) {
      setResetPasswordError(
        err?.message || "Terjadi kendala koneksi saat mereset password.",
      );
    } finally {
      setIsResettingPassword(false);
    }
  };

  // ==================== HANDLER VERIFIKASI & TOLAK PEMBAYARAN (KHUSUS CASH) ====================
  const handleConfirmPaymentAction = async () => {
    if (!paymentConfirmModal || isProcessingPaymentAction) return;
    const { payment, action } = paymentConfirmModal;

    if (!isCashPayment(payment)) {
      showToast(
        "Transaksi Midtrans diproses otomatis oleh sistem, bukan verifikasi manual admin.",
      );
      setPaymentConfirmModal(null);
      return;
    }

    setIsProcessingPaymentAction(true);

    try {
      await ensureFreshSession();

      if (action === "verify") {
        // Biarkan trigger DB handle_verified_gym_payment() yang menghitung akumulasi vip_until & durasi final
        const { data: updatedPay, error: payErr } = await supabase
          .from("gym_payments")
          .update({ status: "verified" })
          .eq("id", payment.id)
          .eq("status", "pending")
          .select("*")
          .maybeSingle();

        if (payErr) {
          showToast(`Gagal memverifikasi pembayaran: ${payErr.message}`);
        } else if (!updatedPay) {
          showToast("Transaksi ini sudah diproses sebelumnya.");
          await fetchAllAdminData(true);
        } else {
          if (payment.user_id) {
            await syncMemberHomeVipFlag(payment.user_id, true);
          }

          await fetchAllAdminData(true);
          const isDailyOrder = isDailyPlanName(updatedPay.plan_name);
          showToast(
            updatedPay.vip_until
              ? `Pembayaran tunai dikonfirmasi! ${
                  isDailyOrder ? "Member Harian" : "VIP"
                } aktif s/d ${formatVipUntilIndo(updatedPay.vip_until, true, {
                  isDaily: isDailyOrder,
                })}.`
              : "Pembayaran tunai dikonfirmasi & akses member aktif!",
          );
        }
      } else {
        const { data: rejectedPay, error: rejectErr } = await supabase
          .from("gym_payments")
          .update({ status: "rejected" })
          .eq("id", payment.id)
          .eq("status", "pending")
          .select("id")
          .maybeSingle();

        if (rejectErr) {
          showToast(`Gagal membatalkan pesanan: ${rejectErr.message}`);
        } else if (!rejectedPay) {
          showToast("Transaksi ini sudah diproses sebelumnya.");
          await fetchAllAdminData(true);
        } else {
          await fetchAllAdminData(true);
          showToast("Pesanan pembayaran tunai ditolak / dibatalkan.");
        }
      }
    } finally {
      setIsProcessingPaymentAction(false);
      setPaymentConfirmModal(null);
    }
  };

  // ==================== HANDLER PENGUMUMAN ====================
  const handleAddAnnouncement = async (e) => {
    e.preventDefault();
    if (!annTitle.trim() || !annContent.trim() || isSavingAnn) return;
    setIsSavingAnn(true);
    try {
      await ensureFreshSession();
      if (annExpireDate && annExpireDate < getTodayDateString()) {
        showToast("Tanggal berlaku pengumuman tidak boleh sebelum hari ini.");
        return;
      }
      const expiresAtIso = annExpireDate
        ? new Date(`${annExpireDate}T23:59:59+07:00`).toISOString()
        : null;

      const basePayload = {
        title: annTitle.trim(),
        tag: annTag,
        content: annContent.trim(),
        is_active: true,
      };

      const fullPayload = {
        ...basePayload,
        target_page: annTarget,
        expires_at: expiresAtIso,
      };

      let { data, error } = await supabase
        .from("gym_announcements")
        .insert([fullPayload])
        .select()
        .single();

      if (
        error &&
        (String(error.message || "").includes("target_page") ||
          String(error.message || "").includes("expires_at"))
      ) {
        const retry = await supabase
          .from("gym_announcements")
          .insert([basePayload])
          .select()
          .single();
        data = retry.data;
        error = retry.error;
      }

      if (!error && data) {
        setAnnouncements((prev) => [
          {
            ...data,
            target_page: data.target_page || annTarget,
            expires_at: data.expires_at ?? expiresAtIso,
          },
          ...prev,
        ]);
        setAnnTitle("");
        setAnnContent("");
        setAnnExpireDate("");
        showToast("Pengumuman berhasil diterbitkan!");
      } else if (error) {
        showToast(`Gagal menerbitkan pengumuman: ${error.message}`);
      }
    } finally {
      setIsSavingAnn(false);
    }
  };

  const handleDeleteAnnouncement = async (id) => {
    await ensureFreshSession();
    const { data: deletedRow, error } = await supabase
      .from("gym_announcements")
      .delete()
      .eq("id", id)
      .select("id")
      .maybeSingle();
    if (error) {
      showToast(`Gagal menghapus pengumuman: ${error.message}`);
      return;
    }
    if (!deletedRow) {
      showToast("Pengumuman tidak terhapus. Periksa hak akses admin.");
      return;
    }
    setAnnouncements((prev) => prev.filter((item) => item.id !== id));
    showToast("Pengumuman dihapus.");
  };

  // ==================== HANDLER KOORDINAT & PENGATURAN ====================
  const handleCaptureCurrentLocation = () => {
    if (!navigator.geolocation) {
      showToast("Browser tidak mendukung GPS / Geolocation.");
      return;
    }
    setIsGettingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGymSettings((prev) => ({
          ...prev,
          latitude: Number(pos.coords.latitude.toFixed(6)),
          longitude: Number(pos.coords.longitude.toFixed(6)),
        }));
        setIsGettingGps(false);
        showToast(
          "Koordinat terdeteksi! Klik 'Simpan Alamat & Pengaturan' untuk menyimpan.",
        );
      },
      (err) => {
        setIsGettingGps(false);
        showToast(`Gagal mengambil GPS: ${err.message}`);
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    const rawLat =
      gymSettings.latitude === "" || gymSettings.latitude === null
        ? null
        : Number(gymSettings.latitude);
    const rawLng =
      gymSettings.longitude === "" || gymSettings.longitude === null
        ? null
        : Number(gymSettings.longitude);

    if (
      rawLat !== null &&
      (!Number.isFinite(rawLat) || rawLat < -90 || rawLat > 90)
    ) {
      showToast("Latitude harus berupa angka antara -90 sampai 90.");
      return;
    }
    if (
      rawLng !== null &&
      (!Number.isFinite(rawLng) || rawLng < -180 || rawLng > 180)
    ) {
      showToast("Longitude harus berupa angka antara -180 sampai 180.");
      return;
    }
    if ((rawLat === null) !== (rawLng === null)) {
      showToast("Isi kedua koordinat Latitude & Longitude sekaligus.");
      return;
    }

    const rawInstagram = (gymSettings.instagram_url || "").trim();
    const cleanInstagram = normalizeSocialUrl(rawInstagram);
    if (rawInstagram && !cleanInstagram) {
      showToast(
        "Link Instagram tidak valid. Contoh: https://instagram.com/namagym",
      );
      return;
    }

    const rawTiktok = (gymSettings.tiktok_url || "").trim();
    const cleanTiktok = normalizeSocialUrl(rawTiktok);
    if (rawTiktok && !cleanTiktok) {
      showToast("Link TikTok tidak valid. Contoh: https://tiktok.com/@namagym");
      return;
    }

    setIsSavingSettings(true);
    try {
      await ensureFreshSession();
      const cleanedAddress = (gymSettings.gym_address || "").trim();
      localStorage.setItem("gym_saved_address", cleanedAddress);

      const corePayload = {
        id: 1,
        gym_name: (gymSettings.gym_name || "").trim() || "GYM.",
        gym_address: cleanedAddress,
        latitude: rawLat,
        longitude: rawLng,
        radius_meters: Math.min(
          500,
          Math.max(20, Number(gymSettings.radius_meters) || 80),
        ),
        auto_checkout_minutes: Math.max(
          30,
          Number(gymSettings.auto_checkout_minutes) || 120,
        ),
        updated_at: new Date().toISOString(),
      };

      const extendedPayload = {
        ...corePayload,
        whatsapp_number: (gymSettings.whatsapp_number || "").trim(),
        operational_hours: (gymSettings.operational_hours || "").trim(),
        instagram_url: cleanInstagram,
        tiktok_url: cleanTiktok,
        gps_validation_enabled: Boolean(gymSettings.gps_validation_enabled),
      };

      let { data, error } = await supabase
        .from("gym_settings")
        .upsert(extendedPayload, { onConflict: "id" })
        .select(GYM_SETTINGS_COLUMNS)
        .single();

      if (
        error &&
        (String(error.message || "").includes("whatsapp_number") ||
          String(error.message || "").includes("operational_hours") ||
          String(error.message || "").includes("gps_validation_enabled"))
      ) {
        const retry = await supabase
          .from("gym_settings")
          .upsert(corePayload, { onConflict: "id" })
          .select(GYM_SETTINGS_CORE_COLUMNS)
          .single();
        data = retry.data;
        error = retry.error;
      }

      if (error) {
        showToast(`Gagal menyimpan pengaturan: ${error.message}`);
      } else {
        if (data) {
          setGymSettings((prev) => ({
            ...prev,
            gym_name: data.gym_name || prev.gym_name,
            gym_address: data.gym_address ?? cleanedAddress,
            whatsapp_number: data.whatsapp_number ?? prev.whatsapp_number,
            instagram_url: data.instagram_url ?? prev.instagram_url,
            tiktok_url: data.tiktok_url ?? prev.tiktok_url,
            operational_hours: data.operational_hours ?? prev.operational_hours,
            latitude: data.latitude ?? "",
            longitude: data.longitude ?? "",
            radius_meters: data.radius_meters ?? prev.radius_meters,
            auto_checkout_minutes:
              data.auto_checkout_minutes ?? prev.auto_checkout_minutes,
            gps_validation_enabled:
              data.gps_validation_enabled !== undefined &&
              data.gps_validation_enabled !== null
                ? Boolean(data.gps_validation_enabled)
                : prev.gps_validation_enabled,
          }));
        }
        showToast("Pengaturan lokasi & operasional gym berhasil disimpan!");
      }
    } finally {
      setIsSavingSettings(false);
    }
  };

  // ==================== FILTER LIST MEMBER & AKTIVITAS ====================
  const paidUserIdsSet = useMemo(() => {
    const set = new Set();
    payments.forEach((p) => {
      if (
        p.user_id &&
        PAID_STATUSES.includes(String(p.status || "").toLowerCase())
      ) {
        set.add(p.user_id);
      }
    });
    return set;
  }, [payments]);

  const userIdsWithActivitySet = useMemo(() => {
    const set = new Set();
    payments.forEach((p) => {
      if (p.user_id) set.add(p.user_id);
    });
    allLogs.forEach((l) => {
      if (l.user_id) set.add(l.user_id);
    });
    todayLogs.forEach((l) => {
      if (l.user_id) set.add(l.user_id);
    });
    return set;
  }, [payments, allLogs, todayLogs]);

  const memberTierMap = useMemo(() => {
    const paidByUser = new Map();
    payments.forEach((p) => {
      if (
        p.user_id &&
        PAID_STATUSES.includes(
          String(p.status || "")
            .toLowerCase()
            .trim(),
        )
      ) {
        const list = paidByUser.get(p.user_id) || [];
        list.push(p);
        paidByUser.set(p.user_id, list);
      }
    });

    const map = new Map();
    members.forEach((m) => {
      if (m.is_suspended) {
        map.set(m.id, {
          group: "suspended",
          label: "Dibekukan",
          isActive: false,
          isDaily: false,
          isGrace: false,
        });
        return;
      }

      const paidList = (paidByUser.get(m.id) || []).sort(
        (a, b) =>
          new Date(b.created_at || 0).getTime() -
          new Date(a.created_at || 0).getTime(),
      );
      const isActive = isMemberVipActive(m);
      const hasRemaining =
        Boolean(m.vip_until) && new Date(m.vip_until).getTime() > Date.now();
      const validUntil = isActive ? m.vip_until || null : null;

      const latestMonthlyIndex = paidList.findIndex((tx) =>
        isMonthlyPlanName(tx.plan_name, tx.duration_days),
      );
      const latestMonthlyTx =
        latestMonthlyIndex >= 0 ? paidList[latestMonthlyIndex] : null;
      const latestTx = paidList[0] || null;
      const monthlyTxExpiry = latestMonthlyTx
        ? resolvePaymentExpiryIso(latestMonthlyTx)
        : null;
      const isMonthlyStillActive = monthlyTxExpiry
        ? new Date(monthlyTxExpiry).getTime() > Date.now()
        : false;
      const hasDailyAfterLatestMonthly =
        latestMonthlyIndex > 0 &&
        paidList
          .slice(0, latestMonthlyIndex)
          .some((tx) => isDailyPlanName(tx.plan_name));

      let referenceExpiry = null;
      if (latestMonthlyTx) {
        if (!hasDailyAfterLatestMonthly && validUntil) {
          const txMs = monthlyTxExpiry
            ? new Date(monthlyTxExpiry).getTime()
            : 0;
          const profMs = new Date(validUntil).getTime();
          referenceExpiry = profMs > txMs ? validUntil : monthlyTxExpiry;
        } else {
          referenceExpiry = monthlyTxExpiry;
        }
      } else if (m.is_registered_member) {
        referenceExpiry = m.vip_until || null;
      }

      const effectiveRemainingMs = hasRemaining
        ? new Date(m.vip_until).getTime() - Date.now()
        : 0;
      const legacyManualMonthly =
        paidList.length === 0 && effectiveRemainingMs > 2 * 24 * 60 * 60 * 1000;

      let eligibleForRenewal = false;
      if (latestMonthlyTx || m.is_registered_member) {
        eligibleForRenewal = referenceExpiry
          ? Date.now() <= new Date(referenceExpiry).getTime() + GRACE_PERIOD_MS
          : true;
      } else if (legacyManualMonthly) {
        eligibleForRenewal = true;
      }

      const isDailyGraceTx =
        !latestMonthlyTx &&
        Boolean(latestTx) &&
        isDailyPlanName(latestTx.plan_name) &&
        effectiveRemainingMs <= 2 * 24 * 60 * 60 * 1000;

      const isDailySession =
        !eligibleForRenewal ||
        (hasDailyAfterLatestMonthly && !isMonthlyStillActive) ||
        isDailyGraceTx;

      if (isActive) {
        if (isDailySession) {
          map.set(m.id, {
            group: "daily",
            label: "Member Harian",
            isActive: true,
            isDaily: true,
            isGrace: false,
          });
        } else {
          const isRenewal = latestMonthlyTx
            ? String(latestMonthlyTx.plan_name || "")
                .toLowerCase()
                .includes("member lama")
            : false;
          map.set(m.id, {
            group: "monthly",
            label: isRenewal ? "Member Lama" : "Member Baru",
            isActive: true,
            isDaily: false,
            isGrace: false,
          });
        }
        return;
      }

      if (hasRemaining && !m.is_vip) {
        map.set(m.id, {
          group: isDailySession ? "daily" : "monthly",
          label: isDailySession
            ? "Member Harian (Dijeda)"
            : "Member Bulanan (Dijeda)",
          isActive: false,
          isDaily: isDailySession,
          isGrace: false,
        });
        return;
      }

      if (eligibleForRenewal) {
        map.set(m.id, {
          group: "grace",
          label: "Gratis (Masa Tenggang)",
          isActive: false,
          isDaily: false,
          isGrace: true,
        });
        return;
      }

      map.set(m.id, {
        group: "regular",
        label: "Gratis",
        isActive: false,
        isDaily: false,
        isGrace: false,
      });
    });

    return map;
  }, [members, payments]);

  const filteredMembers = useMemo(() => {
    return members.filter((m) => {
      if (!matchesMemberQuery(m, memberSearch)) return false;
      const tier = memberTierMap.get(m.id);
      if (memberFilter === "vip")
        return Boolean(tier?.isActive) && !m.is_suspended;
      if (memberFilter === "monthly")
        return Boolean(tier?.isActive) && tier?.group === "monthly";
      if (memberFilter === "daily")
        return Boolean(tier?.isActive) && tier?.group === "daily";
      if (memberFilter === "regular") return !tier?.isActive && !m.is_suspended;
      if (memberFilter === "suspended") return Boolean(m.is_suspended);
      return true;
    });
  }, [members, memberSearch, memberFilter, memberTierMap]);

  const filteredPayments = useMemo(() => {
    return payments.filter((pay) => {
      const matchedMember = members.find((m) => m.id === pay.user_id);
      const q = paymentSearch.toLowerCase().trim();
      if (q) {
        const emailUser = String(matchedMember?.email || "").split("@")[0];
        const prefixMatch = matchesTextByPrefix(
          [pay.member_name, matchedMember?.full_name, emailUser, pay.plan_name],
          q,
        );
        const invoiceMatch = String(pay.order_id || "")
          .toLowerCase()
          .includes(q);
        if (!prefixMatch && !invoiceMatch) return false;
      }

      const statusLower = String(pay.status || "").toLowerCase();
      if (paymentStatusFilter === "pending")
        return statusLower === "pending" && isCashPayment(pay);
      if (paymentStatusFilter === "pending_midtrans")
        return statusLower === "pending" && !isCashPayment(pay);
      if (paymentStatusFilter === "paid")
        return PAID_STATUSES.includes(statusLower);
      if (paymentStatusFilter === "rejected")
        return ["rejected", "cancel", "expire", "deny", "failure"].includes(
          statusLower,
        );
      return true;
    });
  }, [payments, members, paymentSearch, paymentStatusFilter]);

  const permanentQrImageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=260x260&margin=12&color=0e4d35&data=${encodeURIComponent(
    PERMANENT_QR_TOKEN,
  )}`;

  const sidebarSections = [
    {
      title: "UTAMA",
      items: [
        { id: "dashboard", label: "Dashboard" },
        { id: "members", label: "Member" },
        { id: "qr", label: "Absensi & QR" },
      ],
    },
    {
      title: "OPERASIONAL",
      items: [{ id: "announcements", label: "Pengumuman" }],
    },
    {
      title: "KEUANGAN",
      items: [
        {
          id: "payments",
          label: "Membership & Pembayaran",
          badge: pendingPayments.length,
        },
        { id: "reports", label: "Laporan" },
      ],
    },
    {
      title: "SISTEM",
      items: [{ id: "settings", label: "Pengaturan & Koordinat" }],
    },
  ];

  const getTargetPageLabel = (target) => {
    if (target === "landing") return "Landing Page";
    if (target === "both") return "Landing & Home";
    return "Home Member";
  };

  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-[#F7F5EE] flex items-center justify-center p-4 font-sans">
        <div className="bg-white rounded-3xl p-8 max-w-md w-full text-center border border-stone-200/80 shadow-sm space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center text-xl mx-auto">
            🔒
          </div>
          <h2 className="text-2xl font-serif font-bold text-stone-900">
            Akses Khusus Owner &amp; Admin
          </h2>
          <p className="text-xs text-stone-500 leading-relaxed">
            Akun ini tidak memiliki hak akses pengelola gym. Silakan login
            menggunakan akun admin resmi.
          </p>
          {onLogout && (
            <button
              type="button"
              onClick={handleAdminLogout}
              className="bg-[#0e4d35] text-white font-bold text-xs px-6 py-3 rounded-2xl cursor-pointer"
            >
              Kembali ke Halaman Login
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F7F5EE] text-stone-900 font-sans flex">
      {/* ANIMASI HALUS & STYLE CETAK */}
      <style>{`
        @keyframes fadeSlideIn {
          from {
            opacity: 0;
            transform: translateY(10px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
        @keyframes modalPop {
          from {
            opacity: 0;
            transform: scale(0.95) translateY(6px);
          }
          to {
            opacity: 1;
            transform: scale(1) translateY(0);
          }
        }
        @keyframes dropdownPop {
          from {
            opacity: 0;
            transform: translateY(-4px) scale(0.98);
          }
          to {
            opacity: 1;
            transform: translateY(0) scale(1);
          }
        }
        .animate-fadeSlideIn {
          animation: fadeSlideIn 0.28s cubic-bezier(0.16, 1, 0.3, 1) both;
        }
        .animate-modalPop {
          animation: modalPop 0.24s cubic-bezier(0.16, 1, 0.3, 1) both;
        }
        .animate-dropdownPop {
          animation: dropdownPop 0.18s cubic-bezier(0.16, 1, 0.3, 1) both;
        }

        @media print {
          body * {
            visibility: hidden;
          }
          ${
            printMode === "qr"
              ? `
            #printable-qr-poster, #printable-qr-poster * {
              visibility: visible;
            }
            #printable-qr-poster {
              position: fixed;
              left: 50%;
              top: 50%;
              transform: translate(-50%, -50%);
              width: 360px;
              background: #ffffff !important;
              border: 2px solid #0e4d35 !important;
              border-radius: 28px !important;
              padding: 32px !important;
              text-align: center !important;
              box-shadow: none !important;
            }
          `
              : `
            #printable-report-area, #printable-report-area * {
              visibility: visible;
            }
           #printable-report-area {
              position: absolute;
              left: 0;
              top: 0;
              width: 100%;
              background: #ffffff !important;
              padding: 20px !important;
              box-shadow: none !important;
            }
            .no-print {
              display: none !important;
            }
          `
          }
        }
      `}</style>

      {/* AREA CETAK TERSEMBUNYI KHUSUS POSTER QR PERMANEN */}
      <div id="printable-qr-poster" className="hidden print:block">
        <div className="space-y-4">
          <p className="text-xs font-bold tracking-widest uppercase text-[#0e4d35]">
            ABSENSI RESMI MEMBER
          </p>
          <h2 className="text-3xl font-serif font-bold text-stone-900">
            {gymSettings.gym_name || "GYM."}
          </h2>
          <div className="p-3 bg-white border border-stone-200 rounded-2xl inline-block">
            <img
              src={permanentQrImageUrl}
              alt="QR Absensi Gym"
              className="w-56 h-56 object-contain mx-auto"
            />
          </div>
          <p className="text-xs text-stone-600 leading-relaxed">
            Buka menu <strong>Absensi &amp; QR Gym</strong> di aplikasi, lalu
            arahkan kamera ke kode QR ini untuk mencatat kehadiran.
          </p>
        </div>
      </div>

      {/* TOAST */}
      {toastMessage && (
        <div className="animate-modalPop fixed bottom-5 right-5 z-50 bg-[#0e382b] text-white text-xs font-bold px-4 py-3 rounded-2xl shadow-xl border border-emerald-700/60">
          ✓ {toastMessage}
        </div>
      )}

      {/* BACKDROP SIDEBAR MOBILE */}
      {isMobileSidebarOpen && (
        <div
          onClick={() => setIsMobileSidebarOpen(false)}
          className="fixed inset-0 z-30 bg-stone-900/40 backdrop-blur-2xs lg:hidden"
        />
      )}

      {/* ==================== SIDEBAR KIRI ==================== */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-[#0e382b] text-white flex flex-col justify-between transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:shrink-0 lg:translate-x-0 ${
          isMobileSidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="p-5 space-y-6 overflow-y-auto">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-3">
              <div className="w-9 h-9 rounded-xl bg-[#184e3d] border border-emerald-600/40 flex items-center justify-center font-serif font-bold text-[#D4AF37]">
                G
              </div>
              <div>
                <span className="font-serif font-bold text-lg tracking-tight block leading-none">
                  GYM.
                </span>
                <span className="text-[9px] font-bold tracking-widest text-emerald-300/70 uppercase">
                  ADMIN
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setIsMobileSidebarOpen(false)}
              className="lg:hidden text-stone-300 hover:text-white text-sm font-bold"
            >
              ✕
            </button>
          </div>

          <nav className="space-y-5">
            {sidebarSections.map((sec) => (
              <div key={sec.title} className="space-y-1.5">
                <span className="px-3 text-[9px] font-bold tracking-widest text-emerald-300/50 uppercase block">
                  {sec.title}
                </span>
                <div className="space-y-1">
                  {sec.items.map((item) => {
                    const isActive = activeNav === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setActiveNav(item.id);
                          setIsMobileSidebarOpen(false);
                        }}
                        className={`w-full px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center justify-between transition-all duration-150 cursor-pointer ${
                          isActive
                            ? "bg-[#1a5240] text-white shadow-2xs translate-x-0.5"
                            : "text-emerald-100/75 hover:bg-[#144536] hover:text-white"
                        }`}
                      >
                        <span>{item.label}</span>
                        {item.badge > 0 && (
                          <span className="bg-[#D4AF37] text-stone-950 text-[10px] font-extrabold px-2 py-0.5 rounded-full animate-pulse">
                            {item.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>
        </div>

        <div className="p-4 border-t border-emerald-900/80 space-y-3 shrink-0">
          <div className="flex items-center space-x-3 px-2">
            <div className="w-9 h-9 rounded-full bg-[#D4AF37] text-stone-950 font-bold text-xs flex items-center justify-center shrink-0">
              O
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-white truncate">Owner</p>
              <p className="text-[10px] text-emerald-300/70 truncate">
                {cleanAdminDisplayName}
              </p>
            </div>
          </div>

          {onLogout && (
            <button
              type="button"
              onClick={handleAdminLogout}
              className="w-full bg-[#144536] hover:bg-red-900/70 text-emerald-100 hover:text-white text-xs font-bold py-2.5 rounded-xl transition-all cursor-pointer"
            >
              Keluar dari Admin
            </button>
          )}
        </div>
      </aside>

      {/* ==================== KONTEN KANAN ==================== */}
      <main className="flex-1 min-w-0 p-4 sm:p-7 pb-14 space-y-6 max-w-7xl mx-auto">
        <div className="flex items-center justify-between gap-3">
          <div>
            <button
              type="button"
              onClick={() => setIsMobileSidebarOpen(true)}
              className="lg:hidden bg-white border border-stone-200/80 px-3.5 py-2.5 rounded-2xl text-xs font-bold"
            >
              ☰ Menu
            </button>
          </div>

          <div className="flex items-center space-x-2.5 ml-auto">
            <div className="bg-white border border-stone-200/80 text-stone-700 px-4 py-2 rounded-full text-xs font-semibold">
              {new Date().toLocaleDateString("id-ID", {
                timeZone: WIB_TZ,
                weekday: "long",
                day: "numeric",
                month: "long",
                year: "numeric",
              })}
            </div>

            {activeNav === "dashboard" && (
              <div ref={bellDropdownRef} className="relative">
                <button
                  type="button"
                  onClick={() => setIsBellOpen((prev) => !prev)}
                  className="relative w-10 h-10 rounded-full bg-white border border-stone-200/80 hover:bg-stone-50 flex items-center justify-center text-sm cursor-pointer transition-all hover:scale-105"
                  title="Notifikasi transaksi VIP"
                >
                  🔔
                  {totalBellNotifications > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-extrabold flex items-center justify-center shadow-xs animate-bounce">
                      {totalBellNotifications}
                    </span>
                  )}
                </button>

                {isBellOpen && (
                  <div className="animate-dropdownPop absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-stone-200/90 rounded-3xl shadow-2xl p-4 z-50 space-y-3">
                    <div className="flex items-center justify-between border-b border-stone-100 pb-2.5">
                      <div>
                        <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
                          NOTIFIKASI TRANSAKSI VIP
                        </span>
                        <h4 className="text-sm font-serif font-bold text-stone-900">
                          {totalBellNotifications > 0
                            ? `${totalBellNotifications} Pemberitahuan Baru`
                            : "Belum Ada Notifikasi Baru"}
                        </h4>
                      </div>
                      {unreadMidtransToday.length > 0 && (
                        <button
                          type="button"
                          onClick={handleMarkMidtransSeen}
                          className="text-[11px] font-bold text-[#0e4d35] hover:underline cursor-pointer"
                        >
                          Tandai dibaca
                        </button>
                      )}
                    </div>

                    {totalBellNotifications === 0 ? (
                      <p className="text-xs text-stone-500 py-4 text-center">
                        Semua transaksi pembayaran VIP sudah terpantau.
                      </p>
                    ) : (
                      <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                        {pendingPayments.map((pay) => (
                          <div
                            key={pay.id}
                            className="p-3 rounded-2xl bg-amber-50/80 border border-amber-200/80 flex items-center justify-between gap-2.5"
                          >
                            <div className="min-w-0">
                              <span className="text-[9px] font-extrabold uppercase tracking-wider text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full">
                                MENUNGGU KONFIRMASI CASH
                              </span>
                              <p className="text-xs font-bold text-stone-900 truncate mt-1">
                                {pay.member_name || "Member"} · {pay.plan_name}
                              </p>
                              <p className="text-[11px] text-stone-600">
                                {formatRupiahFull(pay.amount)}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => setActiveNav("payments")}
                              className="bg-[#0e4d35] text-white text-[11px] font-bold px-3 py-1.5 rounded-xl shrink-0 cursor-pointer"
                            >
                              Periksa
                            </button>
                          </div>
                        ))}

                        {unreadMidtransToday.map((pay) => (
                          <div
                            key={pay.id}
                            className="p-3 rounded-2xl bg-emerald-50/80 border border-emerald-200/80 flex items-center justify-between gap-2.5"
                          >
                            <div className="min-w-0">
                              <span className="text-[9px] font-extrabold uppercase tracking-wider text-[#0e4d35] bg-emerald-100 px-2 py-0.5 rounded-full">
                                LUNAS OTOMATIS (MIDTRANS)
                              </span>
                              <p className="text-xs font-bold text-stone-900 truncate mt-1">
                                {pay.member_name || "Member"} · {pay.plan_name}
                              </p>
                              <p className="text-[11px] text-stone-600">
                                {formatRupiahFull(pay.amount)} · VIP Aktif
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => setActiveNav("payments")}
                              className="bg-white border border-stone-200 text-stone-800 text-[11px] font-bold px-3 py-1.5 rounded-xl shrink-0 cursor-pointer"
                            >
                              Detail
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {dbError && (
          <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-2xl p-4 text-xs font-medium">
            ⚠️ {dbError}
          </div>
        )}

        {/* ==================== HALAMAN 1: DASHBOARD UTAMA ==================== */}
        {activeNav === "dashboard" && (
          <div key="nav-dashboard" className="animate-fadeSlideIn space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
                  DASHBOARD ADMIN
                </span>
                <h1 className="text-3xl sm:text-4xl font-serif font-bold text-stone-900 tracking-tight mt-0.5">
                  Ringkasan{" "}
                  <span className="italic font-normal text-[#0e4d35]">
                    hari ini.
                  </span>
                </h1>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveNav("qr")}
                  className="bg-white hover:bg-[#E3F1EA] border border-stone-200/90 text-[#0e4d35] font-bold text-xs px-4 py-2.5 rounded-full transition-all hover:-translate-y-0.5 cursor-pointer"
                >
                  {isSundayToday
                    ? "Absensi Minggu (Kode Mingguan Akun)"
                    : `QR & Kode Harian (${activeDailyCode})`}
                </button>

                <button
                  type="button"
                  onClick={() => setActiveNav("reports")}
                  className="bg-[#0e4d35] hover:bg-[#093625] text-white font-bold text-xs px-5 py-2.5 rounded-full shadow-2xs transition-all hover:-translate-y-0.5 cursor-pointer"
                >
                  Cetak laporan
                </button>
              </div>
            </div>

            {/* 4 KARTU KPI */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white p-5 rounded-3xl border border-stone-200/80 shadow-2xs space-y-1.5 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md">
                <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">
                  TOTAL AKUN TERDAFTAR
                </span>
                <p className="text-3xl font-serif font-bold text-stone-900">
                  {isLoading ? "—" : members.length}
                </p>
                <p className="text-[11px] font-semibold text-[#0e4d35]">
                  +{newAccountsThisWeek} akun baru minggu ini
                </p>
              </div>

              <div className="bg-white p-5 rounded-3xl border border-stone-200/80 shadow-2xs space-y-1.5 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md">
                <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">
                  CHECK-IN HARI INI
                </span>
                <p className="text-3xl font-serif font-bold text-stone-900">
                  {isLoading ? "—" : todayLogs.length}
                </p>
                <p className="text-[11px] text-stone-500 font-medium">
                  kunjungan tercatat
                </p>
              </div>

              <div className="bg-white p-5 rounded-3xl border border-stone-200/80 shadow-2xs space-y-1.5 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md">
                <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">
                  PENDAPATAN BULAN INI
                </span>
                <p className="text-3xl font-serif font-bold text-stone-900">
                  {isLoading ? "—" : formatRupiahShort(monthlyRevenue)}
                </p>
                <p className="text-[11px] text-stone-500 font-medium">
                  dari semua paket VIP
                </p>
              </div>

              <div className="bg-white p-5 rounded-3xl border border-stone-200/80 shadow-2xs space-y-1.5 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md">
                <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">
                  MEMBER VIP AKTIF
                </span>
                <p className="text-3xl font-serif font-bold text-stone-900">
                  {isLoading ? "—" : vipMembersCount}
                </p>
                <p className="text-[11px] text-[#0e4d35] font-semibold">
                  dari {members.length} total akun
                </p>
              </div>
            </div>

            {/* GRAFIK CHECK-IN */}
            <div className="bg-white p-6 rounded-3xl border border-stone-200/80 shadow-2xs space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                    KUNJUNGAN
                  </span>
                  <h3 className="text-xl font-serif font-bold text-stone-900">
                    Check-in per hari
                  </h3>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setChartRange("week")}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer transition-colors ${
                      chartRange === "week"
                        ? "bg-[#0e4d35] text-white"
                        : "bg-[#F4F2EC] text-stone-600 hover:bg-stone-200"
                    }`}
                  >
                    Minggu ini
                  </button>
                  <button
                    type="button"
                    onClick={() => setChartRange("month")}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer transition-colors ${
                      chartRange === "month"
                        ? "bg-[#0e4d35] text-white"
                        : "bg-[#F4F2EC] text-stone-600 hover:bg-stone-200"
                    }`}
                  >
                    Bulan ini
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-4 items-end h-48 pt-4">
                {dailyChartData.map((bar) => {
                  const heightPct = Math.max(
                    12,
                    Math.round((bar.count / maxChartVal) * 100),
                  );
                  return (
                    <div
                      key={bar.label}
                      className="flex flex-col items-center justify-end h-full space-y-2 group"
                    >
                      <span className="text-xs font-bold text-stone-600 group-hover:text-[#0e4d35] transition-colors">
                        {bar.count}
                      </span>
                      <div className="w-full max-w-[64px] flex-1 flex items-end">
                        <div
                          style={{ height: `${heightPct}%` }}
                          className={`w-full rounded-2xl transition-all duration-700 ease-out group-hover:opacity-90 ${
                            bar.isToday ? "bg-[#0e4d35]" : "bg-[#B8D8C9]"
                          }`}
                        />
                      </div>
                      <span className="text-xs font-semibold text-stone-500">
                        {bar.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* BARIS BAWAH 2 KOLOM */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="bg-white p-6 rounded-3xl border border-stone-200/80 shadow-2xs space-y-4">
                <div>
                  <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                    PERLU TINDAKAN
                  </span>
                  <h3 className="text-xl font-serif font-bold text-stone-900">
                    Tugas hari ini
                  </h3>
                </div>

                <div className="space-y-3">
                  <div className="p-4 bg-[#F4F2EC] rounded-2xl flex items-center justify-between gap-3 transition-colors hover:bg-[#ede9de]">
                    <div>
                      <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-wider block">
                        KEUANGAN &amp; VIP
                      </span>
                      <p className="text-xs font-bold text-stone-900 mt-0.5">
                        {pendingPayments.length} pembayaran tunai menunggu
                        verifikasi
                      </p>
                      <p className="text-[11px] text-stone-500">
                        Konfirmasi pembayaran tunai membuka akses VIP member
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveNav("payments")}
                      className="bg-[#0e4d35] hover:bg-[#093625] text-white text-[11px] font-bold px-4 py-2 rounded-xl cursor-pointer shrink-0 transition-transform active:scale-95"
                    >
                      Verifikasi
                    </button>
                  </div>

                  <div className="p-4 bg-[#F4F2EC] rounded-2xl flex items-center justify-between gap-3 transition-colors hover:bg-[#ede9de]">
                    <div>
                      <span className="text-[10px] font-bold text-stone-500 uppercase tracking-wider block">
                        GEOFENCING ABSENSI
                      </span>
                      <p className="text-xs font-bold text-stone-900 mt-0.5">
                        {gymSettings.latitude !== "" &&
                        gymSettings.longitude !== ""
                          ? `Koordinat aktif (Radius ${gymSettings.radius_meters}m)`
                          : "Titik koordinat lokasi gym belum diatur"}
                      </p>
                      <p className="text-[11px] text-stone-500">
                        Validasi lokasi GPS untuk absensi QR &amp; auto
                        check-out
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveNav("settings")}
                      className="bg-white border border-stone-200 hover:bg-stone-100 text-stone-800 text-[11px] font-bold px-4 py-2 rounded-xl cursor-pointer shrink-0 transition-transform active:scale-95"
                    >
                      Atur GPS
                    </button>
                  </div>
                </div>
              </div>

              <div className="bg-white p-6 rounded-3xl border border-stone-200/80 shadow-2xs space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                      CHECK-IN TERBARU
                    </span>
                    <h3 className="text-xl font-serif font-bold text-stone-900">
                      Baru masuk
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsAllTodayCheckInModalOpen(true)}
                    className="text-[11px] font-bold text-[#0e4d35] hover:underline cursor-pointer"
                  >
                    Lihat semua →
                  </button>
                </div>

                {todayLogs.length === 0 ? (
                  <div className="p-8 text-center bg-[#F4F2EC] rounded-2xl space-y-1">
                    <p className="text-xs font-bold text-stone-700">
                      Belum ada check-in member hari ini.
                    </p>
                    <p className="text-[11px] text-stone-500">
                      Nama member akan muncul otomatis saat mereka scan QR atau
                      memasukkan kode {activeDailyCode}.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                    {todayLogs.slice(0, 6).map((log) => {
                      const isSundayLog = isSundayWeeklyAttendance(log);
                      return (
                        <div
                          key={log.id}
                          className="px-4 py-3 bg-[#F4F2EC] rounded-2xl flex items-center justify-between gap-2 transition-colors hover:bg-[#ede9de]"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <p className="text-xs font-bold text-stone-900 truncate">
                                {log.member_name}
                              </p>
                              {isSundayLog && (
                                <span className="text-[9px] font-extrabold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 shrink-0">
                                  Minggu
                                </span>
                              )}
                            </div>
                            <p className="text-[10px] text-stone-500 truncate">
                              Masuk {formatCheckInTimeOnly(log)} ·{" "}
                              {isSundayLog && log.qr_token_used
                                ? `Kode Akun (${log.qr_token_used})`
                                : isLogStillInside(log)
                                  ? "Di dalam gym"
                                  : "Sudah keluar"}
                            </p>
                          </div>
                          <span
                            className={`text-[10px] font-bold px-2.5 py-1 rounded-full shrink-0 ${
                              log.is_vip
                                ? "bg-[#0e382b] text-[#D4AF37]"
                                : "bg-white text-stone-600"
                            }`}
                          >
                            {log.is_vip ? "VIP" : "Gratis"}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ==================== HALAMAN 2: MANAJEMEN MEMBER ==================== */}
        {activeNav === "members" && (
          <div
            key="nav-members"
            className="animate-fadeSlideIn bg-white rounded-3xl p-6 border border-stone-200/80 shadow-2xs space-y-5"
          >
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
              <div>
                <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                  DATABASE ANGGOTA (KHUSUS MEMBER)
                </span>
                <h2 className="text-2xl font-serif font-bold text-stone-900">
                  Kelola Data Member
                </h2>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full lg:w-auto">
                <div className="relative w-full sm:w-64">
                  <input
                    type="text"
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder="Cari nama atau email member..."
                    className="w-full bg-[#F4F2EC] border border-stone-200/80 rounded-2xl px-4 py-2.5 pr-8 text-xs font-semibold text-stone-800 placeholder-stone-400 focus:outline-none focus:border-[#0e4d35]"
                  />
                  {memberSearch && (
                    <button
                      type="button"
                      onClick={() => setMemberSearch("")}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 text-xs font-bold cursor-pointer"
                    >
                      ✕
                    </button>
                  )}
                </div>

                <AdminDropdown
                  value={memberFilter}
                  onChange={setMemberFilter}
                  className="w-full sm:w-52"
                  options={[
                    { value: "all", label: "Semua Akun" },
                    { value: "vip", label: "Semua Aktif (VIP & Harian)" },
                    { value: "monthly", label: "Member Bulanan (Baru/Lama)" },
                    { value: "daily", label: "Member Harian" },
                    { value: "regular", label: "Akun Gratis / Nonaktif" },
                    { value: "suspended", label: "Akun Dibekukan" },
                  ]}
                />
              </div>
            </div>

            <div className="w-full min-w-0 overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-stone-200 text-[10px] font-bold text-stone-400 uppercase">
                    <th className="py-3 px-3">Nama / Email</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3">Masa Berlaku / Keterangan</th>
                    <th className="py-3 px-3 text-right">Tindakan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 text-xs">
                  {filteredMembers.length === 0 ? (
                    <tr>
                      <td
                        colSpan="4"
                        className="py-8 text-center text-stone-500"
                      >
                        Tidak ada data member yang sesuai pencarian.
                      </td>
                    </tr>
                  ) : (
                    filteredMembers.map((m) => {
                      const isSuspended = Boolean(m.is_suspended);
                      const hasRemaining =
                        m.vip_until &&
                        new Date(m.vip_until).getTime() > Date.now();
                      const tier = memberTierMap.get(m.id) || {
                        group: "regular",
                        label: "Gratis",
                        isActive: false,
                        isDaily: false,
                        isGrace: false,
                      };
                      const isVipActive = tier.isActive;
                      const everPurchased =
                        Boolean(m.is_vip) ||
                        Boolean(m.vip_until) ||
                        Boolean(m.is_registered_member) ||
                        paidUserIdsSet.has(m.id);
                      const hasAnyActivity =
                        everPurchased || userIdsWithActivitySet.has(m.id);
                      const canDeleteEmpty = !isSuspended && !hasAnyActivity;

                      return (
                        <tr
                          key={m.id}
                          className={`transition-colors ${
                            isSuspended
                              ? "bg-red-50/40 hover:bg-red-50/70"
                              : "hover:bg-[#F4F2EC]/60"
                          }`}
                        >
                          <td className="py-3.5 px-3">
                            <p className="font-bold text-stone-900">
                              {m.full_name || "Member"}
                            </p>
                            <p className="text-[11px] text-stone-500">
                              {m.email}
                            </p>
                          </td>
                          <td className="py-3.5 px-3">
                            {isSuspended ? (
                              <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-red-100 text-red-700 border border-red-200">
                                Dibekukan
                              </span>
                            ) : (
                              <span
                                className={`px-2.5 py-1 rounded-full text-[10px] font-bold whitespace-nowrap ${
                                  tier.isActive && tier.group === "daily"
                                    ? "bg-emerald-50 text-[#0e4d35] border border-emerald-200"
                                    : tier.isActive && tier.group === "monthly"
                                      ? "bg-[#0e382b] text-[#D4AF37]"
                                      : hasRemaining && !m.is_vip
                                        ? "bg-amber-50 text-amber-800 border border-amber-200"
                                        : "bg-[#F4F2EC] text-stone-600"
                                }`}
                              >
                                {tier.label}
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-3">
                            {isSuspended ? (
                              <div className="space-y-0.5">
                                <span className="text-[11px] font-semibold text-red-700 block">
                                  {m.suspended_reason ||
                                    "Akses dibekukan oleh admin"}
                                </span>
                                {hasRemaining && (
                                  <span className="text-[10px] text-stone-500 block">
                                    Sisa VIP:{" "}
                                    {formatVipUntilIndo(m.vip_until, false)}
                                  </span>
                                )}
                              </div>
                            ) : isVipActive ? (
                              <span className="text-stone-700 font-medium">
                                {formatVipUntilIndo(m.vip_until, true, {
                                  isDaily: tier.isDaily,
                                })}
                              </span>
                            ) : hasRemaining ? (
                              <span className="text-amber-700 font-semibold text-[11px] bg-amber-50 border border-amber-200/80 px-2.5 py-1 rounded-full">
                                {formatVipUntilIndo(m.vip_until, false, {
                                  isDaily: tier.isDaily,
                                })}
                              </span>
                            ) : m.vip_until && !hasRemaining ? (
                              <span className="text-stone-500 text-[11px]">
                                {formatVipUntilIndo(m.vip_until, false, {
                                  isDaily: tier.isDaily,
                                })}
                              </span>
                            ) : canDeleteEmpty ? (
                              <span className="text-stone-400 text-[11px]">
                                Belum ada aktivitas
                              </span>
                            ) : (
                              <span className="text-stone-400">—</span>
                            )}
                          </td>
                          <td className="py-3.5 px-3 text-right">
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              {!isSuspended && (
                                <button
                                  type="button"
                                  onClick={() => openResetPasswordModal(m)}
                                  className="px-3 py-1.5 rounded-xl text-[11px] font-bold bg-[#E3F1EA] hover:bg-[#d2e8dd] text-[#0e4d35] border border-emerald-200 cursor-pointer transition-colors"
                                >
                                  Reset Password
                                </button>
                              )}
                              {isSuspended ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSuspendConfirmModal({
                                      member: m,
                                      nextSuspended: false,
                                    })
                                  }
                                  className="px-3.5 py-1.5 rounded-xl text-[11px] font-bold bg-[#0e4d35] hover:bg-[#093625] text-white cursor-pointer transition-colors"
                                >
                                  Pulihkan Akun
                                </button>
                              ) : canDeleteEmpty ? (
                                <button
                                  type="button"
                                  onClick={() => setDeleteMemberModal(m)}
                                  className="px-3.5 py-1.5 rounded-xl text-[11px] font-bold bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 cursor-pointer transition-colors"
                                >
                                  Hapus Akun
                                </button>
                              ) : (
                                <>
                                  {isVipActive ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setVipConfirmModal({
                                          member: m,
                                          nextVip: false,
                                          hasRemaining: Boolean(hasRemaining),
                                        })
                                      }
                                      className="px-3 py-1.5 rounded-xl text-[11px] font-bold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 cursor-pointer transition-colors"
                                    >
                                      Nonaktifkan VIP
                                    </button>
                                  ) : (
                                    everPurchased &&
                                    hasRemaining && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setVipConfirmModal({
                                            member: m,
                                            nextVip: true,
                                            hasRemaining: true,
                                          })
                                        }
                                        className="px-3 py-1.5 rounded-xl text-[11px] font-bold bg-[#0e4d35] hover:bg-[#093625] text-white cursor-pointer transition-colors"
                                      >
                                        Aktifkan Kembali VIP
                                      </button>
                                    )
                                  )}

                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSuspendReasonInput("");
                                      setSuspendConfirmModal({
                                        member: m,
                                        nextSuspended: true,
                                      });
                                    }}
                                    className="px-3 py-1.5 rounded-xl text-[11px] font-bold bg-stone-100 hover:bg-red-50 text-stone-700 hover:text-red-700 border border-stone-200 hover:border-red-200 cursor-pointer transition-colors"
                                  >
                                    Bekukan Akun
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ==================== HALAMAN 3: ABSENSI & QR ==================== */}
        {activeNav === "qr" && (
          <div
            key="nav-qr"
            className="animate-fadeSlideIn grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
          >
            <div className="lg:col-span-5 bg-white rounded-3xl p-6 border border-stone-200/80 shadow-2xs space-y-5">
              <div>
                <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
                  QR PERMANEN &amp; KODE HARIAN
                </span>
                <h2 className="text-2xl font-serif font-bold text-stone-900 mt-0.5">
                  Absensi QR &amp; Kode Gym
                </h2>
                <p className="text-xs text-stone-500 mt-1 leading-relaxed">
                  Gambar QR di bawah bersifat <strong>tetap</strong> (cukup
                  dicetak sekali untuk meja resepsionis). Sementara{" "}
                  <strong>Kode Harian</strong> otomatis berganti 3 angka setiap
                  hari untuk member yang menginput kode manual.
                </p>
              </div>

              <div className="bg-[#F4F2EC] rounded-3xl p-5 text-center space-y-4 border border-emerald-200/70">
                <div className="bg-white p-3 rounded-2xl inline-block shadow-xs transition-transform hover:scale-[1.02]">
                  <img
                    src={permanentQrImageUrl}
                    alt="QR Permanen Gym"
                    className="w-48 h-48 object-contain mx-auto"
                  />
                </div>

                <div className="bg-white rounded-2xl p-4 border border-stone-200/90 space-y-1">
                  <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                    KODE HARIAN HARI INI (OTOMATIS)
                  </span>
                  <p className="text-3xl font-mono font-black text-[#0e4d35] tracking-wider">
                    {activeDailyCode}
                  </p>
                  <p className="text-[10px] text-stone-500">
                    Berlaku otomatis untuk tanggal {todayStr}
                  </p>
                </div>

                <div
                  className={`rounded-2xl p-3.5 border text-left space-y-1 ${
                    isSundayToday
                      ? "bg-amber-50 border-amber-300"
                      : "bg-white/80 border-stone-200/80"
                  }`}
                >
                  <span className="text-[10px] font-extrabold text-amber-800 uppercase tracking-wider block">
                    {isSundayToday
                      ? "● AKTIF HARI INI: ABSENSI & LATIHAN MINGGU"
                      : "KHUSUS HARI MINGGU"}
                  </span>
                  <p className="text-[11px] text-stone-600 leading-relaxed">
                    Setiap hari Minggu, member absen &amp; mencatat latihan
                    menggunakan <strong>Kode Mingguan Khusus</strong> yang
                    tertera di akun masing-masing (otomatis berganti tiap
                    minggu).
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handlePrintQrPoster}
                    className="bg-white border border-stone-200 hover:bg-stone-100 text-stone-800 font-bold text-xs py-2.5 rounded-xl cursor-pointer transition-colors"
                  >
                    Cetak Poster QR
                  </button>
                  <button
                    type="button"
                    disabled={isSyncingCode}
                    onClick={handleRegenerateDailyCode}
                    className="bg-[#0e4d35] hover:bg-[#093625] text-white font-bold text-xs py-2.5 rounded-xl cursor-pointer transition-colors"
                  >
                    Acak Ulang Kode
                  </button>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 space-y-5">
              <div className="bg-white rounded-3xl p-6 border border-stone-200/80 shadow-2xs space-y-4">
                <div>
                  <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
                    BANTUAN RESEPSIONIS
                  </span>
                  <h3 className="text-lg font-serif font-bold text-stone-900">
                    Check-In Manual (Bantuan Admin)
                  </h3>
                </div>

                <form
                  onSubmit={handleManualCheckIn}
                  className="flex flex-col sm:flex-row gap-2.5"
                >
                  <div ref={manualDropdownRef} className="relative flex-1">
                    <div className="relative">
                      <input
                        type="text"
                        value={manualMemberQuery}
                        onFocus={() => setIsManualDropdownOpen(true)}
                        onChange={(e) => {
                          setManualMemberQuery(e.target.value);
                          setManualMemberId("");
                          setIsManualDropdownOpen(true);
                        }}
                        placeholder="Ketik nama atau email member..."
                        className="w-full bg-[#F4F2EC] border border-stone-200/80 rounded-2xl px-4 py-3 pr-9 text-xs font-bold text-stone-800 placeholder-stone-400 focus:outline-none focus:border-[#0e4d35]"
                      />
                      {manualMemberQuery && (
                        <button
                          type="button"
                          onClick={() => {
                            setManualMemberQuery("");
                            setManualMemberId("");
                            setIsManualDropdownOpen(true);
                          }}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 text-xs font-bold cursor-pointer"
                        >
                          ✕
                        </button>
                      )}
                    </div>

                    {isManualDropdownOpen && (
                      <div className="animate-dropdownPop absolute left-0 right-0 mt-1.5 bg-white border border-stone-200/90 rounded-2xl shadow-xl p-1.5 space-y-1 z-40 max-h-60 overflow-y-auto">
                        {manualFilteredMembers.length === 0 ? (
                          <p className="text-xs text-stone-500 px-3.5 py-3 text-center">
                            Member aktif tidak ditemukan.
                          </p>
                        ) : (
                          manualFilteredMembers.map((m) => {
                            const isSelected = manualMemberId === m.id;
                            const isActiveMember = isMemberVipActive(m);
                            return (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => {
                                  setManualMemberId(m.id);
                                  setManualMemberQuery(
                                    `${m.full_name || m.email}${isActiveMember ? " (VIP)" : ""}`,
                                  );
                                  setIsManualDropdownOpen(false);
                                }}
                                className={`w-full px-3.5 py-2.5 rounded-xl text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                                  isSelected
                                    ? "bg-[#0e4d35] text-white"
                                    : "text-stone-800 hover:bg-[#E3F1EA]"
                                }`}
                              >
                                <div className="min-w-0">
                                  <p className="font-bold truncate">
                                    {m.full_name || "Member"}
                                  </p>
                                  <p
                                    className={`text-[10px] truncate ${
                                      isSelected
                                        ? "text-emerald-200"
                                        : "text-stone-500"
                                    }`}
                                  >
                                    {m.email}
                                  </p>
                                </div>
                                <span
                                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                                    isSelected
                                      ? "bg-white/20 text-white"
                                      : isActiveMember
                                        ? "bg-[#0e382b] text-[#D4AF37]"
                                        : "bg-[#F4F2EC] text-stone-600"
                                  }`}
                                >
                                  {isActiveMember ? "VIP" : "Gratis"}
                                </span>
                              </button>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={!manualMemberId || isCheckingInManual}
                    className="bg-[#0e4d35] hover:bg-[#093625] text-white font-bold text-xs px-5 py-3 rounded-2xl cursor-pointer disabled:opacity-45 shrink-0 transition-colors"
                  >
                    {isCheckingInManual ? "Mencatat..." : "Catat Masuk"}
                  </button>
                </form>
              </div>

              <div className="bg-white rounded-3xl p-6 border border-stone-200/80 shadow-2xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <h3 className="text-lg font-serif font-bold text-stone-900">
                    Kehadiran Hari Ini ({insideCount} di dalam /{" "}
                    {todayLogs.length} total)
                  </h3>

                  {todayLogs.length > 0 && (
                    <input
                      type="text"
                      value={qrAttendanceSearch}
                      onChange={(e) => setQrAttendanceSearch(e.target.value)}
                      placeholder="Cari nama hadir..."
                      className="w-full sm:w-48 bg-[#F4F2EC] border border-stone-200/80 rounded-xl px-3.5 py-2 text-xs font-semibold text-stone-800 placeholder-stone-400 focus:outline-none focus:border-[#0e4d35]"
                    />
                  )}
                </div>

                {filteredQrTodayLogs.length === 0 ? (
                  <p className="text-xs text-stone-500 bg-[#F4F2EC] p-5 rounded-2xl text-center">
                    {todayLogs.length === 0
                      ? "Belum ada kehadiran tercatat hari ini."
                      : "Nama member tidak ditemukan dalam daftar kehadiran."}
                  </p>
                ) : (
                  <div className="space-y-2.5 max-h-96 overflow-y-auto">
                    {filteredQrTodayLogs.map((log) => {
                      const isInside = isLogStillInside(log);
                      return (
                        <div
                          key={log.id}
                          className="p-3.5 bg-[#F4F2EC] rounded-2xl flex items-center justify-between gap-3 transition-colors hover:bg-[#ede9de]"
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-stone-900">
                                {log.member_name}
                              </span>
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                  isInside
                                    ? "bg-[#E3F1EA] text-[#0e4d35]"
                                    : "bg-stone-200 text-stone-600"
                                }`}
                              >
                                {isInside ? "Di Dalam Gym" : "Sudah Keluar"}
                              </span>
                            </div>
                            <p className="text-[11px] text-stone-500 mt-0.5">
                              Masuk {formatCheckInTimeOnly(log)} ·{" "}
                              {formatAttendanceMethodLabel(log.method, log)}
                              {isSundayWeeklyAttendance(log) &&
                              log.qr_token_used
                                ? ` · Kode: ${log.qr_token_used}`
                                : ""}
                            </p>
                          </div>

                          {isInside && (
                            <button
                              type="button"
                              onClick={() => handleForceCheckOut(log.id)}
                              className="bg-white border border-stone-200 hover:bg-stone-100 text-stone-700 text-[11px] font-bold px-3 py-1.5 rounded-xl cursor-pointer"
                            >
                              Tandai Keluar
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ==================== HALAMAN 4: PENGUMUMAN ==================== */}
        {activeNav === "announcements" && (
          <div
            key="nav-announcements"
            className="animate-fadeSlideIn grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
          >
            <form
              onSubmit={handleAddAnnouncement}
              className="lg:col-span-5 bg-white rounded-3xl p-6 border border-stone-200/80 shadow-2xs space-y-4"
            >
              <div>
                <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
                  INFORMASI &amp; PROMO
                </span>
                <h2 className="text-xl font-serif font-bold text-stone-900 mt-0.5">
                  Terbitkan Pengumuman Gym
                </h2>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="text-[10px] font-bold text-stone-500 uppercase block mb-1">
                    KATEGORI PENGUMUMAN
                  </label>
                  <AdminDropdown
                    value={annTag}
                    onChange={setAnnTag}
                    options={[
                      { value: "INFO GYM", label: "INFO GYM" },
                      { value: "PROMO VIP", label: "PROMO VIP" },
                      {
                        value: "JADWAL OPERASIONAL",
                        label: "JADWAL OPERASIONAL",
                      },
                    ]}
                  />
                </div>

                <div>
                  <label className="text-[10px] font-bold text-stone-500 uppercase block mb-1">
                    LOKASI TAMPIL PENGUMUMAN
                  </label>
                  <AdminDropdown
                    value={annTarget}
                    onChange={setAnnTarget}
                    options={[
                      {
                        value: "home",
                        label: "Halaman Home Member (Setelah Login)",
                      },
                      {
                        value: "landing",
                        label: "Landing Page (Halaman Depan)",
                      },
                      {
                        value: "both",
                        label: "Keduanya (Landing Page & Home)",
                      },
                    ]}
                  />
                </div>

                <div>
                  <label className="text-[10px] font-bold text-stone-500 uppercase block mb-1">
                    DURASI / BERLAKU HINGGA
                  </label>
                  <AnnouncementCalendarDropdown
                    valueDateStr={annExpireDate}
                    onChangeDateStr={setAnnExpireDate}
                  />
                </div>

                <div>
                  <label className="text-[10px] font-bold text-stone-500 uppercase block mb-1">
                    JUDUL PENGUMUMAN
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Judul pengumuman..."
                    value={annTitle}
                    onChange={(e) => setAnnTitle(e.target.value)}
                    className="w-full bg-[#F4F2EC] border border-stone-200/80 rounded-2xl px-4 py-2.5 text-xs font-bold text-stone-800 placeholder-stone-400 focus:outline-none focus:border-[#0e4d35]"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-bold text-stone-500 uppercase block mb-1">
                    ISI PESAN
                  </label>
                  <textarea
                    rows="4"
                    required
                    placeholder="Isi informasi untuk member..."
                    value={annContent}
                    onChange={(e) => setAnnContent(e.target.value)}
                    className="w-full bg-[#F4F2EC] border border-stone-200/80 rounded-2xl p-3.5 text-xs text-stone-800 placeholder-stone-400 focus:outline-none focus:border-[#0e4d35]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isSavingAnn}
                className="w-full bg-[#0e4d35] hover:bg-[#093625] text-white font-bold text-xs py-3 rounded-2xl cursor-pointer transition-colors"
              >
                {isSavingAnn ? "Menerbitkan..." : "Terbitkan Pengumuman"}
              </button>
            </form>

            <div className="lg:col-span-7 bg-white rounded-3xl p-6 border border-stone-200/80 shadow-2xs space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-serif font-bold text-stone-900">
                  Daftar Pengumuman ({announcements.length})
                </h2>
              </div>

              {announcements.length === 0 ? (
                <p className="text-xs text-stone-500 bg-[#F4F2EC] p-6 rounded-2xl text-center">
                  Belum ada pengumuman yang diterbitkan.
                </p>
              ) : (
                announcements.map((ann) => {
                  const expireDateOnly = ann.expires_at
                    ? getLocalDateString(ann.expires_at)
                    : "";
                  return (
                    <div
                      key={ann.id}
                      className="p-4 bg-[#F4F2EC] rounded-2xl flex items-start justify-between gap-3 transition-colors hover:bg-[#ede9de]"
                    >
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[10px] font-bold text-[#0e4d35] bg-white px-2.5 py-0.5 rounded-full">
                            {ann.tag}
                          </span>
                          <span className="text-[10px] font-bold text-stone-600 bg-stone-200/70 px-2.5 py-0.5 rounded-full">
                            Tampil di: {getTargetPageLabel(ann.target_page)}
                          </span>
                          <span className="text-[10px] font-semibold text-stone-500 bg-white/80 px-2.5 py-0.5 rounded-full">
                            {expireDateOnly
                              ? `s/d ${formatDateOnlyIndo(expireDateOnly)}`
                              : "Tanpa batas waktu"}
                          </span>
                        </div>
                        <h4 className="text-sm font-bold text-stone-900">
                          {ann.title}
                        </h4>
                        <p className="text-xs text-stone-600 leading-relaxed">
                          {ann.content}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteAnnouncement(ann.id)}
                        className="text-stone-400 hover:text-red-600 text-xs font-bold cursor-pointer p-1"
                        title="Hapus pengumuman"
                      >
                        ✕
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* ==================== HALAMAN 5: MEMBERSHIP & PEMBAYARAN ==================== */}
        {activeNav === "payments" && (
          <div
            key="nav-payments"
            className="animate-fadeSlideIn bg-white rounded-3xl p-6 border border-stone-200/80 shadow-2xs space-y-5"
          >
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
              <div>
                <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
                  TRANSAKSI VIP OTOMATIS &amp; MANUAL
                </span>
                <h2 className="text-2xl font-serif font-bold text-stone-900">
                  Riwayat &amp; Verifikasi Pembayaran VIP
                </h2>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full lg:w-auto">
                <div className="relative w-full sm:w-64">
                  <input
                    type="text"
                    value={paymentSearch}
                    onChange={(e) => setPaymentSearch(e.target.value)}
                    placeholder="Cari nama, paket, atau invoice..."
                    className="w-full bg-[#F4F2EC] border border-stone-200/80 rounded-2xl px-4 py-2.5 pr-8 text-xs font-semibold text-stone-800 placeholder-stone-400 focus:outline-none focus:border-[#0e4d35]"
                  />
                  {paymentSearch && (
                    <button
                      type="button"
                      onClick={() => setPaymentSearch("")}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 text-xs font-bold cursor-pointer"
                    >
                      ✕
                    </button>
                  )}
                </div>

                <AdminDropdown
                  value={paymentStatusFilter}
                  onChange={setPaymentStatusFilter}
                  className="w-full sm:w-52"
                  options={[
                    { value: "all", label: "Semua Transaksi" },
                    { value: "pending", label: "Menunggu Kasir" },
                    {
                      value: "pending_midtrans",
                      label: "Menunggu Bayar (Midtrans)",
                    },
                    { value: "paid", label: "Lunas" },
                    { value: "rejected", label: "Dibatalkan" },
                  ]}
                />
              </div>
            </div>

            {filteredPayments.length === 0 ? (
              <p className="text-xs text-stone-500 bg-[#F4F2EC] p-6 rounded-2xl text-center">
                Tidak ada transaksi pembayaran VIP yang sesuai filter.
              </p>
            ) : (
              <div className="space-y-2.5">
                {filteredPayments.map((pay) => {
                  const matchedMember = members.find(
                    (m) => m.id === pay.user_id,
                  );
                  const displayName =
                    pay.member_name ||
                    matchedMember?.full_name ||
                    matchedMember?.email ||
                    "Member";
                  const displayDuration =
                    pay.duration_days ||
                    ((pay.plan_name || "").toLowerCase().includes("harian")
                      ? 1
                      : 30);
                  const statusLower = String(pay.status || "").toLowerCase();
                  const isPending = statusLower === "pending";
                  const isPaid = PAID_STATUSES.includes(statusLower);
                  const isCash = isCashPayment(pay);

                  return (
                    <div
                      key={pay.id}
                      className="p-4 bg-[#F4F2EC] rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors hover:bg-[#ede9de]"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-xs font-bold text-stone-900">
                            {displayName} — {pay.plan_name} ({displayDuration}{" "}
                            hari)
                          </p>
                          {isPending &&
                            isCash &&
                            isDailyPlanName(pay.plan_name) && (
                              <span className="text-[10px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md">
                                Durasi dihitung ulang saat verifikasi
                              </span>
                            )}
                          {pay.order_id && (
                            <span className="text-[10px] font-mono bg-white text-stone-600 px-2 py-0.5 rounded-md border border-stone-200/70">
                              {pay.order_id}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-stone-500">
                          {formatRupiahFull(pay.amount)} ·{" "}
                          {formatPaymentMethodLabel(pay)} ·{" "}
                          {formatDateTimeIndo(pay.created_at)}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setReceiptPreview({
                              ...pay,
                              resolvedMemberName: displayName,
                            })
                          }
                          className="bg-white hover:bg-stone-100 border border-stone-200 text-stone-700 text-[11px] font-bold px-3 py-1.5 rounded-xl cursor-pointer"
                        >
                          Struk
                        </button>

                        {isPending && isCash ? (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                setPaymentConfirmModal({
                                  payment: {
                                    ...pay,
                                    resolvedMemberName: displayName,
                                  },
                                  action: "reject",
                                })
                              }
                              className="bg-white hover:bg-red-50 border border-red-200 text-red-700 text-[11px] font-bold px-3 py-1.5 rounded-xl cursor-pointer"
                            >
                              Tolak
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setPaymentConfirmModal({
                                  payment: {
                                    ...pay,
                                    resolvedMemberName: displayName,
                                  },
                                  action: "verify",
                                })
                              }
                              className="bg-[#0e4d35] hover:bg-[#093625] text-white text-[11px] font-bold px-4 py-1.5 rounded-xl cursor-pointer"
                            >
                              Verifikasi &amp; Aktifkan VIP
                            </button>
                          </>
                        ) : isPending && !isCash ? (
                          <span className="bg-sky-100 text-sky-800 text-[10px] font-bold px-3 py-1.5 rounded-full uppercase">
                            MENUNGGU BAYAR (MIDTRANS)
                          </span>
                        ) : isPaid ? (
                          <span className="bg-[#E3F1EA] text-[#0e4d35] text-[10px] font-bold px-3 py-1.5 rounded-full uppercase">
                            {isCash ? "LUNAS (CASH)" : "LUNAS (MIDTRANS)"}
                          </span>
                        ) : (
                          <span className="bg-red-100 text-red-700 text-[10px] font-bold px-3 py-1.5 rounded-full uppercase">
                            DIBATALKAN
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ==================== HALAMAN 6: LAPORAN LENGKAP ==================== */}
        {activeNav === "reports" && (
          <div
            key="nav-reports"
            id="printable-report-area"
            className="animate-fadeSlideIn space-y-6 pb-8"
          >
            <div className="bg-white rounded-3xl p-6 border border-stone-200/80 shadow-2xs space-y-6">
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
                <div>
                  <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
                    REKAPITULASI KEUANGAN &amp; KEHADIRAN
                  </span>
                  <h2 className="text-2xl sm:text-3xl font-serif font-bold text-stone-900 mt-0.5">
                    Laporan Operasional Gym
                  </h2>
                  <p className="text-xs text-stone-500 mt-1">
                    Periode aktif: <strong>{reportPeriodLabel}</strong>
                  </p>
                </div>

                <div className="no-print flex flex-wrap items-center gap-2.5">
                  <AdminDropdown
                    value={reportPeriod}
                    onChange={setReportPeriod}
                    className="w-44"
                    options={[
                      { value: "today", label: "Hari Ini" },
                      { value: "month", label: "Bulan Ini" },
                      { value: "all", label: "Semua Waktu" },
                    ]}
                  />

                  <button
                    type="button"
                    onClick={handleExportExcel}
                    className="bg-[#E3F1EA] hover:bg-[#d2e8dd] text-[#0e4d35] text-xs font-bold px-4 py-2.5 rounded-2xl cursor-pointer transition-colors"
                  >
                    Export Excel (.xls)
                  </button>
                  <button
                    type="button"
                    onClick={handlePrintReportPdf}
                    className="bg-[#0e4d35] hover:bg-[#093625] text-white text-xs font-bold px-4 py-2.5 rounded-2xl cursor-pointer transition-colors"
                  >
                    Cetak PDF / Print
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="p-5 bg-[#0e382b] text-white rounded-3xl space-y-1 transition-transform hover:-translate-y-0.5">
                  <span className="text-[10px] font-bold text-emerald-300/80 uppercase tracking-wider block">
                    TOTAL PENDAPATAN
                  </span>
                  <p className="text-2xl sm:text-3xl font-serif font-bold text-[#D4AF37]">
                    {formatRupiahFull(reportRevenueTotal)}
                  </p>
                  <p className="text-[11px] text-emerald-100/75">
                    {reportPeriodLabel}
                  </p>
                </div>

                <div className="p-5 bg-[#F4F2EC] rounded-3xl space-y-1 transition-transform hover:-translate-y-0.5">
                  <span className="text-[10px] font-bold text-stone-500 uppercase tracking-wider block">
                    TRANSAKSI LUNAS
                  </span>
                  <p className="text-2xl sm:text-3xl font-serif font-bold text-stone-900">
                    {reportPayments.length} transaksi
                  </p>
                  <p className="text-[11px] text-[#0e4d35] font-semibold">
                    Terverifikasi sistem &amp; kasir
                  </p>
                </div>

                <div className="p-5 bg-[#F4F2EC] rounded-3xl space-y-1 transition-transform hover:-translate-y-0.5">
                  <span className="text-[10px] font-bold text-stone-500 uppercase tracking-wider block">
                    TOTAL KUNJUNGAN BULAN INI
                  </span>
                  <p className="text-2xl sm:text-3xl font-serif font-bold text-stone-900">
                    {monthlyLogsCount} kunjungan
                  </p>
                  <p className="text-[11px] text-stone-500">
                    Bulan Ini ({currentMonthPrefix}) · QR &amp; manual
                  </p>
                </div>

                <div className="p-5 bg-[#F4F2EC] rounded-3xl space-y-1 transition-transform hover:-translate-y-0.5">
                  <span className="text-[10px] font-bold text-stone-500 uppercase tracking-wider block">
                    MEMBER VIP AKTIF
                  </span>
                  <p className="text-2xl sm:text-3xl font-serif font-bold text-stone-900">
                    {vipMembersCount} akun
                  </p>
                  <p className="text-[11px] text-[#0e4d35] font-semibold">
                    {members.length > 0
                      ? `${Math.round((vipMembersCount / members.length) * 100)}% dari ${members.length} akun`
                      : "0 akun terdaftar"}
                  </p>
                </div>
              </div>

              <div className="space-y-3 pt-1">
                <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                  RINCIAN PEMASUKAN PER PAKET MEMBERSHIP
                </span>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {packageBreakdown.map((pkg) => (
                    <div
                      key={pkg.id}
                      className="p-4 rounded-2xl border border-stone-200/80 bg-stone-50/70 flex items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-xs font-bold text-stone-900">
                          {pkg.label}
                        </p>
                        <p className="text-[11px] text-stone-500">{pkg.desc}</p>
                        <span className="inline-block mt-1.5 text-[10px] font-bold text-[#0e4d35] bg-[#E3F1EA] px-2.5 py-0.5 rounded-full">
                          {pkg.count} transaksi
                        </span>
                      </div>
                      <p className="text-base font-serif font-bold text-stone-900 shrink-0">
                        {formatRupiahFull(pkg.total)}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="bg-white rounded-3xl p-6 sm:p-7 border border-stone-200/80 shadow-2xs space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 pb-4">
                <div>
                  <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
                    PRATINJAU DATA EKSPOR
                  </span>
                  <h3 className="text-lg font-serif font-bold text-stone-900">
                    {reportTab === "finance"
                      ? `Rincian Transaksi Lunas (${reportPayments.length})`
                      : `Riwayat Kehadiran Member (${reportLogs.length})`}
                  </h3>
                </div>

                <div className="no-print flex gap-1.5 bg-[#F4F2EC] p-1 rounded-2xl">
                  <button
                    type="button"
                    onClick={() => setReportTab("finance")}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                      reportTab === "finance"
                        ? "bg-[#0e4d35] text-white"
                        : "text-stone-600 hover:text-stone-900"
                    }`}
                  >
                    Transaksi Keuangan
                  </button>
                  <button
                    type="button"
                    onClick={() => setReportTab("attendance")}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                      reportTab === "attendance"
                        ? "bg-[#0e4d35] text-white"
                        : "text-stone-600 hover:text-stone-900"
                    }`}
                  >
                    Log Kehadiran
                  </button>
                </div>
              </div>

              {reportTab === "finance" ? (
                <div className="w-full min-w-0 overflow-x-auto pb-1">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-stone-200 text-[10px] font-bold text-stone-400 uppercase">
                        <th className="py-3.5 px-3">No. Invoice</th>
                        <th className="py-3.5 px-3">Waktu</th>
                        <th className="py-3.5 px-3">Nama Member</th>
                        <th className="py-3.5 px-3">Paket</th>
                        <th className="py-3.5 px-3">Metode</th>
                        <th className="py-3.5 px-3 text-right">Nominal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {displayedReportPayments.length === 0 ? (
                        <tr>
                          <td
                            colSpan="6"
                            className="py-8 text-center text-stone-500"
                          >
                            Belum ada transaksi lunas pada periode ini.
                          </td>
                        </tr>
                      ) : (
                        displayedReportPayments.map((p) => (
                          <tr key={p.id} className="hover:bg-[#F4F2EC]/50">
                            <td className="py-3.5 px-3 font-mono text-[11px] text-stone-700">
                              {p.order_id || "-"}
                            </td>
                            <td className="py-3.5 px-3 text-stone-600">
                              {formatDateTimeIndo(p.created_at)}
                            </td>
                            <td className="py-3.5 px-3 font-bold text-stone-900">
                              {p.member_name || "Member"}
                            </td>
                            <td className="py-3.5 px-3 text-stone-700">
                              {p.plan_name}
                            </td>
                            <td className="py-3.5 px-3 text-stone-600">
                              {formatPaymentMethodLabel(p)}
                            </td>
                            <td className="py-3.5 px-3 text-right font-bold text-[#0e4d35]">
                              {formatRupiahFull(p.amount)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="w-full min-w-0 overflow-x-auto pb-1">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-stone-200 text-[10px] font-bold text-stone-400 uppercase">
                        <th className="py-3.5 px-3">Tanggal</th>
                        <th className="py-3.5 px-3">Jam Masuk</th>
                        <th className="py-3.5 px-3">Nama Member</th>
                        <th className="py-3.5 px-3">Status</th>
                        <th className="py-3.5 px-3">Metode Absensi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {displayedReportLogs.length === 0 ? (
                        <tr>
                          <td
                            colSpan="5"
                            className="py-8 text-center text-stone-500"
                          >
                            Belum ada catatan kehadiran pada periode ini.
                          </td>
                        </tr>
                      ) : (
                        displayedReportLogs.map((l) => (
                          <tr key={l.id} className="hover:bg-[#F4F2EC]/50">
                            <td className="py-3.5 px-3 font-medium text-stone-700 capitalize">
                              {formatHariTanggalBulan(l.check_in_date)}
                            </td>
                            <td className="py-3.5 px-3 font-bold text-stone-900">
                              {formatCheckInTimeOnly(l)}
                            </td>
                            <td className="py-3.5 px-3 font-bold text-stone-900">
                              {l.member_name}
                            </td>
                            <td className="py-3.5 px-3">
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                                  l.is_vip
                                    ? "bg-[#0e382b] text-[#D4AF37]"
                                    : "bg-[#F4F2EC] text-stone-600"
                                }`}
                              >
                                {l.is_vip ? "VIP" : "Gratis"}
                              </span>
                            </td>
                            <td className="py-3.5 px-3 text-stone-600">
                              <span>
                                {formatAttendanceMethodLabel(l.method, l)}
                              </span>
                              {isSundayWeeklyAttendance(l) &&
                                l.qr_token_used && (
                                  <span className="ml-1.5 font-mono text-[10px] bg-amber-50 text-amber-800 border border-amber-200 px-2 py-0.5 rounded-md">
                                    {l.qr_token_used}
                                  </span>
                                )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              {activeReportListCount > 5 && (
                <div className="no-print pt-3 pb-1 border-t border-stone-100 flex justify-center">
                  <button
                    type="button"
                    onClick={() => setIsReportTableExpanded((prev) => !prev)}
                    className="inline-flex items-center gap-2 bg-[#F4F2EC] hover:bg-[#E3F1EA] text-[#0e4d35] font-bold text-xs px-5 py-2.5 rounded-full transition-colors cursor-pointer"
                  >
                    <span>
                      {isReportTableExpanded
                        ? "Tampilkan lebih sedikit (5 data)"
                        : `Lihat semua (${activeReportListCount} data)`}
                    </span>
                    <svg
                      className={`w-3.5 h-3.5 transition-transform duration-200 ${
                        isReportTableExpanded ? "rotate-180" : ""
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
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================== HALAMAN 7: PENGATURAN KOORDINAT & OPERASIONAL GYM ==================== */}
        {activeNav === "settings" && (
          <div
            key="nav-settings"
            className="animate-fadeSlideIn w-full bg-white rounded-3xl p-6 sm:p-8 border border-stone-200/80 shadow-2xs space-y-6"
          >
            <div>
              <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
                GEOFENCING, LOKASI &amp; OPERASIONAL GYM
              </span>
              <h2 className="text-2xl sm:text-3xl font-serif font-bold text-stone-900 mt-0.5">
                Alamat, Koordinat &amp; Pengaturan Sistem
              </h2>
              <p className="text-xs text-stone-500 mt-1 leading-relaxed max-w-3xl">
                Atur alamat resmi gym (akan ditampilkan pada halaman Info &amp;
                Landing Page), kunci titik koordinat GPS untuk validasi absensi
                member, serta tentukan durasi auto check-out.
              </p>
            </div>

            <form onSubmit={handleSaveSettings} className="space-y-5">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-7">
                  <label className="text-[10px] font-bold text-stone-500 uppercase block mb-1.5">
                    ALAMAT LENGKAP GYM
                  </label>
                  <input
                    type="text"
                    placeholder="Contoh: Jl. Jenderal Sudirman No. 45, Kota Jambi"
                    value={gymSettings.gym_address}
                    onChange={(e) =>
                      setGymSettings((p) => ({
                        ...p,
                        gym_address: e.target.value,
                      }))
                    }
                    className="w-full bg-[#F4F2EC] border border-stone-200/80 rounded-2xl px-4 py-3 text-xs font-bold text-stone-800 focus:outline-none focus:border-[#0e4d35]"
                  />
                </div>

                <div className="lg:col-span-5">
                  <label className="text-[10px] font-bold text-stone-500 uppercase block mb-1.5">
                    WHATSAPP ADMIN / KASIR
                  </label>
                  <input
                    type="text"
                    placeholder="Contoh: 081234567890"
                    value={gymSettings.whatsapp_number}
                    onChange={(e) =>
                      setGymSettings((p) => ({
                        ...p,
                        whatsapp_number: e.target.value,
                      }))
                    }
                    className="w-full bg-[#F4F2EC] border border-stone-200/80 rounded-2xl px-4 py-3 text-xs font-bold text-stone-800 focus:outline-none focus:border-[#0e4d35]"
                  />
                </div>

                <div className="lg:col-span-12">
                  <label className="text-[10px] font-bold text-stone-500 uppercase block mb-1.5">
                    JAM OPERASIONAL GYM
                  </label>
                  <textarea
                    rows={3}
                    placeholder={
                      "Senin–Jumat: 08.00 – 12.00 & 16.00 – 23.00 WIB\nSabtu: 08.00 – 12.00 & 16.00 – 18.00 WIB\nMinggu: Tutup (Olahraga di rumah / gym lain)"
                    }
                    value={gymSettings.operational_hours}
                    onChange={(e) =>
                      setGymSettings((p) => ({
                        ...p,
                        operational_hours: e.target.value,
                      }))
                    }
                    className="w-full bg-[#F4F2EC] border border-stone-200/80 rounded-2xl px-4 py-3 text-xs font-bold text-stone-800 leading-relaxed focus:outline-none focus:border-[#0e4d35] resize-y"
                  />
                  <p className="text-[10px] text-stone-400 font-medium mt-1">
                    Tekan Enter untuk membuat baris baru agar jadwal di Landing
                    Page tampil rapi per hari.
                  </p>
                </div>

                <div className="lg:col-span-6">
                  <label className="text-[10px] font-bold text-stone-500 uppercase block mb-1.5">
                    LINK INSTAGRAM
                  </label>
                  <input
                    type="text"
                    placeholder="Contoh: https://instagram.com/namagym"
                    value={gymSettings.instagram_url}
                    onChange={(e) =>
                      setGymSettings((p) => ({
                        ...p,
                        instagram_url: e.target.value,
                      }))
                    }
                    className="w-full bg-[#F4F2EC] border border-stone-200/80 rounded-2xl px-4 py-3 text-xs font-bold text-stone-800 focus:outline-none focus:border-[#0e4d35]"
                  />
                </div>

                <div className="lg:col-span-6">
                  <label className="text-[10px] font-bold text-stone-500 uppercase block mb-1.5">
                    LINK TIKTOK
                  </label>
                  <input
                    type="text"
                    placeholder="Contoh: https://tiktok.com/@namagym"
                    value={gymSettings.tiktok_url}
                    onChange={(e) =>
                      setGymSettings((p) => ({
                        ...p,
                        tiktok_url: e.target.value,
                      }))
                    }
                    className="w-full bg-[#F4F2EC] border border-stone-200/80 rounded-2xl px-4 py-3 text-xs font-bold text-stone-800 focus:outline-none focus:border-[#0e4d35]"
                  />
                </div>
              </div>

              <div className="bg-[#E3F1EA] p-4 sm:p-5 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-[#0e4d35]">
                    Ambil Titik Koordinat Gedung Gym
                  </p>
                  <p className="text-[11px] text-stone-600">
                    Klik saat kamu berada di lokasi gym atau tempel koordinat
                    dari Google Maps.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  {gymSettings.latitude !== "" &&
                    gymSettings.longitude !== "" && (
                      <a
                        href={`https://www.google.com/maps?q=${gymSettings.latitude},${gymSettings.longitude}`}
                        target="_blank"
                        rel="noreferrer"
                        className="bg-white hover:bg-stone-50 border border-emerald-200 text-[#0e4d35] font-bold text-xs px-4 py-2.5 rounded-xl transition-colors"
                      >
                        Lihat di Google Maps ↗
                      </a>
                    )}

                  <button
                    type="button"
                    disabled={isGettingGps}
                    onClick={handleCaptureCurrentLocation}
                    className="bg-[#0e4d35] hover:bg-[#093625] text-white font-bold text-xs px-4 py-2.5 rounded-xl cursor-pointer transition-colors"
                  >
                    {isGettingGps ? "Mendeteksi GPS..." : "Ambil Koordinat"}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="text-[10px] font-bold text-stone-500 uppercase block mb-1.5">
                    LATITUDE GYM
                  </label>
                  <input
                    type="number"
                    step="any"
                    placeholder="-1.610123"
                    value={gymSettings.latitude}
                    onChange={(e) =>
                      setGymSettings((p) => ({
                        ...p,
                        latitude: e.target.value,
                      }))
                    }
                    className="w-full bg-[#F4F2EC] border border-stone-200/80 rounded-2xl px-4 py-3 text-xs font-bold text-stone-800 focus:outline-none focus:border-[#0e4d35]"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-bold text-stone-500 uppercase block mb-1.5">
                    LONGITUDE GYM
                  </label>
                  <input
                    type="number"
                    step="any"
                    placeholder="103.613123"
                    value={gymSettings.longitude}
                    onChange={(e) =>
                      setGymSettings((p) => ({
                        ...p,
                        longitude: e.target.value,
                      }))
                    }
                    className="w-full bg-[#F4F2EC] border border-stone-200/80 rounded-2xl px-4 py-3 text-xs font-bold text-stone-800 focus:outline-none focus:border-[#0e4d35]"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-bold text-stone-500 uppercase block mb-1.5">
                    RADIUS AREA (METER)
                  </label>
                  <input
                    type="number"
                    min="20"
                    max="500"
                    value={gymSettings.radius_meters}
                    onChange={(e) =>
                      setGymSettings((p) => ({
                        ...p,
                        radius_meters: e.target.value,
                      }))
                    }
                    className="w-full bg-[#F4F2EC] border border-stone-200/80 rounded-2xl px-4 py-3 text-xs font-bold text-stone-800 focus:outline-none focus:border-[#0e4d35]"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-bold text-stone-500 uppercase block mb-1.5">
                    AUTO CHECK-OUT (MENIT)
                  </label>
                  <input
                    type="number"
                    min="30"
                    value={gymSettings.auto_checkout_minutes}
                    onChange={(e) =>
                      setGymSettings((p) => ({
                        ...p,
                        auto_checkout_minutes: e.target.value,
                      }))
                    }
                    className="w-full bg-[#F4F2EC] border border-stone-200/80 rounded-2xl px-4 py-3 text-xs font-bold text-stone-800 focus:outline-none focus:border-[#0e4d35]"
                  />
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-[#F4F2EC] border border-stone-200/80 flex items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-bold text-stone-900">
                    Wajibkan Validasi Radius GPS Saat Member Absen
                  </p>
                  <p className="text-[11px] text-stone-500 mt-0.5">
                    Nonaktifkan sementara jika sinyal GPS di dalam ruangan
                    sedang kurang akurat agar member tetap bisa check-in.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setGymSettings((p) => ({
                      ...p,
                      gps_validation_enabled: !p.gps_validation_enabled,
                    }))
                  }
                  className={`w-12 h-7 rounded-full p-1 transition-colors cursor-pointer shrink-0 ${
                    gymSettings.gps_validation_enabled
                      ? "bg-[#0e4d35]"
                      : "bg-stone-300"
                  }`}
                >
                  <div
                    className={`w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                      gymSettings.gps_validation_enabled
                        ? "translate-x-5"
                        : "translate-x-0"
                    }`}
                  />
                </button>
              </div>

              <button
                type="submit"
                disabled={isSavingSettings}
                className="w-full bg-[#0e4d35] hover:bg-[#093625] text-white font-bold text-xs py-3.5 rounded-2xl cursor-pointer transition-colors"
              >
                {isSavingSettings
                  ? "Menyimpan Pengaturan..."
                  : "Simpan Alamat & Pengaturan"}
              </button>
            </form>
          </div>
        )}
      </main>

      {/* ==================== MODAL: SEMUA CHECK-IN HARI INI ==================== */}
      {isAllTodayCheckInModalOpen && (
        <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="animate-modalPop bg-white rounded-3xl max-w-2xl w-full p-6 sm:p-7 space-y-5 shadow-2xl border border-stone-100 max-h-[85vh] flex flex-col">
            <div className="flex items-start justify-between gap-3 border-b border-stone-100 pb-4 shrink-0">
              <div>
                <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
                  CHECK-IN TERBARU · {todayStr}
                </span>
                <h3 className="text-2xl font-serif font-bold text-stone-900 mt-0.5">
                  Semua Member Masuk Hari Ini ({todayLogs.length})
                </h3>
                <p className="text-xs text-stone-500 mt-0.5">
                  {insideCount} member masih berada di dalam area gym saat ini.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsAllTodayCheckInModalOpen(false);
                  setDashboardCheckInSearch("");
                }}
                className="w-9 h-9 rounded-full bg-stone-100 hover:bg-stone-200 text-stone-600 flex items-center justify-center text-xs font-bold cursor-pointer shrink-0"
              >
                ✕
              </button>
            </div>

            {todayLogs.length > 0 && (
              <div className="shrink-0">
                <input
                  type="text"
                  value={dashboardCheckInSearch}
                  onChange={(e) => setDashboardCheckInSearch(e.target.value)}
                  placeholder="Cari nama member yang check-in hari ini..."
                  className="w-full bg-[#F4F2EC] border border-stone-200/80 rounded-2xl px-4 py-2.5 text-xs font-semibold text-stone-800 placeholder-stone-400 focus:outline-none focus:border-[#0e4d35]"
                />
              </div>
            )}

            <div className="overflow-y-auto flex-1 space-y-2.5 pr-1">
              {filteredDashboardModalLogs.length === 0 ? (
                <div className="p-10 text-center bg-[#F4F2EC] rounded-2xl space-y-1.5">
                  <p className="text-sm font-bold text-stone-700">
                    {todayLogs.length === 0
                      ? "Belum ada check-in member hari ini."
                      : "Nama member tidak ditemukan."}
                  </p>
                  <p className="text-xs text-stone-500">
                    Nama member akan muncul otomatis saat mereka scan QR atau
                    memasukkan kode {activeDailyCode}.
                  </p>
                </div>
              ) : (
                filteredDashboardModalLogs.map((log) => {
                  const isInside = isLogStillInside(log);
                  return (
                    <div
                      key={log.id}
                      className="p-4 bg-[#F4F2EC] rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-stone-900">
                            {log.member_name}
                          </span>
                          <span
                            className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full ${
                              log.is_vip
                                ? "bg-[#0e382b] text-[#D4AF37]"
                                : "bg-white text-stone-600"
                            }`}
                          >
                            {log.is_vip ? "VIP" : "Gratis"}
                          </span>
                          <span
                            className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full ${
                              isInside
                                ? "bg-[#E3F1EA] text-[#0e4d35]"
                                : "bg-stone-200 text-stone-600"
                            }`}
                          >
                            {isInside ? "Di Dalam Gym" : "Sudah Keluar"}
                          </span>
                        </div>
                        <p className="text-[11px] text-stone-500 mt-1">
                          Masuk pukul{" "}
                          <strong>{formatCheckInTimeOnly(log)}</strong> ·{" "}
                          {formatAttendanceMethodLabel(log.method, log)}
                          {isSundayWeeklyAttendance(log) && log.qr_token_used
                            ? ` · Kode: ${log.qr_token_used}`
                            : ""}
                        </p>
                      </div>

                      {isInside && (
                        <button
                          type="button"
                          onClick={() => handleForceCheckOut(log.id)}
                          className="bg-white border border-stone-200 hover:bg-stone-100 text-stone-700 text-[11px] font-bold px-3.5 py-1.5 rounded-xl cursor-pointer shrink-0"
                        >
                          Tandai Keluar
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            <div className="pt-2 border-t border-stone-100 flex justify-end shrink-0">
              <button
                type="button"
                onClick={() => {
                  setIsAllTodayCheckInModalOpen(false);
                  setDashboardCheckInSearch("");
                }}
                className="bg-[#0e4d35] hover:bg-[#093625] text-white font-bold text-xs px-5 py-2.5 rounded-xl cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL KONFIRMASI TOGGLE VIP MEMBER ==================== */}
      {vipConfirmModal && (
        <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="animate-modalPop bg-white rounded-3xl max-w-sm w-full p-6 space-y-4 shadow-2xl border border-stone-100">
            <div className="space-y-1.5">
              <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
                KONFIRMASI PERUBAHAN STATUS
              </span>
              <h3 className="text-xl font-serif font-bold text-stone-900">
                {vipConfirmModal.nextVip
                  ? "Aktifkan Kembali Akses VIP?"
                  : "Jeda / Nonaktifkan Akses VIP?"}
              </h3>
              <p className="text-xs text-stone-600 leading-relaxed">
                {vipConfirmModal.nextVip ? (
                  <>
                    Kamu yakin ingin mengaktifkan kembali status VIP milik{" "}
                    <strong>
                      {vipConfirmModal.member.full_name ||
                        vipConfirmModal.member.email}
                    </strong>{" "}
                    sesuai sisa masa aktif yang masih tersimpan?
                  </>
                ) : (
                  <>
                    Kamu yakin ingin menonaktifkan sementara status VIP milik{" "}
                    <strong>
                      {vipConfirmModal.member.full_name ||
                        vipConfirmModal.member.email}
                    </strong>
                    ? Sisa hari berlangganan akan dijeda dan tetap tersimpan.
                  </>
                )}
              </p>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                disabled={isUpdatingVip}
                onClick={() => setVipConfirmModal(null)}
                className="flex-1 bg-stone-100 hover:bg-stone-200 text-stone-800 font-bold text-xs py-3 rounded-xl cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isUpdatingVip}
                onClick={handleConfirmToggleVip}
                className={`flex-1 font-bold text-xs py-3 rounded-xl cursor-pointer text-white ${
                  vipConfirmModal.nextVip
                    ? "bg-[#0e4d35] hover:bg-[#093625]"
                    : "bg-amber-600 hover:bg-amber-700"
                }`}
              >
                {isUpdatingVip ? "Memproses..." : "Ya, Lanjutkan"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL KONFIRMASI BEKUKAN / PULIHKAN AKUN ==================== */}
      {suspendConfirmModal && (
        <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="animate-modalPop bg-white rounded-3xl max-w-sm w-full p-6 space-y-4 shadow-2xl border border-stone-100">
            <div className="space-y-1.5">
              <span
                className={`text-[10px] font-bold uppercase tracking-widest block ${
                  suspendConfirmModal.nextSuspended
                    ? "text-red-600"
                    : "text-[#0e4d35]"
                }`}
              >
                KEAMANAN &amp; TATA TERTIB GYM
              </span>
              <h3 className="text-xl font-serif font-bold text-stone-900">
                {suspendConfirmModal.nextSuspended
                  ? "Bekukan Akun Member?"
                  : "Pulihkan Akun Member?"}
              </h3>
              <p className="text-xs text-stone-600 leading-relaxed">
                {suspendConfirmModal.nextSuspended ? (
                  <>
                    Akun{" "}
                    <strong>
                      {suspendConfirmModal.member.full_name ||
                        suspendConfirmModal.member.email}
                    </strong>{" "}
                    akan dikunci sepenuhnya sehingga tidak dapat membuka portal
                    member, melakukan absensi QR/kode, maupun membeli paket VIP.
                    Seluruh riwayat keuangannya tetap aman di laporan.
                  </>
                ) : (
                  <>
                    Akses akun{" "}
                    <strong>
                      {suspendConfirmModal.member.full_name ||
                        suspendConfirmModal.member.email}
                    </strong>{" "}
                    akan dibuka kembali seperti semula.
                  </>
                )}
              </p>
            </div>

            {suspendConfirmModal.nextSuspended && (
              <div>
                <label className="text-[10px] font-bold text-stone-500 uppercase block mb-1">
                  ALASAN PEMBEKUAN (DITAMPILKAN KE MEMBER)
                </label>
                <input
                  type="text"
                  placeholder="Contoh: Pelanggaran tata tertib gym"
                  value={suspendReasonInput}
                  onChange={(e) => setSuspendReasonInput(e.target.value)}
                  className="w-full bg-[#F4F2EC] border border-stone-200/80 rounded-2xl px-3.5 py-2.5 text-xs font-semibold text-stone-800 placeholder-stone-400 focus:outline-none focus:border-red-500"
                />
              </div>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                disabled={isUpdatingSuspend}
                onClick={() => {
                  setSuspendConfirmModal(null);
                  setSuspendReasonInput("");
                }}
                className="flex-1 bg-stone-100 hover:bg-stone-200 text-stone-800 font-bold text-xs py-3 rounded-xl cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isUpdatingSuspend}
                onClick={handleConfirmSuspendMember}
                className={`flex-1 font-bold text-xs py-3 rounded-xl cursor-pointer text-white ${
                  suspendConfirmModal.nextSuspended
                    ? "bg-red-600 hover:bg-red-700"
                    : "bg-[#0e4d35] hover:bg-[#093625]"
                }`}
              >
                {isUpdatingSuspend
                  ? "Memproses..."
                  : suspendConfirmModal.nextSuspended
                    ? "Ya, Bekukan Akun"
                    : "Ya, Pulihkan Akun"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL KONFIRMASI HAPUS AKUN KOSONG ==================== */}
      {deleteMemberModal && (
        <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="animate-modalPop bg-white rounded-3xl max-w-sm w-full p-6 space-y-4 shadow-2xl border border-stone-100">
            <div className="space-y-1.5">
              <span className="text-[10px] font-bold text-red-600 uppercase tracking-widest block">
                HAPUS AKUN TANPA AKTIVITAS
              </span>
              <h3 className="text-xl font-serif font-bold text-stone-900">
                Hapus Permanen Akun Ini?
              </h3>
              <p className="text-xs text-stone-600 leading-relaxed">
                Akun{" "}
                <strong>
                  {deleteMemberModal.full_name || deleteMemberModal.email}
                </strong>{" "}
                tercatat belum memiliki riwayat transaksi maupun absensi. Akun
                akan dihapus bersih dari database dan sistem login Supabase.
              </p>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                disabled={isDeletingMember}
                onClick={() => setDeleteMemberModal(null)}
                className="flex-1 bg-stone-100 hover:bg-stone-200 text-stone-800 font-bold text-xs py-3 rounded-xl cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isDeletingMember}
                onClick={handleConfirmDeleteEmptyMember}
                className="flex-1 bg-red-600 hover:bg-red-700 font-bold text-xs py-3 rounded-xl cursor-pointer text-white"
              >
                {isDeletingMember ? "Menghapus..." : "Ya, Hapus Permanen"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL RESET PASSWORD MEMBER ==================== */}
      {resetPasswordModal && (
        <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmResetPassword}
            className="animate-modalPop bg-white rounded-3xl max-w-sm w-full p-6 space-y-4 shadow-2xl border border-stone-100"
          >
            <div className="space-y-1.5">
              <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
                KEAMANAN &amp; AKSES MEMBER
              </span>
              <h3 className="text-xl font-serif font-bold text-stone-900">
                Reset Password Member
              </h3>
              <p className="text-xs text-stone-600 leading-relaxed">
                Atur password baru untuk akun{" "}
                <strong>
                  {resetPasswordModal.full_name || resetPasswordModal.email}
                </strong>
                {resetPasswordModal.full_name && resetPasswordModal.email
                  ? ` (${resetPasswordModal.email})`
                  : ""}
                . Cocok untuk member yang lupa password atau emailnya tidak
                aktif.
              </p>
            </div>

            <div className="space-y-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[10px] font-bold text-stone-500 uppercase">
                    PASSWORD BARU
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleGenerateTempPassword}
                      className="text-[10px] font-bold text-[#0e4d35] hover:underline cursor-pointer"
                    >
                      Buat Acak
                    </button>
                    {newPasswordInput && (
                      <button
                        type="button"
                        onClick={handleCopyTempPassword}
                        className="text-[10px] font-bold text-stone-500 hover:text-stone-800 hover:underline cursor-pointer"
                      >
                        Salin
                      </button>
                    )}
                  </div>
                </div>
                <div className="relative">
                  <input
                    type={showNewPassword ? "text" : "password"}
                    value={newPasswordInput}
                    onChange={(e) => {
                      setNewPasswordInput(e.target.value);
                      if (resetPasswordError) setResetPasswordError("");
                    }}
                    placeholder="Awali huruf besar, min. 8 karakter"
                    autoComplete="new-password"
                    className={`w-full bg-[#F4F2EC] border rounded-2xl px-3.5 py-2.5 pr-16 text-xs font-semibold text-stone-800 placeholder-stone-400 focus:outline-none ${
                      newPasswordInput
                        ? /^[A-Z]/.test(newPasswordInput) &&
                          newPasswordInput.length >= 8
                          ? "border-[#0e4d35] focus:border-[#0e4d35]"
                          : "border-red-400 focus:border-red-500"
                        : "border-stone-200/80 focus:border-[#0e4d35]"
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-bold text-stone-500 hover:text-stone-800 focus:outline-none focus-visible:underline cursor-pointer"
                  >
                    {showNewPassword ? "Tutup" : "Lihat"}
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5 text-[10px] font-semibold">
                  <span
                    className={
                      !newPasswordInput
                        ? "text-stone-400"
                        : /^[A-Z]/.test(newPasswordInput)
                          ? "text-[#0e4d35]"
                          : "text-red-600"
                    }
                  >
                    {!newPasswordInput
                      ? "•"
                      : /^[A-Z]/.test(newPasswordInput)
                        ? "✓"
                        : "✕"}{" "}
                    Diawali huruf besar
                  </span>
                  <span
                    className={
                      !newPasswordInput
                        ? "text-stone-400"
                        : newPasswordInput.length >= 8
                          ? "text-[#0e4d35]"
                          : "text-red-600"
                    }
                  >
                    {!newPasswordInput
                      ? "•"
                      : newPasswordInput.length >= 8
                        ? "✓"
                        : "✕"}{" "}
                    Minimal 8 karakter
                  </span>
                </div>
              </div>

              <div>
                <label className="text-[10px] font-bold text-stone-500 uppercase block mb-1">
                  KONFIRMASI PASSWORD BARU
                </label>
                <input
                  type={showNewPassword ? "text" : "password"}
                  value={confirmPasswordInput}
                  onChange={(e) => {
                    setConfirmPasswordInput(e.target.value);
                    if (resetPasswordError) setResetPasswordError("");
                  }}
                  placeholder="Ulangi password baru"
                  autoComplete="new-password"
                  className={`w-full bg-[#F4F2EC] border rounded-2xl px-3.5 py-2.5 text-xs font-semibold text-stone-800 placeholder-stone-400 focus:outline-none ${
                    confirmPasswordInput
                      ? newPasswordInput === confirmPasswordInput
                        ? "border-[#0e4d35] focus:border-[#0e4d35]"
                        : "border-red-400 focus:border-red-500"
                      : "border-stone-200/80 focus:border-[#0e4d35]"
                  }`}
                />
                {confirmPasswordInput && (
                  <p
                    className={`mt-1.5 text-[10px] font-semibold ${
                      newPasswordInput === confirmPasswordInput
                        ? "text-[#0e4d35]"
                        : "text-red-600"
                    }`}
                  >
                    {newPasswordInput === confirmPasswordInput
                      ? "✓ Password cocok"
                      : "✕ Konfirmasi password belum cocok"}
                  </p>
                )}
              </div>

              {resetPasswordError && (
                <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl px-3 py-2 text-[11px] font-semibold">
                  {resetPasswordError}
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                disabled={isResettingPassword}
                onClick={closeResetPasswordModal}
                className="flex-1 bg-stone-100 hover:bg-stone-200 text-stone-800 font-bold text-xs py-3 rounded-xl cursor-pointer disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isResettingPassword}
                className="flex-1 bg-[#0e4d35] hover:bg-[#093625] font-bold text-xs py-3 rounded-xl cursor-pointer text-white disabled:opacity-50"
              >
                {isResettingPassword ? "Menyimpan..." : "Simpan Password"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==================== MODAL KONFIRMASI VERIFIKASI / TOLAK PEMBAYARAN CASH ==================== */}
      {paymentConfirmModal && (
        <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="animate-modalPop bg-white rounded-3xl max-w-sm w-full p-6 space-y-4 shadow-2xl border border-stone-100">
            <div className="space-y-1.5">
              <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
                KONFIRMASI KASIR
              </span>
              <h3 className="text-xl font-serif font-bold text-stone-900">
                {paymentConfirmModal.action === "verify"
                  ? "Konfirmasi Terima Tunai?"
                  : "Batalkan Pesanan Tunai?"}
              </h3>
              <p className="text-xs text-stone-600 leading-relaxed">
                {paymentConfirmModal.action === "verify" ? (
                  <>
                    Pastikan kamu sudah menerima uang tunai sebesar{" "}
                    <strong className="text-[#0e4d35]">
                      {formatRupiahFull(paymentConfirmModal.payment.amount)}
                    </strong>{" "}
                    dari{" "}
                    <strong>
                      {paymentConfirmModal.payment.resolvedMemberName}
                    </strong>{" "}
                    ({paymentConfirmModal.payment.plan_name}) sebelum
                    mengaktifkan VIP.
                  </>
                ) : (
                  <>
                    Pesanan tunai milik{" "}
                    <strong>
                      {paymentConfirmModal.payment.resolvedMemberName}
                    </strong>{" "}
                    sebesar{" "}
                    <strong>
                      {formatRupiahFull(paymentConfirmModal.payment.amount)}
                    </strong>{" "}
                    akan ditandai dibatalkan.
                  </>
                )}
              </p>
            </div>

            {paymentConfirmModal.action === "verify" &&
              isDailyPlanName(paymentConfirmModal.payment.plan_name) && (
                <div className="bg-amber-50 border border-amber-200 rounded-2xl px-3.5 py-2.5 text-[11px] text-amber-900 leading-relaxed">
                  Durasi <strong>Paket Harian</strong> dihitung ulang otomatis
                  saat verifikasi (+1 hari sebelum 23.00 WIB atau jika masih
                  aktif; +2 hari hanya jika belum aktif &amp; diverifikasi mulai
                  23.00 WIB).
                </div>
              )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                disabled={isProcessingPaymentAction}
                onClick={() => setPaymentConfirmModal(null)}
                className="flex-1 bg-stone-100 hover:bg-stone-200 text-stone-800 font-bold text-xs py-3 rounded-xl cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isProcessingPaymentAction}
                onClick={handleConfirmPaymentAction}
                className={`flex-1 font-bold text-xs py-3 rounded-xl cursor-pointer text-white ${
                  paymentConfirmModal.action === "verify"
                    ? "bg-[#0e4d35] hover:bg-[#093625]"
                    : "bg-red-600 hover:bg-red-700"
                }`}
              >
                {isProcessingPaymentAction
                  ? "Memproses..."
                  : paymentConfirmModal.action === "verify"
                    ? "Ya, Aktifkan VIP"
                    : "Ya, Batalkan"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL PRATINJAU STRUK DI ADMIN ==================== */}
      {receiptPreview && (
        <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="animate-modalPop bg-white rounded-3xl max-w-sm w-full p-6 space-y-4 shadow-2xl border border-stone-200">
            <div className="flex items-center justify-between border-b border-dashed border-stone-300 pb-3">
              <div>
                <h3 className="text-base font-black text-stone-900">
                  GYM<span className="text-emerald-600">.</span>
                </h3>
                <p className="text-[10px] font-bold text-stone-500 uppercase tracking-wider">
                  DETAIL STRUK TRANSAKSI
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReceiptPreview(null)}
                className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 text-stone-600 flex items-center justify-center text-xs font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-2 text-xs border-b border-dashed border-stone-300 pb-3.5">
              <div className="flex justify-between gap-2">
                <span className="text-stone-500">No. Invoice</span>
                <span className="font-mono font-bold text-stone-900">
                  {receiptPreview.order_id || "-"}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-stone-500">Nama Member</span>
                <span className="font-bold text-stone-900">
                  {receiptPreview.resolvedMemberName}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-stone-500">Paket</span>
                <span className="font-bold text-stone-900">
                  {receiptPreview.plan_name}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-stone-500">Metode</span>
                <span className="font-bold text-stone-800">
                  {formatPaymentMethodLabel(receiptPreview)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-stone-500">Waktu</span>
                <span className="font-semibold text-stone-800">
                  {formatDateTimeIndo(receiptPreview.created_at)}
                </span>
              </div>
              {receiptPreview.vip_until &&
                PAID_STATUSES.includes(
                  String(receiptPreview.status || "").toLowerCase(),
                ) && (
                  <div className="flex justify-between gap-2">
                    <span className="text-stone-500">VIP Aktif s/d</span>
                    <span className="font-bold text-[#0e4d35] text-right">
                      {formatVipUntilIndo(receiptPreview.vip_until, true, {
                        isDaily: isDailyPlanName(receiptPreview.plan_name),
                      })}
                    </span>
                  </div>
                )}
            </div>

            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-stone-600">NOMINAL</span>
              <span className="text-xl font-serif font-bold text-[#0e4d35]">
                {formatRupiahFull(receiptPreview.amount)}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setReceiptPreview(null)}
              className="w-full bg-[#0e4d35] hover:bg-[#093625] text-white font-bold text-xs py-3 rounded-xl cursor-pointer"
            >
              Tutup
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
