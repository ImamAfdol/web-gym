import React, { useState, useEffect, useMemo } from "react";

// ==================== 📋 DATA PANDUAN & TATA TERTIB GYM ====================
const CORE_PILLARS = [
  {
    code: "01",
    title: "Pakaian & Sepatu Olahraga",
    desc: "Wajib memakai sepatu olahraga tertutup yang bersih dan pakaian latihan yang nyaman.",
  },
  {
    code: "02",
    title: "Handuk & Lap Keringat",
    desc: "Bawa handuk pribadi dan bersihkan bangku atau pegangan alat setelah digunakan.",
  },
  {
    code: "03",
    title: "Kembalikan Beban (Re-rack)",
    desc: "Susun kembali pelat beban, dumbbell, dan barbel ke rak sesuai urutan beratnya.",
  },
  {
    code: "04",
    title: "Etika Bergantian & Aman",
    desc: "Gunakan pengunci barbel, hindari membanting beban, dan bergantian saat jam ramai.",
  },
];

const RULE_CATEGORIES = [
  { id: "all", label: "Semua Aturan" },
  { id: "safety", label: "Keselamatan Alat" },
  { id: "etiquette", label: "Etika Bersama" },
  { id: "hygiene", label: "Kebersihan & Pakaian" },
  { id: "membership", label: "Absensi & Operasional" },
  { id: "health", label: "Kesehatan & Sanksi" },
];

