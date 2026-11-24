import React, { useState } from "react";

// ==================== 📋 DATA PANDUAN MEMULAI (4 LANGKAH) ====================
const FIRST_DAY_STEPS = [
  {
    step: 1,
    title: "Absen dengan QR di pintu masuk.",
    detail:
      "Buka menu Absensi & QR Gym saat tiba di lokasi untuk mencatat kehadiran dan memantau kepadatan.",
  },
  {
    step: 2,
    title: "Pilih alat dari katalog, lalu tekan Mulai.",
    detail:
      "Gunakan daftar gerakan di menu Latihan atau konsultasikan pilihan alat awal kepada Coach di lokasi.",
  },
  {
    step: 3,
    title: "Catat set atau durasi, lalu lanjut ke alat berikutnya.",
    detail:
      "Simpan beban dan repetisi setiap latihan agar progres mingguan tercatat otomatis.",
  },
  {
    step: 4,
    title: "Selesaikan sesi untuk menambah streak.",
    detail:
      "Akhiri sesi latihan untuk menyalakan api konsistensi harianmu di halaman Home.",
  },
];

// ==================== 📋 DATA ENAM ATURAN UTAMA ====================
const SIX_MAIN_RULES = [
  {
    number: 1,
    tag: "Kebersihan",
    title: "Bawa handuk",
    desc: "Lap keringat dari alat setelah dipakai.",
    extra:
      "Alasi sandaran bangku dengan handuk pribadi selama berlatih agar lapisan bantalan tetap higienis dan tidak licin.",
  },
  {
    number: 2,
    tag: "Ketertiban",
    title: "Kembalikan beban",
    desc: "Taruh barbel dan plate di tempatnya.",
    extra:
      "Susun dumbbell sesuai urutan berat di rak dan kosongkan pelat beban dari mesin plate-loaded setelah set terakhir selesai.",
  },
  {
    number: 3,
    tag: "Wajib",
    title: "Sepatu olahraga",
    desc: "Wajib dipakai di area latihan.",
    extra:
      "Gunakan sepatu olahraga tertutup dengan sol bersih dan kering. Dilarang berlatih memakai sandal jepit atau bertelanjang kaki.",
  },
  {
    number: 4,
    tag: "Etika",
    title: "Hormati antrean",
    desc: "Gantian alat saat ramai, maksimal sesuai durasi.",
    extra:
      "Terapkan sistem bergantian (work-in) saat jeda antar set dan batasi kardio maksimal 30 menit apabila ada member menunggu.",
  },
  {
    number: 5,
    tag: "Keselamatan",
    title: "Gunakan spotter",
    desc: "Minta bantuan saat angkat beban berat.",
    extra:
      "Selalu pasang pengunci barbel (safety collar) di kedua ujung dan minta pendampingan Coach atau member lain saat mencoba beban maksimal.",
  },
  {
    number: 6,
    tag: "Higienitas",
    title: "Jaga kebersihan",
    desc: "Buang sampah dan bawa botol minum sendiri.",
    extra:
      "Hanya botol minum tertutup rapat yang diperbolehkan masuk ke area alat. Dilarang merokok, vape, atau membawa makanan di dalam ruang latihan.",
  },
];

// ==================== 📋 KETENTUAN LENGKAP TAMBAHAN (OPSIONAL DIBUKA) ====================
const EXTENDED_POLICY_GROUPS = [
  {
    heading: "Keselamatan Alat & Fasilitas",
    items: [
      "Turunkan dumbbell, barbel, dan beban mesin secara terkontrol—dilarang membanting beban ke lantai.",
      "Pasang klip pengaman treadmill sebelum menyalakan mesin dan tunggu sabuk berhenti total sebelum turun.",
      "Loker hanya digunakan selama durasi latihan; kosongkan kembali loker sebelum meninggalkan gym.",
      "Segera laporkan kepada Owner/Personal Trainer apabila menemukan kabel alat terkelupas atau baut longgar.",
    ],
  },
  {
    heading: "Keanggotaan, Kesehatan & Sanksi",
    items: [
      "Akun keanggotaan dan kode QR bersifat pribadi serta tidak dapat dipinjamkan kepada orang lain.",
      "Informasikan riwayat cedera atau kondisi medis khusus kepada pelatih sebelum memulai program beban.",
      "Pelanggaran ringan (lupa handuk, tidak re-rack beban) dikenai teguran lisan persuasif di lokasi.",
      "Perusakan alat secara sengaja atau pelanggaran berat berulang dapat berakibat pencabutan akses membership.",
    ],
  },
];

