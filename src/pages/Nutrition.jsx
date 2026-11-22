import { useState, useEffect, useRef } from "react";
import { supabase } from "../lib/supabaseClient";

const FormatChatMessage = ({ text }) => {
  if (!text) return null;

  return (
    <div className="whitespace-pre-wrap leading-relaxed space-y-1">
      {text.split("\n").map((line, index) => {
        const parts = line.split(/(\*\*.*?\*\*)/g);
        return (
          <p key={index} className="min-h-[1em]">
            {parts.map((part, i) => {
              if (part.startsWith("**") && part.endsWith("**")) {
                return (
                  <strong key={i} className="font-extrabold text-stone-900">
                    {part.slice(2, -2)}
                  </strong>
                );
              }
              return part;
            })}
          </p>
        );
      })}
    </div>
  );
};

const EMPTY_FORM = {
  gender: "",
  weight: "",
  height: "",
  age: "",
  activity: "",
  goal: "",
};

export default function Nutrition({
  isVip = false,
  accountKey = "guest",
  onRestrictedClick,
  nutritionData,
  setNutritionData,
  setActiveMenu,
}) {
  // ==================== 📍 URL WEBHOOK N8N PRODUCTION ====================
  const N8N_WEBHOOK_URL =
    "https://webgym-n8n.onrender.com/webhook/dd739d25-420f-4f13-9d31-6f3cd31ccf98/chat";

  // ==================== 1. STATE FORM & HASIL (SINKRON PER AKUN) ====================
  const [formData, setFormData] = useState(
    () => nutritionData?.profile || EMPTY_FORM,
  );
  const [calculatedData, setCalculatedData] = useState(
    () => nutritionData?.profile || null,
  );
  const [formError, setFormError] = useState("");

  useEffect(() => {
    if (nutritionData?.profile) {
      setFormData(nutritionData.profile);
      setCalculatedData(nutritionData.profile);
    } else {
      setFormData(EMPTY_FORM);
      setCalculatedData(null);
    }
  }, [accountKey, nutritionData?.profile]);

  const [localFoodLogs, setLocalFoodLogs] = useState([]);
  const foodLogs = nutritionData?.foodLogs ?? localFoodLogs;

  // ==================== 2. STATE CATATAN MAKANAN & AI ANALYZER ====================
  const [showLogModal, setShowLogModal] = useState(false);
  const [foodName, setFoodName] = useState("");
  const [portionQty, setPortionQty] = useState(1);
  const [portionUnit, setPortionUnit] = useState("porsi");
  const [logType, setLogType] = useState("makanan");
  const [mealTime, setMealTime] = useState("Sarapan");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [aiError, setAiError] = useState("");

  const [logCal, setLogCal] = useState(0);
  const [logProtein, setLogProtein] = useState(0);
  const [logCarbs, setLogCarbs] = useState(0);
  const [logFat, setLogFat] = useState(0);

  // ==================== 3. STATE & HANDLER CHATBOT N8N ====================
  const [chatMessages, setChatMessages] = useState([
    {
      sender: "ai",
      text: "Halo! Saya asisten AI Nutrisi. Ada yang ingin kamu tanyakan seputar defisit kalori, pembagian makro, atau saran menu harian?",
    },
  ]);
  const [chatInput, setChatInput] = useState("");
  const [isChatLoading, setIsChatLoading] = useState(false);
  const chatEndRef = useRef(null);

  const quickPrompts = [
    "Menu sarapan tinggi protein",
    "Cara defisit kalori aman",
    "Sisa makro hari ini",
  ];

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages, isChatLoading]);

  const sendMessageToAI = async (messageText) => {
    if (!messageText.trim() || isChatLoading) return;

    const userText = messageText.trim();
    setChatInput("");
    setChatMessages((prev) => [...prev, { sender: "user", text: userText }]);
    setIsChatLoading(true);

    try {
      const response = await fetch(N8N_WEBHOOK_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chatInput: userText,
          sessionId: `nutrition_chat_${accountKey}`,
        }),
      });

      const data = await response.json();
      const aiReply =
        data.output ||
        data.text ||
        data[0]?.output ||
        "Maaf, tidak dapat memproses jawaban saat ini.";

      setChatMessages((prev) => [...prev, { sender: "ai", text: aiReply }]);
    } catch (error) {
      console.error("Chatbot Error:", error);
      setChatMessages((prev) => [
        ...prev,
        { sender: "ai", text: "Maaf, terjadi kendala koneksi ke server AI." },
      ]);
    } finally {
      setIsChatLoading(false);
    }
  };

  const handleSendChatMessage = async (e) => {
    e.preventDefault();
    await sendMessageToAI(chatInput);
  };

  const handleInputChange = (field, value) => {
    setFormError("");
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  // ==================== RUMUS KALKULASI KEBUTUHAN ====================
  const hasCalculated =
    calculatedData !== null &&
    Boolean(calculatedData.gender) &&
    Number(calculatedData.weight) > 0 &&
    Number(calculatedData.height) > 0 &&
    Number(calculatedData.age) > 0 &&
    Number(calculatedData.activity) > 0 &&
    Boolean(calculatedData.goal);

  const calculateBMR = () => {
    if (!hasCalculated) return 0;
    const w = Number(calculatedData.weight);
    const h = Number(calculatedData.height);
    const a = Number(calculatedData.age);

    if (calculatedData.gender === "female") {
      return 10 * w + 6.25 * h - 5 * a - 161;
    }
    return 10 * w + 6.25 * h - 5 * a + 5;
  };

  const bmr = hasCalculated ? Math.max(0, Math.round(calculateBMR())) : 0;
  const tdee = hasCalculated
    ? Math.max(0, Math.round(bmr * Number(calculatedData.activity)))
    : 0;

  const getTargetCalories = () => {
    if (!hasCalculated || bmr === 0) return 0;
    if (calculatedData.goal === "turunkan")
      return Math.max(0, Math.round(tdee - 400));
    if (calculatedData.goal === "naikkan") return Math.round(tdee + 350);
    return tdee;
  };

  const targetCalories = getTargetCalories();
  const targetProteinGrams = hasCalculated
    ? Math.round(Number(calculatedData.weight) * 1.8)
    : 0;
  const proteinCalories = targetProteinGrams * 4;
  const fatCalories = Math.round(targetCalories * 0.25);
  const targetFatGrams = hasCalculated ? Math.round(fatCalories / 9) : 0;
  const carbsCalories = Math.max(
    0,
    targetCalories - (proteinCalories + fatCalories),
  );
  const targetCarbsGrams = hasCalculated ? Math.round(carbsCalories / 4) : 0;

  const totalConsumed = foodLogs.reduce(
    (acc, item) => ({
      cal: acc.cal + (Number(item.cal) || 0),
      protein: acc.protein + (Number(item.protein) || 0),
      carbs: acc.carbs + (Number(item.carbs) || 0),
      fat: acc.fat + (Number(item.fat) || 0),
    }),
    { cal: 0, protein: 0, carbs: 0, fat: 0 },
  );

  // ==================== FUNGSI ANALISIS SUPABASE CACHE + N8N AI WEBHOOK ====================
  const handleAnalyzeFoodWithAI = async () => {
    if (!foodName.trim()) return;

    setIsAnalyzing(true);
    setAiError("");

    const cleanName = foodName.trim().toLowerCase();
    const qty = parseFloat(portionQty) || 1;

    try {
      const { data: cachedFood, error: dbError } = await supabase
        .from("food_cache")
        .select("*")
        .eq("food_name", cleanName)
        .maybeSingle();

      if (cachedFood && !dbError) {
        const multiplier =
          portionUnit === "gram" || portionUnit === "ml" ? qty / 100 : qty;

        setLogCal(Math.round(cachedFood.cal * multiplier));
        setLogProtein(Math.round(cachedFood.protein * multiplier * 10) / 10);
        setLogCarbs(Math.round(cachedFood.carbs * multiplier * 10) / 10);
        setLogFat(Math.round(cachedFood.fat * multiplier * 10) / 10);
        setIsAnalyzing(false);
        return;
      }

      const fullDescription = `${qty} ${portionUnit} ${foodName.trim()}`;
      const promptText = `Berapa perkiraan nutrisi untuk ${fullDescription}? Berikan jawaban HANYA dalam format JSON persis seperti ini tanpa teks penjelas lain: {"cal": number, "protein": number, "carbs": number, "fat": number}`;

      const response = await fetch(N8N_WEBHOOK_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chatInput: promptText,
          sessionId: `nutrition_analyzer_${accountKey}`,
        }),
      });

      const resData = await response.json();
      const rawOutput =
        resData.output || resData.text || resData[0]?.output || "";

      const cleanedJson = rawOutput.replace(/```json|```/g, "").trim();
      const data = JSON.parse(cleanedJson);

      const calculatedCal = Math.round(data.cal) || 0;
      const calculatedProtein = parseFloat(data.protein) || 0;
      const calculatedCarbs = parseFloat(data.carbs) || 0;
      const calculatedFat = parseFloat(data.fat) || 0;

      setLogCal(calculatedCal);
      setLogProtein(calculatedProtein);
      setLogCarbs(calculatedCarbs);
      setLogFat(calculatedFat);

      const baseMultiplier =
        portionUnit === "gram" || portionUnit === "ml" ? qty / 100 : qty;

      await supabase.from("food_cache").insert([
        {
          food_name: cleanName,
          cal: Math.round(calculatedCal / baseMultiplier),
          protein: Math.round((calculatedProtein / baseMultiplier) * 10) / 10,
          carbs: Math.round((calculatedCarbs / baseMultiplier) * 10) / 10,
          fat: Math.round((calculatedFat / baseMultiplier) * 10) / 10,
        },
      ]);
    } catch (err) {
      console.error("Gagal analisis nutrisi via n8n:", err);

      const fallbackCal = Math.round(
        portionUnit === "gram" ? qty * 1.5 : qty * 150,
      );
      setLogCal(fallbackCal);
      setLogProtein(Math.round(fallbackCal * 0.05));
      setLogCarbs(Math.round(fallbackCal * 0.15));
      setLogFat(Math.round(fallbackCal * 0.03));

      setAiError(
        "Koneksi AI sedang lambat. Nilai terisi dengan estimasi dasar — kamu dapat mengedit angka secara manual.",
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  // ==================== HANDLER SUBMIT DATA TUBUH ====================
  const handleCalculateSubmit = (e) => {
    e.preventDefault();

    if (
      !formData.gender ||
      Number(formData.weight) <= 0 ||
      Number(formData.height) <= 0 ||
      Number(formData.age) <= 0 ||
      !formData.activity ||
      !formData.goal
    ) {
      setFormError(
        "Lengkapi jenis kelamin, berat badan, tinggi badan, usia, aktivitas, dan tujuan terlebih dahulu.",
      );
      return;
    }

    setFormError("");
    const nextCalculated = { ...formData };
    setCalculatedData(nextCalculated);

    const w = Number(nextCalculated.weight);
    const h = Number(nextCalculated.height);
    const a = Number(nextCalculated.age);
    const rawBmr =
      nextCalculated.gender === "female"
        ? 10 * w + 6.25 * h - 5 * a - 161
        : 10 * w + 6.25 * h - 5 * a + 5;
    const calcBmr = Math.max(0, Math.round(rawBmr));
    const calcTdee = Math.max(
      0,
      Math.round(calcBmr * Number(nextCalculated.activity)),
    );
    const calcTargetCal =
      nextCalculated.goal === "turunkan"
        ? Math.max(0, Math.round(calcTdee - 400))
        : nextCalculated.goal === "naikkan"
          ? Math.round(calcTdee + 350)
          : calcTdee;
    const calcProtein = Math.round(w * 1.8);
    const calcFat = Math.round((calcTargetCal * 0.25) / 9);
    const calcCarbs = Math.round(
      Math.max(0, calcTargetCal - (calcProtein * 4 + calcFat * 9)) / 4,
    );

    if (setNutritionData) {
      setNutritionData((prev) => ({
        ...prev,
        targetCalories: calcTargetCal,
        targetProtein: calcProtein,
        targetCarbs: calcCarbs,
        targetFat: calcFat,
        profile: nextCalculated,
      }));
    }
  };

  // ==================== HANDLER RESET SEMUA DATA ====================
  const handleResetAll = () => {
    setFormData(EMPTY_FORM);
    setFormError("");
    setCalculatedData(null);
    setLocalFoodLogs([]);
    if (setNutritionData) {
      setNutritionData({
        targetCalories: 0,
        targetProtein: 0,
        targetCarbs: 0,
        targetFat: 0,
        foodLogs: [],
        profile: null,
      });
    }
  };

  // ==================== HANDLER SIMPAN CATATAN MAKANAN ====================
  const handleAddLogSubmit = (e) => {
    e.preventDefault();
    if (!foodName.trim()) return;

    const newLog = {
      id: Date.now(),
      name:
        portionUnit === "porsi" && Number(portionQty) === 1
          ? foodName.trim()
          : `${foodName.trim()} (${portionQty} ${portionUnit})`,
      mealTime,
      type: logType,
      cal: parseInt(logCal, 10) || 0,
      protein: parseFloat(logProtein) || 0,
      carbs: parseFloat(logCarbs) || 0,
      fat: parseFloat(logFat) || 0,
      time: new Date().toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
      }),
    };

    if (setNutritionData) {
      setNutritionData((prev) => ({
        ...prev,
        foodLogs: [newLog, ...(prev?.foodLogs || [])],
      }));
    } else {
      setLocalFoodLogs((prev) => [newLog, ...prev]);
    }

    resetLogForm();
    setShowLogModal(false);
  };

  const handleDeleteLog = (id) => {
    if (setNutritionData) {
      setNutritionData((prev) => ({
        ...prev,
        foodLogs: (prev?.foodLogs || []).filter((item) => item.id !== id),
      }));
    } else {
      setLocalFoodLogs((prev) => prev.filter((item) => item.id !== id));
    }
  };

  const resetLogForm = () => {
    setFoodName("");
    setPortionQty(1);
    setPortionUnit("porsi");
    setMealTime("Sarapan");
    setLogType("makanan");
    setLogCal(0);
    setLogProtein(0);
    setLogCarbs(0);
    setLogFat(0);
    setAiError("");
  };

  const getGoalDescription = () => {
    if (!hasCalculated)
      return "Isi data tubuh di samping lalu klik hitung untuk melihat target harianmu.";
    if (calculatedData.goal === "turunkan")
      return "Defisit kalori aman untuk membakar lemak tanpa mengikis otot.";
    if (calculatedData.goal === "naikkan")
      return "Surplus terukur untuk mendukung pembentukan massa otot baru.";
    return "Energi seimbang untuk menjaga berat badan dan performa.";
  };

  const consumedPercent =
    hasCalculated && targetCalories > 0
      ? Math.min(100, Math.round((totalConsumed.cal / targetCalories) * 100))
      : 0;

  return (
    <div className="space-y-6 font-sans text-stone-900 pb-12 max-w-7xl mx-auto">
      {/* HEADER SECTION */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
            KALKULATOR NUTRISI PERSONAL
          </span>
          <h1 className="text-3xl sm:text-4xl font-serif font-bold text-stone-900 tracking-tight">
            Kenali kebutuhan tubuhmu.
          </h1>
          <p className="text-xs text-stone-500 font-medium">
            Hitung target kalori dan makronutrisi berdasarkan profil, aktivitas,
            dan tujuan kebugaranmu.
          </p>
        </div>

        <div className="flex items-center space-x-2 self-start sm:self-auto">
          {(hasCalculated || foodLogs.length > 0) && (
            <button
              type="button"
              onClick={handleResetAll}
              className="bg-white hover:bg-stone-100 border border-stone-200/80 text-stone-600 px-3.5 py-2 rounded-full text-xs font-bold shadow-2xs transition-all cursor-pointer"
            >
              Reset
            </button>
          )}
          <div className="bg-white border border-stone-200/80 text-stone-700 px-4 py-2 rounded-full flex items-center space-x-2 text-xs font-bold shadow-2xs">
            <span>📅</span>
            <span>
              {new Date().toLocaleDateString("id-ID", {
                weekday: "long",
                day: "numeric",
                month: "long",
              })}
            </span>
          </div>
        </div>
      </div>

      {/* MAIN GRID */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* ==================== KOLOM KIRI (PROFIL & GYM VIP) ==================== */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white rounded-3xl p-6 sm:p-7 shadow-xs border border-stone-200/80 space-y-5">
            <div>
              <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                DATA TUBUH
              </span>
              <h3 className="text-xl font-serif font-bold text-stone-900 mt-0.5">
                Profil &amp; aktivitas
              </h3>
            </div>

            <form onSubmit={handleCalculateSubmit} className="space-y-4">
              <div className="bg-[#F4F2EC] p-1 rounded-2xl grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() => handleInputChange("gender", "female")}
                  className={`py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    formData.gender === "female"
                      ? "bg-[#0e4d35] text-white shadow-2xs"
                      : "text-stone-600 hover:text-stone-900"
                  }`}
                >
                  Wanita
                </button>
                <button
                  type="button"
                  onClick={() => handleInputChange("gender", "male")}
                  className={`py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    formData.gender === "male"
                      ? "bg-[#0e4d35] text-white shadow-2xs"
                      : "text-stone-600 hover:text-stone-900"
                  }`}
                >
                  Pria
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-bold text-stone-500 uppercase tracking-wider block mb-1.5">
                    BERAT BADAN (KG)
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="any"
                    placeholder="—"
                    value={formData.weight}
                    onChange={(e) =>
                      handleInputChange("weight", e.target.value)
                    }
                    className="w-full bg-[#F4F2EC] border border-transparent focus:border-[#0e4d35] focus:bg-white rounded-2xl px-4 py-3 text-sm font-bold text-stone-900 placeholder-stone-400 focus:outline-none transition-all"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-bold text-stone-500 uppercase tracking-wider block mb-1.5">
                    TINGGI BADAN (CM)
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="any"
                    placeholder="—"
                    value={formData.height}
                    onChange={(e) =>
                      handleInputChange("height", e.target.value)
                    }
                    className="w-full bg-[#F4F2EC] border border-transparent focus:border-[#0e4d35] focus:bg-white rounded-2xl px-4 py-3 text-sm font-bold text-stone-900 placeholder-stone-400 focus:outline-none transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="text-[10px] font-bold text-stone-500 uppercase tracking-wider block mb-1.5">
                  USIA (TAHUN)
                </label>
                <input
                  type="number"
                  min="1"
                  placeholder="—"
                  value={formData.age}
                  onChange={(e) => handleInputChange("age", e.target.value)}
                  className="w-full bg-[#F4F2EC] border border-transparent focus:border-[#0e4d35] focus:bg-white rounded-2xl px-4 py-3 text-sm font-bold text-stone-900 placeholder-stone-400 focus:outline-none transition-all"
                />
              </div>

              <div className="pt-1">
                <label className="text-[10px] font-bold text-stone-500 uppercase tracking-wider block mb-1.5">
                  TINGKAT AKTIVITAS
                </label>
                <div className="relative">
                  <select
                    value={formData.activity}
                    onChange={(e) =>
                      handleInputChange(
                        "activity",
                        e.target.value ? Number(e.target.value) : "",
                      )
                    }
                    className={`w-full bg-[#F4F2EC] border border-transparent focus:border-[#0e4d35] focus:bg-white rounded-2xl px-4 py-3 pr-9 text-xs font-bold focus:outline-none appearance-none cursor-pointer transition-all ${
                      formData.activity ? "text-stone-800" : "text-stone-400"
                    }`}
                  >
                    <option value="">Pilih tingkat aktivitas...</option>
                    <option value={1.2}>
                      Sangat jarang bergerak (Sedentary)
                    </option>
                    <option value={1.375}>
                      Aktivitas ringan (olahraga 1–3×/minggu)
                    </option>
                    <option value={1.55}>
                      Aktivitas sedang (olahraga 3–5×/minggu)
                    </option>
                    <option value={1.725}>
                      Aktivitas berat (olahraga 6–7×/minggu)
                    </option>
                  </select>
                  <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-stone-500 text-xs">
                    ▾
                  </span>
                </div>
              </div>

              <div className="space-y-1.5 pt-1">
                <label className="text-[10px] font-bold text-stone-500 uppercase tracking-wider block">
                  TUJUAN UTAMA
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: "turunkan", label: "Turunkan" },
                    { id: "pertahankan", label: "Pertahankan" },
                    { id: "naikkan", label: "Naikkan" },
                  ].map((item) => {
                    const isSelected = formData.goal === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleInputChange("goal", item.id)}
                        className={`py-2.5 px-2 rounded-full text-xs font-bold transition-all cursor-pointer border ${
                          isSelected
                            ? "bg-[#E3F1EA] border-[#0e4d35] text-[#0e4d35]"
                            : "bg-white border-stone-200 text-stone-700 hover:bg-stone-50"
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {formError && (
                <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2 font-medium">
                  {formError}
                </p>
              )}

              <button
                type="submit"
                className="w-full bg-[#0e4d35] hover:bg-[#093625] text-white font-bold text-xs py-3.5 rounded-2xl shadow-sm transition-all flex items-center justify-center space-x-2 cursor-pointer mt-2"
              >
                <span>Hitung kebutuhan saya</span>
                <span>→</span>
              </button>
            </form>
          </div>

          <div className="bg-[#0e382b] text-white rounded-3xl p-6 sm:p-7 border border-emerald-950 shadow-md space-y-4">
            <span className="text-[10px] font-bold text-emerald-300/80 uppercase tracking-widest block">
              GYM. VIP
            </span>

            <h3 className="text-2xl font-serif font-bold text-white leading-snug">
              Rencana makan otomatis untuk 7 hari.
            </h3>

            <p className="text-xs text-stone-300 leading-relaxed">
              Menu sesuai target kalori, makro, dan selera makanan Indonesia.
            </p>

            <button
              type="button"
              onClick={() => {
                if (!isVip && onRestrictedClick) {
                  onRestrictedClick();
                } else if (setActiveMenu) {
                  setActiveMenu("vip");
                }
              }}
              className="w-full bg-[#D4AF37] hover:bg-[#c29f30] text-stone-950 font-bold text-xs py-3.5 rounded-2xl shadow-sm transition-all cursor-pointer"
            >
              {isVip ? "Buka Meal Plan 7 Hari VIP" : "Upgrade ke VIP"}
            </button>
          </div>
        </div>

        {/* ==================== KOLOM KANAN (HASIL, MAKRO, JURNAL & AI) ==================== */}
        <div className="lg:col-span-7 space-y-5">
          {/* BANNER UTAMA TARGET KALORI */}
          <div className="bg-[#E3F1EA] rounded-3xl p-6 sm:p-7 border border-emerald-200/70 flex flex-col sm:flex-row items-center justify-between gap-6 shadow-xs">
            <div className="space-y-3 text-center sm:text-left">
              <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
                TARGET KALORI REKOMENDASI
              </span>

              <div className="flex items-baseline justify-center sm:justify-start space-x-2">
                <h2 className="text-4xl sm:text-5xl font-serif font-bold text-stone-900 tracking-tight">
                  {hasCalculated ? targetCalories.toLocaleString("id-ID") : "—"}
                </h2>
                <span className="text-xs font-semibold text-stone-600">
                  kkal per hari
                </span>
              </div>

              <p className="text-xs text-stone-600 font-medium max-w-sm leading-relaxed">
                {getGoalDescription()}
              </p>

              <div className="flex items-center justify-center sm:justify-start space-x-2 pt-1">
                <span className="bg-white/90 border border-emerald-200/80 text-stone-700 text-[11px] font-semibold px-3.5 py-1 rounded-full">
                  BMR{" "}
                  <strong className="font-bold text-stone-900">
                    {hasCalculated ? bmr.toLocaleString("id-ID") : "—"}
                  </strong>
                </span>
                <span className="bg-white/90 border border-emerald-200/80 text-stone-700 text-[11px] font-semibold px-3.5 py-1 rounded-full">
                  TDEE{" "}
                  <strong className="font-bold text-stone-900">
                    {hasCalculated ? tdee.toLocaleString("id-ID") : "—"}
                  </strong>
                </span>
              </div>
            </div>

            <div className="relative w-36 h-36 shrink-0 flex items-center justify-center">
              <svg
                className="w-full h-full transform -rotate-90"
                viewBox="0 0 36 36"
              >
                <path
                  className="text-[#cde3d8]"
                  strokeWidth="3.5"
                  stroke="currentColor"
                  fill="none"
                  d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                />
                {consumedPercent > 0 && (
                  <path
                    className="text-[#0e4d35] transition-all duration-700 ease-out"
                    strokeDasharray={`${consumedPercent}, 100`}
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    stroke="currentColor"
                    fill="none"
                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                  />
                )}
              </svg>
              <div className="absolute text-center flex flex-col items-center">
                <span className="text-[9px] font-bold text-stone-500 uppercase tracking-widest">
                  TERKONSUMSI
                </span>
                <span className="text-2xl font-serif font-bold text-stone-900 leading-tight mt-0.5">
                  {totalConsumed.cal.toLocaleString("id-ID")}
                </span>
                <span className="text-[10px] font-medium text-stone-500">
                  /{" "}
                  {hasCalculated
                    ? `${targetCalories.toLocaleString("id-ID")} kkal`
                    : "— kkal"}
                </span>
              </div>
            </div>
          </div>

          {/* GRID MAKRONUTRISI */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white p-5 rounded-3xl border border-stone-200/80 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider">
                  PROTEIN
                </span>
                <span className="text-[11px] font-semibold text-stone-500">
                  {Math.round(totalConsumed.protein)} /{" "}
                  {hasCalculated ? `${targetProteinGrams} g` : "— g"}
                </span>
              </div>
              <div className="flex items-baseline space-x-1">
                <span className="text-2xl font-serif font-bold text-stone-900">
                  {hasCalculated ? targetProteinGrams : "—"}
                </span>
                <span className="text-xs font-semibold text-stone-500">g</span>
              </div>
              <div className="w-full bg-stone-100 h-1.5 rounded-full overflow-hidden">
                <div
                  className="bg-[#0e4d35] h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${
                      hasCalculated && targetProteinGrams > 0
                        ? Math.min(
                            100,
                            (totalConsumed.protein / targetProteinGrams) * 100,
                          )
                        : 0
                    }%`,
                  }}
                />
              </div>
            </div>

            <div className="bg-white p-5 rounded-3xl border border-stone-200/80 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider">
                  KARBOHIDRAT
                </span>
                <span className="text-[11px] font-semibold text-stone-500">
                  {Math.round(totalConsumed.carbs)} /{" "}
                  {hasCalculated ? `${targetCarbsGrams} g` : "— g"}
                </span>
              </div>
              <div className="flex items-baseline space-x-1">
                <span className="text-2xl font-serif font-bold text-stone-900">
                  {hasCalculated ? targetCarbsGrams : "—"}
                </span>
                <span className="text-xs font-semibold text-stone-500">g</span>
              </div>
              <div className="w-full bg-stone-100 h-1.5 rounded-full overflow-hidden">
                <div
                  className="bg-[#0e4d35] h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${
                      hasCalculated && targetCarbsGrams > 0
                        ? Math.min(
                            100,
                            (totalConsumed.carbs / targetCarbsGrams) * 100,
                          )
                        : 0
                    }%`,
                  }}
                />
              </div>
            </div>

            <div className="bg-white p-5 rounded-3xl border border-stone-200/80 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider">
                  LEMAK SEHAT
                </span>
                <span className="text-[11px] font-semibold text-stone-500">
                  {Math.round(totalConsumed.fat)} /{" "}
                  {hasCalculated ? `${targetFatGrams} g` : "— g"}
                </span>
              </div>
              <div className="flex items-baseline space-x-1">
                <span className="text-2xl font-serif font-bold text-stone-900">
                  {hasCalculated ? targetFatGrams : "—"}
                </span>
                <span className="text-xs font-semibold text-stone-500">g</span>
              </div>
              <div className="w-full bg-stone-100 h-1.5 rounded-full overflow-hidden">
                <div
                  className="bg-[#D4AF37] h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${
                      hasCalculated && targetFatGrams > 0
                        ? Math.min(
                            100,
                            (totalConsumed.fat / targetFatGrams) * 100,
                          )
                        : 0
                    }%`,
                  }}
                />
              </div>
            </div>
          </div>

          {/* ==================== JURNAL HARIAN ==================== */}
          <div className="bg-white p-6 rounded-3xl border border-stone-200/80 shadow-xs space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                  JURNAL HARIAN
                </span>
                <h3 className="text-xl font-serif font-bold text-stone-900 mt-0.5">
                  Asupan makanan &amp; minuman
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  resetLogForm();
                  setShowLogModal(true);
                }}
                className="bg-[#0e4d35] hover:bg-[#093625] text-white font-bold text-xs px-4 py-2.5 rounded-full shadow-2xs transition-all flex items-center space-x-1.5 cursor-pointer shrink-0"
              >
                <span>+ Catat asupan AI</span>
              </button>
            </div>

            <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
              {foodLogs.length === 0 ? (
                <div className="p-6 text-center bg-[#F4F2EC] rounded-2xl">
                  <p className="text-xs text-stone-500 font-medium">
                    Belum ada asupan makanan atau minuman yang dicatat hari ini.
                  </p>
                </div>
              ) : (
                foodLogs.map((item) => (
                  <div
                    key={item.id}
                    className="px-4 py-3.5 bg-[#F4F2EC] rounded-2xl flex items-center justify-between gap-3"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center space-x-2">
                        <h5 className="font-bold text-xs sm:text-sm text-stone-900 truncate">
                          {item.name}
                        </h5>
                        {item.mealTime && (
                          <span className="bg-white text-stone-600 text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0">
                            {item.mealTime}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-stone-500 font-medium">
                        {item.time} · P {item.protein}g · K {item.carbs}g · L{" "}
                        {item.fat}g
                      </p>
                    </div>

                    <div className="flex items-center space-x-3 shrink-0">
                      <span className="font-bold text-[#0e4d35] text-xs sm:text-sm">
                        {item.cal} kkal
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDeleteLog(item.id)}
                        className="text-stone-400 hover:text-stone-700 font-bold p-1 text-xs cursor-pointer transition-colors"
                        title="Hapus"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* ==================== KONSULTASI AI ==================== */}
          <div className="bg-white p-6 rounded-3xl border border-stone-200/80 shadow-xs space-y-4">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 rounded-2xl bg-[#E3F1EA] text-[#0e4d35] flex items-center justify-center text-base font-bold shrink-0">
                ✦
              </div>
              <div>
                <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                  KONSULTASI AI
                </span>
                <h3 className="text-xl font-serif font-bold text-stone-900">
                  Tanya asisten nutrisi &amp; diet
                </h3>
              </div>
            </div>

            <div className="bg-[#F4F2EC] rounded-2xl p-4 space-y-4">
              <div className="max-h-60 overflow-y-auto space-y-3 pr-1 text-xs">
                {chatMessages.map((msg, index) => (
                  <div
                    key={index}
                    className={`flex ${
                      msg.sender === "user" ? "justify-end" : "justify-start"
                    }`}
                  >
                    <div
                      className={`max-w-[85%] p-3.5 rounded-2xl ${
                        msg.sender === "user"
                          ? "bg-[#0e4d35] text-white font-medium"
                          : "bg-white text-stone-800 shadow-2xs"
                      }`}
                    >
                      <FormatChatMessage text={msg.text} />
                    </div>
                  </div>
                ))}

                {isChatLoading && (
                  <div className="flex justify-start">
                    <div className="bg-white text-stone-400 px-3.5 py-2.5 rounded-2xl text-xs animate-pulse shadow-2xs">
                      AI sedang mengetik...
                    </div>
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                {quickPrompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={isChatLoading}
                    onClick={() => sendMessageToAI(prompt)}
                    className="bg-white hover:bg-[#E3F1EA] text-stone-700 hover:text-[#0e4d35] border border-stone-200/80 text-[11px] font-semibold px-3.5 py-1.5 rounded-full transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={handleSendChatMessage} className="flex gap-2">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Tanyakan rekomendasi kalori, makronutrisi, atau menu..."
                className="flex-1 bg-[#F4F2EC] border border-transparent focus:border-[#0e4d35] focus:bg-white rounded-2xl px-4 py-3 text-xs text-stone-800 placeholder-stone-400 focus:outline-none font-medium transition-all"
              />
              <button
                type="submit"
                disabled={isChatLoading || !chatInput.trim()}
                className="bg-[#0e4d35] hover:bg-[#093625] text-white font-bold text-xs px-5 py-3 rounded-2xl transition-all disabled:opacity-50 cursor-pointer shrink-0"
              >
                Kirim
              </button>
            </form>
          </div>
        </div>
      </div>

      {/* ==================== MODAL CATAT MAKANAN (AI SMART ANALYZER VIA N8N) ==================== */}
      {showLogModal && (
        <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-5 shadow-2xl border border-stone-100 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div>
                <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
                  ANALISIS NUTRISI AI
                </span>
                <h3 className="text-lg font-serif font-bold text-stone-900">
                  Catat asupan makanan &amp; minuman
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowLogModal(false)}
                className="w-8 h-8 rounded-full bg-stone-100 text-stone-500 hover:bg-stone-200 flex items-center justify-center font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAddLogSubmit} className="space-y-4">
              <div>
                <label className="text-[10px] font-bold text-stone-500 uppercase tracking-wider block mb-1.5">
                  KATEGORI
                </label>
                <div className="bg-[#F4F2EC] p-1 rounded-2xl grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => setLogType("makanan")}
                    className={`py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      logType === "makanan"
                        ? "bg-[#0e4d35] text-white"
                        : "text-stone-600"
                    }`}
                  >
                    Makanan
                  </button>
                  <button
                    type="button"
                    onClick={() => setLogType("minuman")}
                    className={`py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      logType === "minuman"
                        ? "bg-[#0e4d35] text-white"
                        : "text-stone-600"
                    }`}
                  >
                    Minuman
                  </button>
                </div>
              </div>

              <div>
                <label className="text-[10px] font-bold text-stone-500 uppercase tracking-wider block mb-1.5">
                  WAKTU MAKAN
                </label>
                <div className="relative">
                  <select
                    value={mealTime}
                    onChange={(e) => setMealTime(e.target.value)}
                    className="w-full bg-[#F4F2EC] rounded-2xl px-4 py-2.5 text-xs font-bold text-stone-800 focus:outline-none appearance-none cursor-pointer"
                  >
                    <option value="Sarapan">Sarapan</option>
                    <option value="Makan Siang">Makan Siang</option>
                    <option value="Makan Malam">Makan Malam</option>
                    <option value="Camilan">Camilan</option>
                  </select>
                  <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-stone-500 text-xs">
                    ▾
                  </span>
                </div>
              </div>

              <div>
                <label className="text-[10px] font-bold text-stone-500 uppercase tracking-wider block mb-1.5">
                  NAMA MAKANAN / MINUMAN
                </label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: Dada Ayam Panggang + Nasi Merah"
                  value={foodName}
                  onChange={(e) => setFoodName(e.target.value)}
                  className="w-full bg-[#F4F2EC] rounded-2xl px-4 py-2.5 text-xs text-stone-800 font-medium focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-bold text-stone-500 uppercase tracking-wider block mb-1.5">
                    JUMLAH
                  </label>
                  <input
                    type="number"
                    min="0.1"
                    step="any"
                    required
                    value={portionQty}
                    onChange={(e) => setPortionQty(e.target.value)}
                    className="w-full bg-[#F4F2EC] rounded-2xl px-4 py-2.5 text-xs text-stone-800 font-bold focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-stone-500 uppercase tracking-wider block mb-1.5">
                    SATUAN
                  </label>
                  <div className="relative">
                    <select
                      value={portionUnit}
                      onChange={(e) => setPortionUnit(e.target.value)}
                      className="w-full bg-[#F4F2EC] rounded-2xl px-4 py-2.5 text-xs font-bold text-stone-800 focus:outline-none appearance-none cursor-pointer"
                    >
                      <option value="porsi">Porsi</option>
                      <option value="gram">Gram (g)</option>
                      <option value="mangkuk">Mangkuk</option>
                      <option value="potong">Potong</option>
                      <option value="piring">Piring</option>
                      <option value="gelas">Gelas</option>
                      <option value="ml">Milliliter (ml)</option>
                    </select>
                    <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-stone-500 text-xs">
                      ▾
                    </span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={handleAnalyzeFoodWithAI}
                disabled={isAnalyzing || !foodName.trim()}
                className="w-full bg-[#E3F1EA] hover:bg-emerald-200/70 text-[#0e4d35] font-bold text-xs py-2.5 rounded-2xl transition-all flex items-center justify-center space-x-1.5 disabled:opacity-50 cursor-pointer"
              >
                <span>
                  {isAnalyzing
                    ? "Menganalisis nutrisi..."
                    : "✦ Hitung nutrisi otomatis via AI"}
                </span>
              </button>

              {aiError && (
                <p className="text-[11px] text-amber-700 font-medium">
                  {aiError}
                </p>
              )}

              <div className="bg-[#F4F2EC] p-4 rounded-2xl space-y-2">
                <span className="text-[10px] font-bold text-stone-500 uppercase tracking-wider block">
                  ESTIMASI NUTRISI (DAPAT DIEDIT MANUAL)
                </span>

                <div className="grid grid-cols-4 gap-2 text-center pt-1">
                  <div className="bg-white p-2 rounded-xl border border-stone-200/60">
                    <span className="text-[9px] font-bold text-stone-400 block uppercase mb-1">
                      KALORI
                    </span>
                    <input
                      type="number"
                      value={logCal}
                      onChange={(e) => setLogCal(e.target.value)}
                      className="w-full text-center text-xs font-bold text-[#0e4d35] bg-transparent focus:outline-none"
                    />
                  </div>

                  <div className="bg-white p-2 rounded-xl border border-stone-200/60">
                    <span className="text-[9px] font-bold text-stone-400 block uppercase mb-1">
                      PROTEIN
                    </span>
                    <input
                      type="number"
                      step="any"
                      value={logProtein}
                      onChange={(e) => setLogProtein(e.target.value)}
                      className="w-full text-center text-xs font-bold text-stone-900 bg-transparent focus:outline-none"
                    />
                  </div>

                  <div className="bg-white p-2 rounded-xl border border-stone-200/60">
                    <span className="text-[9px] font-bold text-stone-400 block uppercase mb-1">
                      KARBO
                    </span>
                    <input
                      type="number"
                      step="any"
                      value={logCarbs}
                      onChange={(e) => setLogCarbs(e.target.value)}
                      className="w-full text-center text-xs font-bold text-stone-900 bg-transparent focus:outline-none"
                    />
                  </div>

                  <div className="bg-white p-2 rounded-xl border border-stone-200/60">
                    <span className="text-[9px] font-bold text-stone-400 block uppercase mb-1">
                      LEMAK
                    </span>
                    <input
                      type="number"
                      step="any"
                      value={logFat}
                      onChange={(e) => setLogFat(e.target.value)}
                      className="w-full text-center text-xs font-bold text-stone-900 bg-transparent focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={isAnalyzing}
                className="w-full bg-[#0e4d35] hover:bg-[#093625] text-white font-bold text-xs py-3.5 rounded-2xl shadow-sm transition-all cursor-pointer"
              >
                Simpan catatan
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
