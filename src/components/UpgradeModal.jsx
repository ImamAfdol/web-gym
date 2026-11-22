export default function UpgradeModal({ isOpen, onClose, onUpgrade }) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 animate-fade-in">
      <div
        className="absolute inset-0 bg-gray-950/80 backdrop-blur-sm transition-opacity duration-300"
        onClick={onClose}
      ></div>
      <div className="bg-gray-900 rounded-3xl max-w-lg w-full p-10 text-center shadow-2xl border border-orange-950/40 relative z-50 transform transition-all duration-300">
        <div className="w-24 h-24 bg-orange-600 rounded-full flex items-center justify-center text-6xl mx-auto mb-8 shadow-2xl shadow-orange-950">
          👑
        </div>
        <h2 className="text-4xl font-extrabold text-white tracking-tighter mb-4">
          Unlock Potensi Penuh Anda!
        </h2>
        <p className="text-gray-300 mb-10 text-lg leading-relaxed">
          Tingkatkan keanggotaan Anda ke{" "}
          <span className="font-bold text-orange-400">VIP Pro</span> sekarang
          untuk mengakses pelatih AI pintar, analisis nutrisi otomatis, dan
          fitur premium lainnya.
        </p>
        <div className="flex flex-col sm:flex-row gap-4 justify-center">
          <button
            onClick={onClose}
            className="w-full sm:flex-1 px-8 py-4 rounded-2xl text-gray-300 font-semibold hover:bg-gray-800 transition-colors text-base border border-gray-700"
          >
            Nanti Dulu
          </button>
          <button
            onClick={onUpgrade}
            className="w-full sm:flex-1 px-8 py-4 bg-orange-600 text-white rounded-2xl font-bold hover:bg-orange-500 transition-all shadow-lg shadow-orange-900/50 text-base flex items-center justify-center gap-2"
          >
            Upgrade ke VIP Pro 🚀
          </button>
        </div>
      </div>
    </div>
  );
}
