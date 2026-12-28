import { useEffect, useState } from "react";
import { supabase } from "../lib/supabaseClient";

const normalizeWhatsappNumber = (rawValue) => {
  const digits = String(rawValue ?? "").replace(/\D/g, "");
  if (!digits) return "";
  const normalized = digits.startsWith("0") ? `62${digits.slice(1)}` : digits;
  return normalized.length >= 8 && normalized.length <= 15 ? normalized : "";
};

export default function SuspendedAccountScreen({
  memberName,
  userName,
  reason,
  suspendedReason,
  onLogout,
}) {
  const [adminWa, setAdminWa] = useState("");
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const displayName =
    String(userName ?? "").trim() ||
    String(memberName ?? "").trim() ||
    "Member";
  const displayReason =
    String(reason ?? "").trim() ||
    String(suspendedReason ?? "").trim() ||
    "Pelanggaran tata tertib gym";

  useEffect(() => {
    let isMounted = true;

    const loadAdminWhatsapp = async () => {
      try {
        const { data, error } = await supabase
          .from("gym_settings")
          .select("whatsapp_number")
          .eq("id", 1)
          .maybeSingle();

        if (!isMounted || error || !data?.whatsapp_number) return;
        setAdminWa(normalizeWhatsappNumber(data.whatsapp_number));
      } catch {
        // Biarkan tombol WhatsApp tersembunyi bila koneksi gagal
      }
    };

    loadAdminWhatsapp();

    return () => {
      isMounted = false;
    };
  }, []);

  const handleLogoutClick = async () => {
    if (typeof onLogout !== "function" || isLoggingOut) return;
    setIsLoggingOut(true);
    try {
      await onLogout();
    } catch {
      // Abaikan agar tombol bisa dicoba ulang
    } finally {
      setIsLoggingOut(false);
    }
  };

  const waUrl = adminWa
    ? `https://wa.me/${adminWa}?text=${encodeURIComponent(
        `Halo Admin GYM., saya ingin menanyakan status pembekuan akun atas nama ${displayName}.`,
      )}`
    : "";

  return (
    <div className="min-h-screen bg-[#F7F5EE] flex items-center justify-center p-4 font-sans text-stone-900">
      <div className="bg-white rounded-3xl max-w-md w-full p-7 sm:p-8 border border-red-200/80 shadow-sm text-center space-y-5">
        <div className="w-14 h-14 rounded-2xl bg-red-50 border border-red-200 text-red-600 flex items-center justify-center text-2xl mx-auto">
          ⛔
        </div>

        <div className="space-y-1.5">
          <span className="text-[10px] font-bold tracking-widest uppercase text-red-600 block">
            AKSES AKUN DIBEKUKAN
          </span>
          <h2 className="text-2xl font-serif font-bold text-stone-900">
            Akun Kamu Sedang Ditangguhkan
          </h2>
          <p className="text-xs text-stone-500 leading-relaxed">
            Halo <strong>{displayName}</strong>, akses ke portal member, fitur
            absensi QR/kode, dan transaksi paket VIP dinonaktifkan sementara
            oleh pengelola gym.
          </p>
        </div>

        <div className="bg-red-50/70 border border-red-200/80 rounded-2xl p-3.5 text-left space-y-1">
          <span className="text-[10px] font-bold text-red-700 uppercase tracking-wider block">
            KETERANGAN ADMIN
          </span>
          <p className="text-xs font-semibold text-stone-800">
            {displayReason}
          </p>
        </div>

        <div className="space-y-2.5 pt-1">
          {waUrl && (
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full block bg-[#0e4d35] hover:bg-[#093625] text-white font-bold text-xs py-3.5 rounded-2xl transition-colors"
            >
              Hubungi Admin via WhatsApp
            </a>
          )}

          {typeof onLogout === "function" && (
            <button
              type="button"
              disabled={isLoggingOut}
              onClick={handleLogoutClick}
              className="w-full bg-[#F4F2EC] hover:bg-stone-200 disabled:opacity-60 disabled:cursor-not-allowed text-stone-800 font-bold text-xs py-3.5 rounded-2xl transition-colors cursor-pointer"
            >
              {isLoggingOut ? "Keluar..." : "Keluar dari Akun"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
