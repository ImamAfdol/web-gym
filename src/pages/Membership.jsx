import React, {
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from "react";
import { supabase } from "../lib/supabaseClient";
import { jsPDF } from "jspdf";

// Pastikan nama file di folder public/ adalah huruf kecil semua: public/logo-gym.jpg
const GYM_LOGO_JPG = "/logo-gym.jpg";
const GRACE_PERIOD_MS = 30 * 24 * 60 * 60 * 1000; // 30 hari masa tenggang
const GYM_CLOSING_HOUR = 23; // Gym tutup pukul 23.00 WIB
const MAX_DAILY_STACK_DAYS = 7; // Batas maksimal penumpukan paket harian
const WIB_TZ = "Asia/Jakarta";

const MEMBERSHIP_PLANS = [
  {
    id: "daily",
    name: "Harian (Visit)",
    price: 30000,
    priceLabel: "Rp 30.000",
    period: "/hari",
    badge: null,
    highlighted: false,
    description:
      "Cocok untuk tamu atau latihan insidental tanpa komitmen bulanan.",
    registrationFee: 0,
    monthlyFee: 30000,
    durationDays: 1,
    buttonText: "Pilih paket harian",
    features: [
      "Akses penuh seluruh alat gym 1 hari (s.d. 00:00 WIB)",
      "Tanpa biaya pendaftaran",
      "Katalog alat & panduan latihan",
      "Absensi QR & riwayat hadir harian",
    ],
  },
  {
    id: "renewal",
    name: "Member Lama",
    price: 200000,
    priceLabel: "Rp 200.000",
    period: "/bln",
    badge: "PERPANJANGAN",
    highlighted: false,
    description:
      "Khusus perpanjangan bulanan bagi member yang sudah terdaftar.",
    registrationFee: 0,
    monthlyFee: 200000,
    durationDays: 30,
    buttonText: "Perpanjang bulanan",
    features: [
      "Bebas biaya pendaftaran (hemat Rp 50rb)",
      "Akses gym sepuasnya selama 30 hari",
      "Pelatih AI & rencana makan personal",
      "Statistik progres lengkap",
    ],
  },
  {
    id: "new_member",
    name: "Member Baru",
    price: 250000,
    priceLabel: "Rp 250.000",
    period: "/bln",
    badge: "INCLUDE PENDAFTARAN",
    highlighted: true,
    description:
      "Sudah termasuk biaya registrasi awal Rp 50.000 + iuran bulan ke-1.",
    registrationFee: 50000,
    monthlyFee: 200000,
    durationDays: 30,
    buttonText: "Daftar member baru",
    features: [
      "Include biaya pendaftaran & aktivasi kartu QR",
      "Akses gym penuh 30 hari pertama",
      "Semua fitur VIP (Pelatih AI & Nutrisi)",
      "Bulan berikutnya cukup bayar Rp 200rb/bln",
    ],
  },
];

const PAID_STATUSES = [
  "verified",
  "settlement",
  "capture",
  "paid",
  "success",
  "active",
];

const FAILED_STATUSES = ["rejected", "cancel", "deny", "expire", "failure"];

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

const isCashPayment = (tx) =>
  String(tx?.payment_type || "").toLowerCase() === "cash" ||
  String(tx?.payment_method || "")
    .toLowerCase()
    .includes("cash");

const formatPaymentMethodLabel = (tx) => {
  const rawType = String(tx?.payment_type || "").toLowerCase();
  const rawMethod = String(tx?.payment_method || "");
  if (isCashPayment(tx)) {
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

const getStatusMeta = (tx) => {
  const statusLower = String(tx?.status || "")
    .toLowerCase()
    .trim();
  const isCash = isCashPayment(tx);

  if (PAID_STATUSES.includes(statusLower)) {
    return {
      kind: "paid",
      badgeText: "LUNAS",
      badgeClass: "bg-emerald-100 text-[#0e4d35]",
      receiptText: "PEMBAYARAN LUNAS (TERVERIFIKASI)",
      receiptClass: "bg-emerald-50 border-emerald-200 text-[#0e4d35]",
      expiryLabel: "Berlaku Hingga",
    };
  }

  if (FAILED_STATUSES.includes(statusLower)) {
    const label =
      statusLower === "expire"
        ? "KEDALUWARSA"
        : statusLower === "deny" || statusLower === "failure"
          ? "GAGAL"
          : "DIBATALKAN";
    return {
      kind: "failed",
      badgeText: label,
      badgeClass: "bg-red-100 text-red-700",
      receiptText: `TRANSAKSI ${label}`,
      receiptClass: "bg-red-50 border-red-200 text-red-800",
      expiryLabel: null,
    };
  }

  if (isCash) {
    return {
      kind: "pending_cash",
      badgeText: "MENUNGGU BAYAR DI KASIR",
      badgeClass: "bg-amber-100 text-amber-800",
      receiptText: "MENUNGGU PEMBAYARAN TUNAI DI KASIR",
      receiptClass: "bg-amber-50 border-amber-200 text-amber-900",
      expiryLabel: "Estimasi Berlaku",
    };
  }

  return {
    kind: "pending_online",
    badgeText: "MENUNGGU BAYAR ONLINE",
    badgeClass: "bg-sky-100 text-sky-800",
    receiptText: "MENUNGGU KONFIRMASI PEMBAYARAN ONLINE",
    receiptClass: "bg-sky-50 border-sky-200 text-sky-900",
    expiryLabel: "Estimasi Berlaku",
  };
};

const getWibDateParts = (dateInput = new Date()) => {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: WIB_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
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
    minute: map.minute ?? 0,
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

const getWibDaysAhead = (isoString) => {
  if (!isoString) return 0;
  const expiryMs = new Date(isoString).getTime();
  if (Number.isNaN(expiryMs)) return 0;
  const todayMidnightMs = getWibMidnightUtcMs(new Date(), 0);
  return Math.max(
    0,
    Math.round((expiryMs - todayMidnightMs) / (24 * 60 * 60 * 1000)),
  );
};

// Belum aktif & beli >= 23.00 WIB -> 2 hari (habis 00.00 WIB besok malam).
// Sebelum 23.00 WIB atau sudah aktif/menumpuk -> selalu +1 hari.
const getEffectiveDurationDays = (plan, currentExpiryIso = null) => {
  if (!plan) return 1;
  if (plan.id === "daily") {
    const isCurrentlyActive =
      Boolean(currentExpiryIso) &&
      new Date(currentExpiryIso).getTime() > Date.now();
    const wib = getWibDateParts(new Date());
    const currentHour = wib ? wib.hour : new Date().getHours();
    return !isCurrentlyActive && currentHour >= GYM_CLOSING_HOUR ? 2 : 1;
  }
  return plan.durationDays || 30;
};

// Estimasi batas kedaluwarsa pukul 00:00 WIB (hitungan akhir tetap dilakukan trigger DB)
const getMidnightExpiryIso = (daysToAdd = 1, currentExpiryIso = null) => {
  const now = new Date();
  const baseDate =
    currentExpiryIso && new Date(currentExpiryIso).getTime() > now.getTime()
      ? new Date(currentExpiryIso)
      : now;

  return new Date(getWibMidnightUtcMs(baseDate, daysToAdd)).toISOString();
};

const formatExpiryIndo = (isoString) => {
  if (!isoString) return "-";
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return "-";
  const datePart = d.toLocaleDateString("id-ID", {
    timeZone: WIB_TZ,
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  return `00:00 WIB (${datePart})`;
};

const formatTxDateIndo = (isoString) => {
  if (!isoString) return "-";
  const d = new Date(isoString);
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

// Untuk paket harian yang dibeli >= 23.00 WIB, hitung hari mulai besok 00:00 WIB
const getRemainingDays = (isoString, { isDaily = false } = {}) => {
  if (!isoString) return 0;
  const expiryMs = new Date(isoString).getTime();
  const now = new Date();
  const diffMs = expiryMs - now.getTime();
  if (Number.isNaN(diffMs) || diffMs <= 0) return 0;

  if (isDaily) {
    const wib = getWibDateParts(now);
    if (wib && wib.hour >= GYM_CLOSING_HOUR) {
      const tomorrowMidnightMs = getWibMidnightUtcMs(now, 1);
      if (expiryMs > tomorrowMidnightMs) {
        return Math.max(
          1,
          Math.round((expiryMs - tomorrowMidnightMs) / (24 * 60 * 60 * 1000)),
        );
      }
    }
  }

  return Math.max(1, Math.ceil(diffMs / (24 * 60 * 60 * 1000)));
};

const resolvePlanIdFromName = (planName) => {
  const lower = String(planName || "").toLowerCase();
  if (lower.includes("member lama")) return "renewal";
  if (lower.includes("member baru")) return "new_member";
  if (lower.includes("harian")) return "daily";
  return "new_member";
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

const parseFunctionError = async (invokeError) => {
  let detailedMessage = invokeError?.message || "Gagal menghubungi server.";
  try {
    if (invokeError?.context) {
      const rawText = await invokeError.context.text();
      try {
        const parsedErr = JSON.parse(rawText);
        detailedMessage =
          parsedErr?.error || parsedErr?.message || detailedMessage;
      } catch {
        if (rawText) detailedMessage = rawText;
      }
    }
  } catch {
    // Abaikan jika gagal membaca detail respons
  }
  return detailedMessage;
};

export default function Membership({
  userId = "",
  isVip = false,
  isSuspended = false,
  setIsVip,
  accountKey = "guest",
  onActivated,
}) {
  const membershipStorageKey = `gym_membership_${accountKey}`;
  const vipStorageKey = `gym_vip_${accountKey}`;
  const historyStorageKey = `gym_payment_history_${accountKey}`;

  const [authUserId, setAuthUserId] = useState(userId || null);
  const [memberFullName, setMemberFullName] = useState("");
  const [memberEmail, setMemberEmail] = useState("");
  const [membershipInfo, setMembershipInfo] = useState(null);
  const [accountSuspended, setAccountSuspended] = useState(
    Boolean(isSuspended),
  );
  const [suspendedReasonText, setSuspendedReasonText] = useState("");
  const [paymentHistory, setPaymentHistory] = useState(() => {
    try {
      const cached = localStorage.getItem(historyStorageKey);
      const parsed = cached ? JSON.parse(cached) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [isReturningMember, setIsReturningMember] = useState(false);
  const [hasPurchasedRenewal, setHasPurchasedRenewal] = useState(false);

  const [selectedPlan, setSelectedPlan] = useState(null);
  const [paymentChannel, setPaymentChannel] = useState("midtrans"); // "midtrans" | "cash"
  const [invoiceCode, setInvoiceCode] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [isRefreshingStatus, setIsRefreshingStatus] = useState(false);
  const [refreshFeedback, setRefreshFeedback] = useState("");
  const [showTermsModal, setShowTermsModal] = useState(false);
  const [activeReceipt, setActiveReceipt] = useState(null);
  const [logoLoadError, setLogoLoadError] = useState(false);

  // State Pop-Up Notifikasi Berhasil Membeli / Pesanan Cash
  const [purchasePopup, setPurchasePopup] = useState(null);

  const [paymentSuccessBanner, setPaymentSuccessBanner] = useState(null);
  const [paymentErrorBanner, setPaymentErrorBanner] = useState(null);
  const pendingCashBannerOrderIdRef = useRef(null);
  const syncSeqRef = useRef(0);
  const refreshTimerRef = useRef(null);
  const isVipRef = useRef(isVip);

  useEffect(() => {
    isVipRef.current = isVip;
  }, [isVip]);

  useEffect(() => {
    setAuthUserId(userId || null);
  }, [userId]);

  useEffect(() => {
    setAccountSuspended(Boolean(isSuspended));
  }, [isSuspended]);

  useEffect(() => {
    return () => {
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
    };
  }, []);

  useEffect(() => {
    pendingCashBannerOrderIdRef.current = null;
    setMemberFullName("");
    setMemberEmail("");
    setMembershipInfo(null);
    setIsReturningMember(false);
    setHasPurchasedRenewal(false);
    setSuspendedReasonText("");
    setSelectedPlan(null);
    setPaymentChannel("midtrans");
    setActiveReceipt(null);
    setPurchasePopup(null);
    setPaymentSuccessBanner(null);
    setPaymentErrorBanner(null);
    setRefreshFeedback("");
    setShowTermsModal(false);
    try {
      const cached = localStorage.getItem(historyStorageKey);
      const parsed = cached ? JSON.parse(cached) : [];
      setPaymentHistory(Array.isArray(parsed) ? parsed : []);
    } catch {
      setPaymentHistory([]);
    }
  }, [historyStorageKey, userId]);

  // Validasi real-time pembekuan akun sebelum memulai transaksi
  const verifyNotSuspendedBeforeTransaction = useCallback(
    async (uidToCheck) => {
      if (accountSuspended || isSuspended) {
        const msg =
          suspendedReasonText ||
          "Akun Anda sedang dibekukan oleh admin gym. Transaksi membership dinonaktifkan.";
        setSelectedPlan(null);
        setPaymentErrorBanner(msg);
        return false;
      }

      const targetUid = uidToCheck || authUserId || userId;
      if (!targetUid) return true;

      try {
        const { data: prof } = await supabase
          .from("profiles")
          .select("is_suspended, suspended_reason, suspended_at")
          .eq("id", targetUid)
          .maybeSingle();

        if (prof?.is_suspended) {
          const msg =
            prof.suspended_reason ||
            "Akun Anda telah dibekukan oleh admin gym. Transaksi tidak dapat diproses.";
          setAccountSuspended(true);
          setSuspendedReasonText(msg);
          setSelectedPlan(null);
          setPaymentErrorBanner(msg);
          window.dispatchEvent(
            new CustomEvent("gym_account_suspended", {
              detail: {
                reason: msg,
                suspendedAt: prof.suspended_at || new Date().toISOString(),
              },
            }),
          );
          return false;
        }
      } catch {
        // Abaikan jika gagal mengecek jaringan, lanjutkan proses
      }
      return true;
    },
    [accountSuspended, isSuspended, suspendedReasonText, authUserId, userId],
  );

  // Sinkronkan status VIP & riwayat transaksi — profiles adalah satu-satunya sumber kebenaran VIP
  const syncMembershipState = useCallback(
    async (manualTrigger = false) => {
      const seq = ++syncSeqRef.current;
      if (manualTrigger) {
        setIsRefreshingStatus(true);
        setRefreshFeedback("");
      }

      let validLocal = null;
      try {
        const saved = localStorage.getItem(membershipStorageKey);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed?.expiresAt && new Date(parsed.expiresAt) > new Date()) {
            validLocal = parsed;
          } else {
            localStorage.removeItem(membershipStorageKey);
          }
        }
      } catch {
        localStorage.removeItem(membershipStorageKey);
      }

      try {
        const {
          data: { user: sessionUser },
        } = await supabase.auth.getUser();

        if (seq !== syncSeqRef.current) return;

        const sessionUid = sessionUser?.id || null;
        const sessionEmail = sessionUser?.email || "";
        if (sessionUid) {
          setAuthUserId((prev) => (prev === sessionUid ? prev : sessionUid));
        }
        if (sessionEmail) {
          setMemberEmail(sessionEmail);
        }

        const primaryUid = sessionUid || userId || null;

        if (primaryUid) {
          let [profileRes, paymentHistoryRes] = await Promise.all([
            supabase
              .from("profiles")
              .select("*")
              .eq("id", primaryUid)
              .maybeSingle(),
            supabase
              .from("gym_payments")
              .select("*")
              .eq("user_id", primaryUid)
              .order("created_at", { ascending: false })
              .limit(50),
          ]);

          if (seq !== syncSeqRef.current) return;

          let allTxList =
            !paymentHistoryRes?.error && Array.isArray(paymentHistoryRes?.data)
              ? paymentHistoryRes.data
              : [];

          // Saat user klik "Segarkan Status", cek otomatis maksimal 3 transaksi Midtrans pending ke server
          let verifiedFromRefresh = false;
          let failedFromRefresh = false;
          if (manualTrigger && allTxList.length > 0) {
            const pendingMidtransList = allTxList
              .filter(
                (tx) =>
                  String(tx.status || "").toLowerCase() === "pending" &&
                  !isCashPayment(tx) &&
                  tx.order_id,
              )
              .slice(0, 3);

            if (pendingMidtransList.length > 0) {
              for (const pendingTx of pendingMidtransList) {
                try {
                  const { data: verifyRes } = await supabase.functions.invoke(
                    "verify-midtrans-payment",
                    { body: { order_id: pendingTx.order_id } },
                  );
                  if (verifyRes?.verified) {
                    verifiedFromRefresh = true;
                  } else if (
                    FAILED_STATUSES.includes(
                      String(verifyRes?.status || "").toLowerCase(),
                    )
                  ) {
                    failedFromRefresh = true;
                  }
                } catch {
                  // Abaikan kegagalan per-item saat penyegaran manual
                }
              }

              [profileRes, paymentHistoryRes] = await Promise.all([
                supabase
                  .from("profiles")
                  .select("*")
                  .eq("id", primaryUid)
                  .maybeSingle(),
                supabase
                  .from("gym_payments")
                  .select("*")
                  .eq("user_id", primaryUid)
                  .order("created_at", { ascending: false })
                  .limit(50),
              ]);

              if (seq !== syncSeqRef.current) return;

              allTxList =
                !paymentHistoryRes?.error &&
                Array.isArray(paymentHistoryRes?.data)
                  ? paymentHistoryRes.data
                  : allTxList;
            }
          }

          if (seq !== syncSeqRef.current) return;

          const profile = profileRes?.data;
          if (profile?.full_name) {
            setMemberFullName(profile.full_name);
          }

          if (profile?.is_suspended) {
            const msg =
              profile.suspended_reason ||
              "Akun Anda sedang dibekukan oleh admin gym.";
            setAccountSuspended(true);
            setSuspendedReasonText(msg);
            setSelectedPlan(null);
            window.dispatchEvent(
              new CustomEvent("gym_account_suspended", {
                detail: {
                  reason: msg,
                  suspendedAt: profile.suspended_at || null,
                },
              }),
            );
            return;
          } else if (profile) {
            setAccountSuspended(false);
            setSuspendedReasonText("");
          }

          if (!paymentHistoryRes?.error && Array.isArray(allTxList)) {
            setPaymentHistory(allTxList);
            try {
              localStorage.setItem(
                historyStorageKey,
                JSON.stringify(allTxList),
              );
            } catch {
              // Abaikan jika storage penuh
            }

            // Perbarui/tutup otomatis banner pesanan Cash jika admin sudah memprosesnya
            const trackedOrderId = pendingCashBannerOrderIdRef.current;
            if (trackedOrderId && allTxList.length > 0) {
              const trackedTx = allTxList.find(
                (t) => t.order_id === trackedOrderId,
              );
              if (trackedTx) {
                const trackedStatus = String(trackedTx.status || "")
                  .toLowerCase()
                  .trim();
                if (PAID_STATUSES.includes(trackedStatus)) {
                  pendingCashBannerOrderIdRef.current = null;
                  setPaymentSuccessBanner(
                    `Pembayaran tunai (${trackedOrderId}) telah diverifikasi kasir! Akun aktif sebagai Member VIP${
                      trackedTx.vip_until
                        ? ` hingga ${formatExpiryIndo(trackedTx.vip_until)}`
                        : ""
                    }.`,
                  );
                } else if (FAILED_STATUSES.includes(trackedStatus)) {
                  pendingCashBannerOrderIdRef.current = null;
                  setPaymentSuccessBanner(null);
                  setPaymentErrorBanner(
                    `Pesanan tunai (${trackedOrderId}) telah dibatalkan oleh kasir/admin.`,
                  );
                }
              }
            }
          }

          if (manualTrigger) {
            const hasPendingCash = allTxList.some(
              (t) =>
                String(t.status || "").toLowerCase() === "pending" &&
                isCashPayment(t),
            );
            setRefreshFeedback(
              verifiedFromRefresh
                ? "Pembayaran online terverifikasi! Masa aktif VIP diperbarui."
                : failedFromRefresh
                  ? "Status diperbarui · Ada transaksi online yang dibatalkan/kedaluwarsa"
                  : hasPendingCash
                    ? "Status diperbarui · Masih menunggu persetujuan kasir/admin"
                    : "Status keanggotaan & struk sudah terbaru",
            );
            if (verifiedFromRefresh) {
              window.dispatchEvent(
                new CustomEvent("gym_membership_updated", {
                  detail: { source: "membership" },
                }),
              );
            }
            if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
            refreshTimerRef.current = setTimeout(
              () => setRefreshFeedback(""),
              4500,
            );
          }

          if (profileRes?.error || !profile) {
            return;
          }

          const paidList = allTxList.filter((tx) =>
            PAID_STATUSES.includes(
              String(tx.status || "")
                .toLowerCase()
                .trim(),
            ),
          );

          const latestAnyTx = paidList[0] || null;
          const latestMonthlyIndex = paidList.findIndex((tx) =>
            isMonthlyPlanName(tx.plan_name, tx.duration_days),
          );
          const latestMonthlyTx =
            latestMonthlyIndex >= 0 ? paidList[latestMonthlyIndex] : null;
          const hasDailyAfterLatestMonthly =
            latestMonthlyIndex > 0 &&
            paidList
              .slice(0, latestMonthlyIndex)
              .some((tx) => isDailyPlanName(tx.plan_name));

          // Sumber kebenaran tunggal masa aktif: tabel profiles
          const isProfileActive =
            Boolean(profile.is_vip) &&
            (!profile.vip_until || new Date(profile.vip_until) > new Date());
          const validUntil = isProfileActive ? profile.vip_until || null : null;

          // Evaluasi kelayakan Member Lama (Harian TIDAK pernah dihitung sebagai Member Baru/Lama)
          let referenceExpiry = null;
          if (latestMonthlyTx) {
            const monthlyTxExpiry = resolvePaymentExpiryIso(latestMonthlyTx);
            if (!hasDailyAfterLatestMonthly && validUntil) {
              const txMs = monthlyTxExpiry
                ? new Date(monthlyTxExpiry).getTime()
                : 0;
              const profMs = new Date(validUntil).getTime();
              referenceExpiry = profMs > txMs ? validUntil : monthlyTxExpiry;
            } else {
              referenceExpiry = monthlyTxExpiry;
            }
          } else if (profile?.is_registered_member) {
            referenceExpiry = profile.vip_until || null;
          }

          const legacyManualMonthly =
            paidList.length === 0 &&
            isProfileActive &&
            validUntil &&
            getRemainingDays(validUntil) > 2;

          let eligibleForRenewal = false;
          if (latestMonthlyTx || profile?.is_registered_member) {
            eligibleForRenewal = referenceExpiry
              ? Date.now() <=
                new Date(referenceExpiry).getTime() + GRACE_PERIOD_MS
              : true;
          } else if (legacyManualMonthly) {
            eligibleForRenewal = true;
          }

          const latestMonthlyPlanId = latestMonthlyTx
            ? resolvePlanIdFromName(latestMonthlyTx.plan_name)
            : null;
          const hasActiveCycleRenewal =
            eligibleForRenewal && latestMonthlyPlanId === "renewal";

          setIsReturningMember(eligibleForRenewal);
          setHasPurchasedRenewal(hasActiveCycleRenewal);

          if (isProfileActive) {
            const resolvedPlanId = latestAnyTx?.plan_name
              ? resolvePlanIdFromName(latestAnyTx.plan_name)
              : validLocal?.planId ||
                (eligibleForRenewal ? "new_member" : "daily");

            const isDailyOnlyActive =
              !eligibleForRenewal &&
              (resolvedPlanId === "daily" || !latestMonthlyTx);

            const effectivePlanId = eligibleForRenewal
              ? hasActiveCycleRenewal
                ? "renewal"
                : "new_member"
              : isDailyOnlyActive
                ? "daily"
                : resolvedPlanId;

            const effectivePlanName =
              effectivePlanId === "renewal"
                ? "Member Lama"
                : effectivePlanId === "daily"
                  ? "Member Harian"
                  : "Member Baru";

            const syncedData = {
              planId: effectivePlanId,
              planName: effectivePlanName,
              expiresAt: validUntil,
              isVipActive: true,
            };
            setMembershipInfo(syncedData);
            localStorage.setItem(
              membershipStorageKey,
              JSON.stringify(syncedData),
            );
            localStorage.setItem(vipStorageKey, "true");
            if (!isVipRef.current && typeof setIsVip === "function") {
              setIsVip(true);
            }
            return;
          } else {
            localStorage.removeItem(membershipStorageKey);
            localStorage.setItem(vipStorageKey, "false");
            setMembershipInfo(null);
            if (isVipRef.current && typeof setIsVip === "function") {
              setIsVip(false);
            }
            return;
          }
        }
      } catch (err) {
        console.error("Info sinkronisasi membership:", err);
      } finally {
        if (manualTrigger && seq === syncSeqRef.current) {
          setIsRefreshingStatus(false);
        }
      }
    },
    [userId, membershipStorageKey, vipStorageKey, historyStorageKey, setIsVip],
  );

  useEffect(() => {
    syncMembershipState(false);

    const handleMembershipUpdated = (event) => {
      if (event?.detail?.source === "membership") return;
      syncMembershipState(false);
    };
    window.addEventListener("gym_membership_updated", handleMembershipUpdated);

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") {
        syncSeqRef.current += 1;
        setAuthUserId(null);
        setMemberFullName("");
        setMemberEmail("");
        setMembershipInfo(null);
        setIsReturningMember(false);
        setHasPurchasedRenewal(false);
        setPaymentHistory([]);
        setSelectedPlan(null);
        setActiveReceipt(null);
        setPurchasePopup(null);
        setPaymentSuccessBanner(null);
        setPaymentErrorBanner(null);
        pendingCashBannerOrderIdRef.current = null;
        return;
      }
      if (event !== "TOKEN_REFRESHED" && session?.user?.id) {
        setAuthUserId((prev) =>
          prev === session.user.id ? prev : session.user.id,
        );
        syncMembershipState(false);
      }
    });

    return () => {
      window.removeEventListener(
        "gym_membership_updated",
        handleMembershipUpdated,
      );
      subscription?.unsubscribe();
    };
  }, [syncMembershipState]);

  // Hanya member bulanan dalam masa aktif atau masa tenggang 30 hari yang dianggap terdaftar
  const isRegisteredMonthlyMember = isReturningMember;

  const hasActiveDailyPlan = useMemo(
    () =>
      Boolean(isVip) &&
      !isRegisteredMonthlyMember &&
      membershipInfo?.planId === "daily",
    [isVip, isRegisteredMonthlyMember, membershipInfo],
  );

  const hasActiveMonthlyPlan = useMemo(
    () => Boolean(isVip) && isRegisteredMonthlyMember,
    [isVip, isRegisteredMonthlyMember],
  );

  const remainingDays = useMemo(
    () =>
      isVip && membershipInfo?.expiresAt
        ? getRemainingDays(membershipInfo.expiresAt, {
            isDaily: hasActiveDailyPlan,
          })
        : 0,
    [isVip, membershipInfo, hasActiveDailyPlan],
  );

  const accountStatusLabel = useMemo(() => {
    if (accountSuspended) return "AKUN DIBEKUKAN";
    if (hasActiveDailyPlan) return "MEMBER HARIAN";
    if (isRegisteredMonthlyMember) {
      return hasPurchasedRenewal ? "MEMBER LAMA" : "MEMBER BARU";
    }
    return "BELUM TERDAFTAR";
  }, [
    accountSuspended,
    hasActiveDailyPlan,
    isRegisteredMonthlyMember,
    hasPurchasedRenewal,
  ]);

  const activeDisplayPlanName = useMemo(() => {
    if (!membershipInfo) return "";
    if (hasActiveDailyPlan) return "Member Harian";
    if (hasPurchasedRenewal) return "Member Lama";
    return membershipInfo.planName;
  }, [membershipInfo, hasActiveDailyPlan, hasPurchasedRenewal]);

  const formatRupiah = (amount) =>
    new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      maximumFractionDigits: 0,
    }).format(amount);

  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);

  const loadImageData = (src, { opacity = 1, rotateDeg = 0 } = {}) =>
    new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        try {
          const baseSize = Math.max(img.naturalWidth, img.naturalHeight, 240);
          const canvasSize =
            rotateDeg !== 0 ? Math.ceil(baseSize * 1.45) : baseSize;
          const canvas = document.createElement("canvas");
          canvas.width = canvasSize;
          canvas.height = canvasSize;
          const ctx = canvas.getContext("2d");
          ctx.clearRect(0, 0, canvasSize, canvasSize);
          ctx.globalAlpha = opacity;
          ctx.translate(canvasSize / 2, canvasSize / 2);
          if (rotateDeg !== 0) {
            ctx.rotate((rotateDeg * Math.PI) / 180);
          }
          const scale = Math.min(
            baseSize / img.naturalWidth,
            baseSize / img.naturalHeight,
          );
          const drawW = img.naturalWidth * scale;
          const drawH = img.naturalHeight * scale;
          ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
          resolve(canvas.toDataURL("image/png"));
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = src;
    });

  const handleDownloadReceiptPdf = async (receipt) => {
    if (!receipt || isDownloadingPdf) return;
    setIsDownloadingPdf(true);

    try {
      const [headerLogo, watermarkLogo] = await Promise.all([
        loadImageData(GYM_LOGO_JPG, { opacity: 1, rotateDeg: 0 }),
        loadImageData(GYM_LOGO_JPG, { opacity: 0.18, rotateDeg: -12 }),
      ]);

      const pageW = 105; // Lebar ukuran A6 (mm)
      const pageH = 152;
      const padX = 8;
      const contentW = pageW - padX * 2;
      const rightX = pageW - padX;

      const doc = new jsPDF({
        orientation: "portrait",
        unit: "mm",
        format: [pageW, pageH],
      });

      doc.setFillColor(255, 255, 255);
      doc.rect(0, 0, pageW, pageH, "F");

      const statusMeta = getStatusMeta(receipt);

      const detailRows = [
        {
          label: "No. Invoice",
          value: String(receipt.order_id || "-"),
          font: "courier",
          size: 7.5,
          color: [28, 25, 23],
        },
        {
          label: "Waktu Transaksi",
          value: formatTxDateIndo(receipt.created_at),
          font: "helvetica",
          size: 8.5,
          color: [41, 37, 36],
        },
        {
          label: "Nama Member",
          value: String(receipt.member_name || memberFullName || "Member Gym"),
          font: "helvetica",
          size: 8.5,
          color: [28, 25, 23],
        },
        {
          label: "Paket Dipilih",
          value: String(receipt.plan_name || "Membership VIP"),
          font: "helvetica",
          size: 8.5,
          color: [28, 25, 23],
        },
        {
          label: "Metode Bayar",
          value: formatPaymentMethodLabel(receipt),
          font: "helvetica",
          size: 8.5,
          color: [41, 37, 36],
        },
      ];

      if (receipt.vip_until && statusMeta.expiryLabel) {
        detailRows.push({
          label: statusMeta.expiryLabel,
          value: formatExpiryIndo(receipt.vip_until),
          font: "helvetica",
          size: 8.5,
          color: [14, 77, 53],
        });
      }

      let cursorY = 53;
      const measuredRows = detailRows.map((row) => {
        doc.setFont(row.font, "bold");
        doc.setFontSize(row.size);
        const lines = doc.splitTextToSize(row.value, 54);
        const y = cursorY;
        cursorY += Math.max(8, lines.length * 4 + 3.5);
        return { ...row, lines, y };
      });

      const bottomDividerY = cursorY + 2;

      if (watermarkLogo) {
        doc.addImage(watermarkLogo, "PNG", 57, bottomDividerY - 19, 39, 39);
      }

      if (headerLogo) {
        doc.addImage(headerLogo, "PNG", padX, 8.5, 14, 14);
      } else {
        doc.setFillColor(14, 77, 53);
        doc.roundedRect(padX, 9.5, 12, 12, 2.5, 2.5, "F");
        doc.setTextColor(255, 255, 255);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(10);
        doc.text("G", padX + 6, 17, { align: "center" });
      }

      doc.setTextColor(28, 25, 23);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(14);
      doc.text("GYM", padX + 17, 15);
      const gymWidth = doc.getTextWidth("GYM");
      doc.setTextColor(5, 150, 105);
      doc.text(".", padX + 17 + gymWidth, 15);

      doc.setTextColor(120, 113, 108);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.8);
      doc.text("STRUK PEMBAYARAN RESMI", padX + 17, 20);

      doc.setDrawColor(214, 211, 209);
      doc.setLineWidth(0.35);
      doc.setLineDashPattern([1.5, 1.5], 0);
      doc.line(padX, 27, rightX, 27);
      doc.setLineDashPattern([], 0);

      const badgeY = 33;
      const badgeH = 10;
      if (statusMeta.kind === "paid") {
        doc.setFillColor(236, 253, 245);
        doc.setDrawColor(110, 231, 183);
        doc.roundedRect(padX, badgeY, contentW, badgeH, 3, 3, "FD");
        doc.setTextColor(14, 77, 53);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(7.4);
        const tw = doc.getTextWidth(statusMeta.receiptText);
        doc.text(statusMeta.receiptText, pageW / 2 + 2, badgeY + 6, {
          align: "center",
        });

        const cx = pageW / 2 + 2 - tw / 2 - 3.6;
        doc.setDrawColor(14, 77, 53);
        doc.setLineWidth(0.5);
        doc.line(cx - 1.1, badgeY + 5.1, cx - 0.2, badgeY + 6.0);
        doc.line(cx - 0.2, badgeY + 6.0, cx + 1.3, badgeY + 4.1);
      } else if (statusMeta.kind === "failed") {
        doc.setFillColor(254, 242, 242);
        doc.setDrawColor(252, 165, 165);
        doc.roundedRect(padX, badgeY, contentW, badgeH, 3, 3, "FD");
        doc.setTextColor(153, 27, 27);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(7.4);
        doc.text(statusMeta.receiptText, pageW / 2, badgeY + 6, {
          align: "center",
        });
      } else if (statusMeta.kind === "pending_cash") {
        doc.setFillColor(255, 251, 235);
        doc.setDrawColor(253, 230, 138);
        doc.roundedRect(padX, badgeY, contentW, badgeH, 3, 3, "FD");
        doc.setTextColor(120, 53, 15);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(7.2);
        doc.text(statusMeta.receiptText, pageW / 2, badgeY + 6, {
          align: "center",
        });
      } else {
        doc.setFillColor(240, 249, 255);
        doc.setDrawColor(186, 230, 253);
        doc.roundedRect(padX, badgeY, contentW, badgeH, 3, 3, "FD");
        doc.setTextColor(7, 89, 133);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(7.2);
        doc.text(statusMeta.receiptText, pageW / 2, badgeY + 6, {
          align: "center",
        });
      }

      measuredRows.forEach((row) => {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8.5);
        doc.setTextColor(120, 113, 108);
        doc.text(row.label, padX, row.y);

        doc.setFont(row.font, "bold");
        doc.setFontSize(row.size);
        doc.setTextColor(...row.color);
        doc.text(row.lines, rightX, row.y, { align: "right" });
      });

      doc.setDrawColor(214, 211, 209);
      doc.setLineWidth(0.35);
      doc.setLineDashPattern([1.5, 1.5], 0);
      doc.line(padX, bottomDividerY, rightX, bottomDividerY);
      doc.setLineDashPattern([], 0);

      const totalY = bottomDividerY + 12.5;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.8);
      doc.setTextColor(87, 83, 78);
      doc.text("TOTAL BAYAR", padX, totalY - 0.5);

      const formattedTotal = formatRupiah(Number(receipt.amount) || 0).replace(
        /\u00a0/g,
        " ",
      );
      doc.setFont("times", "bold");
      doc.setFontSize(17);
      doc.setTextColor(28, 25, 23);
      doc.text(formattedTotal, rightX, totalY, { align: "right" });

      doc.setFont("helvetica", "normal");
      doc.setFontSize(7);
      doc.setTextColor(168, 162, 158);
      doc.text(
        "Simpan struk digital ini sebagai bukti transaksi resmi keanggotaan GYM.",
        pageW / 2,
        totalY + 12,
        { align: "center", maxWidth: contentW - 4 },
      );

      const safeOrderId = String(receipt.order_id || "struk").replace(
        /[^a-zA-Z0-9_-]/g,
        "_",
      );
      doc.save(`Struk-${safeOrderId}.pdf`);
    } catch (err) {
      console.error("Gagal mengunduh PDF struk:", err);
      alert(
        "Gagal mengunduh PDF otomatis. Kamu tetap bisa memakai tombol Cetak lalu pilih 'Simpan sebagai PDF'.",
      );
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const handleOpenCheckout = async (plan) => {
    const canProceed = await verifyNotSuspendedBeforeTransaction();
    if (!canProceed) return;

    if (plan.id === "daily" && membershipInfo?.expiresAt) {
      const effectiveDays = getEffectiveDurationDays(
        plan,
        membershipInfo.expiresAt,
      );
      if (
        getWibDaysAhead(membershipInfo.expiresAt) + effectiveDays >
        MAX_DAILY_STACK_DAYS
      ) {
        setPaymentErrorBanner(
          `Paket Harian maksimal dapat ditumpuk hingga ${MAX_DAILY_STACK_DAYS} hari ke depan. Untuk latihan rutin lebih lama, silakan daftar Paket Member Baru.`,
        );
        return;
      }
    }

    const randomCode = `GYM-${plan.id.toUpperCase()}-${Date.now().toString().slice(-6)}`;
    setInvoiceCode(randomCode);
    setPaymentChannel("midtrans");
    setPaymentErrorBanner(null);
    setSelectedPlan(plan);
  };

  // ==================== PROSES PEMBAYARAN TUNAI (CASH DI KASIR) ====================
  const handleCashOrderSubmit = async () => {
    if (!selectedPlan || isProcessing) return;
    setIsProcessing(true);
    setPaymentErrorBanner(null);

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      const activeUid = user?.id || authUserId || userId;
      if (!activeUid) {
        throw new Error(
          "Sesi login tidak ditemukan. Silakan login ulang terlebih dahulu.",
        );
      }

      const canProceed = await verifyNotSuspendedBeforeTransaction(activeUid);
      if (!canProceed) {
        setIsProcessing(false);
        return;
      }

      // Ambil status profil, transaksi pending & lunas terbaru dari database (anti-abuse)
      const [freshProfileRes, pendingRes, freshPaidRes] = await Promise.all([
        supabase
          .from("profiles")
          .select("is_vip, vip_until, is_registered_member")
          .eq("id", activeUid)
          .maybeSingle(),
        supabase
          .from("gym_payments")
          .select("order_id, plan_name, payment_type, payment_method, status")
          .eq("user_id", activeUid)
          .eq("status", "pending"),
        supabase
          .from("gym_payments")
          .select("plan_name, duration_days, vip_until, created_at, status")
          .eq("user_id", activeUid)
          .in("status", PAID_STATUSES)
          .order("created_at", { ascending: false })
          .limit(50),
      ]);

      if (freshProfileRes.error || pendingRes.error || freshPaidRes.error) {
        throw new Error(
          "Gagal memverifikasi status keanggotaan terbaru. Silakan coba lagi.",
        );
      }

      const freshProfile = freshProfileRes?.data;
      const isFreshActive =
        Boolean(freshProfile?.is_vip) &&
        Boolean(freshProfile?.vip_until) &&
        new Date(freshProfile.vip_until).getTime() > Date.now();
      const freshExpiryIso = isFreshActive ? freshProfile.vip_until : null;

      const freshPaidList = Array.isArray(freshPaidRes?.data)
        ? freshPaidRes.data
        : [];
      const latestMonthlyIndex = freshPaidList.findIndex((tx) =>
        isMonthlyPlanName(tx.plan_name, tx.duration_days),
      );
      const latestMonthlyTx =
        latestMonthlyIndex >= 0 ? freshPaidList[latestMonthlyIndex] : null;
      const hasDailyAfterLatestMonthly =
        latestMonthlyIndex > 0 &&
        freshPaidList
          .slice(0, latestMonthlyIndex)
          .some((tx) => isDailyPlanName(tx.plan_name));

      let freshRefExpiry = null;
      if (latestMonthlyTx) {
        const monthlyTxExpiry = resolvePaymentExpiryIso(latestMonthlyTx);
        if (!hasDailyAfterLatestMonthly && freshExpiryIso) {
          const txMs = monthlyTxExpiry
            ? new Date(monthlyTxExpiry).getTime()
            : 0;
          const profMs = new Date(freshExpiryIso).getTime();
          freshRefExpiry = profMs > txMs ? freshExpiryIso : monthlyTxExpiry;
        } else {
          freshRefExpiry = monthlyTxExpiry;
        }
      } else if (freshProfile?.is_registered_member) {
        freshRefExpiry = freshProfile.vip_until || null;
      }

      const freshLegacyMonthly =
        freshPaidList.length === 0 &&
        isFreshActive &&
        getRemainingDays(freshExpiryIso) > 2;

      let freshEligibleForRenewal = false;
      if (latestMonthlyTx || freshProfile?.is_registered_member) {
        freshEligibleForRenewal = freshRefExpiry
          ? Date.now() <= new Date(freshRefExpiry).getTime() + GRACE_PERIOD_MS
          : true;
      } else if (freshLegacyMonthly) {
        freshEligibleForRenewal = true;
      }

      if (selectedPlan.id === "renewal" && !freshEligibleForRenewal) {
        throw new Error(
          "Akun belum memenuhi syarat perpanjangan Member Lama. Silakan pilih Paket Member Baru.",
        );
      }
      if (selectedPlan.id === "new_member" && freshEligibleForRenewal) {
        throw new Error(
          "Akun Anda sudah terdaftar sebagai member. Silakan pilih Paket Member Lama.",
        );
      }
      if (selectedPlan.id === "daily" && freshEligibleForRenewal) {
        throw new Error(
          "Paket Harian tidak tersedia untuk member bulanan terdaftar. Silakan pilih Paket Member Lama.",
        );
      }

      const hasPendingCashSamePlan = (pendingRes?.data || []).some(
        (tx) =>
          String(tx.plan_name || "")
            .trim()
            .toLowerCase() === selectedPlan.name.trim().toLowerCase() &&
          isCashPayment(tx),
      );
      if (hasPendingCashSamePlan) {
        throw new Error(
          `Anda masih memiliki pesanan tunai (Cash) Paket ${selectedPlan.name} yang menunggu verifikasi kasir. Selesaikan pembayaran di kasir terlebih dahulu.`,
        );
      }

      const now = new Date();
      const effectiveDays = getEffectiveDurationDays(
        selectedPlan,
        freshExpiryIso,
      );

      if (
        selectedPlan.id === "daily" &&
        freshExpiryIso &&
        getWibDaysAhead(freshExpiryIso) + effectiveDays > MAX_DAILY_STACK_DAYS
      ) {
        throw new Error(
          `Paket Harian maksimal dapat ditumpuk hingga ${MAX_DAILY_STACK_DAYS} hari ke depan. Silakan daftar Paket Member Baru.`,
        );
      }

      const estimatedExpiryIso = getMidnightExpiryIso(
        effectiveDays,
        freshExpiryIso,
      );
      const resolvedMemberName =
        memberFullName ||
        user?.user_metadata?.full_name ||
        user?.email ||
        "Member Gym";
      const resolvedMemberEmail = user?.email || memberEmail || null;

      const orderId = `${invoiceCode}-${Date.now().toString().slice(-4)}-CASH`;

      const { data: insertedRow, error: payLogError } = await supabase
        .from("gym_payments")
        .insert({
          user_id: activeUid,
          order_id: orderId,
          member_name: resolvedMemberName,
          member_email: resolvedMemberEmail,
          plan_name: selectedPlan.name,
          duration_days: effectiveDays,
          amount: selectedPlan.price,
          status: "pending",
          payment_type: "cash",
          payment_method: "Cash (Kasir)",
          vip_until: estimatedExpiryIso,
        })
        .select("*")
        .maybeSingle();

      if (payLogError) {
        throw new Error(
          payLogError.message || "Gagal membuat pesanan pembayaran tunai.",
        );
      }

      const receiptData = insertedRow || {
        order_id: orderId,
        member_name: resolvedMemberName,
        member_email: resolvedMemberEmail,
        plan_name: selectedPlan.name,
        duration_days: effectiveDays,
        amount: selectedPlan.price,
        status: "pending",
        payment_type: "cash",
        payment_method: "Cash (Kasir)",
        vip_until: estimatedExpiryIso,
        created_at: now.toISOString(),
      };

      setPaymentHistory((prev) => {
        const updated = [
          receiptData,
          ...prev.filter((item) => item.order_id !== orderId),
        ];
        try {
          localStorage.setItem(historyStorageKey, JSON.stringify(updated));
        } catch {
          // Abaikan
        }
        return updated;
      });

      const purchasedPlanName = selectedPlan.name;
      const purchasedPrice = selectedPlan.price;

      setSelectedPlan(null);

      setPurchasePopup({
        type: "cash",
        title: "Pesanan Tunai Berhasil Dibuat!",
        subtitle:
          "Silakan selesaikan pembayaran tunai di meja kasir/resepsionis gym dengan menunjukkan kode invoice berikut.",
        planName: purchasedPlanName,
        amount: purchasedPrice,
        orderId,
        validUntil: estimatedExpiryIso,
        receipt: receiptData,
      });

      pendingCashBannerOrderIdRef.current = orderId;
      setPaymentSuccessBanner(
        `Pesanan tunai (${orderId}) berhasil dibuat! Tunjukkan struk ke kasir gym untuk konfirmasi aktivasi VIP.`,
      );
      await syncMembershipState(false);
    } catch (err) {
      console.error("Cash Order Error:", err);
      setPaymentErrorBanner(
        err.message || "Terjadi kendala saat membuat pesanan tunai.",
      );
    } finally {
      setIsProcessing(false);
    }
  };

  // ==================== VERIFIKASI TRANSAKSI MIDTRANS KE SERVER ====================
  const applyVerifiedPurchase = useCallback(
    async ({
      planToActivate,
      currentInvoice,
      verifiedPayment,
      verifiedProfile,
    }) => {
      const now = new Date();
      const verifiedExpiryIso =
        verifiedProfile?.vip_until || verifiedPayment?.vip_until || null;
      const becomesRegisteredMember =
        planToActivate.id === "new_member" ||
        planToActivate.id === "renewal" ||
        isRegisteredMonthlyMember;
      const isNowRenewal =
        planToActivate.id === "renewal" ||
        (planToActivate.id !== "new_member" && hasPurchasedRenewal);

      if (verifiedPayment) {
        setPaymentHistory((prev) => {
          const updated = [
            verifiedPayment,
            ...prev.filter(
              (item) => item.order_id !== verifiedPayment.order_id,
            ),
          ];
          try {
            localStorage.setItem(historyStorageKey, JSON.stringify(updated));
          } catch {
            // Abaikan
          }
          return updated;
        });
      }

      const newMembershipData = {
        planId: isNowRenewal ? "renewal" : planToActivate.id,
        planName: isNowRenewal
          ? "Member Lama"
          : planToActivate.id === "daily"
            ? "Member Harian"
            : planToActivate.name,
        amountPaid: verifiedPayment?.amount || planToActivate.price,
        paymentMethod: verifiedPayment
          ? formatPaymentMethodLabel(verifiedPayment)
          : "Midtrans Online",
        invoiceCode: verifiedPayment?.order_id || currentInvoice,
        activatedAt: now.toISOString(),
        expiresAt: verifiedExpiryIso,
        isRegisteredMember: becomesRegisteredMember,
        isVipActive: true,
      };

      localStorage.setItem(
        membershipStorageKey,
        JSON.stringify(newMembershipData),
      );
      localStorage.setItem(vipStorageKey, "true");
      setMembershipInfo(newMembershipData);
      if (becomesRegisteredMember) setIsReturningMember(true);
      if (isNowRenewal) setHasPurchasedRenewal(true);

      if (typeof setIsVip === "function") {
        setIsVip(true);
      }
      if (typeof onActivated === "function") {
        onActivated();
      }
      window.dispatchEvent(
        new CustomEvent("gym_membership_updated", {
          detail: { source: "membership" },
        }),
      );

      const finalOrderId = verifiedPayment?.order_id || currentInvoice;

      setPurchasePopup({
        type: "online",
        title: "Pembelian Paket Berhasil!",
        subtitle:
          "Selamat! Pembayaranmu telah terverifikasi lunas dan masa aktif Member VIP otomatis diperbarui.",
        planName: verifiedPayment?.plan_name || planToActivate.name,
        amount: verifiedPayment?.amount || planToActivate.price,
        orderId: finalOrderId,
        validUntil: verifiedExpiryIso,
        receipt: verifiedPayment,
      });

      pendingCashBannerOrderIdRef.current = null;
      setPaymentSuccessBanner(
        `Pembayaran ${planToActivate.name} (${finalOrderId}) terverifikasi! Akun aktif sebagai Member VIP hingga ${formatExpiryIndo(verifiedExpiryIso)}.`,
      );
      await syncMembershipState(false);
    },
    [
      isRegisteredMonthlyMember,
      hasPurchasedRenewal,
      historyStorageKey,
      membershipStorageKey,
      vipStorageKey,
      setIsVip,
      onActivated,
      syncMembershipState,
    ],
  );

  // ==================== PROSES PEMBAYARAN ONLINE VIA MIDTRANS SNAP ====================
  const handleMidtransPayment = async () => {
    if (!selectedPlan || isProcessing) return;
    setIsProcessing(true);
    setPaymentErrorBanner(null);

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      const activeUid = user?.id || authUserId || userId;
      if (!activeUid) {
        throw new Error(
          "Sesi login tidak ditemukan. Silakan login ulang terlebih dahulu.",
        );
      }

      const canProceed = await verifyNotSuspendedBeforeTransaction(activeUid);
      if (!canProceed) {
        setIsProcessing(false);
        return;
      }

      if (!window.snap) {
        throw new Error(
          "Script Midtrans Snap belum termuat. Pastikan tag snap.js terpasang di index.html lalu refresh halaman.",
        );
      }

      const orderId = `${invoiceCode}-${Date.now().toString().slice(-4)}`;

      const { data: tokenData, error: invokeError } =
        await supabase.functions.invoke("create-midtrans-token", {
          body: {
            order_id: orderId,
            plan_id: selectedPlan.id,
            plan_name: selectedPlan.name,
            gross_amount: selectedPlan.price,
            customer_email: user?.email || "member@gymplatform.id",
          },
        });

      if (invokeError) {
        throw new Error(await parseFunctionError(invokeError));
      }

      if (!tokenData?.token) {
        throw new Error(
          tokenData?.error || "Token transaksi Midtrans tidak diterima.",
        );
      }

      const finalOrderId = tokenData.order_id || orderId;
      const planToActivate = selectedPlan;
      const currentInvoice = invoiceCode;

      // Tambahkan transaksi pending ke riwayat lokal sementara agar langsung terlihat
      if (tokenData.payment) {
        setPaymentHistory((prev) => {
          const updated = [
            tokenData.payment,
            ...prev.filter((item) => item.order_id !== finalOrderId),
          ];
          try {
            localStorage.setItem(historyStorageKey, JSON.stringify(updated));
          } catch {
            // Abaikan
          }
          return updated;
        });
      }

      setSelectedPlan(null);

      let handledCallback = false;

      window.snap.pay(tokenData.token, {
        onSuccess: async (result) => {
          handledCallback = true;
          try {
            const targetOrderId = result?.order_id || finalOrderId;
            const { data: verifyData, error: verifyError } =
              await supabase.functions.invoke("verify-midtrans-payment", {
                body: { order_id: targetOrderId },
              });

            if (verifyError) {
              throw new Error(await parseFunctionError(verifyError));
            }

            if (verifyData?.verified) {
              await applyVerifiedPurchase({
                planToActivate,
                currentInvoice,
                verifiedPayment: verifyData.payment,
                verifiedProfile: verifyData.profile,
              });
            } else {
              pendingCashBannerOrderIdRef.current = null;
              setPaymentSuccessBanner(
                verifyData?.message ||
                  "Pembayaran sedang diproses oleh Midtrans. Klik '↻ Segarkan Status' beberapa saat lagi untuk memperbarui status VIP.",
              );
              await syncMembershipState(false);
            }
          } catch (verifyErr) {
            console.error("Verify Midtrans Error:", verifyErr);
            setPaymentErrorBanner(
              `Pembayaran masuk, namun verifikasi server terkendala: ${verifyErr.message}. Klik '↻ Segarkan Status' untuk mencoba ulang.`,
            );
            await syncMembershipState(false);
          } finally {
            setIsProcessing(false);
          }
        },
        onPending: async () => {
          handledCallback = true;
          setPaymentErrorBanner(
            "Transaksi masih menunggu pembayaran di Midtrans. Setelah membayar, klik '↻ Segarkan Status' untuk verifikasi otomatis.",
          );
          await syncMembershipState(false);
          setIsProcessing(false);
        },
        onError: async (result) => {
          handledCallback = true;
          try {
            const targetOrderId = result?.order_id || finalOrderId;
            await supabase.functions.invoke("verify-midtrans-payment", {
              body: { order_id: targetOrderId },
            });
          } catch {
            // Abaikan jika pengecekan status gagal
          }
          setPaymentErrorBanner(
            "Pembayaran gagal diproses oleh Midtrans. Silakan coba kembali.",
          );
          await syncMembershipState(false);
          setIsProcessing(false);
        },
        onClose: async () => {
          if (handledCallback) {
            setIsProcessing(false);
            return;
          }
          // Jika user sempat membayar lalu langsung menutup popup, cek diam-diam ke server
          try {
            const { data: verifyData } = await supabase.functions.invoke(
              "verify-midtrans-payment",
              { body: { order_id: finalOrderId } },
            );
            if (verifyData?.verified) {
              await applyVerifiedPurchase({
                planToActivate,
                currentInvoice,
                verifiedPayment: verifyData.payment,
                verifiedProfile: verifyData.profile,
              });
            } else {
              await syncMembershipState(false);
            }
          } catch {
            await syncMembershipState(false);
          } finally {
            setIsProcessing(false);
          }
        },
      });
    } catch (err) {
      console.error("Midtrans Checkout Error:", err);
      setPaymentErrorBanner(
        err.message || "Terjadi kendala saat memulai pembayaran Midtrans.",
      );
      setIsProcessing(false);
    }
  };

  // Estimasi tanggal kedaluwarsa baru saat modal checkout terbuka
  const selectedEffectiveDays = useMemo(() => {
    if (!selectedPlan) return 1;
    return getEffectiveDurationDays(selectedPlan, membershipInfo?.expiresAt);
  }, [selectedPlan, membershipInfo]);

  const projectedExpiryIso = useMemo(() => {
    if (!selectedPlan) return null;
    return getMidnightExpiryIso(
      selectedEffectiveDays,
      membershipInfo?.expiresAt,
    );
  }, [selectedPlan, selectedEffectiveDays, membershipInfo]);

  const isAfterClosingHour = useMemo(() => {
    if (!selectedPlan) return false;
    const wib = getWibDateParts(new Date());
    const currentHour = wib ? wib.hour : new Date().getHours();
    return currentHour >= GYM_CLOSING_HOUR;
  }, [selectedPlan]);

  const isLateNightFirstDailyShift =
    selectedPlan?.id === "daily" &&
    isAfterClosingHour &&
    selectedEffectiveDays === 2;

  const isLateNightStackedDaily =
    selectedPlan?.id === "daily" &&
    isAfterClosingHour &&
    selectedEffectiveDays === 1;

  const activeReceiptStatusMeta = activeReceipt
    ? getStatusMeta(activeReceipt)
    : null;

  return (
    <div className="space-y-6 font-sans text-stone-900 pb-12 max-w-6xl mx-auto">
      {/* STYLE KHUSUS CETAK STRUK */}
      <style>{`
        @media print {
          body * {
            visibility: hidden;
          }
          #gym-receipt-printable, #gym-receipt-printable * {
            visibility: visible;
          }
          #gym-receipt-printable {
            position: fixed;
            left: 50%;
            top: 24px;
            transform: translateX(-50%);
            width: 380px;
            box-shadow: none !important;
            border: 1px solid #d6d3d1 !important;
          }
          .no-print-receipt {
            display: none !important;
          }
        }
      `}</style>

      {/* BANNER AKUN DIBEKUKAN */}
      {accountSuspended && (
        <div className="bg-red-50 border border-red-300 text-red-900 rounded-2xl px-5 py-3.5 text-xs font-bold shadow-2xs">
          {suspendedReasonText ||
            "Akun Anda sedang dibekukan oleh admin gym. Pembelian dan perpanjangan paket dinonaktifkan sementara."}
        </div>
      )}

      {/* HEADER HALAMAN */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
            MEMBERSHIP VIP &amp; HARGA
          </span>
          <h1 className="text-3xl sm:text-4xl font-serif font-bold text-stone-900 tracking-tight">
            Pilih paket yang{" "}
            <span className="italic font-serif font-normal text-[#0e4d35]">
              cocok.
            </span>
          </h1>
          <p className="text-xs sm:text-sm text-stone-500 font-medium">
            Mulai dari paket harian atau daftar member untuk membuka pelatih AI
            dan fasilitas gym penuh.
          </p>
        </div>

        {/* BADGE STATUS KEANGGOTAAN & KATEGORI MEMBER */}
        <div
          className={`rounded-2xl px-4 py-2.5 flex items-center space-x-3 shrink-0 border ${
            accountSuspended
              ? "bg-red-50 border-red-200"
              : isVip && membershipInfo
                ? "bg-emerald-50 border-emerald-200"
                : "bg-white border-stone-200/80"
          }`}
        >
          <span
            className={`w-2.5 h-2.5 rounded-full ${
              accountSuspended
                ? "bg-red-600"
                : isVip && membershipInfo
                  ? "bg-[#0e4d35] animate-pulse"
                  : "bg-stone-400"
            }`}
          />
          <div>
            <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">
              STATUS AKUN ·{" "}
              <span
                className={accountSuspended ? "text-red-700" : "text-[#0e4d35]"}
              >
                {accountStatusLabel}
              </span>
            </span>
            <span className="text-xs font-bold text-stone-900">
              {accountSuspended ? (
                "Akses Transaksi Dikunci Admin"
              ) : isVip && membershipInfo ? (
                <>
                  {activeDisplayPlanName}
                  {remainingDays > 0 && (
                    <span className="text-[#0e4d35] font-bold">
                      {" "}
                      ({remainingDays} hari tersisa)
                    </span>
                  )}
                  {membershipInfo.expiresAt && (
                    <span className="text-stone-500 font-medium">
                      {" "}
                      · s.d. {formatExpiryIndo(membershipInfo.expiresAt)}
                    </span>
                  )}
                </>
              ) : isRegisteredMonthlyMember ? (
                "Terdaftar (Bebas Biaya Registrasi)"
              ) : (
                "Member Gratis (Belum Terdaftar Bulanan)"
              )}
            </span>
          </div>
        </div>
      </div>

      {/* NOTIFIKASI BERHASIL BAYAR / PESANAN CASH */}
      {paymentSuccessBanner && (
        <div className="bg-[#0e382b] text-white rounded-2xl px-5 py-3.5 flex items-center justify-between gap-3 shadow-sm">
          <div className="flex items-center space-x-2.5 text-xs font-semibold">
            <span className="w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-300 flex items-center justify-center font-bold shrink-0">
              ✓
            </span>
            <span>{paymentSuccessBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              pendingCashBannerOrderIdRef.current = null;
              setPaymentSuccessBanner(null);
            }}
            className="text-xs text-emerald-200 hover:text-white font-bold cursor-pointer shrink-0"
          >
            Tutup
          </button>
        </div>
      )}

      {/* NOTIFIKASI ERROR PEMBAYARAN */}
      {paymentErrorBanner && (
        <div className="bg-red-50 border border-red-200 text-red-700 rounded-2xl px-5 py-3.5 flex items-center justify-between gap-3 text-xs font-bold">
          <span>{paymentErrorBanner}</span>
          <button
            type="button"
            onClick={() => setPaymentErrorBanner(null)}
            className="text-xs font-black opacity-60 hover:opacity-100 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* GRID 3 KARTU PAKET HARGA */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-1 items-stretch">
        {MEMBERSHIP_PLANS.map((plan) => {
          const isCurrentActivePlan =
            (plan.id === "daily" && hasActiveDailyPlan) ||
            (plan.id === "renewal" &&
              hasActiveMonthlyPlan &&
              hasPurchasedRenewal) ||
            (plan.id === "new_member" &&
              hasActiveMonthlyPlan &&
              !hasPurchasedRenewal);

          // Member Harian tidak membuka Member Lama & tidak mengunci Member Baru
          const isLockedByTier =
            (plan.id === "renewal" && !isRegisteredMonthlyMember) ||
            (plan.id === "new_member" && isRegisteredMonthlyMember) ||
            (plan.id === "daily" && isRegisteredMonthlyMember);

          const isDisabled = isProcessing || isLockedByTier || accountSuspended;

          let buttonLabel = plan.buttonText;
          if (accountSuspended) {
            buttonLabel = "Akun Dibekukan";
          } else if (plan.id === "renewal") {
            if (!isRegisteredMonthlyMember) {
              buttonLabel = "Khusus Member Terdaftar";
            } else if (hasActiveMonthlyPlan) {
              buttonLabel = "Perpanjang (+30 Hari)";
            } else {
              buttonLabel = "Perpanjang bulanan";
            }
          } else if (plan.id === "new_member") {
            if (isRegisteredMonthlyMember) {
              buttonLabel = "Sudah Terdaftar Member";
            } else {
              buttonLabel = "Daftar member baru";
            }
          } else if (plan.id === "daily") {
            if (hasActiveMonthlyPlan) {
              buttonLabel = "Termasuk Paket Bulanan";
            } else if (isRegisteredMonthlyMember) {
              buttonLabel = "Gunakan Perpanjangan";
            } else if (hasActiveDailyPlan) {
              buttonLabel = "Tambah Harian (+1 Hari)";
            } else {
              buttonLabel = "Pilih paket harian";
            }
          }

          if (plan.highlighted) {
            return (
              <div
                key={plan.id}
                className={`bg-[#0e382b] text-white rounded-3xl p-7 border border-emerald-950 shadow-lg flex flex-col justify-between space-y-6 relative overflow-hidden ${
                  isLockedByTier || accountSuspended ? "opacity-75" : ""
                }`}
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-block bg-[#D4AF37] text-stone-950 text-[10px] font-black px-3 py-1 rounded-full uppercase tracking-wider">
                      {plan.badge}
                    </span>
                    {isCurrentActivePlan ? (
                      <span className="text-[10px] font-bold text-emerald-300 bg-emerald-950/80 px-2.5 py-1 rounded-full border border-emerald-700/60">
                        Paket Aktif
                      </span>
                    ) : !isRegisteredMonthlyMember && !accountSuspended ? (
                      <span className="text-[10px] font-bold text-amber-200 bg-emerald-950/80 px-2.5 py-1 rounded-full border border-amber-400/40">
                        Rekomendasi Akunmu
                      </span>
                    ) : null}
                  </div>

                  <div>
                    <h2 className="text-xl font-serif font-bold text-white">
                      {plan.name}
                    </h2>
                    <div className="mt-2 flex items-baseline space-x-1">
                      <span className="text-3xl sm:text-4xl font-serif font-bold text-white tracking-tight">
                        {plan.priceLabel}
                      </span>
                      <span className="text-sm font-medium text-emerald-200/80">
                        {plan.period}
                      </span>
                    </div>
                    <p className="text-[11px] text-emerald-200/80 mt-1.5 leading-relaxed">
                      {plan.description}
                    </p>
                  </div>

                  <ul className="space-y-2.5 pt-2 border-t border-emerald-800/70">
                    {plan.features.map((feat, idx) => (
                      <li
                        key={idx}
                        className="flex items-start space-x-2.5 text-xs text-emerald-50/95 font-medium"
                      >
                        <span className="text-[#D4AF37] font-bold mt-0.5">
                          •
                        </span>
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  disabled={isDisabled}
                  onClick={() => handleOpenCheckout(plan)}
                  className={`w-full font-bold text-xs py-3.5 rounded-2xl transition-all ${
                    isDisabled
                      ? "bg-emerald-950/70 text-emerald-300/60 cursor-not-allowed"
                      : "bg-[#D4AF37] hover:bg-[#c39f2e] text-stone-950 shadow-sm cursor-pointer"
                  }`}
                >
                  {buttonLabel}
                </button>
              </div>
            );
          }

          return (
            <div
              key={plan.id}
              className={`bg-white rounded-3xl p-7 border border-stone-200/80 shadow-xs transition-all flex flex-col justify-between space-y-6 ${
                isLockedByTier || accountSuspended
                  ? "opacity-75"
                  : "hover:shadow-md"
              }`}
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2 min-h-[24px]">
                  {plan.badge ? (
                    <span className="inline-block bg-emerald-50 text-[#0e4d35] border border-emerald-200 text-[10px] font-bold px-3 py-0.5 rounded-full uppercase tracking-wider">
                      {plan.badge}
                    </span>
                  ) : (
                    <span className="inline-block bg-stone-100 text-stone-600 text-[10px] font-bold px-3 py-0.5 rounded-full uppercase tracking-wider">
                      TANPA REGISTRASI
                    </span>
                  )}

                  {isCurrentActivePlan ? (
                    <span className="text-[10px] font-bold text-[#0e4d35] bg-emerald-100 px-2.5 py-0.5 rounded-full">
                      Paket Aktif
                    </span>
                  ) : plan.id === "renewal" &&
                    !accountSuspended &&
                    isRegisteredMonthlyMember ? (
                    <span className="text-[10px] font-bold text-[#0e4d35] bg-emerald-100 px-2.5 py-0.5 rounded-full">
                      Tersedia untukmu
                    </span>
                  ) : null}
                </div>

                <div>
                  <h2 className="text-xl font-serif font-bold text-stone-900">
                    {plan.name}
                  </h2>
                  <div className="mt-2 flex items-baseline space-x-1">
                    <span className="text-3xl sm:text-4xl font-serif font-bold text-stone-900 tracking-tight">
                      {plan.priceLabel}
                    </span>
                    <span className="text-sm font-medium text-stone-500">
                      {plan.period}
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-500 mt-1.5 leading-relaxed">
                    {plan.description}
                  </p>
                </div>

                <ul className="space-y-2.5 pt-2 border-t border-stone-100">
                  {plan.features.map((feat, idx) => (
                    <li
                      key={idx}
                      className="flex items-start space-x-2.5 text-xs text-stone-700 font-medium"
                    >
                      <span className="text-[#0e4d35] font-bold mt-0.5">•</span>
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                disabled={isDisabled}
                onClick={() => handleOpenCheckout(plan)}
                className={`w-full font-bold text-xs py-3.5 rounded-2xl transition-all ${
                  isDisabled
                    ? "bg-[#EFECE4] text-stone-400 cursor-not-allowed"
                    : plan.id === "renewal"
                      ? "bg-[#0e4d35] hover:bg-[#093625] text-white shadow-2xs cursor-pointer"
                      : "bg-[#F3EFEA] hover:bg-stone-200/80 text-stone-800 border border-stone-200/80 cursor-pointer"
                }`}
              >
                {buttonLabel}
              </button>
            </div>
          );
        })}
      </div>

      {/* RIWAYAT TRANSAKSI & STRUK RESMI GYM */}
      <div className="bg-white rounded-3xl p-6 sm:p-7 border border-stone-200/80 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-stone-100 pb-3.5">
          <div>
            <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
              BUKTI PEMBAYARAN &amp; STRUK
            </span>
            <h2 className="text-lg sm:text-xl font-serif font-bold text-stone-900">
              Riwayat Transaksi &amp; Struk Membership ({paymentHistory.length})
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            {refreshFeedback && (
              <span className="text-[11px] font-semibold text-stone-500 bg-stone-100 px-3 py-1.5 rounded-xl">
                {refreshFeedback}
              </span>
            )}
            <button
              type="button"
              disabled={isRefreshingStatus}
              onClick={() => syncMembershipState(true)}
              className="text-xs font-bold text-[#0e4d35] bg-emerald-50 hover:bg-emerald-100 px-3.5 py-2 rounded-xl transition-colors cursor-pointer disabled:opacity-60"
            >
              {isRefreshingStatus ? "↻ Menyegarkan..." : "↻ Segarkan Status"}
            </button>
          </div>
        </div>

        {paymentHistory.length > 0 ? (
          <div className="divide-y divide-stone-100">
            {paymentHistory.map((tx, idx) => {
              const statusMeta = getStatusMeta(tx);

              return (
                <div
                  key={tx.id || tx.order_id || idx}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-extrabold text-stone-900">
                        {tx.plan_name || "Membership VIP"}
                      </span>
                      <span className="text-[10px] font-mono bg-stone-100 text-stone-600 px-2 py-0.5 rounded-md">
                        {tx.order_id || "-"}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full ${statusMeta.badgeClass}`}
                      >
                        {statusMeta.badgeText}
                      </span>
                    </div>

                    <p className="text-[11px] text-stone-500">
                      {formatTxDateIndo(tx.created_at)} · Metode:{" "}
                      <strong className="text-stone-700">
                        {formatPaymentMethodLabel(tx)}
                      </strong>
                    </p>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                    <span className="font-serif font-bold text-sm text-stone-900">
                      {formatRupiah(Number(tx.amount) || 0)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveReceipt(tx)}
                      className="bg-stone-900 hover:bg-[#0e4d35] text-white text-[11px] font-bold px-3.5 py-2 rounded-xl transition-colors cursor-pointer"
                    >
                      Lihat Struk
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : isVip && membershipInfo ? (
          <div className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-extrabold text-stone-900">
                  {activeDisplayPlanName || "Member Baru"}
                </span>
                <span className="text-[10px] font-mono bg-stone-100 text-stone-600 px-2 py-0.5 rounded-md">
                  {membershipInfo.invoiceCode || "GYM-VIP-ACTIVE"}
                </span>
                <span className="text-[10px] font-bold bg-emerald-100 text-[#0e4d35] px-2.5 py-0.5 rounded-full">
                  AKTIF
                </span>
              </div>
              <p className="text-[11px] text-stone-500">
                Status keanggotaan VIP terverifikasi
              </p>
            </div>

            <button
              type="button"
              onClick={() =>
                setActiveReceipt({
                  order_id: membershipInfo.invoiceCode || "GYM-VIP-ACTIVE",
                  member_name: memberFullName || memberEmail || "Member Gym",
                  plan_name: activeDisplayPlanName || "Member Baru",
                  amount:
                    membershipInfo.amountPaid ||
                    (membershipInfo.planId === "renewal"
                      ? 200000
                      : membershipInfo.planId === "daily"
                        ? 30000
                        : 250000),
                  status: "verified",
                  payment_method:
                    membershipInfo.paymentMethod || "Terverifikasi Sistem",
                  vip_until: membershipInfo.expiresAt,
                  created_at:
                    membershipInfo.activatedAt || new Date().toISOString(),
                })
              }
              className="bg-stone-900 hover:bg-[#0e4d35] text-white text-[11px] font-bold px-3.5 py-2 rounded-xl transition-colors cursor-pointer self-start sm:self-auto"
            >
              Lihat Struk
            </button>
          </div>
        ) : (
          <p className="text-xs text-stone-500 py-2">
            Belum ada riwayat transaksi. Pilih salah satu paket di atas untuk
            membuat transaksi dan mencetak struk resmi.
          </p>
        )}
      </div>

      {/* BANNER BAWAH: PEMBAYARAN MIDTRANS, CASH & SYARAT KETENTUAN */}
      <div className="bg-white rounded-3xl p-6 border border-stone-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
            METODE PEMBAYARAN FLEKSIBEL
          </span>
          <h3 className="text-lg sm:text-xl font-serif font-bold text-stone-900">
            QRIS, Transfer, E-Wallet, atau Tunai (Cash di Kasir)
          </h3>
          <p className="text-xs text-stone-500 font-medium">
            Pembayaran online otomatis mengaktifkan VIP seketika setelah
            diverifikasi server. Pembayaran tunai di meja resepsionis aktif
            setelah dikonfirmasi kasir/admin dengan struk resmi.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowTermsModal(true)}
          className="bg-[#112217] hover:bg-black text-white text-xs font-bold px-5 py-3 rounded-2xl transition-all cursor-pointer shrink-0"
        >
          Lihat syarat &amp; ketentuan
        </button>
      </div>

      {/* MODAL KONFIRMASI PEMBAYARAN (ONLINE MIDTRANS / TUNAI CASH) */}
      {selectedPlan && !accountSuspended && (
        <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-stone-100 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 border-b border-stone-100 pb-3">
              <div>
                <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
                  INVOICE #{invoiceCode}
                </span>
                <h3 className="text-lg font-serif font-bold text-stone-900">
                  Pembayaran {selectedPlan.name}
                </h3>
              </div>
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => setSelectedPlan(null)}
                className="w-8 h-8 rounded-full bg-stone-100 text-stone-500 hover:bg-stone-200 flex items-center justify-center font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* PILIHAN METODE BAYAR: ONLINE VS TUNAI */}
            <div className="grid grid-cols-2 gap-2 bg-stone-100 p-1 rounded-2xl border border-stone-200/80">
              <button
                type="button"
                onClick={() => setPaymentChannel("midtrans")}
                className={`py-2.5 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  paymentChannel === "midtrans"
                    ? "bg-white text-[#0e4d35] shadow-2xs"
                    : "text-stone-500 hover:text-stone-800"
                }`}
              >
                Online (QRIS / Bank)
              </button>
              <button
                type="button"
                onClick={() => setPaymentChannel("cash")}
                className={`py-2.5 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  paymentChannel === "cash"
                    ? "bg-white text-[#0e4d35] shadow-2xs"
                    : "text-stone-500 hover:text-stone-800"
                }`}
              >
                Tunai (Cash Kasir)
              </button>
            </div>

            {/* RINCIAN HARGA */}
            <div className="bg-stone-50 rounded-2xl p-4 border border-stone-200/80 space-y-2 text-xs">
              <div className="flex justify-between text-stone-600">
                <span>Akun Penerima</span>
                <span className="font-bold text-stone-900 truncate max-w-[200px]">
                  {memberFullName || memberEmail || "Member Gym"}
                </span>
              </div>

              <div className="flex justify-between text-stone-600">
                <span>
                  {selectedPlan.id === "daily"
                    ? "Tiket Akses Harian (s.d. 00:00 WIB)"
                    : "Iuran Membership (30 Hari)"}
                </span>
                <span className="font-bold text-stone-900">
                  {formatRupiah(selectedPlan.monthlyFee)}
                </span>
              </div>

              {selectedPlan.registrationFee > 0 && (
                <div className="flex justify-between text-stone-600">
                  <span>Biaya Pendaftaran Member Baru</span>
                  <span className="font-bold text-stone-900">
                    {formatRupiah(selectedPlan.registrationFee)}
                  </span>
                </div>
              )}

              {projectedExpiryIso && (
                <div className="flex justify-between text-stone-600">
                  <span>Estimasi Masa Aktif Baru</span>
                  <span className="font-bold text-[#0e4d35]">
                    s.d. {formatExpiryIndo(projectedExpiryIso)}
                  </span>
                </div>
              )}

              <div className="pt-2 border-t border-stone-200 flex justify-between items-center">
                <span className="font-bold text-stone-900">Total Tagihan</span>
                <span className="text-base font-serif font-bold text-[#0e4d35]">
                  {formatRupiah(selectedPlan.price)}
                </span>
              </div>
            </div>

            {isLateNightFirstDailyShift && (
              <div className="bg-amber-50 border border-amber-200 rounded-2xl px-3.5 py-2.5 text-[11px] text-amber-900 font-medium">
                Gym tutup pukul <strong>23.00 WIB</strong> — pembelian pertama
                setelah pukul 23.00 WIB otomatis berlaku untuk kunjungan besok
                hingga <strong>00:00 WIB</strong>.
              </div>
            )}

            {isLateNightStackedDaily && (
              <div className="bg-amber-50 border border-amber-200 rounded-2xl px-3.5 py-2.5 text-[11px] text-amber-900 font-medium">
                Karena akun Anda sudah memiliki paket aktif, pembelian setelah
                pukul 23.00 WIB ini menambah <strong>+1 hari</strong> dari
                tanggal kedaluwarsa Anda.
              </div>
            )}

            {remainingDays > 0 && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-2xl px-3.5 py-2.5 text-[11px] text-[#0e4d35] font-medium">
                Sisa masa aktif saat ini (<strong>{remainingDays} hari</strong>)
                tidak akan hangus — durasi{" "}
                <strong>+{selectedEffectiveDays} hari</strong> akan langsung
                ditambahkan ke tanggal kedaluwarsa Anda.
              </div>
            )}

            {paymentChannel === "midtrans" ? (
              <p className="text-[11px] text-stone-500 leading-relaxed">
                Klik tombol di bawah untuk membuka jendela pembayaran resmi{" "}
                <strong className="text-stone-800">Midtrans</strong> (mendukung
                QRIS, Virtual Account Bank, E-Wallet, dan Kartu Kredit/Debit).
              </p>
            ) : (
              <div className="bg-amber-50/80 border border-amber-200/80 rounded-2xl p-3.5 text-[11px] text-amber-950 space-y-1">
                <strong className="block text-amber-900">
                  Alur Pembayaran Tunai (Cash):
                </strong>
                <p className="leading-relaxed">
                  Sistem akan menerbitkan{" "}
                  <strong>Struk &amp; Kode Invoice</strong>. Silakan bayar uang
                  tunai sebesar{" "}
                  <strong>{formatRupiah(selectedPlan.price)}</strong> ke meja
                  kasir/resepsionis gym agar status VIP segera diaktifkan.
                </p>
              </div>
            )}

            <div className="pt-1 flex items-center gap-2">
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => setSelectedPlan(null)}
                className="flex-1 bg-stone-100 hover:bg-stone-200 text-stone-800 font-bold text-xs py-3 rounded-xl transition-all cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isProcessing}
                onClick={
                  paymentChannel === "midtrans"
                    ? handleMidtransPayment
                    : handleCashOrderSubmit
                }
                className="flex-1 bg-[#0e4d35] hover:bg-[#093625] text-white font-bold text-xs py-3 rounded-xl shadow-sm transition-all cursor-pointer disabled:opacity-50"
              >
                {isProcessing
                  ? "Memproses..."
                  : paymentChannel === "midtrans"
                    ? "Bayar Online ✓"
                    : "Buat Struk Cash ✓"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* POP-UP NOTIFIKASI BERHASIL MEMBELI / PESANAN TUNAI */}
      {purchasePopup && (
        <div className="fixed inset-0 z-50 bg-stone-900/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 text-center shadow-2xl border border-stone-100 space-y-4">
            <div
              className={`w-16 h-16 rounded-full mx-auto flex items-center justify-center text-3xl font-black shadow-sm ${
                purchasePopup.type === "online"
                  ? "bg-emerald-100 text-[#0e4d35]"
                  : "bg-amber-100 text-amber-700"
              }`}
            >
              {purchasePopup.type === "online" ? "✓" : "🧾"}
            </div>

            <div className="space-y-1.5">
              <span
                className={`inline-block text-[10px] font-black uppercase tracking-widest px-3 py-1 rounded-full ${
                  purchasePopup.type === "online"
                    ? "bg-emerald-50 text-[#0e4d35]"
                    : "bg-amber-50 text-amber-800"
                }`}
              >
                {purchasePopup.type === "online"
                  ? "TRANSAKSI TERVERIFIKASI"
                  : "MENUNGGU PEMBAYARAN KASIR"}
              </span>
              <h3 className="text-xl font-serif font-bold text-stone-900">
                {purchasePopup.title}
              </h3>
              <p className="text-xs text-stone-500 leading-relaxed">
                {purchasePopup.subtitle}
              </p>
            </div>

            <div className="bg-stone-50 rounded-2xl p-3.5 border border-stone-200/80 space-y-2 text-xs text-left">
              <div className="flex justify-between gap-2">
                <span className="text-stone-500">No. Invoice</span>
                <span className="font-mono font-bold text-stone-900">
                  {purchasePopup.orderId}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-stone-500">Paket</span>
                <span className="font-bold text-stone-900">
                  {purchasePopup.planName}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-stone-500">Total Nominal</span>
                <span className="font-bold text-[#0e4d35]">
                  {formatRupiah(Number(purchasePopup.amount) || 0)}
                </span>
              </div>
              {purchasePopup.validUntil && (
                <div className="flex justify-between gap-2">
                  <span className="text-stone-500">
                    {purchasePopup.type === "online"
                      ? "Masa Aktif"
                      : "Estimasi Aktif"}
                  </span>
                  <span className="font-bold text-stone-800">
                    s.d. {formatExpiryIndo(purchasePopup.validUntil)}
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPurchasePopup(null)}
                className="flex-1 bg-stone-100 hover:bg-stone-200 text-stone-800 font-bold text-xs py-3 rounded-xl transition-colors cursor-pointer"
              >
                Tutup
              </button>
              <button
                type="button"
                onClick={() => {
                  const receiptToOpen = purchasePopup.receipt;
                  setPurchasePopup(null);
                  if (receiptToOpen) setActiveReceipt(receiptToOpen);
                }}
                className="flex-1 bg-[#0e4d35] hover:bg-[#093625] text-white font-bold text-xs py-3 rounded-xl transition-colors cursor-pointer shadow-sm"
              >
                Lihat Struk Resmi
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL STRUK RESMI GYM */}
      {activeReceipt && activeReceiptStatusMeta && (
        <div className="fixed inset-0 z-50 bg-stone-900/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            id="gym-receipt-printable"
            className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-stone-200 relative overflow-hidden space-y-4"
          >
            <div className="pointer-events-none select-none absolute right-5 bottom-24 -rotate-12 opacity-20 flex flex-col items-center">
              {!logoLoadError ? (
                <img
                  src={GYM_LOGO_JPG}
                  alt="Cap Resmi GYM"
                  onError={() => setLogoLoadError(true)}
                  className="w-28 h-28 object-contain mix-blend-multiply contrast-125"
                />
              ) : (
                <div className="w-24 h-24 rounded-full border-4 border-double border-[#0e4d35] flex flex-col items-center justify-center text-[#0e4d35] font-black text-center p-2">
                  <span className="text-[10px] tracking-widest">OFFICIAL</span>
                  <span className="text-sm">GYM.</span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between border-b border-dashed border-stone-300 pb-4">
              <div className="flex items-center space-x-3">
                {!logoLoadError ? (
                  <img
                    src={GYM_LOGO_JPG}
                    alt="Logo GYM"
                    onError={() => setLogoLoadError(true)}
                    className="w-12 h-12 object-contain mix-blend-multiply contrast-110 shrink-0"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-xl bg-[#0e4d35] text-white flex items-center justify-center font-black text-base shrink-0">
                    ⚡
                  </div>
                )}
                <div>
                  <h3 className="text-base font-black tracking-tight text-stone-900">
                    GYM<span className="text-emerald-600">.</span>
                  </h3>
                  <p className="text-[10px] font-bold text-stone-500 uppercase tracking-wider">
                    STRUK PEMBAYARAN RESMI
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setActiveReceipt(null)}
                className="no-print-receipt w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 text-stone-600 flex items-center justify-center text-xs font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div
              className={`rounded-2xl px-3.5 py-2.5 text-center border ${activeReceiptStatusMeta.receiptClass}`}
            >
              <span className="text-[10px] font-black uppercase tracking-widest block">
                {activeReceiptStatusMeta.kind === "paid"
                  ? "✓ "
                  : activeReceiptStatusMeta.kind === "failed"
                    ? "✕ "
                    : "⏳ "}
                {activeReceiptStatusMeta.receiptText}
              </span>
            </div>

            <div className="space-y-2.5 text-xs border-b border-dashed border-stone-300 pb-4 relative z-10">
              <div className="flex justify-between gap-2">
                <span className="text-stone-500">No. Invoice</span>
                <span className="font-mono font-bold text-stone-900 text-right">
                  {activeReceipt.order_id || "-"}
                </span>
              </div>

              <div className="flex justify-between gap-2">
                <span className="text-stone-500">Waktu Transaksi</span>
                <span className="font-semibold text-stone-800 text-right">
                  {formatTxDateIndo(activeReceipt.created_at)}
                </span>
              </div>

              <div className="flex justify-between gap-2">
                <span className="text-stone-500">Nama Member</span>
                <span className="font-bold text-stone-900 text-right">
                  {activeReceipt.member_name || memberFullName || "Member Gym"}
                </span>
              </div>

              <div className="flex justify-between gap-2">
                <span className="text-stone-500">Paket Dipilih</span>
                <span className="font-bold text-stone-900 text-right">
                  {activeReceipt.plan_name || "Membership VIP"}
                </span>
              </div>

              <div className="flex justify-between gap-2">
                <span className="text-stone-500">Metode Bayar</span>
                <span className="font-bold text-stone-800 text-right">
                  {formatPaymentMethodLabel(activeReceipt)}
                </span>
              </div>

              {activeReceipt.vip_until &&
                activeReceiptStatusMeta.expiryLabel && (
                  <div className="flex justify-between gap-2">
                    <span className="text-stone-500">
                      {activeReceiptStatusMeta.expiryLabel}
                    </span>
                    <span className="font-bold text-[#0e4d35] text-right">
                      {formatExpiryIndo(activeReceipt.vip_until)}
                    </span>
                  </div>
                )}
            </div>

            <div className="flex items-center justify-between pt-0.5 relative z-10">
              <span className="text-xs font-bold text-stone-600">
                TOTAL BAYAR
              </span>
              <span className="text-xl font-serif font-bold text-stone-900">
                {formatRupiah(Number(activeReceipt.amount) || 0)}
              </span>
            </div>

            <p className="text-[10px] text-center text-stone-400 leading-relaxed relative z-10">
              Simpan struk digital ini sebagai bukti transaksi resmi keanggotaan
              GYM.
            </p>
            <div className="no-print-receipt space-y-2 pt-1">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={isDownloadingPdf}
                  onClick={() => handleDownloadReceiptPdf(activeReceipt)}
                  className="bg-stone-900 hover:bg-black text-white font-bold text-xs py-3 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isDownloadingPdf ? "Menyimpan..." : "Simpan PDF"}
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="bg-stone-100 hover:bg-stone-200 text-stone-800 font-bold text-xs py-3 rounded-xl transition-colors cursor-pointer"
                >
                  Cetak
                </button>
              </div>
              <button
                type="button"
                onClick={() => setActiveReceipt(null)}
                className="w-full bg-[#0e4d35] hover:bg-[#093625] text-white font-bold text-xs py-3 rounded-xl transition-colors cursor-pointer"
              >
                Selesai
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL SYARAT & KETENTUAN */}
      {showTermsModal && (
        <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-stone-100">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div>
                <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
                  INFORMASI KEANGGOTAAN
                </span>
                <h3 className="text-lg font-serif font-bold text-stone-900">
                  Syarat &amp; Ketentuan Paket
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowTermsModal(false)}
                className="w-8 h-8 rounded-full bg-stone-100 text-stone-500 hover:bg-stone-200 flex items-center justify-center font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs text-stone-600 leading-relaxed max-h-[60vh] overflow-y-auto pr-1">
              <div className="bg-stone-50 p-3.5 rounded-2xl border border-stone-200/70">
                <strong className="text-stone-900 block mb-1">
                  1. Ketentuan Umum &amp; Persetujuan
                </strong>
                <ul className="list-disc pl-4 space-y-1">
                  <li>
                    Dengan melakukan pendaftaran, memilih paket layanan, atau
                    menyelesaikan transaksi pembayaran melalui aplikasi maupun
                    meja resepsionis, Pengguna menyatakan telah membaca,
                    memahami, dan menyetujui seluruh Syarat &amp; Ketentuan yang
                    berlaku tanpa pengecualian.
                  </li>
                  <li>
                    Keanggotaan bersifat pribadi (
                    <span className="italic">personal</span>) dan melekat pada
                    satu identitas akun terdaftar.
                  </li>
                </ul>
              </div>

              <div className="bg-stone-50 p-3.5 rounded-2xl border border-stone-200/70">
                <strong className="text-stone-900 block mb-1">
                  2. Struktur Paket, Biaya Pendaftaran &amp; Skema Perpanjangan
                </strong>
                <ul className="list-disc pl-4 space-y-1">
                  <li>
                    <strong className="text-stone-800">
                      Paket Harian / Visit (Rp 30.000 / hari):
                    </strong>{" "}
                    Pembelian sebelum pukul 23:00 WIB berlaku hingga pukul 00:00
                    WIB hari yang sama. Pembelian pertama mulai pukul 23:00 WIB
                    otomatis berlaku untuk kunjungan besok hingga pukul 00:00
                    WIB. Penumpukan pembelian berikutnya menambah{" "}
                    <strong className="text-stone-800">+1 hari</strong> per
                    transaksi (maksimal {MAX_DAILY_STACK_DAYS} hari ke depan).
                    Paket harian tidak mengaktifkan tarif Member Lama — untuk
                    membuka perpanjangan bulanan tetap wajib mendaftar Paket
                    Member Baru terlebih dahulu.
                  </li>
                  <li>
                    <strong className="text-stone-800">
                      Paket Member Baru (Rp 250.000 / bulan pertama):
                    </strong>{" "}
                    Terdiri dari{" "}
                    <strong className="text-stone-800">Rp 50.000</strong> biaya
                    pendaftaran awal serta aktivasi sistem/QR (dibayarkan satu
                    kali di awal) dan{" "}
                    <strong className="text-stone-800">Rp 200.000</strong> iuran
                    keanggotaan aktif selama 30 hari kalender pertama.
                  </li>
                  <li>
                    <strong className="text-stone-800">
                      Paket Member Lama / Perpanjangan (Rp 200.000 / bulan):
                    </strong>{" "}
                    Berlaku khusus bagi anggota yang telah terdaftar sebelumnya
                    untuk perpanjangan masa aktif selama 30 hari kalender
                    berikutnya tanpa biaya pendaftaran ulang.
                  </li>
                  <li>
                    <strong className="text-stone-800">
                      Batas Masa Tenggang (
                      <span className="italic">Grace Period</span>):
                    </strong>{" "}
                    Apabila anggota tidak melakukan perpanjangan lebih dari 30
                    (tiga puluh) hari kalender sejak tanggal kedaluwarsa paket
                    sebelumnya, status keanggotaan dianggap nonaktif permanen
                    dan pendaftaran berikutnya dikenakan tarif{" "}
                    <strong className="text-stone-800">
                      Member Baru (Rp 250.000)
                    </strong>
                    .
                  </li>
                </ul>
              </div>

              <div className="bg-stone-50 p-3.5 rounded-2xl border border-stone-200/70">
                <strong className="text-stone-900 block mb-1">
                  3. Prosedur Pembayaran, Verifikasi &amp; Bukti Transaksi
                </strong>
                <ul className="list-disc pl-4 space-y-1">
                  <li>
                    <strong className="text-stone-800">
                      Kanal Pembayaran Resmi:
                    </strong>{" "}
                    Pembayaran dapat dilakukan secara otomatis melalui Midtrans
                    (QRIS, Virtual Account, E-Wallet, Kartu) maupun secara{" "}
                    <strong className="text-stone-800">
                      Tunai (Cash di Kasir)
                    </strong>{" "}
                    dengan menunjukkan nomor invoice pada struk digital.
                  </li>
                  <li>
                    <strong className="text-stone-800">
                      Aktivasi Layanan:
                    </strong>{" "}
                    Pembayaran online aktif seketika setelah lunas; pembayaran
                    tunai aktif setelah kasir/admin mengonfirmasi penerimaan
                    uang tunai.
                  </li>
                  <li>
                    <strong className="text-stone-800">
                      Penyimpanan Bukti Bayar:
                    </strong>{" "}
                    Pengguna wajib menyimpan struk digital resmi yang tersedia
                    pada riwayat transaksi sebagai bukti sah keanggotaan.
                  </li>
                </ul>
              </div>

              <div className="bg-stone-50 p-3.5 rounded-2xl border border-stone-200/70">
                <strong className="text-stone-900 block mb-1">
                  4. Kebijakan Pembatalan &amp; Pengembalian Dana (
                  <span className="italic">No-Refund Policy</span>)
                </strong>
                <ul className="list-disc pl-4 space-y-1">
                  <li>
                    <strong className="text-stone-800">Bersifat Final:</strong>{" "}
                    Seluruh pembayaran yang telah terkonfirmasi lunas—termasuk
                    biaya pendaftaran awal, tiket kunjungan harian, maupun iuran
                    bulanan—bersifat final dan{" "}
                    <strong className="text-stone-800">
                      tidak dapat dibatalkan atau diuangkan kembali (
                      <span className="italic">refund</span>)
                    </strong>
                    .
                  </li>
                  <li>
                    <strong className="text-stone-800">
                      Pembayaran Ganda:
                    </strong>{" "}
                    Penyesuaian hanya diproses apabila terbukti terjadi
                    pendebitan ganda akibat kesalahan teknis sistem dengan
                    melampirkan bukti mutasi resmi maksimal 3 × 24 jam.
                  </li>
                </ul>
              </div>

              <div className="bg-stone-50 p-3.5 rounded-2xl border border-stone-200/70">
                <strong className="text-stone-900 block mb-1">
                  5. Larangan Pemindahtanganan &amp; Tata Tertib Fasilitas
                </strong>
                <ul className="list-disc pl-4 space-y-1">
                  <li>
                    Kode QR absensi, hak akses fasilitas gym, dan akun VIP tidak
                    dapat dipindahtangankan atau dipinjamkan kepada pihak lain.
                  </li>
                  <li>
                    Setiap anggota wajib melakukan pemindaian QR check-in saat
                    tiba, memakai pakaian olahraga layak, serta menjaga
                    kebersihan dan keselamatan penggunaan alat.
                  </li>
                </ul>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowTermsModal(false)}
              className="w-full bg-[#0e4d35] hover:bg-[#093625] text-white font-bold text-xs py-3 rounded-xl transition-all cursor-pointer"
            >
              Saya Mengerti
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
