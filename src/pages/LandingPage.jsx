import React from "react";

export default function LandingPage({ onGoToLogin, onGoToRegister }) {
  return (
    <div className="min-h-screen bg-[#F9F8F3] text-[#0A0A0A] font-sans selection:bg-emerald-500 selection:text-white w-full scroll-smooth overflow-x-hidden">
      {/* Import Google Fonts */}
      <style>{`
  @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:ital,wght@0,300..800;1,300..800&display=swap');
  .font-sans-clean { font-family: 'Plus Jakarta Sans', sans-serif; }
`}</style>

      {/* ==================== 1. NAVBAR FIXED ==================== */}
      <nav className="w-full px-6 md:px-16 py-6 flex items-center justify-between fixed top-0 left-0 right-0 z-50 bg-[#0A0A0A]/90 backdrop-blur-md border-b border-stone-800/80 font-sans-clean">
        <div className="flex items-center space-x-3 cursor-pointer">
          <div className="w-8 h-8 rounded-full bg-[#F9F8F3] text-[#0A0A0A] flex items-center justify-center font-black text-xs">
            ⚡
          </div>
          <span className="text-2xl font-black tracking-widest text-[#F9F8F3] font-serif-luxury">
            GYM<span className="text-emerald-400">.</span>
          </span>
        </div>

        <div className="hidden md:flex items-center space-x-8 text-xs uppercase tracking-widest text-stone-300 font-semibold">
          <a
            href="#beranda"
            className="hover:text-emerald-400 transition-colors"
          >
            Beranda
          </a>
          <a
            href="#tentang"
            className="hover:text-emerald-400 transition-colors"
          >
            Tentang
          </a>
          <a
            href="#program"
            className="hover:text-emerald-400 transition-colors"
          >
            Program
          </a>
          <a
            href="#proses"
            className="hover:text-emerald-400 transition-colors"
          >
            Proses
          </a>
          <a
            href="#testimoni"
            className="hover:text-emerald-400 transition-colors"
          >
            Testimoni
          </a>
          <a
            href="#lokasi"
            className="hover:text-emerald-400 transition-colors"
          >
            Kunjungi
          </a>
        </div>

        <div className="flex items-center space-x-4">
          <button
            onClick={onGoToLogin}
            className="text-xs font-bold uppercase tracking-wider text-stone-300 hover:text-white px-3 py-2 transition-all"
          >
            Masuk
          </button>
          <button
            onClick={onGoToRegister}
            className="bg-[#F9F8F3] hover:bg-emerald-400 hover:text-black text-[#0A0A0A] text-xs font-bold px-6 py-2.5 rounded-full transition-all shadow-md tracking-wider uppercase"
          >
            Mulai VIP
          </button>
        </div>
      </nav>

      {/* ==================== 2. HERO SECTION (FULL 1 LAYAR / 100VH + BACKGROUND IMAGE) ==================== */}
      <section
        id="beranda"
        className="relative min-h-screen w-full flex flex-col justify-between items-center text-center bg-[#0A0A0A] text-[#F9F8F3] pt-28 pb-8 px-6 md:px-12 overflow-hidden"
      >
        {/* Background Image & Layer Dark Overlay */}
        <div
          className="absolute inset-0 bg-cover bg-center opacity-70 brightness-110 scale-105"
          style={{
            backgroundImage: "url(./GymLandingPage.png)",
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0A0A0A] via-[#0A0A0A]/60 to-[#0A0A0A]/80 z-0" />

        {/* Spacer kosong untuk penyeimbang tata letak vertikal */}
        <div className="relative z-10"></div>

        {/* Konten Utama Hero */}
        <div className="relative z-10 max-w-4xl mx-auto space-y-8 my-auto">
          <span className="text-[11px] md:text-xs font-bold uppercase tracking-[0.35em] text-emerald-400">
            LATIHAN TERPUSAT · NUTRISI CERDAS BERBASIS AI
          </span>

          <h1 className="text-3xl sm:text-4xl md:text-5xl lg:text-6xl font-extrabold text-[#F9F8F3] tracking-tight leading-tight max-w-3xl mx-auto font-sans-clean">
            Setiap Sesi Membentuk <br />
            <span className="text-emerald-400 italic">Versi Terbaik</span> Diri.
          </h1>

          <p className="text-stone-300 text-sm sm:text-base font-light italic leading-relaxed max-w-2xl mx-auto font-sans-clean">
            Dari presisi kalkulasi kalori harian hingga konsultasi AI Coach,
            setiap langkah latihan dirancang terstruktur untuk mendukung
            transformasi fisik Anda.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-2 font-sans-clean">
            <button
              onClick={onGoToRegister}
              className="w-full sm:w-auto bg-[#F9F8F3] hover:bg-emerald-400 hover:text-black text-[#0A0A0A] font-extrabold text-xs px-9 py-4 rounded-full transition-all shadow-xl tracking-wider uppercase"
            >
              Jelajahi Fitur VIP
            </button>
            <a
              href="#proses"
              className="w-full sm:w-auto bg-transparent hover:bg-stone-900 border border-stone-700 text-[#F9F8F3] font-bold text-xs px-8 py-4 rounded-full transition-all tracking-wider text-center"
            >
              Lihat Cara Kerja
            </a>
          </div>
        </div>

        {/* Indikator SCROLL di bagian bawah layar */}
        <div className="relative z-10 flex flex-col items-center justify-center space-y-2 opacity-60 hover:opacity-100 transition-opacity cursor-pointer">
          <span className="text-[10px] font-bold uppercase tracking-[0.3em] text-stone-400 font-sans-clean">
            SCROLL
          </span>
          <div className="w-[1px] h-8 bg-gradient-to-b from-stone-400 via-emerald-400 to-transparent animate-pulse"></div>
        </div>
      </section>

      {/* ==================== 3. STATS BAR SECTION ==================== */}
      <section className="w-full bg-[#EAE6DF] border-y border-stone-300/70 py-12 px-6 font-sans-clean">
        <div className="max-w-6xl mx-auto grid grid-cols-2 md:grid-cols-4 gap-8 text-center divide-x-0 md:divide-x divide-stone-300/80">
          <div className="space-y-1">
            <div className="text-3xl md:text-5xl font-serif-luxury font-bold text-[#0A0A0A]">
              15+
            </div>
            <div className="text-[10px] md:text-xs font-bold uppercase tracking-[0.2em] text-stone-600">
              Alat Standar
            </div>
          </div>
          <div className="space-y-1">
            <div className="text-3xl md:text-5xl font-serif-luxury font-bold text-[#0A0A0A]">
              2
            </div>
            <div className="text-[10px] md:text-xs font-bold uppercase tracking-[0.2em] text-stone-600">
              Zona Latihan
            </div>
          </div>
          <div className="space-y-1">
            <div className="text-3xl md:text-5xl font-serif-luxury font-bold text-[#0A0A0A]">
              200+
            </div>
            <div className="text-[10px] md:text-xs font-bold uppercase tracking-[0.2em] text-stone-600">
              Member Aktif
            </div>
          </div>
          <div className="space-y-1">
            <div className="text-3xl md:text-5xl font-serif-luxury font-bold text-[#0A0A0A]">
              2026
            </div>
            <div className="text-[10px] md:text-xs font-bold uppercase tracking-[0.2em] text-stone-600">
              Platform Resmi
            </div>
          </div>
        </div>
      </section>

      {/* ==================== 4. ABOUT / STORY SECTION ==================== */}
      <section
        id="tentang"
        className="py-24 px-6 md:px-16 max-w-6xl mx-auto text-center space-y-12"
      >
        <div className="space-y-3">
          <span className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-700 font-sans-clean">
            SEBUAH PERJALANAN MELALUI PLATFORM
          </span>
          <h2 className="text-3xl md:text-5xl font-serif-luxury text-[#0A0A0A]">
            Selamat Datang di{" "}
            <span className="italic text-emerald-800">Gym</span>
          </h2>
        </div>

        {/* Photo Collage dengan Efek Hover Zoom & Card Lift */}
        <div className="flex justify-center items-center -space-x-4 md:-space-x-8 py-8 overflow-visible">
          {/* Foto Kiri (Miring Kiri) */}
          <div className="group relative w-32 h-44 md:w-48 md:h-64 rounded-2xl bg-stone-300 shadow-xl overflow-hidden transform -rotate-6 hover:rotate-0 hover:scale-105 hover:-translate-y-2 hover:z-30 transition-all duration-500 border-2 border-white cursor-pointer">
            <img
              src="https://images.unsplash.com/photo-1534438327276-14e5300c3a48?q=80&w=600&auto=format&fit=crop"
              alt="Gym"
              className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500 ease-out"
            />
          </div>

          {/* Foto Tengah (Tengah & Utama) */}
          <div className="group relative w-36 h-48 md:w-52 md:h-72 rounded-2xl bg-stone-400 shadow-2xl overflow-hidden z-10 hover:scale-105 hover:-translate-y-2 hover:z-30 transition-all duration-500 border-2 border-white cursor-pointer">
            <img
              src="https://images.unsplash.com/photo-1581009146145-b5ef050c2e1e?q=80&w=600&auto=format&fit=crop"
              alt="Latihan"
              className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500 ease-out"
            />
          </div>

          {/* Foto Kanan (Miring Kanan) */}
          <div className="group relative w-32 h-44 md:w-48 md:h-64 rounded-2xl bg-stone-300 shadow-xl overflow-hidden transform rotate-6 hover:rotate-0 hover:scale-105 hover:-translate-y-2 hover:z-30 transition-all duration-500 border-2 border-white cursor-pointer">
            <img
              src="https://images.unsplash.com/photo-1517838277536-f5f99be501cd?q=80&w=600&auto=format&fit=crop"
              alt="Fitness"
              className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500 ease-out"
            />
          </div>
        </div>

        <p className="text-xl md:text-3xl font-serif-luxury font-light leading-relaxed max-w-3xl mx-auto text-[#0A0A0A]">
          Lahir dari komitmen menghadirkan pelatihan fisik yang ilmiah, GYM
          Platform bermula sebagai pusat kebugaran berbasis teknologi terpadu.
        </p>

        {/* 3 Highlight Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-6 font-sans-clean">
          <div className="bg-[#EAE6DF]/60 p-6 rounded-2xl border border-stone-300/60 text-center space-y-2">
            <h4 className="font-bold text-base text-[#0A0A0A]">
              Fasilitas Modern
            </h4>
            <p className="text-sm text-stone-600">
              Peralatan standar tinggi dipantau teratur untuk kenyamanan
              latihan.
            </p>
          </div>
          <div className="bg-[#EAE6DF]/60 p-6 rounded-2xl border border-stone-300/60 text-center space-y-2">
            <h4 className="font-bold text-base text-[#0A0A0A]">
              Nutrisi Presisi AI
            </h4>
            <p className="text-sm text-stone-600">
              Kalkulasi BMR & TDEE otomatis disesuaikan dengan target fisik
              Anda.
            </p>
          </div>
          <div className="bg-[#EAE6DF]/60 p-6 rounded-2xl border border-stone-300/60 text-center space-y-2">
            <h4 className="font-bold text-base text-[#0A0A0A]">
              Absensi QR Instant
            </h4>
            <p className="text-sm text-stone-600">
              Sistem check-in mandiri langsung dari ponsel dengan verifikasi
              cepat.
            </p>
          </div>
        </div>
      </section>

      {/* ==================== 5. POPULAR PROGRAM ==================== */}
      <section
        id="program"
        className="py-24 px-6 md:px-16 bg-[#EAE6DF] border-t border-stone-300/80"
      >
        <div className="max-w-6xl mx-auto space-y-12">
          <div className="text-center space-y-2">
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
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 font-sans-clean">
            <div className="bg-[#0A0A0A] text-white rounded-3xl p-6 space-y-4 shadow-xl flex flex-col justify-between group hover:-translate-y-1 transition-all">
              <div className="h-44 rounded-2xl overflow-hidden bg-stone-800">
                <img
                  src="https://images.unsplash.com/photo-1583454110551-21f2fa2afe61?q=80&w=500&auto=format&fit=crop"
                  alt="Hypertrophy"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform"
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

            <div className="bg-[#0A0A0A] text-white rounded-3xl p-6 space-y-4 shadow-xl flex flex-col justify-between group hover:-translate-y-1 transition-all">
              <div className="h-44 rounded-2xl overflow-hidden bg-stone-800">
                <img
                  src="https://images.unsplash.com/photo-1490645935967-10de6ba17061?q=80&w=500&auto=format&fit=crop"
                  alt="AI Meal Plan"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                />
              </div>
              <div className="space-y-1">
                <h3 className="font-serif-luxury text-xl">AI Meal Planner</h3>
                <div className="text-xs text-emerald-400 font-bold">
                  Smart Feature
                </div>
                <p className="text-xs text-stone-400 font-light pt-2">
                  Rekomendasi takaran makronutrisi harian berdasarkan aktivitas.
                </p>
              </div>
            </div>

            <div className="bg-[#0A0A0A] text-white rounded-3xl p-6 space-y-4 shadow-xl flex flex-col justify-between group hover:-translate-y-1 transition-all">
              <div className="h-44 rounded-2xl overflow-hidden bg-stone-800">
                <img
                  src="https://images.unsplash.com/photo-1517838277536-f5f99be501cd?q=80&w=500&auto=format&fit=crop"
                  alt="Fat Loss"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform"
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

            <div className="bg-[#0A0A0A] text-white rounded-3xl p-6 space-y-4 shadow-xl flex flex-col justify-between group hover:-translate-y-1 transition-all">
              <div className="h-44 rounded-2xl overflow-hidden bg-stone-800">
                <img
                  src="https://images.unsplash.com/photo-1534438327276-14e5300c3a48?q=80&w=500&auto=format&fit=crop"
                  alt="Scan QR"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform"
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
          </div>

          <div className="text-center pt-4 font-sans-clean">
            <button
              onClick={onGoToRegister}
              className="bg-transparent border border-[#0A0A0A] hover:bg-[#0A0A0A] hover:text-white text-[#0A0A0A] text-xs font-bold px-8 py-3 rounded-full transition-all uppercase tracking-wider"
            >
              Lihat Fitur Lengkap →
            </button>
          </div>
        </div>
      </section>

      {/* ==================== 6. PROCESS TIMELINE ==================== */}
      <section
        id="proses"
        className="py-24 px-6 md:px-16 bg-[#0A0A0A] text-white"
      >
        <div className="max-w-5xl mx-auto space-y-16">
          <div className="text-center space-y-2">
            <span className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-400 font-sans-clean">
              ALUR PENGGUNAAN PLATFORM
            </span>
            <h2 className="text-3xl md:text-5xl font-serif-luxury">
              Proses Kami
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-8 relative font-sans-clean">
            <div className="text-center space-y-4 relative z-10">
              <div className="w-20 h-20 mx-auto rounded-full bg-stone-900 border border-stone-700 flex items-center justify-center font-serif-luxury text-xl text-emerald-400 shadow-xl">
                01
              </div>
              <h3 className="font-serif-luxury text-xl">Daftar Akun</h3>
              <p className="text-xs text-stone-400 font-light leading-relaxed">
                Buat akun member dan aktifkan paket keanggotaan VIP.
              </p>
            </div>

            <div className="text-center space-y-4 relative z-10">
              <div className="w-20 h-20 mx-auto rounded-full bg-stone-900 border border-stone-700 flex items-center justify-center font-serif-luxury text-xl text-emerald-400 shadow-xl">
                02
              </div>
              <h3 className="font-serif-luxury text-xl">Hitung Nutrisi</h3>
              <p className="text-xs text-stone-400 font-light leading-relaxed">
                Masukkan data fisik untuk rekomendasi kalori harian dari AI.
              </p>
            </div>

            <div className="text-center space-y-4 relative z-10">
              <div className="w-20 h-20 mx-auto rounded-full bg-stone-900 border border-stone-700 flex items-center justify-center font-serif-luxury text-xl text-emerald-400 shadow-xl">
                03
              </div>
              <h3 className="font-serif-luxury text-xl">Scan QR Absen</h3>
              <p className="text-xs text-stone-400 font-light leading-relaxed">
                Datang ke gym dan absen mandiri menggunakan QR Code.
              </p>
            </div>

            <div className="text-center space-y-4 relative z-10">
              <div className="w-20 h-20 mx-auto rounded-full bg-stone-900 border border-stone-700 flex items-center justify-center font-serif-luxury text-xl text-emerald-400 shadow-xl">
                04
              </div>
              <h3 className="font-serif-luxury text-xl">Evaluasi Progres</h3>
              <p className="text-xs text-stone-400 font-light leading-relaxed">
                Pantau perkembangan sesi dan konsultasikan ke AI Coach.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ==================== 7. TESTIMONIALS ==================== */}
      <section id="testimoni" className="py-24 px-6 md:px-16 bg-[#F9F8F3]">
        <div className="max-w-6xl mx-auto space-y-12">
          <div className="text-center space-y-2">
            <span className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-800 font-sans-clean">
              PENGALAMAN MEMBER VIP
            </span>
            <h2 className="text-3xl md:text-5xl font-serif-luxury text-[#0A0A0A]">
              Dipercaya oleh Member
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 font-sans-clean">
            <div className="bg-[#EAE6DF]/50 p-8 rounded-3xl border border-stone-300/60 space-y-4">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-full bg-[#0A0A0A] text-white font-bold flex items-center justify-center text-xs">
                  RH
                </div>
                <div>
                  <h4 className="font-bold text-sm text-[#0A0A0A]">
                    Raldi Hartono
                  </h4>
                  <span className="text-[10px] text-stone-500">Member VIP</span>
                </div>
              </div>
              <p className="text-xs text-stone-700 italic leading-relaxed font-serif-luxury">
                "Kalkulasi kalori dari AI sangat membantu menjaga konsistensi
                latihan harian saya."
              </p>
            </div>

            <div className="bg-[#EAE6DF] p-8 rounded-3xl border border-stone-400/80 space-y-4 shadow-lg scale-105">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-full bg-emerald-600 text-white font-bold flex items-center justify-center text-xs">
                  AP
                </div>
                <div>
                  <h4 className="font-bold text-sm text-[#0A0A0A]">
                    Anisa Putri
                  </h4>
                  <span className="text-[10px] text-stone-600 font-bold">
                    Member VIP Pro
                  </span>
                </div>
              </div>
              <p className="text-xs text-[#0A0A0A] italic leading-relaxed font-serif-luxury">
                "Fitur absensi QR Code memudahkan saya tanpa perlu ribet di meja
                kasir. Sangat modern!"
              </p>
            </div>

            <div className="bg-[#EAE6DF]/50 p-8 rounded-3xl border border-stone-300/60 space-y-4">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-full bg-[#0A0A0A] text-white font-bold flex items-center justify-center text-xs">
                  BN
                </div>
                <div>
                  <h4 className="font-bold text-sm text-[#0A0A0A]">
                    Bima Negara
                  </h4>
                  <span className="text-[10px] text-stone-500">Member VIP</span>
                </div>
              </div>
              <p className="text-xs text-stone-700 italic leading-relaxed font-serif-luxury">
                "Pengingat jadwal latihan via WhatsApp membuat motivasi
                berolahraga tetap terjaga."
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ==================== 8. GALLERY GRID ==================== */}
      <section className="py-16 px-6 md:px-16 max-w-6xl mx-auto">
        <div className="text-center pb-8 space-y-2">
          <span className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-800 font-sans-clean">
            SUASANA KANVAS LATIHAN
          </span>
          <h2 className="text-3xl font-serif-luxury text-[#0A0A0A]">
            Fasilitas Kami
          </h2>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 h-96">
          <div className="rounded-2xl overflow-hidden bg-stone-300 col-span-1 row-span-2">
            <img
              src="https://images.unsplash.com/photo-1534438327276-14e5300c3a48?q=80&w=600&auto=format&fit=crop"
              alt="Gym 1"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="rounded-2xl overflow-hidden bg-stone-300 col-span-2 row-span-1">
            <img
              src="https://images.unsplash.com/photo-1517838277536-f5f99be501cd?q=80&w=800&auto=format&fit=crop"
              alt="Gym 2"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="rounded-2xl overflow-hidden bg-stone-300 col-span-1 row-span-2">
            <img
              src="https://images.unsplash.com/photo-1581009146145-b5ef050c2e1e?q=80&w=600&auto=format&fit=crop"
              alt="Gym 3"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="rounded-2xl overflow-hidden bg-stone-300 col-span-2 row-span-1">
            <img
              src="https://images.unsplash.com/photo-1583454110551-21f2fa2afe61?q=80&w=800&auto=format&fit=crop"
              alt="Gym 4"
              className="w-full h-full object-cover"
            />
          </div>
        </div>
      </section>

      {/* ==================== 9. LOCATION & HOURS ==================== */}
      <section
        id="lokasi"
        className="py-20 px-6 md:px-16 bg-[#F9F8F3] font-sans-clean"
      >
        <div className="max-w-4xl mx-auto bg-[#EAE6DF] p-8 md:p-12 rounded-3xl border border-stone-300/80 shadow-2xl grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
          <div className="space-y-4">
            <div className="w-8 h-8 rounded-full bg-[#0A0A0A] text-emerald-400 flex items-center justify-center text-xs">
              📍
            </div>
            <h3 className="text-3xl font-serif-luxury text-[#0A0A0A]">
              Lokasi Kami
            </h3>
            <p className="text-xs text-stone-600 leading-relaxed">
              Jl. A. Yani, Kota Jambi, Provinsi Jambi.
            </p>
            <a
              href="https://maps.google.com"
              target="_blank"
              rel="noreferrer"
              className="inline-block bg-[#0A0A0A] hover:bg-emerald-600 text-white text-xs font-bold px-6 py-3 rounded-full transition-all uppercase tracking-wider"
            >
              Petunjuk Arah →
            </a>
          </div>

          <div className="border-t md:border-t-0 md:border-l border-stone-300/80 pt-6 md:pt-0 md:pl-8 space-y-4">
            <h4 className="font-serif-luxury text-2xl text-[#0A0A0A]">
              Jam Operasional
            </h4>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between border-b border-stone-300/60 pb-2">
                <span className="text-stone-600">Senin – Jumat</span>
                <span className="font-bold text-[#0A0A0A] flex items-center gap-2">
                  <span>08:00 – 12:00</span>
                  <span className="text-stone-300 font-normal">|</span>
                  <span>16:00 – 22:00 WIB</span>
                </span>
              </div>
              <div className="flex justify-between border-b border-stone-300/60 pb-2">
                <span className="text-stone-600">Sabtu</span>
                <span className="font-bold text-[#0A0A0A] flex items-center gap-2">
                  <span>08:00 – 12:00</span>
                  <span className="text-stone-300 font-normal">|</span>
                  <span>16:00 – 22:00 WIB</span>
                </span>
              </div>
              <div className="flex justify-between border-b border-stone-300/60 pb-2">
                <span className="text-stone-600">Minggu</span>
                <span className="font-bold text-[#0A0A0A]">Close</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ==================== FOOTER UTAMA (JARAK LEBIH RINGKAS) ==================== */}
      <footer className="w-full bg-[#0A0A0A] text-[#F9F8F3] border-t border-stone-800/80 pt-10 pb-4 px-6 md:px-16 font-sans-clean">
        <div className="max-w-6xl mx-auto grid grid-cols-1 md:grid-cols-12 gap-10 pb-6 border-b border-stone-800/60">
          {/* KOLOM 1: BRAND & DESKRIPSI (4 Kolom) */}
          <div className="md:col-span-5 space-y-4">
            {/* Logo Brand */}
            <div className="flex items-center space-x-3 cursor-pointer">
              <div className="w-8 h-8 rounded-full bg-[#F9F8F3] text-[#0A0A0A] flex items-center justify-center font-black text-xs">
                ⚡
              </div>
              <span className="text-2xl font-black tracking-widest text-[#F9F8F3]">
                GYM<span className="text-emerald-400">.</span>
              </span>
            </div>

            {/* Sub-tagline Italic */}
            <p className="text-xs text-emerald-400 italic font-medium">
              Di mana setiap sesi membentuk versi terbaik diri.
            </p>

            {/* Deskripsi Singkat */}
            <p className="text-xs text-stone-400 font-medium leading-relaxed max-w-sm">
              Platform kebugaran berbasis web dengan integrasi kalkulasi nutrisi
              presisi berbasis AI, absensi QR Code mandiri, dan jadwal latihan
              terpusat.
            </p>
          </div>

          {/* KOLOM 2: TAUTAN CEPAT (4 Kolom) */}
          <div className="md:col-span-4 space-y-4">
            <h4 className="text-sm font-bold text-[#F9F8F3] uppercase tracking-wider">
              Tautan Cepat
            </h4>
            <ul className="space-y-2 text-xs font-medium text-stone-400">
              <li>
                <a
                  href="#beranda"
                  className="hover:text-emerald-400 transition-colors"
                >
                  Beranda
                </a>
              </li>
              <li>
                <a
                  href="#tentang"
                  className="hover:text-emerald-400 transition-colors"
                >
                  Tentang
                </a>
              </li>
              <li>
                <a
                  href="#program"
                  className="hover:text-emerald-400 transition-colors"
                >
                  Program
                </a>
              </li>
              <li>
                <a
                  href="#proses"
                  className="hover:text-emerald-400 transition-colors"
                >
                  Proses
                </a>
              </li>
              <li>
                <a
                  href="#testimoni"
                  className="hover:text-emerald-400 transition-colors"
                >
                  Testimoni
                </a>
              </li>
              <li>
                <a
                  href="#lokasi"
                  className="hover:text-emerald-400 transition-colors"
                >
                  Kunjungi
                </a>
              </li>
            </ul>
          </div>

          {/* KOLOM 3: IKUTI KAMI / SOSIAL MEDIA (3 Kolom) */}
          <div className="md:col-span-3 space-y-4">
            <h4 className="text-sm font-bold text-[#F9F8F3] uppercase tracking-wider">
              Ikuti Kami
            </h4>

            {/* Lingkaran Ikon Sosial Media */}
            <div className="flex items-center space-x-3 pt-1">
              {/* Instagram */}
              <a
                href="https://instagram.com"
                target="_blank"
                rel="noreferrer"
                aria-label="Instagram"
                className="w-10 h-10 rounded-full bg-stone-900 border border-stone-800 hover:border-emerald-400 hover:bg-emerald-500/10 text-stone-300 hover:text-emerald-400 flex items-center justify-center transition-all shadow-md group"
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
                href="https://tiktok.com"
                target="_blank"
                rel="noreferrer"
                aria-label="TikTok"
                className="w-10 h-10 rounded-full bg-stone-900 border border-stone-800 hover:border-emerald-400 hover:bg-emerald-500/10 text-stone-300 hover:text-emerald-400 flex items-center justify-center transition-all shadow-md group"
              >
                <svg
                  className="w-4 h-4 fill-current group-hover:scale-110 transition-transform"
                  viewBox="0 0 24 24"
                >
                  <path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.82.56-1.36 1.5-1.41 2.49-.1 1.2.43 2.42 1.38 3.1 1.01.75 2.38.91 3.51.41 1.08-.45 1.83-1.47 1.96-2.62.07-1.37.03-2.75.03-4.12V.02z" />
                </svg>
              </a>

              {/* WhatsApp */}
              <a
                href="https://wa.me/6281234567890"
                target="_blank"
                rel="noreferrer"
                aria-label="WhatsApp"
                className="w-10 h-10 rounded-full bg-stone-900 border border-stone-800 hover:border-emerald-400 hover:bg-emerald-500/10 text-stone-300 hover:text-emerald-400 flex items-center justify-center transition-all shadow-md group"
              >
                <svg
                  className="w-4 h-4 fill-current group-hover:scale-110 transition-transform"
                  viewBox="0 0 24 24"
                >
                  <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99 0-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z" />
                </svg>
              </a>
            </div>
          </div>
        </div>

        {/* BAGIAN COPYRIGHT PALING BAWAH */}
        <div className="max-w-6xl mx-auto pt-4 flex flex-col sm:flex-row items-center justify-between text-[11px] text-stone-500 font-medium space-y-2 sm:space-y-0">
          <p>© 2026 GYM Platform. All rights reserved.</p>
          <div className="flex space-x-6">
            <a
              href="#beranda"
              className="hover:text-stone-300 transition-colors"
            >
              Privasi
            </a>
            <a
              href="#beranda"
              className="hover:text-stone-300 transition-colors"
            >
              Syarat & Ketentuan
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
