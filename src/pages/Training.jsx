import React, {
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
} from "react";
import { supabase } from "../lib/supabaseClient";

const DAYS_OF_WEEK = [
  "Senin",
  "Selasa",
  "Rabu",
  "Kamis",
  "Jumat",
  "Sabtu",
  "Minggu",
];
const SHORT_DAYS_MAP = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
const STREAK_SHORT_DAYS = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
const AUTO_COMPLETE_WORKOUT_THRESHOLD = 3;
const MAX_WORKOUT_HISTORY = 200;
const MAX_ALLOWED_MISSED_DAYS = 3;
const DAYS_PER_FIRE_COLOR = 7;
const GYM_TIMEZONE = "Asia/Jakarta";

const MUSCLE_CATEGORIES = [
  { id: "Chest", label: "Chest", sub: "Otot Dada" },
  { id: "Back", label: "Back", sub: "Otot Punggung" },
  { id: "Shoulders", label: "Shoulders", sub: "Otot Bahu" },
  { id: "Arms", label: "Arms", sub: "Biceps & Triceps" },
  { id: "Legs", label: "Legs", sub: "Paha, Glutes & Betis" },
  { id: "Core", label: "Core", sub: "Perut & Pinggang" },
  { id: "Cardio", label: "Cardio", sub: "Jantung & Stamina" },
  {
    id: "Full Body / Mobility",
    label: "Full Body",
    sub: "Seluruh Tubuh & Mobilitas",
  },
];

// Keterangan target otot otomatis berdasarkan Kategori Otot yang dipilih
const getDefaultTargetByCategory = (categoryId) => {
  const defaultTargets = {
    Chest: "Otot Dada (Chest)",
    Back: "Otot Punggung (Back)",
    Shoulders: "Otot Bahu (Shoulders)",
    Arms: "Biceps & Triceps (Arms)",
    Legs: "Paha, Glutes & Betis (Legs)",
    Core: "Perut & Pinggang (Core)",
    Cardio: "Jantung & Stamina (Cardio)",
    "Full Body / Mobility": "Seluruh Tubuh & Mobilitas",
  };
  return defaultTargets[categoryId] || categoryId || "";
};

const UPPER_BODY_GROUPS = ["Upper Body", "Chest", "Back", "Shoulders", "Arms"];
const LOWER_BODY_GROUPS = ["Lower Body", "Legs"];

// Opsi dropdown tipe / kategori latihan (dipisah dari Favorit)
const TYPE_FILTER_OPTIONS = [
  { id: "Semua", label: "Semua Tipe", sub: "Semua alat & gerakan" },
  {
    id: "Upper Body",
    label: "Upper Body",
    sub: "Dada, punggung, bahu & lengan",
  },
  { id: "Lower Body", label: "Lower Body", sub: "Paha, glutes & betis" },
  { id: "Core", label: "Core", sub: "Perut & pinggang" },
  { id: "Cardio", label: "Cardio", sub: "Jantung & stamina" },
  { id: "Latihan Lainnya", label: "Latihan Lainnya", sub: "Gerakan kustom" },
];

// Daftar gerakan siap pilih berdasarkan Tipe Sesi & Kategori Otot Spesifik
const PRESET_EXERCISES = {
  non_cardio: {
    Chest: [
      { name: "Incline Dumbbell Press", target: "Dada atas (upper chest)" },
      {
        name: "Flat Dumbbell Bench Press",
        target: "Dada tengah (middle chest)",
      },
      { name: "Dumbbell Chest Fly", target: "Dada bagian dalam (inner chest)" },
      { name: "Pec Deck / Machine Fly", target: "Isolasi otot dada" },
      { name: "Weighted Chest Dips", target: "Dada bawah & triceps" },
      {
        name: "Cable Low-to-High Fly",
        target: "Dada atas & garis tengah dada",
      },
    ],
    Back: [
      { name: "Dumbbell Bent-Over Row", target: "Punggung tengah & lats" },
      { name: "Seated Cable Row", target: "Punggung tengah & rhomboids" },
      {
        name: "Single-Arm Dumbbell Row",
        target: "Latissimus dorsi unilateral",
      },
      {
        name: "Assisted Pull Up / Chin Up",
        target: "Punggung lebar (lats) & biceps",
      },
      {
        name: "Straight-Arm Cable Pulldown",
        target: "Isolasi lats & punggung luar",
      },
      {
        name: "Barbell / Dumbbell Shrugs",
        target: "Trapezius & punggung atas",
      },
    ],
    Shoulders: [
      {
        name: "Dumbbell Shoulder Press",
        target: "Bahu keseluruhan (deltoids)",
      },
      { name: "Dumbbell Lateral Raise", target: "Bahu samping (side delts)" },
      { name: "Dumbbell Front Raise", target: "Bahu depan (front delts)" },
      {
        name: "Face Pull (Cable)",
        target: "Bahu belakang (rear delts) & postur",
      },
      {
        name: "Reverse Pec Deck / Rear Delt Fly",
        target: "Bahu belakang (rear delts)",
      },
      { name: "Arnold Press", target: "Bahu depan & samping" },
    ],
    Arms: [
      { name: "Cable Tricep Pushdown", target: "Triceps & lengan belakang" },
      { name: "Overhead Tricep Extension", target: "Triceps long head" },
      { name: "Dumbbell Bicep Curl", target: "Biceps & lengan depan" },
      { name: "Hammer Curl", target: "Biceps & lengan bawah (forearms)" },
      { name: "Preacher Curl", target: "Isolasi puncak biceps" },
      {
        name: "Skull Crusher (EZ Bar / Dumbbell)",
        target: "Massa otot triceps",
      },
    ],
    Legs: [
      {
        name: "Barbell Back Squat",
        target: "Paha depan (quads), glutes & core",
      },
      { name: "Goblet Squat", target: "Paha depan & glutes" },
      {
        name: "Romanian Deadlift (RDL)",
        target: "Paha belakang (hamstring) & glutes",
      },
      { name: "Bulgarian Split Squat", target: "Quads & glutes unilateral" },
      { name: "Walking Lunges", target: "Paha, glutes & keseimbangan" },
      { name: "Standing / Seated Calf Raise", target: "Otot betis (calves)" },
    ],
    Core: [
      {
        name: "Cable Crunch",
        target: "Perut atas & tengah (rectus abdominis)",
      },
      { name: "Hanging Leg Raise", target: "Perut bawah (lower abs)" },
      { name: "Ab Wheel Rollout", target: "Core stability & seluruh perut" },
      { name: "Weighted Russian Twist", target: "Perut samping (obliques)" },
      {
        name: "Back Extension / Hyperextension",
        target: "Punggung bawah (lower back) & core",
      },
    ],
    Cardio: [
      {
        name: "Kettlebell Swing",
        target: "Pinggul, glutes, punggung & stamina",
      },
      { name: "Dumbbell Thruster", target: "Kaki, bahu & daya tahan" },
      { name: "Farmer's Walk", target: "Genggaman, bahu, trapezius & core" },
    ],
    "Full Body / Mobility": [
      {
        name: "Barbell Deadlift",
        target: "Kekuatan seluruh tubuh & rantai posterior",
      },
      { name: "Dumbbell Clean & Press", target: "Kaki, punggung & bahu" },
      { name: "Renegade Row", target: "Punggung, dada & stabilitas core" },
    ],
  },
  cardio: {
    Cardio: [
      {
        name: "Treadmill Incline Walk",
        target: "Pembakaran lemak & daya tahan jantung",
      },
      {
        name: "Treadmill Interval Sprint",
        target: "Kardiovaskular & stamina eksplosif",
      },
      { name: "Rowing Machine", target: "Kardio, punggung & bahu" },
      {
        name: "Elliptical Trainer",
        target: "Kardio seluruh tubuh minim benturan",
      },
      {
        name: "Stair Climber / Tangga",
        target: "Glutes, betis & stamina jantung",
      },
      { name: "Skipping / Lompat Tali", target: "Kelincahan, betis & kardio" },
    ],
    Legs: [
      { name: "Jump Squat", target: "Daya ledak kaki & kardio" },
      { name: "Box Jump", target: "Eksplosivitas paha, glutes & betis" },
      {
        name: "Alternating Jump Lunges",
        target: "Stamina kaki & keseimbangan",
      },
      { name: "High Knees", target: "Kardio intensitas tinggi & paha depan" },
    ],
    Core: [
      { name: "Mountain Climbers", target: "Core, bahu & pembakaran kalori" },
      { name: "Burpees", target: "Seluruh tubuh, core & stamina" },
      { name: "Plank Jacks", target: "Core dinamis & kardio" },
    ],
    "Full Body / Mobility": [
      { name: "Jumping Jacks", target: "Pemanasan kardio seluruh tubuh" },
      { name: "Battle Rope", target: "Daya tahan bahu, lengan & kardio" },
      { name: "Shadow Boxing", target: "Kecepatan lengan, bahu & kardio" },
    ],
    Chest: [
      { name: "Plyometric / Clap Push Up", target: "Daya ledak dada & kardio" },
      { name: "Incline Speed Push Up", target: "Dada, bahu & ketahanan" },
    ],
    Back: [
      {
        name: "Rowing Sprint Interval",
        target: "Punggung, lengan & stamina jantung",
      },
      {
        name: "TRX / Ring Inverted Row Cepat",
        target: "Ketahanan otot punggung",
      },
    ],
    Shoulders: [
      {
        name: "Battle Rope Alternating Waves",
        target: "Daya tahan bahu & kardio",
      },
      { name: "Dumbbell Shadow Punch", target: "Bahu depan & kecepatan" },
    ],
    Arms: [
      {
        name: "Battle Rope Double Slam",
        target: "Lengan, bahu & eksplosivitas",
      },
      {
        name: "Speed Rope / Double Unders",
        target: "Lengan bawah, bahu & kardio",
      },
    ],
  },
  other: {
    Core: [
      { name: "Plank", target: "Ketahanan inti tubuh (core)" },
      { name: "Side Plank", target: "Perut samping (obliques) & stabilitas" },
      { name: "Bicycle Crunch", target: "Seluruh otot perut & obliques" },
      { name: "Dead Bug", target: "Stabilitas core & punggung bawah" },
      { name: "Flutter Kicks", target: "Perut bawah (lower abs)" },
      { name: "Hollow Body Hold", target: "Kekuatan inti tubuh isometrik" },
    ],
    Chest: [
      {
        name: "Push Up (Bodyweight)",
        target: "Dada, bahu & triceps tanpa alat",
      },
      {
        name: "Incline / Decline Push Up",
        target: "Variasi dada atas & bawah",
      },
      { name: "Wide Push Up", target: "Dada bagian luar" },
    ],
    Back: [
      { name: "Superman Hold", target: "Punggung bawah & postur tubuh" },
      { name: "Reverse Snow Angels", target: "Punggung atas & bahu belakang" },
      {
        name: "Prone Y-T-W Raises",
        target: "Stabilitas tulang belikat & punggung",
      },
    ],
    Shoulders: [
      { name: "Pike Push Up", target: "Bahu & triceps (bodyweight)" },
      {
        name: "Shoulder Mobility & Band Dislocates",
        target: "Fleksibilitas sendi bahu",
      },
      { name: "Wall Handstand Hold", target: "Ketahanan bahu & keseimbangan" },
    ],
    Arms: [
      { name: "Diamond Push Up", target: "Triceps & dada bagian dalam" },
      {
        name: "Bench / Chair Tricep Dips",
        target: "Triceps tanpa beban tambahan",
      },
      {
        name: "Isometric Chin-Up Hold",
        target: "Ketahanan biceps & genggaman",
      },
    ],
    Legs: [
      { name: "Bodyweight Squat", target: "Paha depan & bokong tanpa beban" },
      { name: "Wall Sit", target: "Ketahanan isometrik paha depan" },
      { name: "Glute Bridge", target: "Bokong (glutes) & punggung bawah" },
    ],
    Cardio: [
      {
        name: "Jalan Santai / Brisk Walk",
        target: "Pemulihan aktif & kebugaran ringan",
      },
      { name: "Lompat Tali Santai", target: "Koordinasi kaki & pemanasan" },
    ],
    "Full Body / Mobility": [
      {
        name: "Dynamic Stretching & Pemanasan",
        target: "Mobilitas sendi & kesiapan otot",
      },
      {
        name: "Static Stretching & Pendinginan",
        target: "Pemulihan otot & fleksibilitas",
      },
      { name: "Foam Rolling", target: "Relaksasi otot & pemulihan" },
      { name: "Yoga / Mobility Flow", target: "Kelenturan & pernapasan" },
    ],
  },
};

const getWibParts = (dateObj = new Date()) => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: GYM_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
  }).formatToParts(dateObj);
  const map = {};
  parts.forEach((p) => {
    map[p.type] = p.value;
  });
  const weekdayIdxMap = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  const weekdayShort = String(map.weekday || "").replace(/\./g, "");
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    dateKey: `${map.year}-${map.month}-${map.day}`,
    dayIndex: weekdayIdxMap[weekdayShort] ?? dateObj.getDay(),
  };
};

const getLocalDateKey = (dateObj = new Date()) => getWibParts(dateObj).dateKey;

const parseLocalDateStr = (dateStr) => {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
};

const normalizeToLocalDateStr = (rawValue) => {
  if (!rawValue) return null;
  if (rawValue instanceof Date && !Number.isNaN(rawValue.getTime())) {
    return getLocalDateKey(rawValue);
  }
  const str = String(rawValue).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) return getLocalDateKey(parsed);
  return null;
};

const isSundayDateStr = (dateStr) =>
  parseLocalDateStr(dateStr).getUTCDay() === 0;

