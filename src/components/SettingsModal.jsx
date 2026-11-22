import React, { useState } from "react";

export default function SettingsModal({
  isOpen,
  onClose,
  userName = "Nayla",
  isVip = false,
  onLogout,
  onUpdateUser,
}) {
  const [activeTab, setActiveTab] = useState("profile");

  // State Form
  const [profileData, setProfileData] = useState({
    fullName: userName,
    username: "nayla_fit",
    email: "nayla@example.com",
    phone: "+62 812-3456-7890",
  });

  const [fitnessData, setFitnessData] = useState({
    weight: "55",
    height: "165",
    gender: "female",
    birthDate: "2002-05-14",
    goal: "weight_loss",
    calories: "2200",
    protein: "175",
    carbs: "250",
    fat: "60",
  });

  const [notifications, setNotifications] = useState({
    workoutReminder: true,
    nutritionReminder: true,
    promoEmail: false,
  });

  const [preferences, setPreferences] = useState({
    theme: "light",
    language: "id",
    unit: "metric",
  });

  const [security, setSecurity] = useState({
    twoFactor: false,
    isPrivateProfile: false,
  });

  if (!isOpen) return null;

  const handleSaveAll = (e) => {
    e.preventDefault();
    if (onUpdateUser) {
      onUpdateUser({ fullName: profileData.fullName });
    }
    onClose();
  };

  const tabs = [
    { id: "profile", label: "Profil & Akun", icon: "👤" },
    { id: "fitness", label: "Metric & Target", icon: "⚖️" },
    { id: "billing", label: "Langganan", icon: "💳" },
    { id: "notifications", label: "Notifikasi", icon: "🔔" },
    { id: "preferences", label: "Tampilan & Preferensi", icon: "⚙️" },
    { id: "security", label: "Keamanan & Privasi", icon: "🔒" },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-3xl w-full h-[85vh] flex flex-col shadow-2xl overflow-hidden border border-stone-100 font-sans text-stone-800">
        {/* HEADER MODAL */}
        <div className="px-6 py-4 border-b border-stone-100 flex items-center justify-between shrink-0">
          <h3 className="text-base font-black text-stone-900">
            Pengaturan Akun & Preferensi
          </h3>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-stone-100 text-stone-500 hover:bg-stone-200 flex items-center justify-center font-bold text-xs transition-colors"
          >
            ✕
          </button>
        </div>

        {/* BODY MODAL */}
        <div className="flex-1 flex overflow-hidden">
          {/* SIDEBAR TAB (KIRI) */}
          <aside className="w-56 bg-stone-50 border-r border-stone-100 p-3 space-y-1 overflow-y-auto shrink-0">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`w-full flex items-center space-x-2.5 px-3 py-2.5 rounded-xl text-xs font-bold transition-all ${
                  activeTab === tab.id
                    ? "bg-white text-emerald-700 shadow-sm border border-stone-200/60"
                    : "text-stone-500 hover:bg-stone-100"
                }`}
              >
                <span>{tab.icon}</span>
                <span className="truncate">{tab.label}</span>
              </button>
            ))}

            <div className="pt-4 mt-4 border-t border-stone-200/60">
              <button
                onClick={() => {
                  onClose();
                  if (onLogout) onLogout();
                }}
                className="w-full flex items-center space-x-2.5 px-3 py-2.5 rounded-xl text-xs font-bold text-red-600 hover:bg-red-50 transition-colors"
              >
                <span>🚪</span>
                <span>Keluar (Logout)</span>
              </button>
            </div>
          </aside>

          {/* KONTEN UTAMA (KANAN) */}
          <main className="flex-1 p-6 overflow-y-auto">
            <form onSubmit={handleSaveAll} className="space-y-6">
              {/* TAB 1: PROFIL & AKUN */}
              {activeTab === "profile" && (
                <div className="space-y-4">
                  <h4 className="text-xs font-extrabold uppercase text-stone-400 tracking-wider">
                    Profil & Informasi Pribadi
                  </h4>

                  <div className="flex items-center space-x-4 bg-stone-50 p-3 rounded-2xl border border-stone-100">
                    <div className="w-12 h-12 rounded-full bg-emerald-600 text-white font-black flex items-center justify-center text-base">
                      {profileData.fullName.substring(0, 1).toUpperCase()}
                    </div>
                    <div className="flex space-x-2">
                      <button
                        type="button"
                        className="text-xs font-bold bg-white border border-stone-200 px-3 py-1.5 rounded-xl text-stone-700 hover:bg-stone-50"
                      >
                        Unggah Foto
                      </button>
                      <button
                        type="button"
                        className="text-xs font-bold text-red-500 hover:underline px-2"
                      >
                        Hapus
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[10px] font-bold text-stone-500 uppercase block mb-1">
                        Nama Lengkap
                      </label>
                      <input
                        type="text"
                        value={profileData.fullName}
                        onChange={(e) =>
                          setProfileData({
                            ...profileData,
                            fullName: e.target.value,
                          })
                        }
                        className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3 py-2 text-xs font-medium focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-stone-500 uppercase block mb-1">
                        Username
                      </label>
                      <input
                        type="text"
                        value={profileData.username}
                        onChange={(e) =>
                          setProfileData({
                            ...profileData,
                            username: e.target.value,
                          })
                        }
                        className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3 py-2 text-xs font-medium focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[10px] font-bold text-stone-500 uppercase block mb-1">
                        Email
                      </label>
                      <input
                        type="email"
                        value={profileData.email}
                        onChange={(e) =>
                          setProfileData({
                            ...profileData,
                            email: e.target.value,
                          })
                        }
                        className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3 py-2 text-xs font-medium focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-stone-500 uppercase block mb-1">
                        Nomor Telepon
                      </label>
                      <input
                        type="text"
                        value={profileData.phone}
                        onChange={(e) =>
                          setProfileData({
                            ...profileData,
                            phone: e.target.value,
                          })
                        }
                        className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3 py-2 text-xs font-medium focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>

                  <div className="pt-4 border-t border-stone-100">
                    <h5 className="text-xs font-bold text-red-600 mb-2">
                      Zona Bahaya (Danger Zone)
                    </h5>
                    <button
                      type="button"
                      className="text-xs font-bold text-red-600 bg-red-50 border border-red-200 px-3 py-2 rounded-xl hover:bg-red-100 transition-colors"
                    >
                      Nonaktifkan / Hapus Akun Permanen
                    </button>
                  </div>
                </div>
              )}

              {/* TAB 2: METRIC & TARGET KEBUGARAN */}
              {activeTab === "fitness" && (
                <div className="space-y-4">
                  <h4 className="text-xs font-extrabold uppercase text-stone-400 tracking-wider">
                    Data Fisik & Target Nutrisi
                  </h4>

                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="text-[10px] font-bold text-stone-500 uppercase block mb-1">
                        Berat Badan (kg)
                      </label>
                      <input
                        type="number"
                        value={fitnessData.weight}
                        onChange={(e) =>
                          setFitnessData({
                            ...fitnessData,
                            weight: e.target.value,
                          })
                        }
                        className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3 py-2 text-xs font-medium focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-stone-500 uppercase block mb-1">
                        Tinggi Badan (cm)
                      </label>
                      <input
                        type="number"
                        value={fitnessData.height}
                        onChange={(e) =>
                          setFitnessData({
                            ...fitnessData,
                            height: e.target.value,
                          })
                        }
                        className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3 py-2 text-xs font-medium focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-stone-500 uppercase block mb-1">
                        Jenis Kelamin
                      </label>
                      <select
                        value={fitnessData.gender}
                        onChange={(e) =>
                          setFitnessData({
                            ...fitnessData,
                            gender: e.target.value,
                          })
                        }
                        className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3 py-2 text-xs font-medium focus:outline-none focus:border-emerald-500"
                      >
                        <option value="female">Wanita</option>
                        <option value="male">Pria</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-stone-500 uppercase block mb-1">
                      Target Utama
                    </label>
                    <select
                      value={fitnessData.goal}
                      onChange={(e) =>
                        setFitnessData({ ...fitnessData, goal: e.target.value })
                      }
                      className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3 py-2 text-xs font-medium focus:outline-none focus:border-emerald-500"
                    >
                      <option value="weight_loss">
                        Menurunkan Berat Badan (Weight Loss)
                      </option>
                      <option value="muscle_gain">
                        Membentuk Otot (Muscle Gain)
                      </option>
                      <option value="maintenance">
                        Menjaga Berat Badan (Maintenance)
                      </option>
                    </select>
                  </div>

                  <div className="pt-2">
                    <h5 className="text-xs font-bold text-stone-800 mb-2">
                      Target Nutrisi Harian
                    </h5>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-[10px] font-bold text-stone-500 uppercase block mb-1">
                          Target Kalori (kkal)
                        </label>
                        <input
                          type="number"
                          value={fitnessData.calories}
                          onChange={(e) =>
                            setFitnessData({
                              ...fitnessData,
                              calories: e.target.value,
                            })
                          }
                          className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3 py-2 text-xs font-medium focus:outline-none focus:border-emerald-500"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-stone-500 uppercase block mb-1">
                          Protein (gram)
                        </label>
                        <input
                          type="number"
                          value={fitnessData.protein}
                          onChange={(e) =>
                            setFitnessData({
                              ...fitnessData,
                              protein: e.target.value,
                            })
                          }
                          className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3 py-2 text-xs font-medium focus:outline-none focus:border-emerald-500"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: LANGGANAN & PEMBAYARAN */}
              {activeTab === "billing" && (
                <div className="space-y-4">
                  <h4 className="text-xs font-extrabold uppercase text-stone-400 tracking-wider">
                    Status Keanggotaan & Pembayaran
                  </h4>

                  <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex items-center justify-between">
                    <div>
                      <span className="text-[10px] font-black uppercase text-emerald-700 block">
                        Paket Saat Ini
                      </span>
                      <h5 className="text-base font-black text-stone-900">
                        {isVip ? "⭐ VIP Pro Member" : "🌱 Anggota Gratis"}
                      </h5>
                      <p className="text-[11px] text-stone-500">
                        {isVip
                          ? "Berlaku hingga 31 Desember 2026"
                          : "Akses fitur dasar gratis"}
                      </p>
                    </div>
                    {!isVip && (
                      <button
                        type="button"
                        className="bg-emerald-600 text-white font-extrabold text-xs px-4 py-2 rounded-xl"
                      >
                        Upgrade Pro
                      </button>
                    )}
                  </div>

                  <div className="pt-2">
                    <h5 className="text-xs font-bold text-stone-800 mb-2">
                      Riwayat Transaksi
                    </h5>
                    <div className="text-xs text-stone-500 bg-stone-50 p-3 rounded-xl border border-stone-100">
                      Belum ada riwayat transaksi.
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 4: NOTIFIKASI */}
              {activeTab === "notifications" && (
                <div className="space-y-4">
                  <h4 className="text-xs font-extrabold uppercase text-stone-400 tracking-wider">
                    Pengaturan Notifikasi
                  </h4>

                  <div className="space-y-3">
                    <label className="flex items-center justify-between p-3 bg-stone-50 rounded-xl border border-stone-100 cursor-pointer">
                      <span className="text-xs font-bold text-stone-700">
                        Pengingat Jam Latihan
                      </span>
                      <input
                        type="checkbox"
                        checked={notifications.workoutReminder}
                        onChange={(e) =>
                          setNotifications({
                            ...notifications,
                            workoutReminder: e.target.checked,
                          })
                        }
                        className="accent-emerald-600 w-4 h-4"
                      />
                    </label>

                    <label className="flex items-center justify-between p-3 bg-stone-50 rounded-xl border border-stone-100 cursor-pointer">
                      <span className="text-xs font-bold text-stone-700">
                        Pengingat Jurnal Nutrisi & Makanan
                      </span>
                      <input
                        type="checkbox"
                        checked={notifications.nutritionReminder}
                        onChange={(e) =>
                          setNotifications({
                            ...notifications,
                            nutritionReminder: e.target.checked,
                          })
                        }
                        className="accent-emerald-600 w-4 h-4"
                      />
                    </label>

                    <label className="flex items-center justify-between p-3 bg-stone-50 rounded-xl border border-stone-100 cursor-pointer">
                      <span className="text-xs font-bold text-stone-700">
                        Email Buletin & Promosi
                      </span>
                      <input
                        type="checkbox"
                        checked={notifications.promoEmail}
                        onChange={(e) =>
                          setNotifications({
                            ...notifications,
                            promoEmail: e.target.checked,
                          })
                        }
                        className="accent-emerald-600 w-4 h-4"
                      />
                    </label>
                  </div>
                </div>
              )}

              {/* TAB 5: TAMPILAN & PREFERENSI */}
              {activeTab === "preferences" && (
                <div className="space-y-4">
                  <h4 className="text-xs font-extrabold uppercase text-stone-400 tracking-wider">
                    Preferensi Aplikasi
                  </h4>

                  <div>
                    <label className="text-[10px] font-bold text-stone-500 uppercase block mb-1">
                      Tema Tampilan
                    </label>
                    <select
                      value={preferences.theme}
                      onChange={(e) =>
                        setPreferences({
                          ...preferences,
                          theme: e.target.value,
                        })
                      }
                      className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3 py-2 text-xs font-medium"
                    >
                      <option value="light">Mode Terang (Light)</option>
                      <option value="dark">Mode Gelap (Dark)</option>
                      <option value="system">Mengikuti Sistem HP/Laptop</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-stone-500 uppercase block mb-1">
                      Bahasa
                    </label>
                    <select
                      value={preferences.language}
                      onChange={(e) =>
                        setPreferences({
                          ...preferences,
                          language: e.target.value,
                        })
                      }
                      className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3 py-2 text-xs font-medium"
                    >
                      <option value="id">Bahasa Indonesia</option>
                      <option value="en">English</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-stone-500 uppercase block mb-1">
                      Satuan Ukuran
                    </label>
                    <select
                      value={preferences.unit}
                      onChange={(e) =>
                        setPreferences({ ...preferences, unit: e.target.value })
                      }
                      className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3 py-2 text-xs font-medium"
                    >
                      <option value="metric">Metrik (kg, cm)</option>
                      <option value="imperial">Imperial (lbs, inch)</option>
                    </select>
                  </div>
                </div>
              )}

              {/* TAB 6: KEAMANAN & PRIVASI */}
              {activeTab === "security" && (
                <div className="space-y-4">
                  <h4 className="text-xs font-extrabold uppercase text-stone-400 tracking-wider">
                    Keamanan & Privasi
                  </h4>

                  <label className="flex items-center justify-between p-3 bg-stone-50 rounded-xl border border-stone-100 cursor-pointer">
                    <div>
                      <span className="text-xs font-bold text-stone-700 block">
                        Verifikasi 2 Langkah (2FA)
                      </span>
                      <span className="text-[10px] text-stone-400">
                        Proteksi ekstra saat masuk akun
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={security.twoFactor}
                      onChange={(e) =>
                        setSecurity({
                          ...security,
                          twoFactor: e.target.checked,
                        })
                      }
                      className="accent-emerald-600 w-4 h-4"
                    />
                  </label>

                  <label className="flex items-center justify-between p-3 bg-stone-50 rounded-xl border border-stone-100 cursor-pointer">
                    <div>
                      <span className="text-xs font-bold text-stone-700 block">
                        Profil Privat
                      </span>
                      <span className="text-[10px] text-stone-400">
                        Sembunyikan statistik latihan dari pengguna lain
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={security.isPrivateProfile}
                      onChange={(e) =>
                        setSecurity({
                          ...security,
                          isPrivateProfile: e.target.checked,
                        })
                      }
                      className="accent-emerald-600 w-4 h-4"
                    />
                  </label>
                </div>
              )}

              {/* TOMBOL SIMPAN */}
              <div className="pt-4 border-t border-stone-100 flex justify-end space-x-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 bg-stone-100 text-stone-700 rounded-xl text-xs font-bold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-extrabold shadow-md transition-all"
                >
                  Simpan Perubahan
                </button>
              </div>
            </form>
          </main>
        </div>
      </div>
    </div>
  );
}
