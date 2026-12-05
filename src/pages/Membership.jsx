import React, { useState, useEffect, useCallback, useMemo } from "react";
import { supabase } from "../lib/supabaseClient";

const GRACE_PERIOD_MS = 30 * 24 * 60 * 60 * 1000; // 30 hari masa tenggang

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

// Hitung batas kedaluwarsa tepat pukul 00:00 WIB (menyambung jika paket masih aktif)
const getMidnightExpiryIso = (daysToAdd = 1, currentExpiryIso = null) => {
  const now = new Date();
  const baseDate =
    daysToAdd >= 30 &&
    currentExpiryIso &&
    new Date(currentExpiryIso).getTime() > now.getTime()
      ? new Date(currentExpiryIso)
      : now;

  const expiry = new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate() + daysToAdd,
    0,
    0,
    0,
    0,
  );
  return expiry.toISOString();
};

const formatExpiryIndo = (isoString) => {
  if (!isoString) return "-";
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return "-";
  const datePart = d.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  return `00:00 WIB (${datePart})`;
};

const getRemainingDays = (isoString) => {
  if (!isoString) return 0;
  const diffMs = new Date(isoString).getTime() - Date.now();
  if (Number.isNaN(diffMs) || diffMs <= 0) return 0;
  return Math.max(1, Math.ceil(diffMs / (24 * 60 * 60 * 1000)));
};

const resolvePlanIdFromName = (planName) => {
  const lower = String(planName || "").toLowerCase();
  if (lower.includes("member lama")) return "renewal";
  if (lower.includes("member baru")) return "new_member";
  if (lower.includes("harian")) return "daily";
  return "vip";
};

const resolvePaymentExpiryIso = (tx) => {
  if (!tx) return null;
  if (tx.vip_until) {
    const parsed = new Date(tx.vip_until);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }
  if (tx.created_at) {
    const created = new Date(tx.created_at);
    const days = Math.max(1, Number(tx.duration_days) || 30);
    const computed = new Date(
      created.getFullYear(),
      created.getMonth(),
      created.getDate() + days,
      0,
      0,
      0,
      0,
    );
    if (!Number.isNaN(computed.getTime())) return computed.toISOString();
  }
  return null;
};

