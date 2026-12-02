import { useState, useEffect, useCallback, useRef } from "react";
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
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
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

const getMidnightExpiryIso = (daysToAdd = 30) => {
  const now = new Date();
  return new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + daysToAdd,
    0,
    0,
    0,
    0,
  ).toISOString();
};

const formatVipUntilIndo = (value) => {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  const dateLabel = d.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const diffMs = d.getTime() - Date.now();
  if (diffMs > 0) {
    const remainingDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
    return `${dateLabel} (${remainingDays} hari lagi)`;
  }
  return `${dateLabel} (Kedaluwarsa)`;
};

const PERMANENT_QR_TOKEN = "GYM-OFFICIAL-CHECKIN-QR";

const formatRupiahShort = (amount) => {
  const num = Number(amount) || 0;
  if (num >= 1_000_000) {
    return `Rp ${(num / 1_000_000).toFixed(1).replace(".", ",")} jt`;
  }
  return `Rp ${num.toLocaleString("id-ID")}`;
};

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
  const [globalSearch, setGlobalSearch] = useState("");

  const setActiveNav = useCallback((nextNav) => {
    const resolved = VALID_NAV_IDS.includes(nextNav) ? nextNav : "dashboard";
    setActiveNavState(resolved);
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

  const [isExportDropdownOpen, setIsExportDropdownOpen] = useState(false);
  const exportDropdownRef = useRef(null);

  useEffect(() => {
    const handleOutside = (e) => {
      if (
        exportDropdownRef.current &&
        !exportDropdownRef.current.contains(e.target)
      ) {
        setIsExportDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const [members, setMembers] = useState([]);
  const [todayLogs, setTodayLogs] = useState([]);
  const [weekLogs, setWeekLogs] = useState([]);
  const [payments, setPayments] = useState([]);
  const [announcements, setAnnouncements] = useState([]);
  const [gymSettings, setGymSettings] = useState({
    gym_name: "GYM.",
    gym_address: "",
    latitude: "",
    longitude: "",
    radius_meters: 80,
    max_capacity: 30,
    auto_checkout_minutes: 120,
  });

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
  const [manualMemberId, setManualMemberId] = useState("");
  const [chartRange, setChartRange] = useState("week");

  const [memberFilter, setMemberFilter] = useState("all");

  const [annTitle, setAnnTitle] = useState("");
  const [annTag, setAnnTag] = useState("INFO GYM");
  const [annContent, setAnnContent] = useState("");
  const [isSavingAnn, setIsSavingAnn] = useState(false);

  const [isGettingGps, setIsGettingGps] = useState(false);
  const [isSavingSettings, setIsSavingSettings] = useState(false);

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(""), 3200);
  };

  const ensureDailyCodeInDb = useCallback(
    async (codeToSync) => {
      try {
        const today = getTodayDateString();
        const { data: existing } = await supabase
          .from("gym_qr_sessions")
          .select("*")
          .eq("valid_date", today)
          .eq("is_active", true)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (existing?.qr_token) {
          setActiveDailyCode(existing.qr_token);
          return;
        }

        const { data: inserted } = await supabase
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

        if (inserted?.qr_token) {
          setActiveDailyCode(inserted.qr_token);
        }
      } catch (err) {
        console.error("Sinkronisasi kode harian:", err);
      }
    },
    [userId],
  );

  const fetchAllAdminData = useCallback(
    async (silent = false) => {
      if (!isAdmin) return;
      if (!silent) setIsLoading(true);
      setDbError("");

      try {
        const today = getTodayDateString();
        const nowObj = new Date();
        const dayOfWeek = nowObj.getDay();
        const diffToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
        const mondayObj = new Date(
          nowObj.getFullYear(),
          nowObj.getMonth(),
          nowObj.getDate() - diffToMonday,
        );
        const firstOfMonthObj = new Date(
          nowObj.getFullYear(),
          nowObj.getMonth(),
          1,
        );
        const earliestChartDate =
          mondayObj < firstOfMonthObj ? mondayObj : firstOfMonthObj;
        const earliestChartDateStr = `${earliestChartDate.getFullYear()}-${String(
          earliestChartDate.getMonth() + 1,
        ).padStart(2, "0")}-${String(earliestChartDate.getDate()).padStart(
          2,
          "0",
        )}`;

        const [
          membersRes,
          todayLogsRes,
          historyLogsRes,
          paymentsRes,
          annRes,
          settingsRes,
        ] = await Promise.all([
          supabase
            .from("profiles")
            .select("*")
            .neq("role", "admin")
            .order("created_at", { ascending: false }),
          supabase
            .from("gym_attendance_logs")
            .select("*")
            .eq("check_in_date", today)
            .order("created_at", { ascending: false }),
          supabase
            .from("gym_attendance_logs")
            .select("id, check_in_date")
            .gte("check_in_date", earliestChartDateStr),
          supabase
            .from("gym_payments")
            .select("*")
            .order("created_at", { ascending: false }),
          supabase
            .from("gym_announcements")
            .select("*")
            .order("created_at", { ascending: false }),
          supabase.from("gym_settings").select("*").eq("id", 1).maybeSingle(),
        ]);

        const firstError =
          membersRes.error || todayLogsRes.error || settingsRes.error;

        if (firstError) {
          setDbError(
            `Database admin belum lengkap atau akses ditolak: ${firstError.message}`,
          );
        } else {
          setMembers(membersRes.data || []);
          setTodayLogs(todayLogsRes.data || []);
          setWeekLogs(historyLogsRes.data || []);
          setPayments(paymentsRes.data || []);
          setAnnouncements(annRes.data || []);

          const fallbackAddress =
            localStorage.getItem("gym_saved_address") || "";
          if (settingsRes.data) {
            setGymSettings({
              gym_name: settingsRes.data.gym_name || "GYM.",
              gym_address:
                settingsRes.data.gym_address !== undefined &&
                settingsRes.data.gym_address !== null
                  ? settingsRes.data.gym_address
                  : fallbackAddress,
              latitude: settingsRes.data.latitude ?? "",
              longitude: settingsRes.data.longitude ?? "",
              radius_meters: settingsRes.data.radius_meters ?? 80,
              max_capacity: settingsRes.data.max_capacity ?? 30,
              auto_checkout_minutes:
                settingsRes.data.auto_checkout_minutes ?? 120,
            });
          }

          const defaultCode = getDeterministicDailyCode(today, dailySalt);
          await ensureDailyCodeInDb(defaultCode);
        }
      } catch (err) {
        console.error("Gagal memuat dashboard admin:", err);
        if (!silent) {
          setDbError("Terjadi kendala saat menghubungkan ke Supabase.");
        }
      } finally {
        if (!silent) setIsLoading(false);
      }
    },
    [isAdmin, dailySalt, ensureDailyCodeInDb],
  );

  useEffect(() => {
    fetchAllAdminData(false);
    const interval = setInterval(() => {
      fetchAllAdminData(true);
    }, 20000);
    return () => clearInterval(interval);
  }, [fetchAllAdminData]);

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

  // ==================== KALKULASI KPI & STATUS REAL-TIME ====================
  const nowMs = Date.now();
  const autoTimeoutMs =
    (Number(gymSettings.auto_checkout_minutes) || 120) * 60 * 1000;

  const currentlyInsideLogs = todayLogs.filter((log) => {
    if (log.status === "checked_out" || log.checked_out_at) return false;
    const checkInTs = new Date(log.checked_in_at || log.created_at).getTime();
    if (!Number.isNaN(checkInTs) && nowMs - checkInTs > autoTimeoutMs) {
      return false;
    }
    return true;
  });

  const insideCount = currentlyInsideLogs.length;
  const maxCapacity = Math.max(1, Number(gymSettings.max_capacity) || 30);
  const capacityPercent = Math.min(
    100,
    Math.round((insideCount / maxCapacity) * 100),
  );

  const sevenDaysAgoMs = nowMs - 7 * 24 * 60 * 60 * 1000;
  const newMembersThisWeek = members.filter(
    (m) => new Date(m.created_at).getTime() >= sevenDaysAgoMs,
  ).length;

  const vipMembersCount = members.filter((m) => Boolean(m.is_vip)).length;
  const todayStr = getTodayDateString();
  const currentMonthPrefix = todayStr.slice(0, 7);

  const paidStatuses = ["verified", "settlement", "capture", "paid"];
  const monthlyRevenue = payments
    .filter(
      (p) =>
        paidStatuses.includes((p.status || "").toLowerCase()) &&
        (p.created_at || "").startsWith(currentMonthPrefix),
    )
    .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

  const pendingPayments = payments.filter(
    (p) => (p.status || "").toLowerCase() === "pending",
  );

  // Kalkulasi Grafik Kunjungan (Reset setiap Senin untuk "Minggu ini" & tanggal 1 untuk "Bulan ini")
  const nowDateObj = new Date();
  const currentDow = nowDateObj.getDay();
  const diffToMonday = currentDow === 0 ? 6 : currentDow - 1;
  const mondayDateObj = new Date(
    nowDateObj.getFullYear(),
    nowDateObj.getMonth(),
    nowDateObj.getDate() - diffToMonday,
  );
  const startOfWeekStr = `${mondayDateObj.getFullYear()}-${String(
    mondayDateObj.getMonth() + 1,
  ).padStart(2, "0")}-${String(mondayDateObj.getDate()).padStart(2, "0")}`;

  const filteredChartLogs = weekLogs.filter((l) => {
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
      const d = new Date(`${l.check_in_date}T00:00:00`);
      return d.getDay() === targetDow;
    }).length;
    const isToday = currentDow === targetDow;
    return { label, count, isToday };
  });
  const maxChartVal = Math.max(10, ...dailyChartData.map((d) => d.count));

  // ==================== EXPORT EXCEL (.XLS) & PDF ====================
  const handleExportExcel = () => {
    setIsExportDropdownOpen(false);
    const reportHtml = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
      <head><meta charset="UTF-8" /></head>
      <body>
        <h2>LAPORAN OPERASIONAL ${gymSettings.gym_name} (${todayStr})</h2>
        <table border="1">
          <tr><th>Total Member</th><th>Member VIP</th><th>Check-In Hari Ini</th><th>Pendapatan Bulan Ini</th></tr>
          <tr><td>${members.length}</td><td>${vipMembersCount}</td><td>${todayLogs.length}</td><td>Rp ${monthlyRevenue.toLocaleString("id-ID")}</td></tr>
        </table>
        <br/>
        <h3>DAFTAR KEHADIRAN HARI INI (${todayStr})</h3>
        <table border="1">
          <tr><th>Nama Member</th><th>Email</th><th>Status VIP</th><th>Jam Masuk</th><th>Status</th><th>Metode</th></tr>
          ${
            todayLogs.length === 0
              ? `<tr><td colspan="6">Belum ada kehadiran hari ini</td></tr>`
              : todayLogs
                  .map(
                    (l) =>
                      `<tr><td>${l.member_name}</td><td>${l.member_email || "-"}</td><td>${l.is_vip ? "VIP" : "Gratis"}</td><td>${l.check_in_time}</td><td>${l.status === "checked_out" ? "Sudah Keluar" : "Di Dalam Gym"}</td><td>${l.method}</td></tr>`,
                  )
                  .join("")
          }
        </table>
        <br/>
        <h3>DATA SELURUH MEMBER</h3>
        <table border="1">
          <tr><th>Nama</th><th>Email</th><th>Paket</th><th>VIP Berlaku Hingga</th></tr>
          ${members
            .map(
              (m) =>
                `<tr><td>${m.full_name || "Member"}</td><td>${m.email}</td><td>${m.is_vip ? "VIP" : "Gratis"}</td><td>${formatVipUntilIndo(m.vip_until)}</td></tr>`,
            )
            .join("")}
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
    link.download = `Laporan-GYM-${todayStr}.xls`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast("Laporan Excel berhasil diunduh!");
  };

  const handlePrintPdf = () => {
    setIsExportDropdownOpen(false);
    setTimeout(() => {
      window.print();
    }, 150);
  };

  // ==================== HANDLER KODE HARIAN & ABSENSI ====================
  const handleRegenerateDailyCode = async () => {
    setIsSyncingCode(true);
    try {
      const today = getTodayDateString();
      const nextSalt = dailySalt + 1 + Math.floor(Math.random() * 50);
      const nextCode = getDeterministicDailyCode(today, nextSalt);

      await supabase
        .from("gym_qr_sessions")
        .update({ is_active: false })
        .eq("is_active", true);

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
        setDailySalt(nextSalt);
        localStorage.setItem(`gym_daily_salt_${today}`, String(nextSalt));
        setActiveDailyCode(data.qr_token);
        showToast(`Kode harian diperbarui menjadi ${data.qr_token}`);
      } else if (error) {
        showToast(`Gagal memperbarui kode: ${error.message}`);
      }
    } finally {
      setIsSyncingCode(false);
    }
  };

  const handleManualCheckIn = async (e) => {
    e.preventDefault();
    if (!manualMemberId) return;
    const targetMember = members.find((m) => m.id === manualMemberId);
    if (!targetMember) return;

    const alreadyInside = currentlyInsideLogs.some(
      (l) => l.user_id === targetMember.id,
    );
    if (alreadyInside) {
      showToast(
        `${targetMember.full_name || targetMember.email} masih tercatat di dalam gym.`,
      );
      return;
    }

    const timeString = new Date().toLocaleTimeString("id-ID", {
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
          is_vip: Boolean(targetMember.is_vip),
          check_in_date: getTodayDateString(),
          check_in_time: timeString,
          checked_in_at: new Date().toISOString(),
          status: "inside",
          method: "manual_admin",
          qr_token_used: activeDailyCode,
        },
      ])
      .select()
      .single();

    if (error) {
      showToast(`Gagal check-in: ${error.message}`);
    } else if (data) {
      setTodayLogs((prev) => [data, ...prev]);
      setManualMemberId("");
      showToast(`Check-in berhasil untuk ${data.member_name}`);
    }
  };

  const handleForceCheckOut = async (logId) => {
    const nowIso = new Date().toISOString();
    const { error } = await supabase
      .from("gym_attendance_logs")
      .update({
        status: "checked_out",
        checked_out_at: nowIso,
        exit_reason: "admin_checkout",
      })
      .eq("id", logId);

    if (!error) {
      setTodayLogs((prev) =>
        prev.map((item) =>
          item.id === logId
            ? {
                ...item,
                status: "checked_out",
                checked_out_at: nowIso,
                exit_reason: "admin_checkout",
              }
            : item,
        ),
      );
      showToast("Member ditandai sudah keluar gym.");
    }
  };

  // ==================== HANDLER MEMBER & PEMBAYARAN ====================
  const handleToggleVip = async (member) => {
    const nextVip = !member.is_vip;
    const hasRemainingDays =
      member.vip_until && new Date(member.vip_until).getTime() > Date.now();

    // Pertahankan vip_until yang masih tersisa saat dinonaktifkan maupun saat diaktifkan kembali
    const nextExpiry = nextVip
      ? hasRemainingDays
        ? member.vip_until
        : getMidnightExpiryIso(30)
      : hasRemainingDays
        ? member.vip_until
        : null;

    const { error } = await supabase
      .from("profiles")
      .update({
        is_vip: nextVip,
        vip_until: nextExpiry,
        is_registered_member: nextVip ? true : member.is_registered_member,
        updated_at: new Date().toISOString(),
      })
      .eq("id", member.id);

    if (!error) {
      setMembers((prev) =>
        prev.map((m) =>
          m.id === member.id
            ? { ...m, is_vip: nextVip, vip_until: nextExpiry }
            : m,
        ),
      );
      showToast(
        nextVip
          ? hasRemainingDays
            ? `VIP diaktifkan kembali (${formatVipUntilIndo(nextExpiry)}) untuk ${member.full_name || member.email}`
            : `VIP aktif 30 hari untuk ${member.full_name || member.email}`
          : `Status VIP dinonaktifkan sementara (sisa durasi tetap tersimpan).`,
      );
    } else {
      showToast(`Gagal mengubah status VIP: ${error.message}`);
    }
  };

  const handleVerifyPayment = async (payment) => {
    const durationDays =
      Number(payment.duration_days) ||
      ((payment.plan_name || "").toLowerCase().includes("harian") ? 1 : 30);
    const nextExpiry = getMidnightExpiryIso(durationDays);

    const { error: payErr } = await supabase
      .from("gym_payments")
      .update({ status: "verified", vip_until: nextExpiry })
      .eq("id", payment.id);

    if (!payErr) {
      if (payment.user_id) {
        await supabase
          .from("profiles")
          .update({
            is_vip: true,
            vip_until: nextExpiry,
            is_registered_member: durationDays >= 30,
            updated_at: new Date().toISOString(),
          })
          .eq("id", payment.user_id);
      }
      setPayments((prev) =>
        prev.map((p) =>
          p.id === payment.id
            ? { ...p, status: "verified", vip_until: nextExpiry }
            : p,
        ),
      );
      setMembers((prev) =>
        prev.map((m) =>
          m.id === payment.user_id
            ? { ...m, is_vip: true, vip_until: nextExpiry }
            : m,
        ),
      );
      showToast(`Pembayaran diverifikasi & VIP aktif!`);
    }
  };

  // ==================== HANDLER KOORDINAT GEOFENCING & PENGATURAN ====================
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
          "Koordinat terdeteksi! Klik 'Simpan Alamat & Koordinat' untuk menyimpan ke database.",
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
    setIsSavingSettings(true);
    try {
      const cleanedAddress = (gymSettings.gym_address || "").trim();
      localStorage.setItem("gym_saved_address", cleanedAddress);

      const payload = {
        id: 1,
        gym_name: (gymSettings.gym_name || "").trim() || "GYM.",
        gym_address: cleanedAddress,
        latitude:
          gymSettings.latitude === "" || gymSettings.latitude === null
            ? null
            : Number(gymSettings.latitude),
        longitude:
          gymSettings.longitude === "" || gymSettings.longitude === null
            ? null
            : Number(gymSettings.longitude),
        radius_meters: Math.max(20, Number(gymSettings.radius_meters) || 80),
        max_capacity: Math.max(5, Number(gymSettings.max_capacity) || 30),
        auto_checkout_minutes: Math.max(
          30,
          Number(gymSettings.auto_checkout_minutes) || 120,
        ),
        updated_at: new Date().toISOString(),
      };

      const { data, error } = await supabase
        .from("gym_settings")
        .upsert(payload, { onConflict: "id" })
        .select()
        .single();

      if (error) {
        showToast(`Gagal menyimpan ke database: ${error.message}`);
      } else {
        if (data) {
          setGymSettings((prev) => ({
            ...prev,
            gym_name: data.gym_name || prev.gym_name,
            gym_address: data.gym_address ?? cleanedAddress,
            latitude: data.latitude ?? "",
            longitude: data.longitude ?? "",
            radius_meters: data.radius_meters ?? prev.radius_meters,
            max_capacity: data.max_capacity ?? prev.max_capacity,
            auto_checkout_minutes:
              data.auto_checkout_minutes ?? prev.auto_checkout_minutes,
          }));
        }
        showToast("Alamat & koordinat geofencing gym tersimpan ke database!");
      }
    } finally {
      setIsSavingSettings(false);
    }
  };

  // ==================== HANDLER PENGUMUMAN ====================
  const handleAddAnnouncement = async (e) => {
    e.preventDefault();
    if (!annTitle.trim() || !annContent.trim() || isSavingAnn) return;
    setIsSavingAnn(true);
    try {
      const { data, error } = await supabase
        .from("gym_announcements")
        .insert([
          {
            title: annTitle.trim(),
            tag: annTag,
            content: annContent.trim(),
            is_active: true,
          },
        ])
        .select()
        .single();

      if (!error && data) {
        setAnnouncements((prev) => [data, ...prev]);
        setAnnTitle("");
        setAnnContent("");
        showToast("Pengumuman berhasil diterbitkan!");
      } else if (error) {
        showToast(`Gagal menerbitkan pengumuman: ${error.message}`);
      }
    } finally {
      setIsSavingAnn(false);
    }
  };

  const handleDeleteAnnouncement = async (id) => {
    const { error } = await supabase
      .from("gym_announcements")
      .delete()
      .eq("id", id);
    if (!error) {
      setAnnouncements((prev) => prev.filter((item) => item.id !== id));
      showToast("Pengumuman dihapus.");
    }
  };

  const filteredMembers = members.filter((m) => {
    const q = globalSearch.toLowerCase().trim();
    const matchQ =
      !q ||
      (m.full_name || "").toLowerCase().includes(q) ||
      (m.email || "").toLowerCase().includes(q);
    if (!matchQ) return false;
    if (memberFilter === "vip") return Boolean(m.is_vip);
    if (memberFilter === "regular") return !m.is_vip;
    return true;
  });

  const permanentQrImageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=12&color=0e4d35&data=${encodeURIComponent(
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

  return (
    <div className="min-h-screen bg-[#F7F5EE] text-stone-900 font-sans flex">
      {/* TOAST */}
      {toastMessage && (
        <div className="fixed bottom-5 right-5 z-50 bg-[#0e382b] text-white text-xs font-bold px-4 py-3 rounded-2xl shadow-xl border border-emerald-700/60">
          ✓ {toastMessage}
        </div>
      )}

      {/* ==================== SIDEBAR KIRI ==================== */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-[#0e382b] text-white flex flex-col justify-between transition-transform duration-200 lg:static lg:translate-x-0 ${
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
                        className={`w-full px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center justify-between transition-all cursor-pointer ${
                          isActive
                            ? "bg-[#1a5240] text-white shadow-2xs"
                            : "text-emerald-100/75 hover:bg-[#144536] hover:text-white"
                        }`}
                      >
                        <span>{item.label}</span>
                        {item.badge > 0 && (
                          <span className="bg-[#D4AF37] text-stone-950 text-[10px] font-extrabold px-2 py-0.5 rounded-full">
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

        <div className="p-4 border-t border-emerald-900/80 space-y-3">
          <div className="flex items-center space-x-3 px-2">
            <div className="w-9 h-9 rounded-full bg-[#D4AF37] text-stone-950 font-bold text-xs flex items-center justify-center shrink-0">
              O
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-white truncate">Owner</p>
              <p className="text-[10px] text-emerald-300/70 truncate">
                {adminEmail || "Akses penuh"}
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
      <main className="flex-1 min-w-0 p-4 sm:p-7 space-y-6 max-w-7xl mx-auto">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-1 min-w-[240px] max-w-md">
            <button
              type="button"
              onClick={() => setIsMobileSidebarOpen(true)}
              className="lg:hidden bg-white border border-stone-200/80 px-3 py-2.5 rounded-2xl text-xs font-bold"
            >
              ☰
            </button>
            <input
              type="text"
              value={globalSearch}
              onChange={(e) => {
                setGlobalSearch(e.target.value);
                if (e.target.value.trim() && activeNav === "dashboard") {
                  setActiveNav("members");
                }
              }}
              placeholder="Cari nama member atau email..."
              className="w-full bg-white border border-stone-200/80 rounded-full px-4 py-2.5 text-xs font-medium text-stone-800 placeholder-stone-400 focus:outline-none focus:border-[#0e4d35]"
            />
          </div>

          <div className="flex items-center space-x-2.5">
            <div className="bg-white border border-stone-200/80 text-stone-700 px-4 py-2 rounded-full text-xs font-semibold">
              {new Date().toLocaleDateString("id-ID", {
                weekday: "long",
                day: "numeric",
                month: "long",
                year: "numeric",
              })}
            </div>
            <button
              type="button"
              onClick={() => setActiveNav("payments")}
              className="relative w-9 h-9 rounded-full bg-white border border-stone-200/80 flex items-center justify-center text-xs cursor-pointer"
              title="Notifikasi verifikasi"
            >
              🔔
              {pendingPayments.length > 0 && (
                <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-red-500" />
              )}
            </button>
          </div>
        </div>

        {dbError && (
          <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-2xl p-4 text-xs font-medium">
            ⚠️ {dbError}
          </div>
        )}

        {/* ==================== HALAMAN 1: DASHBOARD UTAMA ==================== */}
        {activeNav === "dashboard" && (
          <div className="space-y-6">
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
                  className="bg-white hover:bg-[#E3F1EA] border border-stone-200/90 text-[#0e4d35] font-bold text-xs px-4 py-2.5 rounded-full transition-all cursor-pointer"
                >
                  ▣ QR &amp; Kode Harian ({activeDailyCode})
                </button>

                <div ref={exportDropdownRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setIsExportDropdownOpen((prev) => !prev)}
                    className="bg-[#0e4d35] hover:bg-[#093625] text-white font-bold text-xs px-4 py-2.5 rounded-full shadow-2xs transition-all flex items-center space-x-1.5 cursor-pointer"
                  >
                    <span>Cetak laporan</span>
                    <svg
                      className={`w-3.5 h-3.5 transition-transform duration-200 ${
                        isExportDropdownOpen ? "rotate-180" : ""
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

                  {isExportDropdownOpen && (
                    <div className="absolute right-0 mt-2 w-56 bg-white border border-stone-200/90 rounded-2xl shadow-xl p-1.5 space-y-1 z-50">
                      <button
                        type="button"
                        onClick={handleExportExcel}
                        className="w-full px-3.5 py-2.5 rounded-xl text-left flex items-center justify-between text-xs font-bold text-stone-800 hover:bg-[#E3F1EA] hover:text-[#0e4d35] transition-colors cursor-pointer"
                      >
                        <span>📊 Cetak Excel (.xls)</span>
                        <span className="text-[10px] font-extrabold text-[#0e4d35]">
                          XLS
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={handlePrintPdf}
                        className="w-full px-3.5 py-2.5 rounded-xl text-left flex items-center justify-between text-xs font-bold text-stone-800 hover:bg-[#E3F1EA] hover:text-[#0e4d35] transition-colors cursor-pointer"
                      >
                        <span>📄 Cetak PDF / Print</span>
                        <span className="text-[10px] font-extrabold text-[#0e4d35]">
                          PDF
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* 4 KARTU KPI */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white p-5 rounded-3xl border border-stone-200/80 shadow-2xs space-y-1.5">
                <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">
                  MEMBER AKTIF
                </span>
                <p className="text-3xl font-serif font-bold text-stone-900">
                  {isLoading ? "—" : members.length}
                </p>
                <p className="text-[11px] font-semibold text-[#0e4d35]">
                  +{newMembersThisWeek} minggu ini
                </p>
              </div>

              <div className="bg-white p-5 rounded-3xl border border-stone-200/80 shadow-2xs space-y-1.5">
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

              <div className="bg-white p-5 rounded-3xl border border-stone-200/80 shadow-2xs space-y-1.5">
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

              <div className="bg-white p-5 rounded-3xl border border-stone-200/80 shadow-2xs space-y-1.5">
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

            {/* BARIS TENGAH: GRAFIK CHECK-IN & DI GYM SEKARANG */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-8 bg-white p-6 rounded-3xl border border-stone-200/80 shadow-2xs space-y-5">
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
                      className={`px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer ${
                        chartRange === "week"
                          ? "bg-[#0e4d35] text-white"
                          : "bg-[#F4F2EC] text-stone-600"
                      }`}
                    >
                      Minggu ini
                    </button>
                    <button
                      type="button"
                      onClick={() => setChartRange("month")}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer ${
                        chartRange === "month"
                          ? "bg-[#0e4d35] text-white"
                          : "bg-[#F4F2EC] text-stone-600"
                      }`}
                    >
                      Bulan ini
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-7 gap-3 items-end h-44 pt-4">
                  {dailyChartData.map((bar) => {
                    const heightPct = Math.max(
                      12,
                      Math.round((bar.count / maxChartVal) * 100),
                    );
                    return (
                      <div
                        key={bar.label}
                        className="flex flex-col items-center justify-end h-full space-y-2"
                      >
                        <span className="text-[11px] font-bold text-stone-600">
                          {bar.count}
                        </span>
                        <div className="w-full max-w-[44px] flex-1 flex items-end">
                          <div
                            style={{ height: `${heightPct}%` }}
                            className={`w-full rounded-2xl transition-all duration-500 ${
                              bar.isToday ? "bg-[#0e4d35]" : "bg-[#B8D8C9]"
                            }`}
                          />
                        </div>
                        <span className="text-[11px] font-semibold text-stone-500">
                          {bar.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="lg:col-span-4 bg-[#0e382b] text-white p-6 rounded-3xl border border-emerald-950 shadow-sm flex flex-col justify-between space-y-5">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold text-emerald-300/80 uppercase tracking-widest">
                      DI GYM SEKARANG
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveNav("settings")}
                      className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-900/90 text-emerald-200 hover:bg-emerald-800 cursor-pointer"
                    >
                      {gymSettings.latitude !== "" &&
                      gymSettings.longitude !== ""
                        ? `GPS Radius ${gymSettings.radius_meters}m`
                        : "GPS Belum Diset"}
                    </button>
                  </div>

                  <div className="flex items-baseline space-x-2 pt-1">
                    <span className="text-5xl font-serif font-bold text-white">
                      {insideCount}
                    </span>
                    <span className="text-xs text-stone-300 font-medium">
                      orang · kapasitas {maxCapacity}
                    </span>
                  </div>

                  {gymSettings.gym_address && (
                    <p className="text-[11px] text-emerald-200/80 font-medium pt-0.5">
                      📍 {gymSettings.gym_address}
                    </p>
                  )}
                </div>

                <div className="space-y-3">
                  <div className="w-full bg-emerald-950 h-2 rounded-full overflow-hidden">
                    <div
                      className="bg-[#D4AF37] h-full rounded-full transition-all duration-500"
                      style={{ width: `${capacityPercent}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-stone-300 leading-relaxed">
                    Berkurang otomatis saat member keluar koordinat gym atau
                    melewati batas {gymSettings.auto_checkout_minutes} menit.
                  </p>
                </div>
              </div>
            </div>

            {/* BARIS BAWAH 2 KOLOM (PERLU TINDAKAN & CHECK-IN TERBARU) */}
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
                  <div className="p-4 bg-[#F4F2EC] rounded-2xl flex items-center justify-between gap-3">
                    <div>
                      <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-wider block">
                        KEUANGAN &amp; VIP
                      </span>
                      <p className="text-xs font-bold text-stone-900 mt-0.5">
                        {pendingPayments.length} pembayaran menunggu verifikasi
                      </p>
                      <p className="text-[11px] text-stone-500">
                        Pembayaran member otomatis membuka akses VIP
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveNav("payments")}
                      className="bg-[#0e4d35] hover:bg-[#093625] text-white text-[11px] font-bold px-4 py-2 rounded-xl cursor-pointer shrink-0"
                    >
                      Verifikasi
                    </button>
                  </div>

                  <div className="p-4 bg-[#F4F2EC] rounded-2xl flex items-center justify-between gap-3">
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
                      className="bg-white border border-stone-200 hover:bg-stone-100 text-stone-800 text-[11px] font-bold px-4 py-2 rounded-xl cursor-pointer shrink-0"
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
                    onClick={() => setActiveNav("qr")}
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
                    {todayLogs.slice(0, 8).map((log) => (
                      <div
                        key={log.id}
                        className="px-4 py-3 bg-[#F4F2EC] rounded-2xl flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-stone-900 truncate">
                            {log.member_name}
                          </p>
                          <p className="text-[10px] text-stone-500">
                            Masuk {log.check_in_time} ·{" "}
                            {log.status === "checked_out"
                              ? "Sudah keluar"
                              : "Di dalam gym"}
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
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ==================== HALAMAN 2: ABSENSI & QR ==================== */}
        {activeNav === "qr" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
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
                <div className="bg-white p-3 rounded-2xl inline-block shadow-xs">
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

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="bg-white border border-stone-200 hover:bg-stone-100 text-stone-800 font-bold text-xs py-2.5 rounded-xl cursor-pointer"
                  >
                    🖨️ Cetak Poster QR
                  </button>
                  <button
                    type="button"
                    disabled={isSyncingCode}
                    onClick={handleRegenerateDailyCode}
                    className="bg-[#0e4d35] hover:bg-[#093625] text-white font-bold text-xs py-2.5 rounded-xl cursor-pointer"
                  >
                    ↻ Acak Ulang Kode
                  </button>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 space-y-5">
              <div className="bg-white rounded-3xl p-6 border border-stone-200/80 shadow-2xs space-y-4">
                <h3 className="text-lg font-serif font-bold text-stone-900">
                  Check-In Manual (Bantuan Admin)
                </h3>
                <form
                  onSubmit={handleManualCheckIn}
                  className="flex flex-col sm:flex-row gap-2.5"
                >
                  <select
                    value={manualMemberId}
                    onChange={(e) => setManualMemberId(e.target.value)}
                    className="flex-1 bg-[#F4F2EC] rounded-2xl px-4 py-3 text-xs font-bold text-stone-800"
                  >
                    <option value="">Pilih member...</option>
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.full_name || m.email} {m.is_vip ? "(VIP)" : ""}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    disabled={!manualMemberId}
                    className="bg-[#0e4d35] text-white font-bold text-xs px-5 py-3 rounded-2xl cursor-pointer disabled:opacity-50"
                  >
                    ✓ Catat Masuk
                  </button>
                </form>
              </div>

              <div className="bg-white rounded-3xl p-6 border border-stone-200/80 shadow-2xs space-y-4">
                <h3 className="text-lg font-serif font-bold text-stone-900">
                  Kehadiran Hari Ini ({insideCount} di dalam /{" "}
                  {todayLogs.length} total)
                </h3>

                {todayLogs.length === 0 ? (
                  <p className="text-xs text-stone-500 bg-[#F4F2EC] p-5 rounded-2xl text-center">
                    Belum ada kehadiran tercatat hari ini.
                  </p>
                ) : (
                  <div className="space-y-2.5 max-h-96 overflow-y-auto">
                    {todayLogs.map((log) => {
                      const isInside =
                        log.status !== "checked_out" && !log.checked_out_at;
                      return (
                        <div
                          key={log.id}
                          className="p-3.5 bg-[#F4F2EC] rounded-2xl flex items-center justify-between gap-3"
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
                              Masuk {log.check_in_time} ·{" "}
                              {log.method === "qr_scan"
                                ? "Scan QR + GPS"
                                : log.method === "daily_code"
                                  ? "Kode Harian + GPS"
                                  : "Manual Admin"}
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

        {/* ==================== HALAMAN 3: MANAJEMEN MEMBER ==================== */}
        {activeNav === "members" && (
          <div className="bg-white rounded-3xl p-6 border border-stone-200/80 shadow-2xs space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                  DATABASE ANGGOTA (KHUSUS MEMBER)
                </span>
                <h2 className="text-2xl font-serif font-bold text-stone-900">
                  Kelola Data Member
                </h2>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: "all", label: "Semua" },
                  { id: "vip", label: "VIP" },
                  { id: "regular", label: "Gratis" },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setMemberFilter(tab.id)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                      memberFilter === tab.id
                        ? "bg-[#0e4d35] text-white"
                        : "bg-[#F4F2EC] text-stone-600"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-stone-200 text-[10px] font-bold text-stone-400 uppercase">
                    <th className="py-3 px-3">Nama / Email</th>
                    <th className="py-3 px-3">Paket</th>
                    <th className="py-3 px-3">Masa Berlaku VIP</th>
                    <th className="py-3 px-3 text-right">Tindakan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 text-xs">
                  {filteredMembers.map((m) => {
                    const hasRemaining =
                      m.vip_until &&
                      new Date(m.vip_until).getTime() > Date.now();
                    return (
                      <tr key={m.id} className="hover:bg-[#F4F2EC]/50">
                        <td className="py-3.5 px-3">
                          <p className="font-bold text-stone-900">
                            {m.full_name || "Member"}
                          </p>
                          <p className="text-[11px] text-stone-500">
                            {m.email}
                          </p>
                        </td>
                        <td className="py-3.5 px-3">
                          <span
                            className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${
                              m.is_vip
                                ? "bg-[#0e382b] text-[#D4AF37]"
                                : "bg-[#F4F2EC] text-stone-600"
                            }`}
                          >
                            {m.is_vip ? "VIP" : "Gratis"}
                          </span>
                        </td>
                        <td className="py-3.5 px-3 text-stone-600">
                          {formatVipUntilIndo(m.vip_until)}
                        </td>
                        <td className="py-3.5 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleToggleVip(m)}
                            className={`px-3.5 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer ${
                              m.is_vip
                                ? "bg-amber-50 text-amber-800 border border-amber-200"
                                : "bg-[#0e4d35] text-white"
                            }`}
                          >
                            {m.is_vip
                              ? "Nonaktifkan VIP"
                              : hasRemaining
                                ? "Aktifkan Kembali VIP"
                                : "Aktifkan VIP 30h"}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ==================== HALAMAN 4: MEMBERSHIP & PEMBAYARAN ==================== */}
        {activeNav === "payments" && (
          <div className="bg-white rounded-3xl p-6 border border-stone-200/80 shadow-2xs space-y-4">
            <div>
              <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
                TRANSAKSI VIP OTOMATIS &amp; MANUAL
              </span>
              <h2 className="text-2xl font-serif font-bold text-stone-900">
                Riwayat &amp; Verifikasi Pembayaran VIP
              </h2>
            </div>

            {payments.length === 0 ? (
              <p className="text-xs text-stone-500 bg-[#F4F2EC] p-6 rounded-2xl text-center">
                Belum ada transaksi pembayaran VIP yang masuk.
              </p>
            ) : (
              <div className="space-y-2.5">
                {payments.map((pay) => {
                  const matchedMember = members.find(
                    (m) => m.id === pay.user_id,
                  );
                  const displayName =
                    pay.member_name ||
                    matchedMember?.full_name ||
                    matchedMember?.email ||
                    pay.order_id ||
                    "Member";
                  const displayDuration =
                    pay.duration_days ||
                    ((pay.plan_name || "").toLowerCase().includes("harian")
                      ? 1
                      : 30);
                  const displayMethod =
                    pay.payment_method || pay.payment_type || "Midtrans";

                  return (
                    <div
                      key={pay.id}
                      className="p-4 bg-[#F4F2EC] rounded-2xl flex items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-xs font-bold text-stone-900">
                          {displayName} — {pay.plan_name} ({displayDuration}{" "}
                          hari)
                        </p>
                        <p className="text-[11px] text-stone-500">
                          Rp {Number(pay.amount).toLocaleString("id-ID")} ·{" "}
                          {displayMethod}
                        </p>
                      </div>
                      {(pay.status || "").toLowerCase() === "pending" ? (
                        <button
                          type="button"
                          onClick={() => handleVerifyPayment(pay)}
                          className="bg-[#0e4d35] text-white text-xs font-bold px-4 py-2 rounded-xl cursor-pointer"
                        >
                          Verifikasi &amp; Aktifkan VIP
                        </button>
                      ) : (
                        <span className="bg-[#E3F1EA] text-[#0e4d35] text-[10px] font-bold px-3 py-1 rounded-full uppercase">
                          {pay.status}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ==================== HALAMAN 5: PENGUMUMAN ==================== */}
        {activeNav === "announcements" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleAddAnnouncement}
              className="lg:col-span-5 bg-white rounded-3xl p-6 border border-stone-200/80 space-y-4"
            >
              <h2 className="text-xl font-serif font-bold text-stone-900">
                Terbitkan Pengumuman Gym
              </h2>
              <select
                value={annTag}
                onChange={(e) => setAnnTag(e.target.value)}
                className="w-full bg-[#F4F2EC] rounded-2xl px-4 py-2.5 text-xs font-bold"
              >
                <option value="INFO GYM">INFO GYM</option>
                <option value="PROMO VIP">PROMO VIP</option>
                <option value="JADWAL OPERASIONAL">JADWAL OPERASIONAL</option>
              </select>
              <input
                type="text"
                required
                placeholder="Judul pengumuman..."
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                className="w-full bg-[#F4F2EC] rounded-2xl px-4 py-2.5 text-xs font-bold"
              />
              <textarea
                rows="4"
                required
                placeholder="Isi informasi untuk member..."
                value={annContent}
                onChange={(e) => setAnnContent(e.target.value)}
                className="w-full bg-[#F4F2EC] rounded-2xl p-3.5 text-xs"
              />
              <button
                type="submit"
                disabled={isSavingAnn}
                className="w-full bg-[#0e4d35] text-white font-bold text-xs py-3 rounded-2xl cursor-pointer"
              >
                Terbitkan
              </button>
            </form>

            <div className="lg:col-span-7 bg-white rounded-3xl p-6 border border-stone-200/80 space-y-3">
              <h2 className="text-xl font-serif font-bold text-stone-900">
                Daftar Pengumuman ({announcements.length})
              </h2>
              {announcements.map((ann) => (
                <div
                  key={ann.id}
                  className="p-4 bg-[#F4F2EC] rounded-2xl flex items-start justify-between gap-3"
                >
                  <div>
                    <span className="text-[10px] font-bold text-[#0e4d35] bg-white px-2.5 py-0.5 rounded-full">
                      {ann.tag}
                    </span>
                    <h4 className="text-sm font-bold text-stone-900 mt-1.5">
                      {ann.title}
                    </h4>
                    <p className="text-xs text-stone-600 mt-1">{ann.content}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteAnnouncement(ann.id)}
                    className="text-stone-400 hover:text-red-600 text-xs font-bold cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ==================== HALAMAN 6: LAPORAN LENGKAP ==================== */}
        {activeNav === "reports" && (
          <div className="bg-white rounded-3xl p-6 border border-stone-200/80 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
                  REKAP &amp; EKSPOR DATA
                </span>
                <h2 className="text-2xl font-serif font-bold text-stone-900">
                  Laporan Operasional Gym
                </h2>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleExportExcel}
                  className="bg-[#E3F1EA] hover:bg-[#d2e8dd] text-[#0e4d35] text-xs font-bold px-4 py-2.5 rounded-full cursor-pointer"
                >
                  📊 Export Excel (.xls)
                </button>
                <button
                  type="button"
                  onClick={handlePrintPdf}
                  className="bg-[#0e4d35] hover:bg-[#093625] text-white text-xs font-bold px-4 py-2.5 rounded-full cursor-pointer"
                >
                  📄 Cetak PDF / Print
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-4 bg-[#F4F2EC] rounded-2xl">
                <span className="text-[10px] font-bold text-stone-500 uppercase">
                  TOTAL MEMBER
                </span>
                <p className="text-2xl font-serif font-bold text-stone-900 mt-1">
                  {members.length} akun
                </p>
              </div>
              <div className="p-4 bg-[#F4F2EC] rounded-2xl">
                <span className="text-[10px] font-bold text-stone-500 uppercase">
                  MEMBER VIP AKTIF
                </span>
                <p className="text-2xl font-serif font-bold text-stone-900 mt-1">
                  {vipMembersCount} akun
                </p>
              </div>
              <div className="p-4 bg-[#F4F2EC] rounded-2xl">
                <span className="text-[10px] font-bold text-stone-500 uppercase">
                  CHECK-IN HARI INI
                </span>
                <p className="text-2xl font-serif font-bold text-stone-900 mt-1">
                  {todayLogs.length} kunjungan
                </p>
              </div>
              <div className="p-4 bg-[#F4F2EC] rounded-2xl">
                <span className="text-[10px] font-bold text-stone-500 uppercase">
                  PENDAPATAN BULAN INI
                </span>
                <p className="text-2xl font-serif font-bold text-stone-900 mt-1">
                  {formatRupiahShort(monthlyRevenue)}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* ==================== HALAMAN 7: PENGATURAN KOORDINAT & ALAMAT GYM ==================== */}
        {activeNav === "settings" && (
          <div className="max-w-2xl bg-white rounded-3xl p-6 sm:p-7 border border-stone-200/80 shadow-2xs space-y-5">
            <div>
              <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
                GEOFENCING &amp; LOKASI GYM
              </span>
              <h2 className="text-2xl font-serif font-bold text-stone-900 mt-0.5">
                Alamat, Koordinat &amp; Auto Check-Out
              </h2>
              <p className="text-xs text-stone-500 mt-1">
                Isi alamat dan kunci titik GPS gedung gym. Member hanya bisa
                absen di dalam radius ini, dan jumlah &ldquo;Di Gym
                Sekarang&rdquo; otomatis berkurang saat mereka keluar area.
              </p>
            </div>

            <form onSubmit={handleSaveSettings} className="space-y-4">
              <div>
                <label className="text-[10px] font-bold text-stone-500 uppercase block mb-1">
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
                  className="w-full bg-[#F4F2EC] rounded-2xl px-4 py-2.5 text-xs font-bold text-stone-800"
                />
              </div>

              <div className="bg-[#E3F1EA] p-4 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-bold text-[#0e4d35]">
                    Ambil Titik Koordinat Gedung Gym
                  </p>
                  <p className="text-[11px] text-stone-600">
                    Klik saat kamu berada di lokasi gym atau tempel koordinat
                    dari Google Maps.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isGettingGps}
                  onClick={handleCaptureCurrentLocation}
                  className="bg-[#0e4d35] hover:bg-[#093625] text-white font-bold text-xs px-4 py-2.5 rounded-xl cursor-pointer shrink-0"
                >
                  {isGettingGps ? "Mendeteksi GPS..." : "📍 Ambil Koordinat"}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-bold text-stone-500 uppercase block mb-1">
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
                    className="w-full bg-[#F4F2EC] rounded-2xl px-4 py-2.5 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-stone-500 uppercase block mb-1">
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
                    className="w-full bg-[#F4F2EC] rounded-2xl px-4 py-2.5 text-xs font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-[10px] font-bold text-stone-500 uppercase block mb-1">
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
                    className="w-full bg-[#F4F2EC] rounded-2xl px-4 py-2.5 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-stone-500 uppercase block mb-1">
                    KAPASITAS MAKSIMAL
                  </label>
                  <input
                    type="number"
                    min="5"
                    value={gymSettings.max_capacity}
                    onChange={(e) =>
                      setGymSettings((p) => ({
                        ...p,
                        max_capacity: e.target.value,
                      }))
                    }
                    className="w-full bg-[#F4F2EC] rounded-2xl px-4 py-2.5 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-stone-500 uppercase block mb-1">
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
                    className="w-full bg-[#F4F2EC] rounded-2xl px-4 py-2.5 text-xs font-bold"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isSavingSettings}
                className="w-full bg-[#0e4d35] hover:bg-[#093625] text-white font-bold text-xs py-3.5 rounded-2xl cursor-pointer"
              >
                {isSavingSettings
                  ? "Menyimpan..."
                  : "Simpan Alamat & Koordinat"}
              </button>
            </form>
          </div>
        )}
      </main>
    </div>
  );
}
