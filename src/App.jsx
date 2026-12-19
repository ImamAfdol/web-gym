import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { setSessionExpiredHandler, supabase } from "./lib/supabaseClient";
import LandingPage from "./pages/LandingPage";
import Login from "./pages/Login";
import Home from "./pages/Home";
import Training from "./pages/Training";
import Nutrition from "./pages/Nutrition";
import Attendance from "./pages/Attendance";
import AttendanceHistory from "./pages/AttendanceHistory";
import Contact from "./pages/Contact";
import UpgradeModal from "./components/UpgradeModal";
import SettingsModal from "./components/SettingsModal";
import SuspendedAccountScreen from "./components/SuspendedAccountScreen";
import Progress from "./pages/Progress";
import Membership from "./pages/Membership";
import Facilities from "./pages/Facilities";
import Rules from "./pages/Rules";
import AdminDashboard from "./pages/Admindashboard";

const EMPTY_NUTRITION_DATA = {
  targetCalories: 0,
  targetProtein: 0,
  targetCarbs: 0,
  targetFat: 0,
  foodLogs: [],
  profile: null,
};

const EMPTY_WEEK_STREAK = {
  Sen: false,
  Sel: false,
  Rab: false,
  Kam: false,
  Jum: false,
  Sab: false,
};

const DEFAULT_GLOBAL_CHAT_MESSAGES = [
  {
    sender: "ai",
    text: "Halo! Saya GYM AI Coach. Ada yang bisa saya bantu terkait jadwal latihan, teknik gerakan, atau tips kebugaran umum?",
  },
];

const FormatGlobalChatMessage = ({ text }) => {
  const lines = String(text).split("\n");

  const formatInlineMarkdown = (line) =>
    line.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).map((part, partIndex) => {
      if (part.startsWith("**") && part.endsWith("**")) {
        return <strong key={partIndex}>{part.slice(2, -2)}</strong>;
      }
      if (part.startsWith("*") && part.endsWith("*")) {
        return <em key={partIndex}>{part.slice(1, -1)}</em>;
      }
      return part.replace(/\*/g, "");
    });

  return (
    <div className="break-words leading-relaxed space-y-1.5">
      {lines.map((line, lineIndex) => {
        const trimmedLine = line.trim();
        const bulletMatch = trimmedLine.match(/^[*-]\s+(.+)$/);
        const isDayTitle = /^Hari\s+\d+/i.test(trimmedLine);

        if (!trimmedLine) {
          return <div key={lineIndex} className="h-1" />;
        }

        if (bulletMatch) {
          return (
            <div key={lineIndex} className="flex items-start gap-2">
              <span className="shrink-0 mt-0.5">•</span>
              <span>{formatInlineMarkdown(bulletMatch[1])}</span>
            </div>
          );
        }

        return (
          <div
            key={lineIndex}
            className={isDayTitle ? "font-bold mt-3" : "min-h-[1em]"}
          >
            {formatInlineMarkdown(trimmedLine)}
          </div>
        );
      })}
    </div>
  );
};

const EMPTY_SCHEDULE_MAP = {
  Senin: [],
  Selasa: [],
  Rabu: [],
  Kamis: [],
  Jumat: [],
  Sabtu: [],
  Minggu: [],
};

