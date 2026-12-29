import React, { useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabaseClient";

// Cache hasil pemrosesan logo agar flood-fill canvas hanya berjalan satu kali
let cachedCleanLogoSrc = null;
let cleanLogoPromise = null;

function loadCleanGymLogo() {
  if (cachedCleanLogoSrc) return Promise.resolve(cachedCleanLogoSrc);
  if (cleanLogoPromise) return cleanLogoPromise;

  cleanLogoPromise = new Promise((resolve) => {
    const img = new Image();
    img.src = "/logo-gym.jpg";

    img.onload = () => {
      try {
        const w = img.naturalWidth;
        const h = img.naturalHeight;
        if (!w || !h) {
          cleanLogoPromise = null;
          resolve("/logo-gym.jpg");
          return;
        }

        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          cleanLogoPromise = null;
          resolve("/logo-gym.jpg");
          return;
        }

        ctx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, w, h);
        const data = imageData.data;

        const isNearWhite = (idx) =>
          data[idx] >= 225 && data[idx + 1] >= 225 && data[idx + 2] >= 225;

        // Flood-fill dari seluruh tepi gambar agar hanya background putih luar yang transparan
        const visited = new Uint8Array(w * h);
        const queue = new Int32Array(w * h);
        let head = 0;
        let tail = 0;

        const enqueue = (x, y) => {
          if (x < 0 || x >= w || y < 0 || y >= h) return;
          const pos = y * w + x;
          if (visited[pos]) return;
          const idx = pos * 4;
          if (isNearWhite(idx)) {
            visited[pos] = 1;
            queue[tail++] = pos;
          }
        };

        for (let x = 0; x < w; x++) {
          enqueue(x, 0);
          enqueue(x, h - 1);
        }
        for (let y = 0; y < h; y++) {
          enqueue(0, y);
          enqueue(w - 1, y);
        }

        while (head < tail) {
          const pos = queue[head++];
          const x = pos % w;
          const y = (pos - x) / w;
          data[pos * 4 + 3] = 0;

          enqueue(x + 1, y);
          enqueue(x - 1, y);
          enqueue(x, y + 1);
          enqueue(x, y - 1);
        }

        // Haluskan tepi anti-aliasing di sekitar area transparan
        for (let y = 1; y < h - 1; y++) {
          for (let x = 1; x < w - 1; x++) {
            const pos = y * w + x;
            if (visited[pos]) continue;
            const idx = pos * 4;
            if (
              data[idx] >= 195 &&
              data[idx + 1] >= 195 &&
              data[idx + 2] >= 195
            ) {
              const hasTransparentNeighbor =
                visited[pos - 1] ||
                visited[pos + 1] ||
                visited[pos - w] ||
                visited[pos + w];
              if (hasTransparentNeighbor) {
                data[idx + 3] = 0;
              }
            }
          }
        }

        ctx.putImageData(imageData, 0, 0);

        // Potong area kosong di sekeliling logo agar ukuran perisai proporsional
        let minX = w;
        let minY = h;
        let maxX = 0;
        let maxY = 0;
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            if (data[(y * w + x) * 4 + 3] > 0) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }

        if (maxX > minX && maxY > minY) {
          const cropW = maxX - minX + 1;
          const cropH = maxY - minY + 1;
          const croppedCanvas = document.createElement("canvas");
          croppedCanvas.width = cropW;
          croppedCanvas.height = cropH;
          const croppedCtx = croppedCanvas.getContext("2d");
          if (croppedCtx) {
            croppedCtx.drawImage(
              canvas,
              minX,
              minY,
              cropW,
              cropH,
              0,
              0,
              cropW,
              cropH,
            );
            const dataUrl = croppedCanvas.toDataURL("image/png");
            cachedCleanLogoSrc = dataUrl;
            resolve(dataUrl);
            return;
          }
        }
      } catch {
        // Tetap gunakan gambar asli jika canvas gagal memproses
      }

      cleanLogoPromise = null;
      resolve("/logo-gym.jpg");
    };

    img.onerror = () => {
      cleanLogoPromise = null;
      resolve("/logo-gym.jpg");
    };
  });

  return cleanLogoPromise;
}

// Komponen helper untuk menghapus background putih pada logo-gym.jpg secara otomatis
function TransparentGymLogo({ className = "w-10 h-10 object-contain" }) {
  const [cleanSrc, setCleanSrc] = useState(
    () => cachedCleanLogoSrc || "/logo-gym.jpg",
  );

  useEffect(() => {
    if (cachedCleanLogoSrc) {
      setCleanSrc(cachedCleanLogoSrc);
      return;
    }

    let isMounted = true;
    loadCleanGymLogo().then((src) => {
      if (isMounted && src) setCleanSrc(src);
    });

    return () => {
      isMounted = false;
    };
  }, []);

  return <img src={cleanSrc} alt="Logo GYM" className={className} />;
}

// Komponen animasi muncul berulang kali setiap kali masuk ke area pandang layar
function RevealOnScroll({
  children,
  className = "",
  delay = 0,
  direction = "up",
}) {
  const [isVisible, setIsVisible] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsVisible(entry.isIntersecting);
      },
      { threshold: 0.12, rootMargin: "0px 0px -30px 0px" },
    );

    if (ref.current) observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);

  const hiddenTransform =
    direction === "up"
      ? "translate-y-8"
      : direction === "left"
        ? "-translate-x-8"
        : direction === "right"
          ? "translate-x-8"
          : "scale-95";

  return (
    <div
      ref={ref}
      style={{ transitionDelay: isVisible ? `${delay}ms` : "0ms" }}
      className={`transition-all duration-700 ease-out ${
        isVisible
          ? "opacity-100 translate-y-0 translate-x-0 scale-100"
          : `opacity-0 ${hiddenTransform}`
      } ${className}`}
    >
      {children}
    </div>
  );
}

const GYM_GALLERY_ITEMS = [
  {
    id: "dumbbell-set",
    src: "/Dumbbell Set.jpg",
    title: "Dumbbell Set Area",
    zone: "Free Weight Zone",
    desc: "Deretan dumbbell berbagai ukuran beban untuk latihan isolasi maupun compound tubuh bagian atas dan bawah.",
    spanClass: "col-span-1 row-span-1 md:col-span-1 md:row-span-2",
  },
  {
    id: "sepeda-statis",
    src: "/Sepeda Statis.jpg",
    title: "Sepeda Statis",
    zone: "Cardio & Conditioning Zone",
    desc: "Unit sepeda statis untuk latihan kardiovaskular rendah benturan, daya tahan otot kaki, dan pembakaran kalori.",
    spanClass: "col-span-1 row-span-1 md:col-span-2 md:row-span-1",
  },
  {
    id: "latpull-down",
    src: "/Latpull Down.jpg",
    title: "Latpull Down Machine",
    zone: "Back & Upper Body Zone",
    desc: "Mesin katrol beban terukur untuk melatih otot punggung (latissimus dorsi), bahu belakang, dan lengan secara terkontrol.",
    spanClass: "col-span-1 row-span-1 md:col-span-1 md:row-span-2",
  },
  {
    id: "incline-bench-press",
    src: "/Incline Bench Press Rack.jpg",
    title: "Incline Bench Press Rack",
    zone: "Chest & Strength Zone",
    desc: "Bangku sudut miring dengan penyangga barbell untuk memfokuskan pembentukan otot dada bagian atas dan bahu depan.",
    spanClass: "col-span-1 row-span-1 md:col-span-2 md:row-span-1",
  },
];

function normalizeWaNumber(raw) {
  const digits = String(raw || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("00")) return digits.slice(2);
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  if (digits.startsWith("8")) return `62${digits}`;
  return digits;
}

function filterActiveAnnouncements(list) {
  const nowMs = Date.now();
  return list.filter((item) => {
    if (!item.expires_at) return true;
    const expiryDate = new Date(item.expires_at);
    return Number.isNaN(expiryDate.getTime())
      ? true
      : expiryDate.getTime() > nowMs;
  });
}

// Memastikan lompatan awal/hash benar-benar instan meski CSS html memakai scroll-behavior: smooth
function scrollInstantTo(scrollFn) {
  const html = document.documentElement;
  const prevBehavior = html.style.scrollBehavior;
  html.style.scrollBehavior = "auto";
  scrollFn();
  requestAnimationFrame(() => {
    html.style.scrollBehavior = prevBehavior;
  });
}

