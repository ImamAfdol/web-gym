import { useState, useEffect, useRef, useCallback } from "react";
import { supabase } from "../lib/supabaseClient";

const stripHiddenNutritionTag = (text = "") =>
  text.replace(/<!--NUTRITION_JSON:[\s\S]*?-->/g, "").trim();

const FormatChatMessage = ({ text }) => {
  const cleanText = stripHiddenNutritionTag(text);
  if (!cleanText) return null;

  return (
    <div className="whitespace-pre-wrap leading-relaxed space-y-1">
      {cleanText.split("\n").map((line, index) => {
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

// Mengekstrak data nutrisi (Nama, Kalori, Protein, Karbo, Lemak) dari balasan AI
const extractNutritionItemsFromAiReply = (rawText = "") => {
  const tagMatch = rawText.match(/<!--NUTRITION_JSON:([\s\S]*?)-->/);
  if (tagMatch && tagMatch[1]) {
    try {
      const parsed = JSON.parse(tagMatch[1].trim());
      if (Array.isArray(parsed.items) && parsed.items.length > 0) {
        return parsed.items.map((it, idx) => ({
          tempId: `${Date.now()}-${idx}`,
          selected: true,
          name: String(it.name || `Menu AI ${idx + 1}`).trim(),
          type: it.type === "minuman" ? "minuman" : "makanan",
          cal: String(Math.round(Number(it.cal) || 0)),
          protein: String(Math.round((Number(it.protein) || 0) * 10) / 10),
          carbs: String(Math.round((Number(it.carbs) || 0) * 10) / 10),
          fat: String(Math.round((Number(it.fat) || 0) * 10) / 10),
        }));
      }
    } catch {
      // Lanjut ke ekstraksi teks biasa jika JSON tidak valid
    }
  }

  const cleanText = stripHiddenNutritionTag(rawText);
  const calMatch = cleanText.match(
    /(?:kalori|energi)\s*[:=-]?\s*~?\s*(\d+(?:[.,]\d+)?)\s*(?:kkal|kcal|kal)?/i,
  );
  const proMatch = cleanText.match(
    /protein\s*[:=-]?\s*~?\s*(\d+(?:[.,]\d+)?)\s*g?/i,
  );
  const carbMatch = cleanText.match(
    /(?:karbohidrat|karbo)\s*[:=-]?\s*~?\s*(\d+(?:[.,]\d+)?)\s*g?/i,
  );
  const fatMatch = cleanText.match(
    /lemak\s*[:=-]?\s*~?\s*(\d+(?:[.,]\d+)?)\s*g?/i,
  );

  const boldTitleMatch = cleanText.match(/\*\*([^*]{2,60})\*\*/);
  const guessedName = boldTitleMatch
    ? boldTitleMatch[1].replace(/[:\-]+$/, "").trim()
    : "";

  const toNumStr = (m) => (m ? m[1].replace(",", ".") : "");

  return [
    {
      tempId: `${Date.now()}-0`,
      selected: true,
      name: guessedName,
      type: "makanan",
      cal: toNumStr(calMatch),
      protein: toNumStr(proMatch),
      carbs: toNumStr(carbMatch),
      fat: toNumStr(fatMatch),
    },
  ];
};

const CustomSelect = ({
  value,
  onChange,
  options,
  placeholder = "Pilih...",
  size = "md",
  disabled = false,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    if (disabled) {
      setIsOpen(false);
      return;
    }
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
  }, [disabled]);

  const selectedOption = options.find((opt) => opt.value === value);
  const paddingClass = size === "lg" ? "px-4 py-3" : "px-4 py-2.5";

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          if (!disabled) setIsOpen((prev) => !prev);
        }}
        aria-expanded={isOpen}
        className={`w-full ${paddingClass} rounded-2xl text-xs font-bold flex items-center justify-between gap-2 text-left transition-all border ${
          disabled
            ? "bg-[#F4F2EC]/70 border-transparent opacity-60 cursor-not-allowed"
            : isOpen
              ? "bg-white border-[#0e4d35] ring-2 ring-[#0e4d35]/10 cursor-pointer"
              : "bg-[#F4F2EC] border-transparent hover:border-[#0e4d35]/40 cursor-pointer"
        } ${selectedOption ? "text-stone-800" : "text-stone-400"}`}
      >
        <span className="truncate">
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <span className="text-[10px] uppercase tracking-wider text-stone-500 font-bold shrink-0">
          {isOpen ? "Tutup" : "Pilih"}
        </span>
      </button>

      {isOpen && !disabled && (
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
                  <span className="text-[#0e4d35] text-[10px] font-extrabold uppercase shrink-0">
                    Dipilih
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
  { value: 1.375, label: "Aktivitas ringan (olahraga 1-3x/minggu)" },
  { value: 1.55, label: "Aktivitas sedang (olahraga 3-5x/minggu)" },
  { value: 1.725, label: "Aktivitas berat (olahraga 6-7x/minggu)" },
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
  { value: "botol", label: "Botol" },
  { value: "porsi", label: "Cup / Porsi" },
  { value: "scoop", label: "Scoop" },
  { value: "gram", label: "Gram (g)" },
];

const FOOD_UNIT_OPTIONS = [
  { value: "porsi", label: "Porsi" },
  { value: "bungkus", label: "Bungkus" },
  { value: "gram", label: "Gram (g)" },
  { value: "piring", label: "Piring" },
  { value: "mangkuk", label: "Mangkuk" },
  { value: "potong", label: "Potong" },
  { value: "scoop", label: "Scoop" },
];

const EMPTY_FORM = {
  gender: "",
  weight: "",
  height: "",
  age: "",
  activity: "",
  goal: "",
};

const normalizePackCategory = (rawName = "") => {
  const lower = rawName.toLowerCase().trim();
  if (lower.includes("sarapan")) return "Sarapan";
  if (lower.includes("siang")) return "Makan Siang";
  if (lower.includes("malam")) return "Makan Malam";
  if (lower.includes("camilan") || lower.includes("snack")) return "Camilan";
  return "Sarapan";
};

const isPackagedFoodName = (foodLabel = "") => {
  const lower = foodLabel.toLowerCase();
  return /indomie|mie instan|mi instan|sarimi|supermi|sedaap|pop mie|chitato|taro|oreo|biskuit|wafer/.test(
    lower,
  );
};

const getTodayDateString = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const getPastDateString = (daysAgo) => {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const formatReadableDate = (dateStr) => {
  if (!dateStr) return "-";
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return dateStr;
  const dateObj = new Date(y, m - 1, d);
  return dateObj.toLocaleDateString("id-ID", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

const formatFullDayDateYear = (dateStr) => {
  if (!dateStr) return "-";
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return dateStr;
  const dateObj = new Date(y, m - 1, d);
  return dateObj.toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

const formatDayNameOnly = (dateStr) => {
  if (!dateStr) return "";
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return dateStr;
  const dateObj = new Date(y, m - 1, d);
  return dateObj.toLocaleDateString("id-ID", {
    weekday: "long",
  });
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

const isThickLiquid = (label = "") => {
  const lower = label.toLowerCase();
  if (/teh|kopi|jus|air|soda|isotonik|latte|matcha/.test(lower)) {
    return false;
  }
  return /kental manis|madu murni|santan kental|saus|kecap|mayones|selai|sirup kental/.test(
    lower,
  );
};

const getPackagedGrams = (lowerLabel) => {
  if (/jumbo/.test(lowerLabel)) return 129;
  if (/rendang/.test(lowerLabel)) return 91;
  if (/aceh|kriuk/.test(lowerLabel)) return 90;
  if (/iga penyet/.test(lowerLabel)) return 80;
  if (/pedas/.test(lowerLabel) && /goreng/.test(lowerLabel)) return 79;
  if (/indomie goreng|mie goreng|mi goreng/.test(lowerLabel)) return 85;
  if (/kari ayam/.test(lowerLabel)) return 72;
  if (/ayam bawang/.test(lowerLabel)) return 69;
  if (/ayam spesial/.test(lowerLabel)) return 68;
  if (
    /soto spesial|kaldu|seblak|empal|coto|kocok|sop buntut/.test(lowerLabel)
  ) {
    return 75;
  }
  if (
    /soto|indomie|mie instan|mi instan|sedaap|sarimi|supermi/.test(lowerLabel)
  ) {
    return 70;
  }
  return 60;
};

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
    case "botol":
      return 330;
    case "bungkus":
      return getPackagedGrams(lower);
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
      if (isPackagedFoodName(lower)) {
        return getPackagedGrams(lower);
      }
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

    const aSingle = aName.includes("+") ? 1 : 0;
    const bSingle = bName.includes("+") ? 1 : 0;
    if (aSingle !== bSingle) return aSingle - bSingle;

    const aExact = aName === q ? 0 : 1;
    const bExact = bName === q ? 0 : 1;
    if (aExact !== bExact) return aExact - bExact;

    const aBiasa = aName === `${q} biasa` ? 0 : 1;
    const bBiasa = bName === `${q} biasa` ? 0 : 1;
    if (aBiasa !== bBiasa) return aBiasa - bBiasa;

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

const searchFoodsDataset = async (tokens, limit = 50) => {
  const runQuery = async () => {
    let q = supabase.from("foods").select("*").limit(limit);
    tokens.forEach((t) => {
      q = q.ilike("name", `%${t}%`);
    });
    return await q;
  };

  let res = await runQuery();

  if (
    res.error &&
    /jwt|token|expired|unauthorized/i.test(res.error.message || "")
  ) {
    const { error: refreshErr } = await supabase.auth.refreshSession();
    if (!refreshErr) {
      res = await runQuery();
    }
  }

  return res;
};

export default function Nutrition({
  isVip = false,
  userId = "",
  accountKey = "guest",
  onRestrictedClick,
  nutritionData,
  setNutritionData,
}) {
  const N8N_WEBHOOK_URL =
    "https://webgym-n8n.onrender.com/webhook/dd739d25-420f-4f13-9d31-6f3cd31ccf98/chat";

  const [authUserId, setAuthUserId] = useState("");
  const effectiveUserId = userId || authUserId;
  const localPacksStorageKey = `gym_favorite_meal_packs_${effectiveUserId || accountKey}`;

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

  // ==================== 1. STATE FORM & DATA PERMANEN LINTAS PERANGKAT ====================
  const [formData, setFormData] = useState(
    () => nutritionData?.profile || EMPTY_FORM,
  );
  const [calculatedData, setCalculatedData] = useState(
    () => nutritionData?.profile || null,
  );
  const [formError, setFormError] = useState("");
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [isSyncingCloud, setIsSyncingCloud] = useState(false);

  const [allHistoricalLogs, setAllHistoricalLogs] = useState([]);
  const loadedPacksKeyRef = useRef(localPacksStorageKey);
  const [favoritePacks, setFavoritePacks] = useState(() => {
    try {
      const saved = localStorage.getItem(localPacksStorageKey);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    if (loadedPacksKeyRef.current !== localPacksStorageKey) {
      loadedPacksKeyRef.current = localPacksStorageKey;
      try {
        const saved = localStorage.getItem(localPacksStorageKey);
        setFavoritePacks(saved ? JSON.parse(saved) : []);
      } catch {
        setFavoritePacks([]);
      }
      return;
    }

    try {
      localStorage.setItem(localPacksStorageKey, JSON.stringify(favoritePacks));
    } catch {
      // Abaikan jika storage penuh
    }
  }, [favoritePacks, localPacksStorageKey]);

  const syncAllFromSupabase = useCallback(async () => {
    if (!effectiveUserId) return;
    setIsSyncingCloud(true);

    try {
      const [profileRes, logsRes, packsRes] = await Promise.all([
        supabase
          .from("user_nutrition_profiles")
          .select("*")
          .eq("user_id", effectiveUserId)
          .maybeSingle(),
        supabase
          .from("user_food_logs")
          .select("*")
          .eq("user_id", effectiveUserId)
          .order("log_date", { ascending: false })
          .order("id", { ascending: false }),
        supabase
          .from("user_favorite_meal_packs")
          .select("*")
          .eq("user_id", effectiveUserId)
          .order("created_at", { ascending: false }),
      ]);

      let loadedProfile = null;
      if (!profileRes.error && profileRes.data) {
        const p = profileRes.data;
        loadedProfile = {
          gender: p.gender || "",
          weight: p.weight ? String(p.weight) : "",
          height: p.height ? String(p.height) : "",
          age: p.age ? String(p.age) : "",
          activity: p.activity ? Number(p.activity) : "",
          goal: p.goal || "",
        };
        setFormData(loadedProfile);
        setCalculatedData(loadedProfile);
      }

      const todayStr = getTodayDateString();
      let mappedAllLogs = [];
      if (!logsRes.error && Array.isArray(logsRes.data)) {
        mappedAllLogs = logsRes.data.map((row) => ({
          id: row.id,
          logDate: row.log_date || todayStr,
          name: row.name,
          mealTime: row.meal_time || "Sarapan",
          type: row.type || "makanan",
          cal: Number(row.cal) || 0,
          protein: Number(row.protein) || 0,
          carbs: Number(row.carbs) || 0,
          fat: Number(row.fat) || 0,
          time: row.logged_time || "",
        }));
        setAllHistoricalLogs(mappedAllLogs);
      }

      const todayOnlyLogs = mappedAllLogs.filter(
        (item) => item.logDate === todayStr,
      );

      if (setNutritionData) {
        const targets = loadedProfile
          ? computeTargetsFromProfile(loadedProfile)
          : {
              targetCalories: 0,
              targetProtein: 0,
              targetCarbs: 0,
              targetFat: 0,
            };

        setNutritionData((prev) => ({
          ...prev,
          targetCalories: loadedProfile
            ? targets.targetCalories
            : prev?.targetCalories || 0,
          targetProtein: loadedProfile
            ? targets.targetProtein
            : prev?.targetProtein || 0,
          targetCarbs: loadedProfile
            ? targets.targetCarbs
            : prev?.targetCarbs || 0,
          targetFat: loadedProfile ? targets.targetFat : prev?.targetFat || 0,
          profile: loadedProfile || prev?.profile || null,
          foodLogs: todayOnlyLogs,
        }));
      }

      if (!packsRes.error && Array.isArray(packsRes.data)) {
        setFavoritePacks(packsRes.data);
      }
    } catch (err) {
      console.error("Gagal menyinkronkan data nutrisi dari Supabase:", err);
    } finally {
      setIsSyncingCloud(false);
    }
  }, [effectiveUserId, setNutritionData]);

  useEffect(() => {
    if (effectiveUserId) {
      syncAllFromSupabase();
    }
  }, [effectiveUserId, syncAllFromSupabase]);

  useEffect(() => {
    if (nutritionData?.profile) {
      setFormData(nutritionData.profile);
      setCalculatedData(nutritionData.profile);
    }
  }, [nutritionData?.profile]);

  useEffect(() => {
    if (!isVip) {
      setActiveRightTab("today");
      setShowRincianModal(false);
      setShowPackModal(false);
      setShowManualAiForm(false);
      setAiIntakeDraft(null);
    }
  }, [isVip]);

  const todayStr = getTodayDateString();
  const foodLogs =
    nutritionData?.foodLogs ||
    allHistoricalLogs.filter((item) => item.logDate === todayStr);

  // ==================== 2. STATE TAB RIWAYAT & TREN PERMANEN + MODAL RINCIAN (VIP) ====================
  const [activeRightTab, setActiveRightTab] = useState("today");
  const [showRincianModal, setShowRincianModal] = useState(false);
  const [rincianSearchQuery, setRincianSearchQuery] = useState("");
  const [expandedHistoryDate, setExpandedHistoryDate] = useState(null);

  // ==================== 3. STATE PAKET MENU FAVORIT 1-KLIK PER KATEGORI (VIP) ====================
  const [activePackCategory, setActivePackCategory] = useState("Sarapan");
  const [showPackModal, setShowPackModal] = useState(false);
  const [packNameInput, setPackNameInput] = useState("Sarapan");
  const [packItemsDraft, setPackItemsDraft] = useState([]);
  const [packSearchQuery, setPackSearchQuery] = useState("");
  const [packSearchResults, setPackSearchResults] = useState([]);
  const [isSearchingPackFood, setIsSearchingPackFood] = useState(false);
  const [isSavingPack, setIsSavingPack] = useState(false);
  const [packFeedback, setPackFeedback] = useState("");
  const [isLoggingPackCategory, setIsLoggingPackCategory] = useState(false);
  const [loggedPackNotice, setLoggedPackNotice] = useState("");

  useEffect(() => {
    if (!showPackModal) return;
    const q = packSearchQuery.trim();
    if (q.length < 2) {
      setPackSearchResults([]);
      return;
    }

    let active = true;
    const timer = setTimeout(async () => {
      setIsSearchingPackFood(true);
      const tokens = q.toLowerCase().split(/\s+/).filter(Boolean);
      const { data, error } = await searchFoodsDataset(tokens, 40);
      if (active) {
        if (!error && Array.isArray(data)) {
          setPackSearchResults(sortSearchMatches(data, q));
        } else {
          setPackSearchResults([]);
        }
        setIsSearchingPackFood(false);
      }
    }, 180);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [packSearchQuery, showPackModal]);

  const handleSelectFoodForPack = (foodRow) => {
    const isDrink =
      foodRow.category && foodRow.category.toUpperCase().includes("MINUMAN");
    const isPackaged = isPackagedFoodName(foodRow.name);
    const itemType = isDrink ? "minuman" : "makanan";
    const defaultUnit = isDrink ? "gelas" : isPackaged ? "bungkus" : "porsi";
    const nutrition = computeNutritionFromBase100(
      foodRow,
      1,
      defaultUnit,
      itemType,
    );

    setPackItemsDraft((prev) => [
      ...prev,
      {
        tempId: `${Date.now()}-${Math.random()}`,
        baseFood: foodRow,
        name: foodRow.name,
        qty: 1,
        unit: defaultUnit,
        type: itemType,
        cal: nutrition.cal,
        protein: nutrition.protein,
        carbs: nutrition.carbs,
        fat: nutrition.fat,
      },
    ]);

    setPackSearchQuery("");
    setPackSearchResults([]);
  };

  const handleUpdatePackDraftItem = (tempId, field, value) => {
    setPackItemsDraft((prev) =>
      prev.map((item) => {
        if (item.tempId !== tempId) return item;
        const nextQty = field === "qty" ? value : item.qty;
        const nextUnit = field === "unit" ? value : item.unit;
        if (item.baseFood) {
          const recalculated = computeNutritionFromBase100(
            item.baseFood,
            nextQty,
            nextUnit,
            item.type,
          );
          return {
            ...item,
            qty: nextQty,
            unit: nextUnit,
            cal: recalculated.cal,
            protein: recalculated.protein,
            carbs: recalculated.carbs,
            fat: recalculated.fat,
          };
        }
        return { ...item, [field]: value };
      }),
    );
  };

  const handleRemoveDraftItemFromPack = (tempId) => {
    setPackItemsDraft((prev) => prev.filter((item) => item.tempId !== tempId));
  };

  const handleSaveFavoritePack = async (e) => {
    e.preventDefault();
    if (!packNameInput || packItemsDraft.length === 0 || isSavingPack) {
      return;
    }

    setIsSavingPack(true);
    setPackFeedback("");

    const selectedCategory = normalizePackCategory(packNameInput);
    const sanitizedNewItems = packItemsDraft.map(
      ({ tempId, baseFood, ...rest }) => rest,
    );

    const existingPackForCategory = favoritePacks.find(
      (p) => normalizePackCategory(p.pack_name) === selectedCategory,
    );

    const mergedItems = existingPackForCategory
      ? [
          ...(Array.isArray(existingPackForCategory.items)
            ? existingPackForCategory.items
            : []),
          ...sanitizedNewItems,
        ]
      : sanitizedNewItems;

    const totals = mergedItems.reduce(
      (acc, item) => ({
        cal: acc.cal + (Number(item.cal) || 0),
        protein: acc.protein + (Number(item.protein) || 0),
        carbs: acc.carbs + (Number(item.carbs) || 0),
        fat: acc.fat + (Number(item.fat) || 0),
      }),
      { cal: 0, protein: 0, carbs: 0, fat: 0 },
    );

    const fallbackPackObj = {
      id: existingPackForCategory?.id || `local-${Date.now()}`,
      user_id: effectiveUserId || accountKey,
      pack_name: selectedCategory,
      items: mergedItems,
      total_cal: Math.round(totals.cal),
      total_protein: Math.round(totals.protein * 10) / 10,
      total_carbs: Math.round(totals.carbs * 10) / 10,
      total_fat: Math.round(totals.fat * 10) / 10,
      created_at: new Date().toISOString(),
    };

    try {
      if (effectiveUserId) {
        if (
          existingPackForCategory &&
          !String(existingPackForCategory.id).startsWith("local-")
        ) {
          const { data: updatedPack, error } = await supabase
            .from("user_favorite_meal_packs")
            .update({
              pack_name: selectedCategory,
              items: mergedItems,
              total_cal: fallbackPackObj.total_cal,
              total_protein: fallbackPackObj.total_protein,
              total_carbs: fallbackPackObj.total_carbs,
              total_fat: fallbackPackObj.total_fat,
            })
            .eq("id", existingPackForCategory.id)
            .eq("user_id", effectiveUserId)
            .select()
            .single();

          if (!error && updatedPack) {
            setFavoritePacks((prev) =>
              prev.map((p) => (p.id === updatedPack.id ? updatedPack : p)),
            );
            setActivePackCategory(selectedCategory);
            setPackItemsDraft([]);
            setShowPackModal(false);
            setLoggedPackNotice(
              `Menu berhasil ditambahkan ke paket "${selectedCategory}".`,
            );
            setIsSavingPack(false);
            return;
          }
        } else {
          const { data: insertedPack, error } = await supabase
            .from("user_favorite_meal_packs")
            .insert([
              {
                user_id: effectiveUserId,
                pack_name: selectedCategory,
                items: mergedItems,
                total_cal: fallbackPackObj.total_cal,
                total_protein: fallbackPackObj.total_protein,
                total_carbs: fallbackPackObj.total_carbs,
                total_fat: fallbackPackObj.total_fat,
              },
            ])
            .select()
            .single();

          if (!error && insertedPack) {
            setFavoritePacks((prev) => [
              insertedPack,
              ...prev.filter(
                (p) => normalizePackCategory(p.pack_name) !== selectedCategory,
              ),
            ]);
            setActivePackCategory(selectedCategory);
            setPackItemsDraft([]);
            setShowPackModal(false);
            setLoggedPackNotice(
              `Paket "${selectedCategory}" tersimpan. Klik "Catat ke Asupan" untuk memasukkan semua menu ke Jurnal Harian.`,
            );
            setIsSavingPack(false);
            return;
          }
        }
      }

      setFavoritePacks((prev) => [
        fallbackPackObj,
        ...prev.filter(
          (p) => normalizePackCategory(p.pack_name) !== selectedCategory,
        ),
      ]);
      setActivePackCategory(selectedCategory);
      setPackItemsDraft([]);
      setShowPackModal(false);
      setLoggedPackNotice(
        `Paket "${selectedCategory}" tersimpan. Klik "Catat ke Asupan" untuk memasukkan semua menu ke Jurnal Harian.`,
      );
    } catch (err) {
      console.error("Error simpan paket favorit:", err);
      setFavoritePacks((prev) => [
        fallbackPackObj,
        ...prev.filter(
          (p) => normalizePackCategory(p.pack_name) !== selectedCategory,
        ),
      ]);
      setActivePackCategory(selectedCategory);
      setPackItemsDraft([]);
      setShowPackModal(false);
    } finally {
      setIsSavingPack(false);
    }
  };

  const handleRemoveSingleItemFromCategoryPack = async (
    categoryName,
    itemIndexToRemove,
  ) => {
    const categoryPacks = favoritePacks.filter(
      (p) => normalizePackCategory(p.pack_name) === categoryName,
    );
    if (categoryPacks.length === 0) return;

    const combinedItems = categoryPacks.flatMap((p) =>
      Array.isArray(p.items) ? p.items : [],
    );
    const remainingItems = combinedItems.filter(
      (_, idx) => idx !== itemIndexToRemove,
    );

    const primaryPack = categoryPacks[0];

    if (remainingItems.length === 0) {
      setFavoritePacks((prev) =>
        prev.filter((p) => normalizePackCategory(p.pack_name) !== categoryName),
      );
      if (effectiveUserId) {
        for (const p of categoryPacks) {
          if (!String(p.id).startsWith("local-")) {
            await supabase
              .from("user_favorite_meal_packs")
              .delete()
              .eq("id", p.id)
              .eq("user_id", effectiveUserId);
          }
        }
      }
      return;
    }

    const totals = remainingItems.reduce(
      (acc, item) => ({
        cal: acc.cal + (Number(item.cal) || 0),
        protein: acc.protein + (Number(item.protein) || 0),
        carbs: acc.carbs + (Number(item.carbs) || 0),
        fat: acc.fat + (Number(item.fat) || 0),
      }),
      { cal: 0, protein: 0, carbs: 0, fat: 0 },
    );

    const updatedPrimary = {
      ...primaryPack,
      pack_name: categoryName,
      items: remainingItems,
      total_cal: Math.round(totals.cal),
      total_protein: Math.round(totals.protein * 10) / 10,
      total_carbs: Math.round(totals.carbs * 10) / 10,
      total_fat: Math.round(totals.fat * 10) / 10,
    };

    setFavoritePacks((prev) => [
      updatedPrimary,
      ...prev.filter(
        (p) => normalizePackCategory(p.pack_name) !== categoryName,
      ),
    ]);

    if (effectiveUserId && !String(primaryPack.id).startsWith("local-")) {
      await supabase
        .from("user_favorite_meal_packs")
        .update({
          items: remainingItems,
          total_cal: updatedPrimary.total_cal,
          total_protein: updatedPrimary.total_protein,
          total_carbs: updatedPrimary.total_carbs,
          total_fat: updatedPrimary.total_fat,
        })
        .eq("id", primaryPack.id)
        .eq("user_id", effectiveUserId);
    }
  };

  const handleLogCategoryPackOneClick = async (categoryName, itemsList) => {
    if (!isVip) {
      if (onRestrictedClick) onRestrictedClick();
      return;
    }
    if (!Array.isArray(itemsList) || itemsList.length === 0) return;

    setIsLoggingPackCategory(true);
    const currentDate = getTodayDateString();
    const timeString = new Date().toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
    });

    const rowsToInsert = itemsList.map((item) => {
      const label =
        item.unit === "porsi" && Number(item.qty) === 1
          ? item.name
          : `${item.name} (${item.qty} ${item.unit})`;
      return {
        user_id: effectiveUserId,
        log_date: currentDate,
        name: label,
        meal_time: categoryName,
        type: item.type || "makanan",
        cal: Math.round(Number(item.cal) || 0),
        protein: Number(item.protein) || 0,
        carbs: Number(item.carbs) || 0,
        fat: Number(item.fat) || 0,
        logged_time: timeString,
      };
    });

    let insertedLogs = rowsToInsert.map((r, idx) => ({
      id: Date.now() + idx,
      logDate: currentDate,
      name: r.name,
      mealTime: r.meal_time,
      type: r.type,
      cal: r.cal,
      protein: r.protein,
      carbs: r.carbs,
      fat: r.fat,
      time: timeString,
    }));

    if (effectiveUserId) {
      try {
        const { data, error } = await supabase
          .from("user_food_logs")
          .insert(rowsToInsert)
          .select();

        if (!error && Array.isArray(data)) {
          insertedLogs = data.map((row) => ({
            id: row.id,
            logDate: row.log_date || currentDate,
            name: row.name,
            mealTime: row.meal_time,
            type: row.type,
            cal: Number(row.cal) || 0,
            protein: Number(row.protein) || 0,
            carbs: Number(row.carbs) || 0,
            fat: Number(row.fat) || 0,
            time: row.logged_time || timeString,
          }));
        }
      } catch (err) {
        console.error("Gagal mencatat paket ke Supabase:", err);
      }
    }

    setAllHistoricalLogs((prev) => [...insertedLogs, ...prev]);
    if (setNutritionData) {
      setNutritionData((prev) => ({
        ...prev,
        foodLogs: [...insertedLogs, ...(prev?.foodLogs || [])],
      }));
    }

    window.dispatchEvent(new Event("gym_home_sync"));
    setIsLoggingPackCategory(false);
    setActiveRightTab("today");
    setLoggedPackNotice(
      `Paket "${categoryName}" (${insertedLogs.length} item) berhasil masuk semua ke Asupan makanan & minuman.`,
    );
  };

  // ==================== 4. STATE CATATAN MAKANAN (WAJIB PILIH DARI DATASET & TERKUNCI) ====================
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
  const [isSavingLog, setIsSavingLog] = useState(false);
  const [datasetError, setDatasetError] = useState("");
  const [sourceInfo, setSourceInfo] = useState("");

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

  // ==================== 5. STATE & HANDLER CHATBOT AI + INPUT MANUAL HASIL AI ====================
  const [chatMessages, setChatMessages] = useState([]);
  const [chatInput, setChatInput] = useState("");
  const [isChatLoading, setIsChatLoading] = useState(false);
  const [aiIntakeDraft, setAiIntakeDraft] = useState(null);
  const [aiDraftError, setAiDraftError] = useState("");
  const [isSavingAiIntake, setIsSavingAiIntake] = useState(false);
  const [aiIntakeNotice, setAiIntakeNotice] = useState("");
  const chatEndRef = useRef(null);

  // Form Input Manual dari Hasil AI (Wajib Nama, Kalori, Protein, Karbo, Lemak)
  const [showManualAiForm, setShowManualAiForm] = useState(false);
  const [manualAiName, setManualAiName] = useState("");
  const [manualAiType, setManualAiType] = useState("makanan");
  const [manualAiMealTime, setManualAiMealTime] = useState("Sarapan");
  const [manualAiCal, setManualAiCal] = useState("");
  const [manualAiProtein, setManualAiProtein] = useState("");
  const [manualAiCarbs, setManualAiCarbs] = useState("");
  const [manualAiFat, setManualAiFat] = useState("");
  const [manualAiError, setManualAiError] = useState("");
  const [isSavingManualAi, setIsSavingManualAi] = useState(false);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages, isChatLoading]);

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

      const { data, error } = await searchFoodsDataset(tokens, 50);

      if (active) {
        if (error) {
          setDbSearchError(`Error database: ${error.message}`);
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

  // Hitung otomatis & kunci nutrisi dari dataset
  useEffect(() => {
    if (!selectedFoodItem) {
      setLogCal(0);
      setLogProtein(0);
      setLogCarbs(0);
      setLogFat(0);
      return;
    }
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
      `Terpilih dari dataset: "${selectedFoodItem.name}" (basis 100g/ml)`,
    );
  }, [selectedFoodItem, portionQty, portionUnit, logType]);

  const handleSelectSuggestion = (item) => {
    setFoodName(item.name);
    setSelectedFoodItem(item);
    setIsDropdownOpen(false);
    setDatasetError("");
    setPortionQty(1);

    if (item.category && item.category.toUpperCase().includes("MINUMAN")) {
      setLogType("minuman");
      setPortionUnit("gelas");
    } else if (isPackagedFoodName(item.name)) {
      setLogType("makanan");
      setPortionUnit("bungkus");
    } else {
      setLogType("makanan");
      setPortionUnit("porsi");
    }
  };

  const handleLogTypeChange = (nextType) => {
    setLogType(nextType);
    const allowedUnits =
      nextType === "minuman" ? DRINK_UNIT_OPTIONS : FOOD_UNIT_OPTIONS;
    const isCurrentUnitAllowed = allowedUnits.some(
      (opt) => opt.value === portionUnit,
    );

    if (!isCurrentUnitAllowed) {
      if (nextType === "minuman") {
        setPortionUnit("gelas");
      } else {
        setPortionUnit(
          isPackagedFoodName(selectedFoodItem?.name || foodName)
            ? "bungkus"
            : "porsi",
        );
      }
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

  const remainingCalories = hasCalculated
    ? targetCalories - totalConsumed.cal
    : 0;

  // ==================== KIRIM PESAN KE CHATBOT N8N (KHUSUS VIP) ====================
  const sendMessageToAI = async (messageText) => {
    if (!isVip) {
      if (onRestrictedClick) onRestrictedClick();
      return;
    }
    if (!messageText.trim() || isChatLoading) return;

    const userText = messageText.trim();
    setChatInput("");
    setAiIntakeNotice("");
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
      enrichedInput = `${userText}\n\n[Konteks Nutrisi Pengguna Hari Ini - Target: ${targetCalories} kkal (Protein ${targetProteinGrams}g, Karbo ${targetCarbsGrams}g, Lemak ${targetFatGrams}g) | Terkonsumsi: ${totalConsumed.cal} kkal (Protein ${Math.round(totalConsumed.protein)}g, Karbo ${Math.round(totalConsumed.carbs)}g, Lemak ${Math.round(totalConsumed.fat)}g) | Sisa: ${remCal} kkal (Protein ${remPro}g, Karbo ${remCarb}g, Lemak ${remFat}g)]`;
    } else if (foodLogs.length > 0) {
      enrichedInput = `${userText}\n\n[Konteks Asupan Pengguna Hari Ini - Terkonsumsi: ${totalConsumed.cal} kkal (Protein ${Math.round(totalConsumed.protein)}g, Karbo ${Math.round(totalConsumed.carbs)}g, Lemak ${Math.round(totalConsumed.fat)}g); target harian belum dihitung]`;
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

  // ==================== BUKA KONFIRMASI DARI BALASAN AI -> MASUKKAN KE ASUPAN HARIAN ====================
  const handlePrepareAiToIntake = (aiReplyText) => {
    if (!isVip) return;
    setAiDraftError("");
    setAiIntakeNotice("");
    const extracted = extractNutritionItemsFromAiReply(aiReplyText);
    setAiIntakeDraft({
      mealTime: "Sarapan",
      items: extracted,
    });
  };

  const handleConfirmSaveAiIntake = async () => {
    if (!aiIntakeDraft || isSavingAiIntake) return;
    const chosenItems = aiIntakeDraft.items.filter((it) => it.selected);
    if (chosenItems.length === 0) return;

    const hasInvalidField = chosenItems.some(
      (it) =>
        !String(it.name || "").trim() ||
        String(it.cal).trim() === "" ||
        String(it.protein).trim() === "" ||
        String(it.carbs).trim() === "" ||
        String(it.fat).trim() === "" ||
        Number.isNaN(Number(it.cal)) ||
        Number.isNaN(Number(it.protein)) ||
        Number.isNaN(Number(it.carbs)) ||
        Number.isNaN(Number(it.fat)),
    );

    if (hasInvalidField) {
      setAiDraftError(
        "Wajib mengisi Nama Makanan serta angka Kalori, Protein, Karbohidrat, dan Lemak sebelum memasukkan ke asupan harian.",
      );
      return;
    }

    setAiDraftError("");
    setIsSavingAiIntake(true);
    const currentDate = getTodayDateString();
    const timeString = new Date().toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
    });

    const rowsToInsert = chosenItems.map((item) => ({
      user_id: effectiveUserId,
      log_date: currentDate,
      name: String(item.name).trim(),
      meal_time: aiIntakeDraft.mealTime,
      type: item.type || "makanan",
      cal: Math.round(Number(item.cal) || 0),
      protein: parseFloat(item.protein) || 0,
      carbs: parseFloat(item.carbs) || 0,
      fat: parseFloat(item.fat) || 0,
      logged_time: timeString,
    }));

    let savedItems = rowsToInsert.map((r, idx) => ({
      id: Date.now() + idx,
      logDate: currentDate,
      name: r.name,
      mealTime: r.meal_time,
      type: r.type,
      cal: r.cal,
      protein: r.protein,
      carbs: r.carbs,
      fat: r.fat,
      time: timeString,
    }));

    if (effectiveUserId) {
      try {
        const { data, error } = await supabase
          .from("user_food_logs")
          .insert(rowsToInsert)
          .select();

        if (!error && Array.isArray(data)) {
          savedItems = data.map((row) => ({
            id: row.id,
            logDate: row.log_date || currentDate,
            name: row.name,
            mealTime: row.meal_time,
            type: row.type,
            cal: Number(row.cal) || 0,
            protein: Number(row.protein) || 0,
            carbs: Number(row.carbs) || 0,
            fat: Number(row.fat) || 0,
            time: row.logged_time || timeString,
          }));
        }
      } catch (err) {
        console.error("Gagal menyimpan hasil AI ke Supabase:", err);
      }
    }

    setAllHistoricalLogs((prev) => [...savedItems, ...prev]);
    if (setNutritionData) {
      setNutritionData((prev) => ({
        ...prev,
        foodLogs: [...savedItems, ...(prev?.foodLogs || [])],
      }));
    }

    window.dispatchEvent(new Event("gym_home_sync"));
    setIsSavingAiIntake(false);
    setAiIntakeDraft(null);
    setActiveRightTab("today");
    setAiIntakeNotice(
      `${savedItems.length} menu dari AI berhasil masuk ke Asupan makanan & minuman (${aiIntakeDraft.mealTime}).`,
    );
  };

  // ==================== INPUT MANUAL DARI HASIL AI (WAJIB KALORI, PROTEIN, KARBO, LEMAK) ====================
  const handleSaveManualAiIntake = async (e) => {
    e.preventDefault();
    if (!isVip || isSavingManualAi) return;

    if (
      !manualAiName.trim() ||
      manualAiCal.trim() === "" ||
      manualAiProtein.trim() === "" ||
      manualAiCarbs.trim() === "" ||
      manualAiFat.trim() === "" ||
      Number.isNaN(Number(manualAiCal)) ||
      Number.isNaN(Number(manualAiProtein)) ||
      Number.isNaN(Number(manualAiCarbs)) ||
      Number.isNaN(Number(manualAiFat))
    ) {
      setManualAiError(
        "Wajib mengisi Nama Makanan/Minuman serta angka Kalori, Protein, Karbohidrat, dan Lemak yang didapat dari AI.",
      );
      return;
    }

    setManualAiError("");
    setIsSavingManualAi(true);

    const currentDate = getTodayDateString();
    const timeString = new Date().toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
    });

    const parsedCal = Math.round(Number(manualAiCal) || 0);
    const parsedProtein = parseFloat(manualAiProtein) || 0;
    const parsedCarbs = parseFloat(manualAiCarbs) || 0;
    const parsedFat = parseFloat(manualAiFat) || 0;

    let savedLog = {
      id: Date.now(),
      logDate: currentDate,
      name: manualAiName.trim(),
      mealTime: manualAiMealTime,
      type: manualAiType,
      cal: parsedCal,
      protein: parsedProtein,
      carbs: parsedCarbs,
      fat: parsedFat,
      time: timeString,
    };

    if (effectiveUserId) {
      try {
        const { data: insertedRow, error } = await supabase
          .from("user_food_logs")
          .insert([
            {
              user_id: effectiveUserId,
              log_date: currentDate,
              name: savedLog.name,
              meal_time: savedLog.mealTime,
              type: savedLog.type,
              cal: parsedCal,
              protein: parsedProtein,
              carbs: parsedCarbs,
              fat: parsedFat,
              logged_time: timeString,
            },
          ])
          .select()
          .single();

        if (!error && insertedRow) {
          savedLog = {
            ...savedLog,
            id: insertedRow.id,
          };
        }
      } catch (err) {
        console.error("Gagal menyimpan input manual AI ke Supabase:", err);
      }
    }

    setAllHistoricalLogs((prev) => [savedLog, ...prev]);
    if (setNutritionData) {
      setNutritionData((prev) => ({
        ...prev,
        foodLogs: [savedLog, ...(prev?.foodLogs || [])],
      }));
    }

    window.dispatchEvent(new Event("gym_home_sync"));
    setIsSavingManualAi(false);
    setManualAiName("");
    setManualAiCal("");
    setManualAiProtein("");
    setManualAiCarbs("");
    setManualAiFat("");
    setShowManualAiForm(false);
    setActiveRightTab("today");
    setAiIntakeNotice(
      `"${savedLog.name}" berhasil ditambahkan ke Asupan makanan & minuman (${savedLog.mealTime}).`,
    );
  };

  // ==================== HANDLER SUBMIT DATA TUBUH ====================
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

  // ==================== HANDLER RESET ====================
  const handleReset = async () => {
    setFormData(EMPTY_FORM);
    setFormError("");
    setCalculatedData(null);
    const currentDate = getTodayDateString();

    setAllHistoricalLogs((prev) =>
      prev.filter((item) => item.logDate !== currentDate),
    );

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
            .eq("log_date", currentDate),
        ]);
      } catch (err) {
        console.error("Gagal menghapus data nutrisi di Supabase:", err);
      }
    }
  };

  // ==================== HANDLER SIMPAN CATATAN MAKANAN (WAJIB DARI DATASET & TERKUNCI) ====================
  const handleAddLogSubmit = async (e) => {
    e.preventDefault();
    if (isSavingLog) return;

    if (!selectedFoodItem) {
      setDatasetError(
        "Silakan pilih makanan atau minuman yang tersedia dari daftar dataset terlebih dahulu.",
      );
      setIsDropdownOpen(true);
      return;
    }

    const currentDate = getTodayDateString();
    const timeString = new Date().toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
    });

    // Hitung ulang langsung dari dataset agar 100% terkunci sesuai dataset
    const lockedNutrition = computeNutritionFromBase100(
      selectedFoodItem,
      portionQty,
      portionUnit,
      logType,
    );

    const safeQty = Math.max(0.1, parseFloat(portionQty) || 1);
    const displayName =
      portionUnit === "porsi" && safeQty === 1
        ? selectedFoodItem.name.trim()
        : `${selectedFoodItem.name.trim()} (${safeQty} ${portionUnit})`;

    let savedLog = {
      id: Date.now(),
      logDate: currentDate,
      name: displayName,
      mealTime,
      type: logType,
      cal: lockedNutrition.cal,
      protein: lockedNutrition.protein,
      carbs: lockedNutrition.carbs,
      fat: lockedNutrition.fat,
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
              log_date: currentDate,
              name: displayName,
              meal_time: mealTime,
              type: logType,
              cal: lockedNutrition.cal,
              protein: lockedNutrition.protein,
              carbs: lockedNutrition.carbs,
              fat: lockedNutrition.fat,
              logged_time: timeString,
            },
          ])
          .select()
          .single();

        if (!error && insertedRow) {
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

    setAllHistoricalLogs((prev) => [savedLog, ...prev]);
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
    setAllHistoricalLogs((prev) => prev.filter((item) => item.id !== id));
    if (setNutritionData) {
      setNutritionData((prev) => ({
        ...prev,
        foodLogs: (prev?.foodLogs || []).filter((item) => item.id !== id),
      }));
    }

    window.dispatchEvent(new Event("gym_home_sync"));

    if (effectiveUserId) {
      try {
        await supabase
          .from("user_food_logs")
          .delete()
          .eq("id", id)
          .eq("user_id", effectiveUserId);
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
    setDatasetError("");
    setSourceInfo("");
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

  // ==================== KELOMPOK ITEM PAKET FAVORIT PER KATEGORI ====================
  const activeCategoryItems = favoritePacks
    .filter((p) => normalizePackCategory(p.pack_name) === activePackCategory)
    .flatMap((p) => (Array.isArray(p.items) ? p.items : []));

  const activeCategoryTotals = activeCategoryItems.reduce(
    (acc, item) => ({
      cal: acc.cal + (Number(item.cal) || 0),
      protein: acc.protein + (Number(item.protein) || 0),
      carbs: acc.carbs + (Number(item.carbs) || 0),
      fat: acc.fat + (Number(item.fat) || 0),
    }),
    { cal: 0, protein: 0, carbs: 0, fat: 0 },
  );

  // ==================== KALKULASI DATA GRAFIK & RIWAYAT PERMANEN (VIP) ====================
  const groupedByDateMap = allHistoricalLogs.reduce((acc, item) => {
    const d = item.logDate || todayStr;
    if (!acc[d]) {
      acc[d] = {
        date: d,
        totalCal: 0,
        totalProtein: 0,
        totalCarbs: 0,
        totalFat: 0,
        items: [],
      };
    }
    acc[d].totalCal += Number(item.cal) || 0;
    acc[d].totalProtein += Number(item.protein) || 0;
    acc[d].totalCarbs += Number(item.carbs) || 0;
    acc[d].totalFat += Number(item.fat) || 0;
    acc[d].items.push(item);
    return acc;
  }, {});

  const allSortedDatesDesc = Object.keys(groupedByDateMap).sort((a, b) =>
    b.localeCompare(a),
  );

  const sevenDaysChartSeries = Array.from({ length: 7 }, (_, idx) => {
    const dateKey = getPastDateString(6 - idx);
    return {
      date: dateKey,
      dayLabel: formatDayNameOnly(dateKey),
      totalCal: groupedByDateMap[dateKey]?.totalCal || 0,
    };
  });

  const maxSevenDayCalories = Math.max(
    targetCalories || 2000,
    ...sevenDaysChartSeries.map((d) => d.totalCal),
    1,
  );

  const trimmedRincianSearch = rincianSearchQuery.trim().toLowerCase();
  const filteredRincianDatesDesc = allSortedDatesDesc.filter((dateKey) => {
    if (!trimmedRincianSearch) return true;
    const dayGroup = groupedByDateMap[dateKey];
    const fullDateStr = formatFullDayDateYear(dateKey).toLowerCase();
    const readableStr = formatReadableDate(dateKey).toLowerCase();
    const matchesDate =
      fullDateStr.includes(trimmedRincianSearch) ||
      readableStr.includes(trimmedRincianSearch) ||
      dateKey.includes(trimmedRincianSearch);
    const matchesFood = dayGroup.items.some(
      (entry) =>
        (entry.name || "").toLowerCase().includes(trimmedRincianSearch) ||
        (entry.mealTime || "").toLowerCase().includes(trimmedRincianSearch),
    );
    return matchesDate || matchesFood;
  });

  const rincianChartSeries = [...filteredRincianDatesDesc]
    .reverse()
    .map((dateKey) => ({
      date: dateKey,
      fullDateLabel: formatFullDayDateYear(dateKey),
      totalCal: groupedByDateMap[dateKey]?.totalCal || 0,
    }));

  const maxRincianCalories = Math.max(
    targetCalories || 2000,
    ...rincianChartSeries.map((d) => d.totalCal),
    1,
  );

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
          {isSyncingCloud && (
            <span className="text-[11px] font-semibold text-stone-400 px-2">
              Menyinkronkan...
            </span>
          )}
          {(hasCalculated || foodLogs.length > 0) && (
            <button
              type="button"
              onClick={handleReset}
              className="bg-white hover:bg-stone-100 border border-stone-200/80 text-stone-600 px-3.5 py-2 rounded-full text-xs font-bold shadow-2xs transition-all cursor-pointer"
            >
              Reset
            </button>
          )}
          <div className="bg-white border border-stone-200/80 text-stone-700 px-4 py-2 rounded-full text-xs font-bold shadow-2xs">
            {new Date().toLocaleDateString("id-ID", {
              weekday: "long",
              day: "numeric",
              month: "long",
            })}
          </div>
        </div>
      </div>

      {/* MAIN GRID */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* ==================== KOLOM KIRI (PROFIL & PAKET FAVORIT / VIP) ==================== */}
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
                    placeholder="-"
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
                    placeholder="-"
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
                  placeholder="-"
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
                className="w-full bg-[#0e4d35] hover:bg-[#093625] text-white font-bold text-xs py-3.5 rounded-2xl shadow-sm transition-all cursor-pointer mt-2 disabled:opacity-60"
              >
                {isSavingProfile ? "Menyimpan..." : "Hitung kebutuhan saya"}
              </button>
            </form>
          </div>

          {/* KARTU VIP (JIKA FREE) ATAU PAKET MENU FAVORIT 1-KLIK TERPISAH PER WAKTU MAKAN (JIKA VIP) */}
          {!isVip ? (
            <div className="bg-[#0e382b] text-white rounded-3xl p-6 sm:p-7 border border-emerald-950 shadow-md space-y-4">
              <span className="text-[10px] font-bold text-emerald-300/80 uppercase tracking-widest block">
                GYM. VIP
              </span>

              <h3 className="text-2xl font-serif font-bold text-white leading-snug">
                Riwayat permanen, paket 1-klik, dan asisten AI.
              </h3>

              <p className="text-xs text-stone-300 leading-relaxed">
                Buka grafik tren nutrisi 7 hari serta riwayat lengkap tanpa
                batas waktu, simpan paket menu favorit 1-klik, dan gunakan
                konsultasi serta pencatatan nutrisi AI.
              </p>

              <button
                type="button"
                onClick={() => {
                  if (onRestrictedClick) onRestrictedClick();
                }}
                className="w-full bg-[#D4AF37] hover:bg-[#c29f30] text-stone-950 font-bold text-xs py-3.5 rounded-2xl shadow-sm transition-all cursor-pointer"
              >
                Upgrade ke VIP
              </button>
            </div>
          ) : (
            <div className="bg-white rounded-3xl p-6 border border-stone-200/80 shadow-xs space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
                    FITUR VIP
                  </span>
                  <h3 className="text-lg font-serif font-bold text-stone-900 mt-0.5">
                    Paket Menu Favorit (1-Klik)
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPackFeedback("");
                    setPackNameInput(activePackCategory);
                    setPackSearchQuery("");
                    setPackSearchResults([]);
                    setShowPackModal(true);
                  }}
                  className="bg-[#E3F1EA] hover:bg-[#0e4d35] text-[#0e4d35] hover:text-white font-bold text-xs px-3.5 py-2 rounded-full transition-all cursor-pointer shrink-0"
                >
                  + Buat Paket
                </button>
              </div>

              <p className="text-xs text-stone-500 leading-relaxed">
                Pilih kategori waktu makan di bawah untuk melihat paket
                favoritmu dan masukkan semuanya ke Jurnal Harian dalam sekali
                klik.
              </p>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 bg-[#F4F2EC] p-1.5 rounded-2xl">
                {MEAL_TIME_OPTIONS.map((opt) => {
                  const countInCat = favoritePacks
                    .filter(
                      (p) => normalizePackCategory(p.pack_name) === opt.value,
                    )
                    .reduce(
                      (sum, p) =>
                        sum + (Array.isArray(p.items) ? p.items.length : 0),
                      0,
                    );
                  const isActiveCat = activePackCategory === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setActivePackCategory(opt.value)}
                      className={`py-2 px-2 rounded-xl text-[11px] font-bold transition-all cursor-pointer text-center ${
                        isActiveCat
                          ? "bg-[#0e4d35] text-white shadow-2xs"
                          : "text-stone-600 hover:text-stone-900"
                      }`}
                    >
                      {opt.label}
                      {countInCat > 0 ? ` (${countInCat})` : ""}
                    </button>
                  );
                })}
              </div>

              {loggedPackNotice && (
                <div className="bg-[#E3F1EA] border border-emerald-200 text-[#0e4d35] rounded-2xl px-3.5 py-2.5 text-[11px] font-semibold flex items-center justify-between gap-2">
                  <span>{loggedPackNotice}</span>
                  <button
                    type="button"
                    onClick={() => setLoggedPackNotice("")}
                    className="text-[10px] font-bold underline shrink-0 cursor-pointer"
                  >
                    Tutup
                  </button>
                </div>
              )}

              {activeCategoryItems.length === 0 ? (
                <div className="p-4 bg-[#F4F2EC] rounded-2xl text-center space-y-2">
                  <p className="text-xs text-stone-500 font-medium">
                    Belum ada menu di paket{" "}
                    <strong className="text-stone-800">
                      {activePackCategory}
                    </strong>
                    .
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setPackFeedback("");
                      setPackNameInput(activePackCategory);
                      setPackSearchQuery("");
                      setPackSearchResults([]);
                      setShowPackModal(true);
                    }}
                    className="text-[11px] font-bold text-[#0e4d35] underline cursor-pointer"
                  >
                    + Tambah menu ke paket {activePackCategory}
                  </button>
                </div>
              ) : (
                <div className="bg-[#F4F2EC] p-4 rounded-2xl space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-wider">
                      PAKET {activePackCategory.toUpperCase()} (
                      {activeCategoryItems.length} ITEM)
                    </span>
                    <span className="text-[11px] font-bold text-stone-800">
                      Total: {Math.round(activeCategoryTotals.cal)} kkal
                    </span>
                  </div>

                  <div className="space-y-2">
                    {activeCategoryItems.map((item, idx) => (
                      <div
                        key={`${item.name}-${idx}`}
                        className="bg-white px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-2 border border-stone-200/60"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-stone-900 truncate">
                            {item.name} ({item.qty} {item.unit})
                          </p>
                          <p className="text-[10px] text-stone-500">
                            {item.cal} kkal | P {item.protein}g | K {item.carbs}
                            g | L {item.fat}g
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            handleRemoveSingleItemFromCategoryPack(
                              activePackCategory,
                              idx,
                            )
                          }
                          className="text-[10px] font-bold text-stone-400 hover:text-stone-700 shrink-0 cursor-pointer"
                        >
                          Hapus
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="pt-1 border-t border-stone-200/80 flex items-center justify-between gap-2 text-[10px] font-semibold text-stone-600">
                    <span>
                      P {Math.round(activeCategoryTotals.protein * 10) / 10}g |
                      K {Math.round(activeCategoryTotals.carbs * 10) / 10}g | L{" "}
                      {Math.round(activeCategoryTotals.fat * 10) / 10}g
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled={isLoggingPackCategory}
                    onClick={() =>
                      handleLogCategoryPackOneClick(
                        activePackCategory,
                        activeCategoryItems,
                      )
                    }
                    className="w-full bg-[#0e4d35] hover:bg-[#093625] text-white text-xs font-bold py-3 rounded-2xl shadow-2xs cursor-pointer transition-all disabled:opacity-50"
                  >
                    {isLoggingPackCategory
                      ? "Memasukkan semua menu..."
                      : `Catat ke Asupan (${activePackCategory})`}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* ==================== KOLOM KANAN (HASIL, JURNAL, RIWAYAT PERMANEN & AI) ==================== */}
        <div className="lg:col-span-7 space-y-5">
          {/* BANNER UTAMA TARGET KALORI */}
          <div className="bg-[#E3F1EA] rounded-3xl p-6 sm:p-7 border border-emerald-200/70 flex flex-col sm:flex-row items-center justify-between gap-6 shadow-xs">
            <div className="space-y-3 text-center sm:text-left">
              <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
                TARGET KALORI REKOMENDASI
              </span>

              <div className="flex items-baseline justify-center sm:justify-start space-x-2">
                <h2 className="text-4xl sm:text-5xl font-serif font-bold text-stone-900 tracking-tight">
                  {hasCalculated ? targetCalories.toLocaleString("id-ID") : "-"}
                </h2>
                <span className="text-xs font-semibold text-stone-600">
                  kkal per hari
                </span>
              </div>

              <p className="text-xs text-stone-600 font-medium max-w-sm leading-relaxed">
                {getGoalDescription()}
              </p>

              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
                <span className="bg-white/90 border border-emerald-200/80 text-stone-700 text-[11px] font-semibold px-3.5 py-1 rounded-full">
                  BMR{" "}
                  <strong className="font-bold text-stone-900">
                    {hasCalculated ? bmr.toLocaleString("id-ID") : "-"}
                  </strong>
                </span>
                <span className="bg-white/90 border border-emerald-200/80 text-stone-700 text-[11px] font-semibold px-3.5 py-1 rounded-full">
                  TDEE{" "}
                  <strong className="font-bold text-stone-900">
                    {hasCalculated ? tdee.toLocaleString("id-ID") : "-"}
                  </strong>
                </span>
                {hasCalculated && (
                  <span
                    className={`border text-[11px] font-semibold px-3.5 py-1 rounded-full ${
                      remainingCalories >= 0
                        ? "bg-white/90 border-emerald-200/80 text-[#0e4d35]"
                        : "bg-amber-50 border-amber-200 text-amber-800"
                    }`}
                  >
                    {remainingCalories >= 0 ? "Sisa " : "Surplus "}
                    <strong className="font-bold">
                      {Math.abs(remainingCalories).toLocaleString("id-ID")} kkal
                    </strong>
                  </span>
                )}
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
                    : "- kkal"}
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
                  {hasCalculated ? `${targetProteinGrams} g` : "- g"}
                </span>
              </div>
              <div className="flex items-baseline space-x-1">
                <span className="text-2xl font-serif font-bold text-stone-900">
                  {Math.round(totalConsumed.protein)}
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
                  {hasCalculated ? `${targetCarbsGrams} g` : "- g"}
                </span>
              </div>
              <div className="flex items-baseline space-x-1">
                <span className="text-2xl font-serif font-bold text-stone-900">
                  {Math.round(totalConsumed.carbs)}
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
                  {hasCalculated ? `${targetFatGrams} g` : "- g"}
                </span>
              </div>
              <div className="flex items-baseline space-x-1">
                <span className="text-2xl font-serif font-bold text-stone-900">
                  {Math.round(totalConsumed.fat)}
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

          {/* ==================== JURNAL HARIAN & RIWAYAT PERMANEN (VIP) ==================== */}
          <div className="bg-white p-6 rounded-3xl border border-stone-200/80 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="bg-[#F4F2EC] p-1 rounded-full inline-flex self-start">
                <button
                  type="button"
                  onClick={() => setActiveRightTab("today")}
                  className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                    activeRightTab === "today"
                      ? "bg-[#0e4d35] text-white"
                      : "text-stone-600 hover:text-stone-900"
                  }`}
                >
                  Jurnal Hari Ini
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!isVip) {
                      if (onRestrictedClick) onRestrictedClick();
                      return;
                    }
                    setActiveRightTab("history");
                  }}
                  className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    activeRightTab === "history"
                      ? "bg-[#0e4d35] text-white"
                      : "text-stone-600 hover:text-stone-900"
                  }`}
                >
                  <span>Riwayat &amp; Tren</span>
                  {!isVip && (
                    <span className="bg-[#D4AF37] text-stone-950 text-[9px] font-extrabold px-1.5 py-0.5 rounded-full uppercase">
                      VIP
                    </span>
                  )}
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  resetLogForm();
                  setShowLogModal(true);
                }}
                className="bg-[#0e4d35] hover:bg-[#093625] text-white font-bold text-xs px-4 py-2.5 rounded-full shadow-2xs transition-all cursor-pointer self-start sm:self-auto"
              >
                + Catat Asupan
              </button>
            </div>

            {activeRightTab === "today" ? (
              <div className="space-y-3">
                <div>
                  <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                    JURNAL HARIAN
                  </span>
                  <h3 className="text-xl font-serif font-bold text-stone-900 mt-0.5">
                    Asupan makanan &amp; minuman
                  </h3>
                </div>

                <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                  {foodLogs.length === 0 ? (
                    <div className="p-6 text-center bg-[#F4F2EC] rounded-2xl">
                      <p className="text-xs text-stone-500 font-medium">
                        Belum ada asupan makanan atau minuman yang dicatat hari
                        ini.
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
                            {item.time} | P {item.protein}g | K {item.carbs}g |
                            L {item.fat}g
                          </p>
                        </div>

                        <div className="flex items-center space-x-3 shrink-0">
                          <span className="font-bold text-[#0e4d35] text-xs sm:text-sm">
                            {item.cal} kkal
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDeleteLog(item.id)}
                            className="text-stone-400 hover:text-stone-700 font-bold text-[11px] cursor-pointer transition-colors"
                          >
                            Hapus
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            ) : (
              /* TAB RIWAYAT & TREN PERMANEN (7 HARI + TOMBOL RINCIAN MODAL BESAR) */
              <div className="space-y-5 pt-1">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
                      RIWAYAT NUTRISI PERMANEN (VIP)
                    </span>
                    <h3 className="text-xl font-serif font-bold text-stone-900 mt-0.5">
                      Grafik tren &amp; seluruh catatan tanggal
                    </h3>
                  </div>

                  <div className="flex items-center gap-2 self-start">
                    <span className="bg-[#0e4d35] text-white px-3.5 py-1.5 rounded-full text-[11px] font-bold">
                      7 Hari
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setRincianSearchQuery("");
                        setShowRincianModal(true);
                      }}
                      className="px-3.5 py-1.5 rounded-full text-[11px] font-bold border bg-white border-[#0e4d35] text-[#0e4d35] hover:bg-[#E3F1EA] transition-all cursor-pointer"
                    >
                      Rincian
                    </button>
                  </div>
                </div>

                {/* GRAFIK 7 HARI (NAMA HARI SAJA) */}
                <div className="bg-[#F4F2EC] p-4 rounded-2xl space-y-3">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold text-stone-700">
                      Grafik Konsumsi Kalori Harian (7 Hari)
                    </span>
                    {hasCalculated && (
                      <span className="text-stone-500">
                        Target:{" "}
                        <strong className="text-[#0e4d35]">
                          {targetCalories.toLocaleString("id-ID")} kkal
                        </strong>
                      </span>
                    )}
                  </div>

                  <div className="h-44 flex items-end justify-between gap-2 pt-4 overflow-x-auto">
                    {sevenDaysChartSeries.map((dayObj) => {
                      const heightPct =
                        dayObj.totalCal > 0
                          ? Math.max(
                              10,
                              Math.min(
                                100,
                                Math.round(
                                  (dayObj.totalCal / maxSevenDayCalories) * 100,
                                ),
                              ),
                            )
                          : 0;
                      const isOver =
                        hasCalculated &&
                        targetCalories > 0 &&
                        dayObj.totalCal > targetCalories * 1.15;

                      return (
                        <div
                          key={dayObj.date}
                          className="flex-1 min-w-[46px] flex flex-col items-center gap-1.5"
                        >
                          <span className="text-[9px] font-bold text-stone-600">
                            {dayObj.totalCal > 0 ? dayObj.totalCal : "0"}
                          </span>
                          <div className="w-7 sm:w-8 h-24 bg-white rounded-xl flex items-end overflow-hidden p-0.5 border border-stone-200/60">
                            {heightPct > 0 && (
                              <div
                                className={`w-full rounded-lg transition-all duration-500 ${
                                  isOver ? "bg-[#D4AF37]" : "bg-[#0e4d35]"
                                }`}
                                style={{ height: `${heightPct}%` }}
                              />
                            )}
                          </div>
                          <span className="text-[10px] font-semibold text-stone-600">
                            {dayObj.dayLabel}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* ==================== KONSULTASI AI (CHATBOT + MASUKKAN KE ASUPAN + INPUT MANUAL HASIL AI) ==================== */}
          <div className="bg-white p-6 rounded-3xl border border-stone-200/80 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-2xl bg-[#E3F1EA] text-[#0e4d35] flex items-center justify-center text-xs font-extrabold shrink-0">
                  AI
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

              {!isVip ? (
                <span className="bg-[#D4AF37] text-stone-950 text-[10px] font-extrabold px-3 py-1 rounded-full uppercase">
                  Khusus VIP
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setManualAiError("");
                    setShowManualAiForm((prev) => !prev);
                  }}
                  className={`px-3.5 py-2 rounded-full text-xs font-bold transition-all cursor-pointer shrink-0 ${
                    showManualAiForm
                      ? "bg-stone-200 text-stone-700"
                      : "bg-[#E3F1EA] hover:bg-[#0e4d35] text-[#0e4d35] hover:text-white"
                  }`}
                >
                  {showManualAiForm
                    ? "Tutup Input Manual"
                    : "+ Input Manual Hasil AI"}
                </button>
              )}
            </div>

            {!isVip ? (
              <div className="bg-[#F4F2EC] rounded-2xl p-5 space-y-3">
                <p className="text-xs text-stone-600 leading-relaxed font-medium">
                  Fitur Konsultasi AI Nutrisi dan pencatatan hasil nutrisi dari
                  AI ke asupan harian tersedia khusus untuk member VIP.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    if (onRestrictedClick) onRestrictedClick();
                  }}
                  className="bg-[#0e4d35] hover:bg-[#093625] text-white font-bold text-xs px-4 py-2.5 rounded-full cursor-pointer transition-all"
                >
                  Upgrade ke VIP untuk Akses AI
                </button>
              </div>
            ) : (
              <>
                {aiIntakeNotice && (
                  <div className="bg-[#E3F1EA] border border-emerald-200 text-[#0e4d35] rounded-2xl px-3.5 py-2.5 text-[11px] font-semibold flex items-center justify-between gap-2">
                    <span>{aiIntakeNotice}</span>
                    <button
                      type="button"
                      onClick={() => setAiIntakeNotice("")}
                      className="text-[10px] font-bold underline shrink-0 cursor-pointer"
                    >
                      Tutup
                    </button>
                  </div>
                )}

                {/* FORM INPUT MANUAL DARI HASIL AI (WAJIB NAMA, KALORI, PROTEIN, KARBO, LEMAK) */}
                {showManualAiForm && (
                  <form
                    onSubmit={handleSaveManualAiIntake}
                    className="bg-[#F4F2EC] border border-emerald-200/80 rounded-2xl p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-wider">
                        CATAT MANUAL DARI HASIL AI KE ASUPAN HARIAN
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="text-[10px] font-bold text-stone-500 uppercase tracking-wider block mb-1">
                          NAMA MAKANAN / MINUMAN *
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="Contoh: Nasi Padang Ayam Pop"
                          value={manualAiName}
                          onChange={(e) => setManualAiName(e.target.value)}
                          className="w-full bg-white border border-stone-200/80 focus:border-[#0e4d35] rounded-xl px-3.5 py-2 text-xs font-bold text-stone-900 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="text-[10px] font-bold text-stone-500 uppercase tracking-wider block mb-1">
                          WAKTU MAKAN *
                        </label>
                        <CustomSelect
                          value={manualAiMealTime}
                          onChange={setManualAiMealTime}
                          options={MEAL_TIME_OPTIONS}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 bg-white p-1 rounded-xl border border-stone-200/60">
                      <button
                        type="button"
                        onClick={() => setManualAiType("makanan")}
                        className={`py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                          manualAiType === "makanan"
                            ? "bg-[#0e4d35] text-white"
                            : "text-stone-600"
                        }`}
                      >
                        Makanan
                      </button>
                      <button
                        type="button"
                        onClick={() => setManualAiType("minuman")}
                        className={`py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                          manualAiType === "minuman"
                            ? "bg-[#0e4d35] text-white"
                            : "text-stone-600"
                        }`}
                      >
                        Minuman
                      </button>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <div className="bg-white p-2.5 rounded-xl border border-stone-200/70">
                        <label className="text-[9px] font-bold text-stone-500 uppercase block mb-1">
                          KALORI (KKAL) *
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          required
                          placeholder="0"
                          value={manualAiCal}
                          onChange={(e) => setManualAiCal(e.target.value)}
                          className="w-full text-xs font-bold text-[#0e4d35] bg-transparent focus:outline-none"
                        />
                      </div>

                      <div className="bg-white p-2.5 rounded-xl border border-stone-200/70">
                        <label className="text-[9px] font-bold text-stone-500 uppercase block mb-1">
                          PROTEIN (G) *
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          required
                          placeholder="0"
                          value={manualAiProtein}
                          onChange={(e) => setManualAiProtein(e.target.value)}
                          className="w-full text-xs font-bold text-stone-900 bg-transparent focus:outline-none"
                        />
                      </div>

                      <div className="bg-white p-2.5 rounded-xl border border-stone-200/70">
                        <label className="text-[9px] font-bold text-stone-500 uppercase block mb-1">
                          KARBO (G) *
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          required
                          placeholder="0"
                          value={manualAiCarbs}
                          onChange={(e) => setManualAiCarbs(e.target.value)}
                          className="w-full text-xs font-bold text-stone-900 bg-transparent focus:outline-none"
                        />
                      </div>

                      <div className="bg-white p-2.5 rounded-xl border border-stone-200/70">
                        <label className="text-[9px] font-bold text-stone-500 uppercase block mb-1">
                          LEMAK (G) *
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          required
                          placeholder="0"
                          value={manualAiFat}
                          onChange={(e) => setManualAiFat(e.target.value)}
                          className="w-full text-xs font-bold text-stone-900 bg-transparent focus:outline-none"
                        />
                      </div>
                    </div>

                    {manualAiError && (
                      <p className="text-[11px] text-amber-800 font-medium">
                        {manualAiError}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={isSavingManualAi}
                      className="w-full bg-[#0e4d35] hover:bg-[#093625] text-white font-bold text-xs py-2.5 rounded-xl transition-all cursor-pointer disabled:opacity-50"
                    >
                      {isSavingManualAi
                        ? "Menyimpan..."
                        : `Masukkan ke Asupan Harian (${manualAiMealTime})`}
                    </button>
                  </form>
                )}

                {/* AREA PERCAKAPAN AI */}
                {(chatMessages.length > 0 ||
                  isChatLoading ||
                  aiIntakeDraft) && (
                  <div className="bg-[#F4F2EC] rounded-2xl p-4 space-y-4">
                    {(chatMessages.length > 0 || isChatLoading) && (
                      <div className="max-h-72 overflow-y-auto space-y-3 pr-1 text-xs">
                        {chatMessages.map((msg, index) => (
                          <div
                            key={index}
                            className={`flex ${
                              msg.sender === "user"
                                ? "justify-end"
                                : "justify-start"
                            }`}
                          >
                            <div
                              className={`max-w-[88%] p-3.5 rounded-2xl space-y-2.5 ${
                                msg.sender === "user"
                                  ? "bg-[#0e4d35] text-white font-medium"
                                  : "bg-white text-stone-800 shadow-2xs"
                              }`}
                            >
                              <FormatChatMessage text={msg.text} />

                              {msg.sender === "ai" &&
                                !msg.text.startsWith("Maaf,") && (
                                  <div className="pt-2 border-t border-stone-100 flex items-center justify-end">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handlePrepareAiToIntake(msg.text)
                                      }
                                      className="bg-[#E3F1EA] hover:bg-[#0e4d35] text-[#0e4d35] hover:text-white text-[11px] font-bold px-3 py-1.5 rounded-full transition-colors cursor-pointer"
                                    >
                                      + Masukkan ke Asupan Harian
                                    </button>
                                  </div>
                                )}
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
                    )}

                    {/* KARTU KONFIRMASI MEMASUKKAN HASIL AI KE ASUPAN HARIAN */}
                    {aiIntakeDraft && (
                      <div className="bg-white border border-emerald-200 rounded-2xl p-4 space-y-3 shadow-xs">
                        <div className="flex items-center justify-between gap-2 border-b border-stone-100 pb-2">
                          <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-wider">
                            KONFIRMASI MASUKKAN HASIL AI KE ASUPAN HARIAN
                          </span>
                          <button
                            type="button"
                            onClick={() => setAiIntakeDraft(null)}
                            className="text-[10px] font-bold text-stone-400 hover:text-stone-700 cursor-pointer"
                          >
                            Batal
                          </button>
                        </div>

                        <div>
                          <label className="text-[10px] font-bold text-stone-500 uppercase tracking-wider block mb-1">
                            WAKTU MAKAN
                          </label>
                          <CustomSelect
                            value={aiIntakeDraft.mealTime}
                            onChange={(val) =>
                              setAiIntakeDraft((prev) => ({
                                ...prev,
                                mealTime: val,
                              }))
                            }
                            options={MEAL_TIME_OPTIONS}
                          />
                        </div>

                        <div className="space-y-2.5 max-h-60 overflow-y-auto">
                          {aiIntakeDraft.items.map((item) => (
                            <div
                              key={item.tempId}
                              className="p-3 rounded-xl border border-[#0e4d35]/30 bg-[#E3F1EA]/40 space-y-2"
                            >
                              <div className="flex items-center gap-2">
                                <input
                                  type="checkbox"
                                  checked={item.selected}
                                  onChange={(e) =>
                                    setAiIntakeDraft((prev) => ({
                                      ...prev,
                                      items: prev.items.map((it) =>
                                        it.tempId === item.tempId
                                          ? {
                                              ...it,
                                              selected: e.target.checked,
                                            }
                                          : it,
                                      ),
                                    }))
                                  }
                                  className="accent-[#0e4d35] cursor-pointer"
                                />
                                <input
                                  type="text"
                                  placeholder="Nama makanan / minuman *"
                                  value={item.name}
                                  onChange={(e) =>
                                    setAiIntakeDraft((prev) => ({
                                      ...prev,
                                      items: prev.items.map((it) =>
                                        it.tempId === item.tempId
                                          ? { ...it, name: e.target.value }
                                          : it,
                                      ),
                                    }))
                                  }
                                  className="flex-1 bg-white rounded-lg px-2.5 py-1.5 text-xs font-bold text-stone-900 border border-stone-200/70 focus:border-[#0e4d35] focus:outline-none"
                                />
                              </div>

                              <div className="grid grid-cols-4 gap-1.5 text-center">
                                <div className="bg-white p-1.5 rounded-lg border border-stone-200/70">
                                  <span className="text-[8px] font-bold text-stone-500 block">
                                    KKAL *
                                  </span>
                                  <input
                                    type="number"
                                    min="0"
                                    step="any"
                                    placeholder="0"
                                    value={item.cal}
                                    onChange={(e) =>
                                      setAiIntakeDraft((prev) => ({
                                        ...prev,
                                        items: prev.items.map((it) =>
                                          it.tempId === item.tempId
                                            ? { ...it, cal: e.target.value }
                                            : it,
                                        ),
                                      }))
                                    }
                                    className="w-full text-center text-[11px] font-bold text-[#0e4d35] bg-transparent focus:outline-none"
                                  />
                                </div>
                                <div className="bg-white p-1.5 rounded-lg border border-stone-200/70">
                                  <span className="text-[8px] font-bold text-stone-500 block">
                                    PROT (G) *
                                  </span>
                                  <input
                                    type="number"
                                    min="0"
                                    step="any"
                                    placeholder="0"
                                    value={item.protein}
                                    onChange={(e) =>
                                      setAiIntakeDraft((prev) => ({
                                        ...prev,
                                        items: prev.items.map((it) =>
                                          it.tempId === item.tempId
                                            ? {
                                                ...it,
                                                protein: e.target.value,
                                              }
                                            : it,
                                        ),
                                      }))
                                    }
                                    className="w-full text-center text-[11px] font-bold text-stone-800 bg-transparent focus:outline-none"
                                  />
                                </div>
                                <div className="bg-white p-1.5 rounded-lg border border-stone-200/70">
                                  <span className="text-[8px] font-bold text-stone-500 block">
                                    KARBO (G) *
                                  </span>
                                  <input
                                    type="number"
                                    min="0"
                                    step="any"
                                    placeholder="0"
                                    value={item.carbs}
                                    onChange={(e) =>
                                      setAiIntakeDraft((prev) => ({
                                        ...prev,
                                        items: prev.items.map((it) =>
                                          it.tempId === item.tempId
                                            ? { ...it, carbs: e.target.value }
                                            : it,
                                        ),
                                      }))
                                    }
                                    className="w-full text-center text-[11px] font-bold text-stone-800 bg-transparent focus:outline-none"
                                  />
                                </div>
                                <div className="bg-white p-1.5 rounded-lg border border-stone-200/70">
                                  <span className="text-[8px] font-bold text-stone-500 block">
                                    LEMAK (G) *
                                  </span>
                                  <input
                                    type="number"
                                    min="0"
                                    step="any"
                                    placeholder="0"
                                    value={item.fat}
                                    onChange={(e) =>
                                      setAiIntakeDraft((prev) => ({
                                        ...prev,
                                        items: prev.items.map((it) =>
                                          it.tempId === item.tempId
                                            ? { ...it, fat: e.target.value }
                                            : it,
                                        ),
                                      }))
                                    }
                                    className="w-full text-center text-[11px] font-bold text-stone-800 bg-transparent focus:outline-none"
                                  />
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>

                        {aiDraftError && (
                          <p className="text-[11px] text-amber-800 font-medium">
                            {aiDraftError}
                          </p>
                        )}

                        <button
                          type="button"
                          disabled={
                            isSavingAiIntake ||
                            aiIntakeDraft.items.filter((it) => it.selected)
                              .length === 0
                          }
                          onClick={handleConfirmSaveAiIntake}
                          className="w-full bg-[#0e4d35] hover:bg-[#093625] text-white font-bold text-xs py-2.5 rounded-2xl transition-all cursor-pointer disabled:opacity-50"
                        >
                          {isSavingAiIntake
                            ? "Memasukkan ke Asupan Harian..."
                            : `Simpan ke Asupan Harian (${aiIntakeDraft.mealTime})`}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <form onSubmit={handleSendChatMessage} className="flex gap-2">
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Tanyakan kalori, protein, karbo, lemak makananmu..."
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
              </>
            )}
          </div>
        </div>
      </div>

      {/* ==================== MODAL RINCIAN BESAR (GRAFIK SELURUH WAKTU + RIWAYAT + PENCARIAN) ==================== */}
      {isVip && showRincianModal && (
        <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-3xl w-full p-6 sm:p-7 space-y-5 shadow-2xl border border-stone-100 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3.5">
              <div>
                <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
                  RIWAYAT NUTRISI PERMANEN (VIP)
                </span>
                <h3 className="text-xl font-serif font-bold text-stone-900">
                  Rincian grafik per hari, tanggal &amp; tahun serta riwayat
                  asupan
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowRincianModal(false)}
                className="px-3.5 py-1.5 rounded-full bg-stone-100 text-stone-600 hover:bg-stone-200 text-xs font-bold cursor-pointer shrink-0"
              >
                Tutup
              </button>
            </div>

            <div>
              <label className="text-[10px] font-bold text-stone-500 uppercase tracking-wider block mb-1.5">
                CARI RIWAYAT (HARI, TANGGAL, TAHUN, ATAU NAMA MENU)
              </label>
              <input
                type="text"
                placeholder="Ketik misalnya: Kamis, 10 Des 2026, Indomie, atau Ayam goreng..."
                value={rincianSearchQuery}
                onChange={(e) => setRincianSearchQuery(e.target.value)}
                className="w-full bg-[#F4F2EC] border border-transparent focus:border-[#0e4d35] focus:bg-white rounded-2xl px-4 py-3 text-xs font-bold text-stone-800 placeholder-stone-400 focus:outline-none transition-all"
              />
            </div>

            {rincianChartSeries.length > 0 && (
              <div className="bg-[#F4F2EC] p-4 rounded-2xl space-y-3">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-stone-700">
                    Grafik Seluruh Waktu (Per Hari, Tanggal &amp; Tahun)
                  </span>
                  {hasCalculated && (
                    <span className="text-stone-500">
                      Target:{" "}
                      <strong className="text-[#0e4d35]">
                        {targetCalories.toLocaleString("id-ID")} kkal
                      </strong>
                    </span>
                  )}
                </div>

                <div className="h-48 flex items-end gap-4 pt-4 overflow-x-auto pb-1">
                  {rincianChartSeries.map((dayObj) => {
                    const heightPct =
                      dayObj.totalCal > 0
                        ? Math.max(
                            10,
                            Math.min(
                              100,
                              Math.round(
                                (dayObj.totalCal / maxRincianCalories) * 100,
                              ),
                            ),
                          )
                        : 0;
                    const isOver =
                      hasCalculated &&
                      targetCalories > 0 &&
                      dayObj.totalCal > targetCalories * 1.15;

                    return (
                      <div
                        key={dayObj.date}
                        className="min-w-[104px] flex flex-col items-center gap-1.5 shrink-0"
                      >
                        <span className="text-[10px] font-bold text-stone-700">
                          {dayObj.totalCal.toLocaleString("id-ID")} kkal
                        </span>
                        <div className="w-8 h-24 bg-white rounded-xl flex items-end overflow-hidden p-0.5 border border-stone-200/60">
                          {heightPct > 0 && (
                            <div
                              className={`w-full rounded-lg transition-all duration-500 ${
                                isOver ? "bg-[#D4AF37]" : "bg-[#0e4d35]"
                              }`}
                              style={{ height: `${heightPct}%` }}
                            />
                          )}
                        </div>
                        <span className="text-[10px] font-semibold text-stone-600 text-center leading-tight">
                          {dayObj.fullDateLabel}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
              {filteredRincianDatesDesc.length === 0 ? (
                <div className="p-6 text-center bg-[#F4F2EC] rounded-2xl">
                  <p className="text-xs text-stone-500 font-medium">
                    Tidak ada catatan riwayat yang cocok dengan pencarianmu.
                  </p>
                </div>
              ) : (
                filteredRincianDatesDesc.map((dateKey) => {
                  const dayGroup = groupedByDateMap[dateKey];
                  const isExpanded =
                    expandedHistoryDate === dateKey ||
                    Boolean(trimmedRincianSearch);
                  return (
                    <div
                      key={dateKey}
                      className="bg-[#F4F2EC] rounded-2xl overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedHistoryDate(isExpanded ? null : dateKey)
                        }
                        className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-[#E3F1EA]/60 transition-colors"
                      >
                        <div>
                          <p className="text-xs font-bold text-stone-900">
                            {formatFullDayDateYear(dateKey)}
                          </p>
                          <p className="text-[11px] text-stone-500">
                            {dayGroup.items.length} item | P{" "}
                            {Math.round(dayGroup.totalProtein)}g | K{" "}
                            {Math.round(dayGroup.totalCarbs)}g | L{" "}
                            {Math.round(dayGroup.totalFat)}g
                          </p>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <span className="text-xs font-bold text-[#0e4d35]">
                            {dayGroup.totalCal.toLocaleString("id-ID")} kkal
                          </span>
                          <span className="text-[10px] font-bold text-stone-500 uppercase">
                            {isExpanded ? "Tutup" : "Rincian"}
                          </span>
                        </div>
                      </button>

                      {isExpanded && (
                        <div className="px-4 pb-3.5 pt-1 border-t border-stone-200/70 space-y-1.5">
                          {dayGroup.items.map((entry) => (
                            <div
                              key={entry.id}
                              className="bg-white px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="min-w-0">
                                <p className="font-bold text-stone-800 truncate">
                                  {entry.name}
                                </p>
                                <p className="text-[10px] text-stone-500">
                                  {entry.mealTime} | P {entry.protein}g | K{" "}
                                  {entry.carbs}g | L {entry.fat}g
                                </p>
                              </div>
                              <span className="font-bold text-[#0e4d35] shrink-0">
                                {entry.cal} kkal
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL BUAT PAKET MENU FAVORIT ==================== */}
      {isVip && showPackModal && (
        <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl border border-stone-100 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div>
                <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
                  PAKET MENU FAVORIT VIP
                </span>
                <h3 className="text-lg font-serif font-bold text-stone-900">
                  Susun paket 1-klik dari dataset
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPackModal(false)}
                className="px-3 py-1 rounded-full bg-stone-100 text-stone-600 hover:bg-stone-200 text-xs font-bold cursor-pointer"
              >
                Tutup
              </button>
            </div>

            <form onSubmit={handleSaveFavoritePack} className="space-y-4">
              <div>
                <label className="text-[10px] font-bold text-stone-500 uppercase tracking-wider block mb-1.5">
                  NAMA PAKET (KATEGORI WAKTU MAKAN)
                </label>
                <CustomSelect
                  value={packNameInput}
                  onChange={setPackNameInput}
                  options={MEAL_TIME_OPTIONS}
                  placeholder="Pilih kategori paket..."
                />
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-bold text-stone-500 uppercase tracking-wider block">
                  CARI &amp; KLIK MENU DARI DATASET UNTUK DIMASUKKAN KE PAKET
                </label>
                <input
                  type="text"
                  placeholder="Ketik nama menu, misal: indomie goreng rendang, nasi goreng biasa..."
                  value={packSearchQuery}
                  onChange={(e) => setPackSearchQuery(e.target.value)}
                  className="w-full bg-[#F4F2EC] border border-transparent focus:border-[#0e4d35] focus:bg-white rounded-2xl px-4 py-2.5 text-xs font-bold text-stone-800 focus:outline-none"
                />

                {isSearchingPackFood && (
                  <p className="text-[10px] text-stone-400">
                    Mencari di dataset...
                  </p>
                )}

                {packSearchResults.length > 0 && (
                  <div className="max-h-40 overflow-y-auto border border-emerald-200 rounded-2xl divide-y divide-stone-100">
                    {packSearchResults.map((item, idx) => (
                      <button
                        key={item.code || `${item.name}-${idx}`}
                        type="button"
                        onClick={() => handleSelectFoodForPack(item)}
                        className="w-full text-left px-3.5 py-2.5 hover:bg-[#E3F1EA] cursor-pointer flex items-center justify-between gap-2"
                      >
                        <div>
                          <p className="text-xs font-bold text-stone-900">
                            {item.name}
                          </p>
                          <p className="text-[10px] text-stone-500">
                            Per 100g/ml: {item.energy_kcal} kkal | P{" "}
                            {item.protein_g}g | K {item.carb_g}g | L{" "}
                            {item.fat_g}g
                          </p>
                        </div>
                        <span className="text-[10px] font-bold text-[#0e4d35] shrink-0">
                          + Tambah
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {packItemsDraft.length > 0 && (
                <div className="bg-[#F4F2EC] p-3.5 rounded-2xl space-y-2.5">
                  <span className="text-[10px] font-bold text-[#0e4d35] uppercase block">
                    ISI PAKET {packNameInput.toUpperCase()} (
                    {packItemsDraft.length} ITEM)
                  </span>
                  {packItemsDraft.map((item) => (
                    <div
                      key={item.tempId}
                      className="bg-white p-3 rounded-xl space-y-2 border border-stone-200/70"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <p className="font-bold text-stone-900">{item.name}</p>
                        <button
                          type="button"
                          onClick={() =>
                            handleRemoveDraftItemFromPack(item.tempId)
                          }
                          className="text-[11px] font-bold text-stone-400 hover:text-stone-700 cursor-pointer"
                        >
                          Hapus
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="number"
                          min="0.1"
                          step="any"
                          value={item.qty}
                          onChange={(e) =>
                            handleUpdatePackDraftItem(
                              item.tempId,
                              "qty",
                              e.target.value,
                            )
                          }
                          className="bg-[#F4F2EC] rounded-xl px-3 py-1.5 text-xs font-bold text-stone-800 focus:outline-none"
                        />
                        <CustomSelect
                          value={item.unit}
                          onChange={(val) =>
                            handleUpdatePackDraftItem(item.tempId, "unit", val)
                          }
                          options={
                            item.type === "minuman"
                              ? DRINK_UNIT_OPTIONS
                              : FOOD_UNIT_OPTIONS
                          }
                        />
                      </div>

                      <p className="text-[10px] text-stone-500">
                        {item.cal} kkal | P {item.protein}g | K {item.carbs}g |
                        L {item.fat}g
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {packFeedback && (
                <p className="text-[11px] font-semibold text-[#0e4d35]">
                  {packFeedback}
                </p>
              )}

              <button
                type="submit"
                disabled={
                  isSavingPack || !packNameInput || packItemsDraft.length === 0
                }
                className="w-full bg-[#0e4d35] hover:bg-[#093625] text-white font-bold text-xs py-3.5 rounded-2xl transition-all cursor-pointer disabled:opacity-40"
              >
                {isSavingPack
                  ? "Menyimpan Paket..."
                  : `Simpan Paket ${packNameInput}`}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL CATAT MAKANAN (WAJIB PILIH DARI DATASET & NUTRISI TERKUNCI) ==================== */}
      {showLogModal && (
        <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-5 shadow-2xl border border-stone-100 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div>
                <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
                  PENCARIAN DATASET NUTRISI
                </span>
                <h3 className="text-lg font-serif font-bold text-stone-900">
                  Catat asupan makanan &amp; minuman
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowLogModal(false)}
                className="px-3 py-1 rounded-full bg-stone-100 text-stone-600 hover:bg-stone-200 text-xs font-bold cursor-pointer"
              >
                Tutup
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

              <div ref={searchBoxRef} className="relative">
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[10px] font-bold text-stone-500 uppercase tracking-wider block">
                    CARI NAMA MAKANAN &amp; MINUMAN DARI DATASET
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

                <input
                  type="text"
                  required
                  placeholder="Cari menu dari dataset, misal: indomie goreng rendang, nasi goreng biasa..."
                  value={foodName}
                  onFocus={() => {
                    if (!selectedFoodItem && foodName.trim().length >= 2) {
                      setIsDropdownOpen(true);
                    }
                  }}
                  onChange={(e) => {
                    setFoodName(e.target.value);
                    setSelectedFoodItem(null);
                    setSourceInfo("");
                    setDatasetError("");
                  }}
                  className={`w-full rounded-2xl px-4 py-2.5 text-xs font-bold focus:outline-none border transition-all ${
                    selectedFoodItem
                      ? "bg-[#E3F1EA]/60 border-[#0e4d35] text-[#0e4d35]"
                      : "bg-[#F4F2EC] border-transparent focus:border-[#0e4d35] focus:bg-white text-stone-800"
                  }`}
                />

                {isSearchingFoods && (
                  <p className="text-[10px] text-stone-400 mt-1 px-1">
                    Mencari menu yang cocok di dataset...
                  </p>
                )}

                {dbSearchError && (
                  <p className="text-[10px] text-red-600 mt-1 px-1 font-medium">
                    {dbSearchError}
                  </p>
                )}

                {!selectedFoodItem &&
                  isDropdownOpen &&
                  !isSearchingFoods &&
                  foodName.trim().length >= 2 && (
                    <div className="mt-1.5 bg-white border border-emerald-200/90 rounded-2xl shadow-xl overflow-hidden">
                      {foodSuggestions.length > 0 ? (
                        <>
                          <div className="px-3.5 py-2 bg-[#E3F1EA]/70 border-b border-emerald-100">
                            <span className="text-[10px] font-bold text-[#0e4d35]">
                              Ditemukan {foodSuggestions.length} menu di dataset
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
                                  | P {item.protein_g}g | K {item.carb_g}g | L{" "}
                                  {item.fat_g}g
                                </p>
                              </button>
                            ))}
                          </div>
                        </>
                      ) : (
                        hasSearchedDb && (
                          <div className="p-3.5 text-center space-y-1">
                            <p className="text-[11px] text-stone-700 font-bold">
                              Menu{" "}
                              <strong className="text-stone-900">
                                &ldquo;{foodName.trim()}&rdquo;
                              </strong>{" "}
                              tidak ditemukan di dataset.
                            </p>
                            <p className="text-[10px] text-stone-500">
                              Menu di luar dataset dapat dicatat melalui fitur{" "}
                              <strong className="text-[#0e4d35]">
                                + Input Manual Hasil AI
                              </strong>
                              .
                            </p>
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
                      disabled={!selectedFoodItem}
                      value={portionQty}
                      onChange={(e) => setPortionQty(e.target.value)}
                      className={`w-full bg-[#F4F2EC] rounded-2xl px-4 py-2.5 text-xs text-stone-800 font-bold focus:outline-none ${
                        !selectedFoodItem ? "opacity-60 cursor-not-allowed" : ""
                      }`}
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-stone-500 uppercase tracking-wider block mb-1.5">
                      SATUAN ({logType === "minuman" ? "MINUMAN" : "MAKANAN"})
                    </label>
                    <CustomSelect
                      disabled={!selectedFoodItem}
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

                {selectedFoodItem ? (
                  <p className="text-[10px] text-stone-500 font-medium px-1">
                    Estimasi takaran:{" "}
                    <strong className="text-stone-700">
                      sekitar {estimatedPreviewGrams}{" "}
                      {portionUnit === "ml" ||
                      (logType === "minuman" && portionUnit !== "gram")
                        ? "ml"
                        : "gram"}
                    </strong>
                  </p>
                ) : (
                  <p className="text-[10px] text-stone-500 font-medium px-1">
                    Pilih salah satu menu dari daftar dataset di atas terlebih
                    dahulu.
                  </p>
                )}
              </div>

              {sourceInfo && (
                <p className="text-[11px] text-[#0e4d35] font-semibold">
                  {sourceInfo}
                </p>
              )}

              {datasetError && (
                <p className="text-[11px] text-amber-700 font-medium">
                  {datasetError}
                </p>
              )}

              {/* NUTRISI DARI DATASET (TERKUNCI / READ-ONLY, TIDAK BISA DIUBAH) */}
              <div className="bg-[#F4F2EC] p-4 rounded-2xl space-y-2 select-none">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-stone-500 uppercase tracking-wider block">
                    NUTRISI DARI DATASET (OTOMATIS &amp; TERKUNCI)
                  </span>
                </div>

                <div className="grid grid-cols-4 gap-2 text-center pt-1">
                  <div className="bg-white/90 p-2.5 rounded-xl border border-stone-200/60">
                    <span className="text-[9px] font-bold text-stone-400 block uppercase mb-1">
                      KALORI
                    </span>
                    <p className="text-xs font-bold text-[#0e4d35]">{logCal}</p>
                  </div>

                  <div className="bg-white/90 p-2.5 rounded-xl border border-stone-200/60">
                    <span className="text-[9px] font-bold text-stone-400 block uppercase mb-1">
                      PROTEIN
                    </span>
                    <p className="text-xs font-bold text-stone-900">
                      {logProtein}
                    </p>
                  </div>

                  <div className="bg-white/90 p-2.5 rounded-xl border border-stone-200/60">
                    <span className="text-[9px] font-bold text-stone-400 block uppercase mb-1">
                      KARBO
                    </span>
                    <p className="text-xs font-bold text-stone-900">
                      {logCarbs}
                    </p>
                  </div>

                  <div className="bg-white/90 p-2.5 rounded-xl border border-stone-200/60">
                    <span className="text-[9px] font-bold text-stone-400 block uppercase mb-1">
                      LEMAK
                    </span>
                    <p className="text-xs font-bold text-stone-900">{logFat}</p>
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={isSavingLog || !selectedFoodItem}
                className="w-full bg-[#0e4d35] hover:bg-[#093625] text-white font-bold text-xs py-3.5 rounded-2xl shadow-sm transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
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
