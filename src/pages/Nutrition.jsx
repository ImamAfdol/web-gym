import { useState, useEffect, useRef, useCallback } from "react";
import { supabase } from "../lib/supabaseClient";

// ==================== KONFIGURASI AI NUTRISI ====================
const EDGE_FUNCTION_NAME = "gym-ai-nutrition";
const LOGO_SRC = "/logo-gym.jpg";
const MAX_INPUT_LENGTH = 500;
const MAX_SAVED_MESSAGES = 60;
const MAX_CONTEXT_MESSAGES = 8;
const FOOD_LOGS_PAGE_SIZE = 1000;
const FOOD_LOGS_MAX_PAGES = 50;
const APP_TIMEZONE = "Asia/Jakarta";

const isLocalErrorMessage = (msg) => Boolean(msg?.isError);

const stripHiddenNutritionTag = (text = "") =>
  String(text)
    .replace(
      /(?:\x60{3}(?:json)?\s*)?(?:\x60)?\s*\[NUTRITION_DATA\](?:\x60)?[\s\S]*?(?:\x60)?\[\/NUTRITION_DATA\](?:\x60)?(?:\s*\x60{3})?/gi,
      "",
    )
    .replace(
      /(?:\x60{3}(?:json)?\s*)?(?:\x60)?\s*<!--NUTRITION_JSON:(?:\x60)?[\s\S]*?(?:\x60)?-->(?:\x60)?(?:\s*\x60{3})?/gi,
      "",
    )
    .replace(
      /(?:\x60{3}(?:json)?\s*)?(?:\x60)?\s*(?:\[NUTRITION_DATA\]|<!--NUTRITION_JSON:)[\s\S]*$/gi,
      "",
    )
    .trim();

const FormatChatMessage = ({ text, isUser = false }) => {
  const cleanText = stripHiddenNutritionTag(text);
  if (!cleanText) return null;

  const formatInline = (line) =>
    line.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).map((part, i) => {
      if (part.startsWith("**") && part.endsWith("**")) {
        return (
          <strong
            key={i}
            className={
              isUser
                ? "font-extrabold text-white"
                : "font-extrabold text-stone-900"
            }
          >
            {part.slice(2, -2)}
          </strong>
        );
      }
      if (part.startsWith("*") && part.endsWith("*")) {
        return <em key={i}>{part.slice(1, -1)}</em>;
      }
      return part;
    });

  return (
    <div className="break-words leading-relaxed space-y-1">
      {cleanText.split("\n").map((line, index) => {
        const trimmedLine = line.trim();
        if (!trimmedLine) {
          return <div key={index} className="h-1" />;
        }

        const bulletMatch = !isUser ? trimmedLine.match(/^[*-]\s+(.+)$/) : null;

        if (bulletMatch) {
          return (
            <div key={index} className="flex items-start gap-2">
              <span className="shrink-0 mt-0.5">•</span>
              <span>{formatInline(bulletMatch[1])}</span>
            </div>
          );
        }

        return (
          <p key={index} className="min-h-[1em] whitespace-pre-wrap">
            {formatInline(trimmedLine)}
          </p>
        );
      })}
    </div>
  );
};

const VALID_MEAL_TIMES = ["Sarapan", "Makan Siang", "Makan Malam", "Camilan"];

const normalizeAiMealTime = (rawMealTime = "") => {
  const matched = VALID_MEAL_TIMES.find(
    (opt) =>
      opt.toLowerCase() ===
      String(rawMealTime || "")
        .trim()
        .toLowerCase(),
  );
  return matched || "";
};

// Mengekstrak data nutrisi hanya dari tag JSON tersembunyi balasan AI
const extractNutritionPayloadFromAiReply = (rawText = "") => {
  const tagMatch =
    String(rawText).match(
      /\[NUTRITION_DATA\]([\s\S]*?)\[\/NUTRITION_DATA\]/i,
    ) || String(rawText).match(/<!--NUTRITION_JSON:([\s\S]*?)-->/i);
  if (!tagMatch?.[1]) return { items: [], mealTime: "Sarapan" };

  try {
    const cleanedJson = tagMatch[1]
      .trim()
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/i, "")
      .replace(/^`|`$/g, "")
      .trim();

    const parsed = JSON.parse(cleanedJson);
    if (!parsed || typeof parsed !== "object") {
      return { items: [], mealTime: "Sarapan" };
    }

    const rawItems = Array.isArray(parsed.items)
      ? parsed.items
      : !Array.isArray(parsed)
        ? [parsed]
        : [];
    if (rawItems.length === 0) return { items: [], mealTime: "Sarapan" };

    const isNumberValue = (value) =>
      value !== null &&
      value !== undefined &&
      typeof value !== "boolean" &&
      !Array.isArray(value) &&
      String(value).trim() !== "" &&
      Number.isFinite(Number(value)) &&
      Number(value) >= 0;

    let detectedMealTime = normalizeAiMealTime(parsed?.mealTime);

    const items = rawItems.map((item, idx) => {
      const name = String(item?.name || "")
        .trim()
        .slice(0, 160);
      const cal = Number(item?.cal);
      const protein = Number(item?.protein);
      const carbs = Number(item?.carbs);
      const fat = Number(item?.fat);

      if (
        !name ||
        /^(kalori|nutrisi)$/i.test(name) ||
        !isNumberValue(item?.cal) ||
        !isNumberValue(item?.protein) ||
        !isNumberValue(item?.carbs) ||
        !isNumberValue(item?.fat)
      ) {
        return null;
      }

      if (!detectedMealTime) {
        detectedMealTime = normalizeAiMealTime(item?.mealTime);
      }

      return {
        tempId: `${Date.now()}-${idx}`,
        selected: true,
        name,
        type:
          String(item?.type || "")
            .trim()
            .toLowerCase() === "minuman"
            ? "minuman"
            : "makanan",
        cal: String(Math.round(cal)),
        protein: String(Math.round(protein * 10) / 10),
        carbs: String(Math.round(carbs * 10) / 10),
        fat: String(Math.round(fat * 10) / 10),
      };
    });

    return items.every(Boolean)
      ? { items, mealTime: detectedMealTime || "Sarapan" }
      : { items: [], mealTime: "Sarapan" };
  } catch {
    return { items: [], mealTime: "Sarapan" };
  }
};

const extractNutritionItemsFromAiReply = (rawText = "") =>
  extractNutritionPayloadFromAiReply(rawText).items;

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
    if (disabled || !isOpen) {
      if (disabled) setIsOpen(false);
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
        // Tutup dropdown terlebih dahulu tanpa ikut menutup modal induk
        event.preventDefault();
        event.stopPropagation();
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [disabled, isOpen]);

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
        <div className="nutri-dropdown-in absolute left-0 right-0 mt-1.5 z-50 bg-white border border-emerald-200/90 rounded-2xl shadow-xl p-1.5 max-h-48 overflow-y-auto overscroll-contain space-y-0.5">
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

// Seluruh tanggal & jam disamakan ke zona waktu WIB (Asia/Jakarta) agar konsisten dengan backend
const getTodayDateString = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

const getCurrentTimeWIB = () =>
  new Date().toLocaleTimeString("id-ID", {
    timeZone: APP_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
  });

const getPastDateString = (daysAgo) => {
  const todayWib = getTodayDateString();
  const [y, m, d] = todayWib.split("-").map(Number);
  const utcDate = new Date(Date.UTC(y, m - 1, d));
  utcDate.setUTCDate(utcDate.getUTCDate() - daysAgo);
  return utcDate.toISOString().slice(0, 10);
};

const parseCalendarDateToNoonUTC = (dateStr) => {
  const [y, m, d] = String(dateStr || "")
    .split("-")
    .map(Number);
  if (!y || !m || !d) return null;
  return new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
};