export default function LandingPage({ onGoToLogin, onGoToRegister }) {
  const [announcements, setAnnouncements] = useState([]);
  const [isAnnouncementsLoaded, setIsAnnouncementsLoaded] = useState(false);
  const [selectedAnnouncement, setSelectedAnnouncement] = useState(null);
  const [selectedPhoto, setSelectedPhoto] = useState(null);
  const [adminWa, setAdminWa] = useState("");
  const [socialLinks, setSocialLinks] = useState({
    instagram: "",
    tiktok: "",
  });
  const [gymLocation, setGymLocation] = useState({
    address: "Jl. A. Yani, Kota Jambi, Provinsi Jambi.",
    latitude: null,
    longitude: null,
    operationalHours: "",
  });
  const [scrollProgress, setScrollProgress] = useState(0);
  const [isScrolled, setIsScrolled] = useState(false);
  const [activeSection, setActiveSection] = useState("beranda");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const initialHashRef = useRef(
    typeof window !== "undefined" ? window.location.hash : "",
  );
  const hasRestoredHashRef = useRef(false);
  const unmountClearTimerRef = useRef(null);

  // Hapus hash URL agar saat kembali dari Login/Register atau setelah Logout selalu mulai dari Beranda
  const clearSectionHash = () => {
    window.history.replaceState(
      null,
      "",
      window.location.pathname + window.location.search,
    );
  };

  const handleGoToLogin = () => {
    clearSectionHash();
    onGoToLogin?.();
  };

  const handleGoToRegister = () => {
    clearSectionHash();
    onGoToRegister?.();
  };

  // Fungsi smooth scroll + simpan hash URL agar tetap di posisi yang sama saat di-refresh di Landing Page
  const handleSmoothNavigate = (e, sectionId, closeMobile = false) => {
    if (e) e.preventDefault();
    if (closeMobile) setMobileMenuOpen(false);

    const cleanId = sectionId.replace("#", "");
    const targetEl = document.getElementById(cleanId);

    if (targetEl) {
      setActiveSection(cleanId);
      if (cleanId === "beranda") {
        clearSectionHash();
      } else {
        window.history.replaceState(null, "", `#${cleanId}`);
      }
      targetEl.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  // Saat masuk dari Login/Register/Logout (tanpa hash), pastikan mulai di Beranda paling atas.
  // Saat benar-benar keluar dari LandingPage, bersihkan hash URL (aman terhadap remount React StrictMode).
  useEffect(() => {
    if (unmountClearTimerRef.current) {
      clearTimeout(unmountClearTimerRef.current);
      unmountClearTimerRef.current = null;
    }

    const initialHash = initialHashRef.current;
    if (!initialHash || initialHash.length <= 1) {
      hasRestoredHashRef.current = true;
      setActiveSection("beranda");
      scrollInstantTo(() => {
        window.scrollTo({ top: 0, behavior: "auto" });
      });
    }

    return () => {
      unmountClearTimerRef.current = setTimeout(() => {
        clearSectionHash();
        unmountClearTimerRef.current = null;
      }, 0);
    };
  }, []);

  // Pulihkan posisi section sesuai hash URL hanya sekali setelah pemuatan pengumuman awal selesai
  useEffect(() => {
    if (!isAnnouncementsLoaded || hasRestoredHashRef.current) return;

    const initialHash = initialHashRef.current;
    if (!initialHash || initialHash.length <= 1) {
      hasRestoredHashRef.current = true;
      return;
    }

    const cleanId = initialHash.replace("#", "");
    const timer = setTimeout(() => {
      hasRestoredHashRef.current = true;
      const targetEl = document.getElementById(cleanId);
      if (targetEl) {
        setActiveSection(cleanId);
        scrollInstantTo(() => {
          targetEl.scrollIntoView({ behavior: "auto", block: "start" });
        });
      }
    }, 100);

    return () => clearTimeout(timer);
  }, [isAnnouncementsLoaded]);

  // Tutup modal dengan tombol Escape dan kunci scroll halaman belakang saat modal terbuka
  useEffect(() => {
    if (!selectedAnnouncement && !selectedPhoto) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        setSelectedAnnouncement(null);
        setSelectedPhoto(null);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [selectedAnnouncement, selectedPhoto]);

  // Tracking posisi scroll untuk progress bar, navbar, & active section indicator
  useEffect(() => {
    const sectionIds = [
      "beranda",
      "pengumuman",
      "tentang",
      "program",
      "proses",
      "testimoni",
      "fasilitas",
      "lokasi",
    ];

    const handleScroll = () => {
      const scrollTop = window.scrollY;
      const docHeight =
        document.documentElement.scrollHeight -
        document.documentElement.clientHeight;
      const progress = docHeight > 0 ? (scrollTop / docHeight) * 100 : 0;
      setScrollProgress(progress);
      setIsScrolled(scrollTop > 30);

      // Pastikan #lokasi ikut tersorot saat sudah mentok di dasar dokumen pada monitor tinggi
      const isNearBottom =
        docHeight > 0 &&
        scrollTop + window.innerHeight >=
          document.documentElement.scrollHeight - 24;
      if (isNearBottom) {
        setActiveSection("lokasi");
        return;
      }

      // Deteksi section yang sedang aktif di layar
      const scrollPosition = scrollTop + 180;
      for (let i = sectionIds.length - 1; i >= 0; i--) {
        const el = document.getElementById(sectionIds[i]);
        if (el && el.offsetTop <= scrollPosition) {
          setActiveSection(sectionIds[i]);
          break;
        }
      }
    };

    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  // Ambil Pengumuman Aktif, Nomor WA Admin, Jam Operasional & Lokasi Gym (Realtime)
  // Ambil Pengumuman Aktif, Nomor WA Admin, Jam Operasional & Lokasi Gym (Realtime)
  useEffect(() => {
    let isMounted = true;
    let latestFetchId = 0;

    async function fetchLandingData() {
      const fetchId = ++latestFetchId;
      try {
        const [annRes, settingsRes] = await Promise.all([
          supabase
            .from("gym_announcements")
            .select(
              "id, title, tag, content, target_page, is_active, expires_at, created_at",
            )
            .eq("is_active", true)
            .in("target_page", ["landing", "both"])
            .order("created_at", { ascending: false })
            .limit(30),
          supabase
            .from("gym_settings")
            .select(
              "whatsapp_number, gym_address, latitude, longitude, operational_hours, instagram_url, tiktok_url",
            )
            .eq("id", 1)
            .maybeSingle(),
        ]);

        if (!isMounted || fetchId !== latestFetchId) return;

        if (annRes.error) {
          console.error(
            "Gagal memuat pengumuman landing page:",
            annRes.error.message,
          );
        } else if (Array.isArray(annRes.data)) {
          setAnnouncements(filterActiveAnnouncements(annRes.data));
        }

        if (settingsRes.error) {
          console.error(
            "Gagal memuat pengaturan gym landing page:",
            settingsRes.error.message,
          );
        } else if (settingsRes.data) {
          const s = settingsRes.data;

          setAdminWa(normalizeWaNumber(s.whatsapp_number));
          setSocialLinks({
            instagram: normalizeSocialUrl(s.instagram_url),
            tiktok: normalizeSocialUrl(s.tiktok_url),
          });

          const rawLat =
            s.latitude !== null && s.latitude !== undefined
              ? String(s.latitude).trim()
              : "";
          const rawLng =
            s.longitude !== null && s.longitude !== undefined
              ? String(s.longitude).trim()
              : "";
          const parsedLat = rawLat !== "" ? Number(rawLat) : null;
          const parsedLng = rawLng !== "" ? Number(rawLng) : null;

          setGymLocation({
            address:
              (s.gym_address && String(s.gym_address).trim()) ||
              "Jl. A. Yani, Kota Jambi, Provinsi Jambi.",
            latitude:
              Number.isFinite(parsedLat) && parsedLat >= -90 && parsedLat <= 90
                ? parsedLat
                : null,
            longitude:
              Number.isFinite(parsedLng) &&
              parsedLng >= -180 &&
              parsedLng <= 180
                ? parsedLng
                : null,
            operationalHours:
              (s.operational_hours && String(s.operational_hours).trim()) || "",
          });
        } else {
          setAdminWa("");
          setSocialLinks({ instagram: "", tiktok: "" });
          setGymLocation({
            address: "Jl. A. Yani, Kota Jambi, Provinsi Jambi.",
            latitude: null,
            longitude: null,
            operationalHours: "",
          });
        }
      } catch (err) {
        if (isMounted && fetchId === latestFetchId) {
          console.error("Gagal memuat data landing page:", err);
        }
      } finally {
        if (isMounted && fetchId === latestFetchId) {
          setIsAnnouncementsLoaded(true);
        }
      }
    }

    fetchLandingData();

    const channel = supabase
      .channel("landing-live-sync")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "gym_announcements" },
        () => fetchLandingData(),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "gym_settings" },
        () => fetchLandingData(),
      )
      .subscribe();

    // Otomatis sembunyikan pengumuman yang melewati expires_at tanpa perlu refresh
    const expiryTimer = setInterval(() => {
      setAnnouncements((prev) => {
        const next = filterActiveAnnouncements(prev);
        return next.length === prev.length ? prev : next;
      });
    }, 60000);

    return () => {
      isMounted = false;
      clearInterval(expiryTimer);
      supabase.removeChannel(channel);
    };
  }, []);

  const hasValidCoordinates =
    gymLocation.latitude !== null && gymLocation.longitude !== null;

  const mapsUrl = hasValidCoordinates
    ? `https://www.google.com/maps?q=${gymLocation.latitude},${gymLocation.longitude}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
        gymLocation.address,
      )}`;

  const getTagBadgeStyle = (tag) => {
    const normalized = String(tag || "INFO").toUpperCase();
    if (normalized.includes("PROMO")) {
      return "bg-amber-500/15 text-amber-300 border-amber-400/30";
    }
    if (normalized.includes("PENTING") || normalized.includes("LIBUR")) {
      return "bg-red-500/15 text-red-300 border-red-400/30";
    }
    if (normalized.includes("JADWAL")) {
      return "bg-sky-500/15 text-sky-300 border-sky-400/30";
    }
    return "bg-emerald-500/15 text-emerald-300 border-emerald-400/30";
  };

  const formatDateId = (dateString) => {
    if (!dateString) return "";
    const date = new Date(dateString);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleDateString("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Jakarta",
    });
  };

  const singlePassChars = announcements.reduce(
    (sum, item) =>
      sum +
      String(item.title || "").length +
      Math.min(90, String(item.content || "").length) +
      24,
    0,
  );
  const marqueeRepeats =
    announcements.length === 0
      ? 1
      : Math.min(
          10,
          Math.max(1, Math.ceil(280 / Math.max(1, singlePassChars))),
        );
  const marqueeItems = Array.from(
    { length: marqueeRepeats },
    () => announcements,
  ).flat();
  const marqueeDurationSec = Math.round(
    Math.max(
      20,
      marqueeItems.reduce(
        (sum, item) =>
          sum +
          String(item.title || "").length +
          Math.min(90, String(item.content || "").length) +
          24,
        0,
      ) * 0.14,
    ),
  );

  const navLinkClass = (id) =>
    `relative py-1 outline-none focus:outline-none transition-all duration-300 cursor-pointer ${
      activeSection === id
        ? "text-emerald-400"
        : "text-stone-300 hover:text-emerald-400"
    }`;

  return (
    <div className="min-h-screen bg-[#F9F8F3] text-[#0A0A0A] font-sans selection:bg-emerald-500 selection:text-white w-full overflow-x-hidden">
      {/* Custom Styles & Keyframe Animations */}
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:ital,wght@0,300..800;1,300..800&display=swap');
        html { scroll-behavior: smooth; }
        .font-sans-clean { font-family: 'Plus Jakarta Sans', sans-serif; }

        @keyframes slowZoom {
          0% { transform: scale(1.03); }
          50% { transform: scale(1.1); }
          100% { transform: scale(1.03); }
        }
        .animate-slow-zoom {
          animation: slowZoom 22s ease-in-out infinite;
        }

        @keyframes floatSlow {
          0%, 100% { transform: translateY(0px); }
          50% { transform: translateY(-6px); }
        }
        .animate-float-slow {
          animation: floatSlow 3.2s ease-in-out infinite;
        }

        @keyframes fadeInUp {
          from {
            opacity: 0;
            transform: translateY(18px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
        .animate-hero-1 { animation: fadeInUp 0.7s ease-out both; }
        .animate-hero-2 { animation: fadeInUp 0.8s ease-out 0.15s both; }
        .animate-hero-3 { animation: fadeInUp 0.8s ease-out 0.3s both; }
        .animate-hero-4 { animation: fadeInUp 0.8s ease-out 0.45s both; }

        @keyframes marqueeScroll {
          0% { transform: translateX(0); }
          100% { transform: translateX(-50%); }
        }
        .marquee-track {
          animation-name: marqueeScroll;
          animation-timing-function: linear;
          animation-iteration-count: infinite;
        }
        .marquee-wrapper:hover .marquee-track,
        .marquee-track:focus-within {
          animation-play-state: paused;
        }
        @media (prefers-reduced-motion: reduce) {
          .marquee-wrapper {
            overflow-x: auto;
          }
          .marquee-track {
            animation: none;
          }
        }
      `}</style>

      {/* ==================== TOP SCROLL PROGRESS BAR ==================== */}
      <div className="fixed top-0 left-0 right-0 h-[3px] z-[60] bg-transparent pointer-events-none">
        <div
          className="h-full bg-gradient-to-r from-emerald-500 via-emerald-300 to-teal-400 transition-all duration-150 ease-out"
          style={{ width: `${scrollProgress}%` }}
        />
      </div>

      {/* ==================== 1. NAVBAR FIXED ==================== */}
      <nav
        className={`w-full fixed top-0 left-0 right-0 z-50 transition-all duration-300 font-sans-clean border-b ${
          isScrolled
            ? "bg-[#0A0A0A]/95 backdrop-blur-lg border-stone-800 shadow-xl"
            : "bg-[#0A0A0A]/85 backdrop-blur-md border-stone-800/60"
        }`}
      >
        <div
          className={`flex items-center justify-between px-4 sm:px-6 md:px-16 transition-all duration-300 ${
            isScrolled ? "py-4" : "py-5"
          }`}
        >
          <a
            href="#beranda"
            onClick={(e) => handleSmoothNavigate(e, "#beranda")}
            className="flex shrink-0 items-center space-x-2 sm:space-x-3 cursor-pointer group active:scale-95 transition-transform outline-none focus:outline-none focus-visible:outline-none select-none"
          >
            <TransparentGymLogo className="w-10 h-10 object-contain group-hover:scale-105 transition-transform" />
            <span className="text-xl sm:text-2xl font-black tracking-widest text-[#F9F8F3] font-serif-luxury">
              GYM<span className="text-emerald-400">.</span>
            </span>
          </a>

          <div className="hidden lg:flex items-center space-x-7 text-xs uppercase tracking-widest font-semibold">
            <a
              href="#beranda"
              onClick={(e) => handleSmoothNavigate(e, "#beranda")}
              className={navLinkClass("beranda")}
            >
              Beranda
              {activeSection === "beranda" && (
                <span className="absolute inset-x-0 -bottom-1 h-0.5 bg-emerald-400 rounded-full" />
              )}
            </a>

            {announcements.length > 0 && (
              <a
                href="#pengumuman"
                onClick={(e) => handleSmoothNavigate(e, "#pengumuman")}
                className={`${navLinkClass("pengumuman")} flex items-center gap-1.5`}
              >
                <span>Pengumuman</span>
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                {activeSection === "pengumuman" && (
                  <span className="absolute inset-x-0 -bottom-1 h-0.5 bg-emerald-400 rounded-full" />
                )}
              </a>
            )}

            <a
              href="#tentang"
              onClick={(e) => handleSmoothNavigate(e, "#tentang")}
              className={navLinkClass("tentang")}
            >
              Tentang
              {activeSection === "tentang" && (
                <span className="absolute inset-x-0 -bottom-1 h-0.5 bg-emerald-400 rounded-full" />
              )}
            </a>

            <a
              href="#program"
              onClick={(e) => handleSmoothNavigate(e, "#program")}
              className={navLinkClass("program")}
            >
              Program
              {activeSection === "program" && (
                <span className="absolute inset-x-0 -bottom-1 h-0.5 bg-emerald-400 rounded-full" />
              )}
            </a>

            <a
              href="#proses"
              onClick={(e) => handleSmoothNavigate(e, "#proses")}
              className={navLinkClass("proses")}
            >
              Proses
              {activeSection === "proses" && (
                <span className="absolute inset-x-0 -bottom-1 h-0.5 bg-emerald-400 rounded-full" />
              )}
            </a>

            <a
              href="#fasilitas"
              onClick={(e) => handleSmoothNavigate(e, "#fasilitas")}
              className={navLinkClass("fasilitas")}
            >
              Fasilitas
              {activeSection === "fasilitas" && (
                <span className="absolute inset-x-0 -bottom-1 h-0.5 bg-emerald-400 rounded-full" />
              )}
            </a>

            <a
              href="#lokasi"
              onClick={(e) => handleSmoothNavigate(e, "#lokasi")}
              className={navLinkClass("lokasi")}
            >
              Kunjungi
              {activeSection === "lokasi" && (
                <span className="absolute inset-x-0 -bottom-1 h-0.5 bg-emerald-400 rounded-full" />
              )}
            </a>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
            <button
              onClick={handleGoToLogin}
              className="text-xs font-bold uppercase tracking-wider text-stone-300 hover:text-white px-2 sm:px-3 py-2 transition-all active:scale-95 cursor-pointer outline-none focus:outline-none"
            >
              Masuk
            </button>
            <button
              onClick={handleGoToRegister}
              className="bg-[#F9F8F3] hover:bg-emerald-400 hover:text-black text-[#0A0A0A] text-xs font-bold px-3 sm:px-5 md:px-6 py-2.5 rounded-full transition-all shadow-md hover:shadow-emerald-500/20 tracking-wider uppercase active:scale-95 cursor-pointer outline-none focus:outline-none"
            >
              Daftar VIP
            </button>

            {/* Tombol Hamburger Mobile */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label="Toggle Menu"
              aria-expanded={mobileMenuOpen}
              className="lg:hidden w-9 h-9 rounded-xl bg-stone-900 border border-stone-800 text-stone-200 flex items-center justify-center active:scale-90 transition-transform cursor-pointer outline-none focus:outline-none"
            >
              {mobileMenuOpen ? "✕" : "☰"}
            </button>
          </div>
        </div>

        {/* Running Text Pengumuman Resmi (tampil di atas, otomatis terlipat saat di-scroll) */}
        {announcements.length > 0 && (
          <div
            aria-hidden={isScrolled}
            className={`w-full overflow-hidden border-t border-stone-800/80 bg-[#070707]/95 transition-all duration-300 ${
              isScrolled
                ? "max-h-0 opacity-0 border-t-0 invisible pointer-events-none"
                : "max-h-10 opacity-100 visible"
            }`}
          >
            <div className="flex items-center h-9">
              <div className="shrink-0 h-full px-3 sm:px-5 bg-emerald-500/15 border-r border-emerald-500/30 flex items-center gap-1.5 z-10">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span className="text-[10px] font-black uppercase tracking-[0.2em] text-emerald-300 whitespace-nowrap">
                  INFO
                </span>
              </div>

              <div className="marquee-wrapper flex-1 overflow-hidden relative">
                <div
                  className="marquee-track flex items-center whitespace-nowrap w-max"
                  style={{ animationDuration: `${marqueeDurationSec}s` }}
                >
                  {[0, 1].map((dupIdx) => (
                    <div
                      key={dupIdx}
                      aria-hidden={dupIdx === 1}
                      className="flex items-center shrink-0 pr-12"
                    >
                      {marqueeItems.map((item, idx) => {
                        const previewText = String(item.content || "")
                          .replace(/\s+/g, " ")
                          .trim();
                        return (
                          <button
                            key={`${dupIdx}_${item.id}_${idx}`}
                            type="button"
                            tabIndex={isScrolled || dupIdx === 1 ? -1 : 0}
                            onClick={() => setSelectedAnnouncement(item)}
                            className="inline-flex items-center gap-2.5 mx-6 text-xs text-stone-200 hover:text-emerald-300 transition-colors cursor-pointer"
                          >
                            <span
                              className={`text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border ${getTagBadgeStyle(
                                item.tag,
                              )}`}
                            >
                              {item.tag || "INFO"}
                            </span>
                            <span className="font-bold">{item.title}</span>
                            {previewText && (
                              <span className="text-stone-400 font-normal">
                                —{" "}
                                {previewText.length > 90
                                  ? `${previewText.slice(0, 90)}...`
                                  : previewText}
                              </span>
                            )}
                            <span className="text-emerald-500/60 ml-4">✦</span>
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Mobile Dropdown Navigation */}
        {mobileMenuOpen && (
          <div className="absolute left-0 right-0 top-full z-[60] lg:hidden max-h-[calc(100vh-5rem)] overflow-y-auto overscroll-contain border-b border-stone-800 bg-[#0A0A0A] px-4 sm:px-6 py-4 shadow-xl flex flex-col space-y-3 text-xs uppercase tracking-widest text-stone-300 font-semibold animate-hero-1">
            <a
              href="#beranda"
              onClick={(e) => handleSmoothNavigate(e, "#beranda", true)}
              className="hover:text-emerald-400 py-1"
            >
              Beranda
            </a>
            {announcements.length > 0 && (
              <a
                href="#pengumuman"
                onClick={(e) => handleSmoothNavigate(e, "#pengumuman", true)}
                className="text-emerald-400 py-1 flex items-center gap-2"
              >
                <span>Pengumuman Resmi ({announcements.length})</span>
              </a>
            )}
            <a
              href="#tentang"
              onClick={(e) => handleSmoothNavigate(e, "#tentang", true)}
              className="hover:text-emerald-400 py-1"
            >
              Tentang
            </a>
            <a
              href="#program"
              onClick={(e) => handleSmoothNavigate(e, "#program", true)}
              className="hover:text-emerald-400 py-1"
            >
              Program
            </a>
            <a
              href="#proses"
              onClick={(e) => handleSmoothNavigate(e, "#proses", true)}
              className="hover:text-emerald-400 py-1"
            >
              Proses
            </a>
            <a
              href="#fasilitas"
              onClick={(e) => handleSmoothNavigate(e, "#fasilitas", true)}
              className="hover:text-emerald-400 py-1"
            >
              Fasilitas
            </a>
            <a
              href="#lokasi"
              onClick={(e) => handleSmoothNavigate(e, "#lokasi", true)}
              className="hover:text-emerald-400 py-1"
            >
              Kunjungi
            </a>
          </div>
        )}
      </nav>

      {/* ==================== 2. HERO SECTION ==================== */}
      <section
        id="beranda"
        className={`relative min-h-screen w-full flex flex-col justify-between items-center text-center bg-[#0A0A0A] text-[#F9F8F3] pb-8 px-6 md:px-12 overflow-hidden scroll-mt-20 ${
          announcements.length > 0 ? "pt-36" : "pt-28"
        }`}
      >
        {/* Background Image dengan Slow Zoom */}
        <div
          className="absolute inset-0 bg-cover bg-center opacity-70 brightness-110 animate-slow-zoom"
          style={{
            backgroundImage: "url(/GymLandingPage.png)",
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0A0A0A] via-[#0A0A0A]/65 to-[#0A0A0A]/80 z-0" />

        {/* Spacer atas */}
        <div className="relative z-10"></div>

        {/* Konten Utama Hero */}
        <div className="relative z-10 max-w-4xl mx-auto space-y-7 my-auto">
          <div className="animate-hero-1 inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-400/30 backdrop-blur-sm">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-[10px] md:text-xs font-bold uppercase tracking-[0.25em] text-emerald-300">
              PANDUAN ALAT · NUTRISI BMR/TDEE · AI COACH · QR ABSENSI
            </span>
          </div>

          <h1 className="animate-hero-2 text-3xl sm:text-4xl md:text-5xl lg:text-6xl font-extrabold text-[#F9F8F3] tracking-tight leading-tight max-w-3xl mx-auto font-sans-clean">
            Setiap Sesi Membentuk <br />
            <span className="text-emerald-400 italic">Versi Terbaik</span> Diri.
          </h1>

          <p className="animate-hero-3 text-stone-300 text-sm sm:text-base font-light leading-relaxed max-w-2xl mx-auto font-sans-clean">
            Mulai dari panduan penggunaan alat gym per kelompok otot, kalkulasi
            kebutuhan kalori BMR & TDEE harian, check-in mandiri via QR Code,
            hingga konsultasi AI Coach — semua terintegrasi dalam satu portal
            member.
          </p>

          <div className="animate-hero-4 flex flex-col sm:flex-row items-center justify-center gap-4 pt-2 font-sans-clean">
            <button
              onClick={handleGoToRegister}
              className="w-full sm:w-auto bg-[#F9F8F3] hover:bg-emerald-400 hover:text-black text-[#0A0A0A] font-extrabold text-xs px-9 py-4 rounded-full transition-all duration-300 shadow-xl hover:shadow-emerald-400/25 tracking-wider uppercase active:scale-95 cursor-pointer"
            >
              Gabung Member Sekarang
            </button>
            <a
              href="#proses"
              onClick={(e) => handleSmoothNavigate(e, "#proses")}
              className="w-full sm:w-auto bg-stone-900/70 hover:bg-stone-800 border border-stone-700 hover:border-emerald-400/50 text-[#F9F8F3] font-bold text-xs px-8 py-4 rounded-full transition-all duration-300 tracking-wider text-center active:scale-95 cursor-pointer"
            >
              Lihat Alur Portal
            </a>
          </div>
        </div>

        {/* Indikator SCROLL di bagian bawah layar */}
        <button
          type="button"
          onClick={(e) => handleSmoothNavigate(e, "#stats")}
          className="relative z-10 flex flex-col items-center justify-center space-y-2 opacity-75 hover:opacity-100 active:scale-90 transition-all cursor-pointer animate-float-slow group outline-none focus:outline-none"
        >
          <span className="text-[10px] font-bold uppercase tracking-[0.3em] text-stone-300 group-hover:text-emerald-400 transition-colors font-sans-clean">
            SCROLL
          </span>
          <div className="w-[2px] h-9 bg-gradient-to-b from-stone-400 via-emerald-400 to-transparent rounded-full group-hover:h-11 transition-all duration-300"></div>
        </button>
      </section>

      {/* ==================== 3. STATS BAR SECTION ==================== */}
      <section
        id="stats"
        className="w-full bg-[#EAE6DF] border-y border-stone-300/70 py-12 px-6 font-sans-clean scroll-mt-20"
      >
        <div className="max-w-6xl mx-auto grid grid-cols-2 md:grid-cols-4 gap-8 text-center divide-x-0 md:divide-x divide-stone-300/80">
          <RevealOnScroll delay={0} className="space-y-1">
            <div className="text-3xl md:text-5xl font-serif-luxury font-bold text-[#0A0A0A]">
              15+
            </div>
            <div className="text-[10px] md:text-xs font-bold uppercase tracking-[0.2em] text-stone-600">
              Alat Standar
            </div>
          </RevealOnScroll>
          <RevealOnScroll delay={100} className="space-y-1">
            <div className="text-3xl md:text-5xl font-serif-luxury font-bold text-[#0A0A0A]">
              2
            </div>
            <div className="text-[10px] md:text-xs font-bold uppercase tracking-[0.2em] text-stone-600">
              Zona Strength & Cardio
            </div>
          </RevealOnScroll>
          <RevealOnScroll delay={200} className="space-y-1">
            <div className="text-3xl md:text-5xl font-serif-luxury font-bold text-[#0A0A0A]">
              24/7
            </div>
            <div className="text-[10px] md:text-xs font-bold uppercase tracking-[0.2em] text-stone-600">
              AI Coach & Log Kalori
            </div>
          </RevealOnScroll>
          <RevealOnScroll delay={300} className="space-y-1">
            <div className="text-3xl md:text-5xl font-serif-luxury font-bold text-[#0A0A0A]">
              QR
            </div>
            <div className="text-[10px] md:text-xs font-bold uppercase tracking-[0.2em] text-stone-600">
              Check-In Mandiri Harian
            </div>
          </RevealOnScroll>
        </div>
      </section>

      {/* ==================== 3B. PAPAN PENGUMUMAN RESMI (DARI ADMIN) ==================== */}
      {announcements.length > 0 && (
        <section
          id="pengumuman"
          className="py-16 px-6 md:px-16 bg-[#111111] text-[#F9F8F3] border-b border-stone-800 font-sans-clean scroll-mt-20"
        >
          <div className="max-w-6xl mx-auto space-y-8">
            <RevealOnScroll className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="space-y-2">
                <div className="inline-flex items-center gap-2 text-emerald-400 text-[10px] font-bold uppercase tracking-[0.28em]">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  <span>PAPAN INFORMASI & PENGUMUMAN</span>
                </div>
                <h2 className="text-2xl md:text-4xl font-serif-luxury text-[#F9F8F3]">
                  Kabar Terbaru dari{" "}
                  <span className="italic text-emerald-400">Pengelola Gym</span>
                </h2>
              </div>
              <p className="text-xs text-stone-400 max-w-md">
                Klik kartu pengumuman untuk membaca detail jadwal operasional,
                promo paket VIP, atau informasi terbaru gym.
              </p>
            </RevealOnScroll>

            <div
              className={`grid grid-cols-1 ${
                announcements.length === 1
                  ? "md:grid-cols-1"
                  : announcements.length === 2
                    ? "md:grid-cols-2"
                    : "md:grid-cols-3"
              } gap-5`}
            >
              {announcements.map((item, idx) => (
                <RevealOnScroll key={item.id} delay={idx * 100}>
                  <button
                    type="button"
                    onClick={() => setSelectedAnnouncement(item)}
                    className="w-full h-full text-left bg-stone-900/90 hover:bg-stone-900 border border-stone-800 hover:border-emerald-400/60 rounded-3xl p-6 transition-all duration-300 hover:-translate-y-1 active:scale-[0.99] shadow-lg flex flex-col justify-between space-y-4 cursor-pointer group"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-[10px] font-bold uppercase tracking-wider px-3 py-1 rounded-full border ${getTagBadgeStyle(
                            item.tag,
                          )}`}
                        >
                          {item.tag || "INFO"}
                        </span>
                        <span className="text-[11px] text-stone-500">
                          {formatDateId(item.created_at)}
                        </span>
                      </div>

                      <h3 className="text-lg font-bold text-[#F9F8F3] group-hover:text-emerald-300 transition-colors line-clamp-2">
                        {item.title}
                      </h3>

                      <p className="text-xs text-stone-400 leading-relaxed line-clamp-3">
                        {item.content}
                      </p>
                    </div>

                    <div className="pt-2 border-t border-stone-800/80 flex items-center justify-between text-[11px] font-bold text-emerald-400">
                      <span>Baca Selengkapnya</span>
                      <span className="group-hover:translate-x-1 transition-transform">
                        →
                      </span>
                    </div>
                  </button>
                </RevealOnScroll>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ==================== 4. ABOUT / STORY SECTION ==================== */}
      <section
        id="tentang"
        className="py-24 px-6 md:px-16 max-w-6xl mx-auto text-center space-y-12 scroll-mt-20"
      >
        <RevealOnScroll className="space-y-3">
          <span className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-700 font-sans-clean">
            SEBUAH PERJALANAN MELALUI PLATFORM
          </span>
          <h2 className="text-3xl md:text-5xl font-serif-luxury text-[#0A0A0A]">
            Selamat Datang di{" "}
            <span className="italic text-emerald-800">GYM.</span>
          </h2>
        </RevealOnScroll>

        {/* Photo Collage dengan Efek Hover Zoom & Card Lift */}
        <RevealOnScroll
          delay={100}
          className="flex justify-center items-center -space-x-4 md:-space-x-8 py-8 overflow-visible"
        >
          <div className="group relative w-32 h-44 md:w-48 md:h-64 rounded-2xl bg-stone-300 shadow-xl overflow-hidden transform -rotate-6 hover:rotate-0 hover:scale-105 hover:-translate-y-2 hover:z-30 active:scale-95 transition-all duration-500 border-2 border-white cursor-pointer">
            <img
              src="https://images.unsplash.com/photo-1534438327276-14e5300c3a48?q=80&w=600&auto=format&fit=crop"
              alt="Gym"
              className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500 ease-out"
            />
          </div>

          <div className="group relative w-36 h-48 md:w-52 md:h-72 rounded-2xl bg-stone-400 shadow-2xl overflow-hidden z-10 hover:scale-105 hover:-translate-y-2 hover:z-30 active:scale-95 transition-all duration-500 border-2 border-white cursor-pointer">
            <img
              src="https://images.unsplash.com/photo-1581009146145-b5ef050c2e1e?q=80&w=600&auto=format&fit=crop"
              alt="Latihan"
              className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500 ease-out"
            />
          </div>

          <div className="group relative w-32 h-44 md:w-48 md:h-64 rounded-2xl bg-stone-300 shadow-xl overflow-hidden transform rotate-6 hover:rotate-0 hover:scale-105 hover:-translate-y-2 hover:z-30 active:scale-95 transition-all duration-500 border-2 border-white cursor-pointer">
            <img
              src="https://images.unsplash.com/photo-1517838277536-f5f99be501cd?q=80&w=600&auto=format&fit=crop"
              alt="Fitness"
              className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500 ease-out"
            />
          </div>
        </RevealOnScroll>

        <RevealOnScroll delay={150}>
          <p className="text-xl md:text-3xl font-serif-luxury font-light leading-relaxed max-w-3xl mx-auto text-[#0A0A0A]">
            Menggabungkan fasilitas latihan fisik di gym dengan ekosistem
            digital — mulai dari panduan alat latihan, log nutrisi BMR/TDEE,
            absensi QR Code mandiri, hingga asisten AI Coach pribadi.
          </p>
        </RevealOnScroll>

        {/* 3 Highlight Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-6 font-sans-clean">
          <RevealOnScroll
            delay={0}
            className="bg-[#EAE6DF]/70 hover:bg-[#EAE6DF] p-6 rounded-2xl border border-stone-300/70 hover:border-emerald-700/40 text-center space-y-2 transition-all duration-300 hover:-translate-y-1 shadow-sm"
          >
            <h4 className="font-bold text-base text-[#0A0A0A]">
              Panduan Alat & Latihan
            </h4>
            <p className="text-sm text-stone-600">
              Katalog alat gym lengkap beserta target otot, panduan posisi aman,
              serta rekomendasi set dan repetisi.
            </p>
          </RevealOnScroll>

          <RevealOnScroll
            delay={100}
            className="bg-[#EAE6DF]/70 hover:bg-[#EAE6DF] p-6 rounded-2xl border border-stone-300/70 hover:border-emerald-700/40 text-center space-y-2 transition-all duration-300 hover:-translate-y-1 shadow-sm"
          >
            <h4 className="font-bold text-base text-[#0A0A0A]">
              Nutrisi & Target Kalori
            </h4>
            <p className="text-sm text-stone-600">
              Kalkulasi otomatis BMR, TDEE, dan makronutrisi harian lengkap
              dengan pencatatan asupan makanan.
            </p>
          </RevealOnScroll>

          <RevealOnScroll
            delay={200}
            className="bg-[#EAE6DF]/70 hover:bg-[#EAE6DF] p-6 rounded-2xl border border-stone-300/70 hover:border-emerald-700/40 text-center space-y-2 transition-all duration-300 hover:-translate-y-1 shadow-sm"
          >
            <h4 className="font-bold text-base text-[#0A0A0A]">
              Absensi QR & Kode Harian
            </h4>
            <p className="text-sm text-stone-600">
              Check-in masuk gym lebih praktis via scan QR atau kode harian
              dengan riwayat kehadiran tercatat otomatis.
            </p>
          </RevealOnScroll>
        </div>
      </section>

      {/* ==================== 5. POPULAR PROGRAM ==================== */}
      <section
        id="program"
        className="py-24 px-6 md:px-16 bg-[#EAE6DF] border-t border-stone-300/80 scroll-mt-20"
      >
        <div className="max-w-6xl mx-auto space-y-12">
          <RevealOnScroll className="text-center space-y-2">
            <span className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-800 font-sans-clean">
              PROGRAM LATIHAN TERPOPULER
            </span>
            <h2 className="text-3xl md:text-5xl font-serif-luxury text-[#0A0A0A]">
              Fokus Program VIP
            </h2>
            <p className="text-xs text-stone-600 italic font-serif-luxury">
              Program pilihan yang dirancang dengan metode ilmiah dan
              terstruktur.
            </p>
          </RevealOnScroll>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 font-sans-clean">
            <RevealOnScroll delay={0}>
              <div
                onClick={handleGoToRegister}
                className="h-full bg-[#0A0A0A] text-white rounded-3xl p-6 space-y-4 shadow-xl flex flex-col justify-between group hover:-translate-y-2 active:scale-[0.98] transition-all duration-300 cursor-pointer border border-stone-800 hover:border-emerald-500/50"
              >
                <div className="h-44 rounded-2xl overflow-hidden bg-stone-800">
                  <img
                    src="https://images.unsplash.com/photo-1583454110551-21f2fa2afe61?q=80&w=500&auto=format&fit=crop"
                    alt="Hypertrophy"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                </div>
                <div className="space-y-1">
                  <h3 className="font-serif-luxury text-xl">
                    Hypertrophy Program
                  </h3>
                  <div className="text-xs text-emerald-400 font-bold">
                    VIP Included
                  </div>
                  <p className="text-xs text-stone-400 font-light pt-2">
                    Latihan beban terarah untuk pembentukan massa otot maksimal.
                  </p>
                </div>
              </div>
            </RevealOnScroll>

            <RevealOnScroll delay={100}>
              <div
                onClick={handleGoToRegister}
                className="h-full bg-[#0A0A0A] text-white rounded-3xl p-6 space-y-4 shadow-xl flex flex-col justify-between group hover:-translate-y-2 active:scale-[0.98] transition-all duration-300 cursor-pointer border border-stone-800 hover:border-emerald-500/50"
              >
                <div className="h-44 rounded-2xl overflow-hidden bg-stone-800">
                  <img
                    src="https://images.unsplash.com/photo-1490645935967-10de6ba17061?q=80&w=500&auto=format&fit=crop"
                    alt="AI Meal Plan"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                </div>
                <div className="space-y-1">
                  <h3 className="font-serif-luxury text-xl">AI Meal Planner</h3>
                  <div className="text-xs text-emerald-400 font-bold">
                    Smart Feature
                  </div>
                  <p className="text-xs text-stone-400 font-light pt-2">
                    Rekomendasi takaran makronutrisi harian berdasarkan
                    aktivitas.
                  </p>
                </div>
              </div>
            </RevealOnScroll>

            <RevealOnScroll delay={200}>
              <div
                onClick={handleGoToRegister}
                className="h-full bg-[#0A0A0A] text-white rounded-3xl p-6 space-y-4 shadow-xl flex flex-col justify-between group hover:-translate-y-2 active:scale-[0.98] transition-all duration-300 cursor-pointer border border-stone-800 hover:border-emerald-500/50"
              >
                <div className="h-44 rounded-2xl overflow-hidden bg-stone-800">
                  <img
                    src="https://images.unsplash.com/photo-1517838277536-f5f99be501cd?q=80&w=500&auto=format&fit=crop"
                    alt="Fat Loss"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                </div>
                <div className="space-y-1">
                  <h3 className="font-serif-luxury text-xl">
                    Fat Loss & Conditioning
                  </h3>
                  <div className="text-xs text-emerald-400 font-bold">
                    VIP Included
                  </div>
                  <p className="text-xs text-stone-400 font-light pt-2">
                    Kombinasi cardio dan resistensi untuk efisiensi pembakaran
                    kalori.
                  </p>
                </div>
              </div>
            </RevealOnScroll>

            <RevealOnScroll delay={300}>
              <div
                onClick={handleGoToRegister}
                className="h-full bg-[#0A0A0A] text-white rounded-3xl p-6 space-y-4 shadow-xl flex flex-col justify-between group hover:-translate-y-2 active:scale-[0.98] transition-all duration-300 cursor-pointer border border-stone-800 hover:border-emerald-500/50"
              >
                <div className="h-44 rounded-2xl overflow-hidden bg-stone-800">
                  <img
                    src="https://images.unsplash.com/photo-1534438327276-14e5300c3a48?q=80&w=500&auto=format&fit=crop"
                    alt="Scan QR"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                </div>
                <div className="space-y-1">
                  <h3 className="font-serif-luxury text-xl">QR Access Gym</h3>
                  <div className="text-xs text-emerald-400 font-bold">
                    Mandiri
                  </div>
                  <p className="text-xs text-stone-400 font-light pt-2">
                    Kemudahan absensi dan akses masuk gym tanpa antre di meja
                    kasir.
                  </p>
                </div>
              </div>
            </RevealOnScroll>
          </div>

          <RevealOnScroll
            delay={200}
            className="text-center pt-4 font-sans-clean"
          >
            <button
              onClick={handleGoToRegister}
              className="bg-transparent border border-[#0A0A0A] hover:bg-[#0A0A0A] hover:text-white text-[#0A0A0A] text-xs font-bold px-8 py-3.5 rounded-full transition-all duration-300 uppercase tracking-wider active:scale-95 cursor-pointer"
            >
              Lihat Fitur Lengkap →
            </button>
          </RevealOnScroll>
        </div>
      </section>

      {/* ==================== 6. PROCESS TIMELINE ==================== */}
      <section
        id="proses"
        className="py-24 px-6 md:px-16 bg-[#0A0A0A] text-white scroll-mt-20"
      >
        <div className="max-w-5xl mx-auto space-y-16">
          <RevealOnScroll className="text-center space-y-2">
            <span className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-400 font-sans-clean">
              ALUR PENGGUNAAN PLATFORM
            </span>
            <h2 className="text-3xl md:text-5xl font-serif-luxury">
              Cara Kerja Sistem
            </h2>
          </RevealOnScroll>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-8 relative font-sans-clean">
            <RevealOnScroll
              delay={0}
              className="text-center space-y-4 relative z-10 group"
            >
              <div className="w-20 h-20 mx-auto rounded-full bg-stone-900 border border-stone-700 group-hover:border-emerald-400 group-hover:scale-110 transition-all duration-300 flex items-center justify-center font-serif-luxury text-xl text-emerald-400 shadow-xl">
                01
              </div>
              <h3 className="font-serif-luxury text-xl">Daftar Akun</h3>
              <p className="text-xs text-stone-400 font-light leading-relaxed">
                Buat akun member gratis dan lengkapi profil data fisik Anda di
                dashboard.
              </p>
            </RevealOnScroll>

            <RevealOnScroll
              delay={120}
              className="text-center space-y-4 relative z-10 group"
            >
              <div className="w-20 h-20 mx-auto rounded-full bg-stone-900 border border-stone-700 group-hover:border-emerald-400 group-hover:scale-110 transition-all duration-300 flex items-center justify-center font-serif-luxury text-xl text-emerald-400 shadow-xl">
                02
              </div>
              <h3 className="font-serif-luxury text-xl">Aktifkan VIP</h3>
              <p className="text-xs text-stone-400 font-light leading-relaxed">
                Pilih paket keanggotaan VIP dan selesaikan pembayaran via
                Midtrans atau tunai di gym.
              </p>
            </RevealOnScroll>

            <RevealOnScroll
              delay={240}
              className="text-center space-y-4 relative z-10 group"
            >
              <div className="w-20 h-20 mx-auto rounded-full bg-stone-900 border border-stone-700 group-hover:border-emerald-400 group-hover:scale-110 transition-all duration-300 flex items-center justify-center font-serif-luxury text-xl text-emerald-400 shadow-xl">
                03
              </div>
              <h3 className="font-serif-luxury text-xl">Atur Nutrisi & AI</h3>
              <p className="text-xs text-stone-400 font-light leading-relaxed">
                Hitung kalori harian BMR/TDEE, ikuti panduan alat latihan, dan
                tanya AI Coach kapan saja.
              </p>
            </RevealOnScroll>

            <RevealOnScroll
              delay={360}
              className="text-center space-y-4 relative z-10 group"
            >
              <div className="w-20 h-20 mx-auto rounded-full bg-stone-900 border border-stone-700 group-hover:border-emerald-400 group-hover:scale-110 transition-all duration-300 flex items-center justify-center font-serif-luxury text-xl text-emerald-400 shadow-xl">
                04
              </div>
              <h3 className="font-serif-luxury text-xl">Scan QR Absen</h3>
              <p className="text-xs text-stone-400 font-light leading-relaxed">
                Datang ke gym, scan QR Code atau input kode harian untuk
                mencatat riwayat kehadiran Anda.
              </p>
            </RevealOnScroll>
          </div>
        </div>
      </section>

      {/* ==================== 7. TESTIMONIALS ==================== */}
      <section
        id="testimoni"
        className="py-24 px-6 md:px-16 bg-[#F9F8F3] scroll-mt-20"
      >
        <div className="max-w-6xl mx-auto space-y-12">
          <RevealOnScroll className="text-center space-y-2">
            <span className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-800 font-sans-clean">
              PENGALAMAN MEMBER VIP
            </span>
            <h2 className="text-3xl md:text-5xl font-serif-luxury text-[#0A0A0A]">
              Dipercaya oleh Member
            </h2>
          </RevealOnScroll>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 font-sans-clean items-center">
            <RevealOnScroll delay={0}>
              <div className="bg-[#EAE6DF]/60 hover:bg-[#EAE6DF] p-8 rounded-3xl border border-stone-300/60 space-y-4 transition-all duration-300 hover:-translate-y-1">
                <div className="flex items-center space-x-3">
                  <div className="w-10 h-10 rounded-full bg-[#0A0A0A] text-white font-bold flex items-center justify-center text-xs">
                    RH
                  </div>
                  <div>
                    <h4 className="font-bold text-sm text-[#0A0A0A]">
                      Raldi Hartono
                    </h4>
                    <span className="text-[10px] text-stone-500">
                      Member VIP
                    </span>
                  </div>
                </div>
                <p className="text-xs text-stone-700 italic leading-relaxed font-serif-luxury">
                  "Kalkulasi kalori BMR & TDEE ditambah log makanan harian
                  sangat membantu saya menjaga target surplus otot tanpa
                  menebak-nebak porsi."
                </p>
              </div>
            </RevealOnScroll>

            <RevealOnScroll delay={120}>
              <div className="bg-[#EAE6DF] p-8 rounded-3xl border border-stone-400/80 space-y-4 shadow-lg md:scale-105 transition-all duration-300 hover:-translate-y-1">
                <div className="flex items-center space-x-3">
                  <div className="w-10 h-10 rounded-full bg-emerald-700 text-white font-bold flex items-center justify-center text-xs">
                    AP
                  </div>
                  <div>
                    <h4 className="font-bold text-sm text-[#0A0A0A]">
                      Anisa Putri
                    </h4>
                    <span className="text-[10px] text-emerald-800 font-bold">
                      Member VIP Aktif
                    </span>
                  </div>
                </div>
                <p className="text-xs text-[#0A0A0A] italic leading-relaxed font-serif-luxury">
                  "Fitur absensi QR Code memudahkan check-in langsung dari HP
                  begitu sampai di gym, dan panduan alatnya bikin pemula tidak
                  bingung lagi."
                </p>
              </div>
            </RevealOnScroll>

            <RevealOnScroll delay={240}>
              <div className="bg-[#EAE6DF]/60 hover:bg-[#EAE6DF] p-8 rounded-3xl border border-stone-300/60 space-y-4 transition-all duration-300 hover:-translate-y-1">
                <div className="flex items-center space-x-3">
                  <div className="w-10 h-10 rounded-full bg-[#0A0A0A] text-white font-bold flex items-center justify-center text-xs">
                    BN
                  </div>
                  <div>
                    <h4 className="font-bold text-sm text-[#0A0A0A]">
                      Bima Negara
                    </h4>
                    <span className="text-[10px] text-stone-500">
                      Member VIP
                    </span>
                  </div>
                </div>
                <p className="text-xs text-stone-700 italic leading-relaxed font-serif-luxury">
                  "AI Coach-nya responsif saat saya tanya variasi latihan dada
                  dan punggung sesuai alat yang tersedia di gym."
                </p>
              </div>
            </RevealOnScroll>
          </div>
        </div>
      </section>

      {/* ==================== 8. GALLERY GRID ==================== */}
      <section
        id="fasilitas"
        className="py-16 px-6 md:px-16 max-w-6xl mx-auto scroll-mt-20"
      >
        <RevealOnScroll className="text-center pb-8 space-y-2">
          <span className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-800 font-sans-clean">
            SUASANA AREA LATIHAN
          </span>
          <h2 className="text-3xl font-serif-luxury text-[#0A0A0A]">
            Fasilitas Alat Kami
          </h2>
          <p className="text-xs text-stone-500 font-sans-clean">
            Klik pada foto peralatan untuk melihat detail area dan fungsinya.
          </p>
        </RevealOnScroll>

        <RevealOnScroll
          delay={100}
          className="grid grid-cols-2 md:grid-cols-4 md:grid-rows-2 gap-4 h-auto auto-rows-[160px] sm:auto-rows-[180px] md:auto-rows-fr md:h-96"
        >
          {GYM_GALLERY_ITEMS.map((item) => (
            <div
              key={item.id}
              onClick={() => setSelectedPhoto(item)}
              className={`group relative rounded-2xl overflow-hidden bg-stone-300 cursor-pointer shadow-md hover:shadow-xl active:scale-[0.98] transition-all duration-300 ${item.spanClass}`}
            >
              <img
                src={item.src}
                alt={item.title}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent opacity-80 sm:opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex flex-col justify-end p-4 text-left font-sans-clean">
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                  {item.zone}
                </span>
                <h4 className="text-xs sm:text-sm font-bold text-white">
                  {item.title}
                </h4>
              </div>
            </div>
          ))}
        </RevealOnScroll>
      </section>

      {/* ==================== 9. LOCATION & HOURS ==================== */}
      <section
        id="lokasi"
        className="py-20 px-6 md:px-16 bg-[#F9F8F3] font-sans-clean scroll-mt-20"
      >
        <RevealOnScroll className="max-w-4xl mx-auto bg-[#EAE6DF] p-8 md:p-12 rounded-3xl border border-stone-300/80 shadow-2xl grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
          <div className="space-y-4">
            <div className="w-9 h-9 rounded-full bg-[#0A0A0A] text-emerald-400 flex items-center justify-center text-xs shadow-md">
              📍
            </div>
            <h3 className="text-3xl font-serif-luxury text-[#0A0A0A]">
              Lokasi Kami
            </h3>
            <p className="text-xs text-stone-700 leading-relaxed">
              {gymLocation.address}
            </p>

            <div>
              <a
                href={mapsUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-block bg-[#0A0A0A] hover:bg-emerald-700 text-white text-xs font-bold px-6 py-3 rounded-full transition-all duration-300 uppercase tracking-wider active:scale-95 shadow-md"
              >
                Petunjuk Arah →
              </a>
            </div>
          </div>

          <div className="border-t md:border-t-0 md:border-l border-stone-300/80 pt-6 md:pt-0 md:pl-8 space-y-4">
            <h4 className="font-serif-luxury text-2xl text-[#0A0A0A]">
              Jam Operasional
            </h4>
            {gymLocation.operationalHours ? (
              <div className="space-y-2 text-xs">
                <div className="flex justify-between items-start gap-4 border-b border-stone-300/60 pb-2">
                  <span className="text-stone-600 shrink-0">Jadwal Buka</span>
                  <span className="font-bold text-[#0A0A0A] text-right whitespace-pre-line">
                    {gymLocation.operationalHours}
                  </span>
                </div>
                {!gymLocation.operationalHours
                  .toLowerCase()
                  .includes("minggu") && (
                  <div className="flex justify-between border-b border-stone-300/60 pb-2">
                    <span className="text-stone-600">Minggu</span>
                    <span className="font-bold text-red-700">Tutup</span>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-2 text-xs">
                <div className="flex justify-between border-b border-stone-300/60 pb-2">
                  <span className="text-stone-600">Senin – Jumat</span>
                  <span className="font-bold text-[#0A0A0A] flex items-center gap-2">
                    <span>08:00 – 12:00</span>
                    <span className="text-stone-400 font-normal">|</span>
                    <span>16:00 – 22:00 WIB</span>
                  </span>
                </div>
                <div className="flex justify-between border-b border-stone-300/60 pb-2">
                  <span className="text-stone-600">Sabtu</span>
                  <span className="font-bold text-[#0A0A0A] flex items-center gap-2">
                    <span>08:00 – 12:00</span>
                    <span className="text-stone-400 font-normal">|</span>
                    <span>16:00 – 22:00 WIB</span>
                  </span>
                </div>
                <div className="flex justify-between border-b border-stone-300/60 pb-2">
                  <span className="text-stone-600">Minggu</span>
                  <span className="font-bold text-red-700">Tutup</span>
                </div>
              </div>
            )}
          </div>
        </RevealOnScroll>
      </section>

      {/* ==================== FOOTER UTAMA (SEJAJAR DENGAN NAVBAR) ==================== */}
      <footer className="w-full bg-[#0A0A0A] text-[#F9F8F3] border-t border-stone-800/80 pt-10 pb-4 px-6 md:px-16 font-sans-clean">
        <div className="w-full grid grid-cols-1 md:grid-cols-12 gap-10 pb-6 border-b border-stone-800/60">
          {/* KOLOM 1: BRAND & DESKRIPSI */}
          <div className="md:col-span-5 space-y-4">
            <a
              href="#beranda"
              onClick={(e) => handleSmoothNavigate(e, "#beranda")}
              className="inline-flex items-center space-x-3 cursor-pointer group outline-none focus:outline-none focus-visible:outline-none select-none"
            >
              <TransparentGymLogo className="w-10 h-10 object-contain group-hover:scale-105 transition-transform" />
              <span className="text-2xl font-black tracking-widest text-[#F9F8F3]">
                GYM<span className="text-emerald-400">.</span>
              </span>
            </a>

            <p className="text-xs text-emerald-400 italic font-medium">
              Di mana setiap sesi membentuk versi terbaik diri.
            </p>

            <p className="text-xs text-stone-400 font-medium leading-relaxed max-w-md">
              Platform manajemen kebugaran terpadu dengan panduan alat gym,
              kalkulasi nutrisi BMR & TDEE, absensi QR Code mandiri, serta
              konsultasi AI Coach.
            </p>
          </div>

          {/* KOLOM 2: TAUTAN CEPAT */}
          <div className="md:col-span-4 space-y-4">
            <h4 className="text-sm font-bold text-[#F9F8F3] uppercase tracking-wider">
              Tautan Cepat
            </h4>
            <ul className="space-y-2 text-xs font-medium text-stone-400">
              <li>
                <a
                  href="#beranda"
                  onClick={(e) => handleSmoothNavigate(e, "#beranda")}
                  className="hover:text-emerald-400 transition-colors"
                >
                  Beranda
                </a>
              </li>
              {announcements.length > 0 && (
                <li>
                  <a
                    href="#pengumuman"
                    onClick={(e) => handleSmoothNavigate(e, "#pengumuman")}
                    className="hover:text-emerald-400 transition-colors"
                  >
                    Pengumuman Resmi
                  </a>
                </li>
              )}
              <li>
                <a
                  href="#tentang"
                  onClick={(e) => handleSmoothNavigate(e, "#tentang")}
                  className="hover:text-emerald-400 transition-colors"
                >
                  Tentang
                </a>
              </li>
              <li>
                <a
                  href="#program"
                  onClick={(e) => handleSmoothNavigate(e, "#program")}
                  className="hover:text-emerald-400 transition-colors"
                >
                  Program & Fitur
                </a>
              </li>
              <li>
                <a
                  href="#proses"
                  onClick={(e) => handleSmoothNavigate(e, "#proses")}
                  className="hover:text-emerald-400 transition-colors"
                >
                  Cara Kerja
                </a>
              </li>
              <li>
                <a
                  href="#fasilitas"
                  onClick={(e) => handleSmoothNavigate(e, "#fasilitas")}
                  className="hover:text-emerald-400 transition-colors"
                >
                  Fasilitas Alat
                </a>
              </li>
              <li>
                <a
                  href="#lokasi"
                  onClick={(e) => handleSmoothNavigate(e, "#lokasi")}
                  className="hover:text-emerald-400 transition-colors"
                >
                  Kunjungi
                </a>
              </li>
            </ul>
          </div>

          {/* KOLOM 3: IKUTI KAMI / SOSIAL MEDIA */}
          <div className="md:col-span-3 space-y-4 md:flex md:flex-col md:items-end">
            <div className="space-y-4">
              <h4 className="text-sm font-bold text-[#F9F8F3] uppercase tracking-wider">
                Hubungi & Ikuti
              </h4>

              <div className="flex items-center space-x-3 pt-1">
                {/* Instagram */}
                <a
                  href={socialLinks.instagram || "https://instagram.com"}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="Instagram"
                  className="w-10 h-10 rounded-full bg-stone-900 border border-stone-800 hover:border-emerald-400 hover:bg-emerald-500/10 text-stone-300 hover:text-emerald-400 flex items-center justify-center transition-all shadow-md group active:scale-90"
                >
                  <svg
                    className="w-4 h-4 fill-current group-hover:scale-110 transition-transform"
                    viewBox="0 0 24 24"
                  >
                    <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z" />
                  </svg>
                </a>

                {/* TikTok */}
                <a
                  href={socialLinks.tiktok || "https://tiktok.com"}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="TikTok"
                  className="w-10 h-10 rounded-full bg-stone-900 border border-stone-800 hover:border-emerald-400 hover:bg-emerald-500/10 text-stone-300 hover:text-emerald-400 flex items-center justify-center transition-all shadow-md group active:scale-90"
                >
                  <svg
                    className="w-4 h-4 fill-current group-hover:scale-110 transition-transform"
                    viewBox="0 0 24 24"
                  >
                    <path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.82.56-1.36 1.5-1.41 2.49-.1 1.2.43 2.42 1.38 3.1 1.01.75 2.38.91 3.51.41 1.08-.45 1.83-1.47 1.96-2.62.07-1.37.03-2.75.03-4.12V.02z" />
                  </svg>
                </a>

                {/* WhatsApp Dinamis dari Supabase */}
                {adminWa ? (
                  <a
                    href={`https://wa.me/${adminWa}?text=${encodeURIComponent(
                      "Halo Admin GYM., saya ingin bertanya seputar pendaftaran member dan fasilitas gym.",
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="WhatsApp"
                    className="w-10 h-10 rounded-full bg-stone-900 border border-stone-800 hover:border-emerald-400 hover:bg-emerald-500/10 text-stone-300 hover:text-emerald-400 flex items-center justify-center transition-all shadow-md group active:scale-90"
                  >
                    <svg
                      className="w-4 h-4 fill-current group-hover:scale-110 transition-transform"
                      viewBox="0 0 24 24"
                    >
                      <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99 0-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z" />
                    </svg>
                  </a>
                ) : (
                  <span
                    aria-label="WhatsApp belum tersedia"
                    title="Nomor WhatsApp belum diatur"
                    className="w-10 h-10 rounded-full bg-stone-900 border border-stone-800 text-stone-600 flex items-center justify-center shadow-md cursor-not-allowed"
                  >
                    <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                      <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99 0-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z" />
                    </svg>
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="w-full pt-4 flex flex-col sm:flex-row items-center justify-between text-[11px] text-stone-500 font-medium space-y-2 sm:space-y-0">
          <p>© 2026 GYM Platform. All rights reserved.</p>
          <div className="flex space-x-6">
            <a
              href="#beranda"
              onClick={(e) => handleSmoothNavigate(e, "#beranda")}
              className="hover:text-stone-300 transition-colors"
            >
              Privasi
            </a>
            <a
              href="#beranda"
              onClick={(e) => handleSmoothNavigate(e, "#beranda")}
              className="hover:text-stone-300 transition-colors"
            >
              Syarat & Ketentuan
            </a>
          </div>
        </div>
      </footer>

      {/* ==================== MODAL DETAIL PENGUMUMAN ==================== */}
      {selectedAnnouncement && (
        <div
          onClick={() => setSelectedAnnouncement(null)}
          className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 font-sans-clean animate-hero-1"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={selectedAnnouncement.title}
            onClick={(e) => e.stopPropagation()}
            className="bg-[#161616] text-[#F9F8F3] border border-stone-700 rounded-3xl max-w-lg w-full p-6 sm:p-7 space-y-5 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-3">
              <span
                className={`text-[10px] font-bold uppercase tracking-wider px-3 py-1 rounded-full border ${getTagBadgeStyle(
                  selectedAnnouncement.tag,
                )}`}
              >
                {selectedAnnouncement.tag || "INFO"}
              </span>
              <button
                type="button"
                aria-label="Tutup pengumuman"
                onClick={() => setSelectedAnnouncement(null)}
                className="w-8 h-8 rounded-full bg-stone-800 hover:bg-stone-700 text-stone-300 flex items-center justify-center text-xs cursor-pointer active:scale-90 transition-transform"
              >
                ✕
              </button>
            </div>

            <div className="space-y-2">
              <h3 className="text-xl sm:text-2xl font-serif-luxury font-bold text-white">
                {selectedAnnouncement.title}
              </h3>
              <p className="text-[11px] text-stone-400">
                Dipublikasikan: {formatDateId(selectedAnnouncement.created_at)}
                {selectedAnnouncement.expires_at
                  ? ` · Berlaku s/d ${formatDateId(
                      selectedAnnouncement.expires_at,
                    )}`
                  : ""}
              </p>
            </div>

            <div className="bg-stone-900/90 border border-stone-800 rounded-2xl p-4 text-xs sm:text-sm text-stone-200 leading-relaxed whitespace-pre-line max-h-64 overflow-y-auto">
              {selectedAnnouncement.content}
            </div>

            <div className="flex justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={() => setSelectedAnnouncement(null)}
                className="px-5 py-2.5 rounded-full bg-stone-800 hover:bg-stone-700 text-xs font-bold text-stone-200 cursor-pointer active:scale-95 transition-all"
              >
                Tutup
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedAnnouncement(null);
                  handleGoToRegister();
                }}
                className="px-5 py-2.5 rounded-full bg-emerald-500 hover:bg-emerald-400 text-xs font-bold text-black cursor-pointer active:scale-95 transition-all"
              >
                Gabung Member
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL PREVIEW FOTO ALAT GYM ==================== */}
      {selectedPhoto && (
        <div
          onClick={() => setSelectedPhoto(null)}
          className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 font-sans-clean animate-hero-1"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={selectedPhoto.title}
            onClick={(e) => e.stopPropagation()}
            className="bg-white text-[#0A0A0A] rounded-3xl max-w-lg w-full overflow-hidden shadow-2xl border border-stone-200"
          >
            <div className="relative h-64 sm:h-72 bg-stone-900">
              <img
                src={selectedPhoto.src}
                alt={selectedPhoto.title}
                className="w-full h-full object-cover"
              />
              <button
                type="button"
                aria-label="Tutup preview foto"
                onClick={() => setSelectedPhoto(null)}
                className="absolute top-3 right-3 w-9 h-9 rounded-full bg-black/65 hover:bg-black text-white flex items-center justify-center text-xs cursor-pointer active:scale-90 transition-transform"
              >
                ✕
              </button>
            </div>

            <div className="p-6 space-y-3">
              <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-700 block">
                {selectedPhoto.zone}
              </span>
              <h3 className="text-2xl font-serif-luxury font-bold text-[#0A0A0A]">
                {selectedPhoto.title}
              </h3>
              <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
                {selectedPhoto.desc}
              </p>
              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  onClick={() => setSelectedPhoto(null)}
                  className="px-6 py-2.5 rounded-full bg-[#0A0A0A] hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer active:scale-95 transition-all"
                >
                  Tutup Preview
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
