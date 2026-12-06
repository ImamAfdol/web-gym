import React from "react";

export default function UpgradeModal({ isOpen, onClose, onUpgrade }) {
  if (!isOpen) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4 font-sans"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-3xl max-w-md w-full overflow-hidden shadow-2xl border border-stone-200/80 animate-in fade-in zoom-in-95 duration-200"
      >
        {/* HEADER DARK FOREST GREEN */}
        <div className="bg-[#112217] text-white p-6 sm:p-7 relative">
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal"
            className="absolute top-5 right-5 w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-stone-200 hover:text-white flex items-center justify-center text-xs font-bold transition-colors cursor-pointer"
          >
            ✕
          </button>

          <span className="inline-block bg-emerald-800/60 text-emerald-200 border border-emerald-600/30 text-[10px] font-bold uppercase tracking-widest px-3 py-1 rounded-full mb-3">
            GYM. VIP MEMBERSHIP
          </span>

          <h3 className="text-2xl sm:text-3xl font-serif font-bold text-white tracking-tight leading-snug">
            Buka Akses Penuh Member VIP.
          </h3>
          <p className="text-xs text-stone-300 mt-2 leading-relaxed">
            Aktifkan keanggotaan VIP untuk menggunakan fitur check-in gym dan
            pendampingan latihan secara menyeluruh.
          </p>
        </div>

        {/* DAFTAR MANFAAT VIP */}
        <div className="p-6 sm:p-7 space-y-5">
          <div className="bg-[#E6F0EC]/70 border border-emerald-200/60 rounded-2xl p-4 space-y-2.5">
            <div className="flex items-start space-x-2.5 text-xs text-stone-800">
              <span className="text-emerald-800 font-black mt-0.5">✓</span>
              <span>
                <strong>Scan QR Absensi Gym</strong> untuk check-in dan
                pencatatan kehadiran otomatis.
              </span>
            </div>
            <div className="flex items-start space-x-2.5 text-xs text-stone-800">
              <span className="text-emerald-800 font-black mt-0.5">✓</span>
              <span>
                <strong>Pelatih AI &amp; Modifikasi Gerakan</strong> yang
                disesuaikan dengan target latihanmu.
              </span>
            </div>
            <div className="flex items-start space-x-2.5 text-xs text-stone-800">
              <span className="text-emerald-800 font-black mt-0.5">✓</span>
              <span>
                <strong>Pencatatan Konsistensi &amp; Jurnal Lengkap</strong>{" "}
                untuk memantau progres harian.
              </span>
            </div>
          </div>

          {/* TOMBOL AKSI */}
          <div className="grid grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="w-full bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-xs py-3.5 rounded-2xl transition-colors cursor-pointer"
            >
              Nanti Dulu
            </button>
            <button
              type="button"
              onClick={onUpgrade}
              className="w-full bg-[#D4AF37] hover:bg-[#c29f30] text-stone-950 font-bold text-xs py-3.5 rounded-2xl shadow-sm transition-all cursor-pointer"
            >
              Upgrade ke VIP ➔
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