const GYM_RULES_DATA = [
  // 1. KESELAMATAN & PENGGUNAAN ALAT
  {
    id: "safety-1",
    category: "safety",
    categoryLabel: "Keselamatan Alat",
    severity: "Wajib",
    title: "Gunakan Pengunci Barbel (Safety Collar) Setiap Saat",
    summary:
      "Pasang pengunci di kedua ujung barbel sebelum mengangkat beban pada bench press, squat rack, maupun barbell curl.",
    details: [
      "Mencegah pelat beban bergeser atau jatuh ketika keseimbangan tangan kanan dan kiri berbeda.",
      "Pastikan pengunci terpasang rapat sebelum memulai repetisi pertama.",
      "Jika tidak menemukan pengunci di sekitar rak, tanyakan kepada Owner/Personal Trainer sebelum mengangkat beban berat.",
    ],
  },
  {
    id: "safety-2",
    category: "safety",
    categoryLabel: "Keselamatan Alat",
    severity: "Dilarang",
    title: "Dilarang Membanting Beban (No Slamming Weights)",
    summary:
      "Turunkan dumbbell, barbel, dan tumpukan beban mesin secara terkontrol hingga menyentuh lantai atau penyangga.",
    details: [
      "Membanting dumbbell atau melepas beban mesin secara tiba-tiba dapat merusak bantalan lantai, bengkoknya as barbel, serta putusnya kabel katrol.",
      "Gunakan beban yang masih mampu Anda kendalikan penuh pada fase menurunkan beban (eksentrik).",
    ],
  },
  {
    id: "safety-3",
    category: "safety",
    categoryLabel: "Keselamatan Alat",
    severity: "Wajib",
    title: "Gunakan Spotter & Safety Bar untuk Beban Maksimal",
    summary:
      "Mintalah bantuan pendamping (spotter) atau pasang pengaman rak saat mencoba angkatan berat (PR/failure).",
    details: [
      "Jangan memaksakan repetisi terakhir sendirian pada gerakan bench press atau squat tanpa pengaman.",
      "Anda dapat meminta bantuan Owner/Personal Trainer atau sesama member di sekitar area free weight.",
    ],
  },
  {
    id: "safety-4",
    category: "safety",
    categoryLabel: "Keselamatan Alat",
    severity: "Panduan",
    title: "Keselamatan Area Kardio (Treadmill & Spinning Bike)",
    summary:
      "Pasang klip pengaman treadmill pada pakaian sebelum menyalakan mesin dan tunggu sabuk berhenti total sebelum turun.",
    details: [
      "Mulai kecepatan treadmill dari level rendah terlebih dahulu sebelum meningkatkan kecepatan atau tanjakan (incline).",
      "Atur ketinggian sadel spinning bike sejajar tulang pinggul agar lutut tidak terbebani.",
      "Jangan melompat keluar dari sabuk treadmill yang masih berputar cepat.",
    ],
  },
  {
    id: "safety-5",
    category: "safety",
    categoryLabel: "Keselamatan Alat",
    severity: "Wajib",
    title: "Kembalikan Seluruh Pelat Beban & Dumbbell (Re-rack)",
    summary:
      "Kosongkan kembali barbel dan mesin plate-loaded (seperti incline chest press) setelah selesai digunakan.",
    details: [
      "Lepaskan seluruh pelat beban dari tangkai mesin setelah set terakhir selesai agar member berikutnya tahu alat sudah kosong.",
      "Susun dumbbell di rak sesuai angka berat yang tertera.",
    ],
  },

  // 2. ETIKA & KENYAMANAN BERSAMA
  {
    id: "etiquette-1",
    category: "etiquette",
    categoryLabel: "Etika Bersama",
    severity: "Etika",
    title: "Sistem Bergantian (Work-In) Saat Jam Ramai",
    summary:
      "Izinkan member lain bergantian memakai alat selama Anda beristirahat antar set, terutama pada jam sibuk sore–malam.",
    details: [
      "Hindari duduk berlama-lama di bangku alat sambil bermain ponsel ketika ada member lain yang menunggu.",
      "Bantu sesuaikan pin beban atau posisi bangku secara bergantian dengan ramah.",
    ],
  },
  {
    id: "etiquette-2",
    category: "etiquette",
    categoryLabel: "Etika Bersama",
    severity: "Dilarang",
    title: "Dilarang Menguasai Banyak Alat Sekaligus (Superset Saat Ramai)",
    summary:
      "Gunakan satu alat atau satu pasang dumbbell pada satu waktu ketika kondisi gym sedang cukup ramai atau ramai.",
    details: [
      "Menaruh handuk atau botol minum untuk memesan (booking) alat lain yang sedang tidak dipakai tidak diperbolehkan saat gym ramai.",
      "Latihan superset hanya disarankan ketika kondisi gym sedang sepi (misalnya sesi pagi).",
    ],
  },
  {
    id: "etiquette-3",
    category: "etiquette",
    categoryLabel: "Etika Bersama",
    severity: "Etika",
    title: "Batas Durasi Kardio 30 Menit Saat Terjadi Antrean",
    summary:
      "Batasi penggunaan treadmill atau spinning bike maksimal 30 menit apabila seluruh unit kardio terisi dan ada member menunggu.",
    details: [
      "Jika tidak ada antrean, Anda bebas melanjutkan durasi latihan kardio sesuai program.",
      "Setelah selesai, tekan tombol stop dan lap pegangan monitor dari keringat.",
    ],
  },
  {
    id: "etiquette-4",
    category: "etiquette",
    categoryLabel: "Etika Bersama",
    severity: "Etika",
    title: "Privasi Kamera, Ponsel & Volume Suara",
    summary:
      "Jaga privasi sesama member saat merekam video latihan dan hindari berteriak atau memutar audio keras tanpa earphone.",
    details: [
      "Pastikan kamera tidak menyorot member lain secara langsung tanpa izin, terutama di dekat area ruang ganti.",
      "Gunakan earphone pribadi bila mendengarkan musik sendiri.",
    ],
  },
  {
    id: "etiquette-5",
    category: "etiquette",
    categoryLabel: "Etika Bersama",
    severity: "Etika",
    title: "Jaga Jarak Aman di Depan Rak Dumbbell & Cermin",
    summary:
      "Ambil langkah mundur minimal 1,5 meter dari rak dumbbell setelah mengambil beban agar tidak menghalangi akses member lain.",
    details: [
      "Jangan berdiri terlalu dekat di depan cermin saat ada member lain yang sedang memantau postur angkatannya.",
    ],
  },

  // 3. KEBERSIHAN, PAKAIAN & FASILITAS
  {
    id: "hygiene-1",
    category: "hygiene",
    categoryLabel: "Kebersihan & Pakaian",
    severity: "Wajib",
    title: "Wajib Sepatu Olahraga Bersih & Pakaian Layak",
    summary:
      "Gunakan sepatu olahraga tertutup (sneakers/training shoes) dengan sol bersih dan kaus/singlet olahraga.",
    details: [
      "Dilarang berlatih menggunakan sandal jepit, sepatu hak, sepatu kerja berlumpur, atau bertelanjang kaki.",
      "Dilarang bertelanjang dada di seluruh area latihan demi menjaga kebersihan matras dan bantalan alat.",
    ],
  },
  {
    id: "hygiene-2",
    category: "hygiene",
    categoryLabel: "Kebersihan & Pakaian",
    severity: "Wajib",
    title: "Wajib Membawa Handuk & Membersihkan Alat",
    summary:
      "Alasi sandaran bangku dengan handuk pribadi dan lap keringat yang menempel pada alat setelah dipakai.",
    details: [
      "Keringat yang dibiarkan menempel dapat merusak lapisan kulit sintetis bangku dan membuat pegangan besi licin.",
    ],
  },
  {
    id: "hygiene-3",
    category: "hygiene",
    categoryLabel: "Kebersihan & Pakaian",
    severity: "Dilarang",
    title: "Larangan Merokok, Vape, Alkohol & Makanan di Area Alat",
    summary:
      "Seluruh area dalam ruangan gym merupakan kawasan bebas asap rokok, vape, minuman beralkohol, dan makanan berat.",
    details: [
      "Hanya botol minum tertutup rapat yang diperbolehkan dibawa ke area alat.",
      "Buang tisu, botol kosong, atau sampah ke tempat sampah yang telah disediakan.",
    ],
  },
  {
    id: "hygiene-4",
    category: "hygiene",
    categoryLabel: "Kebersihan & Pakaian",
    severity: "Panduan",
    title: "Tata Tertib Ruang Ganti, Loker, Air Minum & Parkir",
    summary:
      "Simpan tas dan barang berharga di loker selama latihan dan kosongkan kembali loker sebelum pulang.",
    details: [
      "Loker hanya digunakan selama durasi latihan berlangsung; barang tidak diperbolehkan ditinggal menginap.",
      "Gunakan dispenser air minum secukupnya untuk mengisi botol pribadi (tidak langsung minum dari keran).",
      "Parkirkan motor dan mobil secara rapi pada area parkir gym agar tidak menghalangi akses keluar-masuk.",
    ],
  },

  // 4. ADMINISTRASI, ABSENSI & OPERASIONAL
  {
    id: "membership-1",
    category: "membership",
    categoryLabel: "Absensi & Operasional",
    severity: "Wajib",
    title: "Wajib Scan QR Absensi Saat Tiba di Gym",
    summary:
      "Setiap member maupun kunjungan harian wajib melakukan scan QR check-in di lokasi sebelum memulai latihan.",
    details: [
      "Data absensi membantu memantau kepadatan gym secara real-time dan mencatat riwayat kehadiran Anda.",
      "Akun keanggotaan bersifat pribadi dan tidak dapat dipindahtangankan atau dipinjamkan kepada orang lain.",
    ],
  },
  {
    id: "membership-2",
    category: "membership",
    categoryLabel: "Absensi & Operasional",
    severity: "Wajib",
    title: "Kepatuhan Jam Operasional & Jeda Istirahat Siang",
    summary:
      "Selesaikan latihan maksimal 10 menit sebelum jam tutup sesi pagi maupun sesi malam.",
    details: [
      "Senin – Kamis: Sesi Pagi 08.00 – 12.00 · Sesi Sore 16.00 – 22.00.",
      "Jumat: Sesi Pagi 08.00 – 11.00 · Sesi Sore 16.00 – 22.00.",
      "Sabtu: Sesi Pagi 08.00 – 12.00 · Sesi Sore 16.00 – 18.00 · Minggu: Tutup (Libur).",
    ],
  },
  {
    id: "membership-3",
    category: "membership",
    categoryLabel: "Absensi & Operasional",
    severity: "Panduan",
    title: "Batasan Usia & Pendampingan Member Pemula",
    summary:
      "Member baru atau pemula disarankan meminta arahan cara penggunaan alat kepada Owner/Personal Trainer pada kunjungan awal.",
    details: [
      "Pengunjung di bawah usia 17 tahun wajib memperoleh izin orang tua/wali dan berada dalam pengawasan.",
      "Dilarang membawa anak kecil bermain tanpa pengawasan di sekitar area beban bergerak.",
    ],
  },

  // 5. KESEHATAN, DARURAT & SANKSI
  {
    id: "health-1",
    category: "health",
    categoryLabel: "Kesehatan & Sanksi",
    severity: "Wajib",
    title: "Kesiapan Kondisi Fisik & Riwayat Medis",
    summary:
      "Pastikan tubuh dalam keadaan fit, sudah makan ringan/terhidrasi, dan lakukan pemanasan 5–10 menit sebelum latihan beban.",
    details: [
      "Informasikan kepada Owner/Personal Trainer apabila Anda memiliki riwayat cedera sendi, punggung, tekanan darah tinggi, atau kondisi medis tertentu.",
      "Segera hentikan latihan apabila merasakan pusing berat, nyeri dada, mual, atau nyeri tajam pada sendi.",
    ],
  },
  {
    id: "health-2",
    category: "health",
    categoryLabel: "Kesehatan & Sanksi",
    severity: "Wajib",
    title: "Pelaporan Kerusakan Alat & Prosedur Darurat",
    summary:
      "Jangan memperbaiki sendiri alat yang macet, kabel terkelupas, atau baut longgar—segera laporkan kepada pengelola.",
    details: [
      "Pasang tanda atau beritahu pengelola agar alat yang bermasalah tidak digunakan oleh member lain sebelum diperbaiki.",
    ],
  },
  {
    id: "health-3",
    category: "health",
    categoryLabel: "Kesehatan & Sanksi",
    severity: "Sanksi",
    title: "Tahapan Teguran & Sanksi Pelanggaran Tata Tertib",
    summary:
      "Pelanggaran aturan keselamatan, perusakan fasilitas secara sengaja, atau tindakan mengganggu member lain akan dikenai sanksi bertahap.",
    details: [
      "Tahap 1: Teguran lisan langsung secara persuasif oleh Owner/Personal Trainer.",
      "Tahap 2: Peringatan tertulis dan kewajiban ganti rugi apabila terjadi kerusakan alat akibat kelalaian berat/kesengajaan.",
      "Tahap 3: Pembekuan atau pencabutan hak akses membership tanpa pengembalian biaya bagi pelanggaran berat berulang.",
    ],
  },
];

