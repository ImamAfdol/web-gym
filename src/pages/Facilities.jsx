import React, { useState, useEffect } from "react";
import { supabase } from "../lib/supabaseClient";

// ==================== 📍 PENGATURAN PROFIL OWNER, JADWAL & KAPASITAS GYM ====================
const GYM_CONFIG = {
  ownerTrainer: {
    prefixTitle: "Coach",
    highlightName: "[Nama Owner]", // Ganti dengan nama owner/pelatih
    role: "Owner & Personal Trainer",
    photo: "/owner.jpg", // Simpan foto owner di folder public/owner.jpg
    note: "Pendampingan pemula, koreksi postur & program latihan. Langsung dipandu oleh pemilik gym.",
    tags: ["Pemula", "Koreksi postur", "Program latihan"],
    experienceValue: "5+ th",
    experienceLabel: "Pengalaman",
    certificationValue: "Tersertifikasi",
    certificationLabel: "Sertifikasi",
    whatsappNumber: "6281234567890", // Format 628xxx tanpa tanda +
    coachingHours: "Hadir setiap hari buka (Sesi Pagi & Sesi Sore)",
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
      slots: ["08.00 – 12.00", "16.00 – 22.00"],
      isClosedDay: false,
    },
    {
      id: "fri",
      day: "Jumat",
      days: [5],
      slots: ["08.00 – 11.00", "16.00 – 22.00"],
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
      slots: ["Libur"],
      isClosedDay: true,
    },
  ],
  // Koordinat titik lokasi gym untuk deteksi radius GPS otomatis
  latitude: -1.610122,
  longitude: 103.61312,
  detectionRadiusMeters: 100,
  maxCapacity: 30,
};

const FACILITY_ITEMS = [
  {
    number: 1,
    title: "Area Kardio",
    desc: "Treadmill, spinning bike, dan standing waist twister.",
    image: "/fasilitas-kardio.jpg",
  },
  {
    number: 2,
    title: "Free Weight & Rack",
    desc: "Bench press rack, dumbbell, dan barbel.",
    image: "/fasilitas-freeweight.jpg",
  },
  {
    number: 3,
    title: "Mesin Plate-Loaded",
    desc: "Incline chest press dan mesin beban lainnya.",
    image: "/fasilitas-plateloaded.jpg",
  },
  {
    number: 4,
    title: "Ruang Ganti & Loker",
    desc: "Loker pribadi untuk menyimpan barang.",
    image: "/fasilitas-loker.jpg",
  },
  {
    number: 5,
    title: "Air Minum & Toilet",
    desc: "Isi ulang air minum dan toilet bersih.",
    image: "/fasilitas-toilet.jpg",
  },
  {
    number: 6,
    title: "Parkir",
    desc: "Area parkir motor dan mobil.",
    image: "/fasilitas-parkir.jpg",
  },
];

