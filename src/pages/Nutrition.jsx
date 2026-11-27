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

const CustomSelect = ({
  value,
  onChange,
  options,
  placeholder = "Pilih...",
  size = "md",
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target)
      ) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const selectedOption = options.find((opt) => opt.value === value);
  const paddingClass = size === "lg" ? "px-4 py-3" : "px-4 py-2.5";

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        className={`w-full ${paddingClass} rounded-2xl text-xs font-bold flex items-center justify-between gap-2 text-left transition-all cursor-pointer border ${
          isOpen
            ? "bg-white border-[#0e4d35] ring-2 ring-[#0e4d35]/10"
            : "bg-[#F4F2EC] border-transparent hover:border-[#0e4d35]/40"
        } ${selectedOption ? "text-stone-800" : "text-stone-400"}`}
      >
        <span className="truncate">
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <span
          className={`text-stone-500 text-xs shrink-0 transition-transform duration-200 ${
            isOpen ? "rotate-180 text-[#0e4d35]" : ""
          }`}
        >
          ▾
        </span>
      </button>

      {isOpen && (
        <div className="absolute left-0 right-0 mt-1.5 z-50 bg-white border border-emerald-200/90 rounded-2xl shadow-xl p-1.5 max-h-48 overflow-y-auto space-y-0.5">
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={String(opt.value)}
                type="button"
                onClick={() => {
                  onChange(opt.value);
                  setIsOpen(false);
                }}
                className={`w-full px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                  isSelected
                    ? "bg-[#E3F1EA] text-[#0e4d35]"
                    : "text-stone-700 hover:bg-[#E3F1EA] hover:text-[#0e4d35]"
                }`}
              >
                <span className="truncate">{opt.label}</span>
                {isSelected && (
                  <span className="text-[#0e4d35] text-xs font-extrabold shrink-0">
                    ✓
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

const ACTIVITY_OPTIONS = [
  { value: 1.2, label: "Sangat jarang bergerak (Sedentary)" },
  { value: 1.375, label: "Aktivitas ringan (olahraga 1–3×/minggu)" },
  { value: 1.55, label: "Aktivitas sedang (olahraga 3–5×/minggu)" },
  { value: 1.725, label: "Aktivitas berat (olahraga 6–7×/minggu)" },
];

const MEAL_TIME_OPTIONS = [
  { value: "Sarapan", label: "Sarapan" },
  { value: "Makan Siang", label: "Makan Siang" },
  { value: "Makan Malam", label: "Makan Malam" },
  { value: "Camilan", label: "Camilan" },
];

const DRINK_UNIT_OPTIONS = [
  { value: "gelas", label: "Gelas" },
  { value: "ml", label: "Milliliter (ml)" },
  { value: "porsi", label: "Porsi / Cup" },
  { value: "mangkuk", label: "Mangkuk" },
  { value: "scoop", label: "Scoop" },
  { value: "gram", label: "Gram (g)" },
];

const FOOD_UNIT_OPTIONS = [
  { value: "porsi", label: "Porsi" },
  { value: "gram", label: "Gram (g)" },
  { value: "piring", label: "Piring" },
  { value: "mangkuk", label: "Mangkuk" },
  { value: "potong", label: "Potong" },
  { value: "scoop", label: "Scoop" },
  { value: "gelas", label: "Gelas" },
  { value: "ml", label: "Milliliter (ml)" },
];

const EMPTY_FORM = {
  gender: "",
  weight: "",
  height: "",
  age: "",
  activity: "",
  goal: "",
};

const getTodayDateString = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const computeTargetsFromProfile = (profile) => {
  const w = Number(profile.weight);
  const h = Number(profile.height);
  const a = Math.round(Number(profile.age));
  const act = Number(profile.activity);
  const rawBmr =
    profile.gender === "female"
      ? 10 * w + 6.25 * h - 5 * a - 161
      : 10 * w + 6.25 * h - 5 * a + 5;
  const bmr = Math.max(0, Math.round(rawBmr));
  const tdee = Math.max(0, Math.round(bmr * act));
  const targetCalories =
    profile.goal === "turunkan"
      ? Math.max(0, Math.round(tdee - 400))
      : profile.goal === "naikkan"
        ? Math.round(tdee + 350)
        : tdee;
  const targetProtein = Math.round(w * 1.8);
  const targetFat = Math.round((targetCalories * 0.25) / 9);
  const targetCarbs = Math.round(
    Math.max(0, targetCalories - (targetProtein * 4 + targetFat * 9)) / 4,
  );

  return {
    bmr,
    tdee,
    targetCalories,
    targetProtein,
    targetCarbs,
    targetFat,
  };
};

const isThickLiquid = (label = "") =>
  /kental manis|madu|santan|saus|kecap|mayones|selai|sirup|yogurt|smoothie/.test(
    label.toLowerCase(),
  );

const getUnitGrams = (unit, foodLabel = "", type = "makanan") => {
  const lower = `${foodLabel} ${type}`.toLowerCase();
  const isDrink =
    type === "minuman" ||
    /susu|kopi|teh|jus|air|yogurt|latte|matcha|boba|es |isotonik|soda/.test(
      lower,
    );

  switch (unit) {
    case "gram":
      return 1;
    case "ml":
      return isThickLiquid(lower) ? 1.15 : 1;
    case "piring":
      return /nasi|mi|mie|kwetiau|bihun|spaghetti|udon/.test(lower) ? 180 : 160;
    case "mangkuk":
      return isDrink ? 250 : 200;
    case "potong":
      if (/ayam|ikan|daging|steak|lele|tongkol|patin|bebek/.test(lower)) {
        return 100;
      }
      if (/tempe|tahu|martabak|pizza|roti|kue|donat/.test(lower)) {
        return 65;
      }
      return 75;
    case "gelas":
      return isDrink ? (isThickLiquid(lower) ? 280 : 250) : 150;
    case "scoop":
      return 35;
    case "porsi":
    default:
      if (/whey|isolate|gainer|creatine|bcaa|pre-workout|protein/.test(lower)) {
        return 35;
      }
      if (/soto|bakso|bubur|sup|ramen|rawon|gulai/.test(lower)) {
        return 300;
      }
      if (/nasi|mie|mi |kwetiau|bihun/.test(lower)) {
        return 200;
      }
      return isDrink ? 250 : 150;
  }
};

const computeNutritionFromBase100 = (baseItem, qty, unit, type) => {
  const safeQty = Math.max(0.1, parseFloat(qty) || 1);
  const unitGrams = getUnitGrams(unit, baseItem.name, type);
  const totalGrams = safeQty * unitGrams;
  const multiplier = totalGrams / 100;

  return {
    cal: Math.round((Number(baseItem.energy_kcal) || 0) * multiplier),
    protein:
      Math.round((Number(baseItem.protein_g) || 0) * multiplier * 10) / 10,
    carbs: Math.round((Number(baseItem.carb_g) || 0) * multiplier * 10) / 10,
    fat: Math.round((Number(baseItem.fat_g) || 0) * multiplier * 10) / 10,
    estimatedGrams: Math.round(totalGrams),
  };
};

const sortSearchMatches = (items, rawQuery) => {
  const q = rawQuery.toLowerCase().trim();
  return [...items].sort((a, b) => {
    const aName = (a.name || "").toLowerCase();
    const bName = (b.name || "").toLowerCase();

    const aExact = aName === q ? 0 : 1;
    const bExact = bName === q ? 0 : 1;
    if (aExact !== bExact) return aExact - bExact;

    const aStarts = aName.startsWith(q) ? 0 : 1;
    const bStarts = bName.startsWith(q) ? 0 : 1;
    if (aStarts !== bStarts) return aStarts - bStarts;

    const aIncludesPhrase = aName.includes(q) ? 0 : 1;
    const bIncludesPhrase = bName.includes(q) ? 0 : 1;
    if (aIncludesPhrase !== bIncludesPhrase)
      return aIncludesPhrase - bIncludesPhrase;

    return aName.localeCompare(bName, "id");
  });
};

export default function Nutrition({
  isVip = false,
  userId = "",
  accountKey = "guest",
  onRestrictedClick,
  nutritionData,
  setNutritionData,
  setActiveMenu,
}) {
  // ==================== 📍 URL WEBHOOK N8N PRODUCTION ====================
  const N8N_WEBHOOK_URL =
    "https://webgym-n8n.onrender.com/webhook/dd739d25-420f-4f13-9d31-6f3cd31ccf98/chat";

  // Cadangan userId langsung dari sesi auth Supabase bila prop userId terlambat dimuat
  const [authUserId, setAuthUserId] = useState("");
  const effectiveUserId = userId || authUserId;

  useEffect(() => {
    let active = true;
    supabase.auth.getUser().then(({ data }) => {
      if (active && data?.user?.id) {
        setAuthUserId(data.user.id);
      }
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) {
        setAuthUserId(session?.user?.id || "");
      }
    });
    return () => {
      active = false;
      subscription?.unsubscribe();
    };
  }, []);

  // ==================== 1. STATE FORM & HASIL (SINKRON LANGSUNG DENGAN APP & HOME) ====================
  const [formData, setFormData] = useState(
    () => nutritionData?.profile || EMPTY_FORM,
  );
  const [calculatedData, setCalculatedData] = useState(
    () => nutritionData?.profile || null,
  );
  const [formError, setFormError] = useState("");
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  // Perbarui form & hasil setiap nutritionData dari App.jsx selesai dimuat
  useEffect(() => {
    if (nutritionData?.profile) {
      setFormData(nutritionData.profile);
      setCalculatedData(nutritionData.profile);
    } else if (nutritionData && nutritionData.profile === null) {
      setFormData(EMPTY_FORM);
      setCalculatedData(null);
    }
  }, [accountKey, nutritionData?.profile]);

  const foodLogs = nutritionData?.foodLogs || [];

  // ==================== 2. STATE CATATAN MAKANAN, LIVE SEARCH DB & AI ====================
  const [showLogModal, setShowLogModal] = useState(false);
  const [foodName, setFoodName] = useState("");
  const [selectedFoodItem, setSelectedFoodItem] = useState(null);
  const [foodSuggestions, setFoodSuggestions] = useState([]);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isSearchingFoods, setIsSearchingFoods] = useState(false);
  const [hasSearchedDb, setHasSearchedDb] = useState(false);
  const [dbSearchError, setDbSearchError] = useState("");
  const searchBoxRef = useRef(null);

  const [portionQty, setPortionQty] = useState(1);
  const [portionUnit, setPortionUnit] = useState("porsi");
  const [logType, setLogType] = useState("makanan");
  const [mealTime, setMealTime] = useState("Sarapan");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isSavingLog, setIsSavingLog] = useState(false);
  const [aiError, setAiError] = useState("");
  const [sourceInfo, setSourceInfo] = useState("");
  const [isManualEdited, setIsManualEdited] = useState(false);

  const [logCal, setLogCal] = useState(0);
  const [logProtein, setLogProtein] = useState(0);
  const [logCarbs, setLogCarbs] = useState(0);
  const [logFat, setLogFat] = useState(0);

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target)) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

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

  // Live search multi-kata ke tabel public.foods
  useEffect(() => {
    if (!showLogModal || selectedFoodItem) return;

    const query = foodName.trim();
    if (query.length < 2) {
      setFoodSuggestions([]);
      setHasSearchedDb(false);
      setDbSearchError("");
      return;
    }

    let active = true;
    const timer = setTimeout(async () => {
      setIsSearchingFoods(true);
      setDbSearchError("");

      const tokens = query
        .toLowerCase()
        .split(/\s+/)
        .filter((word) => word.length >= 1);

      let dbQuery = supabase.from("foods").select("*").limit(50);

      tokens.forEach((token) => {
        dbQuery = dbQuery.ilike("name", `%${token}%`);
      });

      const { data, error } = await dbQuery;

      if (active) {
        if (error) {
          console.error("Detail error public.foods:", error);
          setDbSearchError(
            `Error Supabase: ${error.message} | Kode: ${error.code || "-"} | Detail: ${error.details || "-"}`,
          );
          setFoodSuggestions([]);
        } else {
          const sorted = sortSearchMatches(data || [], query);
          setFoodSuggestions(sorted);
        }
        setHasSearchedDb(true);
        setIsDropdownOpen(true);
        setIsSearchingFoods(false);
      }
    }, 180);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [foodName, showLogModal, selectedFoodItem]);

  useEffect(() => {
    if (!selectedFoodItem || isManualEdited) return;
    const computed = computeNutritionFromBase100(
      selectedFoodItem,
      portionQty,
      portionUnit,
      logType,
    );
    setLogCal(computed.cal);
    setLogProtein(computed.protein);
    setLogCarbs(computed.carbs);
    setLogFat(computed.fat);
    setSourceInfo(
      `Terpilih dari database: "${selectedFoodItem.name}" (basis 100g/ml)`,
    );
  }, [selectedFoodItem, portionQty, portionUnit, logType, isManualEdited]);

  const handleSelectSuggestion = (item) => {
    setFoodName(item.name);
    setSelectedFoodItem(item);
    setIsDropdownOpen(false);
    setIsManualEdited(false);
    setAiError("");
    if (item.category && item.category.toUpperCase().includes("MINUMAN")) {
      handleLogTypeChange("minuman");
    }
  };

  const handleLogTypeChange = (nextType) => {
    setLogType(nextType);
    if (nextType === "minuman" && ["piring", "potong"].includes(portionUnit)) {
      setPortionUnit("gelas");
    } else if (
      nextType === "makanan" &&
      ["ml", "gelas"].includes(portionUnit)
    ) {
      setPortionUnit("porsi");
    }
  };

  const estimatedPreviewGrams = Math.round(
    Math.max(0.1, parseFloat(portionQty) || 1) *
      getUnitGrams(portionUnit, selectedFoodItem?.name || foodName, logType),
  );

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

  const computedTargets = hasCalculated
    ? computeTargetsFromProfile(calculatedData)
    : {
        bmr: 0,
        tdee: 0,
        targetCalories: 0,
        targetProtein: 0,
        targetCarbs: 0,
        targetFat: 0,
      };

  const {
    bmr,
    tdee,
    targetCalories,
    targetProtein: targetProteinGrams,
    targetCarbs: targetCarbsGrams,
    targetFat: targetFatGrams,
  } = computedTargets;

  const totalConsumed = foodLogs.reduce(
    (acc, item) => ({
      cal: acc.cal + (Number(item.cal) || 0),
      protein: acc.protein + (Number(item.protein) || 0),
      carbs: acc.carbs + (Number(item.carbs) || 0),
      fat: acc.fat + (Number(item.fat) || 0),
    }),
    { cal: 0, protein: 0, carbs: 0, fat: 0 },
  );

  // ==================== KIRIM PESAN KE CHATBOT N8N DENGAN KONTEKS MAKRO ====================
  const sendMessageToAI = async (messageText) => {
    if (!messageText.trim() || isChatLoading) return;

    const userText = messageText.trim();
    setChatInput("");
    setChatMessages((prev) => [...prev, { sender: "user", text: userText }]);
    setIsChatLoading(true);

    let enrichedInput = userText;
    if (hasCalculated) {
      const remCal = Math.max(0, targetCalories - totalConsumed.cal);
      const remPro = Math.max(
        0,
        Math.round((targetProteinGrams - totalConsumed.protein) * 10) / 10,
      );
      const remCarb = Math.max(
        0,
        Math.round((targetCarbsGrams - totalConsumed.carbs) * 10) / 10,
      );
      const remFat = Math.max(
        0,
        Math.round((targetFatGrams - totalConsumed.fat) * 10) / 10,
      );
      enrichedInput = `${userText}\n\n[Konteks Nutrisi Pengguna Hari Ini — Target: ${targetCalories} kkal (Protein ${targetProteinGrams}g, Karbo ${targetCarbsGrams}g, Lemak ${targetFatGrams}g) | Terkonsumsi: ${totalConsumed.cal} kkal (Protein ${Math.round(totalConsumed.protein)}g, Karbo ${Math.round(totalConsumed.carbs)}g, Lemak ${Math.round(totalConsumed.fat)}g) | Sisa: ${remCal} kkal (Protein ${remPro}g, Karbo ${remCarb}g, Lemak ${remFat}g)]`;
    } else if (foodLogs.length > 0) {
      enrichedInput = `${userText}\n\n[Konteks Asupan Pengguna Hari Ini — Terkonsumsi: ${totalConsumed.cal} kkal (Protein ${Math.round(totalConsumed.protein)}g, Karbo ${Math.round(totalConsumed.carbs)}g, Lemak ${Math.round(totalConsumed.fat)}g); target harian belum dihitung]`;
    }

    try {
      const response = await fetch(N8N_WEBHOOK_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chatInput: enrichedInput,
          sessionId: `nutrition_chat_${effectiveUserId || accountKey}`,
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

  // ==================== FUNGSI HITUNG VIA AI (KHUSUS JIKA TIDAK ADA DI DATABASE) ====================
  const handleCalculateWithAI = async () => {
    if (!foodName.trim() || isAnalyzing) return;

    setAiError("");
    setIsDropdownOpen(false);
    const cleanName = foodName.trim();
    const qty = Math.max(0.1, parseFloat(portionQty) || 1);
    const estGrams = qty * getUnitGrams(portionUnit, cleanName, logType);

    setIsAnalyzing(true);

    try {
      const lowerClean = cleanName.toLowerCase();
      const { data: cachedFood, error: cacheError } = await supabase
        .from("food_cache")
        .select("*")
        .eq("food_name", lowerClean)
        .maybeSingle();

      if (cachedFood && !cacheError) {
        const multiplier = estGrams / 100;
        setIsManualEdited(false);
        setLogCal(Math.round(cachedFood.cal * multiplier));
        setLogProtein(Math.round(cachedFood.protein * multiplier * 10) / 10);
        setLogCarbs(Math.round(cachedFood.carbs * multiplier * 10) / 10);
        setLogFat(Math.round(cachedFood.fat * multiplier * 10) / 10);
        setSourceInfo("Dihitung dari cache AI (basis 100g/ml)");
        setIsAnalyzing(false);
        return;
      }

      const unitLabel =
        portionUnit === "ml" || logType === "minuman" ? "ml" : "gram";
      const fullDescription = `${qty} ${portionUnit} (sekitar ${Math.round(
        estGrams,
      )} ${unitLabel}) ${cleanName}`;
      const promptText = `Berapa perkiraan nutrisi untuk ${fullDescription}? Berikan jawaban HANYA dalam format JSON persis seperti ini tanpa teks penjelas lain: {"cal": number, "protein": number, "carbs": number, "fat": number}`;

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 15000);

      let response;
      try {
        response = await fetch(N8N_WEBHOOK_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            chatInput: promptText,
            sessionId: `nutrition_analyzer_${effectiveUserId || accountKey}`,
          }),
        });
      } finally {
        clearTimeout(timeoutId);
      }

      const resData = await response.json();
      const rawOutput =
        resData.output || resData.text || resData[0]?.output || "";

      const cleanedJson = rawOutput.replace(/```json|```/g, "").trim();
      const jsonMatch = cleanedJson.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        throw new Error("Respons AI tidak memuat objek JSON nutrisi.");
      }
      const data = JSON.parse(jsonMatch[0]);

      const calculatedCal = Math.round(data.cal) || 0;
      const calculatedProtein = parseFloat(data.protein) || 0;
      const calculatedCarbs = parseFloat(data.carbs) || 0;
      const calculatedFat = parseFloat(data.fat) || 0;

      setIsManualEdited(false);
      setLogCal(calculatedCal);
      setLogProtein(calculatedProtein);
      setLogCarbs(calculatedCarbs);
      setLogFat(calculatedFat);
      setSourceInfo(`Estimasi AI untuk ≈ ${Math.round(estGrams)} ${unitLabel}`);

      const baseMultiplier = estGrams / 100;
      if (baseMultiplier > 0) {
        const cachePayload = {
          food_name: lowerClean,
          cal: Math.round(calculatedCal / baseMultiplier),
          protein: Math.round((calculatedProtein / baseMultiplier) * 10) / 10,
          carbs: Math.round((calculatedCarbs / baseMultiplier) * 10) / 10,
          fat: Math.round((calculatedFat / baseMultiplier) * 10) / 10,
        };
        const { error: cacheUpsertError } = await supabase
          .from("food_cache")
          .upsert(cachePayload, { onConflict: "food_name" });
        if (cacheUpsertError) {
          await supabase.from("food_cache").insert([cachePayload]);
        }
      }
    } catch (err) {
      console.error("Gagal analisis nutrisi via AI:", err);

      const fallbackCal = Math.round(estGrams * 1.5);
      setIsManualEdited(false);
      setLogCal(fallbackCal);
      setLogProtein(Math.round(fallbackCal * 0.05));
      setLogCarbs(Math.round(fallbackCal * 0.15));
      setLogFat(Math.round(fallbackCal * 0.03));
      setSourceInfo("Estimasi dasar otomatis (dapat diedit manual)");

      setAiError(
        err?.name === "AbortError"
          ? "Server AI sedang bangun (timeout 15 detik). Nilai diisi estimasi cepat — kamu bisa edit manual atau coba lagi."
          : "Koneksi AI sedang lambat. Nilai diisi estimasi dasar — kamu dapat mengedit angka secara manual.",
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  // ==================== HANDLER SUBMIT DATA TUBUH (SIMPAN KE SUPABASE + APP STATE) ====================
  const handleCalculateSubmit = async (e) => {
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

    const targets = computeTargetsFromProfile(nextCalculated);

    if (setNutritionData) {
      setNutritionData((prev) => ({
        ...prev,
        targetCalories: targets.targetCalories,
        targetProtein: targets.targetProtein,
        targetCarbs: targets.targetCarbs,
        targetFat: targets.targetFat,
        profile: nextCalculated,
      }));
    }

    window.dispatchEvent(new Event("gym_home_sync"));

    if (effectiveUserId) {
      setIsSavingProfile(true);
      try {
        const { error } = await supabase.from("user_nutrition_profiles").upsert(
          {
            user_id: effectiveUserId,
            gender: nextCalculated.gender,
            weight: Number(nextCalculated.weight),
            height: Number(nextCalculated.height),
            age: Math.round(Number(nextCalculated.age)),
            activity: Number(nextCalculated.activity),
            goal: nextCalculated.goal,
            target_calories: targets.targetCalories,
            target_protein: targets.targetProtein,
            target_carbs: targets.targetCarbs,
            target_fat: targets.targetFat,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id" },
        );
        if (error) {
          console.error("Supabase upsert profile error:", error.message);
          setFormError(
            `Target terhitung, tetapi gagal tersinkron ke cloud: ${error.message}`,
          );
        }
      } catch (err) {
        console.error("Gagal menyimpan profil nutrisi ke Supabase:", err);
      } finally {
        setIsSavingProfile(false);
      }
    }
  };

  // ==================== HANDLER RESET SEMUA DATA ====================
  const handleResetAll = async () => {
    setFormData(EMPTY_FORM);
    setFormError("");
    setCalculatedData(null);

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

    window.dispatchEvent(new Event("gym_home_sync"));

    if (effectiveUserId) {
      try {
        await Promise.all([
          supabase
            .from("user_nutrition_profiles")
            .delete()
            .eq("user_id", effectiveUserId),
          supabase
            .from("user_food_logs")
            .delete()
            .eq("user_id", effectiveUserId)
            .eq("log_date", getTodayDateString()),
        ]);
      } catch (err) {
        console.error("Gagal menghapus data nutrisi di Supabase:", err);
      }
    }
  };

  // ==================== HANDLER SIMPAN CATATAN MAKANAN KE SUPABASE + APP STATE ====================
  const handleAddLogSubmit = async (e) => {
    e.preventDefault();
    if (!foodName.trim() || isSavingLog) return;

    const parsedCal = parseInt(logCal, 10) || 0;
    const parsedProtein = parseFloat(logProtein) || 0;
    const parsedCarbs = parseFloat(logCarbs) || 0;
    const parsedFat = parseFloat(logFat) || 0;

    // Cegah penyimpanan kosong (0 kkal) jika belum dipilih dari DB, belum dihitung AI, dan belum diedit manual
    if (
      !selectedFoodItem &&
      !sourceInfo &&
      !isManualEdited &&
      parsedCal === 0 &&
      parsedProtein === 0 &&
      parsedCarbs === 0 &&
      parsedFat === 0
    ) {
      setAiError(
        "Pilih menu dari daftar database, klik 'Hitung pakai AI', atau isi nilai nutrisi secara manual sebelum menyimpan.",
      );
      return;
    }

    const safeQty = Math.max(0.1, parseFloat(portionQty) || 1);
    const displayName =
      portionUnit === "porsi" && safeQty === 1
        ? foodName.trim()
        : `${foodName.trim()} (${safeQty} ${portionUnit})`;

    const timeString = new Date().toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
    });

    let savedLog = {
      id: Date.now(),
      name: displayName,
      mealTime,
      type: logType,
      cal: parsedCal,
      protein: parsedProtein,
      carbs: parsedCarbs,
      fat: parsedFat,
      time: timeString,
    };

    if (effectiveUserId) {
      setIsSavingLog(true);
      try {
        const { data: insertedRow, error } = await supabase
          .from("user_food_logs")
          .insert([
            {
              user_id: effectiveUserId,
              log_date: getTodayDateString(),
              name: displayName,
              meal_time: mealTime,
              type: logType,
              cal: parsedCal,
              protein: parsedProtein,
              carbs: parsedCarbs,
              fat: parsedFat,
              logged_time: timeString,
            },
          ])
          .select()
          .single();

        if (error) {
          console.error("Supabase insert food log error:", error.message);
        } else if (insertedRow) {
          savedLog = {
            ...savedLog,
            id: insertedRow.id,
          };
        }
      } catch (err) {
        console.error("Gagal menyimpan catatan makanan ke Supabase:", err);
      } finally {
        setIsSavingLog(false);
      }
    }

    if (setNutritionData) {
      setNutritionData((prev) => ({
        ...prev,
        foodLogs: [savedLog, ...(prev?.foodLogs || [])],
      }));
    }

    window.dispatchEvent(new Event("gym_home_sync"));
    resetLogForm();
    setShowLogModal(false);
  };

  const handleDeleteLog = async (id) => {
    if (setNutritionData) {
      setNutritionData((prev) => ({
        ...prev,
        foodLogs: (prev?.foodLogs || []).filter((item) => item.id !== id),
      }));
    }

    window.dispatchEvent(new Event("gym_home_sync"));

    if (effectiveUserId) {
      try {
        const { error } = await supabase
          .from("user_food_logs")
          .delete()
          .eq("id", id)
          .eq("user_id", effectiveUserId);
        if (error) {
          console.error(
            "Gagal menghapus catatan makanan di Supabase:",
            error.message,
          );
        }
      } catch (err) {
        console.error("Gagal menghapus catatan makanan di Supabase:", err);
      }
    }
  };

  const resetLogForm = () => {
    setFoodName("");
    setSelectedFoodItem(null);
    setFoodSuggestions([]);
    setIsDropdownOpen(false);
    setHasSearchedDb(false);
    setDbSearchError("");
    setPortionQty(1);
    setPortionUnit("porsi");
    setMealTime("Sarapan");
    setLogType("makanan");
    setLogCal(0);
    setLogProtein(0);
    setLogCarbs(0);
    setLogFat(0);
    setAiError("");
    setSourceInfo("");
    setIsManualEdited(false);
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
                <CustomSelect
                  size="lg"
                  value={formData.activity}
                  onChange={(val) => handleInputChange("activity", val)}
                  options={ACTIVITY_OPTIONS}
                  placeholder="Pilih tingkat aktivitas..."
                />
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
                disabled={isSavingProfile}
                className="w-full bg-[#0e4d35] hover:bg-[#093625] text-white font-bold text-xs py-3.5 rounded-2xl shadow-sm transition-all flex items-center justify-center space-x-2 cursor-pointer mt-2 disabled:opacity-60"
              >
                <span>
                  {isSavingProfile ? "Menyimpan..." : "Hitung kebutuhan saya"}
                </span>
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
                  setActiveMenu("Membership");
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

      {/* ==================== MODAL CATAT MAKANAN (LIVE SEARCH DATABASE + AI) ==================== */}
      {showLogModal && (
        <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-5 shadow-2xl border border-stone-100 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div>
                <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
                  ANALISIS NUTRISI DATABASE &amp; AI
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
                    onClick={() => handleLogTypeChange("makanan")}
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
                    onClick={() => handleLogTypeChange("minuman")}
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
                <CustomSelect
                  value={mealTime}
                  onChange={setMealTime}
                  options={MEAL_TIME_OPTIONS}
                />
              </div>

              {/* KOTAK LIVE SEARCH MAKANAN / MINUMAN */}
              <div ref={searchBoxRef} className="relative">
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[10px] font-bold text-stone-500 uppercase tracking-wider block">
                    CARI / TULIS NAMA MAKANAN &amp; MINUMAN
                  </label>
                  {selectedFoodItem && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedFoodItem(null);
                        setIsDropdownOpen(true);
                        setSourceInfo("");
                      }}
                      className="text-[10px] font-bold text-[#0e4d35] hover:underline cursor-pointer"
                    >
                      Ganti menu
                    </button>
                  )}
                </div>

                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400 text-xs">
                    🔍
                  </span>
                  <input
                    type="text"
                    required
                    placeholder="Ketik kata kunci, misal: daging sapi, nasi, ayam, susu..."
                    value={foodName}
                    onFocus={() => {
                      if (!selectedFoodItem && foodName.trim().length >= 2) {
                        setIsDropdownOpen(true);
                      }
                    }}
                    onChange={(e) => {
                      setFoodName(e.target.value);
                      setSelectedFoodItem(null);
                      setIsManualEdited(false);
                      setSourceInfo("");
                      setAiError("");
                    }}
                    className={`w-full rounded-2xl pl-9 pr-4 py-2.5 text-xs font-bold focus:outline-none border transition-all ${
                      selectedFoodItem
                        ? "bg-[#E3F1EA]/60 border-[#0e4d35] text-[#0e4d35]"
                        : "bg-[#F4F2EC] border-transparent focus:border-[#0e4d35] focus:bg-white text-stone-800"
                    }`}
                  />
                </div>

                {isSearchingFoods && (
                  <p className="text-[10px] text-stone-400 mt-1 px-1">
                    Mencari semua menu yang cocok di database...
                  </p>
                )}

                {dbSearchError && (
                  <p className="text-[10px] text-red-600 mt-1 px-1 font-medium">
                    {dbSearchError}
                  </p>
                )}

                {/* DROPDOWN HASIL PENCARIAN DATABASE */}
                {!selectedFoodItem &&
                  isDropdownOpen &&
                  !isSearchingFoods &&
                  foodName.trim().length >= 2 && (
                    <div className="mt-1.5 bg-white border border-emerald-200/90 rounded-2xl shadow-xl overflow-hidden">
                      {foodSuggestions.length > 0 ? (
                        <>
                          <div className="px-3.5 py-2 bg-[#E3F1EA]/70 border-b border-emerald-100 flex items-center justify-between">
                            <span className="text-[10px] font-bold text-[#0e4d35]">
                              Ditemukan {foodSuggestions.length} menu mirip
                              (klik untuk pilih):
                            </span>
                          </div>

                          <div className="max-h-52 overflow-y-auto divide-y divide-stone-100">
                            {foodSuggestions.map((item, idx) => (
                              <button
                                key={item.code || `${item.name}-${idx}`}
                                type="button"
                                onClick={() => handleSelectSuggestion(item)}
                                className="w-full text-left px-3.5 py-2.5 hover:bg-[#E3F1EA] transition-colors cursor-pointer group"
                              >
                                <p className="text-xs font-bold text-stone-900 group-hover:text-[#0e4d35]">
                                  {item.name}
                                </p>
                                <p className="text-[10px] text-stone-500 mt-0.5">
                                  Per 100g/ml:{" "}
                                  <strong className="text-stone-700">
                                    {item.energy_kcal} kkal
                                  </strong>{" "}
                                  · P {item.protein_g}g · K {item.carb_g}g · L{" "}
                                  {item.fat_g}g
                                </p>
                              </button>
                            ))}
                          </div>

                          <div className="px-3.5 py-2 bg-stone-50 border-t border-stone-100 flex items-center justify-between gap-2">
                            <span className="text-[10px] text-stone-500">
                              Menu tidak ada di daftar?
                            </span>
                            <button
                              type="button"
                              onClick={handleCalculateWithAI}
                              className="text-[10px] font-bold text-[#0e4d35] hover:underline cursor-pointer"
                            >
                              Hitung pakai AI ✦
                            </button>
                          </div>
                        </>
                      ) : (
                        hasSearchedDb && (
                          <div className="p-3.5 text-center space-y-2">
                            <p className="text-[11px] text-stone-600 font-medium">
                              Menu{" "}
                              <strong className="text-stone-900">
                                &ldquo;{foodName.trim()}&rdquo;
                              </strong>{" "}
                              tidak ditemukan di database.
                            </p>
                            <button
                              type="button"
                              onClick={handleCalculateWithAI}
                              className="w-full bg-[#E3F1EA] hover:bg-emerald-200/70 text-[#0e4d35] font-bold text-xs py-2 rounded-xl transition-colors cursor-pointer"
                            >
                              ✦ Hitung otomatis dengan AI
                            </button>
                          </div>
                        )
                      )}
                    </div>
                  )}
              </div>

              <div className="space-y-1.5">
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
                    <CustomSelect
                      value={portionUnit}
                      onChange={setPortionUnit}
                      options={
                        logType === "minuman"
                          ? DRINK_UNIT_OPTIONS
                          : FOOD_UNIT_OPTIONS
                      }
                    />
                  </div>
                </div>

                <p className="text-[10px] text-stone-500 font-medium px-1">
                  Estimasi takaran:{" "}
                  <strong className="text-stone-700">
                    ≈ {estimatedPreviewGrams}{" "}
                    {portionUnit === "ml" ||
                    (logType === "minuman" && portionUnit !== "gram")
                      ? "ml"
                      : "gram"}
                  </strong>
                </p>
              </div>

              {/* TOMBOL AKSI: OTOMATIS SESUAI PILIHAN DATABASE ATAU AI */}
              {selectedFoodItem ? (
                <button
                  type="button"
                  onClick={() => {
                    setIsManualEdited(false);
                    const computed = computeNutritionFromBase100(
                      selectedFoodItem,
                      portionQty,
                      portionUnit,
                      logType,
                    );
                    setLogCal(computed.cal);
                    setLogProtein(computed.protein);
                    setLogCarbs(computed.carbs);
                    setLogFat(computed.fat);
                  }}
                  className="w-full bg-[#E3F1EA] hover:bg-emerald-200/70 text-[#0e4d35] font-bold text-xs py-2.5 rounded-2xl transition-all flex items-center justify-center space-x-1.5 cursor-pointer"
                >
                  <span>✓ Dihitung dari database (klik untuk reset angka)</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleCalculateWithAI}
                  disabled={isAnalyzing || !foodName.trim()}
                  className="w-full bg-[#E3F1EA] hover:bg-emerald-200/70 text-[#0e4d35] font-bold text-xs py-2.5 rounded-2xl transition-all flex items-center justify-center space-x-1.5 disabled:opacity-50 cursor-pointer"
                >
                  <span>
                    {isAnalyzing
                      ? "Menghitung dengan AI..."
                      : "✦ Menu tidak ada di daftar? Hitung pakai AI"}
                  </span>
                </button>
              )}

              {sourceInfo && (
                <p className="text-[11px] text-[#0e4d35] font-semibold">
                  {sourceInfo}
                </p>
              )}

              {aiError && (
                <p className="text-[11px] text-amber-700 font-medium">
                  {aiError}
                </p>
              )}

              <div className="bg-[#F4F2EC] p-4 rounded-2xl space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-stone-500 uppercase tracking-wider block">
                    ESTIMASI NUTRISI (DAPAT DIEDIT MANUAL)
                  </span>
                  {isManualEdited && (
                    <span className="text-[9px] font-bold text-amber-700 bg-amber-100 px-2 py-0.5 rounded-full">
                      Diedit manual
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-4 gap-2 text-center pt-1">
                  <div className="bg-white p-2 rounded-xl border border-stone-200/60">
                    <span className="text-[9px] font-bold text-stone-400 block uppercase mb-1">
                      KALORI
                    </span>
                    <input
                      type="number"
                      value={logCal}
                      onChange={(e) => {
                        setIsManualEdited(true);
                        setLogCal(e.target.value);
                      }}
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
                      onChange={(e) => {
                        setIsManualEdited(true);
                        setLogProtein(e.target.value);
                      }}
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
                      onChange={(e) => {
                        setIsManualEdited(true);
                        setLogCarbs(e.target.value);
                      }}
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
                      onChange={(e) => {
                        setIsManualEdited(true);
                        setLogFat(e.target.value);
                      }}
                      className="w-full text-center text-xs font-bold text-stone-900 bg-transparent focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={isAnalyzing || isSavingLog}
                className="w-full bg-[#0e4d35] hover:bg-[#093625] text-white font-bold text-xs py-3.5 rounded-2xl shadow-sm transition-all cursor-pointer disabled:opacity-60"
              >
                {isSavingLog ? "Menyimpan catatan..." : "Simpan catatan"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