const getTodayDateString = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const safeJsonParse = (raw, fallback) => {
  try {
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
};

const parseExpiryDate = (rawDate) => {
  if (!rawDate) return null;
  const str = String(rawDate).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const [y, m, d] = str.split("-").map(Number);
    return new Date(y, m - 1, d, 23, 59, 59, 999);
  }
  const parsed = new Date(str);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const readCachedNutrition = (key) => {
  try {
    const raw = localStorage.getItem(`gym_nutrition_${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const todayStr = getTodayDateString();
    return {
      targetCalories: Number(parsed.targetCalories) || 0,
      targetProtein: Number(parsed.targetProtein) || 0,
      targetCarbs: Number(parsed.targetCarbs) || 0,
      targetFat: Number(parsed.targetFat) || 0,
      profile: parsed.profile || null,
      foodLogs:
        parsed.date === todayStr && Array.isArray(parsed.foodLogs)
          ? parsed.foodLogs
          : [],
      date: todayStr,
    };
  } catch {
    return null;
  }
};

const resolveActiveMembershipFromSources = ({
  profileRow,
  latestPaidTx,
  homeRow,
  cachedMembership,
}) => {
  const now = new Date();

  const profileExpiry = parseExpiryDate(profileRow?.vip_until);
  const isProfileNotExpired = !profileExpiry || profileExpiry > now;
  const profileVipActive = Boolean(profileRow?.is_vip) && isProfileNotExpired;

  let txVipActive = false;
  let txExpiryIso = null;
  if (latestPaidTx) {
    const txExpiry = parseExpiryDate(latestPaidTx.vip_until);
    if (txExpiry) {
      if (txExpiry > now) {
        txVipActive = true;
        txExpiryIso = txExpiry.toISOString();
      }
    } else if (latestPaidTx.created_at) {
      const created = new Date(latestPaidTx.created_at);
      if (!Number.isNaN(created.getTime())) {
        const days = Math.max(1, Number(latestPaidTx.duration_days) || 30);
        const computedExpiry = new Date(
          created.getFullYear(),
          created.getMonth(),
          created.getDate() + days,
          23,
          59,
          59,
          999,
        );
        if (computedExpiry > now) {
          txVipActive = true;
          txExpiryIso = computedExpiry.toISOString();
        }
      }
    }
  }

  const homeExpiry = parseExpiryDate(homeRow?.vip_until);
  const homeVipActive =
    Boolean(homeRow?.is_vip) && (!homeExpiry || homeExpiry > now);

  let cacheVipActive = false;
  let cacheExpiryIso = null;
  if (cachedMembership && typeof cachedMembership === "object") {
    const rawCacheExpiry =
      cachedMembership.vip_until ||
      cachedMembership.vipUntil ||
      cachedMembership.expiresAt ||
      cachedMembership.expires_at ||
      null;
    const parsedCacheExpiry = parseExpiryDate(rawCacheExpiry);
    const isCacheActiveFlag =
      cachedMembership.isVip === true ||
      cachedMembership.is_vip === true ||
      String(cachedMembership.status || "").toLowerCase() === "active";

    if (isCacheActiveFlag && (!parsedCacheExpiry || parsedCacheExpiry > now)) {
      cacheVipActive = true;
      cacheExpiryIso = parsedCacheExpiry
        ? parsedCacheExpiry.toISOString()
        : null;
    }
  }

  if (profileVipActive) {
    return {
      isVip: true,
      vipUntil:
        (profileExpiry ? profileExpiry.toISOString() : null) ||
        txExpiryIso ||
        cacheExpiryIso ||
        null,
      needsProfileRepair: false,
    };
  }

  if (txVipActive) {
    return {
      isVip: true,
      vipUntil: txExpiryIso,
      needsProfileRepair: true,
    };
  }

  if (homeVipActive) {
    return {
      isVip: true,
      vipUntil:
        (homeExpiry ? homeExpiry.toISOString() : null) ||
        cacheExpiryIso ||
        null,
      needsProfileRepair: true,
    };
  }

  if (cacheVipActive) {
    return {
      isVip: true,
      vipUntil: cacheExpiryIso,
      needsProfileRepair: true,
    };
  }

  return {
    isVip: false,
    vipUntil: null,
    needsProfileRepair: false,
  };
};

// Menu khusus Member Aktif (VIP)
const VIP_ONLY_MENUS = ["Attendance", "AttendanceHistory", "Progress"];

const MORE_MENU_ITEMS = [
  {
    id: "Attendance",
    label: "Absensi & QR Gym",
    desc: "Scan QR check-in di lokasi gym",
    vipOnly: true,
  },
  {
    id: "AttendanceHistory",
    label: "Riwayat Hadir",
    desc: "Kalender kehadiran harian & bulanan",
    vipOnly: true,
  },
  {
    id: "Progress",
    label: "Progres & Statistik",
    desc: "Grafik beban angkatan & durasi latihan",
    vipOnly: true,
  },
  {
    id: "Membership",
    label: "Membership VIP & Harga",
    desc: "Paket VIP, benefit & status member",
    vipOnly: false,
  },
  {
    id: "Facilities",
    label: "Info Fasilitas",
    desc: "Area alat, loker, jam buka & kontak",
    vipOnly: false,
  },
  {
    id: "Rules",
    label: "Panduan & Tata Tertib",
    desc: "Etika gym & aturan keselamatan alat",
    vipOnly: false,
  },
];

const VALID_MENUS = [
  "Home",
  "Training",
  "Nutrition",
  "Attendance",
  "AttendanceHistory",
  "Contact",
  "Progress",
  "Membership",
  "Facilities",
  "Rules",
];

const PUBLIC_VIEWS = ["landing", "login", "register"];

const hasRecoveryParamsInUrl = () =>
  window.location.hash.includes("type=recovery") ||
  window.location.search.includes("type=recovery");

const isPasswordRecoveryActive = () =>
  hasRecoveryParamsInUrl() ||
  sessionStorage.getItem("password_recovery_mode") === "true";

const blurFocusedDrawerElement = () => {
  const drawerEl = document.getElementById("mobile-nav-drawer");
  if (
    drawerEl &&
    document.activeElement instanceof HTMLElement &&
    drawerEl.contains(document.activeElement)
  ) {
    document.activeElement.blur();
  }
};

export default function App() {
  // ==================== 📍 LETAK WEBHOOK URL N8N CHATBOT (GLOBAL) ====================
  const N8N_WEBHOOK_URL =
    "https://webgym-n8n.onrender.com/webhook/dd739d25-420f-4f13-9d31-6f3cd31ccf98/chat";

  const [currentView, setCurrentView] = useState(() => {
    if (isPasswordRecoveryActive()) {
      return "login";
    }
    if (window.location.pathname === "/login") {
      return "login";
    }
    const savedView = sessionStorage.getItem("gym_current_view");
    return PUBLIC_VIEWS.includes(savedView) ? savedView : "landing";
  });

  useEffect(() => {
    if (PUBLIC_VIEWS.includes(currentView)) {
      sessionStorage.setItem("gym_current_view", currentView);
    }
  }, [currentView]);

  const [user, setUser] = useState({
    id: "",
    email: "",
    fullName: "User",
    avatarUrl: "",
  });
  const [loading, setLoading] = useState(true);
  const [sessionExpiredMessage, setSessionExpiredMessage] = useState("");
  const sessionExpiredHandledRef = useRef(false);
  const [isCheckingRole, setIsCheckingRole] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isVip, setIsVip] = useState(false);
  const [vipUntil, setVipUntil] = useState(null);
  const [isSuspended, setIsSuspended] = useState(false);
  const [suspendedReason, setSuspendedReason] = useState("");
  const [suspendedAt, setSuspendedAt] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [membershipLockBanner, setMembershipLockBanner] = useState("");

  const handleSessionExpired = useCallback(async () => {
    if (sessionExpiredHandledRef.current) return;
    sessionExpiredHandledRef.current = true;

    if (user.id) {
      sessionStorage.removeItem(`gym_role_${user.id}`);
    }
    sessionStorage.setItem("gym_current_view", "login");
    window.history.replaceState(null, "", "/login");
    setSessionExpiredMessage(
      "Sesi Anda telah berakhir, silakan masuk kembali.",
    );
    setCurrentView("login");
    setUser({ id: "", email: "", fullName: "User", avatarUrl: "" });
    setIsAdmin(false);
    setIsVip(false);
    setVipUntil(null);
    setIsSuspended(false);
    setSuspendedReason("");
    setSuspendedAt(null);

    try {
      const { error } = await supabase.auth.signOut();
      if (error) {
        console.error("Gagal mengakhiri sesi Supabase:", error);
      }
    } catch (error) {
      console.error("Gagal mengakhiri sesi Supabase:", error);
    }
  }, [user.id]);

  useEffect(() => {
    setSessionExpiredHandler(handleSessionExpired);
    return () => setSessionExpiredHandler(null);
  }, [handleSessionExpired]);

  const [activeMenu, setActiveMenu] = useState(() => {
    const savedMenu = sessionStorage.getItem("gym_active_menu");
    return VALID_MENUS.includes(savedMenu) ? savedMenu : "Home";
  });

  useEffect(() => {
    sessionStorage.setItem("gym_active_menu", activeMenu);
  }, [activeMenu]);

  const [showSettingsModal, setShowSettingsModal] = useState(false);

  const [isMoreDropdownOpen, setIsMoreDropdownOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const moreDropdownRef = useRef(null);

  const closeMobileMenu = useCallback(() => {
    blurFocusedDrawerElement();
    setIsMobileMenuOpen(false);
  }, []);

  // State Lonceng Notifikasi
  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const [adminAnnouncements, setAdminAnnouncements] = useState([]);
  const [readNotifIds, setReadNotifIds] = useState([]);
  const [notifTick, setNotifTick] = useState(0);
  const notifDropdownRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (event) => {
      const clickedInsideMoreDropdown =
        moreDropdownRef.current &&
        moreDropdownRef.current.contains(event.target);
      if (!clickedInsideMoreDropdown) {
        setIsMoreDropdownOpen(false);
      }
      if (
        notifDropdownRef.current &&
        !notifDropdownRef.current.contains(event.target)
      ) {
        setIsNotifOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Kunci scroll & tutup drawer mobile dengan tombol Escape
  useEffect(() => {
    if (!isMobileMenuOpen) return undefined;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        closeMobileMenu();
      }
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isMobileMenuOpen, closeMobileMenu]);

  // Tutup drawer mobile otomatis jika layar diperlebar ke desktop
  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth >= 768) {
        closeMobileMenu();
      }
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [closeMobileMenu]);

  const accountKey = (
    user.id ||
    user.email ||
    user.fullName ||
    "guest"
  ).toLowerCase();

  // Muat daftar ID notifikasi yang sudah dibaca per akun
  useEffect(() => {
    const savedRead = safeJsonParse(
      localStorage.getItem(`gym_read_notifs_${accountKey}`),
      [],
    );
    setReadNotifIds(Array.isArray(savedRead) ? savedRead : []);
  }, [accountKey]);

  const [currentTime, setCurrentTime] = useState("");

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setCurrentTime(
        now.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }),
      );
    };
    updateTime();
    const timer = setInterval(updateTime, 10000);
    return () => clearInterval(timer);
  }, []);

  // ==================== MUAT PENGUMUMAN ADMIN UNTUK LONCENG ====================
  const fetchNavbarAnnouncements = useCallback(async () => {
    try {
      const nowIso = new Date().toISOString();
      let { data, error } = await supabase
        .from("gym_announcements")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(8);

      if (error) {
        const fallbackRes = await supabase
          .from("announcements")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(8);
        data = fallbackRes.data;
        error = fallbackRes.error;
      }

      if (error || !Array.isArray(data)) return;

      const activeItems = data.filter((item) => {
        if (item.is_active === false || item.status === "inactive")
          return false;
        const expiryField =
          item.expires_at || item.expired_at || item.valid_until || null;
        if (expiryField && new Date(expiryField).toISOString() < nowIso) {
          return false;
        }
        return Boolean(
          item.title || item.judul || item.content || item.message || item.isi,
        );
      });

      setAdminAnnouncements(activeItems);
    } catch (err) {
      console.error("Gagal memuat notifikasi pengumuman:", err);
    }
  }, []);

  useEffect(() => {
    if (currentView !== "app" || isAdmin) return;
    fetchNavbarAnnouncements();

    const channel = supabase
      .channel("navbar-gym-announcements")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "gym_announcements" },
        () => fetchNavbarAnnouncements(),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "announcements" },
        () => fetchNavbarAnnouncements(),
      )
      .subscribe();

    const refreshNotifState = () => setNotifTick((t) => t + 1);
    window.addEventListener("gym_home_sync", refreshNotifState);
    window.addEventListener("gym_workout_completed", refreshNotifState);
    window.addEventListener("storage", refreshNotifState);

    return () => {
      supabase.removeChannel(channel);
      window.removeEventListener("gym_home_sync", refreshNotifState);
      window.removeEventListener("gym_workout_completed", refreshNotifState);
      window.removeEventListener("storage", refreshNotifState);
    };
  }, [currentView, isAdmin, fetchNavbarAnnouncements]);

  // ==================== VERIFIKASI ROLE ADMIN / MEMBER & STATUS PEMBEKUAN ====================
  useEffect(() => {
    if (!user.id) {
      setIsAdmin(false);
      setIsSuspended(false);
      setSuspendedReason("");
      setSuspendedAt(null);
      setIsCheckingRole(false);
      return;
    }

    let isMounted = true;
    const cachedRole = sessionStorage.getItem(`gym_role_${user.id}`);

    if (cachedRole === "admin") {
      setIsAdmin(true);
      setIsVip(true);
      setIsSuspended(false);
      setIsCheckingRole(false);
    } else {
      setIsCheckingRole(true);
    }

    const verifyRoleFromDb = async () => {
      try {
        const { data: profileData, error } = await supabase
          .from("profiles")
          .select(
            "role, is_vip, full_name, is_suspended, suspended_reason, suspended_at",
          )
          .eq("id", user.id)
          .maybeSingle();

        if (!isMounted) return;

        if (error) {
          console.error("Gagal memverifikasi role pengguna:", error.message);
          return;
        }

        if (profileData?.role === "admin") {
          sessionStorage.setItem(`gym_role_${user.id}`, "admin");
          setIsAdmin(true);
          setIsVip(true);
          setIsSuspended(false);
          setSuspendedReason("");
          setSuspendedAt(null);
          setUser((prev) => ({
            ...prev,
            fullName: profileData.full_name || "Owner GYM.",
          }));
        } else {
          sessionStorage.removeItem(`gym_role_${user.id}`);
          setIsAdmin(false);

          if (profileData?.is_suspended) {
            setIsSuspended(true);
            setSuspendedReason(profileData.suspended_reason || "");
            setSuspendedAt(profileData.suspended_at || null);
            setIsChatOpen(false);
          } else {
            setIsSuspended(false);
            setSuspendedReason("");
            setSuspendedAt(null);
          }

          if (profileData?.full_name) {
            setUser((prev) => ({
              ...prev,
              fullName: profileData.full_name,
            }));
          }
        }
      } catch (err) {
        console.error("Error verifikasi role:", err);
      } finally {
        if (isMounted) {
          setIsCheckingRole(false);
        }
      }
    };

    verifyRoleFromDb();

    return () => {
      isMounted = false;
    };
  }, [user.id]);

  // ==================== LISTENER REAL-TIME PEMBEKUAN AKUN ====================
  useEffect(() => {
    const handleSuspendedEvent = (event) => {
      if (isAdmin) return;
      const detail = event?.detail || {};
      setIsSuspended(true);
      setSuspendedReason(detail.reason || "");
      setSuspendedAt(detail.suspendedAt || new Date().toISOString());
      setIsChatOpen(false);
    };

    window.addEventListener("gym_account_suspended", handleSuspendedEvent);

    let channel = null;
    if (user.id && !isAdmin) {
      channel = supabase
        .channel(`profile-suspension-${user.id}`)
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "profiles",
            filter: `id=eq.${user.id}`,
          },
          (payload) => {
            const updated = payload?.new;
            if (!updated) return;
            if (updated.is_suspended) {
              setIsSuspended(true);
              setSuspendedReason(updated.suspended_reason || "");
              setSuspendedAt(updated.suspended_at || null);
              setIsChatOpen(false);
            } else {
              setIsSuspended(false);
              setSuspendedReason("");
              setSuspendedAt(null);
            }
          },
        )
        .subscribe();
    }

    return () => {
      window.removeEventListener("gym_account_suspended", handleSuspendedEvent);
      if (channel) {
        supabase.removeChannel(channel);
      }
    };
  }, [user.id, isAdmin]);

  // ==================== PANTAU OTOMATIS KEDALUWARSA VIP PUKUL 00:00 WIB ====================
  useEffect(() => {
    if (!vipUntil || !isVip || isAdmin) return undefined;

    const verifyVipExpiry = async () => {
      const expiryDate = parseExpiryDate(vipUntil);
      if (expiryDate && expiryDate <= new Date()) {
        try {
          await supabase.rpc("check_my_vip_status");
        } catch (err) {
          console.error("Gagal memperbarui status VIP kedaluwarsa:", err);
        }
        setIsVip(false);
        setVipUntil(null);
        setIsChatOpen(false);
        if (VIP_ONLY_MENUS.includes(activeMenu)) {
          setActiveMenu("Membership");
        }
        if (accountKey && accountKey !== "guest") {
          localStorage.setItem(`gym_vip_${accountKey}`, "false");
          localStorage.removeItem(`gym_membership_${accountKey}`);
        }
      }
    };

    verifyVipExpiry();
    const timer = setInterval(verifyVipExpiry, 15000);
    return () => clearInterval(timer);
  }, [vipUntil, isVip, isAdmin, accountKey, activeMenu]);

  // ==================== STATE AI CHATBOT MELAYANG ====================
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState(
    DEFAULT_GLOBAL_CHAT_MESSAGES,
  );
  const [chatInput, setChatInput] = useState("");
  const [isChatLoading, setIsChatLoading] = useState(false);
  const globalChatEndRef = useRef(null);

  const persistGlobalChatMessages = useCallback(
    async (messages) => {
      if (!user.id) return;

      const { error } = await supabase.from("user_home_states").upsert(
        {
          user_id: user.id,
          chat_messages: messages,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" },
      );

      if (error) {
        console.error(
          "Gagal menyimpan riwayat chatbot ke Supabase:",
          error.message,
        );
      }
    },
    [user.id],
  );

  useEffect(() => {
    if (isChatOpen) {
      globalChatEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [chatMessages, isChatLoading, isChatOpen]);

  const handleSendGlobalChatMessage = async (e) => {
    e.preventDefault();
    if (isSuspended) {
      setIsChatOpen(false);
      return;
    }
    if (!isVip && !isAdmin) {
      setIsChatOpen(false);
      setShowModal(true);
      return;
    }
    if (!chatInput.trim() || isChatLoading) return;

    const activeUserId = user.id;
    if (!activeUserId) return;

    const userText = chatInput.trim();
    setChatInput("");
    setChatMessages((prev) => {
      const next = [...prev, { sender: "user", text: userText }];
      persistGlobalChatMessages(next);
      return next;
    });
    setIsChatLoading(true);

    try {
      const response = await fetch(N8N_WEBHOOK_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chatInput: `[KONTEKS: CHATBOT_GYM] ${userText}`,
          sessionId: `gym_chat_${activeUserId}`,
        }),
      });

      const data = await response.json();
      const rawReply =
        data.output ||
        data.text ||
        data[0]?.output ||
        "Maaf, tidak dapat memproses jawaban saat ini.";
      const aiReply = String(rawReply)
        .replace(/<!--NUTRITION_JSON:[\s\S]*?-->/g, "")
        .trim();

      setChatMessages((prev) => {
        const next = [...prev, { sender: "ai", text: aiReply }];
        persistGlobalChatMessages(next);
        return next;
      });
    } catch (error) {
      console.error("Global Chatbot Error:", error);
      setChatMessages((prev) => {
        const next = [
          ...prev,
          {
            sender: "ai",
            text: "Maaf, terjadi kendala koneksi ke server AI.",
          },
        ];
        persistGlobalChatMessages(next);
        return next;
      });
    } finally {
      setIsChatLoading(false);
    }
  };

  // ==================== SINKRONISASI HOME & VIP LINTAS DEVICE (SUPABASE + CACHE) ====================
  const [nutritionData, setNutritionData] = useState(EMPTY_NUTRITION_DATA);
  const [loadedAccountKey, setLoadedAccountKey] = useState("");
  const homeHydratedRef = useRef(false);
  const pushTimeoutRef = useRef(null);

  const pushHomeStateToCloud = useCallback(async (userId, key) => {
    if (!userId || !key || key === "guest") return;

    const rawWeekStreak = safeJsonParse(
      localStorage.getItem(`gym_week_streak_${key}`),
      EMPTY_WEEK_STREAK,
    );
    const normalizedWeekStreak = {
      Sen: Boolean(rawWeekStreak?.Sen),
      Sel: Boolean(rawWeekStreak?.Sel),
      Rab: Boolean(rawWeekStreak?.Rab),
      Kam: Boolean(rawWeekStreak?.Kam),
      Jum: Boolean(rawWeekStreak?.Jum),
      Sab: Boolean(rawWeekStreak?.Sab),
    };

    const rawWorkoutDates = safeJsonParse(
      localStorage.getItem(`gym_workout_dates_${key}`),
      [],
    );
    const normalizedWorkoutDates = Array.isArray(rawWorkoutDates)
      ? Array.from(new Set(rawWorkoutDates.filter(Boolean)))
      : [];

    const rawSchedule = safeJsonParse(
      localStorage.getItem(`gym_user_schedule_${key}`),
      EMPTY_SCHEDULE_MAP,
    );
    const normalizedSchedule =
      rawSchedule &&
      typeof rawSchedule === "object" &&
      !Array.isArray(rawSchedule)
        ? {
            Senin: Array.isArray(rawSchedule.Senin) ? rawSchedule.Senin : [],
            Selasa: Array.isArray(rawSchedule.Selasa) ? rawSchedule.Selasa : [],
            Rabu: Array.isArray(rawSchedule.Rabu) ? rawSchedule.Rabu : [],
            Kamis: Array.isArray(rawSchedule.Kamis) ? rawSchedule.Kamis : [],
            Jumat: Array.isArray(rawSchedule.Jumat) ? rawSchedule.Jumat : [],
            Sabtu: Array.isArray(rawSchedule.Sabtu) ? rawSchedule.Sabtu : [],
            Minggu: Array.isArray(rawSchedule.Minggu) ? rawSchedule.Minggu : [],
          }
        : EMPTY_SCHEDULE_MAP;

    const payload = {
      user_id: userId,
      water_intake: Math.max(
        0,
        Number(localStorage.getItem(`gym_water_intake_${key}`) || 0),
      ),
      target_water: Math.max(
        100,
        Number(localStorage.getItem(`gym_target_water_${key}`) || 2500),
      ),
      week_streak: normalizedWeekStreak,
      week_streak_id: localStorage.getItem(`gym_week_streak_id_${key}`) || null,
      workout_dates: normalizedWorkoutDates,
      user_schedule: normalizedSchedule,
      is_vip: localStorage.getItem(`gym_vip_${key}`) === "true",
      vip_streak: Math.max(
        0,
        Number(localStorage.getItem(`gym_vip_streak_${key}`) || 0),
      ),
      updated_at: new Date().toISOString(),
    };

    const { error } = await supabase
      .from("user_home_states")
      .upsert(payload, { onConflict: "user_id" });

    if (error) {
      console.error("Gagal menyimpan state Home ke Supabase:", error.message);
    }
  }, []);

  const schedulePushHomeToCloud = useCallback(
    (delayMs = 400) => {
      if (
        !user.id ||
        accountKey === "guest" ||
        !homeHydratedRef.current ||
        isAdmin
      ) {
        return;
      }
      if (pushTimeoutRef.current) {
        clearTimeout(pushTimeoutRef.current);
      }
      pushTimeoutRef.current = setTimeout(() => {
        pushHomeStateToCloud(user.id, accountKey);
      }, delayMs);
    },
    [user.id, accountKey, isAdmin, pushHomeStateToCloud],
  );

  // ==================== REFRESH STATUS MEMBERSHIP DARI SUPABASE ====================
  const refreshMembershipStatus = useCallback(async () => {
    if (!user.id || isAdmin) return;
    try {
      const [adminProfileRes, latestPayRes, homeRes] = await Promise.all([
        supabase
          .from("profiles")
          .select(
            "is_vip, vip_until, is_suspended, suspended_reason, suspended_at",
          )
          .eq("id", user.id)
          .maybeSingle(),
        supabase
          .from("gym_payments")
          .select("plan_name, duration_days, vip_until, created_at, status")
          .eq("user_id", user.id)
          .order("created_at", { ascending: false })
          .limit(5),
        supabase
          .from("user_home_states")
          .select("is_vip")
          .eq("user_id", user.id)
          .maybeSingle(),
      ]);

      if (adminProfileRes?.data?.is_suspended) {
        setIsSuspended(true);
        setSuspendedReason(adminProfileRes.data.suspended_reason || "");
        setSuspendedAt(adminProfileRes.data.suspended_at || null);
        setIsChatOpen(false);
        return;
      } else if (adminProfileRes?.data) {
        setIsSuspended(false);
        setSuspendedReason("");
        setSuspendedAt(null);
      }

      const validStatuses = [
        "verified",
        "settlement",
        "capture",
        "paid",
        "success",
        "active",
      ];
      const latestPaidTx = Array.isArray(latestPayRes?.data)
        ? latestPayRes.data.find((tx) =>
            validStatuses.includes(
              String(tx.status || "")
                .toLowerCase()
                .trim(),
            ),
          )
        : null;

      const cachedMembership = safeJsonParse(
        localStorage.getItem(`gym_membership_${accountKey}`),
        null,
      );

      const resolved = resolveActiveMembershipFromSources({
        profileRow: adminProfileRes?.data,
        latestPaidTx,
        homeRow: homeRes?.data,
        cachedMembership,
      });

      if (resolved.needsProfileRepair && resolved.isVip) {
        await supabase
          .from("profiles")
          .update({
            is_vip: true,
            ...(resolved.vipUntil ? { vip_until: resolved.vipUntil } : {}),
          })
          .eq("id", user.id);
      }

      localStorage.setItem(
        `gym_vip_${accountKey}`,
        resolved.isVip ? "true" : "false",
      );
      setIsVip(resolved.isVip);
      setVipUntil(resolved.isVip ? resolved.vipUntil : null);
      if (resolved.isVip) {
        setMembershipLockBanner("");
      }
    } catch (err) {
      console.error("Gagal menyegarkan status membership:", err);
    }
  }, [user.id, isAdmin, accountKey]);

  useEffect(() => {
    const handleMembershipUpdated = () => {
      setIsVip(true);
      setMembershipLockBanner("");
      refreshMembershipStatus();
    };
    window.addEventListener("gym_membership_updated", handleMembershipUpdated);
    return () =>
      window.removeEventListener(
        "gym_membership_updated",
        handleMembershipUpdated,
      );
  }, [refreshMembershipStatus]);

  // ==================== STATE NUTRISI & HOME TERSIMPAN PER AKUN ====================
  useEffect(() => {
    if (isAdmin) return;

    let isMounted = true;
    homeHydratedRef.current = false;

    const loadUserDataFromCloudAndCache = async () => {
      let initialVip = false;
      try {
        initialVip = localStorage.getItem(`gym_vip_${accountKey}`) === "true";
        if (isMounted) {
          setIsVip(initialVip);
        }
      } catch {
        if (isMounted) setIsVip(false);
      }

      const cachedLocal = readCachedNutrition(accountKey);
      if (isMounted && cachedLocal) {
        setNutritionData(cachedLocal);
      } else if (isMounted && !user.id) {
        setNutritionData(EMPTY_NUTRITION_DATA);
      }

      if (user.id) {
        try {
          const todayStr = getTodayDateString();
          const [profileRes, logsRes, homeRes, adminProfileRes, latestPayRes] =
            await Promise.all([
              supabase
                .from("user_nutrition_profiles")
                .select("*")
                .eq("user_id", user.id)
                .maybeSingle(),
              supabase
                .from("user_food_logs")
                .select("*")
                .eq("user_id", user.id)
                .eq("log_date", todayStr)
                .order("id", { ascending: false }),
              supabase
                .from("user_home_states")
                .select("*")
                .eq("user_id", user.id)
                .maybeSingle(),
              supabase
                .from("profiles")
                .select(
                  "is_vip, vip_until, is_suspended, suspended_reason, suspended_at",
                )
                .eq("id", user.id)
                .maybeSingle(),
              supabase
                .from("gym_payments")
                .select(
                  "plan_name, duration_days, vip_until, created_at, status",
                )
                .eq("user_id", user.id)
                .order("created_at", { ascending: false })
                .limit(5),
            ]);

          if (!isMounted) return;

          if (adminProfileRes?.data?.is_suspended) {
            setIsSuspended(true);
            setSuspendedReason(adminProfileRes.data.suspended_reason || "");
            setSuspendedAt(adminProfileRes.data.suspended_at || null);
            setIsChatOpen(false);
          } else if (adminProfileRes?.data) {
            setIsSuspended(false);
            setSuspendedReason("");
            setSuspendedAt(null);
          }

          if (!profileRes.error || !logsRes.error) {
            const profileRow = !profileRes.error ? profileRes.data : null;
            const logsRows = !logsRes.error ? logsRes.data : null;

            setNutritionData((prev) => {
              const nextProfile = profileRow
                ? {
                    gender: profileRow.gender,
                    weight: String(profileRow.weight),
                    height: String(profileRow.height),
                    age: String(profileRow.age),
                    activity: Number(profileRow.activity),
                    goal: profileRow.goal,
                  }
                : prev.profile;

              const nextLogs = Array.isArray(logsRows)
                ? logsRows.map((row) => ({
                    id: row.id,
                    name: row.name,
                    mealTime: row.meal_time || "Sarapan",
                    type: row.type || "makanan",
                    cal: Number(row.cal) || 0,
                    protein: Number(row.protein) || 0,
                    carbs: Number(row.carbs) || 0,
                    fat: Number(row.fat) || 0,
                    time: row.logged_time || "",
                  }))
                : prev.foodLogs;

              return {
                targetCalories: profileRow
                  ? Number(profileRow.target_calories) || 0
                  : prev.targetCalories,
                targetProtein: profileRow
                  ? Number(profileRow.target_protein) || 0
                  : prev.targetProtein,
                targetCarbs: profileRow
                  ? Number(profileRow.target_carbs) || 0
                  : prev.targetCarbs,
                targetFat: profileRow
                  ? Number(profileRow.target_fat) || 0
                  : prev.targetFat,
                profile: nextProfile,
                foodLogs: nextLogs,
                date: todayStr,
              };
            });
          }

          const validStatuses = [
            "verified",
            "settlement",
            "capture",
            "paid",
            "success",
            "active",
          ];
          const latestPaidTx = Array.isArray(latestPayRes?.data)
            ? latestPayRes.data.find((tx) =>
                validStatuses.includes(
                  String(tx.status || "")
                    .toLowerCase()
                    .trim(),
                ),
              )
            : null;

          const cachedMembership = safeJsonParse(
            localStorage.getItem(`gym_membership_${accountKey}`),
            null,
          );

          const resolvedMembership = resolveActiveMembershipFromSources({
            profileRow: adminProfileRes?.data,
            latestPaidTx,
            homeRow: homeRes?.data,
            cachedMembership,
          });

          if (
            resolvedMembership.needsProfileRepair &&
            resolvedMembership.isVip
          ) {
            await supabase
              .from("profiles")
              .update({
                is_vip: true,
                ...(resolvedMembership.vipUntil
                  ? { vip_until: resolvedMembership.vipUntil }
                  : {}),
              })
              .eq("id", user.id);
          }

          const hasExplicitDbDenial =
            (adminProfileRes?.data && adminProfileRes.data.is_vip === false) ||
            (homeRes?.data && homeRes.data.is_vip === false);
          const serverVip =
            resolvedMembership.isVip || (initialVip && !hasExplicitDbDenial);

          localStorage.setItem(
            `gym_vip_${accountKey}`,
            serverVip ? "true" : "false",
          );
          setIsVip(serverVip);
          setVipUntil(serverVip ? resolvedMembership.vipUntil : null);

          if (!homeRes.error && homeRes.data) {
            const h = homeRes.data;

            if (Array.isArray(h.chat_messages) && h.chat_messages.length > 0) {
              setChatMessages(h.chat_messages);
            }

            if (typeof h.water_intake === "number") {
              localStorage.setItem(
                `gym_water_intake_${accountKey}`,
                String(Math.max(0, h.water_intake)),
              );
            }
            if (typeof h.target_water === "number") {
              localStorage.setItem(
                `gym_target_water_${accountKey}`,
                String(Math.max(100, h.target_water)),
              );
            }
            if (h.week_streak && typeof h.week_streak === "object") {
              localStorage.setItem(
                `gym_week_streak_${accountKey}`,
                JSON.stringify({
                  Sen: Boolean(h.week_streak.Sen),
                  Sel: Boolean(h.week_streak.Sel),
                  Rab: Boolean(h.week_streak.Rab),
                  Kam: Boolean(h.week_streak.Kam),
                  Jum: Boolean(h.week_streak.Jum),
                  Sab: Boolean(h.week_streak.Sab),
                }),
              );
            }
            if (h.week_streak_id) {
              localStorage.setItem(
                `gym_week_streak_id_${accountKey}`,
                String(h.week_streak_id),
              );
            }
            if (Array.isArray(h.workout_dates)) {
              localStorage.setItem(
                `gym_workout_dates_${accountKey}`,
                JSON.stringify(h.workout_dates),
              );
              localStorage.setItem(
                `gym_completed_dates_${accountKey}`,
                JSON.stringify(h.workout_dates),
              );
            }
            if (h.user_schedule && typeof h.user_schedule === "object") {
              localStorage.setItem(
                `gym_user_schedule_${accountKey}`,
                JSON.stringify(h.user_schedule),
              );
            }

            if (typeof h.vip_streak === "number") {
              localStorage.setItem(
                `gym_vip_streak_${accountKey}`,
                String(Math.max(0, h.vip_streak)),
              );
            }

            window.dispatchEvent(new Event("storage"));
            window.dispatchEvent(new Event("gym_home_sync"));
          } else if (!homeRes.error && !homeRes.data) {
            await pushHomeStateToCloud(user.id, accountKey);
          }
        } catch (err) {
          console.error("Gagal memuat data dari Supabase:", err);
        }
      }

      if (isMounted) {
        homeHydratedRef.current = true;
        setLoadedAccountKey(accountKey);
        setNotifTick((t) => t + 1);
      }
    };

    loadUserDataFromCloudAndCache();

    return () => {
      isMounted = false;
      if (pushTimeoutRef.current) {
        clearTimeout(pushTimeoutRef.current);
      }
    };
  }, [user.id, accountKey, isAdmin, pushHomeStateToCloud]);

  // Alihkan ke halaman Membership hanya jika akun gratis membuka menu khusus VIP
  useEffect(() => {
    if (
      currentView === "app" &&
      !loading &&
      !isCheckingRole &&
      loadedAccountKey === accountKey &&
      !isAdmin &&
      !isVip &&
      VIP_ONLY_MENUS.includes(activeMenu)
    ) {
      setActiveMenu("Membership");
    }
  }, [
    currentView,
    loading,
    isCheckingRole,
    loadedAccountKey,
    accountKey,
    isAdmin,
    isVip,
    activeMenu,
  ]);

  useEffect(() => {
    if (!user.id || accountKey === "guest" || isAdmin) return;

    const handleLocalHomeChange = () => {
      schedulePushHomeToCloud(400);
      setNotifTick((t) => t + 1);
    };

    window.addEventListener("storage", handleLocalHomeChange);
    window.addEventListener("gym_home_local_change", handleLocalHomeChange);

    return () => {
      window.removeEventListener("storage", handleLocalHomeChange);
      window.removeEventListener(
        "gym_home_local_change",
        handleLocalHomeChange,
      );
    };
  }, [user.id, accountKey, isAdmin, schedulePushHomeToCloud]);

  useEffect(() => {
    if (loadedAccountKey === accountKey && accountKey !== "guest" && !isAdmin) {
      try {
        localStorage.setItem(
          `gym_nutrition_${accountKey}`,
          JSON.stringify({
            ...nutritionData,
            date: getTodayDateString(),
          }),
        );
      } catch (err) {
        console.error("Gagal menyimpan cache nutrisi:", err);
      }
    }
  }, [nutritionData, accountKey, loadedAccountKey, isAdmin]);

  useEffect(() => {
    if (loadedAccountKey === accountKey && accountKey !== "guest" && !isAdmin) {
      localStorage.setItem(`gym_vip_${accountKey}`, isVip ? "true" : "false");
      if (user.id && homeHydratedRef.current) {
        schedulePushHomeToCloud(200);
      }
    }
  }, [
    isVip,
    accountKey,
    loadedAccountKey,
    user.id,
    isAdmin,
    schedulePushHomeToCloud,
  ]);

  // ==================== PENGECEKAN SESSION SUPABASE ====================
  useEffect(() => {
    const extractUserFromSession = (sessionUser) => {
      const meta = sessionUser.user_metadata || {};
      const hasMetaAvatar = Object.prototype.hasOwnProperty.call(
        meta,
        "avatar_url",
      );
      return {
        id: sessionUser.id || "",
        email: sessionUser.email || "",
        fullName: meta.full_name || sessionUser.email?.split("@")[0] || "User",
        avatarUrl: hasMetaAvatar
          ? meta.avatar_url || ""
          : localStorage.getItem(`gym_avatar_${sessionUser.id}`) || "",
      };
    };

    const syncAvatarCache = (sessionUser) => {
      if (!sessionUser?.id) return;
      const meta = sessionUser.user_metadata || {};
      const hasMetaAvatar = Object.prototype.hasOwnProperty.call(
        meta,
        "avatar_url",
      );
      if (!hasMetaAvatar) return;

      if (meta.avatar_url) {
        localStorage.setItem(`gym_avatar_${sessionUser.id}`, meta.avatar_url);
      } else {
        localStorage.removeItem(`gym_avatar_${sessionUser.id}`);
      }
    };

    supabase.auth.getSession().then(({ data: { session } }) => {
      const isJustRegistered = sessionStorage.getItem("just_registered");
      const isRecoveryMode = isPasswordRecoveryActive();

      if (isRecoveryMode) {
        if (!session && !hasRecoveryParamsInUrl()) {
          sessionStorage.removeItem("password_recovery_mode");
        }
        setCurrentView("login");
      } else if (session?.user && !isJustRegistered) {
        const extracted = extractUserFromSession(session.user);
        syncAvatarCache(session.user);
        setUser((prev) =>
          prev.id === extracted.id &&
          prev.fullName === extracted.fullName &&
          prev.avatarUrl === extracted.avatarUrl
            ? prev
            : extracted,
        );
        if (sessionStorage.getItem(`gym_role_${extracted.id}`) === "admin") {
          setIsAdmin(true);
          setIsVip(true);
        }
        const initialKey = (
          extracted.id ||
          extracted.email ||
          extracted.fullName ||
          "guest"
        ).toLowerCase();
        const cached = readCachedNutrition(initialKey);
        if (cached) {
          setNutritionData(cached);
        }
        setCurrentView("app");
      }
      setLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      const isJustRegistered = sessionStorage.getItem("just_registered");

      if (
        event === "PASSWORD_RECOVERY" ||
        (session?.user && isPasswordRecoveryActive())
      ) {
        if (event === "PASSWORD_RECOVERY") {
          sessionStorage.setItem("password_recovery_mode", "true");
        }
        setCurrentView("login");
        setLoading(false);
        return;
      }

      if (session?.user && !isJustRegistered) {
        if (event === "TOKEN_REFRESHED") {
          return;
        }
        const extracted = extractUserFromSession(session.user);
        syncAvatarCache(session.user);
        setUser((prev) =>
          prev.id === extracted.id &&
          prev.fullName === extracted.fullName &&
          prev.avatarUrl === extracted.avatarUrl
            ? prev
            : extracted,
        );
        if (sessionStorage.getItem(`gym_role_${extracted.id}`) === "admin") {
          setIsAdmin(true);
          setIsVip(true);
        }
        setCurrentView("app");
      } else if (!session) {
        if (!hasRecoveryParamsInUrl()) {
          sessionStorage.removeItem("password_recovery_mode");
        }
        setUser({ id: "", email: "", fullName: "User", avatarUrl: "" });
        setIsAdmin(false);
        setIsVip(false);
        setVipUntil(null);
        setIsSuspended(false);
        setSuspendedReason("");
        setSuspendedAt(null);
        setIsCheckingRole(false);
        setNutritionData(EMPTY_NUTRITION_DATA);
        setLoadedAccountKey("");
        homeHydratedRef.current = false;
        if (isJustRegistered) {
          sessionStorage.removeItem("just_registered");
          setCurrentView("login");
        } else {
          setCurrentView((prev) =>
            prev === "login" || prev === "register" ? prev : "landing",
          );
        }
      }
      setLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  const handleRestrictedClick = () => {
    if (!isVip && !isAdmin) {
      setShowModal(true);
    }
  };

  const handleLogout = async () => {
    if (pushTimeoutRef.current) {
      clearTimeout(pushTimeoutRef.current);
    }
    if (user.id && accountKey !== "guest" && !isAdmin) {
      await pushHomeStateToCloud(user.id, accountKey);
    }
    if (user.id) {
      sessionStorage.removeItem(`gym_role_${user.id}`);
    }
    await supabase.auth.signOut();
    sessionStorage.removeItem("gym_active_menu");
    sessionStorage.setItem("gym_current_view", "landing");
    setUser({ id: "", email: "", fullName: "User", avatarUrl: "" });
    setIsAdmin(false);
    setIsSuspended(false);
    setSuspendedReason("");
    setSuspendedAt(null);
    setActiveMenu("Home");
    setCurrentView("landing");
  };

  // ==================== DAFTAR NOTIFIKASI LONCENG ====================
  const notificationsList = useMemo(() => {
    const items = [];
    const todayStr = getTodayDateString();
    const now = new Date();
    const fullDays = [
      "Minggu",
      "Senin",
      "Selasa",
      "Rabu",
      "Kamis",
      "Jumat",
      "Sabtu",
    ];
    const todayName = fullDays[now.getDay()];

    // 1. Pengumuman dari Admin
    adminAnnouncements.forEach((ann, idx) => {
      const id = `ann_${ann.id ?? idx}`;
      items.push({
        id,
        badge: "PENGUMUMAN",
        badgeTone: "emerald",
        title: ann.title || ann.judul || "Info dari Admin Gym",
        desc: ann.content || ann.message || ann.isi || "",
        targetMenu: "Home",
        actionLabel: "Lihat di Home",
        isCompleted: false,
      });
    });

    // 2. Pengingat Masa Aktif VIP
    if (isVip && vipUntil) {
      const expiry = parseExpiryDate(vipUntil);
      if (expiry) {
        const diffDays = Math.ceil((expiry - now) / 86400000);
        if (diffDays >= 0 && diffDays <= 3) {
          items.push({
            id: `vip_expiring_${todayStr}`,
            badge: "MEMBERSHIP",
            badgeTone: "amber",
            title:
              diffDays === 0
                ? "Masa aktif VIP berakhir hari ini"
                : `Masa aktif VIP tersisa ${diffDays} hari`,
            desc: "Perpanjang paket VIP agar fitur QR Absensi, Progres, dan AI Coach tetap aktif.",
            targetMenu: "Membership",
            actionLabel: "Perpanjang VIP",
            isCompleted: false,
          });
        }
      }
    } else if (!isVip && !isAdmin) {
      items.push({
        id: `vip_promo_${todayStr}`,
        badge: "VIP",
        badgeTone: "amber",
        title: "Akun saat ini Member Gratis",
        desc: "Aktifkan Membership VIP untuk membuka Absensi QR, Statistik Progres, dan AI Coach.",
        targetMenu: "Membership",
        actionLabel: "Lihat Paket VIP",
        isCompleted: false,
      });
    }

    // 3. Pengingat Jadwal Latihan & Api Streak
    const savedDates = safeJsonParse(
      localStorage.getItem(`gym_workout_dates_${accountKey}`),
      [],
    );
    const completedToday =
      Array.isArray(savedDates) && savedDates.includes(todayStr);

    const savedSchedule = safeJsonParse(
      localStorage.getItem(`gym_user_schedule_${accountKey}`),
      EMPTY_SCHEDULE_MAP,
    );
    const todaySchedule =
      savedSchedule && Array.isArray(savedSchedule[todayName])
        ? savedSchedule[todayName]
        : [];

    if (todaySchedule.length > 0) {
      items.push({
        id: `workout_due_${todayStr}`,
        badge: "LATIHAN HARI INI",
        badgeTone: "emerald",
        title: completedToday
          ? `Jadwal latihan hari ${todayName} sudah dikerjakan`
          : `Ada ${todaySchedule.length} jadwal latihan hari ${todayName}`,
        desc: completedToday
          ? `Program ${todaySchedule[0].title || todaySchedule[0].name || "Latihan Terjadwal"} selesai. Api konsistensi hari ini menyala.`
          : `Program: ${todaySchedule[0].title || todaySchedule[0].name || "Latihan Terjadwal"}. Selesaikan untuk menyalakan api konsistensi.`,
        targetMenu: "Training",
        actionLabel: completedToday ? "" : "Mulai Latihan",
        isCompleted: completedToday,
      });
    }

    if (Array.isArray(savedDates) && savedDates.length > 0 && !completedToday) {
      const sorted = [...savedDates].sort();
      const lastDateStr = sorted[sorted.length - 1];
      if (lastDateStr && /^\d{4}-\d{2}-\d{2}$/.test(lastDateStr)) {
        const [ly, lm, ld] = lastDateStr.split("-").map(Number);
        const lastUtc = Date.UTC(ly, lm - 1, ld);
        const todayUtc = Date.UTC(
          now.getFullYear(),
          now.getMonth(),
          now.getDate(),
        );
        const missedDays = Math.max(
          0,
          Math.round((todayUtc - lastUtc) / 86400000) - 1,
        );
        if (missedDays === 2) {
          items.push({
            id: `streak_warning_${todayStr}`,
            badge: "PERINGATAN API",
            badgeTone: "red",
            title: "Api latihanmu akan padam besok!",
            desc: "Kamu sudah 2 hari tidak latihan. Selesaikan latihan hari ini agar hitungan beruntun tidak reset ke 0.",
            targetMenu: "Training",
            actionLabel: "Latihan Sekarang",
            isCompleted: false,
          });
        }
      }
    }

    // 4. Pengingat Hidrasi Harian
    const waterNow = Number(
      localStorage.getItem(`gym_water_intake_${accountKey}`) || 0,
    );
    const waterGoal = Number(
      localStorage.getItem(`gym_target_water_${accountKey}`) || 2500,
    );
    if (waterGoal > 0) {
      const isWaterDone = waterNow >= waterGoal;
      items.push({
        id: `water_reminder_${todayStr}`,
        badge: "HIDRASI",
        badgeTone: "cyan",
        title: isWaterDone
          ? `Target minum tercapai (${waterNow.toLocaleString("id-ID")} / ${waterGoal.toLocaleString("id-ID")} ml)`
          : `Target minum baru ${waterNow.toLocaleString("id-ID")} / ${waterGoal.toLocaleString("id-ID")} ml`,
        desc: isWaterDone
          ? "Kebutuhan hidrasi harianmu hari ini sudah terpenuhi."
          : `Masih kurang ${(waterGoal - waterNow).toLocaleString("id-ID")} ml lagi untuk memenuhi target hidrasi hari ini.`,
        targetMenu: "Home",
        targetSection: "home-hydration-section",
        actionLabel: isWaterDone ? "" : "Catat Minum",
        isCompleted: isWaterDone,
      });
    }

    // 5. Pengingat Kalori Harian
    const targetCalories = Number(nutritionData?.targetCalories || 0);
    const consumedCalories = Array.isArray(nutritionData?.foodLogs)
      ? nutritionData.foodLogs.reduce(
          (sum, item) => sum + (Number(item.cal) || 0),
          0,
        )
      : 0;

    if (targetCalories > 0) {
      const isCalorieDone = consumedCalories >= targetCalories;
      const remainingCalories = Math.max(
        0,
        Math.round(targetCalories - consumedCalories),
      );
      items.push({
        id: `calorie_reminder_${todayStr}`,
        badge: "NUTRISI",
        badgeTone: "emerald",
        title: isCalorieDone
          ? `Target kalori tercapai (${Math.round(consumedCalories).toLocaleString("id-ID")} / ${Math.round(targetCalories).toLocaleString("id-ID")} kkal)`
          : `Asupan kalori baru ${Math.round(consumedCalories).toLocaleString("id-ID")} / ${Math.round(targetCalories).toLocaleString("id-ID")} kkal`,
        desc: isCalorieDone
          ? "Asupan kalori harianmu hari ini sudah memenuhi target."
          : `Masih kurang ${remainingCalories.toLocaleString("id-ID")} kkal lagi untuk memenuhi target kalori harianmu.`,
        targetMenu: "Nutrition",
        actionLabel: isCalorieDone ? "" : "Catat Asupan",
        isCompleted: isCalorieDone,
      });
    } else {
      items.push({
        id: `calorie_setup_${todayStr}`,
        badge: "NUTRISI",
        badgeTone: "emerald",
        title: "Target kalori harian belum diatur",
        desc: "Hitung kebutuhan kalori & makronutrisimu di menu Nutrisi agar asupan harian terpantau.",
        targetMenu: "Nutrition",
        actionLabel: "Atur Target",
        isCompleted: false,
      });
    }

    return items;
  }, [
    adminAnnouncements,
    isVip,
    vipUntil,
    isAdmin,
    accountKey,
    nutritionData,
    notifTick,
  ]);

  const unreadNotifCount = useMemo(
    () =>
      notificationsList.filter(
        (item) => !item.isCompleted && !readNotifIds.includes(item.id),
      ).length,
    [notificationsList, readNotifIds],
  );

  const markNotificationsRead = useCallback(
    (idsToMark) => {
      if (!Array.isArray(idsToMark) || idsToMark.length === 0) return;
      setReadNotifIds((prev) => {
        const merged = Array.from(new Set([...prev, ...idsToMark]));
        localStorage.setItem(
          `gym_read_notifs_${accountKey}`,
          JSON.stringify(merged),
        );
        return merged;
      });
    },
    [accountKey],
  );

  if (loading || isCheckingRole) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-[#F9F8F3] text-stone-700 font-sans">
        <div className="flex items-center space-x-3">
          <div className="w-5 h-5 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin"></div>
          <span className="text-xs font-bold">Memuat aplikasi...</span>
        </div>
      </div>
    );
  }

  if (currentView === "landing") {
    return (
      <LandingPage
        onGoToLogin={() => setCurrentView("login")}
        onGoToRegister={() => setCurrentView("register")}
      />
    );
  }

  if (currentView === "login" || currentView === "register") {
    return (
      <Login
        initialRegister={currentView === "register"}
        initialErrorMessage={sessionExpiredMessage}
        onGoToHome={() => {
          sessionExpiredHandledRef.current = false;
          setSessionExpiredMessage("");
          window.history.replaceState(null, "", "/");
          setCurrentView("landing");
        }}
        onLoginSuccess={(userData) => {
          sessionExpiredHandledRef.current = false;
          setSessionExpiredMessage("");
          if (window.location.pathname === "/login") {
            window.history.replaceState(null, "", "/");
          }
          if (userData) {
            setUser((prev) => ({
              ...prev,
              ...userData,
            }));
          }
          setCurrentView("app");
        }}
      />
    );
  }

  // ==================== KHUSUS AKUN ADMIN / OWNER ====================
  if (currentView === "app" && isAdmin) {
    return (
      <AdminDashboard
        isAdmin={true}
        userId={user.id}
        adminEmail={user.email}
        onLogout={handleLogout}
      />
    );
  }

  // ==================== KHUSUS AKUN YANG DIBEKUKAN ADMIN ====================
  if (currentView === "app" && !isAdmin && isSuspended) {
    return (
      <SuspendedAccountScreen
        userName={user.fullName}
        userEmail={user.email}
        reason={suspendedReason}
        suspendedReason={suspendedReason}
        suspendedAt={suspendedAt}
        onLogout={handleLogout}
      />
    );
  }

  const isFreeUser = !isAdmin && !isVip;
  const isCurrentMenuLocked = isFreeUser && VIP_ONLY_MENUS.includes(activeMenu);
  const effectiveActiveMenu = isCurrentMenuLocked ? "Membership" : activeMenu;

  const primaryMenuItems = [
    { id: "Home", label: "Home" },
    { id: "Training", label: "Latihan" },
    { id: "Nutrition", label: "Nutrisi" },
  ];

  const isMoreMenuActive = MORE_MENU_ITEMS.some(
    (item) => item.id === effectiveActiveMenu,
  );
  const activeMoreItem = MORE_MENU_ITEMS.find(
    (item) => item.id === effectiveActiveMenu,
  );

  const userAvatarSrc =
    user.avatarUrl !== undefined
      ? user.avatarUrl
      : (user.id && localStorage.getItem(`gym_avatar_${user.id}`)) || "";
  const userInitials = user.fullName
    ? user.fullName.substring(0, 2).toUpperCase()
    : "US";

  const handleSelectMenu = (id, targetSection = null) => {
    setIsNotifOpen(false);
    closeMobileMenu();
    if (isFreeUser && VIP_ONLY_MENUS.includes(id)) {
      setActiveMenu("Membership");
      setMembershipLockBanner(
        "Fitur ini khusus Member Aktif. Silakan pilih dan aktifkan paket Membership di bawah untuk membuka Absensi QR, Riwayat Hadir, Progres, dan AI Coach.",
      );
      setIsMoreDropdownOpen(false);
      return;
    }
    setMembershipLockBanner("");
    setActiveMenu(id);
    setIsMoreDropdownOpen(false);

    if (id === "Home" && targetSection) {
      sessionStorage.setItem("gym_scroll_target", targetSection);
      window.dispatchEvent(new Event("gym_scroll_target_updated"));
    }
  };

  const renderMiddleContent = () => {
    if (isCurrentMenuLocked) {
      return (
        <Membership
          userId={user.id}
          isVip={isVip}
          isSuspended={isSuspended}
          setIsVip={setIsVip}
          accountKey={accountKey}
          onActivated={() => {
            setIsVip(true);
            setMembershipLockBanner("");
            refreshMembershipStatus();
          }}
        />
      );
    }

    switch (effectiveActiveMenu) {
      case "Home":
        return (
          <Home
            isVip={isVip}
            userId={user.id}
            userName={user.fullName}
            accountKey={accountKey}
            nutritionData={nutritionData}
            setNutritionData={setNutritionData}
            onRestrictedClick={handleRestrictedClick}
            setActiveMenu={handleSelectMenu}
            onUpdateUser={(updatedData) =>
              setUser((prev) => ({ ...prev, ...updatedData }))
            }
          />
        );
      case "Nutrition":
        return (
          <Nutrition
            isVip={isVip}
            userId={user.id}
            accountKey={accountKey}
            nutritionData={nutritionData}
            setNutritionData={setNutritionData}
            onRestrictedClick={handleRestrictedClick}
            setActiveMenu={handleSelectMenu}
          />
        );
      case "Training":
        return (
          <Training
            isVip={isVip}
            userId={user.id}
            accountKey={accountKey}
            onRestrictedClick={handleRestrictedClick}
            setActiveMenu={handleSelectMenu}
          />
        );
      case "Attendance":
        return (
          <Attendance
            isVip={isVip}
            isSuspended={isSuspended}
            userId={user.id}
            userName={user.fullName}
            userEmail={user.email}
            accountKey={accountKey}
            setActiveMenu={handleSelectMenu}
            onRestrictedClick={handleRestrictedClick}
          />
        );
      case "AttendanceHistory":
        return (
          <AttendanceHistory
            isVip={isVip}
            userId={user.id}
            accountKey={accountKey}
            setActiveMenu={handleSelectMenu}
            onRestrictedClick={handleRestrictedClick}
          />
        );
      case "Contact":
        return <Contact />;
      case "Progress":
        return (
          <Progress
            isVip={isVip}
            userId={user.id}
            accountKey={accountKey}
            setActiveMenu={handleSelectMenu}
          />
        );
      case "Membership":
        return (
          <Membership
            userId={user.id}
            isVip={isVip}
            isSuspended={isSuspended}
            setIsVip={setIsVip}
            accountKey={accountKey}
            onActivated={() => {
              setIsVip(true);
              setMembershipLockBanner("");
              refreshMembershipStatus();
            }}
          />
        );
      case "Facilities":
        return <Facilities accountKey={accountKey} />;
      case "Rules":
        return <Rules setActiveMenu={handleSelectMenu} />;
      default:
        return (
          <Home
            isVip={isVip}
            userId={user.id}
            userName={user.fullName}
            accountKey={accountKey}
            nutritionData={nutritionData}
            setNutritionData={setNutritionData}
            onRestrictedClick={handleRestrictedClick}
            setActiveMenu={handleSelectMenu}
            onUpdateUser={(updatedData) =>
              setUser((prev) => ({ ...prev, ...updatedData }))
            }
          />
        );
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#F9F8F3] text-[#0A0A0A] font-sans flex flex-col relative selection:bg-emerald-500 selection:text-white">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:ital,wght@0,300..800;1,300..800&display=swap');
        .font-sans-clean { font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif; }
        @keyframes liveBlink {
          0%, 100% { opacity: 1; transform: scale(1); }
          50% { opacity: 0.3; transform: scale(0.82); }
        }
        .live-dot-blink {
          animation: liveBlink 1.3s ease-in-out infinite;
        }
        @keyframes drawerItemIn {
          0% { opacity: 0; transform: translateX(18px); }
          100% { opacity: 1; transform: translateX(0); }
        }
        .drawer-item-in {
          animation: drawerItemIn 0.36s cubic-bezier(0.22, 1, 0.36, 1) both;
        }
        @keyframes notifPopIn {
          0% { opacity: 0; transform: translateY(-8px) scale(0.97); }
          100% { opacity: 1; transform: translateY(0) scale(1); }
        }
        .notif-pop-in {
          animation: notifPopIn 0.22s cubic-bezier(0.22, 1, 0.36, 1) both;
        }
        .glass-scroll::-webkit-scrollbar {
          width: 4px;
        }
        .glass-scroll::-webkit-scrollbar-track {
          background: transparent;
        }
        .glass-scroll::-webkit-scrollbar-thumb {
          background: rgba(120, 113, 108, 0.28);
          border-radius: 9999px;
        }
        .glass-scroll {
          scrollbar-width: thin;
          scrollbar-color: rgba(120, 113, 108, 0.28) transparent;
        }
      `}</style>

      {/* ==================== TOP NAVBAR ATAS ==================== */}
      <header className="sticky top-0 z-40 bg-white/90 backdrop-blur-md border-b border-stone-200/80 px-3 sm:px-6 lg:px-8 py-3 sm:py-3.5 flex items-center justify-between shadow-xs gap-2 sm:gap-3 font-sans-clean">
        <div className="flex items-center space-x-6 lg:space-x-8 min-w-0">
          {/* LOGO GYM (.JPG TRANSPARAN DENGAN MIX-BLEND-MULTIPLY) */}
          <div
            className="flex items-center space-x-1.5 sm:space-x-2.5 cursor-pointer shrink-0"
            onClick={() => handleSelectMenu("Home")}
          >
            <img
              src="/logo-gym.jpg"
              alt="Logo GYM"
              onError={(e) => {
                e.currentTarget.style.display = "none";
                if (e.currentTarget.nextElementSibling) {
                  e.currentTarget.nextElementSibling.style.display = "flex";
                }
              }}
              className="w-8 h-7 sm:w-10 sm:h-8 object-contain mix-blend-multiply contrast-110"
            />
            <div
              style={{ display: "none" }}
              className="w-8 h-8 rounded-xl bg-[#047857] text-white items-center justify-center font-black text-sm shadow-xs"
            >
              ⚡
            </div>
            <span className="text-lg sm:text-xl font-black tracking-tight text-stone-900">
              GYM<span className="text-emerald-500">.</span>
            </span>
          </div>

          {/* NAVIGASI DESKTOP */}
          <nav className="hidden md:flex items-center space-x-1.5">
            {primaryMenuItems.map((item) => {
              const isActive = effectiveActiveMenu === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => handleSelectMenu(item.id)}
                  className={`px-4 py-2 rounded-2xl text-xs font-bold transition-all flex items-center space-x-1.5 cursor-pointer ${
                    isActive
                      ? "bg-[#E3F2ED] text-[#047857] font-extrabold shadow-2xs"
                      : "text-stone-600 hover:text-stone-900 hover:bg-stone-100/70"
                  }`}
                >
                  <span>{item.label}</span>
                </button>
              );
            })}

            {/* DROPDOWN MENU "LAINNYA" (DESKTOP) */}
            <div ref={moreDropdownRef} className="relative">
              <button
                type="button"
                onClick={() => setIsMoreDropdownOpen((prev) => !prev)}
                className={`px-4 py-2 rounded-2xl text-xs font-bold transition-all flex items-center space-x-1.5 cursor-pointer ${
                  isMoreMenuActive || isMoreDropdownOpen
                    ? "bg-[#E3F2ED] text-[#047857] font-extrabold shadow-2xs"
                    : "text-stone-600 hover:text-stone-900 hover:bg-stone-100/70"
                }`}
              >
                <span>{activeMoreItem ? activeMoreItem.label : "Lainnya"}</span>
                <svg
                  className={`w-3.5 h-3.5 transition-transform duration-200 ${
                    isMoreDropdownOpen ? "rotate-180" : ""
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

              {isMoreDropdownOpen && (
                <div className="notif-pop-in absolute left-0 mt-2 w-64 bg-white border border-stone-200/90 rounded-2xl shadow-xl p-1.5 space-y-1 z-50">
                  {MORE_MENU_ITEMS.map((subItem) => {
                    const isSubActive = effectiveActiveMenu === subItem.id;
                    const isSubLocked = isFreeUser && subItem.vipOnly;
                    return (
                      <button
                        key={subItem.id}
                        type="button"
                        onClick={() => handleSelectMenu(subItem.id)}
                        className={`w-full px-3.5 py-2.5 rounded-xl text-left flex items-center justify-between transition-colors cursor-pointer ${
                          isSubLocked
                            ? "text-stone-400 hover:bg-stone-50"
                            : isSubActive
                              ? "bg-[#E3F2ED] text-[#047857] hover:bg-[#047857] hover:text-white"
                              : "text-stone-700 hover:bg-[#047857] hover:text-white"
                        }`}
                      >
                        <span className="text-xs font-bold block truncate">
                          {subItem.label}
                        </span>
                        {!isSubLocked && isSubActive && (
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
          </nav>
        </div>

        {/* AKSI KANAN HEADER */}
        <div className="flex items-center space-x-1.5 sm:space-x-3 lg:space-x-4 shrink-0">
          {/* INDIKATOR LIVE & JAM (DENGAN ANIMASI BERKEDIP) */}
          <div className="flex items-center space-x-1.5 text-[11px] sm:text-xs font-bold text-stone-700 bg-emerald-50/90 border border-emerald-200/70 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-full shrink-0 whitespace-nowrap">
            <span className="relative flex h-2 w-2 shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="live-dot-blink relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
            <span className="text-[9px] sm:text-[10px] font-black text-emerald-700 uppercase tracking-wide">
              LIVE
            </span>
            <span className="text-stone-800 tabular-nums">
              {currentTime || "22.00"}
            </span>
          </div>

          {/* LONCENG NOTIFIKASI & PENGINGAT */}
          <div ref={notifDropdownRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setIsMoreDropdownOpen(false);
                closeMobileMenu();
                setIsNotifOpen((prev) => !prev);
              }}
              title="Notifikasi & Pengingat"
              aria-label="Notifikasi dan Pengingat"
              className="w-9 h-9 sm:w-10 sm:h-10 md:w-9 md:h-9 rounded-2xl bg-stone-50 border border-stone-200/80 flex items-center justify-center text-stone-600 hover:bg-stone-100 active:scale-95 transition-all relative cursor-pointer"
            >
              🔔
              {unreadNotifCount > 0 && (
                <span className="w-2 h-2 rounded-full bg-red-500 absolute top-2 right-2 border border-white animate-pulse"></span>
              )}
            </button>

            {isNotifOpen && (
              <div className="notif-pop-in fixed inset-x-4 top-[4.5rem] z-50 w-auto rounded-3xl border border-stone-200/90 bg-white/95 backdrop-blur-xl shadow-2xl overflow-hidden sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-80 md:w-96">
                <div className="px-4 py-3.5 bg-stone-50/80 border-b border-stone-100 flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <h4 className="text-xs font-extrabold text-stone-900">
                      Notifikasi & Pengingat
                    </h4>
                    {unreadNotifCount > 0 && (
                      <span className="bg-emerald-100 text-emerald-800 text-[10px] font-black px-2 py-0.5 rounded-full">
                        {unreadNotifCount} baru
                      </span>
                    )}
                  </div>
                  {unreadNotifCount > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        markNotificationsRead(
                          notificationsList.map((item) => item.id),
                        )
                      }
                      className="text-[11px] font-bold text-emerald-700 hover:text-emerald-900 cursor-pointer"
                    >
                      Tandai dibaca
                    </button>
                  )}
                </div>

                <div className="max-h-80 overflow-y-auto glass-scroll divide-y divide-stone-100">
                  {notificationsList.length > 0 ? (
                    notificationsList.map((notif) => {
                      const isUnread =
                        !notif.isCompleted && !readNotifIds.includes(notif.id);
                      const badgeStyle =
                        notif.badgeTone === "red"
                          ? "bg-red-100 text-red-800"
                          : notif.badgeTone === "amber"
                            ? "bg-amber-100 text-amber-800"
                            : notif.badgeTone === "cyan"
                              ? "bg-cyan-100 text-cyan-800"
                              : "bg-emerald-100 text-emerald-800";

                      return (
                        <div
                          key={notif.id}
                          onClick={() => {
                            markNotificationsRead([notif.id]);
                            if (notif.targetMenu) {
                              handleSelectMenu(
                                notif.targetMenu,
                                notif.targetSection || null,
                              );
                            }
                          }}
                          className={`p-4 transition-colors cursor-pointer hover:bg-stone-50 space-y-1.5 ${
                            notif.isCompleted
                              ? "bg-stone-50/60"
                              : isUnread
                                ? "bg-emerald-50/30"
                                : "bg-white"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center flex-wrap gap-1.5">
                              <span
                                className={`text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full ${badgeStyle}`}
                              >
                                {notif.badge}
                              </span>
                              {notif.isCompleted && (
                                <span className="text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-600 text-white">
                                  ✓ Selesai
                                </span>
                              )}
                            </div>
                            {isUnread && (
                              <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0"></span>
                            )}
                          </div>
                          <p
                            className={`text-xs font-bold leading-snug ${
                              notif.isCompleted
                                ? "text-stone-600"
                                : "text-stone-900"
                            }`}
                          >
                            {notif.title}
                          </p>
                          {notif.desc && (
                            <p className="text-[11px] text-stone-500 leading-relaxed line-clamp-2">
                              {notif.desc}
                            </p>
                          )}
                          {!notif.isCompleted && notif.actionLabel && (
                            <span className="inline-block text-[11px] font-bold text-emerald-700 pt-0.5">
                              {notif.actionLabel} ➔
                            </span>
                          )}
                        </div>
                      );
                    })
                  ) : (
                    <div className="p-6 text-center space-y-1">
                      <p className="text-xs font-bold text-stone-700">
                        Semua beres!
                      </p>
                      <p className="text-[11px] text-stone-400">
                        Tidak ada pengingat atau pengumuman baru saat ini.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* KARTU AKUN (DESKTOP SAJA — DI MOBILE MASUK KE DRAWER BURGER) */}
          <div
            onClick={() => setShowSettingsModal(true)}
            className="hidden md:flex items-center space-x-2.5 bg-stone-50 hover:bg-stone-100 border border-stone-200/80 rounded-full pl-1.5 pr-3 py-1 cursor-pointer transition-all shadow-2xs group"
            title="Pengaturan Akun & Logout"
          >
            <div className="w-7 h-7 rounded-full bg-[#E3F2ED] text-[#047857] font-black flex items-center justify-center text-xs overflow-hidden">
              {userAvatarSrc ? (
                <img
                  src={userAvatarSrc}
                  alt="Avatar"
                  className="w-full h-full object-cover"
                />
              ) : (
                userInitials
              )}
            </div>
            <div className="text-left">
              <h4 className="text-xs font-bold text-stone-900 group-hover:text-emerald-700 transition-colors leading-tight">
                {user.fullName}
              </h4>
              <p className="text-[9px] text-stone-500 font-medium">
                {isVip ? "Member Aktif" : "Member Gratis"}
              </p>
            </div>
            <span className="text-stone-400 text-xs font-bold group-hover:translate-x-0.5 transition-transform">
              ›
            </span>
          </div>

          {/* TOMBOL BURGER MENU BERANIMASI (MOBILE SAJA) */}
          <button
            type="button"
            onClick={() => {
              setIsNotifOpen(false);
              setIsMoreDropdownOpen(false);
              if (isMobileMenuOpen) {
                closeMobileMenu();
              } else {
                setIsMobileMenuOpen(true);
              }
            }}
            aria-label={
              isMobileMenuOpen ? "Tutup menu navigasi" : "Buka menu navigasi"
            }
            aria-expanded={isMobileMenuOpen}
            aria-controls="mobile-nav-drawer"
            className="md:hidden w-9 h-9 sm:w-10 sm:h-10 rounded-2xl bg-stone-50 hover:bg-stone-100 active:scale-95 border border-stone-200/80 flex items-center justify-center transition-all cursor-pointer"
          >
            <div className="w-4 h-3.5 relative flex flex-col justify-between">
              <span
                className={`block h-[2px] w-full rounded-full bg-stone-800 transition-all duration-300 ease-out origin-center ${
                  isMobileMenuOpen ? "translate-y-[6px] rotate-45" : ""
                }`}
              />
              <span
                className={`block h-[2px] w-full rounded-full bg-stone-800 transition-all duration-200 ease-out ${
                  isMobileMenuOpen
                    ? "opacity-0 scale-x-0"
                    : "opacity-100 scale-x-100"
                }`}
              />
              <span
                className={`block h-[2px] w-full rounded-full bg-stone-800 transition-all duration-300 ease-out origin-center ${
                  isMobileMenuOpen ? "-translate-y-[6px] -rotate-45" : ""
                }`}
              />
            </div>
          </button>
        </div>
      </header>

      {/* ==================== MOBILE GLASS SLIDE-OVER DRAWER ==================== */}
      <div
        onClick={closeMobileMenu}
        aria-hidden="true"
        className={`md:hidden fixed inset-0 z-[60] bg-stone-950/15 transition-opacity duration-300 ease-out ${
          isMobileMenuOpen
            ? "opacity-100 pointer-events-auto"
            : "opacity-0 pointer-events-none"
        }`}
      />

      <aside
        id="mobile-nav-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Menu Navigasi"
        aria-hidden={!isMobileMenuOpen}
        className={`md:hidden fixed top-0 right-0 bottom-0 z-[70] w-[82vw] max-w-[320px] bg-white/40 backdrop-blur-lg backdrop-saturate-150 border-l border-white/60 shadow-[-12px_0_40px_rgba(15,23,42,0.14)] flex flex-col font-sans-clean transition-[transform,visibility] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isMobileMenuOpen
            ? "translate-x-0 visible pointer-events-auto"
            : "translate-x-full invisible pointer-events-none"
        }`}
      >
        {/* Header Drawer */}
        <div className="px-5 py-3.5 bg-white/20 border-b border-white/50 flex items-center justify-between shrink-0">
          <div
            onClick={() => handleSelectMenu("Home")}
            className="flex items-center space-x-2.5 cursor-pointer"
          >
            <img
              src="/logo-gym.jpg"
              alt="Logo GYM"
              onError={(e) => {
                e.currentTarget.style.display = "none";
                if (e.currentTarget.nextElementSibling) {
                  e.currentTarget.nextElementSibling.style.display = "flex";
                }
              }}
              className="w-9 h-7 object-contain mix-blend-multiply contrast-110"
            />
            <div
              style={{ display: "none" }}
              className="w-7 h-7 rounded-xl bg-[#047857] text-white items-center justify-center font-black text-xs shadow-xs"
            >
              ⚡
            </div>
            <span className="text-lg font-black tracking-tight text-stone-900">
              GYM<span className="text-emerald-500">.</span>
            </span>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              closeMobileMenu();
            }}
            aria-label="Tutup menu"
            className="w-9 h-9 rounded-xl bg-white/50 hover:bg-white/80 border border-white/60 active:scale-95 text-stone-700 flex items-center justify-center transition-all duration-200 cursor-pointer group"
          >
            <svg
              className="w-4.5 h-4.5 transition-transform duration-300 group-hover:rotate-90"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.3"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
        </div>

        {/* Isi Drawer (Scrollable, tanpa keterangan & tanpa footer Keluar Akun) */}
        <div className="flex-1 overflow-y-auto glass-scroll px-4 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-5">
          {/* Kartu Profil & Pengaturan Akun */}
          <div
            style={{ animationDelay: "40ms" }}
            className={`bg-white/40 border border-white/60 rounded-2xl p-3.5 shadow-sm space-y-3 ${
              isMobileMenuOpen ? "drawer-item-in" : "opacity-0"
            }`}
          >
            <div className="flex items-center space-x-3">
              <div className="w-11 h-11 rounded-full bg-[#E3F2ED]/90 text-[#047857] font-black flex items-center justify-center text-sm overflow-hidden shrink-0 border border-emerald-200/80 shadow-xs">
                {userAvatarSrc ? (
                  <img
                    src={userAvatarSrc}
                    alt="Avatar"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  userInitials
                )}
              </div>
              <div className="min-w-0 flex-1">
                <h4 className="text-sm font-extrabold text-stone-900 truncate leading-tight">
                  {user.fullName}
                </h4>
                {user.email && (
                  <p className="text-[11px] text-stone-700 truncate mt-0.5">
                    {user.email}
                  </p>
                )}
                <span
                  className={`inline-flex items-center mt-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                    isVip
                      ? "bg-emerald-50/85 text-[#0e4d35] border-emerald-200/80"
                      : "bg-white/60 text-stone-700 border-white/70"
                  }`}
                >
                  {isVip ? "Member Aktif" : "Member Gratis"}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                closeMobileMenu();
                setShowSettingsModal(true);
              }}
              className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-white/50 hover:bg-[#E3F2ED]/80 active:scale-[0.98] border border-white/60 text-stone-900 hover:text-[#047857] text-xs font-bold transition-all cursor-pointer"
            >
              <span>Pengaturan Akun</span>
              <span className="text-sm leading-none opacity-60">›</span>
            </button>
          </div>

          {/* Kelompok Menu Utama */}
          <div className="space-y-1.5">
            <p
              style={{ animationDelay: "90ms" }}
              className={`text-[10px] font-extrabold text-stone-700/80 uppercase tracking-widest px-2 ${
                isMobileMenuOpen ? "drawer-item-in" : "opacity-0"
              }`}
            >
              Menu Utama
            </p>
            <div className="space-y-1">
              {primaryMenuItems.map((item, idx) => {
                const isActive = effectiveActiveMenu === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    style={{ animationDelay: `${115 + idx * 40}ms` }}
                    onClick={() => handleSelectMenu(item.id)}
                    className={`w-full px-3.5 py-3 rounded-2xl flex items-center justify-between transition-all duration-200 active:scale-[0.98] cursor-pointer border ${
                      isMobileMenuOpen ? "drawer-item-in" : "opacity-0"
                    } ${
                      isActive
                        ? "bg-[#E3F2ED]/70 text-[#047857] border-emerald-300/70 shadow-xs"
                        : "bg-transparent text-stone-900 border-transparent hover:bg-white/45 hover:border-white/60"
                    }`}
                  >
                    <span className="text-[13px] font-bold">{item.label}</span>
                    {isActive && (
                      <span className="text-xs font-black text-[#047857]">
                        ✓
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Kelompok Layanan & Lainnya (Hanya Judul, Tanpa Keterangan) */}
          <div className="space-y-1.5">
            <p
              style={{ animationDelay: "235ms" }}
              className={`text-[10px] font-extrabold text-stone-700/80 uppercase tracking-widest px-2 ${
                isMobileMenuOpen ? "drawer-item-in" : "opacity-0"
              }`}
            >
              Layanan &amp; Lainnya
            </p>
            <div className="space-y-1">
              {MORE_MENU_ITEMS.map((subItem, idx) => {
                const isSubActive = effectiveActiveMenu === subItem.id;
                const isSubLocked = isFreeUser && subItem.vipOnly;
                return (
                  <button
                    key={subItem.id}
                    type="button"
                    style={{ animationDelay: `${260 + idx * 35}ms` }}
                    onClick={() => handleSelectMenu(subItem.id)}
                    className={`w-full px-3.5 py-3 rounded-2xl flex items-center justify-between gap-2 text-left transition-all duration-200 active:scale-[0.98] cursor-pointer border ${
                      isMobileMenuOpen ? "drawer-item-in" : "opacity-0"
                    } ${
                      isSubLocked
                        ? "bg-transparent text-stone-500 border-transparent hover:bg-white/30"
                        : isSubActive
                          ? "bg-[#E3F2ED]/70 text-[#047857] border-emerald-300/70 shadow-xs"
                          : "bg-transparent text-stone-900 border-transparent hover:bg-white/45 hover:border-white/60"
                    }`}
                  >
                    <span className="text-[13px] font-bold truncate">
                      {subItem.label}
                    </span>

                    {isSubLocked ? (
                      <span className="inline-flex items-center text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-50/90 text-amber-700 border border-amber-200/80 shrink-0">
                        VIP
                      </span>
                    ) : isSubActive ? (
                      <span className="text-xs font-black text-[#047857] shrink-0">
                        ✓
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </aside>

      {/* ==================== KONTEN UTAMA DASHBOARD ==================== */}
      <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-24 sm:pb-24 md:pb-8 max-w-7xl mx-auto w-full font-sans-clean space-y-5">
        {membershipLockBanner && isCurrentMenuLocked && (
          <div className="bg-amber-50 border border-amber-300 text-amber-900 rounded-2xl px-4 py-3.5 text-xs font-bold flex items-center justify-between gap-3 shadow-2xs">
            <span>{membershipLockBanner}</span>
            <button
              type="button"
              onClick={() => setMembershipLockBanner("")}
              className="text-xs font-black opacity-60 hover:opacity-100 cursor-pointer shrink-0"
            >
              ✕
            </button>
          </div>
        )}

        {renderMiddleContent()}
      </main>

      {/* ==================== WIDGET CHATBOT MELAYANG GLOBAL (N8N - KHUSUS VIP) ==================== */}
      <div className="fixed bottom-5 right-4 sm:bottom-6 sm:right-6 z-50 font-sans-clean">
        {!isChatOpen && (
          <button
            onClick={() => {
              if (isFreeUser) {
                handleRestrictedClick();
                return;
              }
              setIsChatOpen(true);
            }}
            className="w-14 h-14 rounded-full bg-white hover:bg-emerald-50 border border-emerald-900/10 shadow-lg flex items-center justify-center p-2 overflow-hidden transition-all duration-300 hover:scale-105 cursor-pointer"
            title={
              isFreeUser
                ? "GYM AI Coach (Khusus Member VIP)"
                : "Tanya GYM AI Coach"
            }
          >
            <div className="w-10 h-10 bg-white rounded-full p-1 shadow-sm flex items-center justify-center">
              <img
                src="/logo-gym.jpg"
                alt="GYM AI Coach"
                onError={(e) => {
                  e.currentTarget.style.display = "none";
                  if (e.currentTarget.nextElementSibling) {
                    e.currentTarget.nextElementSibling.style.display = "flex";
                  }
                }}
                className="w-full h-full object-contain opacity-100"
              />
              <span
                style={{ display: "none" }}
                className="font-black text-xs tracking-tight text-stone-900 items-center justify-center"
              >
                GYM<span className="text-emerald-500">.</span>
              </span>
            </div>
          </button>
        )}

        {isChatOpen && !isFreeUser && (
          <div className="w-[calc(100vw-2rem)] sm:w-96 max-w-sm bg-white/55 backdrop-blur-xl border border-white/80 shadow-[0_20px_50px_rgba(16,42,32,0.18)] rounded-3xl overflow-hidden flex flex-col h-[min(480px,calc(100vh-6.5rem))] sm:h-[480px] animate-in slide-in-from-bottom-5 duration-200">
            <div className="bg-[#3A6353] border-b border-white/25 text-white p-4 flex items-center justify-between">
              <div className="flex items-center space-x-2.5">
                <div className="w-10 h-10 bg-white rounded-full p-1 shadow-sm flex items-center justify-center">
                  <img
                    src="/logo-gym.jpg"
                    alt="Logo GYM"
                    onError={(e) => {
                      e.currentTarget.style.display = "none";
                      if (e.currentTarget.nextElementSibling) {
                        e.currentTarget.nextElementSibling.style.display =
                          "flex";
                      }
                    }}
                    className="w-full h-full object-contain opacity-100"
                  />
                  <span
                    style={{ display: "none" }}
                    className="font-black text-[10px] tracking-tight text-stone-900 items-center justify-center"
                  >
                    GYM<span className="text-emerald-500">.</span>
                  </span>
                </div>
                <div>
                  <h4 className="text-xs text-white font-bold tracking-wide">
                    GYM AI COACH
                  </h4>
                  <p className="text-[10px] text-emerald-50 font-medium opacity-100">
                    Online • Siap membantu
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsChatOpen(false)}
                className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-xs font-bold transition-colors cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 p-4 overflow-y-auto glass-scroll space-y-3 bg-transparent text-xs">
              {chatMessages.map((msg, index) => (
                <div
                  key={index}
                  className={`flex ${
                    msg.sender === "user" ? "justify-end" : "justify-start"
                  }`}
                >
                  <div
                    className={`max-w-[85%] p-3 rounded-2xl break-words ${
                      msg.sender === "user"
                        ? "bg-[#3A6353] text-white font-medium shadow-sm rounded-br-none"
                        : "bg-white/95 border border-stone-200/80 shadow-sm text-slate-900 rounded-bl-none font-medium"
                    }`}
                  >
                    <FormatGlobalChatMessage text={msg.text} />
                  </div>
                </div>
              ))}

              {isChatLoading && (
                <div className="flex justify-start">
                  <div className="bg-white border border-stone-200 text-stone-400 p-2.5 rounded-2xl text-xs animate-pulse">
                    AI sedang mengetik...
                  </div>
                </div>
              )}
              <div ref={globalChatEndRef} />
            </div>

            <form
              onSubmit={handleSendGlobalChatMessage}
              className="p-3 bg-white/95 border-t border-stone-200/70 flex gap-2"
            >
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Tanyakan jadwal gym, gerakan..."
                className="flex-1 bg-white/80 backdrop-blur-sm border border-white/80 rounded-xl px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#4E7A69]/50 font-medium"
              />
              <button
                type="submit"
                disabled={isChatLoading || !chatInput.trim()}
                className="bg-[#3A6353] hover:bg-[#2E5043] text-white font-extrabold text-xs px-3.5 py-2 rounded-xl transition-all disabled:opacity-50 cursor-pointer"
              >
                ➔
              </button>
            </form>
          </div>
        )}
      </div>

      <UpgradeModal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        onUpgrade={() => {
          setShowModal(false);
          setActiveMenu("Membership");
        }}
      />

      <SettingsModal
        isOpen={showSettingsModal}
        onClose={() => setShowSettingsModal(false)}
        userName={user.fullName}
        isVip={isVip}
        onLogout={handleLogout}
        onUpdateUser={(updatedData) =>
          setUser((prev) => ({ ...prev, ...updatedData }))
        }
      />
    </div>
  );
}
