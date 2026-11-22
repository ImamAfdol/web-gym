import React, { useState, useEffect } from "react";
import { supabase } from "../lib/supabaseClient";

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
    grantsVip: false,
    buttonText: "Pilih paket harian",
    features: [
      "Akses penuh seluruh alat gym 1 hari",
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
    grantsVip: true,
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
    grantsVip: true,
    buttonText: "Daftar member baru",
    features: [
      "Include biaya pendaftaran & aktivasi kartu QR",
      "Akses gym penuh 30 hari pertama",
      "Semua fitur VIP (Pelatih AI & Nutrisi)",
      "Bulan berikutnya cukup bayar Rp 200rb/bln",
    ],
  },
];

export default function Membership({
  isVip = false,
  setIsVip,
  accountKey = "guest",
}) {
  const [membershipInfo, setMembershipInfo] = useState(() => {
    try {
      const saved = localStorage.getItem(`gym_membership_${accountKey}`);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [selectedPlan, setSelectedPlan] = useState(null);
  const [paymentMethod, setPaymentMethod] = useState("qris"); // "qris" | "transfer" | "cashier"
  const [invoiceCode, setInvoiceCode] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [showTermsModal, setShowTermsModal] = useState(false);
  const [paymentSuccessBanner, setPaymentSuccessBanner] = useState(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(`gym_membership_${accountKey}`);
      setMembershipInfo(saved ? JSON.parse(saved) : null);
    } catch {
      setMembershipInfo(null);
    }
  }, [accountKey]);

  const formatRupiah = (amount) =>
    new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      maximumFractionDigits: 0,
    }).format(amount);

  const handleOpenCheckout = (plan) => {
    const randomCode = `GYM-${Date.now().toString().slice(-6)}`;
    setInvoiceCode(randomCode);
    setPaymentMethod("qris");
    setSelectedPlan(plan);
  };

  // Konfirmasi pembayaran & aktifkan status membership/VIP
  const handleConfirmPayment = async () => {
    if (!selectedPlan) return;
    setIsProcessing(true);

    const now = new Date();
    const expiredDate = new Date(
      now.getTime() + selectedPlan.durationDays * 24 * 60 * 60 * 1000,
    );

    const newMembershipData = {
      planId: selectedPlan.id,
      planName: selectedPlan.name,
      amountPaid: selectedPlan.price,
      paymentMethod,
      invoiceCode,
      activatedAt: now.toISOString(),
      expiresAt: expiredDate.toISOString(),
      isRegisteredMember:
        selectedPlan.id === "new_member" ||
        selectedPlan.id === "renewal" ||
        Boolean(membershipInfo?.isRegisteredMember),
      isVipActive: selectedPlan.grantsVip,
    };

    try {
      localStorage.setItem(
        `gym_membership_${accountKey}`,
        JSON.stringify(newMembershipData),
      );
      setMembershipInfo(newMembershipData);

      if (typeof setIsVip === "function" && selectedPlan.grantsVip) {
        setIsVip(true);
      }

      // Sinkronkan riwayat transaksi ke Supabase jika user sedang login
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user) {
        await supabase.from("membership_transactions").insert({
          user_id: user.id,
          invoice_code: invoiceCode,
          plan_id: selectedPlan.id,
          plan_name: selectedPlan.name,
          amount: selectedPlan.price,
          payment_method: paymentMethod,
          status: "paid",
          expires_at: expiredDate.toISOString(),
        });
      }
    } catch (err) {
      console.error("Info sinkronisasi membership:", err);
    } finally {
      setIsProcessing(false);
      setPaymentSuccessBanner(
        `Pembayaran ${selectedPlan.name} (${invoiceCode}) berhasil dikonfirmasi!`,
      );
      setSelectedPlan(null);
    }
  };

  // URL generator QRIS dinamis berdasarkan nomor invoice & nominal paket
  const getQrImageUrl = () => {
    if (!selectedPlan) return "";
    const qrPayload = `QRIS-GYM|INV:${invoiceCode}|PAKET:${selectedPlan.id.toUpperCase()}|NOMINAL:${selectedPlan.price}`;
    return `https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=8&data=${encodeURIComponent(
      qrPayload,
    )}`;
  };

  return (
    <div className="space-y-6 font-sans text-stone-900 pb-12 max-w-6xl mx-auto">
      {/* HEADER HALAMAN (TANPA TAB NAVIGASI ATAS) */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
            MEMBERSHIP VIP & HARGA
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

        {/* BADGE STATUS KEANGGOTAAN AKTIF */}
        {(membershipInfo || isVip) && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl px-4 py-2.5 flex items-center space-x-3 shrink-0">
            <span className="w-2.5 h-2.5 rounded-full bg-[#0e4d35] animate-pulse" />
            <div>
              <span className="text-[10px] font-bold text-emerald-800 uppercase tracking-wider block">
                STATUS AKTIF SAAT INI
              </span>
              <span className="text-xs font-bold text-stone-900">
                {membershipInfo?.planName || "Member VIP Aktif"}
                {membershipInfo?.expiresAt && (
                  <span className="text-stone-500 font-medium">
                    {" "}
                    · s.d.{" "}
                    {new Date(membershipInfo.expiresAt).toLocaleDateString(
                      "id-ID",
                      {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      },
                    )}
                  </span>
                )}
              </span>
            </div>
          </div>
        )}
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

      {/* GRID 3 KARTU PAKET HARGA */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-1 items-stretch">
        {MEMBERSHIP_PLANS.map((plan) => {
          const isCurrentActivePlan = membershipInfo?.planId === plan.id;

          if (plan.highlighted) {
            // KARTU HIGHLIGHT HIJAU TUA (MEMBER BARU 250RB INCLUDE PENDAFTARAN)
            return (
              <div
                key={plan.id}
                className="bg-[#0e382b] text-white rounded-3xl p-7 border border-emerald-950 shadow-lg flex flex-col justify-between space-y-6 relative overflow-hidden"
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-block bg-[#D4AF37] text-stone-950 text-[10px] font-black px-3 py-1 rounded-full uppercase tracking-wider">
                      {plan.badge}
                    </span>
                    {isCurrentActivePlan && (
                      <span className="text-[10px] font-bold text-emerald-300 bg-emerald-950/80 px-2.5 py-1 rounded-full border border-emerald-700/60">
                        Paket Aktif
                      </span>
                    )}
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
                  onClick={() => handleOpenCheckout(plan)}
                  className="w-full bg-[#D4AF37] hover:bg-[#c39f2e] text-stone-950 font-bold text-xs py-3.5 rounded-2xl shadow-sm transition-all cursor-pointer"
                >
                  {isCurrentActivePlan
                    ? "Perpanjang Paket Ini"
                    : plan.buttonText}
                </button>
              </div>
            );
          }

          // KARTU PUTIH STANDAR (HARIAN 30RB & MEMBER LAMA 200RB)
          return (
            <div
              key={plan.id}
              className="bg-white rounded-3xl p-7 border border-stone-200/80 shadow-xs hover:shadow-md transition-all flex flex-col justify-between space-y-6"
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

                  {isCurrentActivePlan && (
                    <span className="text-[10px] font-bold text-[#0e4d35] bg-emerald-100 px-2.5 py-0.5 rounded-full">
                      Aktif
                    </span>
                  )}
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
                onClick={() => handleOpenCheckout(plan)}
                className={`w-full font-bold text-xs py-3.5 rounded-2xl transition-all cursor-pointer ${
                  plan.id === "renewal"
                    ? "bg-[#0e4d35] hover:bg-[#093625] text-white shadow-2xs"
                    : "bg-[#F3EFEA] hover:bg-stone-200/80 text-stone-800 border border-stone-200/80"
                }`}
              >
                {isCurrentActivePlan ? "Paket Anda saat ini" : plan.buttonText}
              </button>
            </div>
          );
        })}
      </div>

      {/* BANNER BAWAH: PEMBAYARAN QRIS / TRANSFER / E-WALLET & SYARAT KETENTUAN */}
      <div className="bg-white rounded-3xl p-6 border border-stone-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
            PEMBAYARAN
          </span>
          <h3 className="text-lg sm:text-xl font-serif font-bold text-stone-900">
            Transfer, e-wallet, atau QRIS
          </h3>
          <p className="text-xs text-stone-500 font-medium">
            Mendukung pembayaran QRIS instan (Midtrans / E-Wallet / M-Banking).
            Perpanjangan bulanan dapat diatur manual tanpa biaya daftar ulang.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowTermsModal(true)}
          className="bg-[#112217] hover:bg-black text-white text-xs font-bold px-5 py-3 rounded-2xl transition-all cursor-pointer shrink-0"
        >
          Lihat syarat & ketentuan
        </button>
      </div>

      {/* MODAL CHECKOUT PEMBAYARAN & QRIS */}
      {selectedPlan && (
        <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-stone-100 max-h-[90vh] overflow-y-auto">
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
                    ? "Tiket Akses Harian (1 Hari)"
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

              <div className="pt-2 border-t border-stone-200 flex justify-between items-center">
                <span className="font-bold text-stone-900">Total Tagihan</span>
                <span className="text-base font-serif font-bold text-[#0e4d35]">
                  {formatRupiah(selectedPlan.price)}
                </span>
              </div>
            </div>

            {/* PILIHAN METODE PEMBAYARAN */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-bold text-stone-700 block">
                Metode Pembayaran
              </span>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: "qris", label: "QRIS Instan" },
                  { id: "transfer", label: "Transfer Bank" },
                  { id: "cashier", label: "Bayar di Kasir" },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPaymentMethod(m.id)}
                    className={`py-2 px-2.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      paymentMethod === m.id
                        ? "bg-[#0e4d35] text-white border-[#0e4d35]"
                        : "bg-stone-50 hover:bg-stone-100 text-stone-700 border-stone-200"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {/* TAMPILAN QRIS / TRANSFER / KASIR */}
            {paymentMethod === "qris" && (
              <div className="bg-emerald-50/60 border border-emerald-200 rounded-2xl p-4 text-center space-y-2.5">
                <span className="inline-block text-[10px] font-black text-[#0e4d35] bg-white border border-emerald-200 px-3 py-0.5 rounded-full uppercase tracking-wider">
                  SCAN QRIS · SEMUA E-WALLET & M-BANKING
                </span>
                <div className="bg-white p-3 rounded-2xl inline-block border border-stone-200 shadow-2xs">
                  <img
                    src={getQrImageUrl()}
                    alt="QRIS Pembayaran Gym"
                    className="w-44 h-44 object-contain mx-auto"
                  />
                </div>
                <p className="text-[11px] text-stone-600 leading-relaxed">
                  Scan kode QR di atas menggunakan GoPay, OVO, DANA, ShopeePay,
                  atau Mobile Banking sesuai nominal{" "}
                  <strong className="text-stone-900">
                    {formatRupiah(selectedPlan.price)}
                  </strong>
                  .
                </p>
              </div>
            )}

            {paymentMethod === "transfer" && (
              <div className="bg-stone-50 border border-stone-200 rounded-2xl p-4 space-y-2 text-xs">
                <span className="text-[10px] font-bold text-stone-400 uppercase block">
                  REKENING VIRTUAL / TRANSFER GYM
                </span>
                <div className="bg-white p-3 rounded-xl border border-stone-200 flex items-center justify-between">
                  <div>
                    <span className="font-bold text-stone-900 block">
                      BCA · 8820-1928-4410
                    </span>
                    <span className="text-[11px] text-stone-500">
                      a.n. Pusat Kebugaran Gym
                    </span>
                  </div>
                  <span className="text-[10px] font-bold bg-emerald-50 text-[#0e4d35] px-2.5 py-1 rounded-lg">
                    Otomatis
                  </span>
                </div>
              </div>
            )}

            {paymentMethod === "cashier" && (
              <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-4 text-xs text-amber-950 space-y-1">
                <span className="font-bold block">
                  Tunjukkan Kode Invoice #{invoiceCode} ke Resepsionis
                </span>
                <p className="text-[11px] text-amber-900/80 leading-relaxed">
                  Lakukan pembayaran tunai atau EDC sebesar{" "}
                  <strong>{formatRupiah(selectedPlan.price)}</strong> di meja
                  resepsionis gym sebelum memulai latihan.
                </p>
              </div>
            )}

            <div className="pt-1 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedPlan(null)}
                className="flex-1 bg-stone-100 hover:bg-stone-200 text-stone-800 font-bold text-xs py-3 rounded-xl transition-all cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isProcessing}
                onClick={handleConfirmPayment}
                className="flex-1 bg-[#0e4d35] hover:bg-[#093625] text-white font-bold text-xs py-3 rounded-xl shadow-sm transition-all cursor-pointer"
              >
                {isProcessing ? "Memproses..." : "Konfirmasi Sudah Bayar ✓"}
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
                  Syarat & Ketentuan Paket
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
                    hingga jam operasional gym berakhir pada hari yang sama.
                    Tidak dikenakan biaya pendaftaran dan tidak mengaktifkan
                    fitur VIP jangka panjang.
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
                    Pembayaran hanya diakui sah apabila dilakukan melalui metode
                    di sistem aplikasi (QRIS, Virtual Account / Transfer Bank
                    resmi pengelola) atau tunai/EDC langsung di meja kasir gym.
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
                    Makan, serta Laporan Progres PDF) aktif setelah pembayaran
                    terkonfirmasi oleh sistem atau petugas kasir.
                  </li>
                  <li>
                    <strong className="text-stone-800">
                      Penyimpanan Bukti Bayar:
                    </strong>{" "}
                    Pengguna wajib menyimpan bukti transaksi resmi (tangkapan
                    layar pembayaran berhasil atau struk kasir) sebagai dasar
                    verifikasi jika terjadi gangguan jaringan atau keterlambatan
                    sinkronisasi.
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