export default function Rules({ setActiveMenu }) {
  const [expandedRuleNum, setExpandedRuleNum] = useState(null);
  const [showExtendedRules, setShowExtendedRules] = useState(false);

  return (
    <div className="max-w-6xl mx-auto font-sans text-stone-900 pb-14 space-y-8">
      {/* ==================== 1. HEADER HALAMAN ==================== */}
      <header className="space-y-2 pt-1">
        <span className="text-[11px] font-bold text-[#0e4d35] uppercase tracking-[0.18em] block">
          PANDUAN &amp; TATA TERTIB
        </span>
        <h1 className="text-3xl sm:text-5xl font-serif font-bold text-stone-900 tracking-tight leading-tight">
          Latihan nyaman{" "}
          <span className="italic font-serif font-normal text-[#0e4d35]">
            bersama.
          </span>
        </h1>
        <p className="text-xs sm:text-sm text-stone-500 font-medium max-w-2xl leading-relaxed">
          Panduan singkat untuk pemula dan aturan agar semua member nyaman.
        </p>
      </header>

      {/* ==================== 2. DUA KOLOM UTAMA (PANDUAN MEMULAI & ENAM ATURAN UTAMA) ==================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* KOLOM KIRI: PANDUAN MEMULAI (5 KOLOM DESKTOP) */}
        <section className="lg:col-span-5 bg-[#FCFBF9] rounded-3xl p-6 sm:p-8 border border-stone-200/75 shadow-2xs flex flex-col justify-between space-y-7">
          <div className="space-y-6">
            <div className="space-y-1.5">
              <span className="text-[10px] font-bold text-stone-400 uppercase tracking-[0.16em] block">
                PANDUAN MEMULAI
              </span>
              <h2 className="text-2xl font-serif font-bold text-stone-900 tracking-tight">
                Hari pertama di gym
              </h2>
            </div>

            {/* DAFTAR 4 LANGKAH DENGAN GARIS ALUR VERTIKAL */}
            <ol className="relative space-y-5">
              {FIRST_DAY_STEPS.map((item, idx) => {
                const isLast = idx === FIRST_DAY_STEPS.length - 1;
                return (
                  <li
                    key={item.step}
                    className="relative flex items-start gap-4"
                  >
                    {!isLast && (
                      <span
                        aria-hidden="true"
                        className="absolute left-3.5 top-8 bottom-[-18px] w-px bg-emerald-900/15"
                      />
                    )}

                    <span className="relative z-10 w-7 h-7 rounded-full bg-[#0e4d35] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 shadow-2xs">
                      {item.step}
                    </span>

                    <div className="space-y-1">
                      <p className="text-xs sm:text-sm font-bold text-stone-800 leading-snug">
                        {item.title}
                      </p>
                      <p className="text-xs text-stone-500 leading-relaxed">
                        {item.detail}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>

          {/* CATATAN JADWAL SESI LATIHAN */}
          <div className="pt-5 border-t border-stone-200/70 space-y-1">
            <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-wider block">
              JADWAL SESI LATIHAN
            </span>
            <p className="text-xs text-stone-600 leading-relaxed">
              Sen–Kam{" "}
              <span className="font-semibold text-stone-800">
                08.00–12.00 &amp; 16.00–22.00
              </span>{" "}
              · Jumat{" "}
              <span className="font-semibold text-stone-800">
                08.00–11.00 &amp; 16.00–22.00
              </span>{" "}
              · Sabtu{" "}
              <span className="font-semibold text-stone-800">
                08.00–12.00 &amp; 16.00–18.00
              </span>{" "}
              · Minggu Tutup.
            </p>
          </div>
        </section>

        {/* KOLOM KANAN: TATA TERTIB — ENAM ATURAN UTAMA (7 KOLOM DESKTOP) */}
        <section className="lg:col-span-7 bg-[#FCFBF9] rounded-3xl p-6 sm:p-8 border border-stone-200/75 shadow-2xs space-y-6">
          <div className="flex items-end justify-between gap-3">
            <div className="space-y-1.5">
              <span className="text-[10px] font-bold text-stone-400 uppercase tracking-[0.16em] block">
                TATA TERTIB
              </span>
              <h2 className="text-2xl font-serif font-bold text-stone-900 tracking-tight">
                Enam aturan utama
              </h2>
            </div>
            <span className="text-[11px] text-stone-400 font-medium hidden sm:inline">
              Klik aturan untuk detail singkat
            </span>
          </div>

          <ol className="divide-y divide-stone-200/65">
            {SIX_MAIN_RULES.map((rule) => {
              const isExpanded = expandedRuleNum === rule.number;

              return (
                <li key={rule.number} className="py-3.5 first:pt-0 last:pb-0">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedRuleNum(isExpanded ? null : rule.number)
                    }
                    className="w-full text-left flex items-start justify-between gap-3.5 group cursor-pointer"
                  >
                    <div className="flex items-start gap-4">
                      <span className="w-7 h-7 rounded-full bg-[#0e4d35] group-hover:bg-[#093625] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 transition-colors">
                        {rule.number}
                      </span>

                      <div className="space-y-0.5">
                        <div className="flex items-center flex-wrap gap-2">
                          <h3 className="text-sm sm:text-[15px] font-bold text-stone-900 group-hover:text-[#0e4d35] transition-colors">
                            {rule.title}
                          </h3>
                          <span className="text-[10px] font-bold text-[#0e4d35] bg-[#E3F2ED]/80 px-2 py-0.5 rounded-full">
                            {rule.tag}
                          </span>
                        </div>
                        <p className="text-xs sm:text-[13px] text-stone-500 leading-relaxed">
                          {rule.desc}
                        </p>

                        {isExpanded && (
                          <p className="text-xs text-stone-700 leading-relaxed pt-2 pl-3 border-l-2 border-[#0e4d35]/50 mt-2">
                            {rule.extra}
                          </p>
                        )}
                      </div>
                    </div>

                    <span className="text-stone-400 group-hover:text-[#0e4d35] text-xs font-bold pt-1 shrink-0 transition-colors">
                      {isExpanded ? "−" : "+"}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>

          {/* TOMBOL LIHAT KETENTUAN LENGKAP LAINNYA */}
          <div className="pt-2 border-t border-stone-200/70 flex items-center justify-between gap-3">
            <span className="text-xs text-stone-500">
              Butuh rincian aturan loker, keselamatan alat, dan sanksi?
            </span>
            <button
              type="button"
              onClick={() => setShowExtendedRules((prev) => !prev)}
              className="text-xs font-bold text-[#0e4d35] hover:text-[#093625] underline underline-offset-4 shrink-0 cursor-pointer"
            >
              {showExtendedRules
                ? "Tutup ketentuan lengkap"
                : "Baca ketentuan lengkap"}
            </button>
          </div>
        </section>
      </div>

      {/* ==================== 3. KETENTUAN LENGKAP (TULISAN BERSIH SAAT DIBUKA) ==================== */}
      {showExtendedRules && (
        <section className="bg-[#FCFBF9] rounded-3xl p-6 sm:p-8 border border-stone-200/75 space-y-6">
          <div className="border-b border-stone-200/70 pb-3">
            <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-[0.16em] block">
              KETENTUAN TAMBAHAN &amp; PENEGAKAN DISIPLIN
            </span>
            <h3 className="text-xl font-serif font-bold text-stone-900 mt-0.5">
              Rincian Keselamatan, Loker &amp; Sanksi Pelanggaran
            </h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            {EXTENDED_POLICY_GROUPS.map((group) => (
              <div key={group.heading} className="space-y-3">
                <h4 className="text-sm font-bold text-stone-900">
                  {group.heading}
                </h4>
                <ul className="space-y-2.5 text-xs sm:text-[13px] text-stone-600 leading-relaxed">
                  {group.items.map((point, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <span className="text-[#0e4d35] font-bold mt-0.5">•</span>
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ==================== 4. BANNER BAWAH POLOSAN (LATIHAN SEKARANG) ==================== */}
      <section className="bg-[#0e382b] text-white rounded-3xl p-6 sm:p-8 border border-emerald-950 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div className="space-y-1.5 max-w-2xl">
          <span className="text-[10px] font-bold text-[#D4AF37] uppercase tracking-[0.18em] block">
            KOMITMEN BERSAMA
          </span>
          <h2 className="text-xl sm:text-2xl font-serif font-bold text-white leading-snug">
            Jaga alat dan kenyamanan seperti milik sendiri.
          </h2>
          <p className="text-xs text-emerald-100/80 leading-relaxed">
            Terapkan panduan di atas dan mulai sesi latihanmu hari ini dengan
            aman dan tertib.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setActiveMenu && setActiveMenu("Training")}
          className="bg-[#D4AF37] hover:bg-[#c39f2f] text-stone-950 px-6 py-3.5 rounded-2xl text-xs font-bold transition-all shadow-sm shrink-0 cursor-pointer inline-flex items-center justify-center space-x-2"
        >
          <span>Latihan Sekarang</span>
          <span>→</span>
        </button>
      </section>
    </div>
  );
}
