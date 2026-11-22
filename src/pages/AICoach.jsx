export default function AICoach({ isVip, onRestrictedClick }) {
  return (
    <div className="max-w-4xl mx-auto space-y-8 py-6">
      <div className="text-center space-y-2">
        <span className="bg-lime-400/10 text-lime-400 border border-lime-400/20 text-xs font-bold px-4 py-1.5 rounded-full uppercase tracking-wider">
          Layanan Cerdas AI
        </span>
        <h1 className="text-3xl md:text-4xl font-black text-white tracking-tight">
          AI FITNESS COACH
        </h1>
        <p className="text-gray-400 text-sm max-w-lg mx-auto">
          Konsultasikan teknik latihan, rekomendasi beban, atau evaluasi
          kebugaran Anda secara instan bersama asisten cerdas.
        </p>
      </div>

      <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-6 md:p-8 space-y-6 shadow-2xl">
        {/* Chat Box Area */}
        <div className="space-y-4 min-h-[280px] max-h-[400px] overflow-y-auto pr-2">
          <div className="bg-black/70 border border-zinc-800 p-4 rounded-xl max-w-lg space-y-1">
            <p className="text-xs text-lime-400 font-bold">
              🤖 Gym AI Assistant
            </p>
            <p className="text-sm text-gray-200">
              Halo! Saya siap membantu Anda menyusun program latihan dan
              menjawab pertanyaan seputar kebugaran hari ini. Ada yang ingin
              didiskusikan?
            </p>
          </div>
        </div>

        {/* Input Area */}
        <div className="flex gap-3 pt-4 border-t border-zinc-800">
          <input
            type="text"
            placeholder={
              isVip
                ? "Ketik pertanyaan kebugaran Anda di sini..."
                : "Fitur chat AI eksklusif untuk member VIP. Klik Upgrade untuk membuka."
            }
            disabled={!isVip}
            className="flex-1 bg-black border border-zinc-800 rounded-xl px-4 py-3.5 text-sm text-white focus:outline-none focus:border-lime-400 disabled:opacity-50"
          />
          <button
            onClick={!isVip ? onRestrictedClick : undefined}
            className={`font-extrabold px-7 py-3.5 rounded-xl text-sm transition-all shadow-lg ${isVip ? "bg-lime-400 text-black hover:bg-lime-300 shadow-lime-400/20" : "bg-amber-400 text-black hover:bg-amber-300 shadow-amber-400/20"}`}
          >
            {isVip ? "Kirim Pesan" : "Upgrade VIP"}
          </button>
        </div>
      </div>
    </div>
  );
}