const countMissedWorkoutDaysBetween = (earlierDateStr, laterDateStr) => {
  const cursor = parseLocalDateStr(earlierDateStr);
  const end = parseLocalDateStr(laterDateStr);
  cursor.setUTCDate(cursor.getUTCDate() + 1);
  let missed = 0;
  while (cursor < end) {
    if (cursor.getUTCDay() !== 0) missed++;
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return missed;
};

const calculateFireStreak = (
  workoutDates,
  todayDate = new Date(),
  streakFloorDate = null,
) => {
  if (!Array.isArray(workoutDates) || workoutDates.length === 0) return 0;
  const todayStr = getLocalDateKey(todayDate);
  const normFloor = normalizeToLocalDateStr(streakFloorDate);
  const uniqueSorted = Array.from(
    new Set(
      workoutDates
        .map(normalizeToLocalDateStr)
        .filter(
          (d) =>
            d &&
            d <= todayStr &&
            !isSundayDateStr(d) &&
            (!normFloor || d >= normFloor),
        ),
    ),
  ).sort();

  if (uniqueSorted.length === 0) return 0;

  const latestDateStr = uniqueSorted[uniqueSorted.length - 1];
  if (
    countMissedWorkoutDaysBetween(latestDateStr, todayStr) >=
    MAX_ALLOWED_MISSED_DAYS
  ) {
    return 0;
  }

  let streak = 1;
  for (let i = uniqueSorted.length - 1; i > 0; i--) {
    const gap = countMissedWorkoutDaysBetween(
      uniqueSorted[i - 1],
      uniqueSorted[i],
    );
    if (gap < MAX_ALLOWED_MISSED_DAYS) streak++;
    else break;
  }
  return streak;
};

const getMondayWeekId = (date = new Date()) => {
  const { year, month, day, dayIndex } = getWibParts(date);
  const diffToMonday = dayIndex === 0 ? -6 : 1 - dayIndex;
  const d = new Date(Date.UTC(year, month - 1, day + diffToMonday, 12, 0, 0));
  return getLocalDateKey(d);
};

const getDateStrForWeekDay = (dayKey, refDate = new Date()) => {
  const idx = STREAK_SHORT_DAYS.indexOf(dayKey);
  if (idx === -1) return getLocalDateKey(refDate);
  const monday = parseLocalDateStr(getMondayWeekId(refDate));
  monday.setUTCDate(monday.getUTCDate() + idx);
  return getLocalDateKey(monday);
};

const isCountableWorkoutLog = (item) => {
  if (!item) return false;
  if (item.sessionMode === "non_cardio") {
    return (Number(item.setsCompleted) || 0) > 0;
  }
  return true;
};

const isCountableProgressRow = (row) => {
  if (!row) return false;
  if (row.exercise === "Sesi Latihan Harian Selesai") return true;
  if (row.category === "Kardio" || row.category === "Non-Beban / Bodyweight") {
    return true;
  }
  return (Number(row.sets) || 0) > 0;
};

const deriveWeekStreakFromDates = (workoutDates, refDate = new Date()) => {
  const todayStr = getLocalDateKey(refDate);
  const validSet = new Set(
    (Array.isArray(workoutDates) ? workoutDates : []).filter(
      (d) =>
        typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= todayStr,
    ),
  );

  const result = {
    Sen: false,
    Sel: false,
    Rab: false,
    Kam: false,
    Jum: false,
    Sab: false,
  };
  STREAK_SHORT_DAYS.forEach((dayKey) => {
    const slotDateStr = getDateStrForWeekDay(dayKey, refDate);
    result[dayKey] = slotDateStr <= todayStr && validSet.has(slotDateStr);
  });
  return result;
};

// Petakan alat / latihan di Training.jsx ke kategori di Progress.jsx
const mapWorkoutToProgressCategory = (workout) => {
  if (!workout) return "Dada (Chest)";

  if (
    workout.id === 1 ||
    workout.id === 2 ||
    workout.sessionType === "cardio" ||
    workout.category === "Cardio"
  ) {
    return "Kardio";
  }

  if (workout.sessionType === "other") {
    return "Non-Beban / Bodyweight";
  }

  if (workout.category === "Chest") return "Dada (Chest)";
  if (workout.category === "Back") return "Punggung (Back)";
  if (workout.category === "Shoulders") return "Bahu (Shoulders)";
  if (workout.category === "Arms") return "Lengan (Arms)";
  if (workout.category === "Legs" || workout.category === "Lower Body") {
    return "Kaki (Legs)";
  }
  if (workout.category === "Core") {
    return "Core & Perut";
  }
  if (workout.category === "Full Body / Mobility") {
    return "Full Body / Sesi Harian";
  }

  if (workout.id === 8 || workout.id === 9) return "Punggung (Back)";
  if (workout.id === 11) return "Bahu (Shoulders)";
  if (workout.id === 12) return "Lengan (Arms)";
  if (workout.id >= 3 && workout.id <= 10) return "Dada (Chest)";

  const text = `${workout.title || ""} ${workout.target || ""}`.toLowerCase();
  if (/back|row|pulldown|punggung|lats|pull up|chin up/.test(text)) {
    return "Punggung (Back)";
  }
  if (/shoulder|bahu|lateral|overhead|ohp|delt|face pull/.test(text)) {
    return "Bahu (Shoulders)";
  }
  if (/arm|bicep|tricep|curl|pushdown|lengan|dip/.test(text)) {
    return "Lengan (Arms)";
  }

  return "Dada (Chest)";
};

const createEmptySchedule = () => ({
  Senin: [],
  Selasa: [],
  Rabu: [],
  Kamis: [],
  Jumat: [],
  Sabtu: [],
  Minggu: [],
});

const normalizeSchedule = (raw) => {
  const base = createEmptySchedule();
  if (!raw) return base;
  if (Array.isArray(raw)) {
    base.Senin = raw;
    return base;
  }
  if (typeof raw === "object") {
    DAYS_OF_WEEK.forEach((day) => {
      base[day] = Array.isArray(raw[day]) ? raw[day] : [];
    });
  }
  return base;
};

const getDefaultDay = () => {
  const { dayIndex } = getWibParts();
  return dayIndex === 0 ? "Minggu" : DAYS_OF_WEEK[dayIndex - 1];
};

const safeParseJson = (raw, fallback) => {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
};

const DEFAULT_SETS_TEMPLATE = () => [
  { id: 1, weight: 40, reps: 12, completed: false },
  { id: 2, weight: 40, reps: 12, completed: false },
  { id: 3, weight: 40, reps: 12, completed: false },
  { id: 4, weight: 40, reps: 12, completed: false },
];

export default function Training({
  isVip,
  isSuspended = false,
  userId = "",
  accountKey = "guest",
  onRestrictedClick,
  setActiveMenu,
}) {
  const [dateTick, setDateTick] = useState(() => getLocalDateKey());
  const lastDateRef = useRef(getLocalDateKey());
  const dayIdxNow = useMemo(() => getWibParts().dayIndex, [dateTick]);
  const todayShortKey = SHORT_DAYS_MAP[dayIdxNow];
  const todayIndonesianDay =
    dayIdxNow === 0 ? "Minggu" : DAYS_OF_WEEK[dayIdxNow - 1];
  const isSunday = todayShortKey === "Min";

  const [authUserId, setAuthUserId] = useState(userId || null);
  const [isSyncingCloud, setIsSyncingCloud] = useState(false);
  const [startingWorkoutId, setStartingWorkoutId] = useState(null);
  const activeAuthUidRef = useRef(userId || null);

  useEffect(() => {
    if (userId) {
      setAuthUserId(userId);
      activeAuthUidRef.current = userId;
    }
  }, [userId]);

  const storageKey = (
    authUserId ||
    userId ||
    accountKey ||
    "guest"
  ).toLowerCase();

  const getKeyVariants = useCallback(
    (explicitUid = null) => {
      const candidates = [
        explicitUid ? explicitUid.toLowerCase() : null,
        storageKey,
        (accountKey || "guest").toLowerCase(),
      ].filter(Boolean);
      return Array.from(new Set(candidates));
    },
    [storageKey, accountKey],
  );

  const writeSharedLocalJson = useCallback(
    (prefix, value, explicitUid = null) => {
      const serialized = JSON.stringify(value);
      getKeyVariants(explicitUid).forEach((k) => {
        try {
          localStorage.setItem(`${prefix}_${k}`, serialized);
        } catch {
          // Abaikan jika storage penuh
        }
      });
    },
    [getKeyVariants],
  );

  // Filter Katalog: Favorit dipisah dari Dropdown Tipe / Kategori
  const [isFavoritesOnly, setIsFavoritesOnly] = useState(false);
  const [selectedTypeFilter, setSelectedTypeFilter] = useState("Semua");
  const [isTypeDropdownOpen, setIsTypeDropdownOpen] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [favorites, setFavorites] = useState({});
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [showScheduleModal, setShowScheduleModal] = useState(false);

  // Status Absensi Hari Ini (tombol Selesaikan Latihan Hari Ini mati sebelum absensi, hidup setelah absensi)
  const [hasCheckedInToday, setHasCheckedInToday] = useState(() => {
    const todayStr = getLocalDateKey();
    const initialKey = (userId || accountKey || "guest").toLowerCase();
    const cachedAtt = safeParseJson(
      localStorage.getItem(`gym_attendance_${initialKey}`),
      [],
    );
    return (
      Array.isArray(cachedAtt) &&
      cachedAtt.some((item) => item.date === todayStr)
    );
  });

  // Status Selesaikan Latihan Hari Ini (terkunci per tanggal YYYY-MM-DD, terhubung ke Home & Attendance)
  const [isTodayCompleted, setIsTodayCompleted] = useState(() => {
    const todayStr = getLocalDateKey();
    const initialKey = (userId || accountKey || "guest").toLowerCase();
    const dates = safeParseJson(
      localStorage.getItem(`gym_workout_dates_${initialKey}`),
      [],
    );
    const completed = safeParseJson(
      localStorage.getItem(`gym_completed_dates_${initialKey}`),
      [],
    );
    const history = safeParseJson(
      localStorage.getItem(`gym_workout_history_${initialKey}`),
      [],
    );
    const todayHistCount = Array.isArray(history)
      ? history.filter(
          (item) => item.isoDate === todayStr && isCountableWorkoutLog(item),
        ).length
      : 0;
    let isManuallyUncompleted = false;
    try {
      const uncheckedList = safeParseJson(
        localStorage.getItem(`gym_manual_unchecked_${initialKey}`),
        [],
      );
      isManuallyUncompleted =
        localStorage.getItem(`gym_manual_uncompleted_date_${initialKey}`) ===
          todayStr ||
        (Array.isArray(uncheckedList) &&
          uncheckedList.map(normalizeToLocalDateStr).includes(todayStr));
    } catch {
      isManuallyUncompleted = false;
    }
    return (
      !isManuallyUncompleted &&
      ((Array.isArray(dates) && dates.includes(todayStr)) ||
        (Array.isArray(completed) && completed.includes(todayStr)) ||
        todayHistCount >= AUTO_COMPLETE_WORKOUT_THRESHOLD)
    );
  });
  const [isUpdatingTodayStatus, setIsUpdatingTodayStatus] = useState(false);
  const [showCompleteTodayModal, setShowCompleteTodayModal] = useState(false);
  const [autoCompleteBanner, setAutoCompleteBanner] = useState("");
  const manualUncompletedDateRef = useRef("");
  const completeWorkflowLockRef = useRef({ key: "", ts: 0 });

  const syncManualUncheckedCache = useCallback(
    (dateList, explicitUid = null) => {
      const todayStr = getLocalDateKey();
      const cleanList = Array.from(
        new Set(
          (Array.isArray(dateList) ? dateList : [])
            .map(normalizeToLocalDateStr)
            .filter(Boolean),
        ),
      ).sort();
      manualUncompletedDateRef.current = cleanList.includes(todayStr)
        ? todayStr
        : "";
      getKeyVariants(explicitUid).forEach((k) => {
        try {
          localStorage.setItem(
            `gym_manual_unchecked_${k}`,
            JSON.stringify(cleanList),
          );
          if (cleanList.includes(todayStr)) {
            localStorage.setItem(`gym_manual_uncompleted_date_${k}`, todayStr);
          } else {
            localStorage.removeItem(`gym_manual_uncompleted_date_${k}`);
          }
        } catch {
          // Abaikan jika storage penuh
        }
      });
    },
    [getKeyVariants],
  );

  const syncStreakFloorCache = useCallback(
    (floorDate, explicitUid = null) => {
      const normalized = normalizeToLocalDateStr(floorDate);
      getKeyVariants(explicitUid).forEach((k) => {
        try {
          if (normalized) {
            localStorage.setItem(`gym_streak_floor_${k}`, normalized);
          } else {
            localStorage.removeItem(`gym_streak_floor_${k}`);
          }
        } catch {
          // Abaikan jika storage penuh
        }
      });
    },
    [getKeyVariants],
  );

  const getManualUncompletedDate = useCallback(
    (explicitUid = null) => {
      const todayStr = getLocalDateKey();
      const variants = getKeyVariants(explicitUid);
      for (const k of variants) {
        try {
          const arr = safeParseJson(
            localStorage.getItem(`gym_manual_unchecked_${k}`),
            [],
          );
          if (
            Array.isArray(arr) &&
            arr.map(normalizeToLocalDateStr).includes(todayStr)
          ) {
            return todayStr;
          }
          const val = localStorage.getItem(`gym_manual_uncompleted_date_${k}`);
          if (val === todayStr) return val;
        } catch {
          return manualUncompletedDateRef.current || "";
        }
      }
      return manualUncompletedDateRef.current === todayStr ? todayStr : "";
    },
    [getKeyVariants],
  );

  const setManualUncompletedDate = useCallback(
    (dateStr, explicitUid = null) => {
      const todayStr = getLocalDateKey();
      const normalized = normalizeToLocalDateStr(dateStr);
      const variants = getKeyVariants(explicitUid);
      const merged = new Set();
      variants.forEach((k) => {
        const arr = safeParseJson(
          localStorage.getItem(`gym_manual_unchecked_${k}`),
          [],
        );
        if (Array.isArray(arr)) {
          arr
            .map(normalizeToLocalDateStr)
            .filter(Boolean)
            .forEach((d) => {
              merged.add(d);
            });
        }
      });
      if (normalized) {
        merged.add(normalized);
      } else {
        merged.delete(todayStr);
      }
      syncManualUncheckedCache(Array.from(merged), explicitUid);
    },
    [getKeyVariants, syncManualUncheckedCache],
  );

  // State Latihan Lainnya (Custom Exercises / Variasi Gerakan)
  const [customWorkouts, setCustomWorkouts] = useState([]);
  const [showCustomModal, setShowCustomModal] = useState(false);
  const [customTitle, setCustomTitle] = useState("");
  const [customSessionType, setCustomSessionType] = useState("non_cardio");
  const [customCategory, setCustomCategory] = useState("Chest");
  const [customTarget, setCustomTarget] = useState(() =>
    getDefaultTargetByCategory("Chest"),
  );
  const [isManualExerciseInput, setIsManualExerciseInput] = useState(false);
  const [isExerciseDropdownOpen, setIsExerciseDropdownOpen] = useState(false);
  const [isCategoryDropdownOpen, setIsCategoryDropdownOpen] = useState(false);

  // State Pilihan Hari Jadwal (Senin - Sabtu) & Tambah Langsung dari Modal
  const [selectedScheduleDay, setSelectedScheduleDay] = useState(getDefaultDay);
  const [addToScheduleDirect, setAddToScheduleDirect] = useState(false);
  const [customScheduleDays, setCustomScheduleDays] = useState([]);
  const [scheduleTargetWorkout, setScheduleTargetWorkout] = useState(null);
  const [activeScheduleDay, setActiveScheduleDay] = useState(null);

  const typeDropdownRef = useRef(null);
  const exerciseDropdownRef = useRef(null);
  const categoryDropdownRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (
        typeDropdownRef.current &&
        !typeDropdownRef.current.contains(event.target)
      ) {
        setIsTypeDropdownOpen(false);
      }
      if (
        categoryDropdownRef.current &&
        !categoryDropdownRef.current.contains(event.target)
      ) {
        setIsCategoryDropdownOpen(false);
      }
      if (
        exerciseDropdownRef.current &&
        !exerciseDropdownRef.current.contains(event.target)
      ) {
        setIsExerciseDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // State Halaman Eksekusi Latihan (Detail View) & Pemutar Video AI
  const [selectedWorkout, setSelectedWorkout] = useState(null);
  const [isPlayingVideo, setIsPlayingVideo] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [isSavingSession, setIsSavingSession] = useState(false);
  const [isSavingAndAdvancing, setIsSavingAndAdvancing] = useState(false);

  // Guard ref agar proses simpan tidak tumpang tindih atau menimpa ulang draft
  const isSavingLockRef = useRef(false);
  const skipDraftPersistRef = useRef(false);

  // ==================== STATE LATIHAN BEBAN (NON-KARDIO) ====================
  const [setsData, setSetsData] = useState(DEFAULT_SETS_TEMPLATE);
  const [sessionTime, setSessionTime] = useState(0);
  const [isSessionRunning, setIsSessionRunning] = useState(false);
  const [timerWarning, setTimerWarning] = useState("");
  const [defaultRestTime, setDefaultRestTime] = useState(180);
  const [restTime, setRestTime] = useState(180);
  const [isResting, setIsResting] = useState(false);

  // ==================== STATE LATIHAN KARDIO ====================
  const [cardioTime, setCardioTime] = useState(0);
  const [isCardioRunning, setIsCardioRunning] = useState(false);
  const [lockedCalories, setLockedCalories] = useState(null);

  const [warmupMins, setWarmupMins] = useState(5);
  const [mainMins, setMainMins] = useState(20);
  const [cooldownMins, setCooldownMins] = useState(5);
  const [openPhasePicker, setOpenPhasePicker] = useState(null);

  const [speedVal, setSpeedVal] = useState(1.0);
  const [inclineVal, setInclineVal] = useState(2);
  const [twisterReps, setTwisterReps] = useState(0);
  const [customCardioIntensity, setCustomCardioIntensity] = useState("sedang");

  // ==================== STATE MODE LAINNYA (BEBAS) ====================
  const [otherRounds, setOtherRounds] = useState(0);

  const [workoutNote, setWorkoutNote] = useState("");

  // Ref timestamp riil agar stopwatch & timer istirahat tetap akurat saat pindah tab/aplikasi
  const sessionBaseSecondsRef = useRef(0);
  const sessionStartedAtRef = useRef(null);
  const cardioBaseSecondsRef = useRef(0);
  const cardioStartedAtRef = useRef(null);
  const restEndAtRef = useRef(null);
  const sessionTimeRef = useRef(0);
  const cardioTimeRef = useRef(0);
  const restTimeRef = useRef(180);
  const [draftRevision, setDraftRevision] = useState(0);
  const hasRestoredSessionForKeyRef = useRef("");
  const audioCtxRef = useRef(null);

  useEffect(() => {
    sessionTimeRef.current = sessionTime;
  }, [sessionTime]);

  useEffect(() => {
    cardioTimeRef.current = cardioTime;
  }, [cardioTime]);

  useEffect(() => {
    restTimeRef.current = restTime;
  }, [restTime]);

  // State Riwayat & Jadwal Latihan
  const [workoutHistory, setWorkoutHistory] = useState([]);
  const [userSchedule, setUserSchedule] = useState(createEmptySchedule);

  const checkLocalAttendanceToday = useCallback(
    (explicitUid = null) => {
      const todayStr = getLocalDateKey();
      return getKeyVariants(explicitUid).some((k) => {
        const cachedAtt = safeParseJson(
          localStorage.getItem(`gym_attendance_${k}`),
          [],
        );
        return (
          Array.isArray(cachedAtt) &&
          cachedAtt.some((item) => item.date === todayStr)
        );
      });
    },
    [getKeyVariants],
  );

  const verifyCheckedInToday = useCallback(async () => {
    const todayStr = getLocalDateKey();

    if (checkLocalAttendanceToday()) {
      return true;
    }

    let activeUid = authUserId || userId;
    if (!activeUid) {
      try {
        const { data } = await supabase.auth.getUser();
        activeUid = data?.user?.id || null;
      } catch {
        activeUid = null;
      }
    }

    if (activeUid) {
      try {
        const { data: todayRow } = await supabase
          .from("gym_attendance_logs")
          .select("id")
          .eq("user_id", activeUid)
          .eq("check_in_date", todayStr)
          .limit(1)
          .maybeSingle();

        if (todayRow) {
          return true;
        }
      } catch {
        // Abaikan jika gagal koneksi
      }
    }

    return false;
  }, [checkLocalAttendanceToday, authUserId, userId]);

  const isWorkoutCompletedToday = useCallback(
    (item) => {
      if (!item || !Array.isArray(workoutHistory)) return false;
      const todayStr = getLocalDateKey();
      const targetIdStr = String(item.id);
      const targetTitle = (item.title || "").trim().toLowerCase();

      return workoutHistory.some(
        (log) =>
          log.isoDate === todayStr &&
          isCountableWorkoutLog(log) &&
          ((log.workoutId !== undefined &&
            String(log.workoutId) === targetIdStr) ||
            (log.title || "").trim().toLowerCase() === targetTitle),
      );
    },
    [workoutHistory],
  );

  const clearActiveSessionStorage = useCallback(() => {
    getKeyVariants().forEach((k) => {
      try {
        localStorage.removeItem(`gym_active_session_${k}`);
      } catch {
        // Abaikan
      }
    });
  }, [getKeyVariants]);

  const persistActiveSessionDraft = useCallback(() => {
    if (!selectedWorkout || skipDraftPersistRef.current) return;
    const todayStr = getLocalDateKey();
    const now = Date.now();

    const currentSessionSec =
      isSessionRunning && sessionStartedAtRef.current
        ? sessionBaseSecondsRef.current +
          Math.max(0, Math.floor((now - sessionStartedAtRef.current) / 1000))
        : sessionTimeRef.current;

    const currentCardioSec =
      isCardioRunning && cardioStartedAtRef.current
        ? cardioBaseSecondsRef.current +
          Math.max(0, Math.floor((now - cardioStartedAtRef.current) / 1000))
        : cardioTimeRef.current;

    const currentRestSec =
      isResting && restEndAtRef.current
        ? Math.max(0, Math.ceil((restEndAtRef.current - now) / 1000))
        : restTimeRef.current;

    const snapshot = {
      date: todayStr,
      savedAt: now,
      selectedWorkout,
      activeScheduleDay,
      workoutNote,
      setsData,
      sessionTime: currentSessionSec,
      sessionBaseSeconds: sessionBaseSecondsRef.current,
      sessionStartedAt: isSessionRunning ? sessionStartedAtRef.current : null,
      isSessionRunning,
      defaultRestTime,
      restTime: currentRestSec,
      restEndAt: isResting ? restEndAtRef.current : null,
      isResting,
      cardioTime: currentCardioSec,
      cardioBaseSeconds: cardioBaseSecondsRef.current,
      cardioStartedAt: isCardioRunning ? cardioStartedAtRef.current : null,
      isCardioRunning,
      lockedCalories,
      warmupMins,
      mainMins,
      cooldownMins,
      speedVal,
      inclineVal,
      twisterReps,
      customCardioIntensity,
      otherRounds,
    };

    writeSharedLocalJson("gym_active_session", snapshot);
  }, [
    selectedWorkout,
    activeScheduleDay,
    workoutNote,
    setsData,
    isSessionRunning,
    defaultRestTime,
    isResting,
    isCardioRunning,
    lockedCalories,
    warmupMins,
    mainMins,
    cooldownMins,
    speedVal,
    inclineVal,
    twisterReps,
    customCardioIntensity,
    otherRounds,
    writeSharedLocalJson,
  ]);

  const restoreActiveSessionForKey = useCallback(
    (keyToRead) => {
      if (!isVip || isSuspended) {
        return;
      }
      if (!keyToRead || hasRestoredSessionForKeyRef.current === keyToRead) {
        return;
      }

      const todayStr = getLocalDateKey();
      const candidates = Array.from(
        new Set([keyToRead, (accountKey || "guest").toLowerCase()]),
      );

      let saved = null;
      for (const k of candidates) {
        const parsed = safeParseJson(
          localStorage.getItem(`gym_active_session_${k}`),
          null,
        );
        if (parsed && parsed.selectedWorkout && parsed.date === todayStr) {
          saved = parsed;
          break;
        }
      }

      hasRestoredSessionForKeyRef.current = keyToRead;

      if (!saved) return;

      const now = Date.now();
      skipDraftPersistRef.current = false;
      setSelectedWorkout(saved.selectedWorkout);
      setActiveScheduleDay(saved.activeScheduleDay || null);
      setWorkoutNote(saved.workoutNote || "");
      setSetsData(
        Array.isArray(saved.setsData) && saved.setsData.length > 0
          ? saved.setsData
          : DEFAULT_SETS_TEMPLATE(),
      );

      if (saved.isSessionRunning && saved.sessionStartedAt) {
        const baseSec = Number(saved.sessionBaseSeconds) || 0;
        const elapsed =
          baseSec +
          Math.max(
            0,
            Math.floor((now - Number(saved.sessionStartedAt)) / 1000),
          );
        sessionBaseSecondsRef.current = baseSec;
        sessionStartedAtRef.current = Number(saved.sessionStartedAt);
        setSessionTime(elapsed);
        setIsSessionRunning(true);
      } else {
        const pausedSec = Number(saved.sessionTime) || 0;
        sessionBaseSecondsRef.current = pausedSec;
        sessionStartedAtRef.current = null;
        setSessionTime(pausedSec);
        setIsSessionRunning(false);
      }

      const savedDefaultRest = Number(saved.defaultRestTime) || 180;
      setDefaultRestTime(savedDefaultRest);
      if (saved.isResting && saved.restEndAt) {
        const rem = Math.max(
          0,
          Math.ceil((Number(saved.restEndAt) - now) / 1000),
        );
        if (rem > 0) {
          restEndAtRef.current = Number(saved.restEndAt);
          setRestTime(rem);
          setIsResting(true);
        } else {
          restEndAtRef.current = null;
          setRestTime(0);
          setIsResting(false);
        }
      } else {
        restEndAtRef.current = null;
        setRestTime(
          typeof saved.restTime === "number"
            ? saved.restTime
            : savedDefaultRest,
        );
        setIsResting(false);
      }

      if (saved.isCardioRunning && saved.cardioStartedAt) {
        const baseCardio = Number(saved.cardioBaseSeconds) || 0;
        const elapsedCardio =
          baseCardio +
          Math.max(0, Math.floor((now - Number(saved.cardioStartedAt)) / 1000));
        cardioBaseSecondsRef.current = baseCardio;
        cardioStartedAtRef.current = Number(saved.cardioStartedAt);
        setCardioTime(elapsedCardio);
        setIsCardioRunning(true);
      } else {
        const pausedCardio = Number(saved.cardioTime) || 0;
        cardioBaseSecondsRef.current = pausedCardio;
        cardioStartedAtRef.current = null;
        setCardioTime(pausedCardio);
        setIsCardioRunning(false);
      }

      setLockedCalories(
        saved.lockedCalories !== undefined ? saved.lockedCalories : null,
      );
      setWarmupMins(Number(saved.warmupMins) || 5);
      setMainMins(Number(saved.mainMins) || 20);
      setCooldownMins(Number(saved.cooldownMins) || 5);
      setSpeedVal(saved.speedVal !== undefined ? Number(saved.speedVal) : 1.0);
      setInclineVal(
        saved.inclineVal !== undefined ? Number(saved.inclineVal) : 2,
      );
      setTwisterReps(Number(saved.twisterReps) || 0);
      setCustomCardioIntensity(saved.customCardioIntensity || "sedang");
      setOtherRounds(Number(saved.otherRounds) || 0);
    },
    [accountKey, isVip, isSuspended],
  );

  useEffect(() => {
    if (!selectedWorkout || skipDraftPersistRef.current) return;
    persistActiveSessionDraft();
  }, [selectedWorkout, persistActiveSessionDraft, draftRevision]);

  useEffect(() => {
    if (!selectedWorkout) return;
    if (!isVip || isSuspended) {
      skipDraftPersistRef.current = true;
      clearActiveSessionStorage();
      sessionBaseSecondsRef.current = 0;
      sessionStartedAtRef.current = null;
      cardioBaseSecondsRef.current = 0;
      cardioStartedAtRef.current = null;
      restEndAtRef.current = null;
      setIsSessionRunning(false);
      setIsCardioRunning(false);
      setIsResting(false);
      setIsPlayingVideo(false);
      setVideoError(false);
      setTimerWarning("");
      setActiveScheduleDay(null);
      setSelectedWorkout(null);
    }
  }, [isVip, isSuspended, selectedWorkout, clearActiveSessionStorage]);

  useEffect(() => {
    if (!isVip || isSuspended || selectedWorkout) return;
    if (hasRestoredSessionForKeyRef.current === storageKey) return;
    restoreActiveSessionForKey(storageKey);
  }, [
    isVip,
    isSuspended,
    selectedWorkout,
    storageKey,
    restoreActiveSessionForKey,
  ]);

  useEffect(() => {
    const handleVisibilityOrPageChange = () => {
      if (document.visibilityState === "hidden") {
        persistActiveSessionDraft();
      } else if (document.visibilityState === "visible") {
        const now = Date.now();
        if (isSessionRunning && sessionStartedAtRef.current) {
          setSessionTime(
            sessionBaseSecondsRef.current +
              Math.max(
                0,
                Math.floor((now - sessionStartedAtRef.current) / 1000),
              ),
          );
        }
        if (isCardioRunning && cardioStartedAtRef.current) {
          setCardioTime(
            cardioBaseSecondsRef.current +
              Math.max(
                0,
                Math.floor((now - cardioStartedAtRef.current) / 1000),
              ),
          );
        }
        if (isResting && restEndAtRef.current) {
          const rem = Math.max(
            0,
            Math.ceil((restEndAtRef.current - now) / 1000),
          );
          setRestTime(rem);
          if (rem === 0) {
            restEndAtRef.current = null;
            setIsResting(false);
          }
        }
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityOrPageChange);
    window.addEventListener("pagehide", persistActiveSessionDraft);
    window.addEventListener("beforeunload", persistActiveSessionDraft);

    return () => {
      document.removeEventListener(
        "visibilitychange",
        handleVisibilityOrPageChange,
      );
      window.removeEventListener("pagehide", persistActiveSessionDraft);
      window.removeEventListener("beforeunload", persistActiveSessionDraft);
    };
  }, [isSessionRunning, isCardioRunning, isResting, persistActiveSessionDraft]);

  const notifySyncEvents = ({ workoutCompleted = false } = {}) => {
    window.dispatchEvent(
      new CustomEvent("storage", { detail: { source: "training" } }),
    );
    window.dispatchEvent(
      new CustomEvent("gym_home_sync", { detail: { source: "training" } }),
    );
    if (workoutCompleted) {
      window.dispatchEvent(
        new CustomEvent("gym_workout_completed", {
          detail: { source: "training" },
        }),
      );
    }
  };

  const syncTrainingDataToCloud = useCallback(
    async (overrideFields = {}, targetUserId = authUserId || userId) => {
      if (!targetUserId) return;
      const cleanOverrides = { ...overrideFields };
      if (Object.keys(cleanOverrides).length === 0) return;

      const activeKey = targetUserId.toLowerCase();
      const nowIso = new Date().toISOString();

      try {
        const { data: updatedRows, error: updateError } = await supabase
          .from("user_training_data")
          .update({
            ...cleanOverrides,
            updated_at: nowIso,
          })
          .eq("user_id", targetUserId)
          .select("user_id");

        if (updateError) {
          console.error(
            "Gagal memperbarui data Training di Supabase:",
            updateError.message,
          );
        } else if (!updatedRows || updatedRows.length === 0) {
          const latestFav = safeParseJson(
            localStorage.getItem(`gym_favorites_${activeKey}`),
            {},
          );
          const latestCustom = safeParseJson(
            localStorage.getItem(`gym_custom_workouts_${activeKey}`),
            [],
          );
          const latestSchedule = normalizeSchedule(
            safeParseJson(
              localStorage.getItem(`gym_user_schedule_${activeKey}`),
              null,
            ),
          );
          const latestHistory = safeParseJson(
            localStorage.getItem(`gym_workout_history_${activeKey}`),
            [],
          );
          const latestStreak = safeParseJson(
            localStorage.getItem(`gym_week_streak_${activeKey}`),
            {},
          );

          const payload = {
            user_id: targetUserId,
            favorites:
              cleanOverrides.favorites !== undefined
                ? cleanOverrides.favorites
                : latestFav,
            custom_workouts:
              cleanOverrides.custom_workouts !== undefined
                ? cleanOverrides.custom_workouts
                : latestCustom,
            user_schedule:
              cleanOverrides.user_schedule !== undefined
                ? cleanOverrides.user_schedule
                : latestSchedule,
            workout_history:
              cleanOverrides.workout_history !== undefined
                ? cleanOverrides.workout_history
                : latestHistory,
            week_streak:
              cleanOverrides.week_streak !== undefined
                ? cleanOverrides.week_streak
                : latestStreak,
            updated_at: nowIso,
          };

          const { error: upsertError } = await supabase
            .from("user_training_data")
            .upsert(payload, { onConflict: "user_id" });

          if (upsertError) {
            console.error(
              "Gagal inisialisasi data Training ke Supabase:",
              upsertError.message,
            );
          }
        }

        if (cleanOverrides.user_schedule !== undefined) {
          const todayStr = getLocalDateKey();
          const { data: existingHomeForSchedule, error: fetchHomeErr } =
            await supabase
              .from("user_home_states")
              .select("user_id, water_date, updated_at")
              .eq("user_id", targetUserId)
              .maybeSingle();

          if (fetchHomeErr) {
            console.error(
              "Gagal membaca user_home_states untuk jadwal:",
              fetchHomeErr.message,
            );
          } else if (existingHomeForSchedule) {
            const existingWaterDate = normalizeToLocalDateStr(
              existingHomeForSchedule.water_date ||
                existingHomeForSchedule.updated_at,
            );
            const localWaterDate = localStorage.getItem(
              `gym_water_date_${activeKey}`,
            );

            const scheduleUpdatePayload = {
              user_schedule: cleanOverrides.user_schedule,
              updated_at: nowIso,
            };
            if (
              existingWaterDate &&
              existingWaterDate !== todayStr &&
              localWaterDate !== todayStr
            ) {
              scheduleUpdatePayload.water_intake = 0;
              scheduleUpdatePayload.water_date = todayStr;
              localStorage.setItem(`gym_water_intake_${activeKey}`, "0");
              localStorage.setItem(`gym_water_date_${activeKey}`, todayStr);
            }

            const { error: scheduleUpdateError } = await supabase
              .from("user_home_states")
              .update(scheduleUpdatePayload)
              .eq("user_id", targetUserId);

            if (scheduleUpdateError) {
              console.error(
                "Gagal memperbarui jadwal di user_home_states:",
                scheduleUpdateError.message,
              );
            }
          } else {
            const localDates = safeParseJson(
              localStorage.getItem(`gym_workout_dates_${activeKey}`),
              [],
            );
            const safeDates = Array.isArray(localDates) ? localDates : [];
            const localFloor = normalizeToLocalDateStr(
              localStorage.getItem(`gym_streak_floor_${activeKey}`),
            );
            const localManualRaw = safeParseJson(
              localStorage.getItem(`gym_manual_unchecked_${activeKey}`),
              [],
            );
            const localManual = Array.isArray(localManualRaw)
              ? localManualRaw.map(normalizeToLocalDateStr).filter(Boolean)
              : [];
            const fireDays = calculateFireStreak(
              safeDates,
              new Date(),
              localFloor,
            );
            const nextVipStreak = isVip
              ? Math.ceil(fireDays / DAYS_PER_FIRE_COLOR)
              : 0;

            const { error: scheduleUpsertError } = await supabase
              .from("user_home_states")
              .upsert(
                {
                  user_id: targetUserId,
                  water_intake: 0,
                  water_date: todayStr,
                  target_water: 2500,
                  week_streak: deriveWeekStreakFromDates(safeDates),
                  week_streak_id: getMondayWeekId(),
                  workout_dates: safeDates,
                  user_schedule: cleanOverrides.user_schedule,
                  is_vip: Boolean(isVip),
                  vip_streak: nextVipStreak,
                  streak_floor_date: localFloor || null,
                  manual_unchecked_dates: localManual,
                  updated_at: nowIso,
                },
                { onConflict: "user_id" },
              );

            if (scheduleUpsertError) {
              console.error(
                "Gagal membuat baris user_home_states untuk jadwal:",
                scheduleUpsertError.message,
              );
            }
          }
        }
      } catch (err) {
        console.error("Gagal sinkronisasi data Training ke Supabase:", err);
      }
    },
    [authUserId, userId, isVip],
  );

  const updateAttendanceCheckoutAfterWorkout = useCallback(
    async (uid, todayStr, nowIso) => {
      if (!uid) return;
      const uidKey = uid.toLowerCase();

      try {
        const { data: updatedInsideRows, error: checkOutInsideError } =
          await supabase
            .from("gym_attendance_logs")
            .update({
              status: "checked_out",
              checked_out_at: nowIso,
              exit_reason: "workout_completed",
            })
            .eq("user_id", uid)
            .eq("check_in_date", todayStr)
            .eq("status", "inside")
            .select("id");

        if (checkOutInsideError) {
          console.error(
            "Gagal update check-out absensi (inside):",
            checkOutInsideError.message,
          );
        }

        if (!updatedInsideRows || updatedInsideRows.length === 0) {
          const { error: extendCheckoutError } = await supabase
            .from("gym_attendance_logs")
            .update({
              checked_out_at: nowIso,
            })
            .eq("user_id", uid)
            .eq("check_in_date", todayStr)
            .eq("status", "checked_out")
            .eq("exit_reason", "workout_completed");

          if (extendCheckoutError) {
            console.error(
              "Gagal memperbarui jam keluar absensi:",
              extendCheckoutError.message,
            );
          }
        }
      } catch (err) {
        console.error("Gagal update check-out absensi:", err);
      }

      getKeyVariants(uid).forEach((k) => {
        const attStorageKey = `gym_attendance_${k}`;
        const cachedAttendance = safeParseJson(
          localStorage.getItem(attStorageKey),
          [],
        );
        if (Array.isArray(cachedAttendance) && cachedAttendance.length > 0) {
          const updatedAtt = cachedAttendance.map((log) => {
            if (log.date !== todayStr) return log;
            const exitReason = log.exit_reason || log.exitReason;
            if (log.status === "inside") {
              return {
                ...log,
                status: "checked_out",
                checkedOutAt: nowIso,
                exit_reason: "workout_completed",
                exitReason: "workout_completed",
              };
            }
            if (
              log.status === "checked_out" &&
              exitReason === "workout_completed"
            ) {
              return { ...log, checkedOutAt: nowIso };
            }
            return log;
          });
          localStorage.setItem(attStorageKey, JSON.stringify(updatedAtt));
        }
      });

      localStorage.setItem(`gym_last_activity_${uidKey}`, String(Date.now()));
    },
    [getKeyVariants],
  );

  const completeTodayWorkoutWorkflow = useCallback(
    async (shouldComplete, options = {}) => {
      const now = new Date();
      const todayStr = getLocalDateKey(now);
      const currentWeekId = getMondayWeekId(now);
      const nowMs = now.getTime();

      if (shouldComplete) {
        if (
          !options.forceCheckoutUpdate &&
          completeWorkflowLockRef.current.key === todayStr &&
          nowMs - completeWorkflowLockRef.current.ts < 5000
        ) {
          return;
        }
        completeWorkflowLockRef.current = { key: todayStr, ts: nowMs };
      } else {
        completeWorkflowLockRef.current = { key: "", ts: 0 };
      }

      let activeUid = authUserId || userId;
      if (!activeUid) {
        try {
          const { data } = await supabase.auth.getUser();
          activeUid = data?.user?.id || null;
        } catch {
          activeUid = null;
        }
      }
      const activeKey = (activeUid || accountKey || "guest").toLowerCase();

      const existingDates = safeParseJson(
        localStorage.getItem(`gym_workout_dates_${activeKey}`),
        [],
      );
      const existingCompletedDates = safeParseJson(
        localStorage.getItem(`gym_completed_dates_${activeKey}`),
        [],
      );

      let updatedDates = Array.isArray(existingDates) ? [...existingDates] : [];
      let updatedCompletedDates = Array.isArray(existingCompletedDates)
        ? [...existingCompletedDates]
        : [];

      if (shouldComplete) {
        setManualUncompletedDate("", activeUid);
        updatedDates = Array.from(new Set([...updatedDates, todayStr])).sort();
        updatedCompletedDates = Array.from(
          new Set([...updatedCompletedDates, todayStr]),
        ).sort();
      } else {
        setManualUncompletedDate(todayStr, activeUid);
        updatedDates = updatedDates.filter((d) => d !== todayStr);
        updatedCompletedDates = updatedCompletedDates.filter(
          (d) => d !== todayStr,
        );
      }

      const updatedWeekStreak = deriveWeekStreakFromDates(updatedDates, now);

      writeSharedLocalJson("gym_workout_dates", updatedDates, activeUid);
      writeSharedLocalJson(
        "gym_completed_dates",
        updatedCompletedDates,
        activeUid,
      );
      writeSharedLocalJson("gym_week_streak", updatedWeekStreak, activeUid);
      getKeyVariants(activeUid).forEach((k) => {
        localStorage.setItem(`gym_week_streak_id_${k}`, currentWeekId);
      });

      setIsTodayCompleted(shouldComplete);

      if (activeUid) {
        const uidKey = activeUid.toLowerCase();

        try {
          const { data: existingHome, error: existingHomeError } =
            await supabase
              .from("user_home_states")
              .select(
                "user_id, workout_dates, water_date, is_vip, streak_floor_date, manual_unchecked_dates, updated_at",
              )
              .eq("user_id", activeUid)
              .maybeSingle();

          let finalWeekStreak = updatedWeekStreak;

          if (existingHomeError) {
            console.error(
              "Gagal membaca user_home_states:",
              existingHomeError.message,
            );
          } else {
            const cloudDates = Array.isArray(existingHome?.workout_dates)
              ? existingHome.workout_dates
              : [];
            const mergedCloudDates = shouldComplete
              ? Array.from(new Set([...cloudDates, ...updatedDates])).sort()
              : cloudDates.filter((d) => d !== todayStr);

            finalWeekStreak = deriveWeekStreakFromDates(mergedCloudDates, now);

            writeSharedLocalJson(
              "gym_workout_dates",
              mergedCloudDates,
              activeUid,
            );
            writeSharedLocalJson(
              "gym_completed_dates",
              mergedCloudDates,
              activeUid,
            );
            writeSharedLocalJson("gym_week_streak", finalWeekStreak, activeUid);

            const localManualRaw = safeParseJson(
              localStorage.getItem(`gym_manual_unchecked_${activeKey}`),
              [],
            );
            const baseManualSet = new Set(
              (Array.isArray(existingHome?.manual_unchecked_dates)
                ? existingHome.manual_unchecked_dates
                : Array.isArray(localManualRaw)
                  ? localManualRaw
                  : []
              )
                .map(normalizeToLocalDateStr)
                .filter(Boolean),
            );
            if (shouldComplete) {
              baseManualSet.delete(todayStr);
            } else {
              baseManualSet.add(todayStr);
            }
            const nextManualUnchecked = Array.from(baseManualSet).sort();
            syncManualUncheckedCache(nextManualUnchecked, activeUid);

            const prevFloor = existingHome
              ? normalizeToLocalDateStr(existingHome.streak_floor_date)
              : normalizeToLocalDateStr(
                  localStorage.getItem(`gym_streak_floor_${activeKey}`),
                );
            const prevFire = calculateFireStreak(cloudDates, now, prevFloor);
            const nextFireWithPrevFloor = calculateFireStreak(
              mergedCloudDates,
              now,
              prevFloor,
            );
            let nextStreakFloor = prevFloor;
            if (shouldComplete && prevFire === 0) {
              nextStreakFloor = todayStr;
            } else if (!shouldComplete && nextFireWithPrevFloor === 0) {
              nextStreakFloor = null;
            }
            syncStreakFloorCache(nextStreakFloor, activeUid);

            const effectiveVip =
              existingHome && typeof existingHome.is_vip === "boolean"
                ? existingHome.is_vip
                : Boolean(isVip);
            const nextFireFinal = calculateFireStreak(
              mergedCloudDates,
              now,
              nextStreakFloor,
            );
            const nextVipStreak = effectiveVip
              ? Math.ceil(nextFireFinal / DAYS_PER_FIRE_COLOR)
              : 0;
            getKeyVariants(activeUid).forEach((k) => {
              localStorage.setItem(
                `gym_vip_streak_${k}`,
                String(nextVipStreak),
              );
            });

            const existingWaterDate = normalizeToLocalDateStr(
              existingHome?.water_date || existingHome?.updated_at,
            );
            const localWaterDate = localStorage.getItem(
              `gym_water_date_${activeKey}`,
            );

            const homeUpdatePayload = {
              week_streak: finalWeekStreak,
              week_streak_id: currentWeekId,
              workout_dates: mergedCloudDates,
              is_vip: effectiveVip,
              vip_streak: nextVipStreak,
              streak_floor_date: nextStreakFloor || null,
              manual_unchecked_dates: nextManualUnchecked,
              updated_at: new Date().toISOString(),
            };
            if (
              existingWaterDate &&
              existingWaterDate !== todayStr &&
              localWaterDate !== todayStr
            ) {
              homeUpdatePayload.water_intake = 0;
              homeUpdatePayload.water_date = todayStr;
              localStorage.setItem(`gym_water_intake_${activeKey}`, "0");
              localStorage.setItem(`gym_water_date_${activeKey}`, todayStr);
            }

            const { error: saveHomeError } = existingHome
              ? await supabase
                  .from("user_home_states")
                  .update(homeUpdatePayload)
                  .eq("user_id", activeUid)
              : await supabase.from("user_home_states").upsert(
                  {
                    user_id: activeUid,
                    water_intake: 0,
                    water_date: todayStr,
                    target_water: 2500,
                    week_streak: finalWeekStreak,
                    week_streak_id: currentWeekId,
                    workout_dates: mergedCloudDates,
                    user_schedule: userSchedule,
                    is_vip: effectiveVip,
                    vip_streak: nextVipStreak,
                    streak_floor_date: nextStreakFloor || null,
                    manual_unchecked_dates: nextManualUnchecked,
                    updated_at: new Date().toISOString(),
                  },
                  { onConflict: "user_id" },
                );

            if (saveHomeError) {
              console.error(
                "Gagal menyimpan user_home_states:",
                saveHomeError.message,
              );
            }
          }

          const progressStorageKey = `gym_progress_logs_${uidKey}`;
          const parsedProgressLocal = safeParseJson(
            localStorage.getItem(progressStorageKey),
            [],
          );
          const existingProgressLocal = Array.isArray(parsedProgressLocal)
            ? parsedProgressLocal
            : [];

          if (shouldComplete) {
            if (options.fromDailyButton) {
              const { data: existingTodayLogs, error: existingTodayLogsError } =
                await supabase
                  .from("workout_progress_logs")
                  .select("id")
                  .eq("user_id", activeUid)
                  .eq("workout_date", todayStr)
                  .limit(1);

              if (existingTodayLogsError) {
                console.error(
                  "Gagal memeriksa log progres hari ini:",
                  existingTodayLogsError.message,
                );
              } else if (!existingTodayLogs || existingTodayLogs.length === 0) {
                const summaryLog = {
                  id: Date.now(),
                  date: todayStr,
                  category: "Full Body / Sesi Harian",
                  exercise: "Sesi Latihan Harian Selesai",
                  weight: 0,
                  sets: 1,
                  reps: 1,
                  totalVolume: 0,
                  duration: 30,
                };

                localStorage.setItem(
                  progressStorageKey,
                  JSON.stringify([summaryLog, ...existingProgressLocal]),
                );

                const { error: insertSummaryError } = await supabase
                  .from("workout_progress_logs")
                  .insert({
                    user_id: activeUid,
                    workout_date: todayStr,
                    category: summaryLog.category,
                    exercise: summaryLog.exercise,
                    weight: 0,
                    sets: 1,
                    reps: 1,
                    total_volume: 0,
                    duration_minutes: 30,
                  });

                if (insertSummaryError) {
                  console.error(
                    "Gagal menyimpan log ringkasan harian:",
                    insertSummaryError.message,
                  );
                }
              }
            }

            const nowIso = new Date().toISOString();
            await updateAttendanceCheckoutAfterWorkout(
              activeUid,
              todayStr,
              nowIso,
            );
          } else {
            const filteredProgress = existingProgressLocal.filter(
              (item) =>
                !(
                  item.date === todayStr &&
                  item.exercise === "Sesi Latihan Harian Selesai"
                ),
            );
            localStorage.setItem(
              progressStorageKey,
              JSON.stringify(filteredProgress),
            );

            const { error: deleteSummaryError } = await supabase
              .from("workout_progress_logs")
              .delete()
              .eq("user_id", activeUid)
              .eq("workout_date", todayStr)
              .eq("exercise", "Sesi Latihan Harian Selesai");

            if (deleteSummaryError) {
              console.error(
                "Gagal menghapus log ringkasan harian:",
                deleteSummaryError.message,
              );
            }
          }

          await syncTrainingDataToCloud(
            { week_streak: finalWeekStreak },
            activeUid,
          );
        } catch (err) {
          console.error("Gagal sinkronisasi workflow harian:", err);
        }
      } else {
        await syncTrainingDataToCloud({ week_streak: updatedWeekStreak });
      }

      notifySyncEvents({ workoutCompleted: shouldComplete });
    },
    [
      authUserId,
      userId,
      accountKey,
      isVip,
      userSchedule,
      writeSharedLocalJson,
      getKeyVariants,
      setManualUncompletedDate,
      syncManualUncheckedCache,
      syncStreakFloorCache,
      updateAttendanceCheckoutAfterWorkout,
      syncTrainingDataToCloud,
    ],
  );

  const applyLocalTrainingCache = useCallback((keyToRead) => {
    const todayStr = getLocalDateKey();
    const fav = safeParseJson(
      localStorage.getItem(`gym_favorites_${keyToRead}`),
      {},
    );
    const custom = safeParseJson(
      localStorage.getItem(`gym_custom_workouts_${keyToRead}`),
      [],
    );
    const schedule = normalizeSchedule(
      safeParseJson(
        localStorage.getItem(`gym_user_schedule_${keyToRead}`),
        null,
      ),
    );
    const history = safeParseJson(
      localStorage.getItem(`gym_workout_history_${keyToRead}`),
      [],
    );
    const workoutDates = safeParseJson(
      localStorage.getItem(`gym_workout_dates_${keyToRead}`),
      [],
    );
    const completedDates = safeParseJson(
      localStorage.getItem(`gym_completed_dates_${keyToRead}`),
      [],
    );
    const streak = safeParseJson(
      localStorage.getItem(`gym_week_streak_${keyToRead}`),
      {},
    );
    const cachedAtt = safeParseJson(
      localStorage.getItem(`gym_attendance_${keyToRead}`),
      [],
    );
    const checkedInLocal =
      Array.isArray(cachedAtt) &&
      cachedAtt.some((item) => item.date === todayStr);

    const todayCountInHistory = Array.isArray(history)
      ? history.filter(
          (item) => item.isoDate === todayStr && isCountableWorkoutLog(item),
        ).length
      : 0;

    let isManuallyUncompleted = false;
    try {
      const uncheckedList = safeParseJson(
        localStorage.getItem(`gym_manual_unchecked_${keyToRead}`),
        [],
      );
      isManuallyUncompleted =
        localStorage.getItem(`gym_manual_uncompleted_date_${keyToRead}`) ===
          todayStr ||
        (Array.isArray(uncheckedList) &&
          uncheckedList.map(normalizeToLocalDateStr).includes(todayStr));
    } catch {
      isManuallyUncompleted = false;
    }

    const isLockedDoneToday =
      !isManuallyUncompleted &&
      ((Array.isArray(workoutDates) && workoutDates.includes(todayStr)) ||
        (Array.isArray(completedDates) && completedDates.includes(todayStr)) ||
        todayCountInHistory >= AUTO_COMPLETE_WORKOUT_THRESHOLD);

    setFavorites(fav && typeof fav === "object" ? fav : {});
    setCustomWorkouts(Array.isArray(custom) ? custom : []);
    setUserSchedule(schedule);
    setWorkoutHistory(Array.isArray(history) ? history : []);
    setHasCheckedInToday(checkedInLocal);
    setIsTodayCompleted(isLockedDoneToday);

    return { fav, custom, schedule, history, streak };
  }, []);

  const resetTransientUiState = useCallback(() => {
    setShowCompleteTodayModal(false);
    setAutoCompleteBanner("");
    setShowHistoryModal(false);
    setShowScheduleModal(false);
    setShowCustomModal(false);
    setIsTypeDropdownOpen(false);
    setIsCategoryDropdownOpen(false);
    setIsExerciseDropdownOpen(false);
    setOpenPhasePicker(null);
    setSearchQuery("");
    setIsFavoritesOnly(false);
    setSelectedTypeFilter("Semua");
    setCustomTitle("");
    setCustomTarget(getDefaultTargetByCategory("Chest"));
    setCustomScheduleDays([]);
    setAddToScheduleDirect(false);
    setIsManualExerciseInput(false);
    setStartingWorkoutId(null);
    setIsUpdatingTodayStatus(false);
    setIsSavingSession(false);
    setIsSavingAndAdvancing(false);
    setSelectedWorkout(null);
    setIsPlayingVideo(false);
    setVideoError(false);
    setScheduleTargetWorkout(null);
    setActiveScheduleDay(null);
    setTimerWarning("");
    setWorkoutNote("");
    setSetsData(DEFAULT_SETS_TEMPLATE());
    setSessionTime(0);
    setCardioTime(0);
    setDefaultRestTime(180);
    setRestTime(180);
    setLockedCalories(null);
    setOtherRounds(0);
    setTwisterReps(0);
    setIsSessionRunning(false);
    setIsCardioRunning(false);
    setIsResting(false);
    sessionBaseSecondsRef.current = 0;
    sessionStartedAtRef.current = null;
    cardioBaseSecondsRef.current = 0;
    cardioStartedAtRef.current = null;
    restEndAtRef.current = null;
    sessionTimeRef.current = 0;
    cardioTimeRef.current = 0;
    restTimeRef.current = 180;
    isSavingLockRef.current = false;
    skipDraftPersistRef.current = false;
    completeWorkflowLockRef.current = { key: "", ts: 0 };
    hasRestoredSessionForKeyRef.current = "";
    manualUncompletedDateRef.current = "";
  }, []);

  const latestLoadHelpersRef = useRef({
    todayShortKey,
    checkLocalAttendanceToday,
    applyLocalTrainingCache,
    restoreActiveSessionForKey,
    resetTransientUiState,
    writeSharedLocalJson,
    completeTodayWorkoutWorkflow,
    getManualUncompletedDate,
    setManualUncompletedDate,
    syncManualUncheckedCache,
    syncStreakFloorCache,
  });

  useEffect(() => {
    latestLoadHelpersRef.current = {
      todayShortKey,
      checkLocalAttendanceToday,
      applyLocalTrainingCache,
      restoreActiveSessionForKey,
      resetTransientUiState,
      writeSharedLocalJson,
      completeTodayWorkoutWorkflow,
      getManualUncompletedDate,
      setManualUncompletedDate,
      syncManualUncheckedCache,
      syncStreakFloorCache,
    };
  });

  useEffect(() => {
    let isMounted = true;
    let isFetchingUid = "";

    const loadTrainingForUser = async (uid) => {
      if (!isMounted) return;
      const targetKey = uid || "__guest__";
      if (isFetchingUid === targetKey) return;
      isFetchingUid = targetKey;

      const {
        checkLocalAttendanceToday: curCheckLocalAtt,
        applyLocalTrainingCache: curApplyCache,
        restoreActiveSessionForKey: curRestoreSession,
        resetTransientUiState: curResetUi,
        writeSharedLocalJson: curWriteLocal,
        getManualUncompletedDate: curGetManualUncompletedDate,
        setManualUncompletedDate: curSetManualUncompletedDate,
        syncManualUncheckedCache: curSyncManualUncheckedCache,
        syncStreakFloorCache: curSyncStreakFloorCache,
      } = latestLoadHelpersRef.current;

      if (activeAuthUidRef.current && activeAuthUidRef.current !== uid) {
        curResetUi();
      }

      if (!uid) {
        setAuthUserId(null);
        activeAuthUidRef.current = null;
        const guestKey = (accountKey || "guest").toLowerCase();
        curApplyCache(guestKey);
        curRestoreSession(guestKey);
        isFetchingUid = "";
        return;
      }

      const uidKey = uid.toLowerCase();
      const todayStr = getLocalDateKey();
      setAuthUserId(uid);
      activeAuthUidRef.current = uid;

      const localCache = curApplyCache(uidKey);
      curRestoreSession(uidKey);

      setIsSyncingCloud(true);
      try {
        const [trainingRes, homeRes, todayProgressRes, attendanceRes] =
          await Promise.all([
            supabase
              .from("user_training_data")
              .select("*")
              .eq("user_id", uid)
              .maybeSingle(),
            supabase
              .from("user_home_states")
              .select(
                "workout_dates, week_streak, manual_unchecked_dates, streak_floor_date",
              )
              .eq("user_id", uid)
              .maybeSingle(),
            supabase
              .from("workout_progress_logs")
              .select("id, exercise, category, sets")
              .eq("user_id", uid)
              .eq("workout_date", todayStr),
            supabase
              .from("gym_attendance_logs")
              .select("id")
              .eq("user_id", uid)
              .eq("check_in_date", todayStr)
              .limit(1)
              .maybeSingle(),
          ]);

        if (!isMounted) return;

        if (trainingRes.error) {
          console.error(
            "Gagal memuat user_training_data:",
            trainingRes.error.message,
          );
        }
        if (homeRes.error) {
          console.error(
            "Gagal memuat user_home_states:",
            homeRes.error.message,
          );
        }
        if (todayProgressRes.error) {
          console.error(
            "Gagal memuat workout_progress_logs:",
            todayProgressRes.error.message,
          );
        }
        if (attendanceRes.error) {
          console.error(
            "Gagal memuat gym_attendance_logs:",
            attendanceRes.error.message,
          );
        }

        const hasCloudCheckInToday = Boolean(attendanceRes?.data?.id);
        const hasLocalCheckInToday = curCheckLocalAtt(uid);
        setHasCheckedInToday(hasCloudCheckInToday || hasLocalCheckInToday);

        const data = trainingRes.data;
        const homeData = homeRes.data;
        const todayProgressRows = Array.isArray(todayProgressRes.data)
          ? todayProgressRes.data
          : [];
        const cloudTodayProgressCount = todayProgressRows.filter(
          isCountableProgressRow,
        ).length;
        const hasManualSummaryLogToday = todayProgressRows.some(
          (row) => row.exercise === "Sesi Latihan Harian Selesai",
        );

        const cloudWorkoutDates = Array.isArray(homeData?.workout_dates)
          ? homeData.workout_dates
          : [];
        const localCompletedDates = safeParseJson(
          localStorage.getItem(`gym_completed_dates_${uidKey}`),
          [],
        );
        const localWorkoutDates = safeParseJson(
          localStorage.getItem(`gym_workout_dates_${uidKey}`),
          [],
        );
        const hasCloudHome = !homeRes.error && Boolean(homeData);
        const cloudManualUnchecked = Array.isArray(
          homeData?.manual_unchecked_dates,
        )
          ? Array.from(
              new Set(
                homeData.manual_unchecked_dates
                  .map(normalizeToLocalDateStr)
                  .filter(Boolean),
              ),
            ).sort()
          : [];
        if (hasCloudHome) {
          if (Array.isArray(homeData?.manual_unchecked_dates)) {
            curSyncManualUncheckedCache(cloudManualUnchecked, uid);
          }
          if (
            Object.prototype.hasOwnProperty.call(homeData, "streak_floor_date")
          ) {
            curSyncStreakFloorCache(homeData.streak_floor_date, uid);
          }
        }
        const isManuallyUncompleted =
          hasCloudHome && Array.isArray(homeData?.manual_unchecked_dates)
            ? cloudManualUnchecked.includes(todayStr)
            : curGetManualUncompletedDate(uid) === todayStr;

        if (trainingRes.error) {
          // Jangan timpa cloud dengan cache lokal jika SELECT gagal
        } else if (data) {
          const finalFav =
            data.favorites && typeof data.favorites === "object"
              ? data.favorites
              : {};
          const finalCustom = Array.isArray(data.custom_workouts)
            ? data.custom_workouts
            : [];
          const finalSchedule = normalizeSchedule(data.user_schedule);
          const finalHistory = (
            Array.isArray(data.workout_history) ? data.workout_history : []
          ).sort((a, b) => (Number(b.id) || 0) - (Number(a.id) || 0));

          const historyTodayCount = finalHistory.filter(
            (item) => item.isoDate === todayStr && isCountableWorkoutLog(item),
          ).length;

          const isDoneToday =
            cloudWorkoutDates.includes(todayStr) ||
            (!isManuallyUncompleted &&
              (localCompletedDates.includes(todayStr) ||
                localWorkoutDates.includes(todayStr) ||
                hasManualSummaryLogToday ||
                cloudTodayProgressCount >= AUTO_COMPLETE_WORKOUT_THRESHOLD ||
                historyTodayCount >= AUTO_COMPLETE_WORKOUT_THRESHOLD));

          const mergedDates = isDoneToday
            ? Array.from(
                new Set([
                  ...cloudWorkoutDates,
                  ...localCompletedDates,
                  ...localWorkoutDates,
                  todayStr,
                ]),
              ).sort()
            : Array.from(
                new Set(
                  [
                    ...cloudWorkoutDates,
                    ...localCompletedDates,
                    ...localWorkoutDates,
                  ].filter((d) => d !== todayStr),
                ),
              ).sort();

          const finalStreak = deriveWeekStreakFromDates(mergedDates);

          setFavorites(finalFav);
          setCustomWorkouts(finalCustom);
          setUserSchedule(finalSchedule);
          setWorkoutHistory(finalHistory);
          setIsTodayCompleted(isDoneToday);

          curWriteLocal("gym_favorites", finalFav, uid);
          curWriteLocal("gym_custom_workouts", finalCustom, uid);
          curWriteLocal("gym_user_schedule", finalSchedule, uid);
          curWriteLocal("gym_workout_history", finalHistory, uid);

          if (!homeRes.error) {
            if (cloudWorkoutDates.includes(todayStr) && isManuallyUncompleted) {
              if (cloudManualUnchecked.includes(todayStr)) {
                const cleanedManual = cloudManualUnchecked.filter(
                  (d) => d !== todayStr,
                );
                curSyncManualUncheckedCache(cleanedManual, uid);
                const { error: cleanErr } = await supabase
                  .from("user_home_states")
                  .update({ manual_unchecked_dates: cleanedManual })
                  .eq("user_id", uid);
                if (cleanErr) {
                  console.error(
                    "Gagal membersihkan manual_unchecked_dates:",
                    cleanErr.message,
                  );
                }
              } else {
                curSetManualUncompletedDate("", uid);
              }
            }
            curWriteLocal("gym_workout_dates", mergedDates, uid);
            curWriteLocal("gym_completed_dates", mergedDates, uid);
            curWriteLocal("gym_week_streak", finalStreak, uid);

            if (isDoneToday && !cloudWorkoutDates.includes(todayStr)) {
              await curCompleteWorkflow(true, {
                fromDailyButton: false,
              });
            }
          }
        } else {
          const isDoneToday =
            cloudWorkoutDates.includes(todayStr) ||
            (!isManuallyUncompleted &&
              (localCompletedDates.includes(todayStr) ||
                localWorkoutDates.includes(todayStr) ||
                hasManualSummaryLogToday ||
                cloudTodayProgressCount >= AUTO_COMPLETE_WORKOUT_THRESHOLD));
          setIsTodayCompleted(isDoneToday);

          if (
            !homeRes.error &&
            cloudWorkoutDates.includes(todayStr) &&
            isManuallyUncompleted
          ) {
            if (cloudManualUnchecked.includes(todayStr)) {
              const cleanedManual = cloudManualUnchecked.filter(
                (d) => d !== todayStr,
              );
              curSyncManualUncheckedCache(cleanedManual, uid);
              const { error: cleanErr } = await supabase
                .from("user_home_states")
                .update({ manual_unchecked_dates: cleanedManual })
                .eq("user_id", uid);
              if (cleanErr) {
                console.error(
                  "Gagal membersihkan manual_unchecked_dates:",
                  cleanErr.message,
                );
              }
            } else {
              curSetManualUncompletedDate("", uid);
            }
          }

          const { error: initError } = await supabase
            .from("user_training_data")
            .upsert(
              {
                user_id: uid,
                favorites: localCache.fav,
                custom_workouts: localCache.custom,
                user_schedule: localCache.schedule,
                workout_history: localCache.history,
                week_streak: localCache.streak,
                updated_at: new Date().toISOString(),
              },
              { onConflict: "user_id" },
            );

          if (initError) {
            console.error(
              "Gagal inisialisasi user_training_data:",
              initError.message,
            );
          }

          if (
            !homeRes.error &&
            isDoneToday &&
            !cloudWorkoutDates.includes(todayStr)
          ) {
            await curCompleteWorkflow(true, {
              fromDailyButton: false,
            });
          }
        }
      } catch (err) {
        console.error("Gagal memuat sinkronisasi Training:", err);
      } finally {
        isFetchingUid = "";
        if (isMounted) setIsSyncingCloud(false);
      }
    };

    if (userId) {
      loadTrainingForUser(userId);
    } else {
      supabase.auth.getUser().then(({ data }) => {
        if (!isMounted) return;
        loadTrainingForUser(data?.user?.id || null);
      });
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!isMounted) return;
      if (event === "TOKEN_REFRESHED") return;

      if (event === "SIGNED_OUT" || !session?.user?.id) {
        activeAuthUidRef.current = null;
        latestLoadHelpersRef.current.resetTransientUiState();
        setAuthUserId(null);
        setFavorites({});
        setCustomWorkouts([]);
        setUserSchedule(createEmptySchedule());
        setWorkoutHistory([]);
        setHasCheckedInToday(false);
        setIsTodayCompleted(false);
        return;
      }

      if (activeAuthUidRef.current === session.user.id) {
        return;
      }

      latestLoadHelpersRef.current.resetTransientUiState();
      loadTrainingForUser(session.user.id);
    });

    return () => {
      isMounted = false;
      subscription?.unsubscribe();
    };
  }, [userId, accountKey]);

  useEffect(() => {
    const syncTodayStatus = () => {
      if (checkLocalAttendanceToday()) {
        setHasCheckedInToday(true);
      } else {
        verifyCheckedInToday().then((isChecked) => {
          setHasCheckedInToday(Boolean(isChecked));
        });
      }

      const todayStr = getLocalDateKey();
      const keys = getKeyVariants();
      const isManuallyUncompleted = getManualUncompletedDate() === todayStr;
      const isDone =
        !isManuallyUncompleted &&
        keys.some((k) => {
          const workoutDates = safeParseJson(
            localStorage.getItem(`gym_workout_dates_${k}`),
            [],
          );
          const completedDates = safeParseJson(
            localStorage.getItem(`gym_completed_dates_${k}`),
            [],
          );
          const history = safeParseJson(
            localStorage.getItem(`gym_workout_history_${k}`),
            [],
          );
          const todayHistCount = Array.isArray(history)
            ? history.filter(
                (item) =>
                  item.isoDate === todayStr && isCountableWorkoutLog(item),
              ).length
            : 0;

          return (
            (Array.isArray(workoutDates) && workoutDates.includes(todayStr)) ||
            (Array.isArray(completedDates) &&
              completedDates.includes(todayStr)) ||
            todayHistCount >= AUTO_COMPLETE_WORKOUT_THRESHOLD
          );
        });
      setIsTodayCompleted(isDone);
    };
    window.addEventListener("storage", syncTodayStatus);
    window.addEventListener("gym_home_sync", syncTodayStatus);
    window.addEventListener("gym_attendance_updated", syncTodayStatus);
    window.addEventListener("focus", syncTodayStatus);
    const midnightWatcher = setInterval(() => {
      const latestDateStr = getLocalDateKey();
      if (latestDateStr !== lastDateRef.current) {
        lastDateRef.current = latestDateStr;
        setDateTick(latestDateStr);
        syncTodayStatus();
      }
    }, 60000);
    return () => {
      window.removeEventListener("storage", syncTodayStatus);
      window.removeEventListener("gym_home_sync", syncTodayStatus);
      window.removeEventListener("gym_attendance_updated", syncTodayStatus);
      window.removeEventListener("focus", syncTodayStatus);
      clearInterval(midnightWatcher);
    };
  }, [
    getKeyVariants,
    getManualUncompletedDate,
    checkLocalAttendanceToday,
    verifyCheckedInToday,
  ]);

  useEffect(() => {
    const todayStr = getLocalDateKey();
    if (getManualUncompletedDate() === todayStr) return;

    const todayCount = Array.isArray(workoutHistory)
      ? workoutHistory.filter(
          (item) => item.isoDate === todayStr && isCountableWorkoutLog(item),
        ).length
      : 0;

    if (todayCount >= AUTO_COMPLETE_WORKOUT_THRESHOLD && !isTodayCompleted) {
      setIsTodayCompleted(true);
      completeTodayWorkoutWorkflow(true, { fromDailyButton: false });
      setAutoCompleteBanner(
        `🎉 ${todayCount} latihan hari ini selesai! Status latihan otomatis ditandai selesai di Beranda & jam keluar absensi gym tercatat.`,
      );
    }
  }, [
    workoutHistory,
    isTodayCompleted,
    completeTodayWorkoutWorkflow,
    getManualUncompletedDate,
  ]);

  const handleConfirmToggleCompleteToday = async () => {
    if (isSuspended) {
      if (setActiveMenu) setActiveMenu("Attendance");
      return;
    }
    if (!isVip) {
      if (onRestrictedClick) onRestrictedClick();
      return;
    }
    if (!hasCheckedInToday || isUpdatingTodayStatus) return;
    setIsUpdatingTodayStatus(true);
    try {
      const nextStatus = !isTodayCompleted;
      await completeTodayWorkoutWorkflow(nextStatus, {
        fromDailyButton: true,
      });
      setShowCompleteTodayModal(false);
    } finally {
      setIsUpdatingTodayStatus(false);
    }
  };

  const restPresets = [60, 90, 120, 180];
  const hasAnyCompletedSet = setsData.some((s) => s.completed);
  const canStartRest =
    isSessionRunning || sessionTime > 0 || hasAnyCompletedSet;

  useEffect(() => {
    if (!canStartRest && isResting) {
      restEndAtRef.current = null;
      setIsResting(false);
      setRestTime(defaultRestTime);
    }
  }, [canStartRest, isResting, defaultRestTime]);

  const getWorkoutMode = (workout) => {
    if (!workout) return "non_cardio";
    if (workout.sessionType) return workout.sessionType;
    if (workout.id === 1 || workout.id === 2 || workout.id === 20) {
      return "cardio";
    }
    return "non_cardio";
  };

  useEffect(() => {
    return () => {
      if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, []);

  const playBeepSound = () => {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current || audioCtxRef.current.state === "closed") {
        audioCtxRef.current = new AudioCtx();
      }
      const audioCtx = audioCtxRef.current;
      if (audioCtx.state === "suspended") {
        audioCtx.resume().catch(() => {});
      }

      const playSingleBeep = (freq, startTime, duration) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, startTime);
        gain.gain.setValueAtTime(0.15, startTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(startTime);
        osc.stop(startTime + duration);
      };

      const now = audioCtx.currentTime;
      playSingleBeep(880, now, 0.15);
      playSingleBeep(880, now + 0.2, 0.15);
      playSingleBeep(1174.66, now + 0.4, 0.3);
    } catch (e) {
      console.error("Gagal memutar audio beep", e);
    }
  };

  useEffect(() => {
    let timer;
    const mode = getWorkoutMode(selectedWorkout);
    if (
      selectedWorkout &&
      (mode === "non_cardio" || mode === "other") &&
      isSessionRunning
    ) {
      if (!sessionStartedAtRef.current) {
        sessionBaseSecondsRef.current = sessionTime;
        sessionStartedAtRef.current = Date.now();
      }
      timer = setInterval(() => {
        const elapsed =
          sessionBaseSecondsRef.current +
          Math.max(
            0,
            Math.floor((Date.now() - sessionStartedAtRef.current) / 1000),
          );
        setSessionTime(elapsed);
      }, 500);
    }
    return () => clearInterval(timer);
  }, [selectedWorkout, isSessionRunning]);

  useEffect(() => {
    let timer;
    const mode = getWorkoutMode(selectedWorkout);
    if (selectedWorkout && mode === "cardio" && isCardioRunning) {
      if (!cardioStartedAtRef.current) {
        cardioBaseSecondsRef.current = cardioTime;
        cardioStartedAtRef.current = Date.now();
      }
      timer = setInterval(() => {
        const elapsed =
          cardioBaseSecondsRef.current +
          Math.max(
            0,
            Math.floor((Date.now() - cardioStartedAtRef.current) / 1000),
          );
        setCardioTime(elapsed);
      }, 500);
    }
    return () => clearInterval(timer);
  }, [selectedWorkout, isCardioRunning]);

  useEffect(() => {
    let timer;
    if (selectedWorkout && isResting) {
      if (!restEndAtRef.current) {
        restEndAtRef.current = Date.now() + restTime * 1000;
      }
      timer = setInterval(() => {
        if (!restEndAtRef.current) return;
        const remaining = Math.max(
          0,
          Math.ceil((restEndAtRef.current - Date.now()) / 1000),
        );
        setRestTime(remaining);
        if (remaining === 0) {
          clearInterval(timer);
          restEndAtRef.current = null;
          setIsResting(false);
          playBeepSound();
        }
      }, 250);
    }
    return () => clearInterval(timer);
  }, [selectedWorkout, isResting]);

  const toggleFavorite = (id) => {
    setFavorites((prev) => {
      const updated = { ...prev, [id]: !prev[id] };
      writeSharedLocalJson("gym_favorites", updated);
      syncTrainingDataToCloud({ favorites: updated });
      return updated;
    });
  };

  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, "0")}:${secs
      .toString()
      .padStart(2, "0")}`;
  };

  const getUserWeightKg = () => {
    const candidatePrefixes = [
      "gym_nutrition",
      "gym_nutrition_profile",
      "gym_nutrition_data",
      "gym_user_profile",
      "gym_body_weight",
    ];
    for (const k of getKeyVariants()) {
      for (const prefix of candidatePrefixes) {
        try {
          const raw = localStorage.getItem(`${prefix}_${k}`);
          if (!raw) continue;
          const parsed = safeParseJson(raw, null);
          const rawCandidate =
            typeof parsed === "number"
              ? parsed
              : (parsed?.profile?.weight ??
                parsed?.profile?.weightKg ??
                parsed?.weight ??
                parsed?.weightKg ??
                parsed?.currentWeight ??
                parsed?.bodyWeight ??
                (typeof parsed === "string" ? parsed : raw));
          const candidate =
            typeof rawCandidate === "number"
              ? rawCandidate
              : typeof rawCandidate === "string"
                ? Number(rawCandidate.trim().replace(",", "."))
                : NaN;
          if (
            Number.isFinite(candidate) &&
            candidate >= 25 &&
            candidate <= 250
          ) {
            return candidate;
          }
        } catch {
          // Lanjutkan ke kandidat berikutnya
        }
      }
    }
    return 60;
  };

  const calculateCalories = (overrideSeconds = null) => {
    if (!selectedWorkout) return 0;
    const effectiveSeconds =
      typeof overrideSeconds === "number" ? overrideSeconds : cardioTime;
    const minutes = effectiveSeconds / 60;
    const userWeightKg = getUserWeightKg();

    if (selectedWorkout.id === 1) {
      let met = 3.0;
      if (speedVal > 4.0 && speedVal <= 7.0) met = 6.0;
      else if (speedVal > 7.0) met = 9.5;
      met += (inclineVal / 2) * 0.5;
      return Math.round((met * userWeightKg * minutes) / 60);
    } else if (selectedWorkout.id === 2) {
      const met = 6.8;
      return Math.round((met * userWeightKg * minutes) / 60);
    } else if (selectedWorkout.id === 20) {
      const met = 3.5;
      return Math.round((met * userWeightKg * minutes) / 60);
    } else if (getWorkoutMode(selectedWorkout) === "cardio") {
      const metMap = { ringan: 4.5, sedang: 6.5, intens: 8.8 };
      const met = metMap[customCardioIntensity] || 6.5;
      return Math.round((met * userWeightKg * minutes) / 60);
    }
    return 0;
  };

  const getLastSessionHint = (workoutTitle) => {
    if (!workoutTitle) return null;
    const found = workoutHistory.find(
      (item) =>
        item.title === workoutTitle &&
        item.sessionMode === "non_cardio" &&
        item.bestWeight !== undefined &&
        item.bestReps !== undefined,
    );
    return found ? `${found.bestWeight} kg × ${found.bestReps} reps` : null;
  };

  const firstUncompletedIndex = setsData.findIndex((s) => !s.completed);
  const allSetsCompleted = setsData.length > 0 && firstUncompletedIndex === -1;
  const activeSetNumber = allSetsCompleted
    ? setsData.length
    : firstUncompletedIndex + 1;

  const canCompleteSet = isSessionRunning;

  const handleStartWorkout = async (
    workout,
    fromScheduleDay = null,
    options = {},
  ) => {
    if (!workout) return;
    if (isSuspended) {
      if (setActiveMenu) setActiveMenu("Attendance");
      return;
    }
    if (!isVip) {
      if (onRestrictedClick) onRestrictedClick();
      return;
    }
    if (!options.skipCheckInVerification && startingWorkoutId === workout.id) {
      return;
    }
    setStartingWorkoutId(workout.id);

    try {
      if (!options.skipCheckInVerification) {
        const hasCheckedIn = await verifyCheckedInToday();
        setHasCheckedInToday(Boolean(hasCheckedIn));
        if (!hasCheckedIn) {
          sessionStorage.setItem(
            "gym_checkin_required_notice",
            isSunday
              ? "Hari Minggu gedung gym tutup (khusus latihan mandiri di rumah atau gym lain). Masukkan Kode Unik Home Workout milik akunmu di halaman Absensi terlebih dahulu untuk membuka menu Latihan."
              : "Kamu wajib melakukan Check-In QR atau Kode Harian di lokasi gym terlebih dahulu sebelum memulai latihan.",
          );
          if (setActiveMenu) {
            setActiveMenu("Attendance");
          }
          return;
        }
      }

      getKeyVariants().forEach((k) => {
        localStorage.setItem(`gym_last_activity_${k}`, String(Date.now()));
      });

      skipDraftPersistRef.current = false;
      setSelectedWorkout(workout);
      setActiveScheduleDay(
        fromScheduleDay || activeScheduleDay || selectedScheduleDay || null,
      );
      setWorkoutNote("");
      setOpenPhasePicker(null);
      setIsPlayingVideo(false);
      setVideoError(false);
      setTimerWarning("");

      const mode = getWorkoutMode(workout);

      if (mode === "cardio") {
        cardioBaseSecondsRef.current = 0;
        cardioStartedAtRef.current = null;
        setCardioTime(0);
        setIsCardioRunning(false);
        setLockedCalories(null);
        setWarmupMins(5);
        setMainMins(20);
        setCooldownMins(5);
        setCustomCardioIntensity("sedang");

        if (workout.id === 1) {
          setSpeedVal(1.0);
          setInclineVal(2);
        } else if (workout.id === 2) {
          setSpeedVal(60);
          setInclineVal(4);
        } else if (workout.id === 20) {
          setTwisterReps(0);
        }
      } else if (mode === "other") {
        sessionBaseSecondsRef.current = 0;
        sessionStartedAtRef.current = null;
        setSessionTime(0);
        setIsSessionRunning(false);
        setOtherRounds(0);
      } else {
        sessionBaseSecondsRef.current = 0;
        sessionStartedAtRef.current = null;
        restEndAtRef.current = null;
        setSessionTime(0);
        setIsSessionRunning(false);
        setRestTime(defaultRestTime);
        setIsResting(false);
        setSetsData(DEFAULT_SETS_TEMPLATE());
      }
    } finally {
      setStartingWorkoutId(null);
    }
  };

  // BUKA MODAL TAMBAH LATIHAN LAINNYA (TERMASUK + KETIK MANUAL) DENGAN HARI JADWAL TERPILIH
  const openCustomExerciseModal = () => {
    const defaultDay =
      activeScheduleDay || selectedScheduleDay || todayIndonesianDay || "Senin";

    setCustomSessionType("non_cardio");
    setCustomCategory("Chest");
    setCustomTitle("");
    setCustomTarget(getDefaultTargetByCategory("Chest"));
    setIsManualExerciseInput(false);
    setIsCategoryDropdownOpen(false);
    setIsExerciseDropdownOpen(false);
    setSelectedScheduleDay(defaultDay);
    setAddToScheduleDirect(true);
    setCustomScheduleDays([defaultDay]);
    setShowCustomModal(true);
  };

  const toggleCustomScheduleDay = (day) => {
    setCustomScheduleDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day],
    );
  };

  // SIMPAN LATIHAN LAINNYA (PILIH DAFTAR ATAU + KETIK MANUAL) + SINKRON KE JADWAL & SUPABASE
  const handleCreateCustomWorkout = (e) => {
    e.preventDefault();
    const trimmedTitle = customTitle.trim();
    if (!trimmedTitle) return;
    if (addToScheduleDirect && customScheduleDays.length === 0) return;

    const sessionLabels = {
      non_cardio: {
        sets: "4 set × 10 - 12 reps",
        duration: "15 - 20 menit",
        badge: "Non-Kardio",
      },
      cardio: {
        sets: "Kardio & Stamina",
        duration: "20 - 30 menit",
        badge: "Kardio",
      },
      other: {
        sets: "Sesi Bebas / Mandiri",
        duration: "Fleksibel",
        badge: "Lainnya",
      },
    };

    const meta = sessionLabels[customSessionType] || sessionLabels.non_cardio;

    const newWorkout = {
      id: `custom_${Date.now()}`,
      title: trimmedTitle,
      category: customCategory,
      sessionType: customSessionType,
      sessionBadge: meta.badge,
      duration: meta.duration,
      sets: meta.sets,
      target: customTarget.trim() || getDefaultTargetByCategory(customCategory),
      isCustom: true,
    };

    const updatedCustom = [newWorkout, ...customWorkouts];
    setCustomWorkouts(updatedCustom);
    writeSharedLocalJson("gym_custom_workouts", updatedCustom);

    let nextScheduleForCloud = userSchedule;

    if (addToScheduleDirect && customScheduleDays.length > 0) {
      const nextSchedule = { ...userSchedule };
      customScheduleDays.forEach((day) => {
        const currentDayList = nextSchedule[day] || [];
        const exists = currentDayList.some(
          (item) => String(item.id) === String(newWorkout.id),
        );
        if (!exists) {
          nextSchedule[day] = [
            ...currentDayList,
            { ...newWorkout, isUserCreated: true },
          ];
        }
      });
      setUserSchedule(nextSchedule);
      nextScheduleForCloud = nextSchedule;
      writeSharedLocalJson("gym_user_schedule", nextSchedule);
      setSelectedScheduleDay(customScheduleDays[0]);
      notifySyncEvents();
    }

    const cloudOverrides = { custom_workouts: updatedCustom };
    if (addToScheduleDirect && customScheduleDays.length > 0) {
      cloudOverrides.user_schedule = nextScheduleForCloud;
    }
    syncTrainingDataToCloud(cloudOverrides);

    setCustomTitle("");
    setCustomTarget(getDefaultTargetByCategory("Chest"));
    setCustomSessionType("non_cardio");
    setCustomCategory("Chest");
    setIsManualExerciseInput(false);
    setIsCategoryDropdownOpen(false);
    setIsExerciseDropdownOpen(false);
    setAddToScheduleDirect(false);
    setCustomScheduleDays([]);
    setShowCustomModal(false);
  };

  const handleDeleteCustomWorkout = (workoutId) => {
    if (!confirm("Hapus latihan kustom ini dari daftar?")) return;

    const updatedCustom = customWorkouts.filter(
      (w) => String(w.id) !== String(workoutId),
    );
    setCustomWorkouts(updatedCustom);
    writeSharedLocalJson("gym_custom_workouts", updatedCustom);

    const updatedSchedule = createEmptySchedule();
    DAYS_OF_WEEK.forEach((day) => {
      updatedSchedule[day] = (userSchedule[day] || []).filter(
        (item) => String(item.id) !== String(workoutId),
      );
    });
    setUserSchedule(updatedSchedule);
    writeSharedLocalJson("gym_user_schedule", updatedSchedule);
    notifySyncEvents();

    syncTrainingDataToCloud({
      custom_workouts: updatedCustom,
      user_schedule: updatedSchedule,
    });
  };

  const handleToggleSessionTimer = () => {
    setTimerWarning("");
    if (isSessionRunning) {
      const elapsed = sessionStartedAtRef.current
        ? sessionBaseSecondsRef.current +
          Math.max(
            0,
            Math.floor((Date.now() - sessionStartedAtRef.current) / 1000),
          )
        : sessionTime;
      sessionBaseSecondsRef.current = elapsed;
      sessionStartedAtRef.current = null;
      sessionTimeRef.current = elapsed;
      setSessionTime(elapsed);
      setIsSessionRunning(false);
    } else {
      sessionBaseSecondsRef.current = sessionTime;
      sessionStartedAtRef.current = Date.now();
      setIsSessionRunning(true);
    }
  };

  const handleResetSessionTimer = () => {
    sessionBaseSecondsRef.current = 0;
    sessionStartedAtRef.current = null;
    sessionTimeRef.current = 0;
    setSessionTime(0);
    setIsSessionRunning(false);
    setTimerWarning("");
    if (!setsData.some((s) => s.completed)) {
      restEndAtRef.current = null;
      restTimeRef.current = defaultRestTime;
      setIsResting(false);
      setRestTime(defaultRestTime);
    }
    setDraftRevision((v) => v + 1);
  };

  const handleToggleCardio = () => {
    if (isCardioRunning) {
      const elapsed = cardioStartedAtRef.current
        ? cardioBaseSecondsRef.current +
          Math.max(
            0,
            Math.floor((Date.now() - cardioStartedAtRef.current) / 1000),
          )
        : cardioTime;
      cardioBaseSecondsRef.current = elapsed;
      cardioStartedAtRef.current = null;
      cardioTimeRef.current = elapsed;
      setCardioTime(elapsed);
      setLockedCalories(calculateCalories(elapsed));
      setIsCardioRunning(false);
    } else {
      cardioBaseSecondsRef.current = cardioTime;
      cardioStartedAtRef.current = Date.now();
      setLockedCalories(null);
      setIsCardioRunning(true);
    }
  };

  const handleResetCardio = () => {
    cardioBaseSecondsRef.current = 0;
    cardioStartedAtRef.current = null;
    cardioTimeRef.current = 0;
    setCardioTime(0);
    setIsCardioRunning(false);
    setLockedCalories(null);
    setDraftRevision((v) => v + 1);
  };

  const handleSelectRestPreset = (sec) => {
    restTimeRef.current = sec;
    setDefaultRestTime(sec);
    setRestTime(sec);
    if (isResting) {
      restEndAtRef.current = Date.now() + sec * 1000;
    } else {
      restEndAtRef.current = null;
    }
  };

  const handleAddRest30Seconds = () => {
    if (!canStartRest) {
      setTimerWarning(
        "Mulai waktu sesi latihan terlebih dahulu sebelum menjalankan istirahat antar set.",
      );
      return;
    }
    setTimerWarning("");
    const currentRemaining =
      isResting && restEndAtRef.current
        ? Math.max(0, Math.ceil((restEndAtRef.current - Date.now()) / 1000))
        : restTime;
    const nextSec = currentRemaining + 30;
    restTimeRef.current = nextSec;
    setRestTime(nextSec);
    restEndAtRef.current = Date.now() + nextSec * 1000;
    setIsResting(true);
    setDraftRevision((v) => v + 1);
  };

  const handleToggleRestTimer = () => {
    if (isResting) {
      const rem = restEndAtRef.current
        ? Math.max(0, Math.ceil((restEndAtRef.current - Date.now()) / 1000))
        : restTime;
      restEndAtRef.current = null;
      restTimeRef.current = rem;
      setRestTime(rem);
      setIsResting(false);
      return;
    }

    if (!canStartRest) {
      setTimerWarning(
        "Mulai waktu sesi latihan terlebih dahulu sebelum menjalankan istirahat antar set.",
      );
      return;
    }

    setTimerWarning("");
    const startSec = restTime > 0 ? restTime : defaultRestTime;
    restTimeRef.current = startSec;
    setRestTime(startSec);
    restEndAtRef.current = Date.now() + startSec * 1000;
    setIsResting(true);
  };

  const handleResetRestTimer = () => {
    restEndAtRef.current = null;
    restTimeRef.current = defaultRestTime;
    setIsResting(false);
    setRestTime(defaultRestTime);
    setDraftRevision((v) => v + 1);
  };

  const handleApplyWeightToAllSets = () => {
    if (setsData.length === 0) return;
    const firstSetWeight = setsData[0].weight;
    setSetsData((prev) =>
      prev.map((item) => ({
        ...item,
        weight: firstSetWeight,
      })),
    );
  };

  const handleToggleSet = (index) => {
    const targetSet = setsData[index];
    if (!targetSet) return;
    const isNowCompleted = !targetSet.completed;

    if (isNowCompleted && !isSessionRunning) {
      setTimerWarning(
        sessionTime > 0
          ? "Waktu sesi sedang dijeda. Klik Mulai terlebih dahulu untuk melanjutkan dan menyelesaikan set."
          : "Mulai waktu sesi latihan terlebih dahulu sebelum menyelesaikan set.",
      );
      return;
    }

    setTimerWarning("");
    setSetsData((prev) =>
      prev.map((item, idx) =>
        idx === index
          ? {
              ...item,
              reps: Math.max(1, Number(item.reps) || 1),
              completed: isNowCompleted,
            }
          : item,
      ),
    );

    if (isNowCompleted) {
      restEndAtRef.current = Date.now() + defaultRestTime * 1000;
      setRestTime(defaultRestTime);
      setIsResting(true);
    }
  };

  const handleAddSet = () => {
    const newSetId = setsData.length + 1;
    const lastSet = setsData[setsData.length - 1] || { weight: 40, reps: 12 };
    setSetsData([
      ...setsData,
      {
        id: newSetId,
        weight: lastSet.weight,
        reps: Math.max(1, Number(lastSet.reps) || 12),
        completed: false,
      },
    ]);
  };

  const handleRemoveSet = () => {
    if (setsData.length > 1) {
      const updated = setsData.slice(0, -1).map((item, idx) => ({
        ...item,
        id: idx + 1,
      }));
      setSetsData(updated);
    }
  };

  const handleCompleteCurrentSet = () => {
    if (!isSessionRunning) {
      setTimerWarning(
        sessionTime > 0
          ? "Waktu sesi sedang dijeda. Klik Mulai terlebih dahulu untuk melanjutkan dan menyelesaikan set."
          : "Mulai waktu sesi latihan terlebih dahulu sebelum menyelesaikan set.",
      );
      return;
    }

    setTimerWarning("");
    if (!allSetsCompleted && firstUncompletedIndex !== -1) {
      setSetsData((prev) =>
        prev.map((item, idx) =>
          idx === firstUncompletedIndex
            ? {
                ...item,
                reps: Math.max(1, Number(item.reps) || 1),
                completed: true,
              }
            : item,
        ),
      );

      restEndAtRef.current = Date.now() + defaultRestTime * 1000;
      setRestTime(defaultRestTime);
      setIsResting(true);
    }
  };

  const toggleWorkoutOnDay = (day, workout) => {
    setUserSchedule((prev) => {
      const currentDayList = prev[day] || [];
      const exists = currentDayList.some(
        (item) => String(item.id) === String(workout.id),
      );
      const updatedDayList = exists
        ? currentDayList.filter(
            (item) => String(item.id) !== String(workout.id),
          )
        : [...currentDayList, { ...workout, isUserCreated: true }];

      const updated = {
        ...prev,
        [day]: updatedDayList,
      };
      writeSharedLocalJson("gym_user_schedule", updated);
      notifySyncEvents();
      syncTrainingDataToCloud({ user_schedule: updated });
      return updated;
    });
  };

  const handleMoveSchedule = (day, index, direction) => {
    const dayList = userSchedule[day] || [];
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= dayList.length) return;
    const updatedDayList = [...dayList];
    const temp = updatedDayList[index];
    updatedDayList[index] = updatedDayList[targetIndex];
    updatedDayList[targetIndex] = temp;

    const updated = {
      ...userSchedule,
      [day]: updatedDayList,
    };
    setUserSchedule(updated);
    writeSharedLocalJson("gym_user_schedule", updated);
    notifySyncEvents();
    syncTrainingDataToCloud({ user_schedule: updated });
  };

  const getScheduledDaysForWorkout = (workoutId) => {
    const targetStr = String(workoutId);
    return DAYS_OF_WEEK.filter((day) =>
      (userSchedule[day] || []).some((item) => String(item.id) === targetStr),
    );
  };

  const totalScheduledCount = DAYS_OF_WEEK.reduce(
    (sum, day) => sum + (userSchedule[day]?.length || 0),
    0,
  );

  // Ambil gerakan terjadwal berikutnya (termasuk sesama latihan baru di jadwal hari aktif)
  const getNextScheduledWorkout = () => {
    if (!selectedWorkout) return null;
    const currentIdStr = String(selectedWorkout.id);
    let targetDay = activeScheduleDay;

    if (!targetDay) {
      if (
        (userSchedule[selectedScheduleDay] || []).some(
          (item) => String(item.id) === currentIdStr,
        )
      ) {
        targetDay = selectedScheduleDay;
      } else {
        const matchedDay = DAYS_OF_WEEK.find((day) =>
          (userSchedule[day] || []).some(
            (item) => String(item.id) === currentIdStr,
          ),
        );
        targetDay = matchedDay || todayIndonesianDay || selectedScheduleDay;
      }
    }

    const dayList = userSchedule[targetDay] || [];
    if (dayList.length === 0) return null;

    const currentIndex = dayList.findIndex(
      (item) => String(item.id) === currentIdStr,
    );

    if (targetDay === todayIndonesianDay) {
      // 1. Cari gerakan berikutnya yang belum selesai setelah posisi saat ini
      if (currentIndex !== -1 && currentIndex + 1 < dayList.length) {
        const nextAfterCurrent = dayList
          .slice(currentIndex + 1)
          .find((item) => !isWorkoutCompletedToday(item));
        if (nextAfterCurrent) {
          return { day: targetDay, workout: nextAfterCurrent };
        }
      }

      // 2. Jika sudah di ujung daftar, putar dari awal untuk mencari gerakan lain yang belum selesai
      const nextFromStart = dayList.find(
        (item) =>
          String(item.id) !== currentIdStr && !isWorkoutCompletedToday(item),
      );
      return nextFromStart ? { day: targetDay, workout: nextFromStart } : null;
    }

    // Untuk jadwal di luar hari ini, lanjut berurutan lalu berhenti di gerakan terakhir
    if (currentIndex !== -1 && currentIndex + 1 < dayList.length) {
      return { day: targetDay, workout: dayList[currentIndex + 1] };
    }

    return null;
  };

  // INTI PENYIMPANAN SESI ALAT + AUTO SELESAI SETELAH 3 LATIHAN & PEMBARUAN DURASI KE-4, KE-5, KE-6
  const persistCurrentSession = async () => {
    if (!selectedWorkout || isSuspended) return false;

    const mode = getWorkoutMode(selectedWorkout);
    if (mode === "non_cardio" && !setsData.some((s) => s.completed)) {
      setTimerWarning(
        "Selesaikan minimal 1 set terlebih dahulu sebelum menyimpan latihan.",
      );
      return false;
    }

    const now = new Date();
    const nowMs = now.getTime();
    const isoDate = getLocalDateKey(now);
    const progressCategory = mapWorkoutToProgressCategory(selectedWorkout);

    const finalSessionSec =
      isSessionRunning && sessionStartedAtRef.current
        ? sessionBaseSecondsRef.current +
          Math.max(0, Math.floor((nowMs - sessionStartedAtRef.current) / 1000))
        : sessionTime;

    const finalCardioSec =
      isCardioRunning && cardioStartedAtRef.current
        ? cardioBaseSecondsRef.current +
          Math.max(0, Math.floor((nowMs - cardioStartedAtRef.current) / 1000))
        : cardioTime;

    const formattedDate = now.toLocaleDateString("id-ID", {
      timeZone: GYM_TIMEZONE,
      weekday: "long",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });

    let recordData = {};
    let progressWeight = 0;
    let progressSets = 1;
    let progressReps = 1;
    let progressVolume = 0;
    let durationMinutes = 1;

    if (mode === "cardio") {
      const finalCalories =
        lockedCalories !== null
          ? lockedCalories
          : calculateCalories(finalCardioSec);
      durationMinutes = Math.max(1, Math.round(finalCardioSec / 60));

      const cardioMetrics = {};
      if (selectedWorkout.id === 1 || selectedWorkout.id === 2) {
        cardioMetrics.speedVal = Number(speedVal);
        cardioMetrics.inclineVal = Number(inclineVal);
      } else if (selectedWorkout.id === 20) {
        const cleanTwisterReps = Math.max(0, Number(twisterReps) || 0);
        cardioMetrics.twisterReps = cleanTwisterReps;
        progressReps = Math.max(1, cleanTwisterReps);
      } else if (selectedWorkout.isCustom) {
        cardioMetrics.customCardioIntensity = customCardioIntensity;
      }

      recordData = {
        id: nowMs,
        workoutId: selectedWorkout.id,
        title: selectedWorkout.title,
        category: selectedWorkout.category,
        progressCategory,
        sessionMode: "cardio",
        isCardio: true,
        date: formattedDate,
        isoDate,
        duration: formatTime(finalCardioSec),
        durationMinutes,
        totalVolume: 0,
        calories: finalCalories,
        setsCompleted: 1,
        totalSets: 1,
        ...cardioMetrics,
        note: workoutNote || "Sesi kardio selesai.",
      };
    } else if (mode === "other") {
      const totalRounds = otherRounds > 0 ? otherRounds : 1;
      durationMinutes = Math.max(1, Math.round(finalSessionSec / 60));
      progressSets = totalRounds;
      progressReps = 1;

      recordData = {
        id: nowMs,
        workoutId: selectedWorkout.id,
        title: selectedWorkout.title,
        category: selectedWorkout.category,
        progressCategory,
        sessionMode: "other",
        isCardio: false,
        date: formattedDate,
        isoDate,
        duration: formatTime(finalSessionSec),
        durationMinutes,
        totalVolume: 0,
        rounds: otherRounds,
        calories: 0,
        setsCompleted: totalRounds,
        totalSets: totalRounds,
        note: workoutNote || "Sesi latihan mandiri selesai.",
      };
    } else {
      const normalizedSets = setsData.map((s) => ({
        ...s,
        weight: Math.max(0, Number(s.weight) || 0),
        reps: Math.max(1, Number(s.reps) || 1),
      }));
      const completedSets = normalizedSets.filter((s) => s.completed);

      const totalVolume = completedSets.reduce(
        (sum, s) => sum + s.weight * s.reps,
        0,
      );

      const referencePool =
        completedSets.length > 0 ? completedSets : normalizedSets;

      const topSet = referencePool.reduce(
        (best, curr) =>
          curr.weight > best.weight ||
          (curr.weight === best.weight && curr.reps > best.reps)
            ? curr
            : best,
        referencePool[0] || { weight: 0, reps: 1 },
      );

      durationMinutes = Math.max(1, Math.round(finalSessionSec / 60));
      progressWeight =
        completedSets.length > 0 ? Number(topSet.weight) || 0 : 0;
      progressSets = completedSets.length;
      progressReps =
        completedSets.length > 0 ? Math.max(1, Number(topSet.reps) || 1) : 0;
      progressVolume = totalVolume;

      recordData = {
        id: nowMs,
        workoutId: selectedWorkout.id,
        title: selectedWorkout.title,
        category: selectedWorkout.category,
        progressCategory,
        sessionMode: "non_cardio",
        isCardio: false,
        date: formattedDate,
        isoDate,
        duration: formatTime(finalSessionSec),
        durationMinutes,
        totalVolume,
        bestWeight: topSet.weight,
        bestReps: topSet.reps,
        calories: 0,
        setsCompleted: completedSets.length,
        totalSets: normalizedSets.length,
        note: workoutNote || "Tidak ada catatan.",
      };
    }

    let activeUid = authUserId || userId;
    if (!activeUid) {
      try {
        const { data } = await supabase.auth.getUser();
        activeUid = data?.user?.id || null;
      } catch {
        activeUid = null;
      }
    }
    const activeKey = (activeUid || storageKey).toLowerCase();

    const latestStoredHistory = safeParseJson(
      localStorage.getItem(`gym_workout_history_${activeKey}`),
      workoutHistory,
    );
    const mergedHistoryBase = Array.isArray(latestStoredHistory)
      ? latestStoredHistory
      : workoutHistory;
    const updatedHistory = [
      recordData,
      ...mergedHistoryBase.filter((item) => item.id !== recordData.id),
    ].slice(0, MAX_WORKOUT_HISTORY);

    setManualUncompletedDate("", activeUid);
    setWorkoutHistory(updatedHistory);
    writeSharedLocalJson("gym_workout_history", updatedHistory, activeUid);

    try {
      await syncTrainingDataToCloud(
        { workout_history: updatedHistory },
        activeUid,
      );
    } catch (err) {
      console.error("Gagal sync riwayat ke cloud:", err);
    }

    const progressLogEntry = {
      id: recordData.id,
      date: isoDate,
      category: progressCategory,
      exercise: selectedWorkout.title,
      weight: progressWeight,
      sets: progressSets,
      reps: progressReps,
      totalVolume: progressVolume,
      duration: durationMinutes,
    };

    try {
      getKeyVariants(activeUid).forEach((k) => {
        const progressStorageKey = `gym_progress_logs_${k}`;
        const parsedProgress = safeParseJson(
          localStorage.getItem(progressStorageKey),
          [],
        );
        const existingProgress = Array.isArray(parsedProgress)
          ? parsedProgress
          : [];
        localStorage.setItem(
          progressStorageKey,
          JSON.stringify([progressLogEntry, ...existingProgress]),
        );
      });
    } catch (e) {
      console.error("Gagal menyimpan cache progres lokal:", e);
    }

    let cloudTodayWorkoutCount = 0;

    try {
      if (activeUid) {
        const { error: insertProgressError } = await supabase
          .from("workout_progress_logs")
          .insert({
            user_id: activeUid,
            workout_date: isoDate,
            category: progressCategory,
            exercise: selectedWorkout.title,
            weight: progressWeight,
            sets: progressSets,
            reps: progressReps,
            total_volume: progressVolume,
            duration_minutes: durationMinutes,
          });

        if (insertProgressError) {
          console.error(
            "Gagal menyimpan ke workout_progress_logs:",
            insertProgressError.message,
          );
        }

        const { data: todayCloudRows, error: countError } = await supabase
          .from("workout_progress_logs")
          .select("id, exercise, category, sets")
          .eq("user_id", activeUid)
          .eq("workout_date", isoDate);

        if (countError) {
          console.error(
            "Gagal menghitung progres hari ini:",
            countError.message,
          );
        } else {
          cloudTodayWorkoutCount = (
            Array.isArray(todayCloudRows) ? todayCloudRows : []
          ).filter(isCountableProgressRow).length;
        }
      }
    } catch (err) {
      console.error("Gagal sinkronisasi progres ke Supabase:", err);
    }

    const localTodayWorkoutCount = updatedHistory.filter(
      (item) => item.isoDate === isoDate && isCountableWorkoutLog(item),
    ).length;
    const totalTodayWorkouts = Math.max(
      localTodayWorkoutCount,
      cloudTodayWorkoutCount,
    );

    if (totalTodayWorkouts >= AUTO_COMPLETE_WORKOUT_THRESHOLD) {
      setIsTodayCompleted(true);

      const existingWorkoutDates = safeParseJson(
        localStorage.getItem(`gym_workout_dates_${activeKey}`),
        [],
      );
      const nextDates = Array.from(
        new Set([
          ...(Array.isArray(existingWorkoutDates) ? existingWorkoutDates : []),
          isoDate,
        ]),
      );
      writeSharedLocalJson("gym_workout_dates", nextDates, activeUid);
      writeSharedLocalJson("gym_completed_dates", nextDates, activeUid);

      try {
        await completeTodayWorkoutWorkflow(true, {
          fromDailyButton: false,
          forceCheckoutUpdate:
            totalTodayWorkouts > AUTO_COMPLETE_WORKOUT_THRESHOLD,
        });
      } catch (err) {
        console.error("Gagal update status selesai hari ini:", err);
      }
      notifySyncEvents({ workoutCompleted: true });

      if (totalTodayWorkouts === AUTO_COMPLETE_WORKOUT_THRESHOLD) {
        setAutoCompleteBanner(
          `🎉 ${AUTO_COMPLETE_WORKOUT_THRESHOLD} latihan hari ini selesai! Status latihan otomatis ditandai selesai di Beranda & jam keluar absensi gym tercatat. Jika lanjut ke alat berikutnya, durasi akan terus diperbarui.`,
        );
      } else {
        setAutoCompleteBanner(
          `✓ Latihan ke-${totalTodayWorkouts} hari ini tercatat! Jam keluar & total durasi latihan di absensi otomatis diperbarui.`,
        );
      }
    }

    return true;
  };

  // SIMPAN & SELESAI LATIHAN
  const handleSaveSession = async () => {
    if (isSavingLockRef.current || isSavingSession || isSavingAndAdvancing) {
      return;
    }
    if (
      getWorkoutMode(selectedWorkout) === "non_cardio" &&
      !setsData.some((s) => s.completed)
    ) {
      setTimerWarning(
        "Selesaikan minimal 1 set terlebih dahulu sebelum menyimpan latihan.",
      );
      return;
    }

    isSavingLockRef.current = true;
    skipDraftPersistRef.current = true;
    setIsSavingSession(true);

    try {
      const saved = await persistCurrentSession();
      if (!saved) {
        skipDraftPersistRef.current = false;
        return;
      }
      clearActiveSessionStorage();

      sessionBaseSecondsRef.current = 0;
      sessionStartedAtRef.current = null;
      cardioBaseSecondsRef.current = 0;
      cardioStartedAtRef.current = null;
      restEndAtRef.current = null;

      setIsSessionRunning(false);
      setIsCardioRunning(false);
      setIsResting(false);
      setIsPlayingVideo(false);
      setVideoError(false);
      setTimerWarning("");
      setActiveScheduleDay(null);
      setSelectedWorkout(null);
    } catch (err) {
      console.error("Gagal menyimpan latihan:", err);
      skipDraftPersistRef.current = false;
    } finally {
      isSavingLockRef.current = false;
      setIsSavingSession(false);
    }
  };

  // SIMPAN LATIHAN SAAT INI LALU LANJUT KE GERAKAN BERIKUTNYA
  const handleSaveAndNextWorkout = async (nextItem) => {
    const targetNext = nextItem || getNextScheduledWorkout();
    if (
      !targetNext ||
      !targetNext.workout ||
      String(targetNext.workout.id) === String(selectedWorkout?.id || "") ||
      isSavingLockRef.current ||
      isSavingAndAdvancing ||
      isSavingSession
    ) {
      return;
    }
    if (
      getWorkoutMode(selectedWorkout) === "non_cardio" &&
      !setsData.some((s) => s.completed)
    ) {
      setTimerWarning(
        "Selesaikan minimal 1 set terlebih dahulu sebelum lanjut ke gerakan berikutnya.",
      );
      return;
    }

    const nextWorkoutData =
      customWorkouts.find(
        (w) => String(w.id) === String(targetNext.workout.id),
      ) || targetNext.workout;
    const nextDayData =
      targetNext.day ||
      activeScheduleDay ||
      selectedScheduleDay ||
      todayIndonesianDay;

    isSavingLockRef.current = true;
    skipDraftPersistRef.current = true;
    setIsSavingAndAdvancing(true);

    try {
      const saved = await persistCurrentSession();
      if (!saved) {
        skipDraftPersistRef.current = false;
        return;
      }
      clearActiveSessionStorage();

      skipDraftPersistRef.current = false;
      await handleStartWorkout(nextWorkoutData, nextDayData, {
        skipCheckInVerification: true,
      });

      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      console.error("Gagal lanjut ke gerakan berikutnya:", err);
    } finally {
      skipDraftPersistRef.current = false;
      isSavingLockRef.current = false;
      setIsSavingAndAdvancing(false);
    }
  };
  // DATA SELURUH 20 ALAT GYM BAWAAN
  const workoutList = [
    {
      id: 1,
      title: "Commercial Treadmill",
      category: "Cardio",
      duration: "20 - 40 menit",
      sets: "Kardio & Endurance",
      target: "Jantung & otot kaki",
      image: "/Treadmill.jpg",
      videoUrl: "/videos/treadmill.mp4",
      steps: [
        "Nyalakan mesin dan pilih mode kecepatan awal (1.0 km/jam) untuk pemanasan.",
        "Posisikan tubuh tegak, pandangan lurus ke depan, dan langkah alami.",
        "Tingkatkan kecepatan bertahap sesuai target latihan cardio.",
        "Gunakan fitur incline (kemiringan) jika ingin tantangan lebih pada otot glutes dan betis.",
        "Turunkan kecepatan secara bertahap selama 3–5 menit akhir untuk cool down.",
      ],
      mistakes:
        "Menunduk terlalu dalam, berpegangan terlalu erat pada bar pegangan.",
      safety:
        "Pasang safety clip: Jepitkan kunci pengaman ke baju agar mesin berhenti otomatis jika Anda terpeleset.",
    },
    {
      id: 2,
      title: "Spinning Bike / Sepeda Statis",
      category: "Cardio",
      duration: "15 - 30 menit",
      sets: "HIIT / Lari Statis",
      target: "Paha & pembakaran kalori",
      image: "/Sepeda Statis.jpg",
      videoUrl: "/videos/sepeda-statis.mp4",
      steps: [
        "Atur ketinggian sadel setinggi pinggul saat berdiri di samping sepeda.",
        "Duduk tegak, kencangkan strap pedal pada sepatu.",
        "Mulai mengayuh dengan ritme stabil dan atur beban resistensi.",
        "Lakukan interval sprint (kayuhan cepat 30 detik, sedang 30 detik).",
        "Kurangi beban di akhir sesi untuk pendinginan.",
      ],
      mistakes: "Sadel terlalu rendah sehingga lutut tertekuk berlebihan.",
      safety: "Pastikan engsel penyesuai sadel terkunci rapat sebelum naik.",
    },
    {
      id: 3,
      title: "Plate-Loaded Incline Chest Press",
      category: "Upper Body",
      duration: "15 menit",
      sets: "4 set × 10 - 12 reps",
      target: "Dada atas & bahu depan",
      image: "/Iso-Lateral Chess Press Machine.jpg",
      videoUrl: "/videos/incline-chest-press-machine.mp4",
      steps: [
        "Atur ketinggian kursi agar pegangan sejajar dengan bagian atas dada.",
        "Pasang beban plat di kedua sisi mesin secara seimbang.",
        "Duduk rapatkan punggung dan tulang belikat ke sandaran.",
        "Dorong pegangan ke depan secara konstan hingga lengan lurus.",
        "Kembali ke posisi awal dengan kontrol perlahan.",
      ],
      mistakes: "Bahu terangkat ke atas dekat telinga saat mendorong beban.",
      safety: "Gunakan pengunci plat beban saat memasang plat tambahan.",
    },
    {
      id: 4,
      title: "Incline Bench Press Rack",
      category: "Upper Body",
      duration: "15 menit",
      sets: "4 set × 10 - 12 reps",
      target: "Dada atas",
      image: "/Incline Bench Press Rack.jpg",
      videoUrl: "/videos/incline-bench-press.mp4",
      steps: [
        "Atur bangku ke sudut sekitar 30–45°, lalu pasang beban di kedua sisi dengan seimbang.",
        "Berbaring, rapatkan tulang belikat, telapak kaki menapak kuat di lantai.",
        "Pegang bar sedikit lebih lebar dari bahu, lalu angkat dari rak dengan lengan lurus.",
        "Turunkan perlahan ke dada atas, lalu dorong ke atas sambil menghembuskan napas.",
        "Selesai set, kembalikan bar ke rak sampai terdengar bunyi kunci.",
      ],
      mistakes:
        "Punggung melengkung berlebihan · bar memantul di dada · siku terlalu melebar.",
      safety:
        "Minta bantuan petugas saat mencoba beban berat, dan pasang pengunci beban.",
    },
    {
      id: 5,
      title: "Flat Bench Press Rack",
      category: "Upper Body",
      duration: "15 menit",
      sets: "4 set × 8 - 12 reps",
      target: "Dada tengah (middle chest)",
      image: "/Flat Bench Press Rack.jpg",
      videoUrl: "/videos/flat-bench-press.mp4",
      steps: [
        "Berbaring di atas bangku datar dengan 3 titik tumpu (kepala, punggung, bokong).",
        "Genggam bar belahan tengah agak lebar dari bahu.",
        "Angkat bar dari rak, lalu turunkan perlahan ke bagian tengah dada.",
        "Dorong bar kembali ke atas hingga siku hampir lurus.",
        "Kunci kembali bar ke rak dengan aman.",
      ],
      mistakes: "Pinggul terangkat dari bangku saat mendorong beban berat.",
      safety:
        "Pastikan ada spotter di belakang kepala saat mengangkat beban maksimal.",
    },
    {
      id: 6,
      title: "Decline Bench Press / Sit-Up",
      category: "Upper Body",
      duration: "12 menit",
      sets: "3 set × 12 reps",
      target: "Dada bawah & otot perut",
      image: "/Decline Bench.jpg",
      videoUrl: "/videos/decline-bench.mp4",
      steps: [
        "Kaitkan kedua kaki pada bantalan penahan papan decline.",
        "Berbaring perlahan hingga tubuh berada pada posisi miring ke bawah.",
        "Gunakan dumbbell atau bar untuk gerakan chest press, atau tangan di dada untuk sit-up.",
        "Lakukan gerakan secara perlahan dengan fokus pada otot target.",
        "Bangun secara hati-hati setelah selesai latihan.",
      ],
      mistakes: "Bangun terlalu mendadak yang bisa menyebabkan pusing.",
      safety: "Pastikan bantalan pengunci kaki terpasang kokoh.",
    },
    {
      id: 7,
      title: "Seated Chest Press Machine (DHZ)",
      category: "Upper Body",
      duration: "15 menit",
      sets: "4 set × 12 reps",
      target: "Dada & triceps",
      image: "/Seated Chest Press Machine.jpg",
      videoUrl: "/videos/seated-chest-press.mp4",
      steps: [
        "Duduk tegak dan atur tinggi kursi hingga pegangan sejajar dada.",
        "Pegang tuas pegangan dengan telapak tangan menghadap ke bawah.",
        "Dorong tuas ke depan hingga siku lurus namun tidak terkunci keras.",
        "Tahan 1 detik, lalu kembalikan tuas perlahan ke posisi semula.",
      ],
      mistakes: "Punggung terlepas dari sandaran kursi saat mendorong tuas.",
      safety: "Atur pin beban sesuai batas kemampuan awal.",
    },
    {
      id: 8,
      title: "Lat Pulldown Machine",
      category: "Upper Body",
      duration: "15 menit",
      sets: "4 set × 12 reps",
      target: "Punggung (latissimus dorsi)",
      image: "/Latpull Down.jpg",
      videoUrl: "/videos/lat-pulldown.mp4",
      steps: [
        "Duduk dan kunci paha di bawah bantalan penahan.",
        "Pegang bar dengan genggaman lebar dari bahu.",
        "Tarik bar ke bawah menuju dada atas sambil mengencangkan otot punggung.",
        "Lepaskan bar perlahan ke atas hingga otot lats tereset.",
      ],
      mistakes:
        "Menarik bar ke belakang leher atau mengayunkan badan berlebihan.",
      safety: "Pastikan bantalan paha terkunci rapat.",
    },
    {
      id: 9,
      title: "Plate-Loaded Chest-Supported Row",
      category: "Upper Body",
      duration: "15 menit",
      sets: "4 set × 12 reps",
      target: "Punggung tengah & lats",
      image: "/Plate-Loaded Chest-Supported Row Machine.jpg",
      videoUrl: "/videos/chest-supported-row.mp4",
      steps: [
        "Tempelkan dada pada bantalan penahan depan.",
        "Pegang kedua pegangan mesin dengan posisi siku agak menekuk.",
        "Tarik pegangan ke arah perut sambil menjepit tulang belikat.",
        "Kembalikan pegangan ke depan secara perlahan.",
      ],
      mistakes: "Dada terangkat dari bantalan saat menarik beban.",
      safety: "Gunakan pengunci plat beban pada tuas.",
    },
    {
      id: 10,
      title: "Cable Crossover Station",
      category: "Upper Body",
      duration: "20 menit",
      sets: "4 set × 15 reps",
      target: "Dada flyes, triceps & biceps",
      image: "/Cable Crossover.jpg",
      videoUrl: "/videos/cable-crossover.mp4",
      steps: [
        "Atur ketinggian pulley di kedua katrol kabel.",
        "Pegang kedua pegangan kabel, melangkah 1 langkah ke depan.",
        "Buka lengan agak menekuk, lalu pertemukan kedua tangan di depan dada.",
        "Kembali buka lengan dengan ritme terkontrol.",
      ],
      mistakes: "Menggunakan momentum badan alih-alih kekuatan otot dada.",
      safety: "Pastikan engsel katrol terkunci sempurna.",
    },
    {
      id: 11,
      title: "Single Cable Pulley Station",
      category: "Upper Body",
      duration: "15 menit",
      sets: "3 set × 12 reps",
      target: "Isolasi kabel punggung & bahu",
      image: "/Single Cable Station.jpg",
      videoUrl: "/videos/single-cable.mp4",
      steps: [
        "Pilih aksesori pegangan kabel (single handle/rope).",
        "Berdiri stabil dan atur ketinggian pulley kabel.",
        "Tarik kabel sesuai variasi latihan (face pull / tricep pushdown).",
        "Kendalikan gerakan saat kabel kembali.",
      ],
      mistakes: "Postur berdiri tidak stabil.",
      safety: "Periksa sambungan karabiner pada kabel.",
    },
    {
      id: 12,
      title: "Dumbbell Set & Heavy Rack",
      category: "Upper Body",
      duration: "30 menit",
      sets: "Bebas variasi",
      target: "Lengan, bahu & free weights",
      image: "/Dumbbell Set.jpg",
      videoUrl: "/videos/dumbbell-set.mp4",
      steps: [
        "Pilih berat dumbbell yang sesuai dengan target gerakan.",
        "Jaga postur badan tetap tegak dan simetris.",
        "Lakukan variasi gerakan (bicep curl, shoulder press, dll.).",
        "Kembalikan dumbbell ke rak setelah selesai.",
      ],
      mistakes: "Mengayunkan pinggul untuk mengangkat beban terlalu berat.",
      safety: "Pastikan rak dumbbell tidak menghalangi jalan.",
    },
    {
      id: 13,
      title: "Plate-Loaded Leg Press 45°",
      category: "Lower Body",
      duration: "20 menit",
      sets: "4 set × 10 - 12 reps",
      target: "Paha depan, hamstrings & bokong",
      image: "/Leg Press Machine.jpg",
      videoUrl: "/videos/leg-press.mp4",
      steps: [
        "Duduk di kursi mesin leg press dan letakkan kaki di platform selebar bahu.",
        "Buka tuas pengaman mesin, dorong platform ke atas hingga kaki lurus (tanpa mengunci siku lutut).",
        "Turunkan platform perlahan sampai lutut membentuk sudut 90 derajat.",
        "Dorong kembali platform ke atas menggunakan tumit kaki.",
      ],
      mistakes:
        "Mengunci lutut lurus keras saat platform di atas, atau bokong terangkat dari sandaran.",
      safety: "Pastikan tuas pengaman selalu siap dipasang.",
    },
    {
      id: 14,
      title: "Plate-Loaded Hack Squat Machine",
      category: "Lower Body",
      duration: "15 menit",
      sets: "4 set × 10 reps",
      target: "Quadriceps & glutes",
      image: "/Plate-Loaded Hack Squat Machine.jpg",
      videoUrl: "/videos/hack-squat.mp4",
      steps: [
        "Sandarkan punggung pada bantalan miring dan posisikan bahu di bawah penahan.",
        "Letakkan kaki pada papan platform selebar bahu.",
        "Lepaskan tuas pengaman dan tekuk lutut perlahan hingga posisi squat.",
        "Dorong badan kembali ke atas secara konstan.",
      ],
      mistakes: "Lutut menekuk melewahi batas ujung jari kaki.",
      safety: "Selalu aktifkan pengunci safety stop di bagian bawah.",
    },
    {
      id: 15,
      title: "Plate-Loaded Hip Thrust Machine",
      category: "Lower Body",
      duration: "15 menit",
      sets: "4 set × 12 reps",
      target: "Bokong (glutes) & hamstrings",
      image: "/Plate-Loaded Hip Thrust Machine.jpg",
      videoUrl: "/videos/hip-thrust.mp4",
      steps: [
        "Duduk di mesin dan kunci sabuk/bantalan di atas tulang pinggul.",
        "Rapatkan punggung atas ke bantalan sandaran.",
        "Dorong pinggul ke atas hingga tubuh sejajar meluruskan otot glutes.",
        "Turunkan pinggul perlahan ke posisi awal.",
      ],
      mistakes: "Punggung bawah melengkung berlebihan di puncak gerakan.",
      safety: "Kencangkan sabuk pengaman sebelum mendorong beban.",
    },
    {
      id: 16,
      title: "Seated Leg Extension & Curl",
      category: "Lower Body",
      duration: "15 menit",
      sets: "4 set × 15 reps",
      target: "Isolasi paha depan & belakang",
      image: "/Leg Curl Machine.jpg",
      videoUrl: "/videos/leg-extension.mp4",
      steps: [
        "Duduk dan atur bantalan rol tepat di atas pergelangan kaki.",
        "Pegang pegangan samping kursi mesin.",
        "Tendangkan kaki ke atas hingga lurus untuk memicu otot quad.",
        "Turunkan kembali rol secara terkontrol.",
      ],
      mistakes: "Pinggul terangkat saat menendang beban.",
      safety: "Sesuaikan panjang tuas roller sesuai panjang tulang kering.",
    },
    {
      id: 17,
      title: "Lying Leg Curl Machine",
      category: "Lower Body",
      duration: "12 menit",
      sets: "4 set × 12 reps",
      target: "Paha belakang (hamstrings)",
      image: "/Lying Leg Curl Machine.jpg",
      videoUrl: "/videos/lying-leg-curl.mp4",
      steps: [
        "Tengkurap di atas bangku mesin dan kaitkan tumit belakang di bawah rol.",
        "Tekuk lutut menarik rol ke arah bokong.",
        "Tahan 1 detik di atas, lalu luruskan kaki kembali perlahan.",
      ],
      mistakes: "Pinggul terangkat naik menjauhi bantalan bangku.",
      safety: "Gunakan beban ringan untuk pemanasan hamstring.",
    },
    {
      id: 18,
      title: "Seated Hip Abductor / Adductor",
      category: "Lower Body",
      duration: "12 menit",
      sets: "3 set × 15 reps",
      target: "Paha luar & paha dalam",
      image: "/Seated Hip Abductor & Adductor Machine.jpg",
      videoUrl: "/videos/hip-abductor.mp4",
      steps: [
        "Duduk tegak dan posisikan lutut di antara bantalan mesin.",
        "Buka paha ke luar (abductor) atau jepit paha ke dalam (adductor).",
        "Tahan puncak kontraksi 1 detik.",
        "Kembali perlahan ke posisi awal.",
      ],
      mistakes: "Menghentakkan paha dengan cepat.",
      safety: "Atur rentang bukaan awal mesin agar tidak menyebabkan kram.",
    },
    {
      id: 19,
      title: "Power Rack / Squat Rack",
      category: "Lower Body",
      duration: "25 menit",
      sets: "5 set × 5 - 8 reps",
      target: "Barbell squats & full body",
      image: "/Squat Rack.jpg",
      videoUrl: "/videos/squat-rack.mp4",
      steps: [
        "Atur tinggi J-hook bar setinggi dada atas.",
        "Masuk ke bawah bar, letakkan bar pada otot trapezius punggung atas.",
        "Mundur 2 langkah, lakukan gerakan squat hingga paha sejajar lantai.",
        "Dorong naik menggunakan tumit kembali berdiri tegak.",
      ],
      mistakes: "Lutut menekuk ke dalam saat mendorong naik.",
      safety: "Wajib memasang safety pin bar di kiri dan kanan rack.",
    },
    {
      id: 20,
      title: "Standing Waist Twister",
      category: "Core",
      duration: "10 menit",
      sets: "3 set × 1 menit",
      target: "Perut samping (obliques)",
      image: "/Standing Waist Twister.jpg",
      videoUrl: "/videos/waist-twister.mp4",
      steps: [
        "Berdiri di atas piringan putar dan pegang stang penahan.",
        "Putar pinggul ke kiri dan kanan dengan gerakan terkontrol.",
        "Jaga dada dan bahu tetap menghadap ke depan.",
      ],
      mistakes: "Memutar tubuh atas terlalu keras secara mendadak.",
      safety: "Pegang pegangan tangan dengan stabil.",
    },
  ];

  const combinedWorkouts = [...workoutList, ...customWorkouts];

  const filteredWorkouts = combinedWorkouts.filter((item) => {
    if (isFavoritesOnly && !favorites[item.id]) {
      return false;
    }

    const matchesType =
      selectedTypeFilter === "Semua"
        ? true
        : selectedTypeFilter === "Latihan Lainnya"
          ? Boolean(item.isCustom)
          : selectedTypeFilter === "Upper Body"
            ? UPPER_BODY_GROUPS.includes(item.category)
            : selectedTypeFilter === "Lower Body"
              ? LOWER_BODY_GROUPS.includes(item.category)
              : item.category === selectedTypeFilter;

    const matchesSearch = item.title
      .toLowerCase()
      .includes(searchQuery.toLowerCase());

    return matchesType && matchesSearch;
  });

  const activeTypeOption =
    TYPE_FILTER_OPTIONS.find((opt) => opt.id === selectedTypeFilter) ||
    TYPE_FILTER_OPTIONS[0];

  const filteredMuscleCategories =
    customSessionType === "non_cardio"
      ? MUSCLE_CATEGORIES.filter((cat) => cat.id !== "Cardio")
      : customSessionType === "cardio"
        ? MUSCLE_CATEGORIES.filter((cat) => cat.id === "Cardio")
        : MUSCLE_CATEGORIES;

  const currentPresetList =
    PRESET_EXERCISES[customSessionType]?.[customCategory] || [];

  const activeCategoryMeta = MUSCLE_CATEGORIES.find(
    (c) => c.id === customCategory,
  ) || { id: customCategory, label: customCategory, sub: "" };

  const selectedDayItems = userSchedule[selectedScheduleDay] || [];
  const isViewingTodaySchedule =
    Boolean(todayIndonesianDay) && selectedScheduleDay === todayIndonesianDay;
  const completedCountOnSelectedDay = isViewingTodaySchedule
    ? selectedDayItems.filter((item) => isWorkoutCompletedToday(item)).length
    : 0;

  // ==================== TAMPILAN DETAIL LATIHAN ====================
  if (selectedWorkout) {
    const workoutMode = getWorkoutMode(selectedWorkout);
    const isCardio = workoutMode === "cardio";
    const isOtherMode = workoutMode === "other";

    const totalTargetSeconds = (warmupMins + mainMins + cooldownMins) * 60;
    const warmupSeconds = warmupMins * 60;
    const mainSeconds = (warmupMins + mainMins) * 60;

    const isWarmupDone = cardioTime >= warmupSeconds && warmupMins > 0;
    const isMainDone = cardioTime >= mainSeconds && mainMins > 0;
    const isCooldownDone = cardioTime >= totalTargetSeconds && cooldownMins > 0;

    const completedSetsCount = setsData.filter((s) => s.completed).length;
    const totalVolume = setsData
      .filter((s) => s.completed)
      .reduce(
        (sum, s) => sum + (Number(s.weight) || 0) * (Number(s.reps) || 1),
        0,
      );

    const displayCalories =
      lockedCalories !== null ? lockedCalories : calculateCalories();
    const nextScheduled = getNextScheduledWorkout();
    const lastSessionHint =
      workoutMode === "non_cardio"
        ? getLastSessionHint(selectedWorkout.title)
        : null;
    const maxRestCircle = Math.max(defaultRestTime, restTime, 1);

    const renderNumberGridPicker = (phaseKey, currentVal, onSelect) => {
      if (openPhasePicker !== phaseKey) return null;
      return (
        <div className="pt-2.5 mt-2.5 border-t border-stone-200/70">
          <div className="grid grid-cols-10 gap-1">
            {Array.from({ length: 60 }, (_, i) => i + 1).map((num) => (
              <button
                key={num}
                type="button"
                onClick={() => {
                  onSelect(num);
                  setOpenPhasePicker(null);
                }}
                className={`py-1 rounded-md text-[11px] font-bold text-center transition-all cursor-pointer ${
                  currentVal === num
                    ? "bg-[#0e4d35] text-white shadow-2xs"
                    : "bg-white hover:bg-emerald-100 text-stone-700 border border-stone-200/60"
                }`}
              >
                {num}
              </button>
            ))}
          </div>
        </div>
      );
    };

    const renderNextWorkoutFooter = () => {
      const currentIdStr = selectedWorkout ? String(selectedWorkout.id) : "";
      const effectiveScheduleDay =
        activeScheduleDay && (userSchedule[activeScheduleDay] || []).length > 0
          ? activeScheduleDay
          : (userSchedule[selectedScheduleDay] || []).some(
                (item) => String(item.id) === currentIdStr,
              )
            ? selectedScheduleDay
            : DAYS_OF_WEEK.find((day) =>
                (userSchedule[day] || []).some(
                  (item) => String(item.id) === currentIdStr,
                ),
              ) ||
              selectedScheduleDay ||
              todayIndonesianDay;
      const effectiveDayList = userSchedule[effectiveScheduleDay] || [];
      const isLastScheduledWorkout =
        effectiveDayList.length > 0 && !nextScheduled;

      return (
        <div className="pt-2 border-t border-stone-100 flex items-center justify-between gap-2">
          {nextScheduled ? (
            <>
              <div className="truncate">
                <span className="text-[10px] text-stone-400 block font-medium">
                  Berikutnya (Jadwal {nextScheduled.day}):
                </span>
                <span className="text-xs font-bold text-stone-900 truncate block">
                  {nextScheduled.workout.title}
                </span>
              </div>
              <button
                type="button"
                disabled={isSavingAndAdvancing || isSavingSession}
                onClick={() => handleSaveAndNextWorkout(nextScheduled)}
                className="bg-[#112217] hover:bg-black disabled:opacity-60 text-white text-xs font-bold px-4 py-2.5 rounded-xl transition-all cursor-pointer shrink-0"
              >
                {isSavingAndAdvancing ? "Menyimpan..." : "Gerakan berikutnya ➔"}
              </button>
            </>
          ) : isLastScheduledWorkout ? (
            <div className="w-full bg-emerald-50/70 border border-emerald-200/70 rounded-xl px-3.5 py-2.5">
              <span className="text-xs text-[#0e4d35] font-semibold">
                {effectiveScheduleDay === todayIndonesianDay
                  ? `Ini gerakan terakhir yang tersisa di jadwal ${effectiveScheduleDay}. Klik Simpan & Selesai Latihan.`
                  : `Ini gerakan terakhir di jadwal ${effectiveScheduleDay}. Klik Simpan & Selesai Latihan.`}
              </span>
            </div>
          ) : (
            <div className="w-full flex items-center justify-between">
              <span className="text-xs text-amber-800 font-medium">
                Belum ada jadwal di hari {selectedScheduleDay}.
              </span>
              <button
                type="button"
                onClick={() => setShowScheduleModal(true)}
                className="bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-bold px-3.5 py-2 rounded-xl transition-all cursor-pointer"
              >
                + Buat Jadwal Saya
              </button>
            </div>
          )}
        </div>
      );
    };

    return (
      <div className="space-y-6 font-sans text-stone-900 pb-12 max-w-7xl mx-auto">
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => {
              skipDraftPersistRef.current = true;
              clearActiveSessionStorage();
              sessionBaseSecondsRef.current = 0;
              sessionStartedAtRef.current = null;
              cardioBaseSecondsRef.current = 0;
              cardioStartedAtRef.current = null;
              restEndAtRef.current = null;
              setIsSessionRunning(false);
              setIsCardioRunning(false);
              setIsResting(false);
              setSelectedWorkout(null);
              setActiveScheduleDay(null);
              setIsPlayingVideo(false);
              setVideoError(false);
              setTimerWarning("");
            }}
            className="text-xs font-bold text-[#0e4d35] hover:underline flex items-center space-x-1 cursor-pointer"
          >
            <span>‹ Katalog</span>
            <span>/</span>
            <span className="text-stone-500">
              {selectedWorkout.isCustom
                ? `${selectedWorkout.category} · Latihan Lainnya`
                : selectedWorkout.category}
            </span>
          </button>

          <h1 className="text-3xl sm:text-4xl font-serif font-bold text-stone-900 tracking-tight">
            {selectedWorkout.title}.
          </h1>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="bg-[#E6F0EC] text-[#0e4d35] text-xs font-bold px-3 py-1 rounded-full">
              {selectedWorkout.target}
            </span>
            <span className="bg-[#E6F0EC] text-[#0e4d35] text-xs font-bold px-3 py-1 rounded-full">
              {selectedWorkout.sets}
            </span>
            <span className="bg-[#E6F0EC] text-[#0e4d35] text-xs font-bold px-3 py-1 rounded-full">
              {selectedWorkout.duration}
            </span>
            {selectedWorkout.isCustom && (
              <span className="bg-[#E6F0EC] text-[#0e4d35] text-xs font-bold px-3 py-1 rounded-full">
                Mode: {selectedWorkout.sessionBadge || "Kustom"}
              </span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* KOLOM KIRI */}
          <div className="lg:col-span-7 space-y-6">
            {selectedWorkout.isCustom ? (
              <div className="w-full rounded-3xl bg-gradient-to-br from-[#0e382b] via-[#134a39] to-[#0a291f] text-white p-7 border border-emerald-950 shadow-md space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-block text-[10px] font-black text-emerald-300 bg-emerald-950/70 border border-emerald-700/60 px-3 py-1 rounded-full uppercase tracking-widest">
                    LATIHAN MANDIRI PENGGUNA
                  </span>
                  <span className="inline-block text-[10px] font-bold text-white/90 bg-white/10 px-3 py-1 rounded-full">
                    {selectedWorkout.category} · {selectedWorkout.sessionBadge}
                  </span>
                </div>

                <div className="space-y-1.5">
                  <h3 className="text-2xl font-serif font-bold text-white">
                    {selectedWorkout.title}
                  </h3>
                  <p className="text-xs text-emerald-100/90 leading-relaxed max-w-xl">
                    Target fokus:{" "}
                    <strong className="text-white">
                      {selectedWorkout.target}
                    </strong>
                    . Gunakan pencatat di panel sebelah kanan untuk memantau
                    progres set, beban, waktu, atau catatan latihanmu.
                  </p>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2">
                  <div className="bg-emerald-950/60 border border-emerald-800/60 rounded-2xl p-3.5">
                    <span className="text-[10px] text-emerald-300/80 uppercase font-bold block">
                      Kategori Otot
                    </span>
                    <span className="text-sm font-bold text-white mt-0.5 block">
                      {selectedWorkout.category}
                    </span>
                  </div>
                  <div className="bg-emerald-950/60 border border-emerald-800/60 rounded-2xl p-3.5">
                    <span className="text-[10px] text-emerald-300/80 uppercase font-bold block">
                      Tipe Sesi
                    </span>
                    <span className="text-sm font-bold text-white mt-0.5 block">
                      {selectedWorkout.sessionBadge}
                    </span>
                  </div>
                  <div className="bg-emerald-950/60 border border-emerald-800/60 rounded-2xl p-3.5 col-span-2 sm:col-span-1">
                    <span className="text-[10px] text-emerald-300/80 uppercase font-bold block">
                      Sesi Terakhir
                    </span>
                    <span className="text-sm font-bold text-white mt-0.5 block">
                      {lastSessionHint || "Baru dibuat"}
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <>
                <div className="w-full h-72 sm:h-80 rounded-3xl overflow-hidden bg-stone-950 border border-stone-200 shadow-md relative flex items-center justify-center group">
                  {isPlayingVideo ? (
                    <div className="w-full h-full relative bg-black flex flex-col items-center justify-center">
                      {!videoError ? (
                        <video
                          key={selectedWorkout.videoUrl}
                          src={selectedWorkout.videoUrl}
                          poster={selectedWorkout.image}
                          controls
                          autoPlay
                          playsInline
                          onError={() => setVideoError(true)}
                          className="w-full h-full object-contain bg-black"
                        />
                      ) : (
                        <div className="p-6 text-center text-white space-y-2 max-w-md">
                          <span className="text-2xl">🎬</span>
                          <p className="text-sm font-bold text-amber-300">
                            File Video Belum Ditemukan
                          </p>
                          <p className="text-xs text-stone-300 leading-relaxed">
                            Letakkan file video gerakan ke folder{" "}
                            <code className="bg-stone-800 px-1.5 py-0.5 rounded text-emerald-300">
                              public{selectedWorkout.videoUrl}
                            </code>{" "}
                            agar dapat diputar di sini.
                          </p>
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setIsPlayingVideo(false);
                          setVideoError(false);
                        }}
                        className="absolute top-3 right-3 z-20 bg-black/75 hover:bg-black text-white text-[11px] font-bold px-3 py-1.5 rounded-full border border-white/20 transition-all cursor-pointer"
                      >
                        ✕ Tutup Video
                      </button>
                    </div>
                  ) : (
                    <>
                      <img
                        src={selectedWorkout.image}
                        alt={selectedWorkout.title}
                        className="w-full h-full object-cover opacity-90 group-hover:scale-105 transition-transform duration-500"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent flex flex-col items-center justify-center p-6 text-center">
                        <button
                          type="button"
                          onClick={() => {
                            setVideoError(false);
                            setIsPlayingVideo(true);
                          }}
                          className="w-16 h-16 rounded-full bg-white/95 hover:bg-emerald-500 text-stone-900 hover:text-white flex items-center justify-center shadow-xl hover:scale-110 transition-all cursor-pointer mb-2"
                          title="Putar Video Panduan Gerakan AI"
                        >
                          <span className="text-2xl ml-1">▶</span>
                        </button>
                        <span className="text-white text-xs font-bold tracking-wide bg-black/55 px-3.5 py-1 rounded-full border border-white/15 backdrop-blur-xs">
                          Putar Video Panduan Gerakan
                        </span>
                      </div>
                    </>
                  )}
                </div>

                <div className="bg-white rounded-3xl p-6 sm:p-7 border border-stone-200/80 shadow-xs space-y-5">
                  <div className="space-y-1">
                    <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest">
                      LANGKAH EKSEKUSI
                    </span>
                    <h2 className="text-xl font-serif font-bold text-stone-900">
                      Cara melakukan gerakan
                    </h2>
                  </div>

                  <ol className="space-y-4">
                    {(selectedWorkout.steps || []).map((step, idx) => (
                      <li key={idx} className="flex items-start space-x-3.5">
                        <span className="w-6 h-6 rounded-full bg-[#0e4d35] text-white font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                          {idx + 1}
                        </span>
                        <p className="text-xs sm:text-sm text-stone-700 leading-relaxed font-medium">
                          {step}
                        </p>
                      </li>
                    ))}
                  </ol>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="bg-white rounded-3xl p-5 border border-stone-200/80 shadow-xs space-y-1.5">
                    <span className="text-[10px] font-bold text-amber-600 uppercase tracking-widest block">
                      KESALAHAN UMUM
                    </span>
                    <p className="text-xs text-stone-600 leading-relaxed font-medium">
                      {selectedWorkout.mistakes}
                    </p>
                  </div>

                  <div className="bg-[#EEF4F0] rounded-3xl p-5 border border-emerald-900/10 space-y-1.5">
                    <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
                      TIPS KESELAMATAN
                    </span>
                    <p className="text-xs text-stone-700 leading-relaxed font-medium">
                      {selectedWorkout.safety}
                    </p>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* KOLOM KANAN: PENCATAT SESI */}
          <div className="lg:col-span-5">
            {isCardio ? (
              <div className="bg-white rounded-3xl p-6 border border-stone-200/80 shadow-sm space-y-5 sticky top-20">
                <div className="flex items-start justify-between">
                  <div>
                    <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                      PENCATAT SESI KARDIO
                    </span>
                    <h2 className="text-xl font-serif font-bold text-stone-900">
                      Timer &amp; fase latihan
                    </h2>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                      TOTAL TARGET
                    </span>
                    <span className="text-sm font-serif font-bold text-stone-900">
                      {warmupMins + mainMins + cooldownMins} mnt
                    </span>
                  </div>
                </div>

                <div className="bg-[#EEF4F0] rounded-2xl p-6 text-center space-y-3 border border-emerald-900/10">
                  <div className="text-5xl font-serif font-bold text-stone-900 tracking-tight tabular-nums">
                    {formatTime(cardioTime)}
                  </div>
                  <div className="text-xs text-stone-600 font-medium">
                    Target sesi:{" "}
                    <strong className="text-stone-900">
                      {warmupMins + mainMins + cooldownMins} mnt
                    </strong>{" "}
                    · Perkiraan{" "}
                    <strong className="text-stone-900">
                      {displayCalories} kcal
                    </strong>
                    {lockedCalories !== null && (
                      <span className="ml-1.5 text-[10px] font-bold text-[#0e4d35] bg-white px-2 py-0.5 rounded-full">
                        Terkunci
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={handleToggleCardio}
                      className={`px-7 py-2.5 rounded-xl font-bold text-xs text-white transition-all shadow-xs cursor-pointer ${
                        isCardioRunning
                          ? "bg-amber-600 hover:bg-amber-700"
                          : "bg-[#0e4d35] hover:bg-[#093624]"
                      }`}
                    >
                      {isCardioRunning
                        ? "⏸ Jeda"
                        : cardioTime > 0
                          ? "▶ Lanjut"
                          : "▶ Mulai"}
                    </button>
                    <button
                      type="button"
                      onClick={handleResetCardio}
                      className="px-4 py-2.5 rounded-xl font-bold text-xs text-stone-600 bg-white hover:bg-stone-100 border border-stone-200 transition-all cursor-pointer"
                    >
                      Reset
                    </button>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest">
                      FASE LATIHAN (KLIK ANGKA UNTUK ATUR)
                    </span>
                  </div>

                  <div
                    className={`p-3.5 rounded-2xl border transition-all ${
                      isWarmupDone
                        ? "bg-emerald-50/80 border-emerald-300"
                        : "bg-stone-50/70 border-stone-200/70"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-3">
                        <span
                          className={`w-6 h-6 rounded-full font-bold text-xs flex items-center justify-center shrink-0 transition-colors ${
                            isWarmupDone
                              ? "bg-[#0e4d35] text-white"
                              : "bg-emerald-100 text-[#0e4d35]"
                          }`}
                        >
                          {isWarmupDone ? "✓" : "1"}
                        </span>
                        <div>
                          <h4
                            className={`text-xs font-bold ${
                              isWarmupDone ? "text-[#0e4d35]" : "text-stone-900"
                            }`}
                          >
                            Pemanasan
                          </h4>
                          <p className="text-[11px] text-stone-500">
                            {selectedWorkout.id === 1
                              ? "Jalan santai 1.0–3.0 km/jam"
                              : selectedWorkout.id === 2
                                ? "Kayuhan ringan resistensi rendah"
                                : "Gerakan ringan bertahap"}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setOpenPhasePicker(
                            openPhasePicker === "warmup" ? null : "warmup",
                          )
                        }
                        className="flex items-center space-x-1 bg-white border border-stone-200 hover:border-[#0e4d35] rounded-xl px-2.5 py-1 shadow-2xs transition-colors cursor-pointer"
                      >
                        <span className="text-xs font-extrabold text-stone-900">
                          {warmupMins}
                        </span>
                        <span className="text-[11px] text-stone-500 font-semibold">
                          mnt
                        </span>
                      </button>
                    </div>
                    {renderNumberGridPicker(
                      "warmup",
                      warmupMins,
                      setWarmupMins,
                    )}
                  </div>

                  <div
                    className={`p-3.5 rounded-2xl border transition-all ${
                      isMainDone
                        ? "bg-emerald-50/80 border-emerald-300"
                        : "bg-stone-50/70 border-stone-200/70"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-3">
                        <span
                          className={`w-6 h-6 rounded-full font-bold text-xs flex items-center justify-center shrink-0 transition-colors ${
                            isMainDone
                              ? "bg-[#0e4d35] text-white"
                              : "bg-emerald-100 text-[#0e4d35]"
                          }`}
                        >
                          {isMainDone ? "✓" : "2"}
                        </span>
                        <div>
                          <h4
                            className={`text-xs font-bold ${
                              isMainDone ? "text-[#0e4d35]" : "text-stone-900"
                            }`}
                          >
                            Inti
                          </h4>
                          <p className="text-[11px] text-stone-500">
                            {selectedWorkout.id === 1
                              ? "Jalan cepat / jogging incline"
                              : selectedWorkout.id === 2
                                ? "Interval sedang hingga sprint"
                                : "Ritme stabil sesuai target"}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setOpenPhasePicker(
                            openPhasePicker === "main" ? null : "main",
                          )
                        }
                        className="flex items-center space-x-1 bg-white border border-stone-200 hover:border-[#0e4d35] rounded-xl px-2.5 py-1 shadow-2xs transition-colors cursor-pointer"
                      >
                        <span className="text-xs font-extrabold text-stone-900">
                          {mainMins}
                        </span>
                        <span className="text-[11px] text-stone-500 font-semibold">
                          mnt
                        </span>
                      </button>
                    </div>
                    {renderNumberGridPicker("main", mainMins, setMainMins)}
                  </div>

                  <div
                    className={`p-3.5 rounded-2xl border transition-all ${
                      isCooldownDone
                        ? "bg-emerald-50/80 border-emerald-300"
                        : "bg-stone-50/70 border-stone-200/70"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-3">
                        <span
                          className={`w-6 h-6 rounded-full font-bold text-xs flex items-center justify-center shrink-0 transition-colors ${
                            isCooldownDone
                              ? "bg-[#0e4d35] text-white"
                              : "bg-emerald-100 text-[#0e4d35]"
                          }`}
                        >
                          {isCooldownDone ? "✓" : "3"}
                        </span>
                        <div>
                          <h4
                            className={`text-xs font-bold ${
                              isCooldownDone
                                ? "text-[#0e4d35]"
                                : "text-stone-900"
                            }`}
                          >
                            Pendinginan
                          </h4>
                          <p className="text-[11px] text-stone-500">
                            Turunkan ritme bertahap
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setOpenPhasePicker(
                            openPhasePicker === "cooldown" ? null : "cooldown",
                          )
                        }
                        className="flex items-center space-x-1 bg-white border border-stone-200 hover:border-[#0e4d35] rounded-xl px-2.5 py-1 shadow-2xs transition-colors cursor-pointer"
                      >
                        <span className="text-xs font-extrabold text-stone-900">
                          {cooldownMins}
                        </span>
                        <span className="text-[11px] text-stone-500 font-semibold">
                          mnt
                        </span>
                      </button>
                    </div>
                    {renderNumberGridPicker(
                      "cooldown",
                      cooldownMins,
                      setCooldownMins,
                    )}
                  </div>
                </div>

                {selectedWorkout.id === 1 && (
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div className="bg-stone-50/80 border border-stone-200/80 rounded-2xl p-3 space-y-2">
                      <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                        KECEPATAN (KM/JAM)
                      </span>
                      <div className="flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() =>
                            setSpeedVal(
                              Math.max(
                                0.5,
                                Number((speedVal - 0.5).toFixed(1)),
                              ),
                            )
                          }
                          className="w-7 h-7 rounded-lg bg-white border border-stone-200 font-bold text-stone-600 hover:bg-stone-100 cursor-pointer"
                        >
                          -
                        </button>
                        <span className="text-base font-serif font-bold text-stone-900">
                          {speedVal.toFixed(1)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setSpeedVal(
                              Math.min(
                                20.0,
                                Number((speedVal + 0.5).toFixed(1)),
                              ),
                            )
                          }
                          className="w-7 h-7 rounded-lg bg-white border border-stone-200 font-bold text-stone-600 hover:bg-stone-100 cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    </div>

                    <div className="bg-stone-50/80 border border-stone-200/80 rounded-2xl p-3 space-y-2">
                      <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                        INCLINE (%)
                      </span>
                      <div className="flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() =>
                            setInclineVal(Math.max(0, inclineVal - 1))
                          }
                          className="w-7 h-7 rounded-lg bg-white border border-stone-200 font-bold text-stone-600 hover:bg-stone-100 cursor-pointer"
                        >
                          -
                        </button>
                        <span className="text-base font-serif font-bold text-stone-900">
                          {inclineVal}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setInclineVal(Math.min(15, inclineVal + 1))
                          }
                          className="w-7 h-7 rounded-lg bg-white border border-stone-200 font-bold text-stone-600 hover:bg-stone-100 cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {selectedWorkout.id === 2 && (
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div className="bg-stone-50/80 border border-stone-200/80 rounded-2xl p-3 space-y-2">
                      <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                        RPM KAYUHAN
                      </span>
                      <div className="flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() =>
                            setSpeedVal(Math.max(20, speedVal - 5))
                          }
                          className="w-7 h-7 rounded-lg bg-white border border-stone-200 font-bold text-stone-600 hover:bg-stone-100 cursor-pointer"
                        >
                          -
                        </button>
                        <span className="text-base font-serif font-bold text-stone-900">
                          {speedVal}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setSpeedVal(Math.min(140, speedVal + 5))
                          }
                          className="w-7 h-7 rounded-lg bg-white border border-stone-200 font-bold text-stone-600 hover:bg-stone-100 cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    </div>

                    <div className="bg-stone-50/80 border border-stone-200/80 rounded-2xl p-3 space-y-2">
                      <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                        RESISTENSI (LVL)
                      </span>
                      <div className="flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() =>
                            setInclineVal(Math.max(1, inclineVal - 1))
                          }
                          className="w-7 h-7 rounded-lg bg-white border border-stone-200 font-bold text-stone-600 hover:bg-stone-100 cursor-pointer"
                        >
                          -
                        </button>
                        <span className="text-base font-serif font-bold text-stone-900">
                          {inclineVal}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setInclineVal(Math.min(20, inclineVal + 1))
                          }
                          className="w-7 h-7 rounded-lg bg-white border border-stone-200 font-bold text-stone-600 hover:bg-stone-100 cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {selectedWorkout.id === 20 && (
                  <div className="bg-stone-50/80 border border-stone-200/80 rounded-2xl p-3 flex items-center justify-between">
                    <div>
                      <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                        REPETISI PUTARAN PINGGANG
                      </span>
                      <span className="text-xs font-semibold text-stone-700">
                        Total putaran dicatat
                      </span>
                    </div>
                    <div className="flex items-center space-x-3">
                      <button
                        type="button"
                        onClick={() =>
                          setTwisterReps(Math.max(0, twisterReps - 5))
                        }
                        className="w-8 h-8 rounded-lg bg-white border border-stone-200 font-bold text-stone-600 cursor-pointer"
                      >
                        -
                      </button>
                      <span className="text-lg font-serif font-bold text-stone-900 w-10 text-center">
                        {twisterReps}
                      </span>
                      <button
                        type="button"
                        onClick={() => setTwisterReps(twisterReps + 5)}
                        className="w-8 h-8 rounded-lg bg-white border border-stone-200 font-bold text-stone-600 cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>
                )}

                {selectedWorkout.isCustom && (
                  <div className="bg-stone-50/80 border border-stone-200/80 rounded-2xl p-3.5 space-y-2">
                    <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                      INTENSITAS KARDIO (UNTUK PERKIRAAN KALORI)
                    </span>
                    <div className="grid grid-cols-3 gap-2">
                      {[
                        { id: "ringan", label: "Ringan" },
                        { id: "sedang", label: "Sedang" },
                        { id: "intens", label: "Intens" },
                      ].map((lvl) => (
                        <button
                          key={lvl.id}
                          type="button"
                          onClick={() => setCustomCardioIntensity(lvl.id)}
                          className={`py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                            customCardioIntensity === lvl.id
                              ? "bg-[#0e4d35] text-white border-[#0e4d35]"
                              : "bg-white text-stone-700 border-stone-200 hover:bg-stone-100"
                          }`}
                        >
                          {lvl.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                    CATATAN SESI
                  </span>
                  <input
                    type="text"
                    value={workoutNote}
                    onChange={(e) => setWorkoutNote(e.target.value)}
                    placeholder="Mis. nafas stabil, tanpa nyeri..."
                    className="w-full bg-stone-50 border border-stone-200/90 rounded-xl px-3.5 py-2.5 text-xs text-stone-800 placeholder-stone-400 focus:outline-none focus:border-emerald-600 focus:bg-white transition-all"
                  />
                </div>

                <button
                  type="button"
                  disabled={isSavingSession || isSavingAndAdvancing}
                  onClick={handleSaveSession}
                  className="w-full py-3.5 rounded-2xl font-bold text-xs bg-[#0e4d35] hover:bg-[#093624] disabled:opacity-60 text-white transition-all shadow-sm cursor-pointer"
                >
                  {isSavingSession
                    ? "Menyimpan..."
                    : "Simpan & Selesai Latihan"}
                </button>

                {renderNextWorkoutFooter()}
              </div>
            ) : isOtherMode ? (
              <div className="bg-white rounded-3xl p-6 border border-stone-200/80 shadow-sm space-y-5 sticky top-20">
                <div className="flex items-start justify-between">
                  <div>
                    <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                      PENCATAT SESI MANDIRI
                    </span>
                    <h2 className="text-xl font-serif font-bold text-stone-900">
                      Timer &amp; catatan bebas
                    </h2>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                      KATEGORI
                    </span>
                    <span className="text-xs font-bold text-[#0e4d35]">
                      {selectedWorkout.category}
                    </span>
                  </div>
                </div>

                <div className="bg-[#EEF4F0] rounded-2xl p-6 text-center space-y-3 border border-emerald-900/10">
                  <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
                    DURASI SESI BERJALAN
                  </span>
                  <div className="text-5xl font-serif font-bold text-stone-900 tracking-tight tabular-nums">
                    {formatTime(sessionTime)}
                  </div>
                  <div className="flex items-center justify-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={handleToggleSessionTimer}
                      className={`px-7 py-2.5 rounded-xl font-bold text-xs text-white transition-all shadow-xs cursor-pointer ${
                        isSessionRunning
                          ? "bg-amber-600 hover:bg-amber-700"
                          : "bg-[#0e4d35] hover:bg-[#093624]"
                      }`}
                    >
                      {isSessionRunning
                        ? "⏸ Jeda"
                        : sessionTime > 0
                          ? "▶ Lanjut"
                          : "▶ Mulai"}
                    </button>
                    <button
                      type="button"
                      onClick={handleResetSessionTimer}
                      className="px-4 py-2.5 rounded-xl font-bold text-xs text-stone-600 bg-white hover:bg-stone-100 border border-stone-200 transition-all cursor-pointer"
                    >
                      Reset
                    </button>
                  </div>
                </div>

                <div className="bg-stone-50/80 border border-stone-200/80 rounded-2xl p-4 flex items-center justify-between">
                  <div>
                    <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                      RONDE / PENGULANGAN (OPSIONAL)
                    </span>
                    <span className="text-xs font-semibold text-stone-700">
                      Jumlah ronde atau set selesai
                    </span>
                  </div>
                  <div className="flex items-center space-x-3">
                    <button
                      type="button"
                      onClick={() =>
                        setOtherRounds(Math.max(0, otherRounds - 1))
                      }
                      className="w-8 h-8 rounded-lg bg-white border border-stone-200 font-bold text-stone-600 hover:bg-stone-100 cursor-pointer"
                    >
                      -
                    </button>
                    <span className="text-lg font-serif font-bold text-stone-900 w-8 text-center">
                      {otherRounds}
                    </span>
                    <button
                      type="button"
                      onClick={() => setOtherRounds(otherRounds + 1)}
                      className="w-8 h-8 rounded-lg bg-white border border-stone-200 font-bold text-stone-600 hover:bg-stone-100 cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                    CATATAN LATIHAN
                  </span>
                  <textarea
                    rows={3}
                    value={workoutNote}
                    onChange={(e) => setWorkoutNote(e.target.value)}
                    placeholder="Tulis rincian gerakan, durasi tahan (plank), atau catatan latihanmu..."
                    className="w-full bg-stone-50 border border-stone-200/90 rounded-xl px-3.5 py-2.5 text-xs text-stone-800 placeholder-stone-400 focus:outline-none focus:border-emerald-600 focus:bg-white transition-all resize-none"
                  />
                </div>

                <button
                  type="button"
                  disabled={isSavingSession || isSavingAndAdvancing}
                  onClick={handleSaveSession}
                  className="w-full py-3.5 rounded-2xl font-bold text-xs bg-[#0e4d35] hover:bg-[#093624] disabled:opacity-60 text-white transition-all shadow-sm cursor-pointer"
                >
                  {isSavingSession
                    ? "Menyimpan..."
                    : "Simpan & Selesai Latihan"}
                </button>

                {renderNextWorkoutFooter()}
              </div>
            ) : (
              <div className="bg-white rounded-3xl p-6 border border-stone-200/80 shadow-sm space-y-4 sticky top-20">
                <div className="flex items-start justify-between">
                  <div>
                    <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                      PENCATAT SESI
                    </span>
                    <h2 className="text-xl font-serif font-bold text-stone-900">
                      Set, beban &amp; reps
                    </h2>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                      TOTAL VOLUME
                    </span>
                    <span className="text-base font-serif font-bold text-stone-900">
                      {totalVolume.toLocaleString("id-ID")} kg
                    </span>
                  </div>
                </div>

                <div className="bg-[#EEF4F0] rounded-2xl px-4 py-3 border border-emerald-900/10 flex items-center justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
                      WAKTU SESI{" "}
                      {!isSessionRunning && (
                        <span className="text-amber-700 font-extrabold">
                          · KLIK MULAI DULU
                        </span>
                      )}
                    </span>
                    <span className="text-2xl font-serif font-bold text-stone-900 tabular-nums">
                      {formatTime(sessionTime)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleToggleSessionTimer}
                      className={`px-3.5 py-2 rounded-xl font-bold text-xs text-white transition-all cursor-pointer ${
                        isSessionRunning
                          ? "bg-amber-600 hover:bg-amber-700"
                          : "bg-[#0e4d35] hover:bg-[#093624]"
                      }`}
                    >
                      {isSessionRunning
                        ? "⏸ Jeda"
                        : sessionTime > 0
                          ? "▶ Lanjut"
                          : "▶ Mulai"}
                    </button>
                    <button
                      type="button"
                      onClick={handleResetSessionTimer}
                      className="px-3 py-2 rounded-xl font-bold text-xs text-stone-600 bg-white hover:bg-stone-100 border border-stone-200 transition-all cursor-pointer"
                    >
                      Reset
                    </button>
                  </div>
                </div>

                {timerWarning && (
                  <div className="bg-amber-50 border border-amber-300 text-amber-900 rounded-2xl px-3.5 py-2.5 text-[11px] font-bold flex items-center justify-between gap-2">
                    <span>⚠️ {timerWarning}</span>
                    <button
                      type="button"
                      onClick={() => setTimerWarning("")}
                      className="text-amber-700 hover:text-amber-950 font-black cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>
                )}

                <div className="flex items-center justify-between text-xs pt-0.5">
                  <span className="font-bold text-stone-600">
                    {completedSetsCount} / {setsData.length} set selesai
                  </span>
                  <div className="flex items-center space-x-2">
                    <button
                      type="button"
                      onClick={handleApplyWeightToAllSets}
                      title="Samakan semua set dengan berat Set 1"
                      className="text-[11px] font-bold text-stone-600 hover:text-[#0e4d35] bg-stone-100 hover:bg-emerald-50 px-2.5 py-1 rounded-lg transition-colors cursor-pointer"
                    >
                      Samakan beban
                    </button>
                    <button
                      type="button"
                      onClick={handleRemoveSet}
                      disabled={setsData.length <= 1}
                      className="text-stone-400 hover:text-stone-700 font-bold disabled:opacity-30 cursor-pointer"
                    >
                      - Set
                    </button>
                    <button
                      type="button"
                      onClick={handleAddSet}
                      className="text-[#0e4d35] hover:underline font-bold cursor-pointer"
                    >
                      + Tambah set
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-12 text-[10px] font-bold text-stone-400 uppercase tracking-wider px-2">
                  <div className="col-span-2">SET</div>
                  <div className="col-span-4 text-center">BEBAN (KG)</div>
                  <div className="col-span-4 text-center">REPS</div>
                  <div className="col-span-2 text-right">SELESAI</div>
                </div>

                <div className="space-y-2 max-h-60 overflow-y-auto pr-0.5">
                  {setsData.map((set, index) => {
                    const isActiveSet =
                      !allSetsCompleted && index === firstUncompletedIndex;

                    return (
                      <div
                        key={set.id}
                        className={`grid grid-cols-12 items-center p-2.5 rounded-2xl border transition-all ${
                          set.completed
                            ? "bg-emerald-50/70 border-emerald-200/80"
                            : isActiveSet
                              ? "bg-[#F3F8F5] border-emerald-700/40 shadow-2xs"
                              : "bg-stone-50/60 border-stone-200/70"
                        }`}
                      >
                        <div className="col-span-2 flex items-center space-x-1">
                          <span
                            className={`w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center shrink-0 ${
                              set.completed
                                ? "bg-[#0e4d35] text-white"
                                : isActiveSet
                                  ? "bg-[#0e4d35] text-white"
                                  : "bg-stone-200/70 text-stone-600"
                            }`}
                          >
                            {set.id}
                          </span>
                          {isActiveSet && (
                            <span className="text-[9px] font-bold text-[#0e4d35] hidden sm:inline">
                              aktif
                            </span>
                          )}
                        </div>

                        <div className="col-span-4 flex items-center justify-center space-x-1">
                          <button
                            type="button"
                            onClick={() =>
                              setSetsData((prev) =>
                                prev.map((item, idx) =>
                                  idx === index
                                    ? {
                                        ...item,
                                        weight: Math.max(0, item.weight - 5),
                                      }
                                    : item,
                                ),
                              )
                            }
                            className="w-6 h-6 rounded-lg bg-white border border-stone-200 text-stone-600 font-bold text-xs hover:bg-stone-100 cursor-pointer"
                          >
                            -
                          </button>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={set.weight === 0 ? "" : set.weight}
                            placeholder="0"
                            onChange={(e) => {
                              const rawVal = e.target.value;
                              const nextWeight =
                                rawVal === "" ? 0 : Math.max(0, Number(rawVal));
                              setSetsData((prev) =>
                                prev.map((item, idx) =>
                                  idx === index
                                    ? { ...item, weight: nextWeight }
                                    : item,
                                ),
                              );
                            }}
                            className="w-12 text-center text-xs font-extrabold text-stone-900 bg-white border border-stone-200 rounded-lg py-1 focus:outline-none focus:border-[#0e4d35] [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setSetsData((prev) =>
                                prev.map((item, idx) =>
                                  idx === index
                                    ? { ...item, weight: item.weight + 5 }
                                    : item,
                                ),
                              )
                            }
                            className="w-6 h-6 rounded-lg bg-white border border-stone-200 text-stone-600 font-bold text-xs hover:bg-stone-100 cursor-pointer"
                          >
                            +
                          </button>
                        </div>

                        <div className="col-span-4 flex items-center justify-center space-x-1">
                          <button
                            type="button"
                            onClick={() =>
                              setSetsData((prev) =>
                                prev.map((item, idx) =>
                                  idx === index
                                    ? {
                                        ...item,
                                        reps: Math.max(
                                          1,
                                          (Number(item.reps) || 1) - 1,
                                        ),
                                      }
                                    : item,
                                ),
                              )
                            }
                            className="w-6 h-6 rounded-lg bg-white border border-stone-200 text-stone-600 font-bold text-xs hover:bg-stone-100 cursor-pointer"
                          >
                            -
                          </button>
                          <input
                            type="number"
                            min="1"
                            value={set.reps === 0 ? "" : set.reps}
                            placeholder="1"
                            onChange={(e) => {
                              const rawVal = e.target.value;
                              const nextReps =
                                rawVal === ""
                                  ? 0
                                  : Math.max(0, Math.floor(Number(rawVal)));
                              setSetsData((prev) =>
                                prev.map((item, idx) =>
                                  idx === index
                                    ? { ...item, reps: nextReps }
                                    : item,
                                ),
                              );
                            }}
                            onBlur={() =>
                              setSetsData((prev) =>
                                prev.map((item, idx) =>
                                  idx === index
                                    ? {
                                        ...item,
                                        reps: Math.max(
                                          1,
                                          Number(item.reps) || 1,
                                        ),
                                      }
                                    : item,
                                ),
                              )
                            }
                            className="w-10 text-center text-xs font-extrabold text-stone-900 bg-white border border-stone-200 rounded-lg py-1 focus:outline-none focus:border-[#0e4d35] [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setSetsData((prev) =>
                                prev.map((item, idx) =>
                                  idx === index
                                    ? {
                                        ...item,
                                        reps: (Number(item.reps) || 0) + 1,
                                      }
                                    : item,
                                ),
                              )
                            }
                            className="w-6 h-6 rounded-lg bg-white border border-stone-200 text-stone-600 font-bold text-xs hover:bg-stone-100 cursor-pointer"
                          >
                            +
                          </button>
                        </div>

                        <div className="col-span-2 flex justify-end">
                          <button
                            type="button"
                            onClick={() => handleToggleSet(index)}
                            title={
                              set.completed
                                ? "Batalkan centang set"
                                : !canCompleteSet
                                  ? "Klik Mulai pada Waktu Sesi terlebih dahulu"
                                  : "Tandai set selesai"
                            }
                            className={`w-7 h-7 rounded-xl border flex items-center justify-center text-xs font-bold transition-all ${
                              set.completed
                                ? "bg-[#0e4d35] border-[#0e4d35] text-white cursor-pointer"
                                : canCompleteSet
                                  ? "bg-white border-stone-300 text-transparent hover:border-emerald-600 cursor-pointer"
                                  : "bg-stone-100 border-stone-200 text-stone-300 cursor-not-allowed"
                            }`}
                          >
                            ✓
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="bg-[#EEF4F0] rounded-2xl p-4 space-y-2.5 border border-emerald-900/10">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center space-x-3">
                      <div className="relative w-11 h-11 flex items-center justify-center shrink-0">
                        <svg
                          className="w-11 h-11 -rotate-90"
                          viewBox="0 0 36 36"
                        >
                          <circle
                            cx="18"
                            cy="18"
                            r="15"
                            fill="none"
                            stroke="#d1e2d9"
                            strokeWidth="3"
                          />
                          <circle
                            cx="18"
                            cy="18"
                            r="15"
                            fill="none"
                            stroke="#0e4d35"
                            strokeWidth="3"
                            strokeDasharray={`${(restTime / maxRestCircle) * 94.2} 94.2`}
                          />
                        </svg>
                        <span className="absolute text-[9px] font-extrabold text-[#0e4d35]">
                          {formatTime(restTime)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
                          ISTIRAHAT ANTAR SET
                        </span>
                        <p className="text-[11px] font-medium text-stone-600">
                          {isResting
                            ? "Berjalan otomatis..."
                            : !canStartRest
                              ? "Mulai sesi latihan dulu"
                              : "Otomatis saat set selesai"}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center space-x-1">
                      <button
                        type="button"
                        onClick={handleAddRest30Seconds}
                        title={
                          !canStartRest
                            ? "Mulai Waktu Sesi terlebih dahulu"
                            : "Tambah 30 detik istirahat"
                        }
                        className={`px-2 py-1.5 rounded-lg border text-[10px] font-bold transition-colors ${
                          canStartRest
                            ? "bg-white border-stone-200 text-stone-700 hover:bg-stone-50 cursor-pointer"
                            : "bg-stone-100 border-stone-200 text-stone-300 cursor-not-allowed"
                        }`}
                      >
                        +30d
                      </button>
                      <button
                        type="button"
                        onClick={handleToggleRestTimer}
                        title={
                          !canStartRest && !isResting
                            ? "Mulai Waktu Sesi terlebih dahulu"
                            : isResting
                              ? "Jeda istirahat"
                              : "Mulai istirahat"
                        }
                        className={`px-2.5 py-1.5 rounded-lg text-[10px] font-bold transition-colors ${
                          isResting || canStartRest
                            ? "bg-[#0e4d35] text-white hover:bg-[#093624] cursor-pointer"
                            : "bg-stone-200 text-stone-400 cursor-not-allowed"
                        }`}
                      >
                        {isResting ? "Jeda" : "Mulai"}
                      </button>
                      <button
                        type="button"
                        onClick={handleResetRestTimer}
                        className="px-2 py-1.5 rounded-lg bg-white border border-stone-200 text-[10px] font-bold text-stone-600 hover:bg-stone-50 cursor-pointer"
                      >
                        Reset
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-emerald-900/10">
                    <span className="text-[10px] font-bold text-stone-500">
                      Durasi default:
                    </span>
                    <div className="flex items-center space-x-1">
                      {restPresets.map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => handleSelectRestPreset(sec)}
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition-colors cursor-pointer ${
                            defaultRestTime === sec
                              ? "bg-[#0e4d35] text-white"
                              : "bg-white text-stone-600 border border-stone-200 hover:bg-stone-100"
                          }`}
                        >
                          {sec >= 60 && sec % 60 === 0
                            ? `${sec / 60}m`
                            : `${sec}d`}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest">
                      CATATAN SET
                    </span>
                    {lastSessionHint && (
                      <span className="text-[10px] font-medium text-stone-400">
                        Sesi terakhir: {lastSessionHint}
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    value={workoutNote}
                    onChange={(e) => setWorkoutNote(e.target.value)}
                    placeholder="Mis. bahu nyaman, siap naik 5 kg..."
                    className="w-full bg-stone-50 border border-stone-200/90 rounded-xl px-3.5 py-2 text-xs text-stone-800 placeholder-stone-400 focus:outline-none focus:border-emerald-600 focus:bg-white transition-all"
                  />
                </div>

                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    onClick={handleCompleteCurrentSet}
                    disabled={allSetsCompleted}
                    className={`w-full py-3 rounded-2xl font-bold text-xs transition-all shadow-xs ${
                      allSetsCompleted
                        ? "bg-stone-200 text-stone-500 cursor-not-allowed"
                        : !canCompleteSet
                          ? "bg-stone-200 text-stone-600 hover:bg-amber-100 hover:text-amber-900 cursor-pointer"
                          : "bg-[#0e4d35] hover:bg-[#093624] text-white cursor-pointer"
                    }`}
                  >
                    {allSetsCompleted
                      ? "✓ Semua Set Selesai"
                      : !canCompleteSet
                        ? `▶ Mulai Waktu Sesi Dulu (Set ${activeSetNumber}/${setsData.length})`
                        : `✓ Selesaikan Set ${activeSetNumber} dari ${setsData.length}`}
                  </button>

                  <button
                    type="button"
                    disabled={isSavingSession || isSavingAndAdvancing}
                    onClick={handleSaveSession}
                    className="w-full py-3 rounded-2xl font-bold text-xs bg-white hover:bg-emerald-50 disabled:opacity-60 text-[#0e4d35] border-2 border-[#0e4d35] transition-all cursor-pointer"
                  >
                    {isSavingSession
                      ? "Menyimpan..."
                      : "Simpan & Selesai Latihan"}
                  </button>
                </div>

                {renderNextWorkoutFooter()}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ==================== TAMPILAN KATALOG LATIHAN UTAMA ====================
  return (
    <div className="space-y-6 font-sans text-stone-900 pb-12">
      {autoCompleteBanner && (
        <div className="bg-[#0e4d35] text-white rounded-2xl px-4 py-3.5 text-xs font-bold flex items-center justify-between gap-3 shadow-sm">
          <span>{autoCompleteBanner}</span>
          <button
            type="button"
            onClick={() => setAutoCompleteBanner("")}
            className="text-white/80 hover:text-white font-black cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {isSunday && (
        <div
          className={`rounded-2xl px-4 py-3.5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 border shadow-2xs ${
            hasCheckedInToday
              ? "bg-[#EEF4F0] border-emerald-900/15 text-stone-800"
              : "bg-amber-50 border-amber-300/80 text-amber-950"
          }`}
        >
          <div className="space-y-0.5">
            <span
              className={`text-[10px] font-black uppercase tracking-widest block ${
                hasCheckedInToday ? "text-[#0e4d35]" : "text-amber-700"
              }`}
            >
              {hasCheckedInToday
                ? "INFO HARI MINGGU · MODE RUMAH / GYM LAIN AKTIF"
                : "INFO HARI MINGGU · GEDUNG GYM TUTUP"}
            </span>
            <p className="leading-relaxed font-medium">
              {hasCheckedInToday ? (
                <>
                  Gedung gym tutup hari ini. Absensi Home Workout sudah aktif —
                  selamat menjalani latihan mandiri di{" "}
                  <strong className="text-stone-900">
                    rumah atau gym lain
                  </strong>
                  !
                </>
              ) : (
                <>
                  Hari Minggu gedung gym libur/tutup. Sesi hari ini khusus untuk{" "}
                  <strong className="text-stone-900">
                    latihan mandiri di rumah atau gym lain
                  </strong>
                  .{" "}
                  {isVip
                    ? "Masukkan Kode Unik Home Workout di halaman Absensi terlebih dahulu untuk membuka pencatat latihan."
                    : "Upgrade VIP dan masukkan Kode Unik Home Workout di halaman Absensi untuk mencatat sesi."}
                </>
              )}
            </p>
          </div>

          {isVip && !hasCheckedInToday && setActiveMenu && (
            <button
              type="button"
              onClick={() => setActiveMenu("Attendance")}
              className="bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold px-3.5 py-2 rounded-xl transition-all shrink-0 self-start sm:self-center cursor-pointer shadow-2xs"
            >
              Ke Halaman Absensi ➔
            </button>
          )}
        </div>
      )}

      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center flex-wrap gap-2">
            <span className="text-[10px] font-black text-emerald-700 uppercase tracking-widest">
              KATALOG LATIHAN
            </span>
            {!isVip && (
              <button
                type="button"
                onClick={() => onRestrictedClick && onRestrictedClick()}
                className="inline-flex items-center gap-1 bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300/90 text-[10px] font-extrabold px-2.5 py-0.5 rounded-full transition-all shadow-2xs cursor-pointer"
              >
                <span>Upgrade VIP</span>
              </button>
            )}
            {isSyncingCloud && (
              <span className="text-[10px] font-bold text-stone-400">
                • Menyinkronkan...
              </span>
            )}
          </div>
          <h1 className="text-3xl sm:text-4xl font-serif font-bold text-stone-900 tracking-tight">
            Semua <span className="italic font-serif text-[#0e4d35]">alat</span>{" "}
            gym.
          </h1>
          <p className="text-xs text-stone-500 max-w-lg">
            {isVip
              ? "Susun jadwal latihan mingguanmu, mulai sesi latihan terpandu, dan catat progres harian secara otomatis."
              : "Catat jadwal latihan harianmu secara gratis. Upgrade ke VIP untuk memulai sesi latihan interaktif & mencatat progres."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start md:self-auto">
          <button
            type="button"
            disabled={
              isVip &&
              (isSuspended || !hasCheckedInToday || isUpdatingTodayStatus)
            }
            onClick={() => {
              if (isSuspended) {
                if (setActiveMenu) setActiveMenu("Attendance");
                return;
              }
              if (!isVip) {
                if (onRestrictedClick) onRestrictedClick();
                return;
              }
              if (hasCheckedInToday) {
                setShowCompleteTodayModal(true);
              }
            }}
            title={
              !isVip
                ? "Fitur khusus Member VIP"
                : !hasCheckedInToday
                  ? isSunday
                    ? "Masukkan Kode Unik Home Workout di halaman Absensi terlebih dahulu"
                    : "Lakukan absensi terlebih dahulu untuk mengaktifkan tombol ini"
                  : ""
            }
            className={`px-4 py-2.5 rounded-2xl text-xs font-bold transition-all flex items-center space-x-2 border ${
              !isVip
                ? "bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-300/80 cursor-pointer shadow-2xs"
                : !hasCheckedInToday
                  ? "bg-stone-100 text-stone-400 border-stone-200 cursor-not-allowed opacity-75"
                  : isTodayCompleted
                    ? "bg-emerald-50 text-[#0e4d35] border-emerald-300 hover:bg-emerald-100 cursor-pointer shadow-2xs"
                    : "bg-[#0e4d35] hover:bg-[#093624] text-white border-[#0e4d35] cursor-pointer shadow-xs"
            }`}
          >
            <span>
              {!isVip
                ? "Selesaikan Latihan Hari Ini (VIP)"
                : !hasCheckedInToday
                  ? isSunday
                    ? "Absen Minggu Dulu (Home Workout)"
                    : "Selesaikan Latihan Hari Ini"
                  : isTodayCompleted
                    ? "✓ Latihan Hari Ini Selesai"
                    : "Selesaikan Latihan Hari Ini"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowScheduleModal(true)}
            className="bg-white hover:bg-stone-50 border border-stone-200/90 text-stone-800 px-4 py-2.5 rounded-2xl text-xs font-bold shadow-2xs transition-all flex items-center space-x-2 cursor-pointer"
          >
            <span>Jadwal Saya</span>
            <span className="bg-emerald-100 text-[#0e4d35] px-2 py-0.5 rounded-full font-extrabold text-[11px]">
              {totalScheduledCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowHistoryModal(true)}
            className="bg-white hover:bg-stone-50 border border-stone-200/90 text-stone-800 px-4 py-2.5 rounded-2xl text-xs font-bold shadow-2xs transition-all flex items-center space-x-2 cursor-pointer"
          >
            <span>Riwayat</span>
            <span className="bg-stone-100 text-stone-600 px-2 py-0.5 rounded-full font-extrabold text-[11px]">
              {workoutHistory.length}
            </span>
          </button>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setIsFavoritesOnly((prev) => !prev)}
            className={`px-4 py-2.5 rounded-2xl text-xs font-bold transition-all cursor-pointer shrink-0 flex items-center space-x-1.5 ${
              isFavoritesOnly
                ? "bg-[#0e4d35] text-white shadow-xs"
                : "bg-white text-stone-700 hover:bg-stone-100 border border-stone-200/80"
            }`}
          >
            <span>{isFavoritesOnly ? "★" : "☆"}</span>
            <span>Favorit</span>
          </button>

          <div ref={typeDropdownRef} className="relative">
            <button
              type="button"
              onClick={() => setIsTypeDropdownOpen((prev) => !prev)}
              className={`px-4 py-2.5 rounded-2xl text-xs font-bold transition-all cursor-pointer shrink-0 flex items-center space-x-2 border ${
                selectedTypeFilter !== "Semua"
                  ? "bg-[#0e4d35] text-white border-[#0e4d35] shadow-xs"
                  : "bg-white text-stone-700 hover:bg-stone-100 border-stone-200/80"
              }`}
            >
              <span>Tipe: {activeTypeOption.label}</span>
              <span
                className={`text-[10px] transition-transform ${
                  isTypeDropdownOpen ? "rotate-180" : ""
                }`}
              >
                ▼
              </span>
            </button>

            {isTypeDropdownOpen && (
              <div className="absolute left-0 mt-1.5 w-60 bg-white border border-stone-200 rounded-2xl shadow-xl p-1.5 space-y-1 z-30 overscroll-contain">
                {TYPE_FILTER_OPTIONS.map((opt) => {
                  const isActive = selectedTypeFilter === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setSelectedTypeFilter(opt.id);
                        setIsTypeDropdownOpen(false);
                      }}
                      className={`group w-full px-3.5 py-2.5 rounded-xl text-left flex items-center justify-between transition-colors cursor-pointer ${
                        isActive
                          ? "bg-[#0e4d35] text-white"
                          : "text-stone-700 hover:bg-[#E6F0EC] hover:text-[#0e4d35]"
                      }`}
                    >
                      <div>
                        <span className="text-xs font-bold block">
                          {opt.label}
                        </span>
                        <span
                          className={`text-[10px] block ${
                            isActive
                              ? "text-emerald-100"
                              : "text-stone-400 group-hover:text-[#0e4d35]/80"
                          }`}
                        >
                          {opt.sub}
                        </span>
                      </div>
                      {isActive && <span className="text-xs font-bold">✓</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={openCustomExerciseModal}
            className="px-4 py-2.5 rounded-2xl text-xs font-bold transition-all cursor-pointer shrink-0 bg-[#E6F0EC] hover:bg-[#0e4d35] text-[#0e4d35] hover:text-white border border-emerald-900/15"
          >
            + Latihan Lainnya
          </button>
        </div>

        <div className="relative w-full sm:w-64">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari alat atau gerakan..."
            className="w-full bg-white border border-stone-200/90 rounded-2xl px-4 py-2.5 text-xs text-stone-700 placeholder-stone-400 focus:outline-none focus:border-emerald-600 shadow-2xs"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filteredWorkouts.map((item) => {
          const isFav = favorites[item.id];
          const scheduledDays = getScheduledDaysForWorkout(item.id);
          const isScheduledAnyDay = scheduledDays.length > 0;
          const isStartingThis = startingWorkoutId === item.id;

          return (
            <div
              key={item.id}
              className="bg-white rounded-3xl overflow-hidden border border-stone-200/80 shadow-xs hover:shadow-md transition-all duration-300 flex flex-col justify-between group"
            >
              <div>
                {item.isCustom ? (
                  <div className="relative w-full overflow-hidden text-white p-5 flex items-center justify-between">
                    <div className="absolute inset-0 bg-gradient-to-br from-[#103b2d] to-[#0a261d] group-hover:scale-105 transition-transform duration-300" />
                    <div className="relative z-10 flex flex-wrap items-center gap-1.5">
                      <span className="bg-emerald-400/20 text-emerald-200 border border-emerald-400/30 text-[10px] font-bold px-2.5 py-0.5 rounded-full">
                        {item.category}
                      </span>
                      <span className="bg-white/10 text-white text-[10px] font-bold px-2.5 py-0.5 rounded-full">
                        {item.sessionBadge || "Latihan Lainnya"}
                      </span>
                    </div>

                    <div className="relative z-10 flex items-center space-x-1.5">
                      <button
                        type="button"
                        onClick={() => toggleFavorite(item.id)}
                        title="Simpan ke Favorit"
                        className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center text-sm shadow-xs transition-all cursor-pointer"
                      >
                        <span
                          className={isFav ? "text-amber-400" : "text-white"}
                        >
                          {isFav ? "★" : "☆"}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeleteCustomWorkout(item.id)}
                        title="Hapus Latihan Kustom"
                        className="w-8 h-8 rounded-full bg-white/15 hover:bg-red-500 flex items-center justify-center text-xs font-bold text-white shadow-xs transition-all cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="relative h-48 w-full bg-stone-100 overflow-hidden">
                    <img
                      src={item.image}
                      alt={item.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />

                    <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
                      <span className="bg-white/95 backdrop-blur-xs text-stone-800 text-[10px] font-bold px-3 py-1 rounded-full shadow-2xs">
                        {item.category}
                      </span>
                    </div>

                    <div className="absolute top-3 right-3 flex items-center space-x-1.5">
                      <button
                        type="button"
                        onClick={() => toggleFavorite(item.id)}
                        title="Simpan ke Favorit"
                        className="w-8 h-8 rounded-full bg-white/95 hover:bg-white flex items-center justify-center text-sm shadow-sm transition-all cursor-pointer"
                      >
                        <span
                          className={
                            isFav ? "text-amber-500" : "text-stone-400"
                          }
                        >
                          {isFav ? "★" : "☆"}
                        </span>
                      </button>
                    </div>
                  </div>
                )}

                <div className="p-5 pb-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-stone-400">
                      {item.duration} • {item.sets}
                    </span>
                    {isScheduledAnyDay && (
                      <span className="text-[10px] font-bold text-[#0e4d35] bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 rounded-full truncate max-w-[140px]">
                        📅 {scheduledDays.map((d) => d.slice(0, 3)).join(", ")}
                      </span>
                    )}
                  </div>
                  <h3 className="text-lg font-serif font-bold text-stone-900 leading-snug">
                    {item.title}
                  </h3>
                  <p className="text-xs text-stone-500">
                    Target:{" "}
                    <span className="font-semibold text-stone-700">
                      {item.target}
                    </span>
                  </p>
                </div>
              </div>

              <div className="px-5 pb-5 pt-2 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setScheduleTargetWorkout(item)}
                  title="Atur Jadwal Latihan Senin - Minggu"
                  className={`px-3 py-3 rounded-2xl text-xs font-bold transition-all cursor-pointer border shrink-0 ${
                    isScheduledAnyDay
                      ? "bg-emerald-50 text-[#0e4d35] border-emerald-200 hover:bg-emerald-100"
                      : "bg-stone-50 text-stone-600 border-stone-200/80 hover:bg-stone-100"
                  }`}
                >
                  {isScheduledAnyDay ? "✓ Jadwal" : "+ Jadwal"}
                </button>

                <button
                  type="button"
                  disabled={isVip && isStartingThis}
                  onClick={() => handleStartWorkout(item)}
                  className={`flex-1 py-3 rounded-2xl text-xs font-bold transition-all cursor-pointer shadow-2xs ${
                    isVip
                      ? "bg-[#0e4d35] hover:bg-[#093624] disabled:opacity-60 text-white"
                      : "bg-stone-100 hover:bg-amber-50 text-stone-700 hover:text-amber-900 border border-stone-200 hover:border-amber-300"
                  }`}
                >
                  {!isVip
                    ? "Mulai (VIP)"
                    : isStartingThis
                      ? "Memeriksa..."
                      : "Mulai ➔"}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* MODAL KONFIRMASI SELESAIKAN LATIHAN HARI INI */}
      {isVip && showCompleteTodayModal && hasCheckedInToday && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 border border-stone-200 shadow-2xl space-y-5 animate-in zoom-in-95 duration-150">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="text-[10px] font-black text-[#0e4d35] uppercase tracking-widest block">
                  KONFIRMASI SESI HARIAN
                </span>
                <h3 className="text-xl font-serif font-bold text-stone-900 mt-0.5">
                  {isTodayCompleted
                    ? "Batalkan status latihan hari ini?"
                    : "Selesaikan latihan hari ini?"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCompleteTodayModal(false)}
                className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 text-stone-600 font-bold text-xs flex items-center justify-center cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="bg-[#EEF4F0] border border-emerald-900/10 rounded-2xl p-4 space-y-1.5 text-xs text-stone-700 leading-relaxed">
              {isTodayCompleted ? (
                <p>
                  Status latihan untuk hari ini (
                  <strong className="text-stone-900">
                    {getLocalDateKey()}
                  </strong>
                  ) akan dikembalikan ke belum selesai.
                </p>
              ) : (
                <p>
                  Hari ini (
                  <strong className="text-stone-900">
                    {getLocalDateKey()}
                  </strong>
                  ) akan langsung ditandai sebagai{" "}
                  <strong className="text-[#0e4d35]">Selesai</strong> di
                  Beranda, dicatat ke grafik Progres, dan jam keluar absensi gym
                  hari ini akan otomatis ditutup.
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setShowCompleteTodayModal(false)}
                className="px-4 py-2.5 rounded-xl text-xs font-bold text-stone-600 bg-stone-100 hover:bg-stone-200 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isUpdatingTodayStatus}
                onClick={handleConfirmToggleCompleteToday}
                className="px-5 py-2.5 rounded-xl text-xs font-bold bg-[#0e4d35] hover:bg-[#093624] text-white shadow-sm cursor-pointer disabled:opacity-50"
              >
                {isUpdatingTodayStatus
                  ? "Menyimpan..."
                  : isTodayCompleted
                    ? "Ya, Batalkan"
                    : "Ya, Selesaikan Sekarang"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL TAMBAH LATIHAN LAINNYA */}
      {showCustomModal && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 border border-stone-200 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div>
                <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
                  VARIASI GERAKAN MANDIRI
                </span>
                <h3 className="text-xl font-serif font-bold text-stone-900">
                  Tambah Latihan Lainnya
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCustomModal(false)}
                className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 text-stone-600 font-bold text-xs flex items-center justify-center cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateCustomWorkout} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-stone-600 uppercase tracking-wider block">
                  1. Pilih Tipe Pencatatan Sesi
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    {
                      id: "non_cardio",
                      label: "Non-Kardio",
                      sub: "Set, Beban & Reps",
                    },
                    {
                      id: "cardio",
                      label: "Kardio",
                      sub: "Timer & Kalori",
                    },
                    {
                      id: "other",
                      label: "Lainnya",
                      sub: "Timer & Catatan",
                    },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setCustomSessionType(opt.id);
                        setIsManualExerciseInput(false);
                        setIsCategoryDropdownOpen(false);
                        setIsExerciseDropdownOpen(false);
                        setCustomTitle("");
                        if (opt.id === "cardio") {
                          setCustomCategory("Cardio");
                          setCustomTarget(getDefaultTargetByCategory("Cardio"));
                        } else if (
                          opt.id === "non_cardio" &&
                          customCategory === "Cardio"
                        ) {
                          setCustomCategory("Chest");
                          setCustomTarget(getDefaultTargetByCategory("Chest"));
                        } else {
                          setCustomTarget(
                            getDefaultTargetByCategory(customCategory),
                          );
                        }
                      }}
                      className={`p-2.5 rounded-2xl border text-left transition-all cursor-pointer ${
                        customSessionType === opt.id
                          ? "bg-[#0e4d35] text-white border-[#0e4d35] shadow-xs"
                          : "bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100"
                      }`}
                    >
                      <span className="text-xs font-bold block">
                        {opt.label}
                      </span>
                      <span
                        className={`text-[10px] block mt-0.5 ${
                          customSessionType === opt.id
                            ? "text-emerald-100"
                            : "text-stone-400"
                        }`}
                      >
                        {opt.sub}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div ref={categoryDropdownRef} className="space-y-1.5 relative">
                <label className="text-[11px] font-bold text-stone-600 uppercase tracking-wider block">
                  2. Pilih Kategori Otot
                </label>

                <button
                  type="button"
                  onClick={() => {
                    setIsCategoryDropdownOpen((prev) => !prev);
                    setIsExerciseDropdownOpen(false);
                  }}
                  className="w-full bg-stone-50 hover:bg-stone-100 border border-stone-200 rounded-2xl px-3.5 py-3 text-xs text-left flex items-center justify-between transition-all cursor-pointer"
                >
                  <div>
                    <span className="font-bold text-stone-900 block">
                      {activeCategoryMeta.label}
                    </span>
                    {activeCategoryMeta.sub && (
                      <span className="text-[10px] text-stone-500 block">
                        {activeCategoryMeta.sub}
                      </span>
                    )}
                  </div>
                  <span
                    className={`text-[10px] text-stone-500 transition-transform ${
                      isCategoryDropdownOpen ? "rotate-180" : ""
                    }`}
                  >
                    ▼
                  </span>
                </button>

                {isCategoryDropdownOpen && (
                  <div className="absolute left-0 right-0 mt-1 bg-white border border-stone-200 rounded-2xl shadow-xl max-h-56 overflow-y-auto overscroll-contain z-30 p-1.5 space-y-1">
                    {filteredMuscleCategories.map((cat) => {
                      const isSelected = customCategory === cat.id;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => {
                            setCustomCategory(cat.id);
                            setCustomTitle("");
                            setCustomTarget(getDefaultTargetByCategory(cat.id));
                            setIsManualExerciseInput(false);
                            setIsCategoryDropdownOpen(false);
                          }}
                          className={`group w-full px-3 py-2.5 rounded-xl text-left transition-colors flex items-center justify-between cursor-pointer ${
                            isSelected
                              ? "bg-[#0e4d35] text-white"
                              : "hover:bg-[#E6F0EC] hover:text-[#0e4d35] text-stone-800"
                          }`}
                        >
                          <div>
                            <span className="text-xs font-bold block">
                              {cat.label}
                            </span>
                            <span
                              className={`text-[10px] block ${
                                isSelected
                                  ? "text-emerald-100"
                                  : "text-stone-400 group-hover:text-[#0e4d35]/80"
                              }`}
                            >
                              {cat.sub}
                            </span>
                          </div>
                          {isSelected && (
                            <span className="text-xs font-bold">✓</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div ref={exerciseDropdownRef} className="space-y-1.5 relative">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold text-stone-600 uppercase tracking-wider">
                    3. Pilih Gerakan ({activeCategoryMeta.label})
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setIsManualExerciseInput((prev) => !prev);
                      setIsExerciseDropdownOpen(false);
                      setIsCategoryDropdownOpen(false);
                      setCustomTitle("");
                      setCustomTarget(
                        getDefaultTargetByCategory(customCategory),
                      );
                    }}
                    className="text-[11px] font-bold text-[#0e4d35] hover:underline cursor-pointer"
                  >
                    {isManualExerciseInput
                      ? "← Pilih dari daftar"
                      : "+ Ketik manual"}
                  </button>
                </div>

                {isManualExerciseInput ? (
                  <input
                    type="text"
                    required
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    placeholder="Ketik nama gerakan kustom..."
                    className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2.5 text-xs text-stone-900 focus:outline-none focus:border-[#0e4d35] focus:bg-white"
                  />
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setIsExerciseDropdownOpen((prev) => !prev);
                        setIsCategoryDropdownOpen(false);
                      }}
                      className="w-full bg-stone-50 hover:bg-stone-100 border border-stone-200 rounded-2xl px-3.5 py-3 text-xs text-left flex items-center justify-between transition-all cursor-pointer"
                    >
                      <span
                        className={
                          customTitle
                            ? "font-bold text-stone-900"
                            : "text-stone-400 font-medium"
                        }
                      >
                        {customTitle ||
                          `-- Pilih gerakan ${activeCategoryMeta.label} (${currentPresetList.length} opsi) --`}
                      </span>
                      <span
                        className={`text-[10px] text-stone-500 transition-transform ${
                          isExerciseDropdownOpen ? "rotate-180" : ""
                        }`}
                      >
                        ▼
                      </span>
                    </button>

                    {isExerciseDropdownOpen && (
                      <div className="absolute left-0 right-0 mt-1 bg-white border border-stone-200 rounded-2xl shadow-xl max-h-52 overflow-y-auto overscroll-contain z-30 p-1.5 space-y-1">
                        {currentPresetList.map((preset) => (
                          <button
                            key={preset.name}
                            type="button"
                            onClick={() => {
                              setCustomTitle(preset.name);
                              setCustomTarget(preset.target);
                              setIsExerciseDropdownOpen(false);
                            }}
                            className={`group w-full px-3 py-2 rounded-xl text-left transition-colors flex flex-col cursor-pointer ${
                              customTitle === preset.name
                                ? "bg-[#E6F0EC] text-[#0e4d35]"
                                : "hover:bg-[#E6F0EC] hover:text-[#0e4d35] text-stone-800"
                            }`}
                          >
                            <span className="text-xs font-bold">
                              {preset.name}
                            </span>
                            <span
                              className={`text-[10px] ${
                                customTitle === preset.name
                                  ? "text-[#0e4d35]/80"
                                  : "text-stone-400 group-hover:text-[#0e4d35]/80"
                              }`}
                            >
                              {preset.target}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-stone-600 uppercase tracking-wider block">
                  4. Target Otot / Fokus Latihan
                </label>
                <input
                  type="text"
                  value={customTarget}
                  onChange={(e) => setCustomTarget(e.target.value)}
                  placeholder="Otomatis terisi sesuai kategori otot..."
                  className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2.5 text-xs text-stone-900 focus:outline-none focus:border-[#0e4d35] focus:bg-white"
                />
              </div>

              <div className="bg-[#EEF4F0] border border-emerald-900/10 rounded-2xl p-3.5 space-y-2.5">
                <label className="flex items-center space-x-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={addToScheduleDirect}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setAddToScheduleDirect(checked);
                      if (checked && customScheduleDays.length === 0) {
                        setCustomScheduleDays([selectedScheduleDay]);
                      }
                    }}
                    className="w-4 h-4 accent-[#0e4d35] rounded cursor-pointer"
                  />
                  <span className="text-xs font-bold text-stone-800">
                    Sekaligus masukkan ke Jadwal Saya
                  </span>
                </label>

                {addToScheduleDirect && (
                  <div className="space-y-1.5 pt-1">
                    <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-wider block">
                      Pilih Hari Jadwal (bisa lebih dari 1 hari):
                    </span>
                    <div className="grid grid-cols-3 gap-1.5">
                      {DAYS_OF_WEEK.map((day) => {
                        const isChecked = customScheduleDays.includes(day);
                        return (
                          <button
                            key={day}
                            type="button"
                            onClick={() => toggleCustomScheduleDay(day)}
                            className={`py-2 px-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                              isChecked
                                ? "bg-[#0e4d35] text-white border-[#0e4d35]"
                                : "bg-white text-stone-700 border-stone-200 hover:bg-stone-100"
                            }`}
                          >
                            {isChecked ? `✓ ${day}` : day}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCustomModal(false)}
                  className="px-4 py-2.5 rounded-xl text-xs font-bold text-stone-600 bg-stone-100 hover:bg-stone-200 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={
                    !customTitle.trim() ||
                    (addToScheduleDirect && customScheduleDays.length === 0)
                  }
                  className="px-5 py-2.5 rounded-xl text-xs font-bold bg-[#0e4d35] hover:bg-[#093624] disabled:opacity-40 text-white shadow-sm cursor-pointer"
                >
                  {addToScheduleDirect
                    ? "Simpan & Masuk Jadwal"
                    : "Simpan Latihan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL PILIH HARI JADWAL UNTUK ALAT (SENIN - SABTU) */}
      {scheduleTargetWorkout && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 border border-stone-200 shadow-2xl space-y-5">
            <div className="flex items-start justify-between gap-2 border-b border-stone-100 pb-3">
              <div>
                <span className="text-[10px] font-bold text-[#0e4d35] uppercase tracking-widest block">
                  ATUR HARI JADWAL
                </span>
                <h3 className="text-lg font-serif font-bold text-stone-900">
                  {scheduleTargetWorkout.title}
                </h3>
                <p className="text-xs text-stone-500">
                  Pilih hari latihan (Senin – Minggu):
                </p>
              </div>
              <button
                type="button"
                onClick={() => setScheduleTargetWorkout(null)}
                className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 text-stone-600 font-bold text-xs flex items-center justify-center cursor-pointer shrink-0"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {DAYS_OF_WEEK.map((day) => {
                const isAdded = (userSchedule[day] || []).some(
                  (item) =>
                    String(item.id) === String(scheduleTargetWorkout.id),
                );
                const isSundayOption = day === "Minggu";
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => {
                      toggleWorkoutOnDay(day, scheduleTargetWorkout);
                      setSelectedScheduleDay(day);
                    }}
                    className={`p-3 rounded-2xl border text-left flex items-center justify-between transition-all cursor-pointer ${
                      isSundayOption ? "col-span-2" : ""
                    } ${
                      isAdded
                        ? "bg-[#0e4d35] text-white border-[#0e4d35] shadow-xs"
                        : "bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100"
                    }`}
                  >
                    <div>
                      <span className="text-xs font-bold block">{day}</span>
                      <span
                        className={`text-[10px] block ${
                          isAdded ? "text-emerald-200" : "text-stone-400"
                        }`}
                      >
                        {(userSchedule[day] || []).length} alat terjadwal
                      </span>
                      {isSundayOption && (
                        <span
                          className={`text-[10px] font-semibold block mt-0.5 ${
                            isAdded ? "text-amber-200" : "text-amber-700"
                          }`}
                        >
                          Gedung gym tutup · Latihan mandiri di rumah atau gym
                          lain
                        </span>
                      )}
                    </div>
                    <span className="text-sm font-bold">
                      {isAdded ? "✓" : "+"}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setScheduleTargetWorkout(null)}
                className="px-5 py-2.5 rounded-xl text-xs font-bold bg-[#0e4d35] text-white hover:bg-[#093624] cursor-pointer"
              >
                Selesai
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL JADWAL SAYA */}
      {showScheduleModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 border border-stone-200 shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-2 border-b border-stone-100 pb-3">
              <div>
                <div className="flex items-center flex-wrap gap-2">
                  <h3 className="text-xl font-serif font-bold text-stone-900">
                    Jadwal Saya ({totalScheduledCount})
                  </h3>
                  {isViewingTodaySchedule && selectedDayItems.length > 0 && (
                    <span className="bg-emerald-50 text-[#0e4d35] border border-emerald-200/80 text-[10px] font-extrabold px-2.5 py-0.5 rounded-full">
                      ✓ {completedCountOnSelectedDay}/{selectedDayItems.length}{" "}
                      selesai hari ini
                    </span>
                  )}
                </div>
                <p className="text-xs text-stone-500 mt-0.5">
                  Pilih hari Senin – Minggu untuk melihat &amp; mengatur urutan
                  alat
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowScheduleModal(false)}
                className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 text-stone-600 font-bold text-xs flex items-center justify-center cursor-pointer shrink-0"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-7 gap-1.5">
              {DAYS_OF_WEEK.map((day) => {
                const count = (userSchedule[day] || []).length;
                const isSelected = selectedScheduleDay === day;
                const isSundayTab = day === "Minggu";
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => setSelectedScheduleDay(day)}
                    className={`py-2 px-2 rounded-xl text-center transition-all cursor-pointer border flex flex-col justify-center ${
                      isSelected
                        ? "bg-[#0e4d35] text-white border-[#0e4d35] shadow-2xs"
                        : "bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100"
                    }`}
                  >
                    <span className="text-[11px] font-bold block">{day}</span>
                    <span
                      className={`text-[10px] font-extrabold block ${
                        isSelected ? "text-emerald-200" : "text-stone-400"
                      }`}
                    >
                      {count} alat
                    </span>
                    {isSundayTab && (
                      <span
                        className={`text-[9px] font-bold block leading-tight mt-0.5 ${
                          isSelected ? "text-amber-200" : "text-amber-700"
                        }`}
                      >
                        Rumah / gym lain
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {selectedScheduleDay === "Minggu" && (
              <div className="bg-amber-50/90 border border-amber-200/80 rounded-2xl px-3.5 py-2.5 text-[11px] text-amber-900 font-medium leading-relaxed">
                <strong>Jadwal Hari Minggu:</strong> Gedung gym tutup. Sesi ini
                ditujukan untuk latihan mandiri di{" "}
                <strong>rumah atau gym lain</strong>.
              </div>
            )}

            {selectedDayItems.length === 0 ? (
              <div className="text-center py-8 space-y-2 bg-stone-50 rounded-2xl border border-stone-200/70 px-4">
                <p className="text-sm font-bold text-stone-700">
                  Belum ada jadwal di hari {selectedScheduleDay}
                </p>
                <p className="text-xs text-stone-400">
                  Klik tombol &quot;+ Jadwal&quot; pada alat di katalog atau
                  tambahkan lewat &quot;+ Latihan Lainnya&quot;.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {selectedDayItems.map((item, idx) => {
                  const isItemDoneToday =
                    isViewingTodaySchedule && isWorkoutCompletedToday(item);

                  return (
                    <div
                      key={item.id}
                      className={`p-3.5 rounded-2xl border flex items-center justify-between gap-2 transition-all ${
                        isItemDoneToday
                          ? "bg-emerald-50/80 border-emerald-300/80"
                          : "bg-stone-50 border-stone-200/80"
                      }`}
                    >
                      <div className="flex items-center space-x-3 min-w-0">
                        <span className="w-6 h-6 rounded-full bg-[#0e4d35] text-white font-bold text-xs flex items-center justify-center shrink-0">
                          {isItemDoneToday ? "✓" : idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <h4
                              className={`font-bold text-sm truncate ${
                                isItemDoneToday
                                  ? "text-[#0e4d35]"
                                  : "text-stone-900"
                              }`}
                            >
                              {item.title}
                            </h4>
                            {isItemDoneToday && (
                              <span className="bg-emerald-100 text-[#0e4d35] text-[10px] font-extrabold px-2 py-0.5 rounded-full shrink-0">
                                Selesai
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] text-stone-500 block truncate">
                            {item.category} • {item.sets}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center space-x-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            handleMoveSchedule(selectedScheduleDay, idx, -1)
                          }
                          disabled={idx === 0}
                          title="Geser ke atas"
                          className="w-7 h-7 rounded-lg bg-white border border-stone-200 text-stone-600 text-xs font-bold disabled:opacity-30 hover:bg-stone-100 cursor-pointer"
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleMoveSchedule(selectedScheduleDay, idx, 1)
                          }
                          disabled={idx === selectedDayItems.length - 1}
                          title="Geser ke bawah"
                          className="w-7 h-7 rounded-lg bg-white border border-stone-200 text-stone-600 text-xs font-bold disabled:opacity-30 hover:bg-stone-100 cursor-pointer"
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (!isVip) {
                              if (onRestrictedClick) onRestrictedClick();
                              return;
                            }
                            setShowScheduleModal(false);
                            handleStartWorkout(item, selectedScheduleDay);
                          }}
                          className={`text-xs font-bold px-3 py-1.5 rounded-xl cursor-pointer ml-1 transition-all ${
                            !isVip
                              ? "bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300/80"
                              : isItemDoneToday
                                ? "bg-white hover:bg-emerald-100 text-[#0e4d35] border border-emerald-300"
                                : "bg-[#0e4d35] hover:bg-[#093624] text-white"
                          }`}
                        >
                          {!isVip
                            ? "VIP"
                            : isItemDoneToday
                              ? "Ulangi"
                              : "Mulai"}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            toggleWorkoutOnDay(selectedScheduleDay, item)
                          }
                          title="Hapus dari hari ini"
                          className="text-red-500 hover:bg-red-50 p-1.5 rounded-xl text-xs font-bold cursor-pointer"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL RIWAYAT */}
      {showHistoryModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 border border-stone-200 shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div>
                <h3 className="text-xl font-serif font-bold text-stone-900">
                  Riwayat Latihan
                </h3>
                <p className="text-xs text-stone-500">
                  Catatan latihan yang telah kamu selesaikan
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowHistoryModal(false)}
                className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 text-stone-600 font-bold text-xs flex items-center justify-center cursor-pointer"
              >
                ✕
              </button>
            </div>

            {workoutHistory.length === 0 ? (
              <div className="text-center py-8 space-y-1">
                <p className="text-sm font-bold text-stone-700">
                  Belum ada riwayat sesi
                </p>
                <p className="text-xs text-stone-400">
                  Pilih salah satu alat dan klik &quot;Simpan &amp; Selesai
                  Latihan&quot;.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {workoutHistory.map((log) => (
                  <div
                    key={log.id}
                    className="p-4 rounded-2xl bg-stone-50 border border-stone-200/80 space-y-2"
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <span className="text-[10px] font-bold text-[#0e4d35] uppercase">
                          {log.category}
                        </span>
                        <h4 className="font-bold text-sm text-stone-900">
                          {log.title}
                        </h4>
                        <span className="text-[11px] text-stone-400">
                          {log.date}
                        </span>
                      </div>
                      <span className="bg-emerald-100 text-[#0e4d35] text-xs font-extrabold px-2.5 py-1 rounded-xl">
                        {log.isCardio
                          ? `${log.calories} kcal`
                          : log.sessionMode === "other"
                            ? log.rounds > 0
                              ? `${log.rounds} ronde`
                              : log.duration
                            : `${(log.totalVolume || 0).toLocaleString("id-ID")} kg`}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs text-stone-600 pt-1 border-t border-stone-200/60">
                      <span>Durasi: {log.duration}</span>
                      <span>
                        {log.isCardio
                          ? "Sesi Kardio"
                          : log.sessionMode === "other"
                            ? "Sesi Mandiri"
                            : `Set: ${log.setsCompleted}/${log.totalSets}`}
                      </span>
                    </div>
                    {log.note && (
                      <p className="text-[11px] italic text-stone-500">
                        Catatan: &quot;{log.note}&quot;
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