const BEGINNER_FLOW_STEPS = [
  {
    step: "01",
    title: "Check-In & Loker",
    desc: "Scan QR absensi di lokasi, simpan tas di loker, dan pastikan sepatu olahraga terpasang rapi.",
  },
  {
    step: "02",
    title: "Pemanasan (5–10 Menit)",
    desc: "Lakukan mobilitas sendi dan kardio ringan agar otot siap menerima beban.",
  },
  {
    step: "03",
    title: "Latihan Terkontrol",
    desc: "Utamakan teknik yang benar daripada beban terlalu berat, dan bergantian alat saat ramai.",
  },
  {
    step: "04",
    title: "Lap Alat & Re-rack",
    desc: "Bersihkan keringat dengan handuk, kembalikan semua beban ke rak, lalu pendinginan.",
  },
];

export default function Rules({ accountKey = "guest" }) {
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedIds, setExpandedIds] = useState(() => ({
    "safety-1": true,
    "etiquette-1": true,
    "hygiene-1": true,
  }));
  const [acknowledgedAt, setAcknowledgedAt] = useState(null);

  // Muat status persetujuan tata tertib per akun
  useEffect(() => {
    try {
      const savedAck = localStorage.getItem(`gym_rules_ack_${accountKey}`);
      setAcknowledgedAt(savedAck || null);
    } catch {
      setAcknowledgedAt(null);
    }
  }, [accountKey]);

  const handleAcknowledgeRules = () => {
    const nowText = new Date().toLocaleDateString("id-ID", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });
    setAcknowledgedAt(nowText);
    try {
      localStorage.setItem(`gym_rules_ack_${accountKey}`, nowText);
    } catch {
      // Abaikan jika storage penuh
    }
  };

  // Filter aturan berdasarkan kategori dan kata kunci pencarian
  const filteredRules = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return GYM_RULES_DATA.filter((rule) => {
      const matchCategory =
        selectedCategory === "all" || rule.category === selectedCategory;
      if (!matchCategory) return false;
      if (!q) return true;

      return (
        rule.title.toLowerCase().includes(q) ||
        rule.summary.toLowerCase().includes(q) ||
        rule.categoryLabel.toLowerCase().includes(q) ||
        rule.severity.toLowerCase().includes(q) ||
        rule.details.some((d) => d.toLowerCase().includes(q))
      );
    });
  }, [selectedCategory, searchQuery]);

  const toggleExpand = (id) => {
    setExpandedIds((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const handleExpandAll = () => {
    const allOpen = {};
    filteredRules.forEach((r) => {
      allOpen[r.id] = true;
    });
    setExpandedIds(allOpen);
  };

  const handleCollapseAll = () => {
    setExpandedIds({});
  };

  const getSeverityBadgeStyle = (severity) => {
    switch (severity) {
      case "Dilarang":
        return "bg-rose-50 text-rose-700 border border-rose-200";
      case "Sanksi":
        return "bg-amber-50 text-amber-800 border border-amber-200";
      case "Wajib":
        return "bg-[#E3F2ED] text-[#0e4d35] border border-emerald-200";
      case "Etika":
        return "bg-[#F3EFEA] text-stone-800 border border-stone-200";
      default:
        return "bg-stone-100 text-stone-700 border border-stone-200";
    }
  };

  return (
    <div className="space-y-6 font-sans text-stone-900 pb-12 max-w-6xl mx-auto">
      {/* HEADER HALAMAN */}
      <div className="space-y-1.5">
        <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
          PANDUAN &amp; TATA TERTIB
        </span>
        <h1 className="text-3xl sm:text-4xl font-serif font-bold text-stone-900 tracking-tight">
          Aturan main demi{" "}
          <span className="italic font-serif font-normal text-[#0e4d35]">
            kenyamanan bersama.
          </span>
        </h1>
        <p className="text-xs sm:text-sm text-stone-500 font-medium max-w-2xl">
          Pedoman keselamatan alat, etika berbagi fasilitas, kebersihan ruang
          latihan, dan ketertiban operasional bagi seluruh member.
        </p>
      </div>

      {/* BANNER 4 PILAR UTAMA (HIJAU TUA) */}
      <div className="bg-[#0e382b] text-white rounded-3xl p-6 sm:p-7 border border-emerald-950 shadow-sm space-y-5 relative overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-emerald-800/70 pb-4">
          <div>
            <span className="text-[10px] font-bold text-[#D4AF37] uppercase tracking-widest block">
              4 ATURAN EMAS DI AREA LATIHAN
            </span>
            <h2 className="text-lg sm:text-xl font-serif font-bold text-white mt-0.5">
              Hal mendasar yang wajib dipatuhi setiap kunjungan
            </h2>
          </div>
          <span className="text-[11px] font-bold bg-white/10 text-emerald-100 px-3 py-1.5 rounded-full w-fit">
            Total {GYM_RULES_DATA.length} Poin Tata Tertib
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {CORE_PILLARS.map((pillar) => (
            <div
              key={pillar.code}
              className="bg-white/[0.05] border border-emerald-800/70 rounded-2xl p-4 space-y-2"
            >
              <span className="inline-block bg-[#D4AF37] text-stone-950 text-[10px] font-black px-2.5 py-0.5 rounded-md">
                {pillar.code}
              </span>
              <h3 className="text-sm font-bold text-white leading-snug">
                {pillar.title}
              </h3>
              <p className="text-xs text-emerald-100/80 leading-relaxed">
                {pillar.desc}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* ALUR PANDUAN LATIHAN BAGI MEMBER & PEMULA */}
      <div className="bg-white rounded-3xl p-6 border border-stone-200/80 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
          <div>
            <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
              ALUR KUNJUNGAN GYM
            </span>
            <h2 className="text-lg sm:text-xl font-serif font-bold text-stone-900">
              Panduan urutan latihan dari datang hingga pulang
            </h2>
          </div>
          <span className="text-[11px] text-stone-500 font-medium">
            Rekomendasi standar untuk pemula &amp; member rutin
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {BEGINNER_FLOW_STEPS.map((item) => (
            <div
              key={item.step}
              className="bg-[#F9F8F3] border border-stone-200/80 rounded-2xl p-4 space-y-1.5"
            >
              <div className="flex items-center space-x-2">
                <span className="w-6 h-6 rounded-lg bg-[#E3F2ED] text-[#0e4d35] text-[11px] font-black flex items-center justify-center">
                  {item.step}
                </span>
                <h3 className="text-xs font-bold text-stone-900">
                  {item.title}
                </h3>
              </div>
              <p className="text-[11px] text-stone-600 leading-relaxed font-medium">
                {item.desc}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* PANEL PENCARIAN & FILTER KATEGORI TATA TERTIB */}
      <div className="bg-white rounded-3xl p-5 sm:p-6 border border-stone-200/80 shadow-xs space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* KOLOM CARI ATURAN */}
          <div className="relative flex-1">
            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400 text-xs">
              🔍
            </span>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari aturan (misal: sepatu, handuk, barbel, loker, superset, sanksi)..."
              className="w-full bg-[#F9F8F3] border border-stone-200 rounded-2xl pl-9 pr-9 py-2.5 text-xs text-stone-800 font-medium focus:outline-none focus:border-[#0e4d35] focus:bg-white transition-all"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 text-xs font-bold cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>

          {/* TOMBOL BUKA / TUTUP SEMUA RINCIAN */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExpandAll}
              className="text-[11px] font-bold px-3.5 py-2 rounded-xl bg-[#E3F2ED] hover:bg-emerald-200/70 text-[#0e4d35] transition-colors cursor-pointer"
            >
              Buka semua detail
            </button>
            <button
              type="button"
              onClick={handleCollapseAll}
              className="text-[11px] font-bold px-3.5 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 transition-colors cursor-pointer"
            >
              Ringkas
            </button>
          </div>
        </div>

        {/* TAB KATEGORI */}
        <div className="flex flex-wrap gap-2">
          {RULE_CATEGORIES.map((cat) => {
            const isActive = selectedCategory === cat.id;
            const count =
              cat.id === "all"
                ? GYM_RULES_DATA.length
                : GYM_RULES_DATA.filter((r) => r.category === cat.id).length;

            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-3.5 py-2 rounded-full text-xs font-bold transition-all flex items-center space-x-1.5 cursor-pointer ${
                  isActive
                    ? "bg-[#0e4d35] text-white shadow-2xs"
                    : "bg-[#F3EFEA] text-stone-700 hover:bg-stone-200/80"
                }`}
              >
                <span>{cat.label}</span>
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                    isActive
                      ? "bg-white/20 text-white"
                      : "bg-white text-stone-600"
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* DAFTAR RINCIAN TATA TERTIB */}
      {filteredRules.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredRules.map((rule, index) => {
            const isOpen = Boolean(expandedIds[rule.id]);

            return (
              <div
                key={rule.id}
                className="bg-white rounded-3xl p-5 sm:p-6 border border-stone-200/80 shadow-xs hover:border-emerald-300/80 transition-all flex flex-col justify-between space-y-3"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center space-x-2">
                      <span className="text-[10px] font-black text-stone-400 tabular-nums">
                        #{String(index + 1).padStart(2, "0")}
                      </span>
                      <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-wider">
                        {rule.categoryLabel}
                      </span>
                    </div>

                    <span
                      className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full ${getSeverityBadgeStyle(
                        rule.severity,
                      )}`}
                    >
                      {rule.severity}
                    </span>
                  </div>

                  <h3 className="text-base font-bold text-stone-900 leading-snug">
                    {rule.title}
                  </h3>

                  <p className="text-xs text-stone-600 leading-relaxed font-medium">
                    {rule.summary}
                  </p>

                  {isOpen && (
                    <div className="bg-[#F9F8F3] border border-stone-200/80 rounded-2xl p-3.5 mt-2 space-y-1.5">
                      <span className="text-[10px] font-bold text-stone-500 uppercase tracking-wider block">
                        Ketentuan Teknis:
                      </span>
                      <ul className="space-y-1.5">
                        {rule.details.map((point, idx) => (
                          <li
                            key={idx}
                            className="text-xs text-stone-700 leading-relaxed flex items-start space-x-2"
                          >
                            <span className="text-[#0e4d35] font-bold mt-0.5">
                              •
                            </span>
                            <span>{point}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                <div className="pt-1 border-t border-stone-100 flex justify-end">
                  <button
                    type="button"
                    onClick={() => toggleExpand(rule.id)}
                    className="text-xs font-bold text-[#0e4d35] hover:text-[#093625] inline-flex items-center space-x-1 cursor-pointer"
                  >
                    <span>
                      {isOpen ? "Sembunyikan detail" : "Lihat ketentuan teknis"}
                    </span>
                    <span>{isOpen ? "▴" : "▾"}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-white rounded-3xl p-8 border border-stone-200/80 text-center space-y-2">
          <p className="text-sm font-bold text-stone-800">
            Aturan dengan kata kunci "{searchQuery}" tidak ditemukan.
          </p>
          <p className="text-xs text-stone-500">
            Coba gunakan kata kunci lain atau pilih kategori "Semua Aturan".
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery("");
              setSelectedCategory("all");
            }}
            className="mt-2 inline-block bg-[#0e4d35] text-white text-xs font-bold px-4 py-2 rounded-xl cursor-pointer"
          >
            Tampilkan Semua Aturan
          </button>
        </div>
      )}

      {/* KARTU KOMITMEN & PERSETUJUAN TATA TERTIB MEMBER */}
      <div className="bg-[#E6F0EC]/80 border border-emerald-200/80 rounded-3xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
            KOMITMEN KEANGGOTAAN
          </span>
          <h3 className="text-lg font-serif font-bold text-stone-900">
            Saya memahami dan siap mematuhi tata tertib gym.
          </h3>
          <p className="text-xs text-stone-600 font-medium">
            {acknowledgedAt
              ? `Terkonfirmasi pada ${acknowledgedAt}. Terima kasih telah menjaga keamanan dan kenyamanan bersama.`
              : "Dengan berlatih di area gym, setiap member menyetujui seluruh aturan keselamatan dan kebersihan di atas."}
          </p>
        </div>

        <button
          type="button"
          onClick={handleAcknowledgeRules}
          className={`px-5 py-3 rounded-2xl text-xs font-bold transition-all shrink-0 cursor-pointer ${
            acknowledgedAt
              ? "bg-white text-[#0e4d35] border border-emerald-300 shadow-2xs"
              : "bg-[#0e4d35] hover:bg-[#093625] text-white shadow-sm"
          }`}
        >
          {acknowledgedAt ? "✓ Sudah Disetujui" : "Saya Setuju & Paham"}
        </button>
      </div>
    </div>
  );
}