export default function Membership({
  userId = "",
  isVip = false,
  setIsVip,
  accountKey = "guest",
  onActivated,
}) {
  const membershipStorageKey = `gym_membership_${accountKey}`;
  const vipStorageKey = `gym_vip_${accountKey}`;

  const [authUserId, setAuthUserId] = useState(userId || null);
  const [memberFullName, setMemberFullName] = useState("");
  const [membershipInfo, setMembershipInfo] = useState(null);
  const [isReturningMember, setIsReturningMember] = useState(false);
  const [hasPurchasedRenewal, setHasPurchasedRenewal] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState(null);
  const [invoiceCode, setInvoiceCode] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [showTermsModal, setShowTermsModal] = useState(false);
  const [paymentSuccessBanner, setPaymentSuccessBanner] = useState(null);
  const [paymentErrorBanner, setPaymentErrorBanner] = useState(null);

  useEffect(() => {
    if (userId) {
      setAuthUserId(userId);
    }
  }, [userId]);

  // Sinkronkan status VIP & deteksi otomatis paket yang dibeli user dari profiles, gym_payments, dan user_home_states
  const syncMembershipState = useCallback(async () => {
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
      let activeUid = userId || authUserId;
      if (!activeUid) {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        activeUid = user?.id || null;
        if (activeUid) setAuthUserId(activeUid);
      }

      if (activeUid) {
        const [profileRes, paymentHistoryRes, homeStateRes] = await Promise.all(
          [
            supabase
              .from("profiles")
              .select("full_name, is_vip, vip_until, is_registered_member")
              .eq("id", activeUid)
              .maybeSingle(),
            supabase
              .from("gym_payments")
              .select("plan_name, duration_days, vip_until, created_at")
              .eq("user_id", activeUid)
              .in("status", ["verified", "settlement", "capture", "paid"])
              .order("created_at", { ascending: false })
              .limit(10),
            supabase
              .from("user_home_states")
              .select("is_vip")
              .eq("user_id", activeUid)
              .maybeSingle(),
          ],
        );

        const profile = profileRes?.data;
        if (profile?.full_name) {
          setMemberFullName(profile.full_name);
        }

        const paidList = Array.isArray(paymentHistoryRes?.data)
          ? paymentHistoryRes.data
          : [];
        const latestAnyTx = paidList[0] || null;
        const latestMonthlyTx =
          paidList.find(
            (tx) =>
              tx.plan_name === "Member Baru" || tx.plan_name === "Member Lama",
          ) || null;
        const boughtRenewalBefore = paidList.some(
          (tx) => tx.plan_name === "Member Lama",
        );

        setHasPurchasedRenewal(
          boughtRenewalBefore || validLocal?.planId === "renewal",
        );

        const hasMonthlyRecord =
          Boolean(profile?.is_registered_member) || Boolean(latestMonthlyTx);
        const referenceExpiry =
          resolvePaymentExpiryIso(latestMonthlyTx) ||
          (profile?.is_registered_member ? profile?.vip_until : null);

        let eligibleForRenewal = false;
        if (hasMonthlyRecord) {
          if (!referenceExpiry) {
            eligibleForRenewal = true;
          } else {
            const expiryTime = new Date(referenceExpiry).getTime();
            eligibleForRenewal = Date.now() <= expiryTime + GRACE_PERIOD_MS;
          }
        }

        setIsReturningMember(eligibleForRenewal);

        const latestTxExpiry = resolvePaymentExpiryIso(latestAnyTx);
        const isLatestTxActive =
          Boolean(latestTxExpiry) && new Date(latestTxExpiry) > new Date();

        const validUntil =
          profile?.vip_until ||
          (isLatestTxActive ? latestTxExpiry : null) ||
          validLocal?.expiresAt ||
          null;

        const isProfileActive =
          Boolean(profile?.is_vip) &&
          (!profile?.vip_until || new Date(profile.vip_until) > new Date());
        const isHomeVipActive =
          Boolean(homeStateRes?.data?.is_vip) &&
          (!profile?.vip_until || new Date(profile.vip_until) > new Date());

        const isStillActive =
          isProfileActive || isLatestTxActive || isHomeVipActive;

        if (isStillActive) {
          if (!isProfileActive) {
            await supabase
              .from("profiles")
              .update({
                is_vip: true,
                ...(validUntil ? { vip_until: validUntil } : {}),
              })
              .eq("id", activeUid);
          }

          const resolvedPlanName =
            latestAnyTx?.plan_name ||
            validLocal?.planName ||
            (eligibleForRenewal ? "Member Baru" : "Member VIP");
          const resolvedPlanId = latestAnyTx?.plan_name
            ? resolvePlanIdFromName(latestAnyTx.plan_name)
            : validLocal?.planId || (eligibleForRenewal ? "new_member" : "vip");

          const syncedData = {
            planId: resolvedPlanId,
            planName: resolvedPlanName,
            expiresAt: validUntil,
            isVipActive: true,
          };
          setMembershipInfo(syncedData);
          localStorage.setItem(
            membershipStorageKey,
            JSON.stringify(syncedData),
          );
          localStorage.setItem(vipStorageKey, "true");
          if (!isVip && typeof setIsVip === "function") setIsVip(true);
          return;
        } else {
          localStorage.removeItem(membershipStorageKey);
          localStorage.setItem(vipStorageKey, "false");
          setMembershipInfo(null);
          if (isVip && typeof setIsVip === "function") setIsVip(false);
          return;
        }
      }
    } catch (err) {
      console.error("Info sinkronisasi membership:", err);
    }

    setMembershipInfo(validLocal);
  }, [
    userId,
    authUserId,
    membershipStorageKey,
    vipStorageKey,
    isVip,
    setIsVip,
  ]);

  useEffect(() => {
    syncMembershipState();
  }, [syncMembershipState]);

  const remainingDays = useMemo(
    () =>
      isVip && membershipInfo?.expiresAt
        ? getRemainingDays(membershipInfo.expiresAt)
        : 0,
    [isVip, membershipInfo],
  );

  // Label kategori status di kartu kanan atas sesuai paket yang dibeli user
  const accountStatusLabel = useMemo(() => {
    if (isVip && membershipInfo) {
      if (
        membershipInfo.planId === "renewal" ||
        membershipInfo.planName === "Member Lama"
      ) {
        return "MEMBER LAMA";
      }
      if (
        membershipInfo.planId === "daily" ||
        membershipInfo.planName === "Harian (Visit)"
      ) {
        return "HARIAN (VISIT)";
      }
      return "MEMBER BARU";
    }
    if (hasPurchasedRenewal) return "MEMBER LAMA";
    if (isReturningMember) return "MEMBER BARU";
    return "BELUM TERDAFTAR";
  }, [isVip, membershipInfo, hasPurchasedRenewal, isReturningMember]);

  // Cek apakah user sedang memiliki paket bulanan aktif (untuk mencegah tertimpa paket harian)
  const hasActiveMonthlyPlan = useMemo(() => {
    if (!isVip || !membershipInfo?.expiresAt) return false;
    if (new Date(membershipInfo.expiresAt).getTime() <= Date.now())
      return false;
    return (
      membershipInfo.planId === "new_member" ||
      membershipInfo.planId === "renewal" ||
      remainingDays > 1
    );
  }, [isVip, membershipInfo, remainingDays]);

  const formatRupiah = (amount) =>
    new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      maximumFractionDigits: 0,
    }).format(amount);

  const handleOpenCheckout = (plan) => {
    const randomCode = `GYM-${plan.id.toUpperCase()}-${Date.now().toString().slice(-6)}`;
    setInvoiceCode(randomCode);
    setPaymentErrorBanner(null);
    setSelectedPlan(plan);
  };

  // Proses pembayaran via Supabase Edge Function + Midtrans Snap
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
            gross_amount: selectedPlan.price,
            plan_name: selectedPlan.name,
            customer_email: user?.email || "member@gymplatform.id",
          },
        });

      if (invokeError) {
        let detailedMessage = invokeError.message;
        try {
          if (invokeError.context) {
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
        throw new Error(detailedMessage);
      }

      if (!tokenData?.token) {
        throw new Error(
          tokenData?.error || "Token transaksi Midtrans tidak diterima.",
        );
      }

      const planToActivate = selectedPlan;
      const currentInvoice = invoiceCode;
      setSelectedPlan(null);

      window.snap.pay(tokenData.token, {
        onSuccess: async (result) => {
          const now = new Date();
          const expiredDateIso = getMidnightExpiryIso(
            planToActivate.durationDays,
            membershipInfo?.expiresAt,
          );
          const becomesRegisteredMember =
            planToActivate.id === "new_member" ||
            planToActivate.id === "renewal" ||
            isReturningMember;

          const { error: profileUpdateErr } = await supabase
            .from("profiles")
            .update({
              is_vip: true,
              vip_until: expiredDateIso,
              is_registered_member: becomesRegisteredMember,
              updated_at: now.toISOString(),
            })
            .eq("id", activeUid);

          if (profileUpdateErr) {
            await supabase
              .from("profiles")
              .update({
                is_vip: true,
                vip_until: expiredDateIso,
              })
              .eq("id", activeUid);
          }

          const { error: payLogError } = await supabase
            .from("gym_payments")
            .insert({
              user_id: activeUid,
              order_id: result?.order_id || orderId,
              member_name:
                memberFullName ||
                user?.user_metadata?.full_name ||
                user?.email ||
                "Member Gym",
              plan_name: planToActivate.name,
              duration_days: planToActivate.durationDays,
              amount: planToActivate.price,
              status: result?.transaction_status || "settlement",
              payment_type: result?.payment_type || "midtrans_snap",
              payment_method: result?.payment_type || "Midtrans",
              vip_until: expiredDateIso,
            });

          if (payLogError) {
            console.error("Gagal mencatat riwayat pembayaran:", payLogError);
          }

          const newMembershipData = {
            planId: planToActivate.id,
            planName: planToActivate.name,
            amountPaid: planToActivate.price,
            paymentMethod: result?.payment_type || "midtrans",
            invoiceCode: currentInvoice,
            activatedAt: now.toISOString(),
            expiresAt: expiredDateIso,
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
          if (planToActivate.id === "renewal") setHasPurchasedRenewal(true);

          if (typeof setIsVip === "function") {
            setIsVip(true);
          }
          if (typeof onActivated === "function") {
            onActivated();
          }
          window.dispatchEvent(new Event("gym_home_local_change"));
          window.dispatchEvent(new Event("gym_home_sync"));
          window.dispatchEvent(new Event("gym_membership_updated"));

          setPaymentSuccessBanner(
            `Pembayaran ${planToActivate.name} (${currentInvoice}) berhasil! Akun aktif sebagai Member VIP hingga ${formatExpiryIndo(expiredDateIso)}.`,
          );
          setIsProcessing(false);
        },
        onPending: () => {
          setPaymentErrorBanner(
            "Transaksi masih menunggu pembayaran di Midtrans.",
          );
          setIsProcessing(false);
        },
        onError: () => {
          setPaymentErrorBanner(
            "Pembayaran gagal diproses oleh Midtrans. Silakan coba kembali.",
          );
          setIsProcessing(false);
        },
        onClose: () => {
          setIsProcessing(false);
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
  const projectedExpiryIso = useMemo(() => {
    if (!selectedPlan) return null;
    return getMidnightExpiryIso(
      selectedPlan.durationDays,
      membershipInfo?.expiresAt,
    );
  }, [selectedPlan, membershipInfo]);

  return (
    <div className="space-y-6 font-sans text-stone-900 pb-12 max-w-6xl mx-auto">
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
            isVip && membershipInfo
              ? "bg-emerald-50 border-emerald-200"
              : "bg-white border-stone-200/80"
          }`}
        >
          <span
            className={`w-2.5 h-2.5 rounded-full ${
              isVip && membershipInfo
                ? "bg-[#0e4d35] animate-pulse"
                : "bg-stone-400"
            }`}
          />
          <div>
            <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">
              STATUS AKUN ·{" "}
              <span className="text-[#0e4d35]">{accountStatusLabel}</span>
            </span>
            <span className="text-xs font-bold text-stone-900">
              {isVip && membershipInfo ? (
                <>
                  {membershipInfo.planName}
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
              ) : isReturningMember ? (
                "Terdaftar (Bebas Biaya Registrasi)"
              ) : (
                "Member Gratis (Belum Terdaftar Bulanan)"
              )}
            </span>
          </div>
        </div>
      </div>

      {/* NOTIFIKASI BERHASIL BAYAR */}
      {paymentSuccessBanner && (
        <div className="bg-[#0e382b] text-white rounded-2xl px-5 py-3.5 flex items-center justify-between gap-3 shadow-sm">
          <div className="flex items-center space-x-2.5 text-xs font-semibold">
            <span className="w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-300 flex items-center justify-center font-bold">
              ✓
            </span>
            <span>{paymentSuccessBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setPaymentSuccessBanner(null)}
            className="text-xs text-emerald-200 hover:text-white font-bold cursor-pointer"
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
            Boolean(isVip) && membershipInfo?.planId === plan.id;

          const isLockedByTier =
            (plan.id === "renewal" && !isReturningMember) ||
            (plan.id === "new_member" && isReturningMember) ||
            (plan.id === "daily" && hasActiveMonthlyPlan);

          const isDisabled =
            isProcessing ||
            isLockedByTier ||
            (plan.id === "daily" && isCurrentActivePlan);

          let buttonLabel = plan.buttonText;
          if (plan.id === "renewal" && !isReturningMember) {
            buttonLabel = "Khusus Member Terdaftar";
          } else if (plan.id === "new_member" && isReturningMember) {
            buttonLabel = "Sudah Terdaftar Member";
          } else if (plan.id === "daily" && hasActiveMonthlyPlan) {
            buttonLabel = "Termasuk Paket Bulanan";
          } else if (
            plan.id === "renewal" &&
            isReturningMember &&
            hasActiveMonthlyPlan
          ) {
            buttonLabel = "Perpanjang (+30 Hari)";
          } else if (isCurrentActivePlan) {
            buttonLabel =
              plan.id === "daily"
                ? "Paket Anda saat ini"
                : "Perpanjang (+30 Hari)";
          }

          if (plan.highlighted) {
            return (
              <div
                key={plan.id}
                className={`bg-[#0e382b] text-white rounded-3xl p-7 border border-emerald-950 shadow-lg flex flex-col justify-between space-y-6 relative overflow-hidden ${
                  isLockedByTier ? "opacity-75" : ""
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
                    ) : !isReturningMember ? (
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
                isLockedByTier ? "opacity-75" : "hover:shadow-md"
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
                      Aktif
                    </span>
                  ) : plan.id === "renewal" && isReturningMember ? (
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

      {/* BANNER BAWAH: PEMBAYARAN MIDTRANS & SYARAT KETENTUAN */}
      <div className="bg-white rounded-3xl p-6 border border-stone-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
            PEMBAYARAN OTOMATIS
          </span>
          <h3 className="text-lg sm:text-xl font-serif font-bold text-stone-900">
            Transfer, e-wallet, Kartu, atau QRIS
          </h3>
          <p className="text-xs text-stone-500 font-medium">
            Terintegrasi langsung dengan Midtrans Payment Gateway. Status VIP
            aktif otomatis seketika setelah pembayaran terkonfirmasi.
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

      {/* MODAL KONFIRMASI PEMBAYARAN MIDTRANS */}
      {selectedPlan && (
        <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-stone-100">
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

            {/* RINCIAN HARGA */}
            <div className="bg-stone-50 rounded-2xl p-4 border border-stone-200/80 space-y-2 text-xs">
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
                  <span>Masa Aktif Baru</span>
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

            {selectedPlan.durationDays >= 30 && remainingDays > 0 && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-2xl px-3.5 py-2.5 text-[11px] text-[#0e4d35] font-medium">
                Sisa masa aktif saat ini (<strong>{remainingDays} hari</strong>)
                tidak akan hangus — durasi <strong>+30 hari</strong> akan
                langsung ditambahkan ke tanggal kedaluwarsa Anda.
              </div>
            )}

            <p className="text-[11px] text-stone-500 leading-relaxed">
              Klik tombol di bawah untuk membuka jendela pembayaran resmi{" "}
              <strong className="text-stone-800">Midtrans</strong> (mendukung
              Kartu Kredit/Debit, Virtual Account Bank, E-Wallet, dan QRIS).
            </p>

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
                onClick={handleMidtransPayment}
                className="flex-1 bg-[#0e4d35] hover:bg-[#093625] text-white font-bold text-xs py-3 rounded-xl shadow-sm transition-all cursor-pointer disabled:opacity-50"
              >
                {isProcessing ? "Membuka Midtrans..." : "Bayar & Konfirmasi ✓"}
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
                    Berlaku untuk satu (1) kali kunjungan pada tanggal aktivasi
                    hingga pukul 00:00 WIB pada hari yang sama, kemudian
                    otomatis kembali ke status Member Gratis.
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
                    Pembayaran diproses otomatis melalui gerbang pembayaran
                    resmi Midtrans (QRIS, Virtual Account / Transfer Bank,
                    E-Wallet, dan Kartu Kredit/Debit).
                  </li>
                  <li>
                    <strong className="text-stone-800">
                      Ketepatan Nominal &amp; Invoice:
                    </strong>{" "}
                    Pengguna wajib memastikan nominal pembayaran sesuai total
                    tagihan serta nomor invoice yang tertera. Kesalahan nominal
                    transfer atau pengiriman dana ke luar kanal resmi bukan
                    tanggung jawab pengelola.
                  </li>
                  <li>
                    <strong className="text-stone-800">
                      Aktivasi Layanan:
                    </strong>{" "}
                    Status member dan akses fitur VIP (Pelatih AI, Rencana
                    Makan, serta Laporan Progres PDF) aktif otomatis seketika
                    setelah pembayaran terkonfirmasi lunas oleh sistem.
                  </li>
                  <li>
                    <strong className="text-stone-800">
                      Penyimpanan Bukti Bayar:
                    </strong>{" "}
                    Pengguna wajib menyimpan bukti transaksi resmi (tangkapan
                    layar pembayaran berhasil) sebagai dasar verifikasi jika
                    terjadi gangguan jaringan.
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
                      tidak dapat dibatalkan, ditarik kembali (
                      <span className="italic">refund</span>), atau diuangkan
                      kembali
                    </strong>{" "}
                    dengan alasan apa pun (termasuk ketidakhadiran atau
                    perubahan jadwal pribadi).
                  </li>
                  <li>
                    <strong className="text-stone-800">
                      Pembayaran Ganda:
                    </strong>{" "}
                    Pengajuan penyesuaian hanya dapat diproses apabila terbukti
                    terjadi pendebitan ganda (
                    <span className="italic">double payment</span>) akibat
                    kesalahan teknis sistem dengan melampirkan bukti mutasi
                    rekening resmi maksimal 3 × 24 jam setelah transaksi.
                  </li>
                </ul>
              </div>

              <div className="bg-stone-50 p-3.5 rounded-2xl border border-stone-200/70">
                <strong className="text-stone-900 block mb-1">
                  5. Larangan Pemindahtanganan &amp; Penyalahgunaan Akun
                </strong>
                <ul className="list-disc pl-4 space-y-1">
                  <li>
                    Kode QR absensi, hak akses fasilitas gym, dan akun VIP{" "}
                    <strong className="text-stone-800">
                      tidak dapat dipindahtangankan, dijual, disewakan, atau
                      dipinjamkan
                    </strong>{" "}
                    kepada pihak lain.
                  </li>
                  <li>
                    Apabila ditemukan penggunaan satu akun atau kode QR oleh
                    lebih dari satu orang, pengelola berhak membekukan atau
                    mencabut status keanggotaan secara sepihak tanpa
                    pengembalian dana.
                  </li>
                </ul>
              </div>

              <div className="bg-stone-50 p-3.5 rounded-2xl border border-stone-200/70">
                <strong className="text-stone-900 block mb-1">
                  6. Masa Aktif, Kedaluwarsa &amp; Penangguhan Sementara (
                  <span className="italic">Freeze</span>)
                </strong>
                <ul className="list-disc pl-4 space-y-1">
                  <li>
                    Masa aktif paket bulanan (30 hari kalender) berjalan terus
                    sejak tanggal aktivasi dan tidak diperpanjang otomatis
                    akibat ketidakhadiran anggota maupun hari libur
                    nasional/operasional.
                  </li>
                  <li>
                    <strong className="text-stone-800">
                      Pengajuan <span className="italic">Freeze</span>:
                    </strong>{" "}
                    Penangguhan masa aktif hanya dapat diajukan langsung kepada
                    admin dengan alasan medis serius yang dibuktikan melalui
                    surat keterangan dokter resmi, maksimal 1 (satu) kali dalam
                    satu periode keanggotaan.
                  </li>
                </ul>
              </div>

              <div className="bg-stone-50 p-3.5 rounded-2xl border border-stone-200/70">
                <strong className="text-stone-900 block mb-1">
                  7. Tata Tertib Fasilitas, Keselamatan &amp; Pencabutan Hak
                  Akses
                </strong>
                <ul className="list-disc pl-4 space-y-1">
                  <li>
                    Setiap anggota wajib melakukan pemindaian (
                    <span className="italic">scan</span>) QR check-in saat tiba
                    di lokasi, menggunakan pakaian dan sepatu olahraga yang
                    layak, serta menjaga kebersihan dan keutuhan peralatan gym.
                  </li>
                  <li>
                    Pengguna bertanggung jawab penuh atas kondisi kesehatan
                    fisik pribadi selama berlatih. Pengelola tidak bertanggung
                    jawab atas cedera akibat kelalaian penggunaan alat atau
                    pelanggaran instruksi keselamatan.
                  </li>
                  <li>
                    Pengelola berhak mencabut status keanggotaan dan melarang
                    akses masuk secara sepihak apabila anggota terbukti merusak
                    fasilitas, bertindak tidak tertib, mengganggu kenyamanan
                    anggota lain, atau memanipulasi bukti pembayaran, tanpa
                    kewajiban pengembalian sisa biaya keanggotaan.
                  </li>
                </ul>
              </div>

              <div className="bg-stone-50 p-3.5 rounded-2xl border border-stone-200/70">
                <strong className="text-stone-900 block mb-1">
                  8. Layanan Digital &amp; Perubahan Ketentuan
                </strong>
                <ul className="list-disc pl-4 space-y-1">
                  <li>
                    Rekomendasi latihan maupun perhitungan nutrisi dari fitur AI
                    berfungsi sebagai panduan informasi kebugaran umum dan bukan
                    merupakan diagnosis atau resep medis.
                  </li>
                  <li>
                    Pengelola berhak melakukan pembaruan sistem serta
                    penyesuaian tarif maupun Syarat &amp; Ketentuan
                    sewaktu-waktu melalui pemberitahuan resmi di aplikasi atau
                    area gym. Perubahan tarif tidak berlaku surut bagi paket
                    yang sudah lunas dan sedang berjalan.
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