// Rumus Haversine untuk menghitung jarak (meter) antara perangkat user dan lokasi gym
function calculateDistanceMeters(lat1, lon1, lat2, lon2) {
  const R = 6371e3;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

// Mengecek status Buka, Istirahat Siang, atau Tutup secara otomatis
function getOperationalStatus(now = new Date()) {
  const day = now.getDay(); // 0 = Minggu, 1-4 = Senin-Kamis, 5 = Jumat, 6 = Sabtu
  const mins = now.getHours() * 60 + now.getMinutes();

  if (day === 0) {
    return {
      state: "closed",
      badge: "Tutup",
      detail: "Minggu libur. Buka kembali Senin pukul 08.00.",
    };
  }

  const morningStart = 8 * 60; // 08.00
  const morningEnd = day === 5 ? 11 * 60 : 12 * 60; // Jumat 11.00, selainnya 12.00
  const eveningStart = 16 * 60; // 16.00
  const eveningEnd = day === 6 ? 18 * 60 : 22 * 60; // Sabtu 18.00, selainnya 22.00

  if (mins >= morningStart && mins < morningEnd) {
    return {
      state: "open_morning",
      badge: "Buka · Pagi",
      detail: `Sesi pagi sedang buka hingga pukul ${day === 5 ? "11.00" : "12.00"}.`,
    };
  }

  if (mins >= morningEnd && mins < eveningStart) {
    return {
      state: "break",
      badge: "Istirahat",
      detail: "Jam istirahat siang. Buka kembali pukul 16.00.",
    };
  }

  if (mins >= eveningStart && mins < eveningEnd) {
    return {
      state: "open_evening",
      badge: "Buka · Sore",
      detail: `Sesi sore sedang buka hingga pukul ${day === 6 ? "18.00" : "22.00"}.`,
    };
  }

  return {
    state: "closed",
    badge: "Tutup",
    detail:
      mins < morningStart
        ? "Gym belum buka. Sesi pagi mulai pukul 08.00."
        : day === 6
          ? "Jam operasional Sabtu telah selesai. Buka kembali Senin pukul 08.00."
          : "Jam operasional hari ini telah selesai. Buka besok pukul 08.00.",
  };
}

export default function Facilities({ accountKey = "guest" }) {
  const [activeCheckIns, setActiveCheckIns] = useState(0);
  const [isAtGymLocation, setIsAtGymLocation] = useState(false);
  const [locationStatus, setLocationStatus] = useState("checking");
  const [distanceMeters, setDistanceMeters] = useState(null);
  const [loadedImages, setLoadedImages] = useState({});
  const [ownerPhotoFailed, setOwnerPhotoFailed] = useState(false);
  const [showTrainerModal, setShowTrainerModal] = useState(false);

  const todayDayIndex = new Date().getDay();
  const opStatus = getOperationalStatus();

  // 1. Cek jumlah member yang sedang aktif check-in (dalam 2 jam terakhir)
  useEffect(() => {
    const fetchLiveCrowd = async () => {
      let count = 0;
      const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);

      try {
        const localAttendance = JSON.parse(
          localStorage.getItem(`gym_attendance_${accountKey}`) || "[]",
        );
        const recentLocal = localAttendance.filter((item) => {
          const ts = new Date(item.timestamp || item.created_at || item.date);
          return !Number.isNaN(ts.getTime()) && ts >= twoHoursAgo;
        });
        count += recentLocal.length;
      } catch {
        // Abaikan jika data lokal kosong
      }

      try {
        const { data, error } = await supabase
          .from("attendance_logs")
          .select("id, created_at")
          .gte("created_at", twoHoursAgo.toISOString());

        if (!error && Array.isArray(data)) {
          count = Math.max(count, data.length);
        }
      } catch {
        // Fallback otomatis jika tabel belum tersedia
      }

      setActiveCheckIns(count);
    };

    fetchLiveCrowd();
  }, [accountKey]);

  // 2. Deteksi lokasi perangkat user saat membuka halaman
  const checkUserLocation = () => {
    if (!navigator.geolocation) {
      setLocationStatus("denied");
      return;
    }

    setLocationStatus("checking");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const dist = calculateDistanceMeters(
          position.coords.latitude,
          position.coords.longitude,
          GYM_CONFIG.latitude,
          GYM_CONFIG.longitude,
        );
        const roundedDist = Math.round(dist);
        setDistanceMeters(roundedDist);

        if (roundedDist <= GYM_CONFIG.detectionRadiusMeters) {
          setIsAtGymLocation(true);
          setLocationStatus("at_gym");
        } else {
          setIsAtGymLocation(false);
          setLocationStatus("outside");
        }
      },
      () => {
        setIsAtGymLocation(false);
        setLocationStatus("denied");
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

  useEffect(() => {
    checkUserLocation();
  }, []);

  // 3. Hitung status kepadatan: "Sepi" | "Cukup ramai" | "Ramai"
  const getCrowdStatus = () => {
    if (opStatus.state === "break") {
      return {
        label: "Istirahat",
        percent: 0,
        barColor: "bg-stone-300",
        hint: opStatus.detail,
      };
    }

    if (opStatus.state === "closed") {
      return {
        label: "Tutup",
        percent: 0,
        barColor: "bg-stone-300",
        hint: opStatus.detail,
      };
    }

    const totalDetected = activeCheckIns + (isAtGymLocation ? 1 : 0);

    if (totalDetected > 0) {
      const ratio = totalDetected / GYM_CONFIG.maxCapacity;
      if (ratio < 0.35) {
        return {
          label: "Sepi",
          percent: Math.max(22, Math.round(ratio * 100)),
          barColor: "bg-[#0e4d35]",
          hint: `${totalDetected} member terdeteksi di lokasi · Alat tersedia bebas.`,
        };
      }
      if (ratio <= 0.7) {
        return {
          label: "Cukup ramai",
          percent: Math.round(ratio * 100),
          barColor: "bg-[#C89B3C]",
          hint: `${totalDetected} member terdeteksi di lokasi · Waktu sepi biasanya sesi pagi.`,
        };
      }
      return {
        label: "Ramai",
        percent: Math.min(100, Math.round(ratio * 100)),
        barColor: "bg-red-600",
        hint: `${totalDetected} member terdeteksi di lokasi · Beberapa alat mungkin bergantian.`,
      };
    }

    if (opStatus.state === "open_morning") {
      return {
        label: "Sepi",
        percent: 28,
        barColor: "bg-[#0e4d35]",
        hint: "Sesi pagi umumnya lebih lengang dan nyaman untuk latihan.",
      };
    }

    const currentHour = new Date().getHours();
    if (currentHour >= 17 && currentHour <= 20) {
      return {
        label: "Ramai",
        percent: 82,
        barColor: "bg-red-600",
        hint: "Jam sibuk sesi sore–malam. Waktu sepi biasanya pada sesi pagi.",
      };
    }

    return {
      label: "Cukup ramai",
      percent: 56,
      barColor: "bg-[#C89B3C]",
      hint: "Waktu sepi biasanya pada sesi pagi (08.00 – 12.00).",
    };
  };

  const crowd = getCrowdStatus();

  const handleOpenOwnerWhatsApp = () => {
    const text = encodeURIComponent(
      `Halo ${GYM_CONFIG.ownerTrainer.prefixTitle} ${GYM_CONFIG.ownerTrainer.highlightName}, saya ingin berkonsultasi terkait latihan di gym.`,
    );
    window.open(
      `https://wa.me/${GYM_CONFIG.ownerTrainer.whatsappNumber}?text=${text}`,
      "_blank",
      "noopener,noreferrer",
    );
  };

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
          Profil pelatih, jam operasional, kepadatan, dan fasilitas yang bisa
          Anda pakai.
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
                className="absolute inset-0 w-full h-full object-cover"
              />
            ) : (
              /* SILUET DEFAULT JIKA FOTO /owner.jpg BELUM DIMASUKKAN */
              <div className="absolute inset-0 pointer-events-none">
                <span className="absolute top-3.5 left-3.5 text-[10px] font-bold text-emerald-200/60 uppercase tracking-widest">
                  [FOTO OWNER]
                </span>
                <div className="w-24 h-24 rounded-full bg-emerald-800/45 absolute top-1/4 left-1/2 -translate-x-1/2" />
                <div className="w-56 h-36 rounded-t-full bg-emerald-800/45 absolute -bottom-8 left-1/2 -translate-x-1/2" />
              </div>
            )}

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
            </div>

            {/* 2 TOMBOL AKSI */}
            <div className="space-y-2 pt-0.5">
              <button
                type="button"
                onClick={() => setShowTrainerModal(true)}
                className="w-full bg-[#0e4d35] hover:bg-[#093625] text-white text-xs font-bold py-3 px-4 rounded-2xl transition-all shadow-2xs cursor-pointer"
              >
                Lihat profil &amp; jadwal pelatih →
              </button>

              <button
                type="button"
                onClick={handleOpenOwnerWhatsApp}
                className="w-full bg-[#F3EFEA] hover:bg-stone-200/80 text-stone-800 border border-stone-200/80 text-xs font-bold py-2.5 px-4 rounded-2xl transition-all cursor-pointer"
              >
                WhatsApp
              </button>
            </div>
          </div>
        </div>

        {/* KARTU KANAN: JAM OPERASIONAL (HIJAU TUA) */}
        <div className="lg:col-span-5 bg-[#0e382b] text-white rounded-3xl p-6 sm:p-7 border border-emerald-950 shadow-sm flex flex-col justify-between space-y-5 relative overflow-hidden">
          {/* DEKORASI JAM HALUS DI POJOK KANAN ATAS */}
          <div className="w-36 h-36 rounded-full border-4 border-white/[0.04] absolute -top-10 -right-10 pointer-events-none" />

          <div className="space-y-4 relative z-10">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold text-emerald-300/90 uppercase tracking-widest">
                JAM OPERASIONAL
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

          <p className="text-xs text-emerald-100/80 font-medium relative z-10">
            {opStatus.detail}
          </p>
        </div>
      </div>

      {/* BARIS KEPADATAN SAAT INI */}
      <div className="bg-white rounded-3xl p-5 sm:p-6 border border-stone-200/80 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center space-x-2.5">
            <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest">
              KEPADATAN SAAT INI
            </span>
            {locationStatus === "at_gym" ? (
              <span className="text-[10px] font-bold text-[#0e4d35] bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                📍 Anda di Lokasi Gym
              </span>
            ) : (
              <button
                type="button"
                onClick={checkUserLocation}
                className="text-[10px] font-bold text-stone-400 hover:text-[#0e4d35] transition-colors cursor-pointer"
              >
                {locationStatus === "checking"
                  ? "Mendeteksi lokasi..."
                  : distanceMeters !== null
                    ? `📍 Jarak ${(distanceMeters / 1000).toFixed(1)} km`
                    : "📍 Perbarui Lokasi"}
              </button>
            )}
          </div>

          <div className="flex items-baseline space-x-3">
            <h3 className="text-xl sm:text-2xl font-serif font-bold text-stone-900">
              {crowd.label}
            </h3>
            <span className="text-xs text-stone-500 font-medium">
              {crowd.hint}
            </span>
          </div>
        </div>

        <div className="w-full md:w-64 shrink-0 space-y-1.5">
          <div className="w-full h-2.5 bg-stone-100 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${crowd.barColor}`}
              style={{ width: `${crowd.percent}%` }}
            />
          </div>
          <div className="flex justify-between text-[10px] font-bold text-stone-400">
            <span>Sepi</span>
            <span>Cukup ramai</span>
            <span>Ramai</span>
          </div>
        </div>
      </div>

      {/* GRID 6 KARTU FASILITAS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 pt-1">
        {FACILITY_ITEMS.map((item) => {
          const isImageReady = loadedImages[item.number] === true;
          const isImageFailed = loadedImages[item.number] === false;

          return (
            <div
              key={item.number}
              className="bg-white rounded-3xl p-5 sm:p-6 border border-stone-200/80 shadow-xs hover:shadow-md transition-all flex flex-col justify-between space-y-4"
            >
              {/* SLOT GAMBAR DARI FOLDER PUBLIC/ */}
              {!isImageFailed && (
                <div
                  className={`w-full h-36 rounded-2xl overflow-hidden bg-stone-100 border border-stone-200/60 ${
                    isImageReady ? "block" : "hidden"
                  }`}
                >
                  <img
                    src={item.image}
                    alt={item.title}
                    onLoad={() =>
                      setLoadedImages((prev) => ({
                        ...prev,
                        [item.number]: true,
                      }))
                    }
                    onError={() =>
                      setLoadedImages((prev) => ({
                        ...prev,
                        [item.number]: false,
                      }))
                    }
                    className="w-full h-full object-cover hover:scale-105 transition-transform duration-500"
                  />
                </div>
              )}

              <div className="space-y-3">
                <span className="w-8 h-8 rounded-xl bg-[#E3F2ED] text-[#0e4d35] font-bold text-xs flex items-center justify-center">
                  {item.number}
                </span>

                <div className="space-y-1">
                  <h3 className="text-sm sm:text-base font-bold text-stone-900">
                    {item.title}
                  </h3>
                  <p className="text-xs text-stone-500 leading-relaxed font-medium">
                    {item.desc}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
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

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleOpenOwnerWhatsApp}
                className="flex-1 bg-[#F3EFEA] hover:bg-stone-200 text-stone-800 font-bold text-xs py-3 rounded-xl transition-all cursor-pointer"
              >
                Chat WhatsApp
              </button>
              <button
                type="button"
                onClick={() => setShowTrainerModal(false)}
                className="flex-1 bg-[#0e4d35] hover:bg-[#093625] text-white font-bold text-xs py-3 rounded-xl transition-all cursor-pointer"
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
