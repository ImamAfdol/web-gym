import { useState, useEffect } from "react";

// ==================== 📍 PENGATURAN PROFIL OWNER, JADWAL & KAPASITAS GYM ====================
const GYM_CONFIG = {
  ownerTrainer: {
    prefixTitle: "Coach",
    highlightName: "Muhammad Shodiq",
    role: "Owner & Personal Trainer",
    photo: "/images/owner.jpg",
    note: "Pendampingan pemula, koreksi postur & program latihan. Langsung dipandu oleh pemilik gym.",
    tags: ["Pemula", "Koreksi postur", "Program latihan"],
    experienceValue: "5+ th",
    experienceLabel: "Pengalaman",
    certificationValue: "Tersertifikasi",
    certificationLabel: "Sertifikasi",
    coachingHours: "Hadir di sesi pagi & malam hari",
    specialties: [
      "Pengenalan & Teknik Dasar Alat Gym",
      "Program Penurunan Berat Badan (Fat Loss)",
      "Pembentukan Massa Otot (Hypertrophy)",
      "Koreksi Postur & Pencegahan Cedera",
    ],
  },
  operatingHours: [
    {
      id: "mon-thu",
      day: "Senin - Kamis",
      days: [1, 2, 3, 4],
      slots: ["08.00 – 12.00", "16.00 – 23.00"],
      isClosedDay: false,
    },
    {
      id: "fri",
      day: "Jumat",
      days: [5],
      slots: ["08.00 – 11.00", "16.00 – 23.00"],
      isClosedDay: false,
    },
    {
      id: "sat",
      day: "Sabtu",
      days: [6],
      slots: ["08.00 – 12.00", "16.00 – 18.00"],
      isClosedDay: false,
    },
    {
      id: "sun",
      day: "Minggu",
      days: [0],
      slots: ["Tutup"],
      note: "Latihan di rumah / gym lain",
      isClosedDay: true,
    },
  ],
};

const FACILITY_ITEMS = [
  {
    number: 1,
    title: "Area Latihan Beban",
    desc: "Dumbbell, barbel, bench press rack, dan mesin beban lengkap untuk pembentukan otot.",
    icon: "dumbbell",
    featured: true,
  },
  {
    number: 2,
    title: "Area Kardio",
    desc: "Treadmill, spinning bike, dan alat latihan kardiovaskular untuk daya tahan jantung.",
    icon: "bike",
    featured: true,
  },
  {
    number: 3,
    title: "Kasir & Resepsionis",
    desc: "Pendaftaran member, pembayaran harian, dan pusat informasi layanan.",
    icon: "receipt",
  },
  {
    number: 4,
    title: "Ruang Ganti & Loker",
    desc: "Ruang ganti nyaman serta loker pribadi untuk menyimpan barang.",
    icon: "lock",
  },
  {
    number: 5,
    title: "Kamar Mandi & Toilet",
    desc: "Fasilitas kamar mandi dan toilet yang bersih dan terawat.",
    icon: "shower",
  },
  {
    number: 6,
    title: "Area Parkir",
    desc: "Area parkir motor dan mobil yang luas dan aman.",
    icon: "car",
  },
];

const FacilityIcon = ({ type, className = "w-6 h-6" }) => {
  const iconPaths = {
    dumbbell: (
      <>
        <path d="M6.5 6.5l11 11" />
        <path d="M3.5 9.5l6-6" />
        <path d="M14.5 20.5l6-6" />
        <path d="M2 10l2-2" />
        <path d="M20 16l2-2" />
        <path d="M4.5 12.5l8-8" />
        <path d="M11.5 19.5l8-8" />
      </>
    ),
    bike: (
      <>
        <circle cx="5.5" cy="17.5" r="3.5" />
        <circle cx="18.5" cy="17.5" r="3.5" />
        <path d="M8.5 17.5l3-6 3 6h-6l-2-4h3" />
        <path d="M12 11.5h4l2.5 6" />
        <path d="M8.5 7.5h3" />
      </>
    ),
    receipt: (
      <>
        <path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3z" />
        <path d="M9 8h6M9 12h6M9 16h4" />
      </>
    ),
    lock: (
      <>
        <rect x="4" y="10" width="16" height="11" rx="2" />
        <path d="M8 10V7a4 4 0 0 1 8 0v3" />
        <path d="M12 14v3" />
      </>
    ),
    shower: (
      <>
        <path d="M4 12h10v5a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4v-5z" />
        <path d="M8 12V7a4 4 0 0 1 8 0" />
        <path d="M18 5l2-2M19 9l3-1M16 4l1-3" />
      </>
    ),
    car: (
      <>
        <path d="M5 17h14l-1.5-6h-11L5 17z" />
        <path d="M7 11l2-4h6l2 4" />
        <circle cx="7.5" cy="17" r="1.5" />
        <circle cx="16.5" cy="17" r="1.5" />
      </>
    ),
  };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {iconPaths[type]}
    </svg>
  );
};