const formatReadableDate = (dateStr) => {
  const dateObj = parseCalendarDateToNoonUTC(dateStr);
  if (!dateObj) return dateStr || "-";
  return dateObj.toLocaleDateString("id-ID", {
    timeZone: APP_TIMEZONE,
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

const formatFullDayDateYear = (dateStr) => {
  const dateObj = parseCalendarDateToNoonUTC(dateStr);
  if (!dateObj) return dateStr || "-";
  return dateObj.toLocaleDateString("id-ID", {
    timeZone: APP_TIMEZONE,
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

const formatDayNameOnly = (dateStr) => {
  const dateObj = parseCalendarDateToNoonUTC(dateStr);
  if (!dateObj) return dateStr || "";
  return dateObj.toLocaleDateString("id-ID", {
    timeZone: APP_TIMEZONE,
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
  const parsedQty = parseFloat(qty);
  const safeQty = Number.isFinite(parsedQty) ? Math.max(0.1, parsedQty) : 1;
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

// ==================== PENCARIAN DATASET TERURUT & PRIORITAS AWALAN ====================
const escapeLikePattern = (str = "") => String(str).replace(/[\\%_]/g, "\\$&");

const escapeRegExp = (str = "") =>
  String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const getSearchMatchTier = (nameLower, fullQuery, tokens) => {
  if (nameLower === fullQuery) return 0;
  if (nameLower === `${fullQuery} biasa`) return 1;
  if (nameLower.startsWith(fullQuery)) return 2;

  const escapedFull = escapeRegExp(fullQuery);
  const wordStartPhraseRegex = new RegExp(
    `(?:^|\\s|[^\\p{L}\\p{N}])${escapedFull}`,
    "u",
  );
  if (wordStartPhraseRegex.test(nameLower)) return 3;

  if (tokens.length > 1) {
    if (nameLower.startsWith(tokens[0])) return 4;
    const words = nameLower.split(/[^a-z0-9]+/i).filter(Boolean);
    const allTokensStartWords = tokens.every((t) =>
      words.some((w) => w.startsWith(t)),
    );
    if (allTokensStartWords) return 5;
  }

  if (nameLower.includes(fullQuery)) return 6;
  return 7;
};

const sortSearchMatches = (items, rawQuery) => {
  const q = String(rawQuery || "")
    .toLowerCase()
    .trim();
  const tokens = q.split(/\s+/).filter(Boolean);

  return [...items].sort((a, b) => {
    const aName = (a.name || "").toLowerCase().trim();
    const bName = (b.name || "").toLowerCase().trim();

    const aTier = getSearchMatchTier(aName, q, tokens);
    const bTier = getSearchMatchTier(bName, q, tokens);
    if (aTier !== bTier) return aTier - bTier;

    // Menu tunggal diprioritaskan di dalam tingkat relevansi yang sama
    const aSingle = aName.includes("+") ? 1 : 0;
    const bSingle = bName.includes("+") ? 1 : 0;
    if (aSingle !== bSingle) return aSingle - bSingle;

    return aName.localeCompare(bName, "id");
  });
};

const runWithSessionRetry = async (queryFn) => {
  let res = await queryFn();

  if (
    res.error &&
    /jwt|token|expired|unauthorized/i.test(res.error.message || "")
  ) {
    const { error: refreshErr } = await supabase.auth.refreshSession();
    if (!refreshErr) {
      res = await queryFn();
    }
  }

  return res;
};

// Ambil seluruh riwayat user_food_logs melewati batas default 1.000 baris PostgREST
const fetchAllUserFoodLogs = async (targetUserId) => {
  const allRows = [];
  for (let page = 0; page < FOOD_LOGS_MAX_PAGES; page++) {
    const from = page * FOOD_LOGS_PAGE_SIZE;
    const to = from + FOOD_LOGS_PAGE_SIZE - 1;
    const { data, error } = await runWithSessionRetry(() =>
      supabase
        .from("user_food_logs")
        .select("*")
        .eq("user_id", targetUserId)
        .order("log_date", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to),
    );
    if (error) {
      return { data: allRows, error };
    }
    const batch = Array.isArray(data) ? data : [];
    allRows.push(...batch);
    if (batch.length < FOOD_LOGS_PAGE_SIZE) {
      break;
    }
  }
  return { data: allRows, error: null };
};

const searchFoodsDataset = async (rawQuery, limit = 100) => {
  const cleanQuery = String(rawQuery || "")
    .trim()
    .toLowerCase();
  const tokens = cleanQuery.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) {
    return { data: [], error: null };
  }

  const escapedFull = escapeLikePattern(cleanQuery);
  const escapedFirst = escapeLikePattern(tokens[0]);

  const executeSearch = async () => {
    const dedupeMap = new Map();
    const addRows = (rows) => {
      (rows || []).forEach((row) => {
        const key =
          row.code ||
          row.id ||
          String(row.name || "")
            .toLowerCase()
            .trim();
        if (!dedupeMap.has(key)) {
          dedupeMap.set(key, row);
        }
      });
    };

    if (tokens.length === 1) {
      // Lapis 1 & 2: prioritaskan yang diawali frasa pencarian lalu awal kata lain
      const [prefixRes, wordStartRes] = await Promise.all([
        supabase
          .from("foods")
          .select("*")
          .ilike("name", `${escapedFull}%`)
          .order("name", { ascending: true })
          .limit(limit),
        supabase
          .from("foods")
          .select("*")
          .ilike("name", `% ${escapedFull}%`)
          .order("name", { ascending: true })
          .limit(limit),
      ]);

      if (prefixRes.error) return prefixRes;
      if (wordStartRes.error) return wordStartRes;

      addRows(prefixRes.data);
      addRows(wordStartRes.data);

      // Untuk kata pendek 2 huruf (mis. "in"), hanya cari tengah kata jika hasil awalan kosong
      const shouldFetchSubstring =
        cleanQuery.length >= 3 || dedupeMap.size === 0;

      if (shouldFetchSubstring && dedupeMap.size < limit) {
        const remainingLimit = Math.max(20, limit - dedupeMap.size);
        const subRes = await supabase
          .from("foods")
          .select("*")
          .ilike("name", `%${escapedFull}%`)
          .order("name", { ascending: true })
          .limit(remainingLimit);

        if (subRes.error) return subRes;
        addRows(subRes.data);
      }

      return {
        data: sortSearchMatches(Array.from(dedupeMap.values()), cleanQuery),
        error: null,
      };
    }

    // Multi-kata: prioritaskan yang diawali kata pertama, lalu seluruh kecocokan AND
    const [prefixMultiRes, allMultiRes] = await Promise.all([
      (() => {
        let q = supabase
          .from("foods")
          .select("*")
          .ilike("name", `${escapedFirst}%`);
        tokens.slice(1).forEach((t) => {
          q = q.ilike("name", `%${escapeLikePattern(t)}%`);
        });
        return q.order("name", { ascending: true }).limit(limit);
      })(),
      (() => {
        let q = supabase.from("foods").select("*");
        tokens.forEach((t) => {
          q = q.ilike("name", `%${escapeLikePattern(t)}%`);
        });
        return q.order("name", { ascending: true }).limit(limit);
      })(),
    ]);

    if (prefixMultiRes.error) return prefixMultiRes;
    if (allMultiRes.error) return allMultiRes;

    addRows(prefixMultiRes.data);
    addRows(allMultiRes.data);

    return {
      data: sortSearchMatches(Array.from(dedupeMap.values()), cleanQuery),
      error: null,
    };
  };

  return await runWithSessionRetry(executeSearch);
};

export default function Nutrition({
  isVip = false,
  userId = "",
  accountKey = "guest",
  onRestrictedClick,
  nutritionData,
  setNutritionData,
}) {
  const [authUserId, setAuthUserId] = useState("");
  const effectiveUserId = userId || authUserId;
  const localPacksStorageKey = `gym_favorite_meal_packs_${effectiveUserId || accountKey}`;

  const isMountedRef = useRef(true);
  const isChatLoadingRef = useRef(false);
  const accountEpochRef = useRef(0);
  const chatRequestVersionRef = useRef(0);
  const chatPersistEpochRef = useRef(0);
  const chatPersistQueueRef = useRef(Promise.resolve());
  const prevEffectiveUserIdRef = useRef(effectiveUserId);
  const isLoggingPackRef = useRef(false);
  const isUpdatingPackRef = useRef(false);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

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
  const [confirmReset, setConfirmReset] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [isSyncingCloud, setIsSyncingCloud] = useState(false);
  const [chatMessages, setChatMessages] = useState([]);
  const [remainingQuota, setRemainingQuota] = useState(null);
  const [journalActionError, setJournalActionError] = useState("");

  const [allHistoricalLogs, setAllHistoricalLogs] = useState([]);
  const loadedPacksKeyRef = useRef(localPacksStorageKey);
  const readLocalPacks = (key) => {
    try {
      const saved = localStorage.getItem(key);
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  const [favoritePacks, setFavoritePacks] = useState(() =>
    readLocalPacks(localPacksStorageKey),
  );

  useEffect(() => {
    if (loadedPacksKeyRef.current !== localPacksStorageKey) {
      loadedPacksKeyRef.current = localPacksStorageKey;
      setFavoritePacks(readLocalPacks(localPacksStorageKey));
      return;
    }

    try {
      if (favoritePacks.length === 0) {
        localStorage.removeItem(localPacksStorageKey);
      } else {
        localStorage.setItem(
          localPacksStorageKey,
          JSON.stringify(favoritePacks),
        );
      }
    } catch {
      // Abaikan jika storage penuh
    }
  }, [favoritePacks, localPacksStorageKey]);

  // ==================== 2. STATE TAB RIWAYAT & TREN PERMANEN + MODAL RINCIAN (VIP) ====================
  const [activeRightTab, setActiveRightTab] = useState("today");
  const [showRincianModal, setShowRincianModal] = useState(false);
  const [rincianSearchQuery, setRincianSearchQuery] = useState("");
  const [expandedHistoryDate, setExpandedHistoryDate] = useState(null);
  const [collapsedSearchDates, setCollapsedSearchDates] = useState({});

  // ==================== 3. STATE PAKET MENU FAVORIT 1-KLIK PER KATEGORI (VIP) ====================
  const [activePackCategory, setActivePackCategory] = useState("Sarapan");
  const [showPackModal, setShowPackModal] = useState(false);
  const [packNameInput, setPackNameInput] = useState("Sarapan");
  const [packItemsDraft, setPackItemsDraft] = useState([]);
  const [packSearchQuery, setPackSearchQuery] = useState("");
  const [packSearchResults, setPackSearchResults] = useState([]);
  const [isSearchingPackFood, setIsSearchingPackFood] = useState(false);
  const [packSearchError, setPackSearchError] = useState("");
  const [hasSearchedPackDb, setHasSearchedPackDb] = useState(false);
  const [isSavingPack, setIsSavingPack] = useState(false);
  const [packFeedback, setPackFeedback] = useState("");
  const [packActionError, setPackActionError] = useState("");
  const [isLoggingPackCategory, setIsLoggingPackCategory] = useState(false);
  const [loggedPackNotice, setLoggedPackNotice] = useState("");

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

  // ==================== 5. STATE CHATBOT AI ====================
  const [chatInput, setChatInput] = useState("");
  const [isChatLoading, setIsChatLoading] = useState(false);
  const [confirmClearChat, setConfirmClearChat] = useState(false);
  const [chatActionError, setChatActionError] = useState("");
  const [aiIntakeDraft, setAiIntakeDraft] = useState(null);
  const [aiDraftError, setAiDraftError] = useState("");
  const [isSavingAiIntake, setIsSavingAiIntake] = useState(false);
  const [aiIntakeNotice, setAiIntakeNotice] = useState("");
  const chatScrollRef = useRef(null);
  const shouldScrollChatRef = useRef(false);

  const syncAllFromSupabase = useCallback(async () => {
    if (!effectiveUserId) return;
    const requestEpoch = accountEpochRef.current;
    setIsSyncingCloud(true);

    try {
      const [profileRes, logsRes, packsRes, homeRes] = await Promise.all([
        supabase
          .from("user_nutrition_profiles")
          .select("*")
          .eq("user_id", effectiveUserId)
          .maybeSingle(),
        fetchAllUserFoodLogs(effectiveUserId),
        supabase
          .from("user_favorite_meal_packs")
          .select("*")
          .eq("user_id", effectiveUserId)
          .order("created_at", { ascending: false }),
        supabase
          .from("user_home_states")
          .select("nutrition_chat_messages")
          .eq("user_id", effectiveUserId)
          .maybeSingle(),
      ]);

      if (!isMountedRef.current || requestEpoch !== accountEpochRef.current) {
        return;
      }

      if (logsRes.error) {
        console.error(
          "Gagal memuat seluruh riwayat makanan:",
          logsRes.error.message,
        );
      }

      const profileResolvedFromCloud = !profileRes.error;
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
      } else if (profileResolvedFromCloud) {
        setFormData(EMPTY_FORM);
        setCalculatedData(null);
      }

      const todayStr = getTodayDateString();
      let mappedAllLogs = null;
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
            : profileResolvedFromCloud
              ? 0
              : prev?.targetCalories || 0,
          targetProtein: loadedProfile
            ? targets.targetProtein
            : profileResolvedFromCloud
              ? 0
              : prev?.targetProtein || 0,
          targetCarbs: loadedProfile
            ? targets.targetCarbs
            : profileResolvedFromCloud
              ? 0
              : prev?.targetCarbs || 0,
          targetFat: loadedProfile
            ? targets.targetFat
            : profileResolvedFromCloud
              ? 0
              : prev?.targetFat || 0,
          profile: profileResolvedFromCloud
            ? loadedProfile
            : prev?.profile || null,
          foodLogs: mappedAllLogs
            ? mappedAllLogs.filter((item) => item.logDate === todayStr)
            : prev?.foodLogs || [],
        }));
      }

      if (!packsRes.error && Array.isArray(packsRes.data)) {
        setFavoritePacks(packsRes.data);
      } else if (packsRes.error) {
        console.error("Gagal memuat paket favorit:", packsRes.error.message);
      }

      if (
        !isChatLoadingRef.current &&
        !homeRes.error &&
        Array.isArray(homeRes.data?.nutrition_chat_messages)
      ) {
        setChatMessages(
          homeRes.data.nutrition_chat_messages
            .filter((msg) => !isLocalErrorMessage(msg))
            .slice(-MAX_SAVED_MESSAGES),
        );
      }
    } catch (err) {
      if (isMountedRef.current && requestEpoch === accountEpochRef.current) {
        console.error("Gagal menyinkronkan data nutrisi dari Supabase:", err);
      }
    } finally {
      if (isMountedRef.current && requestEpoch === accountEpochRef.current) {
        setIsSyncingCloud(false);
      }
    }
  }, [effectiveUserId, setNutritionData]);

  // Reset state saat logout / ganti akun lalu muat data akun aktif
  useEffect(() => {
    const accountChanged = prevEffectiveUserIdRef.current !== effectiveUserId;
    prevEffectiveUserIdRef.current = effectiveUserId;

    accountEpochRef.current += 1;
    chatRequestVersionRef.current += 1;
    chatPersistEpochRef.current += 1;
    isChatLoadingRef.current = false;
    isLoggingPackRef.current = false;
    isUpdatingPackRef.current = false;

    setIsChatLoading(false);
    setIsLoggingPackCategory(false);
    setIsSavingLog(false);
    setIsSavingPack(false);
    setIsSavingAiIntake(false);
    setIsSavingProfile(false);
    setIsResetting(false);
    setChatMessages([]);
    setChatInput("");
    setConfirmClearChat(false);
    setConfirmReset(false);
    setChatActionError("");
    setJournalActionError("");
    setPackActionError("");
    setPackFeedback("");
    setRemainingQuota(null);
    setAiIntakeDraft(null);
    setAiDraftError("");
    setAiIntakeNotice("");
    setLoggedPackNotice("");
    setExpandedHistoryDate(null);
    setCollapsedSearchDates({});
    setAllHistoricalLogs([]);

    if (!effectiveUserId || accountChanged) {
      setFormData(EMPTY_FORM);
      setCalculatedData(null);
    }

    if (!effectiveUserId) {
      setIsSyncingCloud(false);
      return;
    }

    syncAllFromSupabase();
  }, [effectiveUserId, syncAllFromSupabase]);

  // Ambil sisa kuota AI harian saat halaman dibuka (khusus member VIP)
  useEffect(() => {
    if (!isVip || !effectiveUserId) {
      setRemainingQuota(null);
      return;
    }

    const requestEpoch = accountEpochRef.current;
    let active = true;

    supabase.functions
      .invoke(EDGE_FUNCTION_NAME, { body: { action: "quota" } })
      .then(({ data, error }) => {
        if (
          !active ||
          !isMountedRef.current ||
          requestEpoch !== accountEpochRef.current
        ) {
          return;
        }
        if (error) {
          console.warn(
            "Gagal memuat sisa kuota awal AI Nutrisi:",
            error.message,
          );
          return;
        }
        if (typeof data?.remaining === "number") {
          setRemainingQuota(data.remaining);
        } else {
          setRemainingQuota(null);
        }
      })
      .catch((err) => {
        console.warn("Gagal memeriksa sisa kuota AI Nutrisi:", err);
      });

    return () => {
      active = false;
    };
  }, [isVip, effectiveUserId]);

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
      setConfirmClearChat(false);
      setChatActionError("");
      setPackActionError("");
      setAiIntakeDraft(null);
    }
  }, [isVip]);

  // Tutup seluruh modal dengan tombol Escape
  useEffect(() => {
    const anyModalOpen =
      confirmClearChat ||
      confirmReset ||
      showLogModal ||
      showPackModal ||
      showRincianModal;
    if (!anyModalOpen) return;

    const handleKeyDown = (event) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;

      if (confirmClearChat) {
        if (!isChatLoading) setConfirmClearChat(false);
      } else if (confirmReset) {
        if (!isResetting) setConfirmReset(false);
      } else if (showLogModal) {
        if (
          isDropdownOpen &&
          !selectedFoodItem &&
          foodName.trim().length >= 2
        ) {
          setIsDropdownOpen(false);
        } else if (!isSavingLog) {
          setShowLogModal(false);
        }
      } else if (showPackModal) {
        if (packSearchResults.length > 0) {
          setPackSearchResults([]);
        } else if (!isSavingPack) {
          setShowPackModal(false);
        }
      } else if (showRincianModal) {
        setShowRincianModal(false);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [
    confirmClearChat,
    confirmReset,
    showLogModal,
    showPackModal,
    showRincianModal,
    isChatLoading,
    isResetting,
    isSavingLog,
    isSavingPack,
    isDropdownOpen,
    selectedFoodItem,
    foodName,
    packSearchResults.length,
  ]);

  const todayStr = getTodayDateString();
  const foodLogs = nutritionData?.foodLogs
    ? nutritionData.foodLogs.filter(
        (item) => !item.logDate || item.logDate === todayStr,
      )
    : allHistoricalLogs.filter((item) => item.logDate === todayStr);

  useEffect(() => {
    if (!showPackModal) {
      setIsSearchingPackFood(false);
      return;
    }
    const q = packSearchQuery.trim();
    if (q.length < 2) {
      setPackSearchResults([]);
      setIsSearchingPackFood(false);
      setPackSearchError("");
      setHasSearchedPackDb(false);
      return;
    }

    let active = true;
    const timer = setTimeout(async () => {
      setIsSearchingPackFood(true);
      setPackSearchError("");
      const { data, error } = await searchFoodsDataset(q, 100);
      if (active) {
        if (!error && Array.isArray(data)) {
          setPackSearchResults(data);
        } else {
          setPackSearchResults([]);
          setPackSearchError(error ? `Error database: ${error.message}` : "");
        }
        setHasSearchedPackDb(true);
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

    setPackFeedback("");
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
    setPackSearchError("");
    setHasSearchedPackDb(false);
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

    const reqEpoch = accountEpochRef.current;
    setIsSavingPack(true);
    setPackFeedback("");
    setPackActionError("");
    const selectedCategory = normalizePackCategory(packNameInput);
    const sanitizedNewItems = packItemsDraft.map(
      ({ tempId, baseFood, ...rest }) => {
        const parsedQty = parseFloat(rest.qty);
        const safeQty = Number.isFinite(parsedQty)
          ? Math.max(0.1, parsedQty)
          : 1;
        const recalculated = baseFood
          ? computeNutritionFromBase100(baseFood, safeQty, rest.unit, rest.type)
          : null;
        return {
          ...rest,
          qty: safeQty,
          ...(recalculated
            ? {
                cal: recalculated.cal,
                protein: recalculated.protein,
                carbs: recalculated.carbs,
                fat: recalculated.fat,
              }
            : {}),
        };
      },
    );

    const existingPacksForCategory = favoritePacks.filter(
      (p) => normalizePackCategory(p.pack_name) === selectedCategory,
    );
    const existingPackForCategory = existingPacksForCategory[0] || null;

    const mergedItems = [
      ...existingPacksForCategory.flatMap((p) =>
        Array.isArray(p.items) ? p.items : [],
      ),
      ...sanitizedNewItems,
    ];

    const totals = mergedItems.reduce(
      (acc, item) => ({
        cal: acc.cal + (Number(item.cal) || 0),
        protein: acc.protein + (Number(item.protein) || 0),
        carbs: acc.carbs + (Number(item.carbs) || 0),
        fat: acc.fat + (Number(item.fat) || 0),
      }),
      { cal: 0, protein: 0, carbs: 0, fat: 0 },
    );

    const packPayload = {
      pack_name: selectedCategory,
      items: mergedItems,
      total_cal: Math.round(totals.cal),
      total_protein: Math.round(totals.protein * 10) / 10,
      total_carbs: Math.round(totals.carbs * 10) / 10,
      total_fat: Math.round(totals.fat * 10) / 10,
    };

    try {
      if (effectiveUserId) {
        if (
          existingPackForCategory &&
          !String(existingPackForCategory.id).startsWith("local-")
        ) {
          const { data: updatedPack, error } = await supabase
            .from("user_favorite_meal_packs")
            .update(packPayload)
            .eq("id", existingPackForCategory.id)
            .eq("user_id", effectiveUserId)
            .select()
            .single();

          if (!isMountedRef.current || reqEpoch !== accountEpochRef.current) {
            return;
          }
          if (error || !updatedPack) {
            const msg = error?.message || "Respons server tidak valid.";
            console.error("Gagal memperbarui paket favorit:", msg);
            setPackFeedback(
              `Gagal menyimpan paket ke server: ${msg}. Periksa koneksi lalu coba lagi.`,
            );
            return;
          }

          const failedDuplicates = [];
          for (const extraPack of existingPacksForCategory.slice(1)) {
            if (!String(extraPack.id).startsWith("local-")) {
              const { error: delErr } = await supabase
                .from("user_favorite_meal_packs")
                .delete()
                .eq("id", extraPack.id)
                .eq("user_id", effectiveUserId);
              if (delErr) failedDuplicates.push(extraPack);
            }
          }
          if (!isMountedRef.current || reqEpoch !== accountEpochRef.current) {
            return;
          }

          setFavoritePacks((prev) => [
            updatedPack,
            ...failedDuplicates,
            ...prev.filter(
              (p) => normalizePackCategory(p.pack_name) !== selectedCategory,
            ),
          ]);
          setActivePackCategory(selectedCategory);
          setPackItemsDraft([]);
          setShowPackModal(false);
          setLoggedPackNotice(
            `Menu berhasil ditambahkan ke paket "${selectedCategory}".`,
          );
          return;
        }

        const { data: insertedPack, error } = await supabase
          .from("user_favorite_meal_packs")
          .insert([{ user_id: effectiveUserId, ...packPayload }])
          .select()
          .single();

        if (!isMountedRef.current || reqEpoch !== accountEpochRef.current) {
          return;
        }
        if (error || !insertedPack) {
          const msg = error?.message || "Respons server tidak valid.";
          console.error("Gagal menyimpan paket favorit:", msg);
          setPackFeedback(
            `Gagal menyimpan paket ke server: ${msg}. Periksa koneksi lalu coba lagi.`,
          );
          return;
        }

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
        return;
      }

      // Mode lokal hanya digunakan bila tidak ada sesi login aktif
      const localPackObj = {
        id: existingPackForCategory?.id || `local-${Date.now()}`,
        user_id: accountKey,
        ...packPayload,
        created_at: new Date().toISOString(),
      };
      setFavoritePacks((prev) => [
        localPackObj,
        ...prev.filter(
          (p) => normalizePackCategory(p.pack_name) !== selectedCategory,
        ),
      ]);
      setActivePackCategory(selectedCategory);
      setPackItemsDraft([]);
      setShowPackModal(false);
      setLoggedPackNotice(
        `Paket "${selectedCategory}" tersimpan di perangkat ini.`,
      );
    } catch (err) {
      if (isMountedRef.current && reqEpoch === accountEpochRef.current) {
        console.error("Error simpan paket favorit:", err);
        setPackFeedback(
          "Terjadi gangguan koneksi saat menyimpan paket ke server. Silakan coba lagi.",
        );
      }
    } finally {
      if (isMountedRef.current && reqEpoch === accountEpochRef.current) {
        setIsSavingPack(false);
      }
    }
  };

  const handleRemoveSingleItemFromCategoryPack = async (
    categoryName,
    itemIndexToRemove,
  ) => {
    if (isUpdatingPackRef.current) return;
    isUpdatingPackRef.current = true;
    const reqEpoch = accountEpochRef.current;
    setPackActionError("");
    setLoggedPackNotice("");

    try {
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
        if (effectiveUserId) {
          const failedIds = new Set();
          let lastErrMsg = "";

          for (const p of categoryPacks) {
            if (!String(p.id).startsWith("local-")) {
              const { error } = await supabase
                .from("user_favorite_meal_packs")
                .delete()
                .eq("id", p.id)
                .eq("user_id", effectiveUserId);
              if (
                !isMountedRef.current ||
                reqEpoch !== accountEpochRef.current
              ) {
                return;
              }
              if (error) {
                failedIds.add(p.id);
                lastErrMsg = error.message;
                console.error("Gagal menghapus paket favorit:", error.message);
              }
            }
          }

          if (failedIds.size > 0) {
            setFavoritePacks((prev) =>
              prev.filter(
                (p) =>
                  normalizePackCategory(p.pack_name) !== categoryName ||
                  failedIds.has(p.id),
              ),
            );
            setPackActionError(
              `Gagal menghapus paket di server: ${lastErrMsg}. Silakan coba lagi.`,
            );
            return;
          }
        }

        setFavoritePacks((prev) =>
          prev.filter(
            (p) => normalizePackCategory(p.pack_name) !== categoryName,
          ),
        );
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

      if (effectiveUserId) {
        if (!String(primaryPack.id).startsWith("local-")) {
          const { data: updatedRow, error } = await supabase
            .from("user_favorite_meal_packs")
            .update({
              items: remainingItems,
              total_cal: updatedPrimary.total_cal,
              total_protein: updatedPrimary.total_protein,
              total_carbs: updatedPrimary.total_carbs,
              total_fat: updatedPrimary.total_fat,
            })
            .eq("id", primaryPack.id)
            .eq("user_id", effectiveUserId)
            .select("id")
            .maybeSingle();

          if (!isMountedRef.current || reqEpoch !== accountEpochRef.current) {
            return;
          }
          if (error || !updatedRow) {
            console.error(
              "Gagal memperbarui item paket favorit:",
              error.message,
            );
            setPackActionError(
              `Gagal memperbarui paket di server: ${error.message}. Data tetap dipertahankan.`,
            );
            return;
          }
        }

        const failedDuplicatePacks = [];
        for (const extraPack of categoryPacks.slice(1)) {
          if (!String(extraPack.id).startsWith("local-")) {
            const { error } = await supabase
              .from("user_favorite_meal_packs")
              .delete()
              .eq("id", extraPack.id)
              .eq("user_id", effectiveUserId);
            if (!isMountedRef.current || reqEpoch !== accountEpochRef.current) {
              return;
            }
            if (error) {
              console.error(
                "Gagal membersihkan paket duplikat:",
                error.message,
              );
              failedDuplicatePacks.push(extraPack);
            }
          }
        }

        setFavoritePacks((prev) => [
          updatedPrimary,
          ...failedDuplicatePacks,
          ...prev.filter(
            (p) => normalizePackCategory(p.pack_name) !== categoryName,
          ),
        ]);

        if (failedDuplicatePacks.length > 0) {
          setPackActionError(
            "Item utama terhapus, tetapi sebagian baris duplikat di server belum terbersihkan.",
          );
        }
        return;
      }

      setFavoritePacks((prev) => [
        updatedPrimary,
        ...prev.filter(
          (p) => normalizePackCategory(p.pack_name) !== categoryName,
        ),
      ]);
    } finally {
      if (reqEpoch === accountEpochRef.current) {
        isUpdatingPackRef.current = false;
      }
    }
  };

  const handleLogCategoryPackOneClick = async (categoryName, itemsList) => {
    if (!isVip) {
      if (onRestrictedClick) onRestrictedClick();
      return;
    }
    if (
      isLoggingPackRef.current ||
      !Array.isArray(itemsList) ||
      itemsList.length === 0
    ) {
      return;
    }

    isLoggingPackRef.current = true;
    const reqEpoch = accountEpochRef.current;
    setIsLoggingPackCategory(true);
    setPackActionError("");
    setLoggedPackNotice("");

    const currentDate = getTodayDateString();
    const timeString = getCurrentTimeWIB();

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

        if (error) {
          console.error("Gagal mencatat paket ke Supabase:", error.message);
          if (isMountedRef.current && reqEpoch === accountEpochRef.current) {
            setPackActionError(
              "Gagal menyimpan paket ke server. Silakan coba lagi.",
            );
            setIsLoggingPackCategory(false);
            isLoggingPackRef.current = false;
          }
          return;
        }

        if (Array.isArray(data)) {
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
        if (isMountedRef.current && reqEpoch === accountEpochRef.current) {
          setPackActionError(
            "Terjadi gangguan koneksi saat menyimpan paket. Silakan coba lagi.",
          );
          setIsLoggingPackCategory(false);
          isLoggingPackRef.current = false;
        }
        return;
      }
    }

    if (!isMountedRef.current || reqEpoch !== accountEpochRef.current) return;

    setAllHistoricalLogs((prev) => [...insertedLogs, ...prev]);
    if (setNutritionData) {
      setNutritionData((prev) => ({
        ...prev,
        foodLogs: [
          ...insertedLogs,
          ...(prev?.foodLogs || []).filter(
            (it) => !it.logDate || it.logDate === currentDate,
          ),
        ],
      }));
    }

    window.dispatchEvent(new Event("gym_home_sync"));
    isLoggingPackRef.current = false;
    setIsLoggingPackCategory(false);
    setActiveRightTab("today");
    setLoggedPackNotice(
      `Paket "${categoryName}" (${insertedLogs.length} item) berhasil masuk semua ke Asupan makanan & minuman.`,
    );
  };

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target)) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  // Auto-scroll hanya di dalam box percakapan AI (tidak menarik halaman utama)
  useEffect(() => {
    if (!shouldScrollChatRef.current) return;
    shouldScrollChatRef.current = false;
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTo({
        top: chatScrollRef.current.scrollHeight,
        behavior: "smooth",
      });
    }
  }, [chatMessages, isChatLoading]);

  useEffect(() => {
    if (!showLogModal || selectedFoodItem) {
      setIsSearchingFoods(false);
      return;
    }

    const query = foodName.trim();
    if (query.length < 2) {
      setFoodSuggestions([]);
      setHasSearchedDb(false);
      setDbSearchError("");
      setIsSearchingFoods(false);
      return;
    }

    let active = true;
    const timer = setTimeout(async () => {
      setIsSearchingFoods(true);
      setDbSearchError("");

      const { data, error } = await searchFoodsDataset(query, 100);

      if (active) {
        if (error) {
          setDbSearchError(`Error database: ${error.message}`);
          setFoodSuggestions([]);
        } else {
          setFoodSuggestions(Array.isArray(data) ? data : []);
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
  const isPositiveFinite = (val) => {
    const num = Number(val);
    return Number.isFinite(num) && num > 0;
  };

  const hasCalculated =
    calculatedData !== null &&
    Boolean(calculatedData.gender) &&
    isPositiveFinite(calculatedData.weight) &&
    isPositiveFinite(calculatedData.height) &&
    isPositiveFinite(calculatedData.age) &&
    isPositiveFinite(calculatedData.activity) &&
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

  const rawTotalConsumed = foodLogs.reduce(
    (acc, item) => ({
      cal: acc.cal + (Number(item.cal) || 0),
      protein: acc.protein + (Number(item.protein) || 0),
      carbs: acc.carbs + (Number(item.carbs) || 0),
      fat: acc.fat + (Number(item.fat) || 0),
    }),
    { cal: 0, protein: 0, carbs: 0, fat: 0 },
  );
  const totalConsumed = {
    ...rawTotalConsumed,
    cal: Math.round(rawTotalConsumed.cal),
  };

  const remainingCalories = hasCalculated
    ? targetCalories - totalConsumed.cal
    : 0;

  const persistNutritionChatMessages = useCallback(
    (messages, expectedEpoch) => {
      if (!effectiveUserId) return Promise.resolve({ error: null });
      const epoch = expectedEpoch ?? chatPersistEpochRef.current;
      const targetUserId = effectiveUserId;
      const cleanMessages = (Array.isArray(messages) ? messages : []).filter(
        (msg) => !isLocalErrorMessage(msg),
      );
      const trimmedMessages = cleanMessages.slice(-MAX_SAVED_MESSAGES);

      const runPersist = async () => {
        if (epoch !== chatPersistEpochRef.current) {
          return { error: null };
        }
        const { error } = await supabase.from("user_home_states").upsert(
          {
            user_id: targetUserId,
            nutrition_chat_messages: trimmedMessages,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id" },
        );

        if (error) {
          console.error(
            "Gagal menyimpan riwayat chatbot nutrisi ke Supabase:",
            error.message,
          );
        }

        return { error };
      };

      const nextTask = chatPersistQueueRef.current.then(runPersist, runPersist);
      chatPersistQueueRef.current = nextTask.catch(() => ({ error: null }));
      return nextTask;
    },
    [effectiveUserId],
  );

  // ==================== HAPUS SEMUA RIWAYAT CHAT ====================
  const handleClearAllChatMessages = async () => {
    if (isChatLoadingRef.current || isChatLoading) return;

    const previousMessages = chatMessages;
    const clearVersion = ++chatRequestVersionRef.current;
    const clearAccountEpoch = accountEpochRef.current;
    const clearEpoch = ++chatPersistEpochRef.current;

    setChatActionError("");
    setConfirmClearChat(false);
    setAiIntakeDraft(null);
    setAiDraftError("");
    setAiIntakeNotice("");
    setChatMessages([]);

    const { error } = await persistNutritionChatMessages([], clearEpoch);
    if (
      error &&
      isMountedRef.current &&
      clearVersion === chatRequestVersionRef.current &&
      clearAccountEpoch === accountEpochRef.current
    ) {
      setChatMessages(previousMessages);
      setChatActionError(
        "Gagal menghapus riwayat chat di server. Periksa koneksi lalu coba lagi.",
      );
    }
  };

  // ==================== KIRIM PESAN KE SUPABASE EDGE FUNCTION (KHUSUS VIP) ====================
  const sendMessageToAI = async (messageText) => {
    if (!isVip) {
      if (onRestrictedClick) onRestrictedClick();
      return;
    }
    if (!effectiveUserId) return;
    if (!messageText.trim() || isChatLoadingRef.current) return;

    const userText = messageText.trim().slice(0, MAX_INPUT_LENGTH);
    setChatInput("");
    setConfirmClearChat(false);
    setChatActionError("");
    setAiIntakeNotice("");

    const sendVersion = ++chatRequestVersionRef.current;
    const sendAccountEpoch = accountEpochRef.current;
    const persistEpoch = chatPersistEpochRef.current;
    isChatLoadingRef.current = true;
    setIsChatLoading(true);

    const historyPayload = chatMessages
      .filter((msg) => !isLocalErrorMessage(msg))
      .map((msg) => {
        if (msg.sender !== "ai") return msg;
        const cleanText = stripHiddenNutritionTag(msg.text);
        const items = extractNutritionItemsFromAiReply(msg.text);
        if (items.length === 0) return { ...msg, text: cleanText };
        const summary = items
          .map(
            (it) =>
              `${it.name}: ${it.cal} kkal, P ${it.protein}g, K ${it.carbs}g, L ${it.fat}g`,
          )
          .join("; ");
        return {
          ...msg,
          text: cleanText ? `${cleanText}\n(${summary})` : summary,
        };
      })
      .filter((msg) => String(msg.text || "").trim().length > 0)
      .slice(-MAX_CONTEXT_MESSAGES);

    const messagesWithUser = [
      ...chatMessages,
      { sender: "user", text: userText },
    ];

    shouldScrollChatRef.current = true;
    setChatMessages(messagesWithUser);
    void persistNutritionChatMessages(messagesWithUser, persistEpoch);

    // Kirim selisih bertanda (negatif = surplus/melebihi target) agar konteks AI akurat
    const nutritionContext = hasCalculated
      ? {
          hasCalculated: true,
          targetCalories,
          targetProtein: targetProteinGrams,
          targetCarbs: targetCarbsGrams,
          targetFat: targetFatGrams,
          consumedCalories: Math.round(totalConsumed.cal),
          consumedProtein: Math.round(totalConsumed.protein * 10) / 10,
          consumedCarbs: Math.round(totalConsumed.carbs * 10) / 10,
          consumedFat: Math.round(totalConsumed.fat * 10) / 10,
          remainingCalories:
            Math.round((targetCalories - totalConsumed.cal) * 10) / 10,
          remainingProtein:
            Math.round((targetProteinGrams - totalConsumed.protein) * 10) / 10,
          remainingCarbs:
            Math.round((targetCarbsGrams - totalConsumed.carbs) * 10) / 10,
          remainingFat:
            Math.round((targetFatGrams - totalConsumed.fat) * 10) / 10,
        }
      : foodLogs.length > 0
        ? {
            hasCalculated: false,
            consumedCalories: Math.round(totalConsumed.cal),
            consumedProtein: Math.round(totalConsumed.protein * 10) / 10,
            consumedCarbs: Math.round(totalConsumed.carbs * 10) / 10,
            consumedFat: Math.round(totalConsumed.fat * 10) / 10,
          }
        : null;

    try {
      const { data, error } = await supabase.functions.invoke(
        EDGE_FUNCTION_NAME,
        {
          body: {
            message: userText,
            history: historyPayload,
            nutritionContext,
          },
        },
      );

      if (
        !isMountedRef.current ||
        sendVersion !== chatRequestVersionRef.current ||
        sendAccountEpoch !== accountEpochRef.current
      ) {
        return;
      }

      if (error) {
        let serverMessage = null;
        try {
          const errBody = await error.context?.json?.();
          serverMessage = errBody?.error || null;
          if (typeof errBody?.remaining === "number") {
            setRemainingQuota(errBody.remaining);
          }
        } catch {
          serverMessage = null;
        }
        throw new Error(serverMessage || error.message || "Request gagal.");
      }

      if (data?.error) {
        if (typeof data?.remaining === "number") {
          setRemainingQuota(data.remaining);
        }
        throw new Error(data.error);
      }

      if (typeof data?.remaining === "number") {
        setRemainingQuota(data.remaining);
      }

      const trimmedReply = String(data?.reply || "").trim();
      const aiIsError = Boolean(data?.isError) || !trimmedReply;
      const aiReply =
        trimmedReply || "Maaf, tidak dapat memproses jawaban saat ini.";

      const nextMessages = [
        ...messagesWithUser,
        {
          sender: "ai",
          text: aiReply,
          ...(aiIsError ? { isError: true } : {}),
        },
      ];
      shouldScrollChatRef.current = true;
      setChatMessages(nextMessages);
      if (!aiIsError) {
        void persistNutritionChatMessages(nextMessages, persistEpoch);
      }
    } catch (error) {
      if (
        !isMountedRef.current ||
        sendVersion !== chatRequestVersionRef.current ||
        sendAccountEpoch !== accountEpochRef.current
      ) {
        return;
      }
      console.error("Nutrition Chatbot Error:", error);
      const errorMsg =
        error?.message && !/failed to send|edge function/i.test(error.message)
          ? error.message
          : "Maaf, terjadi kendala koneksi ke server AI. Silakan coba beberapa saat lagi.";

      // Ditandai isError: true agar tidak ikut disimpan ke Supabase maupun history AI
      shouldScrollChatRef.current = true;
      setChatMessages((prev) => [
        ...prev,
        { sender: "ai", text: errorMsg, isError: true },
      ]);
    } finally {
      if (
        isMountedRef.current &&
        sendVersion === chatRequestVersionRef.current &&
        sendAccountEpoch === accountEpochRef.current
      ) {
        isChatLoadingRef.current = false;
        setIsChatLoading(false);
      }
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
    const extracted = extractNutritionPayloadFromAiReply(aiReplyText);
    if (extracted.items.length === 0) return;
    setAiIntakeDraft({
      mealTime: extracted.mealTime || "Sarapan",
      items: extracted.items,
    });
  };

  const handleConfirmSaveAiIntake = async () => {
    if (!aiIntakeDraft || isSavingAiIntake) return;
    const chosenItems = aiIntakeDraft.items.filter((it) => it.selected);
    if (chosenItems.length === 0) return;

    const isValidNonNeg = (val) =>
      String(val ?? "").trim() !== "" &&
      Number.isFinite(Number(val)) &&
      Number(val) >= 0;

    const hasInvalidField = chosenItems.some(
      (it) =>
        !String(it.name || "").trim() ||
        !isValidNonNeg(it.cal) ||
        !isValidNonNeg(it.protein) ||
        !isValidNonNeg(it.carbs) ||
        !isValidNonNeg(it.fat),
    );

    if (hasInvalidField) {
      setAiDraftError(
        "Wajib mengisi Nama Makanan serta angka non-negatif untuk Kalori, Protein, Karbohidrat, dan Lemak sebelum memasukkan ke asupan harian.",
      );
      return;
    }

    const reqEpoch = accountEpochRef.current;
    setAiDraftError("");
    setIsSavingAiIntake(true);
    const chosenMealTime = aiIntakeDraft.mealTime;
    const currentDate = getTodayDateString();
    const timeString = getCurrentTimeWIB();

    const rowsToInsert = chosenItems.map((item) => ({
      user_id: effectiveUserId,
      log_date: currentDate,
      name: String(item.name).trim(),
      meal_time: chosenMealTime,
      type: item.type || "makanan",
      cal: Math.round(Number(item.cal) || 0),
      protein: Math.round((Number(item.protein) || 0) * 10) / 10,
      carbs: Math.round((Number(item.carbs) || 0) * 10) / 10,
      fat: Math.round((Number(item.fat) || 0) * 10) / 10,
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

        if (error) {
          console.error("Gagal menyimpan hasil AI ke Supabase:", error.message);
          if (isMountedRef.current && reqEpoch === accountEpochRef.current) {
            setAiDraftError(
              "Gagal menyimpan ke server. Periksa koneksi lalu coba lagi.",
            );
            setIsSavingAiIntake(false);
          }
          return;
        }

        if (Array.isArray(data)) {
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
        if (isMountedRef.current && reqEpoch === accountEpochRef.current) {
          setAiDraftError("Terjadi kendala koneksi. Silakan coba lagi.");
          setIsSavingAiIntake(false);
        }
        return;
      }
    }

    if (!isMountedRef.current || reqEpoch !== accountEpochRef.current) return;

    setAllHistoricalLogs((prev) => [...savedItems, ...prev]);
    if (setNutritionData) {
      setNutritionData((prev) => ({
        ...prev,
        foodLogs: [
          ...savedItems,
          ...(prev?.foodLogs || []).filter(
            (it) => !it.logDate || it.logDate === currentDate,
          ),
        ],
      }));
    }

    window.dispatchEvent(new Event("gym_home_sync"));
    setIsSavingAiIntake(false);
    setAiIntakeDraft(null);
    setActiveRightTab("today");
    setAiIntakeNotice(
      `${savedItems.length} menu dari AI berhasil masuk ke Asupan makanan & minuman (${chosenMealTime}).`,
    );
  };

  // ==================== HANDLER SUBMIT DATA TUBUH ====================
  const handleCalculateSubmit = async (e) => {
    e.preventDefault();

    if (
      !formData.gender ||
      !isPositiveFinite(formData.weight) ||
      !isPositiveFinite(formData.height) ||
      !isPositiveFinite(formData.age) ||
      !isPositiveFinite(formData.activity) ||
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

    if (effectiveUserId) {
      const reqEpoch = accountEpochRef.current;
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
        if (!isMountedRef.current || reqEpoch !== accountEpochRef.current) {
          return;
        }
        if (error) {
          setFormError(
            `Target terhitung, tetapi gagal tersinkron ke cloud: ${error.message}`,
          );
        }
      } catch (err) {
        if (!isMountedRef.current || reqEpoch !== accountEpochRef.current) {
          return;
        }
        console.error("Gagal menyimpan profil nutrisi ke Supabase:", err);
        setFormError(
          "Target terhitung, tetapi gagal tersinkron ke cloud karena kendala koneksi.",
        );
      } finally {
        if (isMountedRef.current && reqEpoch === accountEpochRef.current) {
          setIsSavingProfile(false);
        }
      }
    }

    window.dispatchEvent(new Event("gym_home_sync"));
  };

  // ==================== HANDLER RESET (DENGAN KONFIRMASI & CEK ERROR SUPABASE) ====================
  const handleReset = async () => {
    if (isResetting) return;

    const currentDate = getTodayDateString();
    setFormError("");
    setJournalActionError("");

    let profileCleared = true;
    let logsCleared = true;

    if (effectiveUserId) {
      setIsResetting(true);
      try {
        const [profileRes, logsRes] = await Promise.all([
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

        profileCleared = !profileRes.error;
        logsCleared = !logsRes.error;

        if (!profileCleared || !logsCleared) {
          const errParts = [];
          if (profileRes.error) {
            errParts.push(`profil (${profileRes.error.message})`);
            console.error(
              "Gagal menghapus profil nutrisi:",
              profileRes.error.message,
            );
          }
          if (logsRes.error) {
            errParts.push(`asupan hari ini (${logsRes.error.message})`);
            console.error(
              "Gagal menghapus log makanan hari ini:",
              logsRes.error.message,
            );
          }
          setFormError(
            `Gagal mereset ${errParts.join(" dan ")} di server. Silakan coba lagi.`,
          );
        }
      } catch (err) {
        console.error("Gagal menghapus data nutrisi di Supabase:", err);
        setFormError(
          "Terjadi gangguan koneksi saat mereset data. Silakan coba lagi.",
        );
        setConfirmReset(false);
        setIsResetting(false);
        return;
      } finally {
        if (isMountedRef.current) {
          setIsResetting(false);
        }
      }
    }

    if (profileCleared) {
      setFormData(EMPTY_FORM);
      setCalculatedData(null);
    }
    if (logsCleared) {
      setAllHistoricalLogs((prev) =>
        prev.filter((item) => item.logDate !== currentDate),
      );
    }

    if (setNutritionData && (profileCleared || logsCleared)) {
      setNutritionData((prev) => ({
        ...prev,
        ...(profileCleared
          ? {
              targetCalories: 0,
              targetProtein: 0,
              targetCarbs: 0,
              targetFat: 0,
              profile: null,
            }
          : {}),
        ...(logsCleared ? { foodLogs: [] } : {}),
      }));
    }

    setConfirmReset(false);
    if (profileCleared || logsCleared) {
      window.dispatchEvent(new Event("gym_home_sync"));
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

    const parsedQty = parseFloat(portionQty);
    if (!Number.isFinite(parsedQty) || parsedQty < 0.1) {
      setDatasetError("Jumlah porsi wajib berupa angka minimal 0.1.");
      return;
    }

    const reqEpoch = accountEpochRef.current;
    setJournalActionError("");
    const currentDate = getTodayDateString();
    const timeString = getCurrentTimeWIB();

    const lockedNutrition = computeNutritionFromBase100(
      selectedFoodItem,
      parsedQty,
      portionUnit,
      logType,
    );

    const safeQty = parsedQty;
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

        if (error) {
          console.error(
            "Gagal menyimpan catatan makanan ke Supabase:",
            error.message,
          );
          if (isMountedRef.current && reqEpoch === accountEpochRef.current) {
            setDatasetError("Gagal menyimpan ke server. Silakan coba lagi.");
            setIsSavingLog(false);
          }
          return;
        }

        if (insertedRow) {
          savedLog = {
            ...savedLog,
            id: insertedRow.id,
          };
        }
      } catch (err) {
        console.error("Gagal menyimpan catatan makanan ke Supabase:", err);
        if (isMountedRef.current && reqEpoch === accountEpochRef.current) {
          setDatasetError("Terjadi gangguan koneksi. Silakan coba lagi.");
          setIsSavingLog(false);
        }
        return;
      } finally {
        if (isMountedRef.current && reqEpoch === accountEpochRef.current) {
          setIsSavingLog(false);
        }
      }
    }

    if (!isMountedRef.current || reqEpoch !== accountEpochRef.current) return;

    setAllHistoricalLogs((prev) => [savedLog, ...prev]);
    if (setNutritionData) {
      setNutritionData((prev) => ({
        ...prev,
        foodLogs: [
          savedLog,
          ...(prev?.foodLogs || []).filter(
            (it) => !it.logDate || it.logDate === currentDate,
          ),
        ],
      }));
    }

    window.dispatchEvent(new Event("gym_home_sync"));
    resetLogForm();
    setShowLogModal(false);
  };

  const handleDeleteLog = async (id) => {
    const reqEpoch = accountEpochRef.current;
    setJournalActionError("");
    const removedLog =
      allHistoricalLogs.find((item) => item.id === id) ||
      foodLogs.find((item) => item.id === id);

    setAllHistoricalLogs((prev) => prev.filter((item) => item.id !== id));
    if (setNutritionData) {
      setNutritionData((prev) => ({
        ...prev,
        foodLogs: (prev?.foodLogs || []).filter((item) => item.id !== id),
      }));
    }

    if (effectiveUserId) {
      try {
        const { data: deletedRow, error } = await supabase
          .from("user_food_logs")
          .delete()
          .eq("id", id)
          .eq("user_id", effectiveUserId)
          .select("id")
          .maybeSingle();

        if (error) throw error;
        if (!deletedRow) {
          throw new Error("Data tidak ditemukan atau akses ditolak.");
        }
      } catch (err) {
        console.error("Gagal menghapus catatan makanan di Supabase:", err);
        if (
          removedLog &&
          isMountedRef.current &&
          reqEpoch === accountEpochRef.current
        ) {
          setAllHistoricalLogs((prev) =>
            prev.some((item) => item.id === id) ? prev : [removedLog, ...prev],
          );
          if (setNutritionData && removedLog.logDate === getTodayDateString()) {
            setNutritionData((prev) => {
              const currentLogs = prev?.foodLogs || [];
              return currentLogs.some((item) => item.id === id)
                ? prev
                : { ...prev, foodLogs: [removedLog, ...currentLogs] };
            });
          }
          setJournalActionError(
            "Gagal menghapus catatan di server. Data dikembalikan, silakan coba lagi.",
          );
        }
        return;
      }
    }

    if (reqEpoch !== accountEpochRef.current) return; // <-- taruh di sini
    window.dispatchEvent(new Event("gym_home_sync"));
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
      {/* Animasi ringan per bagian tanpa mengubah layout/warna UI */}
      <style>{`
        @keyframes nutriFadeUp {
          from { opacity: 0; transform: translateY(14px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes nutriTabIn {
          from { opacity: 0; transform: translateY(8px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes nutriMsgIn {
          from { opacity: 0; transform: translateY(6px) scale(0.985); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes nutriFadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes nutriModalPop {
          from { opacity: 0; transform: translateY(12px) scale(0.96); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes nutriDropIn {
          from { opacity: 0; transform: translateY(-4px) scale(0.99); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes nutriBarGrow {
          from { transform: scaleY(0); }
          to { transform: scaleY(1); }
        }
        .nutri-fade-up { animation: nutriFadeUp 0.45s cubic-bezier(0.22, 1, 0.36, 1) backwards; }
        .nutri-tab-in { animation: nutriTabIn 0.28s cubic-bezier(0.22, 1, 0.36, 1) backwards; }
        .nutri-msg-in { animation: nutriMsgIn 0.24s cubic-bezier(0.22, 1, 0.36, 1) backwards; }
        .nutri-modal-backdrop { animation: nutriFadeIn 0.2s ease-out backwards; }
        .nutri-modal-card { animation: nutriModalPop 0.26s cubic-bezier(0.22, 1, 0.36, 1) backwards; }
        .nutri-dropdown-in { animation: nutriDropIn 0.16s ease-out backwards; }
        .nutri-bar-grow { transform-origin: bottom; animation: nutriBarGrow 0.55s cubic-bezier(0.22, 1, 0.36, 1) backwards; }
        @media (prefers-reduced-motion: reduce) {
          .nutri-fade-up, .nutri-tab-in, .nutri-msg-in, .nutri-modal-backdrop, .nutri-modal-card, .nutri-dropdown-in, .nutri-bar-grow {
            animation: none !important;
          }
        }
      `}</style>

      {/* HEADER SECTION */}
      <div
        className="nutri-fade-up flex flex-col sm:flex-row sm:items-end justify-between gap-4"
        style={{ animationDelay: "0ms" }}
      >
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
              disabled={isResetting}
              onClick={() => setConfirmReset(true)}
              className="bg-white hover:bg-stone-100 border border-stone-200/80 text-stone-600 px-3.5 py-2 rounded-full text-xs font-bold shadow-2xs transition-all cursor-pointer active:scale-95 disabled:opacity-50"
            >
              Reset
            </button>
          )}
          <div className="bg-white border border-stone-200/80 text-stone-700 px-4 py-2 rounded-full text-xs font-bold shadow-2xs">
            {new Date().toLocaleDateString("id-ID", {
              timeZone: APP_TIMEZONE,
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
          <div
            className="nutri-fade-up relative z-20 bg-white rounded-3xl p-6 sm:p-7 shadow-xs border border-stone-200/80 space-y-5"
            style={{ animationDelay: "60ms" }}
          >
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
                  className={`py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer active:scale-[0.98] ${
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
                  className={`py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer active:scale-[0.98] ${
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
                        className={`py-2.5 px-2 rounded-full text-xs font-bold transition-all cursor-pointer border active:scale-[0.97] ${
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
                <p className="nutri-msg-in text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2 font-medium">
                  {formError}
                </p>
              )}

              <button
                type="submit"
                disabled={isSavingProfile}
                className="w-full bg-[#0e4d35] hover:bg-[#093625] text-white font-bold text-xs py-3.5 rounded-2xl shadow-sm transition-all cursor-pointer active:scale-[0.985] mt-2 disabled:opacity-60"
              >
                {isSavingProfile ? "Menyimpan..." : "Hitung kebutuhan saya"}
              </button>
            </form>
          </div>

          {/* KARTU VIP (JIKA FREE) ATAU PAKET MENU FAVORIT 1-KLIK TERPISAH PER WAKTU MAKAN (JIKA VIP) */}
          {!isVip ? (
            <div
              className="nutri-fade-up relative z-10 bg-[#0e382b] text-white rounded-3xl p-6 sm:p-7 border border-emerald-950 shadow-md space-y-4"
              style={{ animationDelay: "120ms" }}
            >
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
                className="w-full bg-[#D4AF37] hover:bg-[#c29f30] text-stone-950 font-bold text-xs py-3.5 rounded-2xl shadow-sm transition-all cursor-pointer active:scale-[0.985]"
              >
                Upgrade ke VIP
              </button>
            </div>
          ) : (
            <div
              className="nutri-fade-up relative z-10 bg-white rounded-3xl p-6 border border-stone-200/80 shadow-xs space-y-4"
              style={{ animationDelay: "120ms" }}
            >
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
                    setPackActionError("");
                    setPackNameInput(activePackCategory);
                    setPackSearchQuery("");
                    setPackSearchResults([]);
                    setPackSearchError("");
                    setHasSearchedPackDb(false);
                    setShowPackModal(true);
                  }}
                  className="bg-[#E3F1EA] hover:bg-[#0e4d35] text-[#0e4d35] hover:text-white font-bold text-xs px-3.5 py-2 rounded-full transition-all cursor-pointer active:scale-95 shrink-0"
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
                      className={`py-2 px-2 rounded-xl text-[11px] font-bold transition-all cursor-pointer text-center active:scale-[0.97] ${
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

              {packActionError && (
                <div className="nutri-msg-in bg-red-50 border border-red-200 text-red-700 rounded-2xl px-3.5 py-2.5 text-[11px] font-semibold flex items-center justify-between gap-2">
                  <span>{packActionError}</span>
                  <button
                    type="button"
                    onClick={() => setPackActionError("")}
                    className="text-[10px] font-bold underline shrink-0 cursor-pointer"
                  >
                    Tutup
                  </button>
                </div>
              )}

              {loggedPackNotice && (
                <div className="nutri-msg-in bg-[#E3F1EA] border border-emerald-200 text-[#0e4d35] rounded-2xl px-3.5 py-2.5 text-[11px] font-semibold flex items-center justify-between gap-2">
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

              <div key={activePackCategory} className="nutri-tab-in">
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
                        setPackActionError("");
                        setPackNameInput(activePackCategory);
                        setPackSearchQuery("");
                        setPackSearchResults([]);
                        setPackSearchError("");
                        setHasSearchedPackDb(false);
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
                          className="bg-white px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-2 border border-stone-200/60 transition-transform duration-200 hover:-translate-y-0.5"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-stone-900 truncate">
                              {item.name} ({item.qty} {item.unit})
                            </p>
                            <p className="text-[10px] text-stone-500">
                              {item.cal} kkal | P {item.protein}g | K{" "}
                              {item.carbs}g | L {item.fat}g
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
                        P {Math.round(activeCategoryTotals.protein * 10) / 10}g
                        | K {Math.round(activeCategoryTotals.carbs * 10) / 10}g
                        | L {Math.round(activeCategoryTotals.fat * 10) / 10}g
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
                      className="w-full bg-[#0e4d35] hover:bg-[#093625] text-white text-xs font-bold py-3 rounded-2xl shadow-2xs cursor-pointer transition-all active:scale-[0.985] disabled:opacity-50"
                    >
                      {isLoggingPackCategory
                        ? "Memasukkan semua menu..."
                        : `Catat ke Asupan (${activePackCategory})`}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* ==================== KOLOM KANAN (HASIL, JURNAL, RIWAYAT PERMANEN & AI) ==================== */}
        <div className="lg:col-span-7 space-y-5">
          {/* BANNER UTAMA TARGET KALORI */}
          <div
            className="nutri-fade-up bg-[#E3F1EA] rounded-3xl p-6 sm:p-7 border border-emerald-200/70 flex flex-col sm:flex-row items-center justify-between gap-6 shadow-xs"
            style={{ animationDelay: "80ms" }}
          >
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
                    className={`border text-[11px] font-semibold px-3.5 py-1 rounded-full transition-colors ${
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
            <div
              className="nutri-fade-up bg-white p-5 rounded-3xl border border-stone-200/80 shadow-xs space-y-3 transition-transform duration-200 hover:-translate-y-0.5"
              style={{ animationDelay: "130ms" }}
            >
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

            <div
              className="nutri-fade-up bg-white p-5 rounded-3xl border border-stone-200/80 shadow-xs space-y-3 transition-transform duration-200 hover:-translate-y-0.5"
              style={{ animationDelay: "180ms" }}
            >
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

            <div
              className="nutri-fade-up bg-white p-5 rounded-3xl border border-stone-200/80 shadow-xs space-y-3 transition-transform duration-200 hover:-translate-y-0.5"
              style={{ animationDelay: "230ms" }}
            >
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
          <div
            className="nutri-fade-up bg-white p-6 rounded-3xl border border-stone-200/80 shadow-xs space-y-4"
            style={{ animationDelay: "190ms" }}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="bg-[#F4F2EC] p-1 rounded-full inline-flex self-start">
                <button
                  type="button"
                  onClick={() => setActiveRightTab("today")}
                  className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer active:scale-95 ${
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
                  className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer active:scale-95 flex items-center gap-1.5 ${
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
                className="bg-[#0e4d35] hover:bg-[#093625] text-white font-bold text-xs px-4 py-2.5 rounded-full shadow-2xs transition-all cursor-pointer active:scale-95 self-start sm:self-auto"
              >
                + Catat Asupan
              </button>
            </div>

            <div key={activeRightTab} className="nutri-tab-in">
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

                  {journalActionError && (
                    <div className="nutri-msg-in bg-red-50 border border-red-200 text-red-700 rounded-2xl px-3.5 py-2.5 text-[11px] font-semibold flex items-center justify-between gap-2">
                      <span>{journalActionError}</span>
                      <button
                        type="button"
                        onClick={() => setJournalActionError("")}
                        className="text-[10px] font-bold underline shrink-0 cursor-pointer"
                      >
                        Tutup
                      </button>
                    </div>
                  )}

                  <div className="space-y-2.5 max-h-64 overflow-y-auto overscroll-contain pr-1">
                    {foodLogs.length === 0 ? (
                      <div className="p-6 text-center bg-[#F4F2EC] rounded-2xl">
                        <p className="text-xs text-stone-500 font-medium">
                          Belum ada asupan makanan atau minuman yang dicatat
                          hari ini.
                        </p>
                      </div>
                    ) : (
                      foodLogs.map((item) => (
                        <div
                          key={item.id}
                          className="nutri-msg-in px-4 py-3.5 bg-[#F4F2EC] rounded-2xl flex items-center justify-between gap-3 transition-transform duration-200 hover:-translate-y-0.5"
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
                              {item.time} | P {item.protein}g | K {item.carbs}g
                              | L {item.fat}g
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
                          setCollapsedSearchDates({});
                          setShowRincianModal(true);
                        }}
                        className="px-3.5 py-1.5 rounded-full text-[11px] font-bold border bg-white border-[#0e4d35] text-[#0e4d35] hover:bg-[#E3F1EA] transition-all cursor-pointer active:scale-95"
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
                      {sevenDaysChartSeries.map((dayObj, idx) => {
                        const heightPct =
                          dayObj.totalCal > 0
                            ? Math.max(
                                10,
                                Math.min(
                                  100,
                                  Math.round(
                                    (dayObj.totalCal / maxSevenDayCalories) *
                                      100,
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
                              {dayObj.totalCal > 0
                                ? Math.round(dayObj.totalCal).toLocaleString(
                                    "id-ID",
                                  )
                                : "0"}
                            </span>
                            <div className="w-7 sm:w-8 h-24 bg-white rounded-xl flex items-end overflow-hidden p-0.5 border border-stone-200/60">
                              {heightPct > 0 && (
                                <div
                                  className={`nutri-bar-grow w-full rounded-lg transition-all duration-500 ${
                                    isOver ? "bg-[#D4AF37]" : "bg-[#0e4d35]"
                                  }`}
                                  style={{
                                    height: `${heightPct}%`,
                                    animationDelay: `${idx * 45}ms`,
                                  }}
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
          </div>

          {/* ==================== KONSULTASI AI (CHATBOT + MASUKKAN KE ASUPAN + ICON SAMPAH) ==================== */}
          <div
            className="nutri-fade-up bg-white p-6 rounded-3xl border border-stone-200/80 shadow-xs space-y-4"
            style={{ animationDelay: "240ms" }}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-2xl bg-white border border-emerald-200/80 shadow-2xs p-1 flex items-center justify-center shrink-0 overflow-hidden">
                  <img
                    src={LOGO_SRC}
                    alt="Logo GYM"
                    onError={(e) => {
                      e.currentTarget.style.display = "none";
                      if (e.currentTarget.nextElementSibling) {
                        e.currentTarget.nextElementSibling.style.display =
                          "flex";
                      }
                    }}
                    className="w-full h-full object-contain"
                  />
                  <span
                    style={{ display: "none" }}
                    className="w-full h-full bg-[#E3F1EA] text-[#0e4d35] rounded-xl items-center justify-center text-xs font-extrabold"
                  >
                    AI
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                    KONSULTASI AI
                    {remainingQuota !== null
                      ? ` • SISA ${remainingQuota} PESAN HARI INI`
                      : ""}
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
                chatMessages.length > 0 && (
                  <button
                    type="button"
                    disabled={isChatLoading}
                    onClick={() => {
                      setChatActionError("");
                      setConfirmClearChat(true);
                    }}
                    title="Hapus semua chat"
                    aria-label="Hapus semua chat"
                    className="p-2 rounded-full bg-stone-100 hover:bg-red-50 text-stone-500 hover:text-red-600 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed active:scale-95"
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="w-4 h-4"
                      aria-hidden="true"
                    >
                      <path d="M3 6h18" />
                      <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
                      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                      <line x1="10" y1="11" x2="10" y2="17" />
                      <line x1="14" y1="11" x2="14" y2="17" />
                    </svg>
                  </button>
                )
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
                  className="bg-[#0e4d35] hover:bg-[#093625] text-white font-bold text-xs px-4 py-2.5 rounded-full cursor-pointer transition-all active:scale-95"
                >
                  Upgrade ke VIP untuk Akses AI
                </button>
              </div>
            ) : (
              <>
                {chatActionError && (
                  <div className="nutri-msg-in bg-red-50 border border-red-200 text-red-700 rounded-2xl px-3.5 py-2.5 text-[11px] font-semibold flex items-center justify-between gap-2">
                    <span>{chatActionError}</span>
                    <button
                      type="button"
                      onClick={() => setChatActionError("")}
                      className="text-[10px] font-bold underline shrink-0 cursor-pointer"
                    >
                      Tutup
                    </button>
                  </div>
                )}

                {aiIntakeNotice && (
                  <div className="nutri-msg-in bg-[#E3F1EA] border border-emerald-200 text-[#0e4d35] rounded-2xl px-3.5 py-2.5 text-[11px] font-semibold flex items-center justify-between gap-2">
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

                {/* AREA PERCAKAPAN AI */}
                {(chatMessages.length > 0 ||
                  isChatLoading ||
                  aiIntakeDraft) && (
                  <div className="nutri-tab-in bg-[#F4F2EC] rounded-2xl p-4 space-y-4">
                    {(chatMessages.length > 0 || isChatLoading) && (
                      <div
                        ref={chatScrollRef}
                        className="max-h-72 overflow-y-auto overscroll-contain space-y-3 pr-1 text-xs"
                      >
                        {chatMessages.map((msg, index) => {
                          const aiNutritionItems =
                            msg.sender === "ai" && !isLocalErrorMessage(msg)
                              ? extractNutritionItemsFromAiReply(msg.text)
                              : [];

                          return (
                            <div
                              key={index}
                              className={`nutri-msg-in flex ${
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
                                <FormatChatMessage
                                  text={msg.text}
                                  isUser={msg.sender === "user"}
                                />

                                {aiNutritionItems.length > 0 && (
                                  <div className="pt-2 border-t border-stone-100 space-y-2">
                                    <div className="space-y-1">
                                      {aiNutritionItems.map((it, itemIdx) => (
                                        <div
                                          key={`${it.name}-${itemIdx}`}
                                          className="bg-[#F4F2EC] px-2.5 py-1.5 rounded-xl text-[10px] font-semibold text-stone-700 flex flex-wrap items-center justify-between gap-1"
                                        >
                                          <span className="font-bold text-stone-900">
                                            {it.name}
                                          </span>
                                          <span>
                                            <strong className="text-[#0e4d35]">
                                              {it.cal} kkal
                                            </strong>{" "}
                                            | P {it.protein}g | K {it.carbs}g |
                                            L {it.fat}g
                                          </span>
                                        </div>
                                      ))}
                                    </div>
                                    <div className="flex items-center justify-end">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handlePrepareAiToIntake(msg.text)
                                        }
                                        className="bg-[#E3F1EA] hover:bg-[#0e4d35] text-[#0e4d35] hover:text-white text-[11px] font-bold px-3 py-1.5 rounded-full transition-colors cursor-pointer active:scale-95"
                                      >
                                        + Masukkan ke Asupan Harian
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}

                        {isChatLoading && (
                          <div className="flex justify-start">
                            <div className="bg-white text-stone-400 px-3.5 py-2.5 rounded-2xl text-xs animate-pulse shadow-2xs">
                              AI sedang mengetik...
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* KARTU KONFIRMASI MEMASUKKAN HASIL AI KE ASUPAN HARIAN */}
                    {aiIntakeDraft && (
                      <div className="nutri-msg-in bg-white border border-emerald-200 rounded-2xl p-4 space-y-3 shadow-xs">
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

                        <div className="space-y-2.5 max-h-60 overflow-y-auto overscroll-contain">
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
                                    KALORI (KKAL) *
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
                                    KARBOHIDRAT (G) *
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
                          className="w-full bg-[#0e4d35] hover:bg-[#093625] text-white font-bold text-xs py-2.5 rounded-2xl transition-all cursor-pointer active:scale-[0.985] disabled:opacity-50"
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
                    maxLength={MAX_INPUT_LENGTH}
                    disabled={isChatLoading}
                    placeholder="Tanyakan kalori, protein, karbo, lemak makananmu..."
                    className="flex-1 bg-[#F4F2EC] border border-transparent focus:border-[#0e4d35] focus:bg-white rounded-2xl px-4 py-3 text-xs text-stone-800 placeholder-stone-400 focus:outline-none font-medium transition-all disabled:opacity-60"
                  />
                  <button
                    type="submit"
                    disabled={isChatLoading || !chatInput.trim()}
                    className="bg-[#0e4d35] hover:bg-[#093625] text-white font-bold text-xs px-5 py-3 rounded-2xl transition-all active:scale-95 disabled:opacity-50 cursor-pointer shrink-0"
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
        <div
          className="nutri-modal-backdrop fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowRincianModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="rincian-nutrition-title"
            className="nutri-modal-card bg-white rounded-3xl max-w-3xl w-full p-6 sm:p-7 space-y-5 shadow-2xl border border-stone-100 max-h-[90vh] overflow-y-auto overscroll-contain"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-stone-100 pb-3.5">
              <div>
                <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
                  RIWAYAT NUTRISI PERMANEN (VIP)
                </span>
                <h3
                  id="rincian-nutrition-title"
                  className="text-xl font-serif font-bold text-stone-900"
                >
                  Rincian grafik per hari, tanggal &amp; tahun serta riwayat
                  asupan
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowRincianModal(false)}
                className="px-3.5 py-1.5 rounded-full bg-stone-100 text-stone-600 hover:bg-stone-200 text-xs font-bold cursor-pointer active:scale-95 shrink-0"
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
                onChange={(e) => {
                  setRincianSearchQuery(e.target.value);
                  setCollapsedSearchDates({});
                }}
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
                  {rincianChartSeries.map((dayObj, idx) => {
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
                              className={`nutri-bar-grow w-full rounded-lg transition-all duration-500 ${
                                isOver ? "bg-[#D4AF37]" : "bg-[#0e4d35]"
                              }`}
                              style={{
                                height: `${heightPct}%`,
                                animationDelay: `${Math.min(idx, 10) * 35}ms`,
                              }}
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

            <div className="space-y-2.5 max-h-80 overflow-y-auto overscroll-contain pr-1">
              {filteredRincianDatesDesc.length === 0 ? (
                <div className="p-6 text-center bg-[#F4F2EC] rounded-2xl">
                  <p className="text-xs text-stone-500 font-medium">
                    Tidak ada catatan riwayat yang cocok dengan pencarianmu.
                  </p>
                </div>
              ) : (
                filteredRincianDatesDesc.map((dateKey) => {
                  const dayGroup = groupedByDateMap[dateKey];
                  const isExpanded = trimmedRincianSearch
                    ? !collapsedSearchDates[dateKey]
                    : expandedHistoryDate === dateKey;
                  return (
                    <div
                      key={dateKey}
                      className="bg-[#F4F2EC] rounded-2xl overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (trimmedRincianSearch) {
                            setCollapsedSearchDates((prev) => ({
                              ...prev,
                              [dateKey]: !prev[dateKey],
                            }));
                          } else {
                            setExpandedHistoryDate((prev) =>
                              prev === dateKey ? null : dateKey,
                            );
                          }
                        }}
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
                        <div className="nutri-tab-in px-4 pb-3.5 pt-1 border-t border-stone-200/70 space-y-1.5">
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
        <div
          className="nutri-modal-backdrop fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => {
            if (!isSavingPack) setShowPackModal(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pack-modal-title"
            className="nutri-modal-card bg-white rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl border border-stone-100 max-h-[90vh] overflow-y-auto overscroll-contain"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div>
                <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
                  PAKET MENU FAVORIT VIP
                </span>
                <h3
                  id="pack-modal-title"
                  className="text-lg font-serif font-bold text-stone-900"
                >
                  Susun paket 1-klik dari dataset
                </h3>
              </div>
              <button
                type="button"
                disabled={isSavingPack}
                onClick={() => setShowPackModal(false)}
                className="px-3 py-1 rounded-full bg-stone-100 text-stone-600 hover:bg-stone-200 text-xs font-bold cursor-pointer active:scale-95 disabled:opacity-50"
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
                  className="w-full bg-[#F4F2EC] border border-transparent focus:border-[#0e4d35] focus:bg-white rounded-2xl px-4 py-2.5 text-xs font-bold text-stone-800 focus:outline-none transition-all"
                />

                {isSearchingPackFood && (
                  <p className="text-[10px] text-stone-400">
                    Mencari di dataset...
                  </p>
                )}

                {packSearchError && (
                  <p className="text-[10px] text-red-600 font-medium">
                    {packSearchError}
                  </p>
                )}

                {packSearchResults.length > 0 && (
                  <div className="nutri-dropdown-in max-h-40 overflow-y-auto overscroll-contain border border-emerald-200 rounded-2xl divide-y divide-stone-100">
                    {packSearchResults.map((item, idx) => (
                      <button
                        key={item.code || `${item.name}-${idx}`}
                        type="button"
                        onClick={() => handleSelectFoodForPack(item)}
                        className="w-full text-left px-3.5 py-2.5 hover:bg-[#E3F1EA] cursor-pointer flex items-center justify-between gap-2 transition-colors"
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

                {!isSearchingPackFood &&
                  !packSearchError &&
                  hasSearchedPackDb &&
                  packSearchQuery.trim().length >= 2 &&
                  packSearchResults.length === 0 && (
                    <div className="p-3 rounded-2xl bg-[#F4F2EC] text-center">
                      <p className="text-[11px] text-stone-600 font-medium">
                        Menu{" "}
                        <strong className="text-stone-900">
                          &ldquo;{packSearchQuery.trim()}&rdquo;
                        </strong>{" "}
                        tidak ditemukan di dataset.
                      </p>
                    </div>
                  )}
              </div>

              {packItemsDraft.length > 0 && (
                <div className="nutri-msg-in bg-[#F4F2EC] p-3.5 rounded-2xl space-y-2.5">
                  <span className="text-[10px] font-bold text-[#0e4d35] uppercase block">
                    ISI PAKET {packNameInput.toUpperCase()} (
                    {packItemsDraft.length} ITEM)
                  </span>
                  {packItemsDraft.map((item) => (
                    <div
                      key={item.tempId}
                      className="nutri-msg-in bg-white p-3 rounded-xl space-y-2 border border-stone-200/70"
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
                <p className="text-[11px] font-semibold text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                  {packFeedback}
                </p>
              )}

              <button
                type="submit"
                disabled={
                  isSavingPack || !packNameInput || packItemsDraft.length === 0
                }
                className="w-full bg-[#0e4d35] hover:bg-[#093625] text-white font-bold text-xs py-3.5 rounded-2xl transition-all cursor-pointer active:scale-[0.985] disabled:opacity-40"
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
        <div
          className="nutri-modal-backdrop fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => {
            if (!isSavingLog) setShowLogModal(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="log-modal-title"
            className="nutri-modal-card bg-white rounded-3xl max-w-md w-full p-6 space-y-5 shadow-2xl border border-stone-100 max-h-[90vh] overflow-y-auto overscroll-contain"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div>
                <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
                  PENCARIAN DATASET NUTRISI
                </span>
                <h3
                  id="log-modal-title"
                  className="text-lg font-serif font-bold text-stone-900"
                >
                  Catat asupan makanan &amp; minuman
                </h3>
              </div>
              <button
                type="button"
                disabled={isSavingLog}
                onClick={() => setShowLogModal(false)}
                className="px-3 py-1 rounded-full bg-stone-100 text-stone-600 hover:bg-stone-200 text-xs font-bold cursor-pointer active:scale-95 disabled:opacity-50"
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
                    className={`py-2 rounded-xl text-xs font-bold transition-all cursor-pointer active:scale-[0.98] ${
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
                    className={`py-2 rounded-xl text-xs font-bold transition-all cursor-pointer active:scale-[0.98] ${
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
                    <div className="nutri-dropdown-in mt-1.5 bg-white border border-emerald-200/90 rounded-2xl shadow-xl overflow-hidden">
                      {foodSuggestions.length > 0 ? (
                        <>
                          <div className="px-3.5 py-2 bg-[#E3F1EA]/70 border-b border-emerald-100">
                            <span className="text-[10px] font-bold text-[#0e4d35]">
                              Ditemukan {foodSuggestions.length} menu di dataset
                              (klik untuk pilih):
                            </span>
                          </div>

                          <div className="max-h-52 overflow-y-auto overscroll-contain divide-y divide-stone-100">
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
                              Menu di luar dataset dapat dicatat melalui
                              pencarian atau ditambahkan dari hasil AI yang
                              memiliki data nutrisi valid.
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
                className="w-full bg-[#0e4d35] hover:bg-[#093625] text-white font-bold text-xs py-3.5 rounded-2xl shadow-sm transition-all cursor-pointer active:scale-[0.985] disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {isSavingLog ? "Menyimpan catatan..." : "Simpan catatan"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL KONFIRMASI HAPUS RIWAYAT CHAT ==================== */}
      {isVip && confirmClearChat && (
        <div
          className="nutri-modal-backdrop fixed inset-0 z-50 bg-stone-900/45 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => {
            if (!isChatLoading) setConfirmClearChat(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="clear-nutrition-chat-title"
            className="nutri-modal-card bg-white rounded-3xl max-w-xs w-full p-6 shadow-2xl border border-stone-100 text-center space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-12 rounded-full bg-red-50 text-red-600 flex items-center justify-center mx-auto">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="w-5 h-5"
                aria-hidden="true"
              >
                <path d="M3 6h18" />
                <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
                <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                <line x1="10" y1="11" x2="10" y2="17" />
                <line x1="14" y1="11" x2="14" y2="17" />
              </svg>
            </div>

            <div className="space-y-1.5">
              <h3
                id="clear-nutrition-chat-title"
                className="text-base font-bold text-stone-900"
              >
                Hapus riwayat chat?
              </h3>
              <p className="text-xs text-stone-500 leading-relaxed">
                Semua pesan akan dihapus dari semua perangkatmu.{" "}
                <strong className="font-bold text-stone-700">
                  Kuota pesan harian tidak terpengaruh.
                </strong>
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                disabled={isChatLoading}
                onClick={() => setConfirmClearChat(false)}
                className="w-full py-2.5 px-4 rounded-2xl bg-white hover:bg-stone-50 border border-stone-200 text-stone-800 text-xs font-bold transition-colors cursor-pointer active:scale-[0.98] disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isChatLoading}
                onClick={handleClearAllChatMessages}
                className="w-full py-2.5 px-4 rounded-2xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold transition-colors cursor-pointer active:scale-[0.98] disabled:opacity-50"
              >
                Hapus
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL KONFIRMASI RESET PROFIL & ASUPAN HARI INI ==================== */}
      {confirmReset && (
        <div
          className="nutri-modal-backdrop fixed inset-0 z-50 bg-stone-900/45 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => {
            if (!isResetting) setConfirmReset(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="reset-nutrition-title"
            className="nutri-modal-card bg-white rounded-3xl max-w-xs w-full p-6 shadow-2xl border border-stone-100 text-center space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-12 rounded-full bg-red-50 text-red-600 flex items-center justify-center mx-auto">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="w-5 h-5"
                aria-hidden="true"
              >
                <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                <path d="M3 3v5h5" />
              </svg>
            </div>

            <div className="space-y-1.5">
              <h3
                id="reset-nutrition-title"
                className="text-base font-bold text-stone-900"
              >
                Reset data nutrisi?
              </h3>
              <p className="text-xs text-stone-500 leading-relaxed">
                Profil target kalori dan seluruh catatan asupan hari ini akan
                dihapus.{" "}
                <strong className="font-bold text-stone-700">
                  Riwayat tanggal sebelumnya tetap aman.
                </strong>
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                disabled={isResetting}
                onClick={() => setConfirmReset(false)}
                className="w-full py-2.5 px-4 rounded-2xl bg-white hover:bg-stone-50 border border-stone-200 text-stone-800 text-xs font-bold transition-colors cursor-pointer active:scale-[0.98] disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isResetting}
                onClick={handleReset}
                className="w-full py-2.5 px-4 rounded-2xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold transition-colors cursor-pointer active:scale-[0.98] disabled:opacity-50"
              >
                {isResetting ? "Mereset..." : "Reset"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
