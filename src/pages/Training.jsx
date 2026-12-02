import React, { useState, useEffect, useRef, useCallback } from "react";
import { supabase } from "../lib/supabaseClient";

const DAYS_OF_WEEK = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const SHORT_DAYS_MAP = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
const STREAK_SHORT_DAYS = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
const AUTO_COMPLETE_WORKOUT_THRESHOLD = 3;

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

const getLocalDateKey = (dateObj = new Date()) => {
  const year = dateObj.getFullYear();
  const month = String(dateObj.getMonth() + 1).padStart(2, "0");
  const day = String(dateObj.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const parseLocalDateStr = (dateStr) => {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d);
};

const getMondayWeekId = (date = new Date()) => {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = d.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diffToMonday);
  return getLocalDateKey(d);
};

const getDateStrForWeekDay = (dayKey, refDate = new Date()) => {
  const idx = STREAK_SHORT_DAYS.indexOf(dayKey);
  if (idx === -1) return getLocalDateKey(refDate);
  const monday = parseLocalDateStr(getMondayWeekId(refDate));
  monday.setDate(monday.getDate() + idx);
  return getLocalDateKey(monday);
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
  if (workout.id === 20 || workout.category === "Core") {
    return "Core & Perut";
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
  const dayIndex = new Date().getDay();
  if (dayIndex >= 1 && dayIndex <= 6) {
    return DAYS_OF_WEEK[dayIndex - 1];
  }
  return "Senin";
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
  userId = "",
  accountKey = "guest",
  onRestrictedClick,
  setActiveMenu,
}) {
  const todayShortKey = SHORT_DAYS_MAP[new Date().getDay()];
  const isRestDay = todayShortKey === "Min";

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

  // Kunci penyimpanan konsisten berdasarkan user ID aktif atau accountKey
  const storageKey = (
    authUserId ||
    userId ||
    accountKey ||
    "guest"
  ).toLowerCase();

  // Helper baca/tulis cache dengan sinkronisasi semua variasi kunci aktif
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

  // Status Selesaikan Latihan Hari Ini (terkunci per tanggal YYYY-MM-DD, terhubung ke Home & Attendance)
  const [isTodayCompleted, setIsTodayCompleted] = useState(() => {
    if (isRestDay) return false;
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
      ? history.filter((item) => item.isoDate === todayStr).length
      : 0;
    return (
      (Array.isArray(dates) && dates.includes(todayStr)) ||
      (Array.isArray(completed) && completed.includes(todayStr)) ||
      todayHistCount >= AUTO_COMPLETE_WORKOUT_THRESHOLD
    );
  });
  const [isUpdatingTodayStatus, setIsUpdatingTodayStatus] = useState(false);
  const [showCompleteTodayModal, setShowCompleteTodayModal] = useState(false);
  const [autoCompleteBanner, setAutoCompleteBanner] = useState("");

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

  // Tutup dropdown saat klik/tap di luar area masing-masing dropdown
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
  const [isSavingAndAdvancing, setIsSavingAndAdvancing] = useState(false);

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
  const hasRestoredSessionForKeyRef = useRef("");

  // State Riwayat & Jadwal Latihan
  const [workoutHistory, setWorkoutHistory] = useState([]);
  const [userSchedule, setUserSchedule] = useState(createEmptySchedule);

  const clearActiveSessionStorage = useCallback(() => {
    getKeyVariants().forEach((k) => {
      try {
        localStorage.removeItem(`gym_active_session_${k}`);
      } catch {
        // Abaikan
      }
    });
  }, [getKeyVariants]);

  // Simpan sesi latihan yang sedang berjalan ke localStorage agar tidak hilang saat pindah tab/aplikasi
  const persistActiveSessionDraft = useCallback(() => {
    if (!selectedWorkout) return;
    const todayStr = getLocalDateKey();
    const now = Date.now();

    const currentSessionSec =
      isSessionRunning && sessionStartedAtRef.current
        ? sessionBaseSecondsRef.current +
          Math.max(0, Math.floor((now - sessionStartedAtRef.current) / 1000))
        : sessionTime;

    const currentCardioSec =
      isCardioRunning && cardioStartedAtRef.current
        ? cardioBaseSecondsRef.current +
          Math.max(0, Math.floor((now - cardioStartedAtRef.current) / 1000))
        : cardioTime;

    const currentRestSec =
      isResting && restEndAtRef.current
        ? Math.max(0, Math.ceil((restEndAtRef.current - now) / 1000))
        : restTime;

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
    sessionTime,
    defaultRestTime,
    isResting,
    restTime,
    isCardioRunning,
    cardioTime,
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

  // Pulihkan sesi latihan aktif hari ini jika user berpindah browser/tab lalu kembali lagi
  const restoreActiveSessionForKey = useCallback(
    (keyToRead) => {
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
    [accountKey],
  );

  // Simpan otomatis draft sesi setiap ada perubahan state latihan aktif
  useEffect(() => {
    if (!selectedWorkout) return;
    persistActiveSessionDraft();
  }, [selectedWorkout, persistActiveSessionDraft]);

  // Simpan draft & sinkronkan tampilan waktu saat tab ditinggalkan / dibuka kembali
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

  const notifySyncEvents = () => {
    window.dispatchEvent(new Event("storage"));
    window.dispatchEvent(new Event("gym_home_sync"));
    window.dispatchEvent(new Event("gym_workout_completed"));
  };

  // Helper simpan perubahan Training ke Supabase
  const syncTrainingDataToCloud = useCallback(
    async (overrideFields = {}, targetUserId = authUserId || userId) => {
      if (!targetUserId) return;
      const activeKey = targetUserId.toLowerCase();
      try {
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
            overrideFields.favorites !== undefined
              ? overrideFields.favorites
              : latestFav,
          custom_workouts:
            overrideFields.custom_workouts !== undefined
              ? overrideFields.custom_workouts
              : latestCustom,
          user_schedule:
            overrideFields.user_schedule !== undefined
              ? overrideFields.user_schedule
              : latestSchedule,
          workout_history:
            overrideFields.workout_history !== undefined
              ? overrideFields.workout_history
              : latestHistory,
          week_streak:
            overrideFields.week_streak !== undefined
              ? overrideFields.week_streak
              : latestStreak,
          updated_at: new Date().toISOString(),
        };

        const { error } = await supabase
          .from("user_training_data")
          .upsert(payload, { onConflict: "user_id" });

        if (error) {
          console.error(
            "Gagal sinkronisasi data Training ke Supabase:",
            error.message,
          );
        }
      } catch (err) {
        console.error("Gagal sinkronisasi data Training ke Supabase:", err);
      }
    },
    [authUserId, userId],
  );

  // Perbarui jam keluar (checked_out_at) dan status auto check-out setelah >= 3 alat
  const updateAttendanceCheckoutAfterWorkout = useCallback(
    async (uid, todayStr, nowIso) => {
      if (!uid) return;
      const uidKey = uid.toLowerCase();

      await supabase
        .from("gym_attendance_logs")
        .update({
          status: "checked_out",
          checked_out_at: nowIso,
          exit_reason: "workout_completed",
        })
        .eq("user_id", uid)
        .eq("check_in_date", todayStr)
        .eq("status", "inside");

      await supabase
        .from("gym_attendance_logs")
        .update({
          checked_out_at: nowIso,
        })
        .eq("user_id", uid)
        .eq("check_in_date", todayStr)
        .eq("status", "checked_out")
        .eq("exit_reason", "workout_completed");

      getKeyVariants(uid).forEach((k) => {
        const attStorageKey = `gym_attendance_${k}`;
        const cachedAttendance = safeParseJson(
          localStorage.getItem(attStorageKey),
          [],
        );
        if (Array.isArray(cachedAttendance) && cachedAttendance.length > 0) {
          const updatedAtt = cachedAttendance.map((log) =>
            log.date === todayStr
              ? { ...log, status: "checked_out", checkedOutAt: nowIso }
              : log,
          );
          localStorage.setItem(attStorageKey, JSON.stringify(updatedAtt));
        }
      });

      localStorage.setItem(`gym_last_activity_${uidKey}`, String(Date.now()));
    },
    [getKeyVariants],
  );

  // Alur Terpadu Selesai Latihan Hari Ini -> Kunci YYYY-MM-DD, Progres, Home.jsx, & Auto Check-Out Attendance.jsx
  const completeTodayWorkoutWorkflow = useCallback(
    async (shouldComplete, options = {}) => {
      const now = new Date();
      const todayStr = getLocalDateKey(now);
      const currentWeekId = getMondayWeekId(now);

      const {
        data: { user },
      } = await supabase.auth.getUser();
      const activeUid = user?.id || authUserId || userId;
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
        updatedDates = Array.from(new Set([...updatedDates, todayStr])).sort();
        updatedCompletedDates = Array.from(
          new Set([...updatedCompletedDates, todayStr]),
        ).sort();
      } else {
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

      setIsTodayCompleted(isRestDay ? false : shouldComplete);

      if (activeUid) {
        const uidKey = activeUid.toLowerCase();

        const { data: existingHome } = await supabase
          .from("user_home_states")
          .select("*")
          .eq("user_id", activeUid)
          .maybeSingle();

        const cloudDates = Array.isArray(existingHome?.workout_dates)
          ? existingHome.workout_dates
          : [];
        const mergedCloudDates = shouldComplete
          ? Array.from(new Set([...cloudDates, ...updatedDates])).sort()
          : cloudDates.filter((d) => d !== todayStr);

        const finalWeekStreak = deriveWeekStreakFromDates(
          mergedCloudDates,
          now,
        );

        writeSharedLocalJson("gym_workout_dates", mergedCloudDates, activeUid);
        writeSharedLocalJson(
          "gym_completed_dates",
          mergedCloudDates,
          activeUid,
        );
        writeSharedLocalJson("gym_week_streak", finalWeekStreak, activeUid);

        await supabase.from("user_home_states").upsert(
          {
            user_id: activeUid,
            water_intake:
              typeof existingHome?.water_intake === "number"
                ? existingHome.water_intake
                : 0,
            target_water:
              typeof existingHome?.target_water === "number"
                ? existingHome.target_water
                : 2500,
            week_streak: finalWeekStreak,
            week_streak_id: currentWeekId,
            workout_dates: mergedCloudDates,
            user_schedule:
              existingHome?.user_schedule &&
              typeof existingHome.user_schedule === "object"
                ? existingHome.user_schedule
                : userSchedule,
            is_vip: Boolean(isVip),
            vip_streak:
              typeof existingHome?.vip_streak === "number"
                ? existingHome.vip_streak
                : 0,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id" },
        );

        const progressStorageKey = `gym_progress_logs_${uidKey}`;
        const existingProgressLocal = safeParseJson(
          localStorage.getItem(progressStorageKey),
          [],
        );

        if (shouldComplete) {
          if (options.fromDailyButton) {
            const { data: existingTodayLogs } = await supabase
              .from("workout_progress_logs")
              .select("id")
              .eq("user_id", activeUid)
              .eq("workout_date", todayStr)
              .limit(1);

            if (!existingTodayLogs || existingTodayLogs.length === 0) {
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

              await supabase.from("workout_progress_logs").insert({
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

          await supabase
            .from("workout_progress_logs")
            .delete()
            .eq("user_id", activeUid)
            .eq("workout_date", todayStr)
            .eq("exercise", "Sesi Latihan Harian Selesai");
        }

        await syncTrainingDataToCloud(
          { week_streak: finalWeekStreak },
          activeUid,
        );
      } else {
        await syncTrainingDataToCloud({ week_streak: updatedWeekStreak });
      }

      notifySyncEvents();
    },
    [
      authUserId,
      userId,
      accountKey,
      isRestDay,
      isVip,
      userSchedule,
      writeSharedLocalJson,
      getKeyVariants,
      updateAttendanceCheckoutAfterWorkout,
      syncTrainingDataToCloud,
    ],
  );

  // Muat data lokal untuk kunci tertentu (status selesai terkunci per tanggal YYYY-MM-DD)
  const applyLocalTrainingCache = useCallback(
    (keyToRead) => {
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

      const todayCountInHistory = Array.isArray(history)
        ? history.filter((item) => item.isoDate === todayStr).length
        : 0;

      const isLockedDoneToday =
        !isRestDay &&
        ((Array.isArray(workoutDates) && workoutDates.includes(todayStr)) ||
          (Array.isArray(completedDates) &&
            completedDates.includes(todayStr)) ||
          todayCountInHistory >= AUTO_COMPLETE_WORKOUT_THRESHOLD ||
          Boolean(streak[todayShortKey]));

      setFavorites(fav && typeof fav === "object" ? fav : {});
      setCustomWorkouts(Array.isArray(custom) ? custom : []);
      setUserSchedule(schedule);
      setWorkoutHistory(Array.isArray(history) ? history : []);
      setIsTodayCompleted(isLockedDoneToday);

      return { fav, custom, schedule, history, streak };
    },
    [isRestDay, todayShortKey],
  );

  // Reset state UI hanya saat benar-benar logout atau berganti akun berbeda
  const resetTransientUiState = useCallback(() => {
    setShowCompleteTodayModal(false);
    setSelectedWorkout(null);
    setIsPlayingVideo(false);
    setVideoError(false);
    setScheduleTargetWorkout(null);
    setActiveScheduleDay(null);
    setTimerWarning("");
    setIsSessionRunning(false);
    setIsCardioRunning(false);
    setIsResting(false);
    sessionBaseSecondsRef.current = 0;
    sessionStartedAtRef.current = null;
    cardioBaseSecondsRef.current = 0;
    cardioStartedAtRef.current = null;
    restEndAtRef.current = null;
    hasRestoredSessionForKeyRef.current = "";
  }, []);

  // Pantau user Supabase yang aktif & muat data Training lintas device/browser
  useEffect(() => {
    let isMounted = true;

    const loadTrainingForUser = async (uid) => {
      if (!isMounted) return;

      if (!uid) {
        setAuthUserId(null);
        activeAuthUidRef.current = null;
        const guestKey = (accountKey || "guest").toLowerCase();
        applyLocalTrainingCache(guestKey);
        restoreActiveSessionForKey(guestKey);
        return;
      }

      const uidKey = uid.toLowerCase();
      const todayStr = getLocalDateKey();
      setAuthUserId(uid);
      activeAuthUidRef.current = uid;

      const localCache = applyLocalTrainingCache(uidKey);
      restoreActiveSessionForKey(uidKey);

      setIsSyncingCloud(true);
      try {
        const [trainingRes, homeRes, todayProgressRes] = await Promise.all([
          supabase
            .from("user_training_data")
            .select("*")
            .eq("user_id", uid)
            .maybeSingle(),
          supabase
            .from("user_home_states")
            .select("workout_dates, week_streak")
            .eq("user_id", uid)
            .maybeSingle(),
          supabase
            .from("workout_progress_logs")
            .select("id, exercise")
            .eq("user_id", uid)
            .eq("workout_date", todayStr),
        ]);

        if (!isMounted) return;

        const data = trainingRes.data;
        const homeData = homeRes.data;
        const todayProgressRows = Array.isArray(todayProgressRes.data)
          ? todayProgressRes.data
          : [];
        const cloudTodayProgressCount = todayProgressRows.length;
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
        const hasSameDayTrainingStreak =
          Boolean(data?.week_streak?.[todayShortKey]) &&
          Boolean(data?.updated_at) &&
          getLocalDateKey(new Date(data.updated_at)) === todayStr;

        if (data) {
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
            (item) => item.isoDate === todayStr,
          ).length;

          const isDoneToday =
            !isRestDay &&
            (cloudWorkoutDates.includes(todayStr) ||
              localCompletedDates.includes(todayStr) ||
              localWorkoutDates.includes(todayStr) ||
              hasManualSummaryLogToday ||
              hasSameDayTrainingStreak ||
              cloudTodayProgressCount >= AUTO_COMPLETE_WORKOUT_THRESHOLD ||
              historyTodayCount >= AUTO_COMPLETE_WORKOUT_THRESHOLD);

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

          writeSharedLocalJson("gym_favorites", finalFav, uid);
          writeSharedLocalJson("gym_custom_workouts", finalCustom, uid);
          writeSharedLocalJson("gym_user_schedule", finalSchedule, uid);
          writeSharedLocalJson("gym_workout_history", finalHistory, uid);
          writeSharedLocalJson("gym_workout_dates", mergedDates, uid);
          writeSharedLocalJson("gym_completed_dates", mergedDates, uid);
          writeSharedLocalJson("gym_week_streak", finalStreak, uid);

          if (isDoneToday && !cloudWorkoutDates.includes(todayStr)) {
            await completeTodayWorkoutWorkflow(true, {
              fromDailyButton: false,
            });
          } else {
            notifySyncEvents();
          }
        } else {
          const isDoneToday =
            !isRestDay &&
            (cloudWorkoutDates.includes(todayStr) ||
              localCompletedDates.includes(todayStr) ||
              localWorkoutDates.includes(todayStr) ||
              hasManualSummaryLogToday ||
              cloudTodayProgressCount >= AUTO_COMPLETE_WORKOUT_THRESHOLD);
          setIsTodayCompleted(isDoneToday);

          await supabase.from("user_training_data").upsert(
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

          if (isDoneToday && !cloudWorkoutDates.includes(todayStr)) {
            await completeTodayWorkoutWorkflow(true, {
              fromDailyButton: false,
            });
          }
        }
      } catch (err) {
        console.error("Gagal memuat sinkronisasi Training:", err);
      } finally {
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
        resetTransientUiState();
        setAuthUserId(null);
        setFavorites({});
        setCustomWorkouts([]);
        setUserSchedule(createEmptySchedule());
        setWorkoutHistory([]);
        setIsTodayCompleted(false);
        return;
      }

      // Jangan menutup menu latihan yang sedang berjalan jika user hanya berpindah tab/aplikasi lalu kembali lagi
      if (activeAuthUidRef.current === session.user.id) {
        return;
      }

      resetTransientUiState();
      loadTrainingForUser(session.user.id);
    });

    return () => {
      isMounted = false;
      subscription?.unsubscribe();
    };
  }, [
    userId,
    accountKey,
    todayShortKey,
    isRestDay,
    applyLocalTrainingCache,
    restoreActiveSessionForKey,
    resetTransientUiState,
    writeSharedLocalJson,
    completeTodayWorkoutWorkflow,
  ]);

  // Dengarkan perubahan storage/fokus agar status selesai hari ini tetap terkunci per YYYY-MM-DD
  useEffect(() => {
    const syncTodayStatus = () => {
      if (isRestDay) {
        setIsTodayCompleted(false);
        return;
      }
      const todayStr = getLocalDateKey();
      const keys = getKeyVariants();
      const isDone = keys.some((k) => {
        const workoutDates = safeParseJson(
          localStorage.getItem(`gym_workout_dates_${k}`),
          [],
        );
        const completedDates = safeParseJson(
          localStorage.getItem(`gym_completed_dates_${k}`),
          [],
        );
        const streak = safeParseJson(
          localStorage.getItem(`gym_week_streak_${k}`),
          {},
        );
        const history = safeParseJson(
          localStorage.getItem(`gym_workout_history_${k}`),
          [],
        );
        const todayHistCount = Array.isArray(history)
          ? history.filter((item) => item.isoDate === todayStr).length
          : 0;

        return (
          (Array.isArray(workoutDates) && workoutDates.includes(todayStr)) ||
          (Array.isArray(completedDates) &&
            completedDates.includes(todayStr)) ||
          todayHistCount >= AUTO_COMPLETE_WORKOUT_THRESHOLD ||
          Boolean(streak[todayShortKey])
        );
      });
      setIsTodayCompleted(isDone);
    };
    window.addEventListener("storage", syncTodayStatus);
    window.addEventListener("gym_home_sync", syncTodayStatus);
    window.addEventListener("focus", syncTodayStatus);
    return () => {
      window.removeEventListener("storage", syncTodayStatus);
      window.removeEventListener("gym_home_sync", syncTodayStatus);
      window.removeEventListener("focus", syncTodayStatus);
    };
  }, [getKeyVariants, todayShortKey, isRestDay]);

  // Otomatis aktifkan tanda selesai begitu riwayat hari ini mencapai >= 3 gerakan
  useEffect(() => {
    if (isRestDay) return;

    const todayStr = getLocalDateKey();
    const todayCount = Array.isArray(workoutHistory)
      ? workoutHistory.filter((item) => item.isoDate === todayStr).length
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
    isRestDay,
    isTodayCompleted,
    completeTodayWorkoutWorkflow,
  ]);

  const handleConfirmToggleCompleteToday = async () => {
    if (isRestDay || isUpdatingTodayStatus) return;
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

  const getWorkoutMode = (workout) => {
    if (!workout) return "non_cardio";
    if (workout.sessionType) return workout.sessionType;
    if (workout.id === 1 || workout.id === 2 || workout.id === 20) {
      return "cardio";
    }
    return "non_cardio";
  };

  const playBeepSound = () => {
    try {
      const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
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

  // Stopwatch Latihan Non-Kardio & Mode Lainnya (berbasis timestamp riil agar tetap jalan saat pindah tab)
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

  // Stopwatch Latihan Kardio (berbasis timestamp riil agar tetap jalan saat pindah tab)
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

  // Timer Istirahat Hitung Mundur (berbasis timestamp riil & langsung update saat preset 1m/90d/2m/3m diklik)
  useEffect(() => {
    let timer;
    if (selectedWorkout && isResting && restTime > 0) {
      if (!restEndAtRef.current) {
        restEndAtRef.current = Date.now() + restTime * 1000;
      }
      timer = setInterval(() => {
        const remaining = Math.max(
          0,
          Math.ceil((restEndAtRef.current - Date.now()) / 1000),
        );
        setRestTime(remaining);
        if (remaining === 0) {
          restEndAtRef.current = null;
          setIsResting(false);
          playBeepSound();
        }
      }, 250);
    } else if (restTime === 0 && isResting) {
      restEndAtRef.current = null;
      setIsResting(false);
      playBeepSound();
    }
    return () => clearInterval(timer);
  }, [selectedWorkout, isResting, restTime]);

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

  const calculateCalories = () => {
    if (!selectedWorkout) return 0;
    const minutes = cardioTime / 60;
    const userWeightKg = 60;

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

  // Set hanya bisa diselesaikan ketika waktu sesi sedang aktif berjalan
  const canCompleteSet = isSessionRunning;

  // Verifikasi apakah user sudah melakukan Check-In hari ini sebelum memulai alat latihan
  const verifyCheckedInToday = useCallback(async () => {
    const todayStr = getLocalDateKey();

    for (const k of getKeyVariants()) {
      const cachedAtt = safeParseJson(
        localStorage.getItem(`gym_attendance_${k}`),
        [],
      );
      if (
        Array.isArray(cachedAtt) &&
        cachedAtt.some((item) => item.date === todayStr)
      ) {
        return true;
      }
    }

    const activeUid = authUserId || userId;
    if (activeUid) {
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
    }

    return false;
  }, [getKeyVariants, authUserId, userId]);

  const handleStartWorkout = async (workout, fromScheduleDay = null) => {
    if (!workout || startingWorkoutId === workout.id) return;
    setStartingWorkoutId(workout.id);

    try {
      const hasCheckedIn = await verifyCheckedInToday();
      if (!hasCheckedIn) {
        sessionStorage.setItem(
          "gym_checkin_required_notice",
          "Kamu wajib melakukan Check-In QR atau Kode Harian di lokasi gym terlebih dahulu sebelum memulai latihan.",
        );
        if (setActiveMenu) {
          setActiveMenu("Attendance");
        }
        return;
      }

      // Perbarui penanda aktivitas agar batas diam 2 jam tidak memutus sesi aktif
      getKeyVariants().forEach((k) => {
        localStorage.setItem(`gym_last_activity_${k}`, String(Date.now()));
      });

      setSelectedWorkout(workout);
      setActiveScheduleDay(fromScheduleDay);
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

  // BUKA MODAL TAMBAH LATIHAN LAINNYA DENGAN TARGET OTOT TERISI OTOMATIS
  const openCustomExerciseModal = () => {
    setCustomSessionType("non_cardio");
    setCustomCategory("Chest");
    setCustomTitle("");
    setCustomTarget(getDefaultTargetByCategory("Chest"));
    setIsManualExerciseInput(false);
    setIsCategoryDropdownOpen(false);
    setIsExerciseDropdownOpen(false);
    setAddToScheduleDirect(false);
    setCustomScheduleDays([selectedScheduleDay]);
    setShowCustomModal(true);
  };

  const toggleCustomScheduleDay = (day) => {
    setCustomScheduleDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day],
    );
  };

  // SIMPAN LATIHAN LAINNYA + SINKRON KE SUPABASE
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
      level: "Semua Level",
      isPremium: false,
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
        const exists = currentDayList.some((item) => item.id === newWorkout.id);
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

    syncTrainingDataToCloud({
      custom_workouts: updatedCustom,
      user_schedule: nextScheduleForCloud,
    });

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

  // HAPUS LATIHAN LAINNYA (CUSTOM) + SINKRON KE SUPABASE
  const handleDeleteCustomWorkout = (workoutId) => {
    if (!confirm("Hapus latihan kustom ini dari daftar?")) return;

    const updatedCustom = customWorkouts.filter((w) => w.id !== workoutId);
    setCustomWorkouts(updatedCustom);
    writeSharedLocalJson("gym_custom_workouts", updatedCustom);

    const updatedSchedule = createEmptySchedule();
    DAYS_OF_WEEK.forEach((day) => {
      updatedSchedule[day] = (userSchedule[day] || []).filter(
        (item) => item.id !== workoutId,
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
    setSessionTime(0);
    setIsSessionRunning(false);
    setTimerWarning("");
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
      setCardioTime(elapsed);
      setLockedCalories(calculateCalories());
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
    setCardioTime(0);
    setIsCardioRunning(false);
    setLockedCalories(null);
  };

  // Kontrol terpadu Timer Istirahat Antar Set (1m, 90d, 2m, 3m, +30d, Jeda/Mulai, Reset)
  const handleSelectRestPreset = (sec) => {
    setDefaultRestTime(sec);
    setRestTime(sec);
    if (isResting) {
      restEndAtRef.current = Date.now() + sec * 1000;
    } else {
      restEndAtRef.current = null;
    }
  };

  const handleAddRest30Seconds = () => {
    const nextSec = restTime + 30;
    setRestTime(nextSec);
    restEndAtRef.current = Date.now() + nextSec * 1000;
    setIsResting(true);
  };

  const handleToggleRestTimer = () => {
    if (isResting) {
      const rem = restEndAtRef.current
        ? Math.max(0, Math.ceil((restEndAtRef.current - Date.now()) / 1000))
        : restTime;
      restEndAtRef.current = null;
      setRestTime(rem);
      setIsResting(false);
    } else {
      const startSec = restTime > 0 ? restTime : defaultRestTime;
      setRestTime(startSec);
      restEndAtRef.current = Date.now() + startSec * 1000;
      setIsResting(true);
    }
  };

  const handleResetRestTimer = () => {
    restEndAtRef.current = null;
    setIsResting(false);
    setRestTime(defaultRestTime);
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

  // WAJIB WAKTU SEDANG BERJALAN SEBELUM CENTANG SET SELESAI
  const handleToggleSet = (index) => {
    const updated = [...setsData];
    const isNowCompleted = !updated[index].completed;

    if (isNowCompleted && !isSessionRunning) {
      setTimerWarning(
        sessionTime > 0
          ? "Waktu sesi sedang dijeda. Klik Mulai terlebih dahulu untuk melanjutkan dan menyelesaikan set."
          : "Mulai waktu sesi latihan terlebih dahulu sebelum menyelesaikan set.",
      );
      return;
    }

    setTimerWarning("");
    updated[index].completed = isNowCompleted;
    setSetsData(updated);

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
        reps: lastSet.reps,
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

  // WAJIB WAKTU SEDANG BERJALAN SEBELUM MENYELESAIKAN SET AKTIF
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
      const updated = [...setsData];
      updated[firstUncompletedIndex].completed = true;
      setSetsData(updated);

      restEndAtRef.current = Date.now() + defaultRestTime * 1000;
      setRestTime(defaultRestTime);
      setIsResting(true);
    }
  };

  const toggleWorkoutOnDay = (day, workout) => {
    setUserSchedule((prev) => {
      const currentDayList = prev[day] || [];
      const exists = currentDayList.some((item) => item.id === workout.id);
      const updatedDayList = exists
        ? currentDayList.filter((item) => item.id !== workout.id)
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
    return DAYS_OF_WEEK.filter((day) =>
      (userSchedule[day] || []).some((item) => item.id === workoutId),
    );
  };

  const totalScheduledCount = DAYS_OF_WEEK.reduce(
    (sum, day) => sum + (userSchedule[day]?.length || 0),
    0,
  );

  const getNextScheduledWorkout = () => {
    let targetDay = activeScheduleDay;

    if (!targetDay) {
      if (
        (userSchedule[selectedScheduleDay] || []).some(
          (item) => item.id === selectedWorkout?.id,
        )
      ) {
        targetDay = selectedScheduleDay;
      } else {
        const matchedDay = DAYS_OF_WEEK.find((day) =>
          (userSchedule[day] || []).some(
            (item) => item.id === selectedWorkout?.id,
          ),
        );
        targetDay = matchedDay || selectedScheduleDay;
      }
    }

    const dayList = userSchedule[targetDay] || [];
    if (dayList.length === 0) return null;

    const currentIndex = dayList.findIndex(
      (item) => item.id === selectedWorkout?.id,
    );
    if (currentIndex !== -1 && currentIndex + 1 < dayList.length) {
      return { day: targetDay, workout: dayList[currentIndex + 1] };
    }
    return { day: targetDay, workout: dayList[0] };
  };

  // INTI PENYIMPANAN SESI ALAT + AUTO SELESAI SETELAH 3 LATIHAN & PEMBARUAN DURASI KE-4, KE-5, KE-6
  const persistCurrentSession = async () => {
    if (!selectedWorkout) return;

    const mode = getWorkoutMode(selectedWorkout);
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
        lockedCalories !== null ? lockedCalories : calculateCalories();
      durationMinutes = Math.max(1, Math.round(finalCardioSec / 60));

      recordData = {
        id: Date.now(),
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
        note: workoutNote || "Sesi kardio selesai.",
      };
    } else if (mode === "other") {
      const totalRounds = otherRounds > 0 ? otherRounds : 1;
      durationMinutes = Math.max(1, Math.round(finalSessionSec / 60));
      progressSets = totalRounds;
      progressReps = 1;

      recordData = {
        id: Date.now(),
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
      const completedSets = setsData.filter((s) => s.completed);
      const activePool = completedSets.length > 0 ? completedSets : setsData;

      const totalVolume = activePool.reduce(
        (sum, s) => sum + (Number(s.weight) || 0) * (Number(s.reps) || 0),
        0,
      );

      const topSet = activePool.reduce(
        (best, curr) =>
          curr.weight > best.weight ||
          (curr.weight === best.weight && curr.reps > best.reps)
            ? curr
            : best,
        activePool[0] || { weight: 40, reps: 12 },
      );

      durationMinutes = Math.max(1, Math.round(finalSessionSec / 60));
      progressWeight = Number(topSet.weight) || 0;
      progressSets = activePool.length;
      progressReps = Number(topSet.reps) || 1;
      progressVolume = totalVolume;

      recordData = {
        id: Date.now(),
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
        totalSets: setsData.length,
        note: workoutNote || "Tidak ada catatan.",
      };
    }

    const {
      data: { user },
    } = await supabase.auth.getUser();
    const activeUid = user?.id || authUserId || userId;
    const activeKey = (activeUid || storageKey).toLowerCase();

    // 1. Gabungkan riwayat terbaru dari localStorage & state agar tidak ada data tertinggal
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
    ];

    setWorkoutHistory(updatedHistory);
    writeSharedLocalJson("gym_workout_history", updatedHistory, activeUid);
    await syncTrainingDataToCloud(
      { workout_history: updatedHistory },
      activeUid,
    );

    // 2. Simpan otomatis ke Progres & Statistik (localStorage + Supabase workout_progress_logs)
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
        const existingProgress = safeParseJson(
          localStorage.getItem(progressStorageKey),
          [],
        );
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
        await supabase.from("workout_progress_logs").insert({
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

        const { count } = await supabase
          .from("workout_progress_logs")
          .select("id", { count: "exact", head: true })
          .eq("user_id", activeUid)
          .eq("workout_date", isoDate);

        cloudTodayWorkoutCount = count || 0;
      }
    } catch (err) {
      console.error("Gagal sinkronisasi progres ke Supabase:", err);
    }

    // 3. Otomatis tandai latihan hari ini selesai pada alat ke-3 dan perbarui durasi pada alat ke-4, ke-5, ke-6
    const localTodayWorkoutCount = updatedHistory.filter(
      (item) => item.isoDate === isoDate,
    ).length;
    const totalTodayWorkouts = Math.max(
      localTodayWorkoutCount,
      cloudTodayWorkoutCount,
    );

    if (!isRestDay && totalTodayWorkouts >= AUTO_COMPLETE_WORKOUT_THRESHOLD) {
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

      await completeTodayWorkoutWorkflow(true, { fromDailyButton: false });
      notifySyncEvents();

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
  };

  // SIMPAN & SELESAI LATIHAN (MENYIMPAN LATIHAN YANG DILAKUKAN & KEMBALI KE KATALOG)
  const handleSaveSession = async () => {
    await persistCurrentSession();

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
  };

  // SIMPAN LATIHAN SAAT INI LALU LANJUT KE GERAKAN BERIKUTNYA
  const handleSaveAndNextWorkout = async (nextItem) => {
    if (!nextItem || isSavingAndAdvancing) return;
    setIsSavingAndAdvancing(true);
    try {
      await persistCurrentSession();
      clearActiveSessionStorage();
      await handleStartWorkout(nextItem.workout, nextItem.day);
    } finally {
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
      level: "Pemula",
      isPremium: false,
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
      level: "Pemula",
      isPremium: false,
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
      level: "Menengah",
      isPremium: false,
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
      level: "Menengah",
      isPremium: false,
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
      level: "Pemula",
      isPremium: false,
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
      level: "Menengah",
      isPremium: false,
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
      level: "Pemula",
      isPremium: false,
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
      level: "Pemula",
      isPremium: false,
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
      level: "Menengah",
      isPremium: false,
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
      level: "Menengah",
      isPremium: false,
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
      level: "Pemula",
      isPremium: false,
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
      level: "Mahir",
      isPremium: false,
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
      level: "Menengah",
      isPremium: false,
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
      level: "Mahir",
      isPremium: true,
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
      level: "Menengah",
      isPremium: false,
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
      level: "Pemula",
      isPremium: false,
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
      level: "Pemula",
      isPremium: false,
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
      level: "Pemula",
      isPremium: false,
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
      level: "Mahir",
      isPremium: true,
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
      level: "Pemula",
      isPremium: false,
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
      .reduce((sum, s) => sum + s.weight * s.reps, 0);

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

    const renderNextWorkoutFooter = () => (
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
              disabled={isSavingAndAdvancing}
              onClick={() => handleSaveAndNextWorkout(nextScheduled)}
              className="bg-[#112217] hover:bg-black disabled:opacity-60 text-white text-xs font-bold px-4 py-2.5 rounded-xl transition-all cursor-pointer shrink-0"
            >
              {isSavingAndAdvancing ? "Menyimpan..." : "Gerakan berikutnya ➔"}
            </button>
          </>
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

    return (
      <div className="space-y-6 font-sans text-stone-900 pb-12 max-w-7xl mx-auto">
        <div className="space-y-2">
          <button
            onClick={() => {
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
            <span className="bg-[#E6F0EC] text-[#0e4d35] text-xs font-bold px-3 py-1 rounded-full">
              {selectedWorkout.isCustom
                ? `Mode: ${selectedWorkout.sessionBadge || "Kustom"}`
                : selectedWorkout.level}
            </span>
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

                  {/* FASE 1: PEMANASAN */}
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

                  {/* FASE 2: INTI */}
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

                  {/* FASE 3: PENDINGINAN */}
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

                {/* PARAMETER PER ALAT */}
                {selectedWorkout.id === 1 && (
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div className="bg-stone-50/80 border border-stone-200/80 rounded-2xl p-3 space-y-2">
                      <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                        KECEPATAN (KM/JAM)
                      </span>
                      <div className="flex items-center justify-between">
                        <button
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
                  onClick={handleSaveSession}
                  className="w-full py-3.5 rounded-2xl font-bold text-xs bg-[#0e4d35] hover:bg-[#093624] text-white transition-all shadow-sm cursor-pointer"
                >
                  Simpan &amp; Selesai Latihan
                </button>

                {renderNextWorkoutFooter()}
              </div>
            ) : isOtherMode ? (
              /* MODE LAINNYA (FLEKSIBEL / MANDIRI) */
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
                  onClick={handleSaveSession}
                  className="w-full py-3.5 rounded-2xl font-bold text-xs bg-[#0e4d35] hover:bg-[#093624] text-white transition-all shadow-sm cursor-pointer"
                >
                  Simpan &amp; Selesai Latihan
                </button>

                {renderNextWorkoutFooter()}
              </div>
            ) : (
              /* MODE NON-KARDIO (SET, BEBAN & REPS + STOPWATCH SESI + TIMER ISTIRAHAT) */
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

                {/* WAKTU SESI NON-KARDIO */}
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

                {/* PESAN PERINGATAN JIKA USER MENCOBA CENTANG SET SAAT WAKTU BELUM MULAI / DIJEDA */}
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
                      onClick={handleRemoveSet}
                      disabled={setsData.length <= 1}
                      className="text-stone-400 hover:text-stone-700 font-bold disabled:opacity-30 cursor-pointer"
                    >
                      - Set
                    </button>
                    <button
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
                            onClick={() => {
                              const u = [...setsData];
                              u[index].weight = Math.max(
                                0,
                                u[index].weight - 5,
                              );
                              setSetsData(u);
                            }}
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
                              const u = [...setsData];
                              const rawVal = e.target.value;
                              u[index].weight =
                                rawVal === "" ? 0 : Math.max(0, Number(rawVal));
                              setSetsData(u);
                            }}
                            className="w-12 text-center text-xs font-extrabold text-stone-900 bg-white border border-stone-200 rounded-lg py-1 focus:outline-none focus:border-[#0e4d35] [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                          />
                          <button
                            onClick={() => {
                              const u = [...setsData];
                              u[index].weight += 5;
                              setSetsData(u);
                            }}
                            className="w-6 h-6 rounded-lg bg-white border border-stone-200 text-stone-600 font-bold text-xs hover:bg-stone-100 cursor-pointer"
                          >
                            +
                          </button>
                        </div>

                        <div className="col-span-4 flex items-center justify-center space-x-1">
                          <button
                            onClick={() => {
                              const u = [...setsData];
                              u[index].reps = Math.max(1, u[index].reps - 1);
                              setSetsData(u);
                            }}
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
                              const u = [...setsData];
                              const rawVal = e.target.value;
                              u[index].reps =
                                rawVal === ""
                                  ? 1
                                  : Math.max(1, Math.floor(Number(rawVal)));
                              setSetsData(u);
                            }}
                            className="w-10 text-center text-xs font-extrabold text-stone-900 bg-white border border-stone-200 rounded-lg py-1 focus:outline-none focus:border-[#0e4d35] [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                          />
                          <button
                            onClick={() => {
                              const u = [...setsData];
                              u[index].reps += 1;
                              setSetsData(u);
                            }}
                            className="w-6 h-6 rounded-lg bg-white border border-stone-200 text-stone-600 font-bold text-xs hover:bg-stone-100 cursor-pointer"
                          >
                            +
                          </button>
                        </div>

                        <div className="col-span-2 flex justify-end">
                          <button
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

                {/* TIMER ISTIRAHAT */}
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
                            : "Otomatis saat set selesai"}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center space-x-1">
                      <button
                        type="button"
                        onClick={handleAddRest30Seconds}
                        className="px-2 py-1.5 rounded-lg bg-white border border-stone-200 text-[10px] font-bold text-stone-700 hover:bg-stone-50 cursor-pointer"
                      >
                        +30d
                      </button>
                      <button
                        type="button"
                        onClick={handleToggleRestTimer}
                        className="px-2.5 py-1.5 rounded-lg bg-[#0e4d35] text-white text-[10px] font-bold hover:bg-[#093624] cursor-pointer"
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
                    onClick={handleSaveSession}
                    className="w-full py-3 rounded-2xl font-bold text-xs bg-white hover:bg-emerald-50 text-[#0e4d35] border-2 border-[#0e4d35] transition-all cursor-pointer"
                  >
                    Simpan &amp; Selesai Latihan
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
      {/* NOTIFIKASI AUTO SELESAI SETELAH 3 LATIHAN & PEMBARUAN DURASI */}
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

      {/* HEADER UTAMA + TOMBOL JADWAL SAYA & RIWAYAT */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center space-x-2">
            <span className="text-[10px] font-black text-emerald-700 uppercase tracking-widest">
              KATALOG LATIHAN
            </span>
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
            Semua panduan alat dan latihan tersedia gratis untuk mendukung
            progres kebugaranmu.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start md:self-auto">
          {/* TOMBOL SELESAIKAN LATIHAN HARI INI (TERKUNCI PER TANGGAL YYYY-MM-DD) */}
          <button
            type="button"
            disabled={isRestDay || isUpdatingTodayStatus}
            onClick={() => !isRestDay && setShowCompleteTodayModal(true)}
            className={`px-4 py-2.5 rounded-2xl text-xs font-bold transition-all flex items-center space-x-2 border ${
              isRestDay
                ? "bg-stone-100 text-stone-400 border-stone-200 cursor-not-allowed"
                : isTodayCompleted
                  ? "bg-emerald-50 text-[#0e4d35] border-emerald-300 hover:bg-emerald-100 cursor-pointer shadow-2xs"
                  : "bg-[#0e4d35] hover:bg-[#093624] text-white border-[#0e4d35] cursor-pointer shadow-xs"
            }`}
          >
            <span>
              {isRestDay
                ? "Hari Istirahat (Minggu)"
                : isTodayCompleted
                  ? "✓ Latihan Hari Ini Selesai"
                  : "Selesaikan Latihan Hari Ini"}
            </span>
          </button>

          <button
            onClick={() => setShowScheduleModal(true)}
            className="bg-white hover:bg-stone-50 border border-stone-200/90 text-stone-800 px-4 py-2.5 rounded-2xl text-xs font-bold shadow-2xs transition-all flex items-center space-x-2 cursor-pointer"
          >
            <span>Jadwal Saya</span>
            <span className="bg-emerald-100 text-[#0e4d35] px-2 py-0.5 rounded-full font-extrabold text-[11px]">
              {totalScheduledCount}
            </span>
          </button>

          <button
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

      {/* BARIS FILTER: FAVORIT (TERPISAH) + DROPDOWN TIPE + LATIHAN LAINNYA + PENCARIAN */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center flex-wrap gap-2">
          {/* TOMBOL FAVORIT */}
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

          {/* DROPDOWN TIPE / KATEGORI LATIHAN */}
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
              <div className="absolute left-0 mt-1.5 w-60 bg-white border border-stone-200 rounded-2xl shadow-xl p-1.5 space-y-1 z-30">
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
                      className={`w-full px-3.5 py-2.5 rounded-xl text-left flex items-center justify-between transition-colors cursor-pointer ${
                        isActive
                          ? "bg-[#0e4d35] text-white"
                          : "text-stone-700 hover:bg-stone-100"
                      }`}
                    >
                      <div>
                        <span className="text-xs font-bold block">
                          {opt.label}
                        </span>
                        <span
                          className={`text-[10px] block ${
                            isActive ? "text-emerald-100" : "text-stone-400"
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

          {/* TOMBOL + LATIHAN LAINNYA */}
          <button
            type="button"
            onClick={openCustomExerciseModal}
            className="px-4 py-2.5 rounded-2xl text-xs font-bold transition-all cursor-pointer shrink-0 bg-[#E6F0EC] hover:bg-[#0e4d35] text-[#0e4d35] hover:text-white border border-emerald-900/15"
          >
            + Latihan Lainnya
          </button>
        </div>

        {/* KOLOM CARI ALAT / GERAKAN */}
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

      {/* GRID KARTU ALAT */}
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

                    <span className="absolute bottom-3 left-3 bg-stone-900/75 backdrop-blur-xs text-white text-[10px] font-bold px-2.5 py-1 rounded-lg">
                      {item.level}
                    </span>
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
                  onClick={() => setScheduleTargetWorkout(item)}
                  title="Atur Jadwal Latihan Senin - Sabtu"
                  className={`px-3 py-3 rounded-2xl text-xs font-bold transition-all cursor-pointer border shrink-0 ${
                    isScheduledAnyDay
                      ? "bg-emerald-50 text-[#0e4d35] border-emerald-200 hover:bg-emerald-100"
                      : "bg-stone-50 text-stone-600 border-stone-200/80 hover:bg-stone-100"
                  }`}
                >
                  {isScheduledAnyDay ? "✓ Jadwal" : "+ Jadwal"}
                </button>

                <button
                  disabled={isStartingThis}
                  onClick={() => handleStartWorkout(item)}
                  className="flex-1 py-3 rounded-2xl text-xs font-bold transition-all cursor-pointer shadow-2xs bg-[#0e4d35] hover:bg-[#093624] disabled:opacity-60 text-white"
                >
                  {isStartingThis ? "Memeriksa..." : "Mulai ➔"}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* MODAL KONFIRMASI SELESAIKAN LATIHAN HARI INI */}
      {showCompleteTodayModal && (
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
              {/* 1. PILIH TIPE SESI */}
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

              {/* 2. DROPDOWN KATEGORI OTOT */}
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
                  <div className="absolute left-0 right-0 mt-1 bg-white border border-stone-200 rounded-2xl shadow-xl max-h-56 overflow-y-auto z-30 p-1.5 space-y-1">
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
                          className={`w-full px-3 py-2.5 rounded-xl text-left transition-colors flex items-center justify-between cursor-pointer ${
                            isSelected
                              ? "bg-[#0e4d35] text-white"
                              : "hover:bg-stone-100 text-stone-800"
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
                                  : "text-stone-400"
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

              {/* 3. DROPDOWN PILIH GERAKAN ATAU KETIK MANUAL */}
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
                      <div className="absolute left-0 right-0 mt-1 bg-white border border-stone-200 rounded-2xl shadow-xl max-h-52 overflow-y-auto z-30 p-1.5 space-y-1">
                        {currentPresetList.map((preset) => (
                          <button
                            key={preset.name}
                            type="button"
                            onClick={() => {
                              setCustomTitle(preset.name);
                              setCustomTarget(preset.target);
                              setIsExerciseDropdownOpen(false);
                            }}
                            className={`w-full px-3 py-2 rounded-xl text-left transition-colors flex flex-col cursor-pointer ${
                              customTitle === preset.name
                                ? "bg-[#0e4d35] text-white"
                                : "hover:bg-stone-100 text-stone-800"
                            }`}
                          >
                            <span className="text-xs font-bold">
                              {preset.name}
                            </span>
                            <span
                              className={`text-[10px] ${
                                customTitle === preset.name
                                  ? "text-emerald-100"
                                  : "text-stone-400"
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

              {/* 4. TARGET OTOT (TERISI OTOMATIS SESUAI KATEGORI & GERAKAN) */}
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

              {/* 5. OPSI TAMBAH LANGSUNG KE JADWAL SAYA (PILIH HARI) */}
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
                  Pilih hari latihan (Senin – Sabtu):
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
                  (item) => item.id === scheduleTargetWorkout.id,
                );
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => {
                      toggleWorkoutOnDay(day, scheduleTargetWorkout);
                      setSelectedScheduleDay(day);
                    }}
                    className={`p-3 rounded-2xl border text-left flex items-center justify-between transition-all cursor-pointer ${
                      isAdded
                        ? "bg-[#0e4d35] text-white border-[#0e4d35] shadow-xs"
                        : "bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100"
                    }`}
                  >
                    <div>
                      <span className="text-xs font-bold block">{day}</span>
                      <span
                        className={`text-[10px] ${
                          isAdded ? "text-emerald-200" : "text-stone-400"
                        }`}
                      >
                        {(userSchedule[day] || []).length} alat terjadwal
                      </span>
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

      {/* MODAL JADWAL SAYA (PER HARI SENIN - SABTU) */}
      {showScheduleModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 border border-stone-200 shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div>
                <h3 className="text-xl font-serif font-bold text-stone-900">
                  Jadwal Saya ({totalScheduledCount})
                </h3>
                <p className="text-xs text-stone-500">
                  Pilih hari Senin – Sabtu untuk melihat &amp; mengatur urutan
                  alat
                </p>
              </div>
              <button
                onClick={() => setShowScheduleModal(false)}
                className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 text-stone-600 font-bold text-xs flex items-center justify-center cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* TAB HARI SENIN - SABTU */}
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
              {DAYS_OF_WEEK.map((day) => {
                const count = (userSchedule[day] || []).length;
                const isSelected = selectedScheduleDay === day;
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => setSelectedScheduleDay(day)}
                    className={`py-2 px-2 rounded-xl text-center transition-all cursor-pointer border ${
                      isSelected
                        ? "bg-[#0e4d35] text-white border-[#0e4d35] shadow-2xs"
                        : "bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100"
                    }`}
                  >
                    <span className="text-[11px] font-bold block">{day}</span>
                    <span
                      className={`text-[10px] font-extrabold ${
                        isSelected ? "text-emerald-200" : "text-stone-400"
                      }`}
                    >
                      {count} alat
                    </span>
                  </button>
                );
              })}
            </div>

            {(userSchedule[selectedScheduleDay] || []).length === 0 ? (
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
                {(userSchedule[selectedScheduleDay] || []).map((item, idx) => (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-2xl bg-stone-50 border border-stone-200/80 flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center space-x-3 truncate">
                      <span className="w-6 h-6 rounded-full bg-[#0e4d35] text-white font-bold text-xs flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <div className="truncate">
                        <h4 className="font-bold text-sm text-stone-900 truncate">
                          {item.title}
                        </h4>
                        <span className="text-[11px] text-stone-500">
                          {item.category} • {item.sets}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center space-x-1 shrink-0">
                      <button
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
                        onClick={() =>
                          handleMoveSchedule(selectedScheduleDay, idx, 1)
                        }
                        disabled={
                          idx ===
                          (userSchedule[selectedScheduleDay] || []).length - 1
                        }
                        title="Geser ke bawah"
                        className="w-7 h-7 rounded-lg bg-white border border-stone-200 text-stone-600 text-xs font-bold disabled:opacity-30 hover:bg-stone-100 cursor-pointer"
                      >
                        ↓
                      </button>
                      <button
                        onClick={() => {
                          setShowScheduleModal(false);
                          handleStartWorkout(item, selectedScheduleDay);
                        }}
                        className="bg-[#0e4d35] hover:bg-[#093624] text-white text-xs font-bold px-3 py-1.5 rounded-xl cursor-pointer ml-1"
                      >
                        Mulai
                      </button>
                      <button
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
                ))}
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