// Membaca hari & jam saat ini berdasarkan zona waktu WIB (Asia/Jakarta)
function getWibTimeParts(date = new Date()) {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Jakarta",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const parts = formatter.formatToParts(date);
  const weekdayStr = parts.find((p) => p.type === "weekday")?.value;
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 0) % 24;
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? 0);

  const dayMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const day = dayMap[weekdayStr] ?? date.getDay();

  return { day, hour, minute, mins: hour * 60 + minute };
}

// Mengecek status Buka, Istirahat Siang, atau Tutup secara otomatis (WIB)
function getOperationalStatus(now = new Date()) {
  const { day, mins } = getWibTimeParts(now); // 0 = Minggu, 1-4 = Senin-Kamis, 5 = Jumat, 6 = Sabtu

  if (day === 0) {
    return {
      state: "closed",
      badge: "Tutup",
      detail:
        "Hari Minggu tutup (latihan di rumah / gym lain). Buka kembali Senin pukul 08.00 WIB.",
    };
  }

  const morningStart = 8 * 60; // 08.00
  const morningEnd = day === 5 ? 11 * 60 : 12 * 60; // Jumat 11.00, selainnya 12.00
  const eveningStart = 16 * 60; // 16.00
  const eveningEnd = day === 6 ? 18 * 60 : 23 * 60; // Sabtu 18.00, selainnya 23.00

  if (mins >= morningStart && mins < morningEnd) {
    return {
      state: "open_morning",
      badge: "Buka · Pagi",
      detail: `Sesi pagi sedang buka hingga pukul ${day === 5 ? "11.00" : "12.00"} WIB.`,
    };
  }

  if (mins >= morningEnd && mins < eveningStart) {
    return {
      state: "break",
      badge: "Istirahat",
      detail: "Jam istirahat siang. Buka kembali pukul 16.00 WIB.",
    };
  }

  if (mins >= eveningStart && mins < eveningEnd) {
    const isNight = mins >= 18 * 60;
    return {
      state: "open_evening",
      badge: isNight ? "Buka · Malam" : "Buka · Sore",
      detail: `Sesi ${isNight ? "malam" : "sore"} sedang buka hingga pukul ${day === 6 ? "18.00" : "23.00"} WIB.`,
    };
  }

  return {
    state: "closed",
    badge: "Tutup",
    detail:
      mins < morningStart
        ? "Gym belum buka. Sesi pagi mulai pukul 08.00 WIB."
        : day === 6
          ? "Jam operasional Sabtu telah selesai. Minggu tutup (latihan di rumah / gym lain), buka kembali Senin pukul 08.00 WIB."
          : "Jam operasional hari ini telah selesai. Buka besok pukul 08.00 WIB.",
  };
}

