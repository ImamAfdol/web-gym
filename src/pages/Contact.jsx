export default function Contact() {
  return (
    <div className="max-w-4xl mx-auto space-y-8 py-6">
      <div className="text-center space-y-2">
        <span className="text-xs text-lime-400 font-bold tracking-wider uppercase">
          Pusat Layanan
        </span>
        <h1 className="text-3xl md:text-4xl font-black text-white tracking-tight">
          HUBUNGI KAMI
        </h1>
        <p className="text-gray-400 text-sm">
          Kunjungi lokasi pusat kebugaran kami atau kirimkan pesan untuk
          informasi pendaftaran.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        {/* Info Kontak */}
        <div className="bg-zinc-900/80 border border-zinc-800 p-8 rounded-2xl space-y-6">
          <h3 className="text-xl font-bold text-white">Informasi & Lokasi</h3>
          <div className="space-y-4 text-sm text-gray-300">
            <div className="flex items-start gap-3">
              <span className="text-lime-400 font-bold text-lg">📍</span>
              <div>
                <strong className="block text-white">Alamat Pusat:</strong>
                <span>Jl. Jendral Sudirman No. 45, Kota Jambi</span>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <span className="text-lime-400 font-bold text-lg">📞</span>
              <div>
                <strong className="block text-white">
                  Telepon / WhatsApp:
                </strong>
                <span>+62 812-3456-7890</span>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <span className="text-lime-400 font-bold text-lg">✉️</span>
              <div>
                <strong className="block text-white">Email Resmi:</strong>
                <span>support@gymai-platform.com</span>
              </div>
            </div>
          </div>
        </div>

        {/* Form Pesan */}
        <div className="bg-zinc-900/80 border border-zinc-800 p-8 rounded-2xl space-y-4">
          <h3 className="text-xl font-bold text-white">Kirim Pesan Cepat</h3>
          <div className="space-y-3.5 text-sm">
            <input
              type="text"
              placeholder="Nama Lengkap"
              className="w-full bg-black border border-zinc-800 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-lime-400"
            />
            <input
              type="email"
              placeholder="Alamat Email"
              className="w-full bg-black border border-zinc-800 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-lime-400"
            />
            <textarea
              placeholder="Tuliskan pesan atau pertanyaan Anda..."
              rows="3"
              className="w-full bg-black border border-zinc-800 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-lime-400"
            ></textarea>
            <button className="w-full bg-lime-400 hover:bg-lime-300 text-black font-bold py-3.5 rounded-xl transition-all shadow-lg shadow-lime-400/10">
              Kirim Pesan
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