export default function Facilities() {
  const [ownerPhotoFailed, setOwnerPhotoFailed] = useState(false);
  const [showTrainerModal, setShowTrainerModal] = useState(false);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => {
      setNow(new Date());
    }, 60 * 1000);
    return () => clearInterval(timer);
  }, []);

  const { day: todayDayIndex } = getWibTimeParts(now);
  const opStatus = getOperationalStatus(now);

  return (
    <div className="space-y-6 font-sans text-stone-900 pb-12 max-w-6xl mx-auto">
      {/* HEADER HALAMAN */}
      <div className="space-y-1.5">
        <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
          INFO FASILITAS
        </span>
        <h1 className="text-3xl sm:text-4xl font-serif font-bold text-stone-900 tracking-tight">
          Semua yang ada di{" "}
          <span className="italic font-serif font-normal text-[#0e4d35]">
            gym kami.
          </span>
        </h1>
        <p className="text-xs sm:text-sm text-stone-500 font-medium">
          Profil pelatih, jam operasional, dan fasilitas yang bisa Anda pakai.
        </p>
      </div>

      {/* BARIS UTAMA: KARTU OWNER & PT (KIRI) + KARTU JAM OPERASIONAL (KANAN) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* KARTU KIRI: OWNER & PERSONAL TRAINER */}
        <div className="lg:col-span-7 bg-white rounded-3xl p-4 sm:p-5 border border-stone-200/80 shadow-xs grid grid-cols-1 sm:grid-cols-12 gap-5 items-stretch">
          {/* KOLOM FOTO OWNER */}
          <div className="sm:col-span-5 bg-[#0e382b] rounded-2xl relative overflow-hidden min-h-[260px] sm:min-h-[340px] flex flex-col justify-between p-4">
            {!ownerPhotoFailed ? (
              <img
                src={GYM_CONFIG.ownerTrainer.photo}
                alt={`${GYM_CONFIG.ownerTrainer.prefixTitle} ${GYM_CONFIG.ownerTrainer.highlightName}`}
                onError={() => setOwnerPhotoFailed(true)}
                className="absolute inset-0 w-full h-full object-cover object-top rounded-2xl"
              />
            ) : (
              /* SILUET DEFAULT JIKA FOTO OWNER BELUM DIMASUKKAN */
              <div className="absolute inset-0 pointer-events-none">
                <div className="w-24 h-24 rounded-full bg-emerald-800/45 absolute top-1/4 left-1/2 -translate-x-1/2" />
                <div className="w-56 h-36 rounded-t-full bg-emerald-800/45 absolute -bottom-8 left-1/2 -translate-x-1/2" />
              </div>
            )}

            <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/55 to-transparent pointer-events-none" />

            <div className="relative z-10 mt-auto">
              <span className="inline-block bg-[#D4AF37] text-stone-950 text-[10px] font-black px-3 py-1 rounded-full uppercase tracking-wider shadow-xs">
                OWNER &amp; TRAINER
              </span>
            </div>
          </div>

          {/* KOLOM DETAIL PROFIL OWNER */}
          <div className="sm:col-span-7 flex flex-col justify-between space-y-4 py-1 pr-1">
            <div className="space-y-3">
              <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
                OWNER &amp; PERSONAL TRAINER
              </span>

              <h2 className="text-2xl sm:text-3xl font-serif font-bold text-stone-900 leading-tight">
                {GYM_CONFIG.ownerTrainer.prefixTitle}{" "}
                <span className="italic font-serif font-normal text-[#0e4d35]">
                  {GYM_CONFIG.ownerTrainer.highlightName}
                </span>
              </h2>

              <p className="text-xs text-stone-500 font-medium leading-relaxed">
                {GYM_CONFIG.ownerTrainer.note}
              </p>

              <p className="text-xs text-[#0e4d35] font-bold">
                {GYM_CONFIG.ownerTrainer.coachingHours}
              </p>

              {/* TAG SPESIALISASI */}
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {GYM_CONFIG.ownerTrainer.tags.map((tag, idx) => (
                  <span
                    key={idx}
                    className="bg-[#E3F2ED] text-[#0e4d35] text-[11px] font-bold px-3 py-1 rounded-full"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </div>

            {/* 2 KOTAK STATISTIK PENGALAMAN & SERTIFIKASI */}
            <div className="space-y-2">
              <div className="bg-[#F3EFEA] rounded-2xl px-4 py-2.5">
                <span className="text-sm font-serif font-bold text-stone-900 block">
                  {GYM_CONFIG.ownerTrainer.experienceValue}
                </span>
                <span className="text-[11px] text-stone-500 font-medium">
                  {GYM_CONFIG.ownerTrainer.experienceLabel}
                </span>
              </div>

              <div className="bg-[#F3EFEA] rounded-2xl px-4 py-2.5">
                <span className="text-sm font-serif font-bold text-stone-900 block">
                  {GYM_CONFIG.ownerTrainer.certificationValue}
                </span>
                <span className="text-[11px] text-stone-500 font-medium">
                  {GYM_CONFIG.ownerTrainer.certificationLabel}
                </span>
              </div>

              <div className="bg-[#F3EFEA] rounded-2xl px-4 py-3">
                <span className="text-[10px] font-bold text-stone-500 uppercase tracking-wider block mb-2">
                  Prestasi &amp; Penghargaan
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setShowTrainerModal(true)}
                    className="text-left cursor-pointer"
                  >
                    <img
                      src="/images/piala-piagam.jpg"
                      alt="Piala & Piagam"
                      className="w-full h-16 object-cover rounded-lg border border-stone-200"
                    />
                    <span className="text-[9px] font-bold text-stone-600 mt-1 block">
                      Piala &amp; Piagam
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowTrainerModal(true)}
                    className="text-left cursor-pointer"
                  >
                    <img
                      src="/images/medali.jpg"
                      alt="Medali"
                      className="w-full h-16 object-cover rounded-lg border border-stone-200"
                    />
                    <span className="text-[9px] font-bold text-stone-600 mt-1 block">
                      Medali
                    </span>
                  </button>
                </div>
              </div>
            </div>

            {/* TOMBOL AKSI */}
            <div className="pt-0.5">
              <button
                type="button"
                onClick={() => setShowTrainerModal(true)}
                className="w-full bg-[#0e4d35] hover:bg-[#093625] text-white text-xs font-bold py-3 px-4 rounded-2xl transition-all shadow-2xs cursor-pointer"
              >
                Lihat profil &amp; jadwal pelatih →
              </button>
            </div>
          </div>
        </div>

        {/* KARTU KANAN: JAM OPERASIONAL (HIJAU TUA) */}
        <div className="lg:col-span-5 bg-[#0e382b] text-white rounded-3xl p-6 sm:p-7 border border-emerald-950 shadow-sm flex flex-col justify-between h-full relative overflow-hidden">
          {/* DEKORASI JAM HALUS DI POJOK KANAN ATAS */}
          <div className="w-36 h-36 rounded-full border-4 border-white/[0.04] absolute -top-10 -right-10 pointer-events-none" />

          <div className="space-y-4 relative z-10">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold text-emerald-300/90 uppercase tracking-widest">
                JAM OPERASIONAL (WIB)
              </span>

              <span
                className={`inline-flex items-center space-x-1.5 text-[11px] font-bold px-3 py-1 rounded-full ${
                  opStatus.state.startsWith("open")
                    ? "bg-emerald-950/90 text-emerald-200 border border-emerald-700/60"
                    : opStatus.state === "break"
                      ? "bg-amber-950/80 text-amber-200 border border-amber-700/60"
                      : "bg-emerald-950/90 text-stone-200 border border-emerald-800/70"
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    opStatus.state.startsWith("open")
                      ? "bg-emerald-400 animate-pulse"
                      : opStatus.state === "break"
                        ? "bg-amber-400"
                        : "bg-rose-400"
                  }`}
                />
                <span>{opStatus.badge}</span>
              </span>
            </div>

            {/* 4 BARIS JADWAL HARIAN */}
            <div className="space-y-2.5">
              {GYM_CONFIG.operatingHours.map((row) => {
                const isToday = row.days.includes(todayDayIndex);

                return (
                  <div
                    key={row.id}
                    className={`rounded-2xl px-4 py-3 flex items-center justify-between gap-2 transition-all ${
                      isToday
                        ? "bg-emerald-950/75 border border-[#D4AF37]/60 shadow-2xs"
                        : "bg-white/[0.04] border border-emerald-800/60"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center space-x-2 min-w-0">
                        <span className="text-xs font-bold text-white truncate">
                          {row.day}
                        </span>
                        {isToday && (
                          <span className="bg-[#D4AF37] text-stone-950 text-[9px] font-black px-2 py-0.5 rounded-md uppercase tracking-wider shrink-0">
                            HARI INI
                          </span>
                        )}
                      </div>
                      {row.note && (
                        <span className="text-[10px] text-emerald-200/75 font-medium block mt-0.5">
                          {row.note}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {row.slots.map((slot, idx) => (
                        <span
                          key={idx}
                          className={`text-[11px] font-bold px-2.5 py-1 rounded-full tabular-nums ${
                            row.isClosedDay
                              ? "bg-white/10 text-emerald-100/90 border border-white/10"
                              : "bg-emerald-950/90 text-emerald-50 border border-emerald-700/60"
                          }`}
                        >
                          {slot}
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="bg-white/5 border border-white/10 rounded-xl p-4 my-4 relative z-10">
            <h4 className="text-[10px] font-bold text-emerald-200 uppercase tracking-wider mb-3">
              JADWAL SESI &amp; PENDAMPINGAN
            </h4>
            <div className="space-y-2.5 text-[11px] leading-relaxed">
              <p>
                <strong className="text-white">
                  Sesi Pagi (08.00 – 12.00 WIB)
                </strong>{" "}
                — Didampingi Coach Muhammad Shodiq (Jumat s/d 11.00 WIB)
              </p>
              <p>
                <strong className="text-white">
                  Istirahat Siang (12.00 – 16.00 WIB)
                </strong>{" "}
                — Gym tutup sementara (Jumat mulai 11.00 WIB)
              </p>
              <p>
                <strong className="text-white">
                  Sesi Sore &amp; Malam (16.00 – 23.00 WIB)
                </strong>{" "}
                — Didampingi Coach Muhammad Shodiq (Sabtu s/d 18.00 WIB)
              </p>
            </div>
          </div>

          <p className="text-xs text-emerald-100/80 font-medium relative z-10 border-t border-white/10 pt-3">
            {opStatus.detail}
          </p>
        </div>
      </div>

      {/* BENTO GRID 6 KARTU FASILITAS */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-4 pt-1">
        {FACILITY_ITEMS.map((item) => (
          <div
            key={item.number}
            className={`rounded-3xl p-5 sm:p-6 shadow-xs hover:shadow-md transition-all flex flex-col justify-between ${
              item.featured
                ? "lg:col-span-6 border border-emerald-900/15 bg-gradient-to-br from-white to-emerald-50/40"
                : "lg:col-span-3 bg-white border border-stone-200/80"
            }`}
          >
            <div className="flex items-start justify-between gap-4">
              <div
                className={`rounded-2xl bg-[#E3F2ED] text-[#0e4d35] flex items-center justify-center shrink-0 ${
                  item.featured ? "w-12 h-12" : "w-9 h-9"
                }`}
              >
                <FacilityIcon
                  type={item.icon}
                  className={item.featured ? "w-7 h-7" : "w-5 h-5"}
                />
              </div>
              {item.featured && (
                <span className="text-[9px] font-bold text-[#0e4d35] uppercase tracking-wider bg-white/80 border border-emerald-900/10 px-2.5 py-1 rounded-full">
                  Unggulan
                </span>
              )}
            </div>

            <div className={`space-y-1 ${item.featured ? "mt-8" : "mt-5"}`}>
              <h3
                className={`font-bold text-stone-900 ${
                  item.featured ? "text-lg" : "text-sm"
                }`}
              >
                {item.title}
              </h3>
              <p className="text-xs text-stone-500 leading-relaxed font-medium">
                {item.desc}
              </p>
            </div>
          </div>
        ))}
      </div>

      {/* MODAL DETAIL PROFIL & JADWAL PELATIH */}
      {showTrainerModal && (
        <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-stone-100">
            <div className="flex items-start justify-between gap-3 border-b border-stone-100 pb-3">
              <div>
                <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
                  {GYM_CONFIG.ownerTrainer.role}
                </span>
                <h3 className="text-xl font-serif font-bold text-stone-900">
                  {GYM_CONFIG.ownerTrainer.prefixTitle}{" "}
                  {GYM_CONFIG.ownerTrainer.highlightName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowTrainerModal(false)}
                className="w-8 h-8 rounded-full bg-stone-100 text-stone-500 hover:bg-stone-200 flex items-center justify-center font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs text-stone-600 leading-relaxed">
              <div className="bg-emerald-50/70 border border-emerald-200/80 rounded-2xl p-3.5 space-y-1">
                <span className="text-[10px] font-bold text-[#0e4d35] uppercase block">
                  JADWAL PENDAMPINGAN DI LOKASI
                </span>
                <p className="font-semibold text-stone-800">
                  {GYM_CONFIG.ownerTrainer.coachingHours}
                </p>
              </div>

              <div className="bg-stone-50 border border-stone-200/80 rounded-2xl p-3.5 space-y-2">
                <span className="text-[10px] font-bold text-stone-500 uppercase block">
                  Prestasi &amp; Penghargaan
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <img
                    src="/images/piala-piagam.jpg"
                    alt="Piala & Piagam"
                    className="w-full h-28 object-cover rounded-xl border border-stone-200"
                  />
                  <img
                    src="/images/medali.jpg"
                    alt="Medali"
                    className="w-full h-28 object-cover rounded-xl border border-stone-200"
                  />
                </div>
              </div>

              <div className="bg-stone-50 border border-stone-200/80 rounded-2xl p-3.5 space-y-2">
                <span className="text-[10px] font-bold text-stone-500 uppercase block">
                  FOKUS &amp; SPESIALISASI LATIHAN
                </span>
                <ul className="space-y-1.5">
                  {GYM_CONFIG.ownerTrainer.specialties.map((spec, idx) => (
                    <li
                      key={idx}
                      className="flex items-center space-x-2 font-medium text-stone-700"
                    >
                      <span className="text-[#0e4d35] font-bold">✓</span>
                      <span>{spec}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <p className="text-[11px] text-stone-500">
                Member dapat langsung berkonsultasi mengenai penggunaan alat
                maupun sesi latihan privat saat berada di area gym.
              </p>
            </div>

            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowTrainerModal(false)}
                className="w-full bg-[#0e4d35] hover:bg-[#093625] text-white font-bold text-xs py-3 rounded-xl transition-all cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
