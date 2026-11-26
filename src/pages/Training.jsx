import React, { useState, useEffect, useRef, useCallback } from "react";
import { supabase } from "../lib/supabaseClient";

const DAYS_OF_WEEK = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const SHORT_DAYS_MAP = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];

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

const mergeUniqueById = (primaryList = [], secondaryList = []) => {
  const map = new Map();
  primaryList.forEach((item) => {
    if (item && item.id !== undefined) map.set(String(item.id), item);
  });
  secondaryList.forEach((item) => {
    if (item && item.id !== undefined && !map.has(String(item.id))) {
      map.set(String(item.id), item);
    }
  });
  return Array.from(map.values());
};

const getDefaultDay = () => {
  const dayIndex = new Date().getDay();
  if (dayIndex >= 1 && dayIndex <= 6) {
    return DAYS_OF_WEEK[dayIndex - 1];
  }
  return "Senin";
};

export default function Training({
  isVip,
  accountKey = "guest",
  onRestrictedClick,
  setActiveMenu,
}) {
  const todayShortKey = SHORT_DAYS_MAP[new Date().getDay()];
  const isRestDay = todayShortKey === "Min";

  const [authUserId, setAuthUserId] = useState(null);
  const [isSyncingCloud, setIsSyncingCloud] = useState(false);

  // Filter Katalog: Favorit dipisah dari Dropdown Tipe / Kategori
  const [isFavoritesOnly, setIsFavoritesOnly] = useState(false);
  const [selectedTypeFilter, setSelectedTypeFilter] = useState("Semua");
  const [isTypeDropdownOpen, setIsTypeDropdownOpen] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [favorites, setFavorites] = useState(() => {
    try {
      const saved = localStorage.getItem(`gym_favorites_${accountKey}`);
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [showScheduleModal, setShowScheduleModal] = useState(false);

  // Status Selesaikan Latihan Hari Ini (terhubung ke Konsistensi Latihan di Home.jsx & Supabase)
  const [isTodayCompleted, setIsTodayCompleted] = useState(() => {
    if (isRestDay) return false;
    try {
      const saved = JSON.parse(
        localStorage.getItem(`gym_week_streak_${accountKey}`) || "{}",
      );
      return Boolean(saved[todayShortKey]);
    } catch {
      return false;
    }
  });
  const [showCompleteTodayModal, setShowCompleteTodayModal] = useState(false);

  // State Latihan Lainnya (Custom Exercises / Variasi Gerakan)
  const [customWorkouts, setCustomWorkouts] = useState(() => {
    try {
      const saved = localStorage.getItem(`gym_custom_workouts_${accountKey}`);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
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
  const [setsData, setSetsData] = useState([
    { id: 1, weight: 40, reps: 12, completed: false },
    { id: 2, weight: 40, reps: 12, completed: false },
    { id: 3, weight: 40, reps: 12, completed: false },
    { id: 4, weight: 40, reps: 12, completed: false },
  ]);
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

  // State Riwayat & Jadwal Latihan
  const [workoutHistory, setWorkoutHistory] = useState(() => {
    try {
      const saved = localStorage.getItem(`gym_workout_history_${accountKey}`);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [userSchedule, setUserSchedule] = useState(() => {
    try {
      const saved = localStorage.getItem(`gym_user_schedule_${accountKey}`);
      return normalizeSchedule(saved ? JSON.parse(saved) : null);
    } catch {
      return createEmptySchedule();
    }
  });

  // Helper simpan perubahan Training ke Supabase agar sinkron di semua device & browser
  const syncTrainingDataToCloud = useCallback(
    async (overrideFields = {}, targetUserId = authUserId) => {
      if (!targetUserId) return;
      try {
        const localStreak = (() => {
          try {
            return JSON.parse(
              localStorage.getItem(`gym_week_streak_${accountKey}`) || "{}",
            );
          } catch {
            return {};
          }
        })();

        const payload = {
          user_id: targetUserId,
          favorites:
            overrideFields.favorites !== undefined
              ? overrideFields.favorites
              : favorites,
          custom_workouts:
            overrideFields.custom_workouts !== undefined
              ? overrideFields.custom_workouts
              : customWorkouts,
          user_schedule:
            overrideFields.user_schedule !== undefined
              ? overrideFields.user_schedule
              : userSchedule,
          workout_history:
            overrideFields.workout_history !== undefined
              ? overrideFields.workout_history
              : workoutHistory,
          week_streak:
            overrideFields.week_streak !== undefined
              ? overrideFields.week_streak
              : localStreak,
          updated_at: new Date().toISOString(),
        };

        await supabase
          .from("user_training_data")
          .upsert(payload, { onConflict: "user_id" });
      } catch (err) {
        console.error("Gagal sinkronisasi data Training ke Supabase:", err);
      }
    },
    [
      authUserId,
      accountKey,
      favorites,
      customWorkouts,
      userSchedule,
      workoutHistory,
    ],
  );

  // Pantau user Supabase yang aktif & muat data Training lintas device/browser
  useEffect(() => {
    let isMounted = true;

    const loadCloudTrainingData = async () => {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (!isMounted) return;
        const uid = user?.id || null;
        setAuthUserId(uid);

        if (!uid) return;

        setIsSyncingCloud(true);
        const { data, error } = await supabase
          .from("user_training_data")
          .select("*")
          .eq("user_id", uid)
          .maybeSingle();

        if (!isMounted) return;

        if (error) {
          console.warn("Tabel user_training_data belum siap:", error.message);
          setIsSyncingCloud(false);
          return;
        }

        // Ambil cache lokal sebagai cadangan/gabungan awal
        const localFav = (() => {
          try {
            return JSON.parse(
              localStorage.getItem(`gym_favorites_${accountKey}`) || "{}",
            );
          } catch {
            return {};
          }
        })();

        const localCustom = (() => {
          try {
            return JSON.parse(
              localStorage.getItem(`gym_custom_workouts_${accountKey}`) || "[]",
            );
          } catch {
            return [];
          }
        })();

        const localSchedule = (() => {
          try {
            return normalizeSchedule(
              JSON.parse(
                localStorage.getItem(`gym_user_schedule_${accountKey}`) ||
                  "null",
              ),
            );
          } catch {
            return createEmptySchedule();
          }
        })();

        const localHistory = (() => {
          try {
            return JSON.parse(
              localStorage.getItem(`gym_workout_history_${accountKey}`) || "[]",
            );
          } catch {
            return [];
          }
        })();

        const localStreak = (() => {
          try {
            return JSON.parse(
              localStorage.getItem(`gym_week_streak_${accountKey}`) || "{}",
            );
          } catch {
            return {};
          }
        })();

        if (data) {
          const mergedFav = { ...localFav, ...(data.favorites || {}) };
          const mergedCustom = mergeUniqueById(
            data.custom_workouts || [],
            localCustom,
          );
          const cloudSchedule = normalizeSchedule(data.user_schedule);
          const hasCloudSchedule = DAYS_OF_WEEK.some(
            (d) => (cloudSchedule[d] || []).length > 0,
          );
          const finalSchedule = hasCloudSchedule
            ? cloudSchedule
            : localSchedule;

          const mergedHistory = mergeUniqueById(
            data.workout_history || [],
            localHistory,
          ).sort((a, b) => (Number(b.id) || 0) - (Number(a.id) || 0));

          const mergedStreak = {
            ...localStreak,
            ...(data.week_streak || {}),
          };

          setFavorites(mergedFav);
          setCustomWorkouts(mergedCustom);
          setUserSchedule(finalSchedule);
          setWorkoutHistory(mergedHistory);

          if (!isRestDay) {
            setIsTodayCompleted(Boolean(mergedStreak[todayShortKey]));
          }

          localStorage.setItem(
            `gym_favorites_${accountKey}`,
            JSON.stringify(mergedFav),
          );
          localStorage.setItem(
            `gym_custom_workouts_${accountKey}`,
            JSON.stringify(mergedCustom),
          );
          localStorage.setItem(
            `gym_user_schedule_${accountKey}`,
            JSON.stringify(finalSchedule),
          );
          localStorage.setItem(
            `gym_workout_history_${accountKey}`,
            JSON.stringify(mergedHistory),
          );
          localStorage.setItem(
            `gym_week_streak_${accountKey}`,
            JSON.stringify(mergedStreak),
          );
          window.dispatchEvent(new Event("storage"));
        } else {
          // Jika akun baru login & belum ada baris di cloud, unggah data lokal agar tidak hilang
          await supabase.from("user_training_data").upsert(
            {
              user_id: uid,
              favorites: localFav,
              custom_workouts: localCustom,
              user_schedule: localSchedule,
              workout_history: localHistory,
              week_streak: localStreak,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "user_id" },
          );
        }
      } catch (err) {
        console.error("Gagal memuat sinkronisasi Training:", err);
      } finally {
        if (isMounted) setIsSyncingCloud(false);
      }
    };

    loadCloudTrainingData();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      const nextUid = session?.user?.id || null;
      setAuthUserId(nextUid);
      if (nextUid) {
        loadCloudTrainingData();
      }
    });

    return () => {
      isMounted = false;
      subscription?.unsubscribe();
    };
  }, [accountKey, todayShortKey, isRestDay]);

  // Sinkronkan ulang state lokal saat accountKey berganti
  useEffect(() => {
    try {
      const savedFav = localStorage.getItem(`gym_favorites_${accountKey}`);
      setFavorites(savedFav ? JSON.parse(savedFav) : {});
    } catch {
      setFavorites({});
    }

    try {
      const savedHistory = localStorage.getItem(
        `gym_workout_history_${accountKey}`,
      );
      setWorkoutHistory(savedHistory ? JSON.parse(savedHistory) : []);
    } catch {
      setWorkoutHistory([]);
    }

    try {
      const savedSchedule = localStorage.getItem(
        `gym_user_schedule_${accountKey}`,
      );
      setUserSchedule(
        normalizeSchedule(savedSchedule ? JSON.parse(savedSchedule) : null),
      );
    } catch {
      setUserSchedule(createEmptySchedule());
    }

    try {
      const savedCustom = localStorage.getItem(
        `gym_custom_workouts_${accountKey}`,
      );
      setCustomWorkouts(savedCustom ? JSON.parse(savedCustom) : []);
    } catch {
      setCustomWorkouts([]);
    }

    if (isRestDay) {
      setIsTodayCompleted(false);
    } else {
      try {
        const savedStreak = JSON.parse(
          localStorage.getItem(`gym_week_streak_${accountKey}`) || "{}",
        );
        setIsTodayCompleted(Boolean(savedStreak[todayShortKey]));
      } catch {
        setIsTodayCompleted(false);
      }
    }

    setShowCompleteTodayModal(false);
    setSelectedWorkout(null);
    setIsPlayingVideo(false);
    setVideoError(false);
    setScheduleTargetWorkout(null);
    setActiveScheduleDay(null);
    setTimerWarning("");
  }, [accountKey, todayShortKey, isRestDay]);

  // Dengarkan perubahan storage/fokus agar status selesai hari ini tetap sinkron dengan Beranda
  useEffect(() => {
    const syncTodayStatus = () => {
      if (isRestDay) {
        setIsTodayCompleted(false);
        return;
      }
      try {
        const saved = JSON.parse(
          localStorage.getItem(`gym_week_streak_${accountKey}`) || "{}",
        );
        setIsTodayCompleted(Boolean(saved[todayShortKey]));
      } catch {
        setIsTodayCompleted(false);
      }
    };
    window.addEventListener("storage", syncTodayStatus);
    window.addEventListener("focus", syncTodayStatus);
    return () => {
      window.removeEventListener("storage", syncTodayStatus);
      window.removeEventListener("focus", syncTodayStatus);
    };
  }, [accountKey, todayShortKey, isRestDay]);

  const handleConfirmToggleCompleteToday = async () => {
    if (isRestDay) return;
    const nextStatus = !isTodayCompleted;
    setIsTodayCompleted(nextStatus);

    let updatedStreak = {};
    try {
      const saved = JSON.parse(
        localStorage.getItem(`gym_week_streak_${accountKey}`) || "{}",
      );
      saved[todayShortKey] = nextStatus;
      updatedStreak = saved;
      localStorage.setItem(
        `gym_week_streak_${accountKey}`,
        JSON.stringify(saved),
      );
      window.dispatchEvent(new Event("storage"));
    } catch (e) {
      console.error("Gagal memperbarui status latihan hari ini", e);
    }

    setShowCompleteTodayModal(false);
    await syncTrainingDataToCloud({ week_streak: updatedStreak });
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

  // Stopwatch Latihan Non-Kardio & Mode Lainnya
  useEffect(() => {
    let timer;
    const mode = getWorkoutMode(selectedWorkout);
    if (
      selectedWorkout &&
      (mode === "non_cardio" || mode === "other") &&
      isSessionRunning
    ) {
      timer = setInterval(() => {
        setSessionTime((prev) => prev + 1);
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [selectedWorkout, isSessionRunning]);

  // Stopwatch Latihan Kardio
  useEffect(() => {
    let timer;
    const mode = getWorkoutMode(selectedWorkout);
    if (selectedWorkout && mode === "cardio" && isCardioRunning) {
      timer = setInterval(() => {
        setCardioTime((prev) => prev + 1);
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [selectedWorkout, isCardioRunning]);

  // Timer Istirahat Hitung Mundur
  useEffect(() => {
    let timer;
    if (selectedWorkout && isResting && restTime > 0) {
      timer = setInterval(() => {
        setRestTime((prev) => prev - 1);
      }, 1000);
    } else if (restTime === 0 && isResting) {
      setIsResting(false);
      playBeepSound();
    }
    return () => clearInterval(timer);
  }, [selectedWorkout, isResting, restTime]);

  const toggleFavorite = (id) => {
    setFavorites((prev) => {
      const updated = { ...prev, [id]: !prev[id] };
      localStorage.setItem(
        `gym_favorites_${accountKey}`,
        JSON.stringify(updated),
      );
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

  const handleStartWorkout = (workout, fromScheduleDay = null) => {
    setSelectedWorkout(workout);
    setActiveScheduleDay(fromScheduleDay);
    setWorkoutNote("");
    setOpenPhasePicker(null);
    setIsPlayingVideo(false);
    setVideoError(false);
    setTimerWarning("");

    const mode = getWorkoutMode(workout);

    if (mode === "cardio") {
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
      setSessionTime(0);
      setIsSessionRunning(false);
      setOtherRounds(0);
    } else {
      setSessionTime(0);
      setIsSessionRunning(false);
      setRestTime(defaultRestTime);
      setIsResting(false);
      setSetsData([
        { id: 1, weight: 40, reps: 12, completed: false },
        { id: 2, weight: 40, reps: 12, completed: false },
        { id: 3, weight: 40, reps: 12, completed: false },
        { id: 4, weight: 40, reps: 12, completed: false },
      ]);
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
    localStorage.setItem(
      `gym_custom_workouts_${accountKey}`,
      JSON.stringify(updatedCustom),
    );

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
      localStorage.setItem(
        `gym_user_schedule_${accountKey}`,
        JSON.stringify(nextSchedule),
      );
      setSelectedScheduleDay(customScheduleDays[0]);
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
    localStorage.setItem(
      `gym_custom_workouts_${accountKey}`,
      JSON.stringify(updatedCustom),
    );

    const updatedSchedule = createEmptySchedule();
    DAYS_OF_WEEK.forEach((day) => {
      updatedSchedule[day] = (userSchedule[day] || []).filter(
        (item) => item.id !== workoutId,
      );
    });
    setUserSchedule(updatedSchedule);
    localStorage.setItem(
      `gym_user_schedule_${accountKey}`,
      JSON.stringify(updatedSchedule),
    );

    syncTrainingDataToCloud({
      custom_workouts: updatedCustom,
      user_schedule: updatedSchedule,
    });
  };

  const handleToggleCardio = () => {
    if (isCardioRunning) {
      setLockedCalories(calculateCalories());
    } else {
      setLockedCalories(null);
    }
    setIsCardioRunning(!isCardioRunning);
  };

  const handleResetCardio = () => {
    setCardioTime(0);
    setIsCardioRunning(false);
    setLockedCalories(null);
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
      setIsResting(true);
      setRestTime(defaultRestTime);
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

      setIsResting(true);
      setRestTime(defaultRestTime);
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
      localStorage.setItem(
        `gym_user_schedule_${accountKey}`,
        JSON.stringify(updated),
      );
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
    localStorage.setItem(
      `gym_user_schedule_${accountKey}`,
      JSON.stringify(updated),
    );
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

  // INTI PENYIMPANAN SESI ALAT + SINKRON OTOMATIS KE PROGRES & RIWAYAT SUPABASE
  const persistCurrentSession = async () => {
    if (!selectedWorkout) return;

    const mode = getWorkoutMode(selectedWorkout);
    const now = new Date();
    const isoDate = getLocalDateKey(now);
    const progressCategory = mapWorkoutToProgressCategory(selectedWorkout);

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
      durationMinutes = Math.max(1, Math.round(cardioTime / 60));

      recordData = {
        id: Date.now(),
        title: selectedWorkout.title,
        category: selectedWorkout.category,
        progressCategory,
        sessionMode: "cardio",
        isCardio: true,
        date: formattedDate,
        isoDate,
        duration: formatTime(cardioTime),
        durationMinutes,
        totalVolume: 0,
        calories: finalCalories,
        setsCompleted: 1,
        totalSets: 1,
        note: workoutNote || "Sesi kardio selesai.",
      };
    } else if (mode === "other") {
      const totalRounds = otherRounds > 0 ? otherRounds : 1;
      durationMinutes = Math.max(1, Math.round(sessionTime / 60));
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
        duration: formatTime(sessionTime),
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

      durationMinutes = Math.max(1, Math.round(sessionTime / 60));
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
        duration: formatTime(sessionTime),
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

    // 1. Simpan ke riwayat lokal & sinkron ke user_training_data Supabase
    const updatedHistory = [recordData, ...workoutHistory];
    setWorkoutHistory(updatedHistory);
    localStorage.setItem(
      `gym_workout_history_${accountKey}`,
      JSON.stringify(updatedHistory),
    );
    await syncTrainingDataToCloud({ workout_history: updatedHistory });

    // 2. Simpan otomatis ke Progres & Statistik (localStorage + Supabase)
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
      const progressStorageKey = `gym_progress_logs_${accountKey}`;
      const existingProgress = JSON.parse(
        localStorage.getItem(progressStorageKey) || "[]",
      );
      localStorage.setItem(
        progressStorageKey,
        JSON.stringify([progressLogEntry, ...existingProgress]),
      );
    } catch (e) {
      console.error("Gagal menyimpan cache progres lokal:", e);
    }

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user) {
        await supabase.from("workout_progress_logs").insert({
          user_id: user.id,
          workout_date: isoDate,
          category: progressCategory,
          exercise: selectedWorkout.title,
          weight: progressWeight,
          sets: progressSets,
          reps: progressReps,
          total_volume: progressVolume,
          duration_minutes: durationMinutes,
        });
      }
    } catch (err) {
      console.error("Gagal sinkronisasi progres ke Supabase:", err);
    }
  };

  // SIMPAN & SELESAI LATIHAN (HANYA MENYIMPAN LATIHAN YANG DILAKUKAN & KEMBALI KE KATALOG)
  const handleSaveSession = async () => {
    await persistCurrentSession();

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
      handleStartWorkout(nextItem.workout, nextItem.day);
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
                <div className="w-full h-72 sm:h-80 rounded-3xl overflow-hidden bg-[#0e382b] relative flex items-center justify-center border border-emerald-950 shadow-md group">
                  {isPlayingVideo ? (
                    videoError ? (
                      <div className="p-6 text-center space-y-3 max-w-md z-10">
                        <span className="inline-block text-[10px] font-black text-amber-300 bg-amber-950/60 border border-amber-700/60 px-3 py-1 rounded-full uppercase tracking-widest">
                          FILE VIDEO AI BELUM TERSEDIA
                        </span>
                        <h4 className="text-base font-serif font-bold text-white">
                          Letakkan file video di folder public
                        </h4>
                        <p className="text-xs text-emerald-100/85 leading-relaxed">
                          Simpan hasil video AI kamu pada jalur{" "}
                          <code className="bg-black/40 text-emerald-300 px-2 py-0.5 rounded font-mono">
                            public{selectedWorkout.videoUrl}
                          </code>{" "}
                          agar langsung terputar otomatis di sini.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setIsPlayingVideo(false);
                            setVideoError(false);
                          }}
                          className="bg-white/90 hover:bg-white text-[#0e382b] text-xs font-bold px-4 py-2 rounded-full transition-all cursor-pointer"
                        >
                          Kembali ke Pratinjau
                        </button>
                      </div>
                    ) : (
                      <div className="w-full h-full relative bg-black">
                        <video
                          src={selectedWorkout.videoUrl}
                          poster={selectedWorkout.image}
                          controls
                          autoPlay
                          playsInline
                          onError={() => setVideoError(true)}
                          className="w-full h-full object-contain bg-black"
                        />
                        <button
                          type="button"
                          onClick={() => setIsPlayingVideo(false)}
                          className="absolute top-3 right-3 z-20 bg-black/70 hover:bg-black text-white text-[11px] font-bold px-3 py-1.5 rounded-full backdrop-blur-xs transition-all cursor-pointer"
                        >
                          ✕ Tutup Video
                        </button>
                      </div>
                    )
                  ) : (
                    <>
                      <img
                        src={selectedWorkout.image}
                        alt={selectedWorkout.title}
                        className="w-full h-full object-cover opacity-35 mix-blend-luminosity scale-105 group-hover:scale-100 transition-transform duration-700"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#0e382b] via-[#0e382b]/40 to-transparent" />

                      <button
                        type="button"
                        onClick={() => {
                          setVideoError(false);
                          setIsPlayingVideo(true);
                        }}
                        className="absolute inset-0 m-auto z-10 w-16 h-16 rounded-full bg-white/90 hover:bg-white text-[#0e382b] flex items-center justify-center shadow-xl transition-all transform hover:scale-110 cursor-pointer"
                      >
                        <span className="text-2xl ml-1">▶</span>
                      </button>

                      <span className="absolute bottom-4 left-5 text-[10px] font-black text-emerald-300 uppercase tracking-widest z-10">
                        [VIDEO DEMO AI]
                      </span>
                    </>
                  )}
                </div>

                <div className="bg-white rounded-3xl p-6 border border-stone-200/80 shadow-xs space-y-5">
                  <div>
                    <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                      CARA PAKAI
                    </span>
                    <h3 className="text-xl font-serif font-bold text-stone-900">
                      Langkah demi langkah
                    </h3>
                  </div>

                  <div className="space-y-3.5">
                    {(selectedWorkout.steps || []).map((step, idx) => (
                      <div
                        key={idx}
                        className="flex items-start space-x-3 text-xs"
                      >
                        <span className="w-6 h-6 rounded-full bg-[#0e4d35] text-white flex items-center justify-center font-bold text-[11px] shrink-0 mt-0.5">
                          {idx + 1}
                        </span>
                        <p className="text-stone-700 leading-relaxed font-medium pt-0.5">
                          {step}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="bg-white rounded-3xl p-5 border border-stone-200/80 shadow-xs space-y-2">
                    <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                      HINDARI
                    </span>
                    <h4 className="text-base font-serif font-bold text-stone-900">
                      Kesalahan umum
                    </h4>
                    <p className="text-xs text-stone-600 leading-relaxed">
                      {selectedWorkout.mistakes}
                    </p>
                  </div>

                  <div className="bg-white rounded-3xl p-5 border border-stone-200/80 shadow-xs space-y-2">
                    <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                      KESELAMATAN
                    </span>
                    <h4 className="text-base font-serif font-bold text-stone-900">
                      {isCardio ? "Pasang safety clip" : "Gunakan spotter"}
                    </h4>
                    <p className="text-xs text-stone-600 leading-relaxed">
                      {selectedWorkout.safety}
                    </p>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* KOLOM KANAN (SESI SESUAI MODE) */}
          <div className="lg:col-span-5 space-y-6">
            {isCardio ? (
              // ==================== 1. TAMPILAN SESI KARDIO ====================
              <>
                <div className="bg-white rounded-3xl p-6 border border-stone-200/80 shadow-xs space-y-5">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                        SESI KARDIO
                      </span>
                      <h3 className="text-xl font-serif font-bold text-stone-900">
                        {cardioTime < warmupSeconds
                          ? "Fase Pemanasan"
                          : cardioTime < mainSeconds
                            ? "Fase Inti"
                            : "Fase Cool down"}
                      </h3>
                    </div>

                    <span className="bg-emerald-50 text-[#0e4d35] border border-emerald-200 px-3 py-1 rounded-full text-xs font-bold">
                      Target {warmupMins + mainMins + cooldownMins} mnt
                    </span>
                  </div>

                  <div className="flex flex-col items-center justify-center my-2">
                    <div className="relative w-36 h-36 flex items-center justify-center">
                      <svg
                        className="w-full h-full transform -rotate-90"
                        viewBox="0 0 36 36"
                      >
                        <path
                          className="text-stone-100"
                          strokeWidth="3"
                          stroke="currentColor"
                          fill="none"
                          d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                        />
                        <path
                          className="text-[#0e4d35] transition-all duration-1000 ease-linear"
                          strokeDasharray={`${Math.min(
                            100,
                            totalTargetSeconds > 0
                              ? (cardioTime / totalTargetSeconds) * 100
                              : 0,
                          )}, 100`}
                          strokeWidth="3"
                          strokeLinecap="round"
                          stroke="currentColor"
                          fill="none"
                          d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                        />
                      </svg>
                      <div className="absolute text-center flex flex-col items-center">
                        <span className="text-2xl font-serif font-bold text-stone-900">
                          {formatTime(cardioTime)}
                        </span>
                        <span className="text-[10px] text-stone-400 font-bold">
                          dari {warmupMins + mainMins + cooldownMins}:00
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        onClick={handleToggleCardio}
                        className={`py-3 rounded-2xl text-xs font-bold transition-all cursor-pointer ${
                          isCardioRunning
                            ? "bg-amber-500 text-white hover:bg-amber-600"
                            : "bg-[#0e4d35] text-white hover:bg-[#093625]"
                        }`}
                      >
                        {isCardioRunning ? "Jeda (Hitung)" : "Mulai"}
                      </button>

                      <button
                        onClick={handleResetCardio}
                        className="bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-bold py-3 rounded-2xl transition-all cursor-pointer"
                      >
                        Reset
                      </button>
                    </div>

                    <div className="space-y-2 pt-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                          PENGATURAN FASE (MENIT)
                        </span>
                        <span className="text-[10px] text-stone-400 font-medium">
                          Klik angka (1–60)
                        </span>
                      </div>

                      {/* FASE 1: PEMANASAN */}
                      <div
                        className={`p-3 rounded-2xl text-xs font-bold transition-all ${
                          isWarmupDone
                            ? "bg-emerald-50 border border-emerald-300 text-[#0e4d35]"
                            : "bg-stone-50 text-stone-700"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center space-x-2">
                            <span
                              className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold ${
                                isWarmupDone
                                  ? "bg-[#0e4d35] text-white"
                                  : "bg-stone-200 text-stone-600"
                              }`}
                            >
                              {isWarmupDone ? "✓" : "1"}
                            </span>
                            <span>Pemanasan</span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setOpenPhasePicker((prev) =>
                                prev === "warmup" ? null : "warmup",
                              )
                            }
                            className={`min-w-[46px] px-3 py-1 rounded-xl border text-xs font-bold transition-all cursor-pointer flex items-center justify-center space-x-1 ${
                              openPhasePicker === "warmup"
                                ? "bg-[#0e4d35] text-white border-[#0e4d35]"
                                : "bg-white text-stone-900 border-stone-200 hover:border-emerald-600"
                            }`}
                          >
                            <span>{warmupMins}</span>
                            <span className="text-[9px] opacity-70">
                              {openPhasePicker === "warmup" ? "▲" : "▼"}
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
                        className={`p-3 rounded-2xl text-xs font-bold transition-all ${
                          isMainDone
                            ? "bg-emerald-50 border border-emerald-300 text-[#0e4d35]"
                            : "bg-stone-50 text-stone-700"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center space-x-2">
                            <span
                              className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold ${
                                isMainDone
                                  ? "bg-[#0e4d35] text-white"
                                  : "bg-stone-200 text-stone-600"
                              }`}
                            >
                              {isMainDone ? "✓" : "2"}
                            </span>
                            <span>Inti</span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setOpenPhasePicker((prev) =>
                                prev === "main" ? null : "main",
                              )
                            }
                            className={`min-w-[46px] px-3 py-1 rounded-xl border text-xs font-bold transition-all cursor-pointer flex items-center justify-center space-x-1 ${
                              openPhasePicker === "main"
                                ? "bg-[#0e4d35] text-white border-[#0e4d35]"
                                : "bg-white text-stone-900 border-stone-200 hover:border-emerald-600"
                            }`}
                          >
                            <span>{mainMins}</span>
                            <span className="text-[9px] opacity-70">
                              {openPhasePicker === "main" ? "▲" : "▼"}
                            </span>
                          </button>
                        </div>
                        {renderNumberGridPicker("main", mainMins, setMainMins)}
                      </div>

                      {/* FASE 3: COOL DOWN */}
                      <div
                        className={`p-3 rounded-2xl text-xs font-bold transition-all ${
                          isCooldownDone
                            ? "bg-emerald-50 border border-emerald-300 text-[#0e4d35]"
                            : "bg-stone-50 text-stone-700"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center space-x-2">
                            <span
                              className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold ${
                                isCooldownDone
                                  ? "bg-[#0e4d35] text-white"
                                  : "bg-stone-200 text-stone-600"
                              }`}
                            >
                              {isCooldownDone ? "✓" : "3"}
                            </span>
                            <span>Cool down</span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setOpenPhasePicker((prev) =>
                                prev === "cooldown" ? null : "cooldown",
                              )
                            }
                            className={`min-w-[46px] px-3 py-1 rounded-xl border text-xs font-bold transition-all cursor-pointer flex items-center justify-center space-x-1 ${
                              openPhasePicker === "cooldown"
                                ? "bg-[#0e4d35] text-white border-[#0e4d35]"
                                : "bg-white text-stone-900 border-stone-200 hover:border-emerald-600"
                            }`}
                          >
                            <span>{cooldownMins}</span>
                            <span className="text-[9px] opacity-70">
                              {openPhasePicker === "cooldown" ? "▲" : "▼"}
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
                  </div>
                </div>

                <div className="bg-white rounded-3xl p-6 border border-stone-200/80 shadow-xs space-y-4">
                  <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                    PENGATURAN INTENSITAS
                  </span>

                  {selectedWorkout.id === 1 && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between bg-stone-50 p-3 rounded-2xl border border-stone-200/80">
                        <span className="text-xs font-bold text-stone-700 uppercase">
                          Kecepatan (km/jam)
                        </span>
                        <div className="flex items-center space-x-3">
                          <button
                            onClick={() =>
                              setSpeedVal((prev) =>
                                Math.max(1.0, +(prev - 0.1).toFixed(1)),
                              )
                            }
                            className="w-8 h-8 rounded-xl bg-white border border-stone-200 text-stone-900 font-bold cursor-pointer hover:bg-stone-100"
                          >
                            -
                          </button>
                          <span className="text-sm font-bold text-stone-900 w-10 text-center">
                            {speedVal.toFixed(1)}
                          </span>
                          <button
                            onClick={() =>
                              setSpeedVal((prev) =>
                                Math.min(12.0, +(prev + 0.1).toFixed(1)),
                              )
                            }
                            className="w-8 h-8 rounded-xl bg-white border border-stone-200 text-stone-900 font-bold cursor-pointer hover:bg-stone-100"
                          >
                            +
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center justify-between bg-stone-50 p-3 rounded-2xl border border-stone-200/80">
                        <span className="text-xs font-bold text-stone-700 uppercase">
                          Incline (%)
                        </span>
                        <div className="flex items-center space-x-3">
                          <button
                            onClick={() =>
                              setInclineVal((prev) => Math.max(0, prev - 1))
                            }
                            className="w-8 h-8 rounded-xl bg-white border border-stone-200 text-stone-900 font-bold cursor-pointer hover:bg-stone-100"
                          >
                            -
                          </button>
                          <span className="text-sm font-bold text-stone-900 w-10 text-center">
                            {inclineVal}
                          </span>
                          <button
                            onClick={() =>
                              setInclineVal((prev) => Math.min(15, prev + 1))
                            }
                            className="w-8 h-8 rounded-xl bg-white border border-stone-200 text-stone-900 font-bold cursor-pointer hover:bg-stone-100"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {selectedWorkout.id === 2 && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between bg-stone-50 p-3 rounded-2xl border border-stone-200/80">
                        <span className="text-xs font-bold text-stone-700 uppercase">
                          Kecepatan (RPM)
                        </span>
                        <div className="flex items-center space-x-3">
                          <button
                            onClick={() =>
                              setSpeedVal((prev) => Math.max(20, prev - 5))
                            }
                            className="w-8 h-8 rounded-xl bg-white border border-stone-200 text-stone-900 font-bold cursor-pointer hover:bg-stone-100"
                          >
                            -
                          </button>
                          <span className="text-sm font-bold text-stone-900 w-10 text-center">
                            {speedVal}
                          </span>
                          <button
                            onClick={() =>
                              setSpeedVal((prev) => Math.min(150, prev + 5))
                            }
                            className="w-8 h-8 rounded-xl bg-white border border-stone-200 text-stone-900 font-bold cursor-pointer hover:bg-stone-100"
                          >
                            +
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center justify-between bg-stone-50 p-3 rounded-2xl border border-stone-200/80">
                        <span className="text-xs font-bold text-stone-700 uppercase">
                          Resistensi (Level)
                        </span>
                        <div className="flex items-center space-x-3">
                          <button
                            onClick={() =>
                              setInclineVal((prev) => Math.max(1, prev - 1))
                            }
                            className="w-8 h-8 rounded-xl bg-white border border-stone-200 text-stone-900 font-bold cursor-pointer hover:bg-stone-100"
                          >
                            -
                          </button>
                          <span className="text-sm font-bold text-stone-900 w-10 text-center">
                            {inclineVal}
                          </span>
                          <button
                            onClick={() =>
                              setInclineVal((prev) => Math.min(12, prev + 1))
                            }
                            className="w-8 h-8 rounded-xl bg-white border border-stone-200 text-stone-900 font-bold cursor-pointer hover:bg-stone-100"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {selectedWorkout.id === 20 && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between bg-stone-50 p-3 rounded-2xl border border-stone-200/80">
                        <span className="text-xs font-bold text-stone-700 uppercase">
                          Hitungan Putaran
                        </span>
                        <div className="flex items-center space-x-3">
                          <button
                            onClick={() =>
                              setTwisterReps((prev) => Math.max(0, prev - 10))
                            }
                            className="w-8 h-8 rounded-xl bg-white border border-stone-200 text-stone-900 font-bold cursor-pointer hover:bg-stone-100"
                          >
                            -
                          </button>
                          <span className="text-sm font-bold text-stone-900 w-12 text-center">
                            {twisterReps}
                          </span>
                          <button
                            onClick={() => setTwisterReps((prev) => prev + 10)}
                            className="w-8 h-8 rounded-xl bg-white border border-stone-200 text-stone-900 font-bold cursor-pointer hover:bg-stone-100"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {selectedWorkout.isCustom && (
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
                          className={`py-2.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                            customCardioIntensity === lvl.id
                              ? "bg-[#0e4d35] text-white border-[#0e4d35]"
                              : "bg-stone-50 hover:bg-stone-100 text-stone-700 border-stone-200"
                          }`}
                        >
                          {lvl.label}
                        </button>
                      ))}
                    </div>
                  )}

                  <div
                    className={`p-4 rounded-2xl border text-center transition-colors ${
                      lockedCalories !== null
                        ? "bg-emerald-50 border-emerald-300"
                        : "bg-stone-50 border-stone-200/80"
                    }`}
                  >
                    <span
                      className={`text-3xl font-bold block ${
                        lockedCalories !== null
                          ? "text-[#0e4d35]"
                          : "text-stone-900"
                      }`}
                    >
                      {displayCalories} kkal
                    </span>
                    <span className="text-[10px] text-stone-400 font-bold uppercase block mt-1.5 leading-snug">
                      {lockedCalories !== null
                        ? "ESTIMASI AKHIR (HASIL ASLI DAPAT BERVARIASI)"
                        : "ESTIMASI ALAT (TIDAK 100% AKURAT)"}
                    </span>
                  </div>

                  <div>
                    <input
                      type="text"
                      value={workoutNote}
                      onChange={(e) => setWorkoutNote(e.target.value)}
                      placeholder="Catatan: napas terasa ringan, naikkan durasi besok"
                      className="w-full bg-stone-50 border border-stone-200 rounded-2xl px-4 py-3 text-xs text-stone-800 font-medium focus:outline-none focus:border-emerald-700"
                    />
                  </div>

                  {renderNextWorkoutFooter()}
                </div>
              </>
            ) : isOtherMode ? (
              // ==================== 2. TAMPILAN SESI MODE LAINNYA (BEBAS) ====================
              <>
                <div className="bg-white rounded-3xl p-6 border border-stone-200/80 shadow-xs space-y-5">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                        SESI LATIHAN BEBAS
                      </span>
                      <h3 className="text-xl font-serif font-bold text-stone-900">
                        Timer & Ronde Mandiri
                      </h3>
                    </div>

                    <span className="bg-emerald-50 text-[#0e4d35] border border-emerald-200 px-3 py-1 rounded-full text-xs font-bold">
                      Fleksibel
                    </span>
                  </div>

                  <div className="bg-stone-50 border border-stone-200/80 rounded-3xl p-6 text-center space-y-3">
                    <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                      DURASI LATIHAN
                    </span>
                    <span className="text-4xl font-mono font-bold text-stone-900 block">
                      {formatTime(sessionTime)}
                    </span>
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setIsSessionRunning(!isSessionRunning)}
                        className={`py-3 rounded-2xl text-xs font-bold transition-all cursor-pointer ${
                          isSessionRunning
                            ? "bg-amber-500 text-white hover:bg-amber-600"
                            : "bg-[#0e4d35] text-white hover:bg-[#093625]"
                        }`}
                      >
                        {isSessionRunning ? "Jeda" : "Mulai Timer"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSessionTime(0);
                          setIsSessionRunning(false);
                        }}
                        className="bg-white hover:bg-stone-100 text-stone-800 border border-stone-200 text-xs font-bold py-3 rounded-2xl transition-all cursor-pointer"
                      >
                        Reset
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between bg-stone-50 p-4 rounded-2xl border border-stone-200/80">
                    <div>
                      <span className="text-xs font-bold text-stone-800 block">
                        Hitungan Ronde / Set (Opsional)
                      </span>
                      <span className="text-[10px] text-stone-500">
                        Catat jumlah putaran atau pengulangan gerakan
                      </span>
                    </div>
                    <div className="flex items-center space-x-2.5">
                      <button
                        type="button"
                        onClick={() =>
                          setOtherRounds((prev) => Math.max(0, prev - 1))
                        }
                        className="w-8 h-8 rounded-xl bg-white border border-stone-200 text-stone-900 font-bold cursor-pointer hover:bg-stone-100"
                      >
                        -
                      </button>
                      <span className="text-base font-bold text-stone-900 w-8 text-center">
                        {otherRounds}
                      </span>
                      <button
                        type="button"
                        onClick={() => setOtherRounds((prev) => prev + 1)}
                        className="w-8 h-8 rounded-xl bg-[#0e4d35] text-white font-bold cursor-pointer hover:bg-[#093625]"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>

                <div className="bg-white rounded-3xl p-6 border border-stone-200/80 shadow-xs space-y-4">
                  <div>
                    <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                      CATATAN LATIHAN
                    </span>
                    <input
                      type="text"
                      value={workoutNote}
                      onChange={(e) => setWorkoutNote(e.target.value)}
                      placeholder="Contoh: plank 3 × 60 detik, core terasa kencang"
                      className="w-full bg-stone-50 border border-stone-200 rounded-2xl px-4 py-3 text-xs text-stone-800 font-medium focus:outline-none focus:border-emerald-700 mt-2"
                    />
                  </div>

                  {renderNextWorkoutFooter()}
                </div>
              </>
            ) : (
              // ==================== 3. TAMPILAN SESI LATIHAN BEBAN (NON-KARDIO) ====================
              <>
                <div className="bg-white rounded-3xl p-6 border border-stone-200/80 shadow-xs space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                        SESI LATIHAN
                      </span>
                      <h3 className="text-xl font-serif font-bold text-stone-900">
                        {allSetsCompleted
                          ? `Semua set selesai (${setsData.length}/${setsData.length})`
                          : `Set ${activeSetNumber} dari ${setsData.length}`}
                      </h3>
                    </div>

                    <div className="flex items-center space-x-1.5 flex-wrap gap-y-1">
                      <div className="bg-emerald-50 text-[#0e4d35] border border-emerald-200 px-3 py-1 rounded-full font-mono text-xs font-bold">
                        {formatTime(sessionTime)}
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          const nextRunning = !isSessionRunning;
                          setIsSessionRunning(nextRunning);
                          if (nextRunning) setTimerWarning("");
                        }}
                        className={`text-[11px] font-bold px-3 py-1 rounded-full border transition-all cursor-pointer ${
                          isSessionRunning
                            ? "bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100"
                            : timerWarning
                              ? "bg-[#0e4d35] text-white border-[#0e4d35] ring-2 ring-amber-400 animate-pulse"
                              : "bg-[#0e4d35] text-white border-[#0e4d35] hover:bg-[#093625]"
                        }`}
                      >
                        {isSessionRunning ? "Berhenti" : "Mulai"}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setSessionTime(0);
                          setIsSessionRunning(false);
                        }}
                        className="text-[11px] font-bold px-3 py-1 rounded-full bg-stone-100 hover:bg-stone-200 text-stone-700 border border-stone-200 transition-all cursor-pointer"
                      >
                        Reset
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 bg-stone-50 px-3.5 py-2.5 rounded-2xl border border-stone-200/70">
                    <div className="flex items-center space-x-1.5 text-[11px] font-semibold text-stone-600">
                      <span>📌</span>
                      <span>
                        Sesi terakhir:{" "}
                        <strong className="text-stone-900">
                          {lastSessionHint || "Belum ada riwayat"}
                        </strong>
                      </span>
                    </div>

                    {setsData.length > 1 && (
                      <button
                        type="button"
                        onClick={handleApplyWeightToAllSets}
                        className="text-[11px] font-bold text-[#0e4d35] bg-emerald-100/80 hover:bg-emerald-200/80 px-2.5 py-1 rounded-lg transition-all cursor-pointer"
                      >
                        Samakan beban Set 1 ({setsData[0]?.weight || 0} kg)
                      </button>
                    )}
                  </div>

                  <div className="space-y-2">
                    <div className="grid grid-cols-12 text-[10px] font-bold text-stone-400 uppercase tracking-wider text-center px-2">
                      <span className="col-span-2 text-left">SET</span>
                      <span className="col-span-5">BEBAN (KG)</span>
                      <span className="col-span-3">REPS</span>
                      <span className="col-span-2">✓</span>
                    </div>

                    {setsData.map((s, idx) => (
                      <div
                        key={s.id}
                        className={`grid grid-cols-12 items-center text-center p-2 rounded-2xl transition-all ${
                          !allSetsCompleted && activeSetNumber === s.id
                            ? "bg-emerald-50/60 ring-1 ring-emerald-200"
                            : s.completed
                              ? "bg-emerald-50/30"
                              : "bg-stone-50"
                        }`}
                      >
                        <span className="col-span-2 text-left text-xs font-bold text-stone-800 pl-2">
                          {s.id}
                        </span>
                        <div className="col-span-5 px-1">
                          <input
                            type="number"
                            value={s.weight}
                            onChange={(e) => {
                              const updated = [...setsData];
                              updated[idx].weight = Number(e.target.value);
                              setSetsData(updated);
                            }}
                            className="w-full bg-white border border-stone-200 rounded-xl py-1.5 text-center text-xs font-bold text-stone-800 focus:outline-none focus:border-emerald-700"
                          />
                        </div>
                        <div className="col-span-3 px-1">
                          <input
                            type="number"
                            value={s.reps}
                            onChange={(e) => {
                              const updated = [...setsData];
                              updated[idx].reps = Number(e.target.value);
                              setSetsData(updated);
                            }}
                            className="w-full bg-white border border-stone-200 rounded-xl py-1.5 text-center text-xs font-bold text-stone-800 focus:outline-none focus:border-emerald-700"
                          />
                        </div>
                        <div className="col-span-2 flex justify-center">
                          <button
                            type="button"
                            onClick={() => handleToggleSet(idx)}
                            title={
                              !s.completed && !canCompleteSet
                                ? "Waktu harus dalam keadaan berjalan (Mulai) untuk menyelesaikan set"
                                : "Tandai set selesai"
                            }
                            className={`w-7 h-7 rounded-xl flex items-center justify-center text-xs font-bold transition-all ${
                              s.completed
                                ? "bg-[#0e4d35] text-white shadow-xs cursor-pointer"
                                : !canCompleteSet
                                  ? "bg-stone-100 border border-stone-200 text-transparent cursor-not-allowed opacity-65"
                                  : "bg-white border border-stone-300 text-transparent hover:border-emerald-700 cursor-pointer"
                            }`}
                          >
                            ✓
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* PERINGATAN JIKA USER MENCOBA SELESAIKAN SET SAAT WAKTU BELUM JALAN / DIJEDA */}
                  {timerWarning && (
                    <div className="bg-amber-50 border border-amber-300 rounded-2xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <p className="text-[11px] font-semibold text-amber-900 leading-snug">
                        ⏱️ {timerWarning}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setIsSessionRunning(true);
                          setTimerWarning("");
                        }}
                        className="bg-[#0e4d35] hover:bg-[#093625] text-white text-[11px] font-bold px-3 py-1.5 rounded-xl transition-all cursor-pointer shrink-0"
                      >
                        ▶ Mulai Waktu Sekarang
                      </button>
                    </div>
                  )}

                  <div className="space-y-2 pt-1">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={handleAddSet}
                        className="w-full bg-stone-100 hover:bg-stone-200 text-stone-800 font-bold text-xs py-3 rounded-2xl transition-colors cursor-pointer"
                      >
                        + Tambah set
                      </button>
                      <button
                        type="button"
                        onClick={handleRemoveSet}
                        disabled={setsData.length <= 1}
                        className={`w-full font-bold text-xs py-3 rounded-2xl transition-colors cursor-pointer ${
                          setsData.length <= 1
                            ? "bg-stone-100 text-stone-300 cursor-not-allowed"
                            : "bg-red-50 hover:bg-red-100 text-red-700 border border-red-200/60"
                        }`}
                      >
                        - Hapus set
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={handleCompleteCurrentSet}
                      disabled={allSetsCompleted}
                      className={`w-full font-bold text-xs py-3.5 rounded-2xl shadow-sm transition-all ${
                        allSetsCompleted
                          ? "bg-emerald-100 text-[#0e4d35] border border-emerald-300 cursor-default"
                          : !canCompleteSet
                            ? "bg-stone-200 hover:bg-stone-300 text-stone-600 cursor-pointer"
                            : "bg-[#0e4d35] hover:bg-[#093625] text-white cursor-pointer"
                      }`}
                    >
                      {allSetsCompleted
                        ? "✓ Semua set selesai"
                        : !canCompleteSet
                          ? sessionTime > 0
                            ? `⏸️ Waktu dijeda · Klik Mulai untuk selesaikan set ${activeSetNumber}`
                            : `⏱️ Mulai waktu dulu · Selesaikan set ${activeSetNumber}`
                          : `Selesaikan set ${activeSetNumber}`}
                    </button>
                  </div>
                </div>

                {/* TIMER ISTIRAHAT DENGAN PRESET DURASI */}
                <div className="bg-[#E6F0EC]/60 rounded-3xl p-6 border border-emerald-200/60 shadow-xs flex flex-col items-center justify-center space-y-4 text-center">
                  <span className="text-[10px] font-bold text-emerald-800 uppercase tracking-widest">
                    TIMER ISTIRAHAT
                  </span>

                  <div className="relative w-28 h-28 flex items-center justify-center">
                    <svg
                      className="w-full h-full transform -rotate-90"
                      viewBox="0 0 36 36"
                    >
                      <path
                        className="text-stone-200"
                        strokeWidth="3"
                        stroke="currentColor"
                        fill="none"
                        d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                      />
                      <path
                        className="text-[#0e4d35] transition-all duration-1000 ease-linear"
                        strokeDasharray={`${Math.min(
                          100,
                          (restTime / maxRestCircle) * 100,
                        )}, 100`}
                        strokeWidth="3"
                        strokeLinecap="round"
                        stroke="currentColor"
                        fill="none"
                        d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                      />
                    </svg>
                    <span className="absolute text-xl font-serif font-bold text-stone-900">
                      {formatTime(restTime)}
                    </span>
                  </div>

                  <div className="grid grid-cols-4 gap-1.5 w-full">
                    {restPresets.map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => {
                          setDefaultRestTime(sec);
                          setRestTime(sec);
                          setIsResting(true);
                        }}
                        className={`py-1.5 rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                          defaultRestTime === sec
                            ? "bg-[#0e4d35] text-white border-[#0e4d35] shadow-2xs"
                            : "bg-white/90 hover:bg-white text-stone-700 border-emerald-200/80"
                        }`}
                      >
                        {sec} dtk
                      </button>
                    ))}
                  </div>

                  <div className="space-y-2 w-full">
                    <div className="grid grid-cols-2 gap-2 w-full">
                      <button
                        onClick={() =>
                          setRestTime((prev) => Math.max(0, prev - 15))
                        }
                        className="bg-white hover:bg-stone-50 text-stone-800 text-xs font-bold py-2.5 rounded-xl border border-stone-200 transition-all cursor-pointer"
                      >
                        - 15 detik
                      </button>
                      <button
                        onClick={() => {
                          setRestTime((prev) => prev + 15);
                          setIsResting(true);
                        }}
                        className="bg-white hover:bg-stone-50 text-stone-800 text-xs font-bold py-2.5 rounded-xl border border-stone-200 transition-all cursor-pointer"
                      >
                        + 15 detik
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2 w-full">
                      <button
                        onClick={() => {
                          setRestTime(0);
                          setIsResting(false);
                        }}
                        className="bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold py-2.5 rounded-xl border border-red-200/60 transition-all cursor-pointer"
                      >
                        Lewati
                      </button>
                      <button
                        onClick={() => {
                          setRestTime(defaultRestTime);
                          setIsResting(true);
                        }}
                        className="bg-white hover:bg-stone-50 text-stone-800 text-xs font-bold py-2.5 rounded-xl border border-stone-200 transition-all cursor-pointer"
                      >
                        Reset
                      </button>
                    </div>
                  </div>
                </div>

                <div className="bg-white rounded-3xl p-6 border border-stone-200/80 shadow-xs space-y-4">
                  <div>
                    <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest block">
                      CATATAN
                    </span>
                    <input
                      type="text"
                      value={workoutNote}
                      onChange={(e) => setWorkoutNote(e.target.value)}
                      placeholder="Contoh: beban terasa ringan, naik 2,5 kg minggu depan"
                      className="w-full bg-stone-50 border border-stone-200 rounded-2xl px-4 py-3 text-xs text-stone-800 font-medium focus:outline-none focus:border-emerald-700 mt-2"
                    />
                  </div>

                  {renderNextWorkoutFooter()}
                </div>
              </>
            )}
          </div>
        </div>

        {/* BANNER RANGKUMAN SESI (HANYA MENYIMPAN LATIHAN YANG DILAKUKAN) */}
        <div className="bg-[#0e382b] text-white rounded-3xl p-6 border border-emerald-950 flex flex-col md:flex-row md:items-center justify-between gap-6 shadow-xl">
          <div className="space-y-1">
            <span className="text-[10px] font-bold text-emerald-400 uppercase tracking-widest block">
              RANGKUMAN SESI
            </span>
            <h3 className="text-2xl font-serif font-bold text-white tracking-tight">
              Selesai latihan? Lihat hasilmu.
            </h3>
            <p className="text-xs text-stone-300">
              {isCardio
                ? "Durasi dan perkiraan kalori terbakar tercatat otomatis ke Progres & Statistik."
                : isOtherMode
                  ? "Durasi sesi dan jumlah ronde mandiri tercatat otomatis ke Progres & Statistik."
                  : "Beban angkatan, volume, dan durasi tercatat otomatis ke Progres & Statistik."}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-4">
            <div className="grid grid-cols-2 gap-2 shrink-0">
              {isCardio ? (
                <>
                  <div className="bg-emerald-950/80 border border-emerald-800/60 p-3 rounded-2xl text-center min-w-[90px]">
                    <span className="text-base font-bold text-white block">
                      {formatTime(cardioTime)}
                    </span>
                    <span className="text-[9px] text-emerald-300 font-medium block">
                      Durasi
                    </span>
                  </div>

                  <div className="bg-emerald-950/80 border border-emerald-800/60 p-3 rounded-2xl text-center min-w-[90px]">
                    <span className="text-base font-bold text-amber-400 block">
                      {displayCalories} kkal
                    </span>
                    <span className="text-[9px] text-emerald-300 font-medium block">
                      Perkiraan
                    </span>
                  </div>
                </>
              ) : isOtherMode ? (
                <>
                  <div className="bg-emerald-950/80 border border-emerald-800/60 p-3 rounded-2xl text-center min-w-[90px]">
                    <span className="text-base font-bold text-white block">
                      {formatTime(sessionTime)}
                    </span>
                    <span className="text-[9px] text-emerald-300 font-medium block">
                      Durasi
                    </span>
                  </div>

                  <div className="bg-emerald-950/80 border border-emerald-800/60 p-3 rounded-2xl text-center min-w-[90px]">
                    <span className="text-base font-bold text-emerald-300 block">
                      {otherRounds > 0 ? `${otherRounds} ronde` : "Bebas"}
                    </span>
                    <span className="text-[9px] text-emerald-300 font-medium block">
                      Target
                    </span>
                  </div>
                </>
              ) : (
                <>
                  <div className="bg-emerald-950/80 border border-emerald-800/60 p-3 rounded-2xl text-center min-w-[90px]">
                    <span className="text-base font-bold text-white block">
                      {totalVolume > 0 ? totalVolume.toLocaleString() : "0"} kg
                    </span>
                    <span className="text-[9px] text-emerald-300 font-medium block">
                      Total volume
                    </span>
                  </div>

                  <div className="bg-emerald-950/80 border border-emerald-800/60 p-3 rounded-2xl text-center min-w-[90px]">
                    <span className="text-base font-bold text-emerald-300 block">
                      {completedSetsCount}/{setsData.length} set
                    </span>
                    <span className="text-[9px] text-emerald-300 font-medium block">
                      Selesai
                    </span>
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={handleSaveSession}
              className="w-full sm:w-auto bg-[#D4AF37] hover:bg-[#c29f30] text-stone-950 font-bold text-xs px-5 py-3.5 rounded-2xl shadow-md transition-all cursor-pointer whitespace-nowrap"
            >
              Simpan & Selesai Latihan
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ==================== TAMPILAN KATALOG ALAT & LATIHAN ====================
  return (
    <div className="space-y-6 font-sans text-stone-900 pb-12 max-w-7xl mx-auto">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center space-x-2">
            <span className="text-[10px] font-bold text-emerald-800 uppercase tracking-widest block">
              KATALOG PERALATAN & PROGRAM GYM
            </span>
            {authUserId && (
              <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                {isSyncingCloud ? "Menyinkronkan..." : "☁️ Tersinkron"}
              </span>
            )}
          </div>
          <h1 className="text-3xl sm:text-4xl font-serif font-medium text-stone-900 tracking-tight">
            Katalog alat &{" "}
            <span className="italic font-serif text-emerald-800">
              latihan cerdas.
            </span>
          </h1>
          <p className="text-xs text-stone-500 font-medium">
            Pilih alat tersedia atau tambahkan variasi gerakan & latihan lainnya
            secara mandiri.
          </p>
        </div>

        <div className="flex items-center space-x-2 flex-wrap gap-y-2">
          <button
            type="button"
            onClick={openCustomExerciseModal}
            className="bg-[#0e4d35] hover:bg-[#093625] text-white text-xs font-bold px-4 py-2.5 rounded-full shadow-2xs transition-all shrink-0 cursor-pointer flex items-center space-x-1"
          >
            <span>+</span>
            <span>Latihan Lainnya</span>
          </button>

          <button
            onClick={() => setShowScheduleModal(true)}
            className="bg-emerald-50 hover:bg-emerald-100 text-[#0e4d35] border border-emerald-200 text-xs font-bold px-4 py-2.5 rounded-full shadow-2xs transition-all shrink-0 cursor-pointer flex items-center space-x-1"
          >
            <span>📅</span>
            <span>Jadwal Saya ({totalScheduledCount})</span>
          </button>

          <button
            onClick={() => setShowHistoryModal(true)}
            className="bg-white hover:bg-stone-100 text-stone-800 border border-stone-200 text-xs font-bold px-4 py-2.5 rounded-full shadow-2xs transition-all shrink-0 cursor-pointer flex items-center space-x-1"
          >
            <span>📜</span>
            <span>Riwayat ({workoutHistory.length})</span>
          </button>

          <div className="relative w-full sm:w-52">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari alat / gerakan..."
              className="w-full bg-white border border-stone-200/90 rounded-full px-4 py-2.5 text-xs text-stone-800 focus:outline-none focus:border-emerald-700 transition-all font-medium placeholder-stone-400 shadow-2xs"
            />
          </div>
        </div>
      </div>

      {/* BARIS FILTER: DROPDOWN TIPE LATIHAN + TOMBOL FAVORIT TERPISAH + SELESAIKAN HARI INI */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pt-1">
        <div className="flex items-center flex-wrap gap-2 w-full sm:w-auto">
          {/* Dropdown Tipe / Kategori Latihan */}
          <div className="relative" ref={typeDropdownRef}>
            <button
              type="button"
              onClick={() => setIsTypeDropdownOpen((prev) => !prev)}
              className={`px-4 py-2 rounded-full text-xs font-bold transition-all cursor-pointer flex items-center space-x-2 border ${
                selectedTypeFilter !== "Semua" || isTypeDropdownOpen
                  ? "bg-[#0e4d35] text-white border-[#0e4d35] shadow-2xs"
                  : "bg-white text-stone-800 hover:bg-stone-100 border-stone-200/80"
              }`}
            >
              <span>Tipe: {activeTypeOption.label}</span>
              <svg
                className={`w-3.5 h-3.5 transition-transform duration-200 ${
                  isTypeDropdownOpen ? "rotate-180" : ""
                }`}
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M19 9l-7 7-7-7"
                />
              </svg>
            </button>

            {isTypeDropdownOpen && (
              <div className="absolute left-0 mt-2 w-64 bg-white border border-stone-200 rounded-2xl shadow-xl p-1.5 z-30 space-y-1">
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
                      className={`w-full px-3 py-2 rounded-xl text-left transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                        isActive
                          ? "bg-[#0e4d35] text-white"
                          : "hover:bg-emerald-50 text-stone-800"
                      }`}
                    >
                      <div className="min-w-0">
                        <span className="text-xs font-bold block truncate">
                          {opt.label}
                        </span>
                        <span
                          className={`text-[10px] block truncate ${
                            isActive ? "text-emerald-200" : "text-stone-500"
                          }`}
                        >
                          {opt.sub}
                        </span>
                      </div>
                      {isActive && <span className="text-xs shrink-0">✓</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Tombol Favorit Dipisah Karena Berbeda Tipe dari Kategori Latihan */}
          <button
            type="button"
            onClick={() => setIsFavoritesOnly((prev) => !prev)}
            className={`px-4 py-2 rounded-full text-xs font-bold transition-all cursor-pointer flex items-center space-x-1.5 border ${
              isFavoritesOnly
                ? "bg-rose-600 text-white border-rose-600 shadow-2xs"
                : "bg-white text-stone-700 hover:bg-stone-100 border-stone-200/80"
            }`}
          >
            <span>Favorit</span>
            <span>{isFavoritesOnly ? "❤️" : "♡"}</span>
          </button>

          {(selectedTypeFilter !== "Semua" || isFavoritesOnly) && (
            <button
              type="button"
              onClick={() => {
                setSelectedTypeFilter("Semua");
                setIsFavoritesOnly(false);
              }}
              className="px-3 py-2 rounded-full text-[11px] font-bold text-stone-600 hover:text-stone-900 bg-stone-100 hover:bg-stone-200 transition-colors cursor-pointer"
            >
              Reset Filter
            </button>
          )}
        </div>

        {isRestDay ? (
          <span className="px-5 py-2 rounded-full text-xs font-bold bg-stone-100 text-stone-500 border border-stone-200 shrink-0">
            🌿 Jadwal Libur (Minggu)
          </span>
        ) : (
          <button
            type="button"
            onClick={() => setShowCompleteTodayModal(true)}
            className={`px-5 py-2 rounded-full text-xs font-bold transition-all shrink-0 cursor-pointer shadow-2xs ${
              isTodayCompleted
                ? "bg-emerald-100 text-[#0e4d35] border border-emerald-300 hover:bg-emerald-200/70"
                : "bg-[#0e4d35] hover:bg-[#093625] text-white"
            }`}
          >
            {isTodayCompleted
              ? "✓ Latihan Hari Ini Selesai"
              : "Selesaikan Latihan Hari Ini"}
          </button>
        )}
      </div>

      {filteredWorkouts.length === 0 ? (
        <div className="bg-white rounded-3xl p-12 border border-stone-200/80 text-center space-y-3">
          <span className="text-3xl block">
            {isFavoritesOnly
              ? "♡"
              : selectedTypeFilter === "Latihan Lainnya"
                ? "✍️"
                : "🔍"}
          </span>
          <h3 className="text-base font-bold text-stone-900">
            {isFavoritesOnly
              ? "Belum ada alat favorit"
              : selectedTypeFilter === "Latihan Lainnya"
                ? "Belum ada latihan kustom yang ditambahkan"
                : "Alat atau gerakan tidak ditemukan"}
          </h3>
          <p className="text-xs text-stone-500 max-w-md mx-auto">
            {isFavoritesOnly
              ? "Klik ikon hati (♡) di pojok kanan atas foto alat untuk menyimpannya ke daftar favorit Anda."
              : "Pilih variasi gerakan baru berdasarkan kategori otot (Chest, Back, Shoulders, Arms, Legs, Core, Cardio) dari daftar siap pakai."}
          </p>
          <button
            type="button"
            onClick={openCustomExerciseModal}
            className="inline-flex items-center space-x-1.5 bg-[#0e4d35] hover:bg-[#093625] text-white text-xs font-bold px-5 py-2.5 rounded-full transition-all cursor-pointer"
          >
            <span>+ Tambah Latihan Lainnya</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 pt-2">
          {filteredWorkouts.map((workout) => {
            const scheduledDays = getScheduledDaysForWorkout(workout.id);
            const isScheduled = scheduledDays.length > 0;
            const mode = getWorkoutMode(workout);

            return (
              <div
                key={workout.id}
                className="bg-white rounded-3xl p-4 border border-stone-200/80 shadow-xs hover:shadow-md transition-all flex flex-col justify-between group"
              >
                <div>
                  <div className="w-full h-48 rounded-2xl overflow-hidden relative mb-4 bg-[#0e382b] flex items-center justify-center border border-emerald-900/20">
                    {workout.isCustom ? (
                      <div className="w-full h-full bg-gradient-to-br from-[#0e382b] via-[#134a39] to-[#08241b] flex flex-col items-center justify-center p-4 text-center">
                        <span className="text-3xl mb-1.5">
                          {mode === "cardio"
                            ? "⚡"
                            : mode === "other"
                              ? "🎯"
                              : "🏋️"}
                        </span>
                        <span className="text-[10px] font-black text-emerald-300 uppercase tracking-widest">
                          LATIHAN KUSTOM ·{" "}
                          {workout.sessionBadge || "Non-Kardio"}
                        </span>
                      </div>
                    ) : (
                      <>
                        <img
                          src={workout.image}
                          alt={workout.title}
                          onError={(e) => {
                            e.target.style.display = "none";
                            if (e.target.nextSibling) {
                              e.target.nextSibling.style.display = "flex";
                            }
                          }}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 relative z-0"
                        />

                        <div className="hidden absolute inset-0 bg-[#0e382b] text-emerald-200/60 font-black text-xs items-center justify-center tracking-widest uppercase">
                          [FOTO ALAT]
                        </div>

                        <div className="absolute inset-0 bg-gradient-to-t from-[#0e382b]/60 via-transparent to-transparent pointer-events-none z-10" />
                      </>
                    )}

                    <span className="absolute top-3 left-3 bg-white text-stone-900 text-[10px] font-black px-3 py-1 rounded-full uppercase tracking-wider shadow-2xs z-20">
                      {workout.category}
                    </span>

                    <div className="absolute top-3 right-3 flex items-center space-x-1.5 z-20">
                      {workout.isCustom && (
                        <button
                          type="button"
                          onClick={() => handleDeleteCustomWorkout(workout.id)}
                          title="Hapus latihan kustom"
                          className="w-8 h-8 rounded-full bg-red-950/60 hover:bg-red-700 backdrop-blur-xs flex items-center justify-center text-white text-xs transition-colors cursor-pointer"
                        >
                          🗑️
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => toggleFavorite(workout.id)}
                        className="w-8 h-8 rounded-full bg-black/20 hover:bg-black/40 backdrop-blur-xs flex items-center justify-center text-white transition-colors cursor-pointer"
                      >
                        <span className="text-xs">
                          {favorites[workout.id] ? "❤️" : "♡"}
                        </span>
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1 px-1">
                    <h3 className="text-base font-bold text-stone-900 leading-snug">
                      {workout.title}
                    </h3>
                    <div className="flex items-center space-x-3 text-xs font-medium text-stone-500">
                      <span>{workout.duration}</span>
                      <span>·</span>
                      <span>{workout.target}</span>
                    </div>
                  </div>
                </div>

                <div className="pt-4 mt-3 flex items-center justify-between gap-2 border-t border-stone-100 px-1">
                  <span className="text-[11px] font-bold text-stone-600 bg-stone-100 px-3 py-1 rounded-full border border-stone-200/60 truncate">
                    {workout.sets}
                  </span>

                  <div className="flex items-center space-x-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setScheduleTargetWorkout(workout)}
                      className={`text-[11px] font-bold px-2.5 py-1.5 rounded-full border transition-all cursor-pointer ${
                        isScheduled
                          ? "bg-emerald-100 text-[#0e4d35] border-emerald-300"
                          : "bg-stone-50 text-stone-600 border-stone-200 hover:bg-stone-100"
                      }`}
                    >
                      {scheduledDays.length === 1
                        ? `✓ ${scheduledDays[0]}`
                        : scheduledDays.length > 1
                          ? `✓ ${scheduledDays.length} Hari`
                          : "+ Jadwal"}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleStartWorkout(workout)}
                      className="text-xs font-bold px-3.5 py-2 rounded-full transition-all flex items-center space-x-1 cursor-pointer bg-[#0e4d35] hover:bg-[#093625] text-white shadow-2xs"
                    >
                      <span>Mulai</span>
                      <span className="text-xs">↗</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}

          {/* KARTU KHUSUS TAMBAH LATIHAN LAINNYA */}
          <button
            type="button"
            onClick={openCustomExerciseModal}
            className="bg-stone-50/70 hover:bg-emerald-50/50 rounded-3xl p-6 border-2 border-dashed border-stone-300 hover:border-[#0e4d35] transition-all flex flex-col items-center justify-center text-center space-y-2.5 min-h-[290px] cursor-pointer group"
          >
            <span className="w-12 h-12 rounded-full bg-white group-hover:bg-[#0e4d35] text-[#0e4d35] group-hover:text-white border border-stone-200 flex items-center justify-center text-2xl font-bold shadow-2xs transition-colors">
              +
            </span>
            <div className="space-y-1 max-w-xs">
              <h3 className="text-base font-bold text-stone-900">
                Latihan Lainnya
              </h3>
              <p className="text-xs text-stone-500 leading-relaxed">
                Pilih variasi gerakan baru berdasarkan kategori otot (Chest,
                Back, Shoulders, Arms, Legs, Core, Cardio) dari daftar siap
                pakai.
              </p>
            </div>
            <span className="text-xs font-bold text-[#0e4d35] pt-1">
              + Tambah Latihan Lainnya ↗
            </span>
          </button>
        </div>
      )}

      {/* MODAL TAMBAH LATIHAN LAINNYA */}
      {showCustomModal && (
        <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateCustomWorkout}
            className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-stone-100 max-h-[88vh] overflow-y-auto overscroll-contain [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-stone-300"
          >
            <div className="flex items-start justify-between gap-3 border-b border-stone-100 pb-3">
              <div>
                <span className="text-[10px] font-bold text-emerald-800 uppercase tracking-widest block">
                  KATALOG GERAKAN TAMBAHAN
                </span>
                <h3 className="text-lg font-serif font-bold text-stone-900">
                  Tambah Latihan Lainnya
                </h3>
                <p className="text-[11px] text-stone-500 mt-0.5">
                  Pilih tipe sesi, kategori otot spesifik, dan nama gerakan.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsCategoryDropdownOpen(false);
                  setIsExerciseDropdownOpen(false);
                  setShowCustomModal(false);
                }}
                className="w-8 h-8 rounded-full bg-stone-100 text-stone-500 hover:bg-stone-200 flex items-center justify-center font-bold cursor-pointer shrink-0"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3.5">
              {/* 1. PILIHAN TIPE LATIHAN */}
              <div>
                <label className="text-[11px] font-bold text-stone-700 block mb-1.5">
                  Tipe Sesi Latihan *
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    {
                      id: "non_cardio",
                      label: "Non-Kardio",
                      desc: "Set, Beban & Reps",
                    },
                    {
                      id: "cardio",
                      label: "Kardio",
                      desc: "Timer & Kalori",
                    },
                    {
                      id: "other",
                      label: "Lainnya",
                      desc: "Timer & Ronde Bebas",
                    },
                  ].map((option) => {
                    const active = customSessionType === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => {
                          setCustomSessionType(option.id);
                          let nextCat = customCategory;
                          if (option.id === "cardio") {
                            nextCat = "Cardio";
                          } else if (
                            option.id === "non_cardio" &&
                            customCategory === "Cardio"
                          ) {
                            nextCat = "Chest";
                          }
                          setCustomCategory(nextCat);
                          setCustomTitle("");
                          setCustomTarget(getDefaultTargetByCategory(nextCat));
                          setIsManualExerciseInput(false);
                          setIsCategoryDropdownOpen(false);
                          setIsExerciseDropdownOpen(false);
                        }}
                        className={`p-2.5 rounded-2xl border text-left transition-all cursor-pointer ${
                          active
                            ? "bg-emerald-50 border-[#0e4d35] text-[#0e4d35] shadow-2xs"
                            : "bg-stone-50 hover:bg-stone-100 border-stone-200 text-stone-700"
                        }`}
                      >
                        <span className="text-xs font-bold block">
                          {option.label}
                        </span>
                        <span className="text-[9px] text-stone-500 block mt-0.5 leading-tight">
                          {option.desc}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. PILIHAN KATEGORI OTOT SPESIFIK */}
              <div ref={categoryDropdownRef}>
                <label className="text-[11px] font-bold text-stone-700 block mb-1">
                  Kategori Otot
                </label>
                <button
                  type="button"
                  onClick={() => {
                    if (customSessionType === "cardio") return;
                    setIsCategoryDropdownOpen((prev) => !prev);
                    setIsExerciseDropdownOpen(false);
                  }}
                  className={`w-full bg-stone-50 border rounded-2xl px-4 py-2.5 text-xs text-stone-900 font-semibold flex items-center justify-between transition-all ${
                    customSessionType === "cardio"
                      ? "border-emerald-300 bg-emerald-50/60 cursor-default"
                      : isCategoryDropdownOpen
                        ? "border-[#0e4d35] ring-2 ring-[#0e4d35]/15 bg-white cursor-pointer"
                        : "border-stone-200 hover:border-emerald-700 cursor-pointer"
                  }`}
                >
                  <div className="flex items-center space-x-2 truncate">
                    <span className="font-bold text-stone-900">
                      {activeCategoryMeta.label}
                    </span>
                    {activeCategoryMeta.sub && (
                      <span className="text-[11px] text-stone-400 font-medium">
                        · {activeCategoryMeta.sub}
                      </span>
                    )}
                  </div>
                  {customSessionType === "cardio" ? (
                    <span className="text-[10px] font-bold text-[#0e4d35] bg-emerald-100 px-2 py-0.5 rounded-full shrink-0">
                      Terpilih Otomatis
                    </span>
                  ) : (
                    <svg
                      className={`w-4 h-4 text-stone-500 shrink-0 transition-transform duration-200 ${
                        isCategoryDropdownOpen
                          ? "rotate-180 text-[#0e4d35]"
                          : ""
                      }`}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M19 9l-7 7-7-7"
                      />
                    </svg>
                  )}
                </button>

                {isCategoryDropdownOpen && customSessionType !== "cardio" && (
                  <div className="mt-2 bg-stone-50/90 border border-stone-200 rounded-2xl p-2 grid grid-cols-2 gap-1.5">
                    {filteredMuscleCategories.map((catObj) => {
                      const isSelected = customCategory === catObj.id;
                      return (
                        <button
                          key={catObj.id}
                          type="button"
                          onClick={() => {
                            setCustomCategory(catObj.id);
                            setCustomTitle("");
                            setCustomTarget(
                              getDefaultTargetByCategory(catObj.id),
                            );
                            setIsManualExerciseInput(false);
                            setIsCategoryDropdownOpen(false);
                            setIsExerciseDropdownOpen(true);
                          }}
                          className={`px-3 py-2 rounded-xl text-left transition-colors cursor-pointer flex items-center justify-between gap-1 ${
                            isSelected
                              ? "bg-[#0e4d35] text-white shadow-2xs"
                              : "bg-white hover:bg-[#0e4d35] text-stone-800 hover:text-white border border-stone-200/70"
                          }`}
                        >
                          <div className="min-w-0">
                            <span className="text-xs font-bold block truncate">
                              {catObj.label}
                            </span>
                            <span
                              className={`text-[9px] block truncate ${
                                isSelected ? "text-emerald-200" : "opacity-70"
                              }`}
                            >
                              {catObj.sub}
                            </span>
                          </div>
                          {isSelected && (
                            <span className="text-xs shrink-0">✓</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 3. PILIH NAMA GERAKAN ATAU ALAT */}
              <div ref={exerciseDropdownRef}>
                <label className="text-[11px] font-bold text-stone-700 block mb-1">
                  Nama Gerakan atau Alat *
                </label>

                <button
                  type="button"
                  onClick={() => {
                    setIsExerciseDropdownOpen((prev) => !prev);
                    setIsCategoryDropdownOpen(false);
                  }}
                  className={`w-full bg-stone-50 border rounded-2xl px-4 py-2.5 text-xs font-semibold flex items-center justify-between transition-all cursor-pointer ${
                    isExerciseDropdownOpen
                      ? "border-[#0e4d35] ring-2 ring-[#0e4d35]/15 bg-white"
                      : "border-stone-200 hover:border-emerald-700"
                  }`}
                >
                  <span
                    className={
                      customTitle || isManualExerciseInput
                        ? "text-stone-900 truncate"
                        : "text-stone-400 font-medium"
                    }
                  >
                    {isManualExerciseInput
                      ? "✍️ Ketik nama gerakan sendiri"
                      : customTitle ||
                        `Pilih gerakan ${activeCategoryMeta.label} (${currentPresetList.length} tersedia)...`}
                  </span>
                  <svg
                    className={`w-4 h-4 text-stone-500 shrink-0 ml-2 transition-transform duration-200 ${
                      isExerciseDropdownOpen ? "rotate-180 text-[#0e4d35]" : ""
                    }`}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M19 9l-7 7-7-7"
                    />
                  </svg>
                </button>

                {isExerciseDropdownOpen && (
                  <div className="mt-2 bg-stone-50/90 border border-stone-200 rounded-2xl p-1.5 space-y-1 max-h-56 overflow-y-auto overscroll-contain [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-stone-300">
                    {currentPresetList.map((preset) => {
                      const isSelected =
                        !isManualExerciseInput && customTitle === preset.name;
                      return (
                        <button
                          key={preset.name}
                          type="button"
                          onClick={() => {
                            setIsManualExerciseInput(false);
                            setCustomTitle(preset.name);
                            setCustomTarget(
                              preset.target ||
                                getDefaultTargetByCategory(customCategory),
                            );
                            setIsExerciseDropdownOpen(false);
                          }}
                          className={`w-full px-3.5 py-2.5 rounded-xl text-left transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                            isSelected
                              ? "bg-[#0e4d35] text-white shadow-2xs"
                              : "bg-white hover:bg-[#0e4d35] text-stone-800 hover:text-white border border-stone-200/60"
                          }`}
                        >
                          <div className="min-w-0">
                            <span className="text-xs font-bold block truncate">
                              {preset.name}
                            </span>
                            <span
                              className={`text-[10px] block truncate ${
                                isSelected ? "text-emerald-200" : "opacity-75"
                              }`}
                            >
                              {preset.target}
                            </span>
                          </div>
                          {isSelected && (
                            <span className="text-xs shrink-0">✓</span>
                          )}
                        </button>
                      );
                    })}

                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setIsManualExerciseInput(true);
                          setCustomTitle("");
                          setCustomTarget(
                            getDefaultTargetByCategory(customCategory),
                          );
                          setIsExerciseDropdownOpen(false);
                        }}
                        className="w-full px-3.5 py-2.5 rounded-xl text-xs font-bold bg-emerald-50 text-[#0e4d35] hover:bg-[#0e4d35] hover:text-white border border-emerald-200 flex items-center justify-between transition-colors cursor-pointer"
                      >
                        <span>+ Ketik nama gerakan sendiri...</span>
                        <span>✍️</span>
                      </button>
                    </div>
                  </div>
                )}

                {isManualExerciseInput && (
                  <input
                    type="text"
                    required
                    autoFocus
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    placeholder="Ketik nama gerakan atau alat..."
                    className="w-full mt-2 bg-white border border-[#0e4d35] rounded-2xl px-4 py-2.5 text-xs text-stone-900 font-semibold focus:outline-none"
                  />
                )}
              </div>

              {/* 4. TARGET OTOT / KETERANGAN (TERISI OTOMATIS SESUAI KATEGORI OTOT) */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-bold text-stone-700">
                    Target Otot / Keterangan
                  </label>
                  <span className="text-[10px] font-bold text-[#0e4d35] bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                    ✓ Otomatis dari Kategori Otot
                  </span>
                </div>
                <input
                  type="text"
                  value={customTarget}
                  onChange={(e) => setCustomTarget(e.target.value)}
                  placeholder="Terisi otomatis sesuai kategori otot..."
                  className="w-full bg-emerald-50/40 border border-emerald-200 rounded-2xl px-4 py-2.5 text-xs text-stone-900 font-semibold focus:outline-none focus:border-[#0e4d35] focus:bg-white"
                />
              </div>

              {/* 5. PILIHAN TAMBAHKAN LANGSUNG KE JADWAL & PILIH HARI */}
              <div className="bg-stone-50 border border-stone-200/80 rounded-2xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-bold text-stone-900 block">
                      Tambahkan Langsung ke Jadwal
                    </span>
                    <span className="text-[10px] text-stone-500 block">
                      Pilih hari agar langsung masuk ke Jadwal Saya
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAddToScheduleDirect((prev) => !prev)}
                    className={`w-10 h-5.5 rounded-full transition-colors p-0.5 cursor-pointer shrink-0 ${
                      addToScheduleDirect ? "bg-[#0e4d35]" : "bg-stone-300"
                    }`}
                  >
                    <div
                      className={`w-4.5 h-4.5 rounded-full bg-white shadow-2xs transition-transform ${
                        addToScheduleDirect
                          ? "translate-x-4.5"
                          : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>

                {addToScheduleDirect && (
                  <div className="pt-2 border-t border-stone-200/70 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold text-stone-500 uppercase">
                        Pilih Hari ({customScheduleDays.length} dipilih)
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setCustomScheduleDays(
                            customScheduleDays.length === DAYS_OF_WEEK.length
                              ? []
                              : [...DAYS_OF_WEEK],
                          )
                        }
                        className="text-[10px] font-bold text-[#0e4d35] hover:underline cursor-pointer"
                      >
                        {customScheduleDays.length === DAYS_OF_WEEK.length
                          ? "Reset Hari"
                          : "Pilih Semua"}
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5">
                      {DAYS_OF_WEEK.map((day) => {
                        const isPicked = customScheduleDays.includes(day);
                        return (
                          <button
                            key={`custom-day-${day}`}
                            type="button"
                            onClick={() => toggleCustomScheduleDay(day)}
                            className={`py-1.5 px-2.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                              isPicked
                                ? "bg-[#0e4d35] text-white border-[#0e4d35]"
                                : "bg-white hover:bg-stone-100 text-stone-700 border-stone-200"
                            }`}
                          >
                            {day}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="pt-2 flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setIsCategoryDropdownOpen(false);
                  setIsExerciseDropdownOpen(false);
                  setShowCustomModal(false);
                }}
                className="flex-1 bg-stone-100 hover:bg-stone-200 text-stone-800 font-bold text-xs py-3 rounded-xl transition-all cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={
                  !customTitle.trim() ||
                  (addToScheduleDirect && customScheduleDays.length === 0)
                }
                className={`flex-1 font-bold text-xs py-3 rounded-xl transition-all ${
                  customTitle.trim() &&
                  (!addToScheduleDirect || customScheduleDays.length > 0)
                    ? "bg-[#0e4d35] hover:bg-[#093625] text-white cursor-pointer"
                    : "bg-stone-200 text-stone-400 cursor-not-allowed"
                }`}
              >
                {addToScheduleDirect && customScheduleDays.length > 0
                  ? "Simpan & Jadwalkan"
                  : "Simpan ke Katalog"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL PILIH HARI SAAT KLIK + JADWAL (SENIN - SABTU) */}
      {scheduleTargetWorkout && (
        <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-stone-100">
            <div className="flex items-start justify-between gap-3 border-b border-stone-100 pb-3">
              <div>
                <span className="text-[10px] font-bold text-emerald-800 uppercase tracking-widest block">
                  ATUR HARI LATIHAN
                </span>
                <h3 className="text-lg font-serif font-bold text-stone-900 leading-snug">
                  {scheduleTargetWorkout.title}
                </h3>
                <p className="text-[11px] text-stone-500 mt-0.5">
                  Pilih hari (Senin – Sabtu) untuk memasukkan latihan ini ke
                  jadwalmu:
                </p>
              </div>
              <button
                type="button"
                onClick={() => setScheduleTargetWorkout(null)}
                className="w-8 h-8 rounded-full bg-stone-100 text-stone-500 hover:bg-stone-200 flex items-center justify-center font-bold cursor-pointer shrink-0"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {DAYS_OF_WEEK.map((day) => {
                const dayItems = userSchedule[day] || [];
                const isSelectedOnDay = dayItems.some(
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
                    className={`p-3 rounded-2xl border text-left transition-all cursor-pointer flex items-center justify-between ${
                      isSelectedOnDay
                        ? "bg-emerald-50 border-[#0e4d35] text-[#0e4d35] shadow-2xs"
                        : "bg-stone-50 hover:bg-stone-100 border-stone-200/80 text-stone-700"
                    }`}
                  >
                    <div>
                      <span className="text-xs font-bold block">{day}</span>
                      <span className="text-[10px] text-stone-400 font-medium block">
                        {dayItems.length} latihan
                      </span>
                    </div>
                    <span
                      className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${
                        isSelectedOnDay
                          ? "bg-[#0e4d35] text-white"
                          : "bg-white border border-stone-300 text-transparent"
                      }`}
                    >
                      ✓
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="pt-1 flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setScheduleTargetWorkout(null);
                  setShowScheduleModal(true);
                }}
                className="flex-1 bg-stone-100 hover:bg-stone-200 text-stone-800 font-bold text-xs py-3 rounded-xl transition-all cursor-pointer"
              >
                Lihat Jadwal Saya
              </button>
              <button
                type="button"
                onClick={() => setScheduleTargetWorkout(null)}
                className="flex-1 bg-[#0e4d35] hover:bg-[#093625] text-white font-bold text-xs py-3 rounded-xl transition-all cursor-pointer"
              >
                Selesai
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL JADWAL LATIHAN SAYA PER HARI (SENIN - SABTU) */}
      {showScheduleModal && (
        <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl border border-stone-100 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div>
                <h3 className="text-lg font-serif font-bold text-stone-900">
                  Jadwal Latihan Saya
                </h3>
                <span className="text-[10px] text-stone-400 font-bold uppercase">
                  Pilih Hari (Senin – Sabtu) · Gunakan ↑ / ↓ untuk Mengurutkan
                </span>
              </div>
              <button
                onClick={() => setShowScheduleModal(false)}
                className="w-8 h-8 rounded-full bg-stone-100 text-stone-500 hover:bg-stone-200 flex items-center justify-center font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
              {DAYS_OF_WEEK.map((day) => {
                const count = (userSchedule[day] || []).length;
                const isActive = selectedScheduleDay === day;

                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => setSelectedScheduleDay(day)}
                    className={`py-2 px-2 rounded-xl text-center border transition-all cursor-pointer ${
                      isActive
                        ? "bg-[#0e4d35] text-white border-[#0e4d35] shadow-2xs"
                        : "bg-stone-50 hover:bg-stone-100 text-stone-700 border-stone-200/80"
                    }`}
                  >
                    <span className="text-xs font-bold block">{day}</span>
                    <span
                      className={`text-[10px] font-semibold block ${
                        isActive ? "text-emerald-200" : "text-stone-400"
                      }`}
                    >
                      {count} latihan
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="overflow-y-auto space-y-2 pr-1 flex-1">
              {(userSchedule[selectedScheduleDay] || []).length === 0 ? (
                <div className="text-center py-8 space-y-2 bg-stone-50/70 rounded-2xl border border-dashed border-stone-200 px-4">
                  <span className="text-3xl block">📅</span>
                  <h4 className="text-xs font-bold text-stone-800">
                    Jadwal hari {selectedScheduleDay} masih kosong
                  </h4>
                  <p className="text-[11px] text-stone-500 font-medium">
                    Klik tombol "+ Jadwal" pada kartu alat atau latihan kustom
                    lalu pilih hari {selectedScheduleDay}.
                  </p>
                </div>
              ) : (
                (userSchedule[selectedScheduleDay] || []).map((item, idx) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 bg-stone-50 p-3 rounded-2xl border border-stone-200/80"
                  >
                    <div className="flex items-center space-x-3 min-w-0">
                      <span className="w-6 h-6 rounded-full bg-[#0e4d35] text-white flex items-center justify-center font-bold text-xs shrink-0">
                        {idx + 1}
                      </span>
                      <div className="truncate">
                        <h4 className="text-xs font-bold text-stone-900 truncate">
                          {item.title}
                        </h4>
                        <span className="text-[10px] text-stone-500 block truncate">
                          {item.category} · {item.target}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center space-x-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setShowScheduleModal(false);
                          handleStartWorkout(item, selectedScheduleDay);
                        }}
                        className="bg-[#0e4d35] hover:bg-[#093625] text-white text-[10px] font-bold px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer mr-0.5"
                      >
                        Mulai
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleMoveSchedule(selectedScheduleDay, idx, -1)
                        }
                        disabled={idx === 0}
                        title="Geser ke atas"
                        className={`w-7 h-7 rounded-lg border text-xs font-bold flex items-center justify-center transition-colors ${
                          idx === 0
                            ? "bg-stone-100 text-stone-300 border-stone-200/60 cursor-not-allowed"
                            : "bg-white hover:bg-emerald-50 text-stone-700 border-stone-200 cursor-pointer"
                        }`}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleMoveSchedule(selectedScheduleDay, idx, 1)
                        }
                        disabled={
                          idx ===
                          (userSchedule[selectedScheduleDay] || []).length - 1
                        }
                        title="Geser ke bawah"
                        className={`w-7 h-7 rounded-lg border text-xs font-bold flex items-center justify-center transition-colors ${
                          idx ===
                          (userSchedule[selectedScheduleDay] || []).length - 1
                            ? "bg-stone-100 text-stone-300 border-stone-200/60 cursor-not-allowed"
                            : "bg-white hover:bg-emerald-50 text-stone-700 border-stone-200 cursor-pointer"
                        }`}
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          toggleWorkoutOnDay(selectedScheduleDay, item)
                        }
                        className="text-xs text-red-600 hover:text-red-800 font-bold px-2 py-1 cursor-pointer"
                      >
                        Hapus
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowScheduleModal(false)}
              className="w-full bg-[#0e4d35] hover:bg-[#093625] text-white font-bold text-xs py-3 rounded-xl transition-all cursor-pointer"
            >
              Selesai & Tutup Jadwal
            </button>
          </div>
        </div>
      )}

      {/* MODAL RIWAYAT SESI LATIHAN */}
      {showHistoryModal && (
        <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl border border-stone-100 max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div>
                <h3 className="text-lg font-serif font-bold text-stone-900">
                  Riwayat Sesi Latihan
                </h3>
                <span className="text-[10px] text-stone-400 font-bold uppercase">
                  Tersimpan & Tersinkron ke Akun Pengguna
                </span>
              </div>
              <button
                onClick={() => setShowHistoryModal(false)}
                className="w-8 h-8 rounded-full bg-stone-100 text-stone-500 hover:bg-stone-200 flex items-center justify-center font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="overflow-y-auto space-y-3 pr-1 flex-1">
              {workoutHistory.length === 0 ? (
                <div className="text-center py-10 space-y-2">
                  <span className="text-3xl block">🏋️‍♂️</span>
                  <p className="text-xs text-stone-500 font-medium">
                    Belum ada riwayat latihan yang disimpan.
                  </p>
                </div>
              ) : (
                workoutHistory.map((item) => (
                  <div
                    key={item.id}
                    className="bg-stone-50 rounded-2xl p-4 border border-stone-200/80 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <h4 className="text-sm font-bold text-stone-900">
                        {item.title}
                      </h4>
                      <span className="text-[10px] bg-emerald-100 text-emerald-900 font-bold px-2.5 py-0.5 rounded-full">
                        {item.date}
                      </span>
                    </div>

                    <div className="flex items-center space-x-3 text-xs text-stone-600 font-semibold flex-wrap gap-y-1">
                      <span>⏱️ {item.duration}</span>
                      {item.calories > 0 && (
                        <>
                          <span>•</span>
                          <span>{item.calories} kkal</span>
                        </>
                      )}
                      {item.rounds > 0 && (
                        <>
                          <span>•</span>
                          <span>🔁 {item.rounds} ronde</span>
                        </>
                      )}
                      {item.totalVolume > 0 && (
                        <>
                          <span>•</span>
                          <span>🏋️ {item.totalVolume.toLocaleString()} kg</span>
                        </>
                      )}
                      {item.bestWeight !== undefined &&
                        item.bestReps !== undefined && (
                          <>
                            <span>•</span>
                            <span>
                              🎯 Terbaik: {item.bestWeight} kg × {item.bestReps}{" "}
                              reps
                            </span>
                          </>
                        )}
                      {item.totalSets > 1 && item.sessionMode !== "other" && (
                        <>
                          <span>•</span>
                          <span>
                            ✅ {item.setsCompleted}/{item.totalSets} set
                          </span>
                        </>
                      )}
                    </div>

                    {item.note && (
                      <p className="text-[11px] text-stone-500 bg-white p-2 rounded-xl border border-stone-100 font-medium italic">
                        "{item.note}"
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>

            {workoutHistory.length > 0 && (
              <button
                onClick={async () => {
                  if (confirm("Hapus seluruh riwayat latihan tersimpan?")) {
                    setWorkoutHistory([]);
                    localStorage.removeItem(
                      `gym_workout_history_${accountKey}`,
                    );
                    localStorage.removeItem(`gym_progress_logs_${accountKey}`);
                    await syncTrainingDataToCloud({ workout_history: [] });
                    try {
                      const {
                        data: { user },
                      } = await supabase.auth.getUser();
                      if (user) {
                        await supabase
                          .from("workout_progress_logs")
                          .delete()
                          .eq("user_id", user.id);
                      }
                    } catch (err) {
                      console.error(
                        "Gagal menghapus progres dari Supabase:",
                        err,
                      );
                    }
                  }
                }}
                className="w-full bg-red-50 hover:bg-red-100 text-red-700 font-bold text-xs py-2.5 rounded-xl border border-red-200 transition-colors cursor-pointer"
              >
                Hapus Semua Riwayat
              </button>
            )}
          </div>
        </div>
      )}

      {/* MODAL KONFIRMASI SELESAIKAN LATIHAN HARI INI */}
      {showCompleteTodayModal && (
        <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 space-y-5 shadow-2xl border border-stone-100 text-center">
            <div className="flex justify-end -mb-2">
              <button
                type="button"
                onClick={() => setShowCompleteTodayModal(false)}
                className="w-8 h-8 rounded-full bg-stone-100 text-stone-500 hover:bg-stone-200 flex items-center justify-center font-bold text-xs cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-2">
              <span className="text-[10px] font-bold text-emerald-800 uppercase tracking-widest block">
                KONFIRMASI SESI HARIAN
              </span>
              <h3 className="text-xl font-serif font-bold text-stone-900 leading-snug">
                {isTodayCompleted
                  ? "Batalkan status latihan hari ini?"
                  : "Apakah Anda yakin selesaikan latihan hari ini?"}
              </h3>
              <p className="text-xs text-stone-500 leading-relaxed">
                {isTodayCompleted
                  ? "Tanda selesai hari ini pada kartu Konsistensi Latihan di Beranda akan dikembalikan menjadi belum selesai."
                  : "Progres hari ini akan langsung ditandai selesai (✓) dan menambah hitungan hari beruntun di Beranda."}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setShowCompleteTodayModal(false)}
                className="w-full bg-stone-100 hover:bg-stone-200 text-stone-800 font-bold text-xs py-3 rounded-2xl transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmToggleCompleteToday}
                className={`w-full font-bold text-xs py-3 rounded-2xl shadow-sm transition-all cursor-pointer ${
                  isTodayCompleted
                    ? "bg-red-600 hover:bg-red-700 text-white"
                    : "bg-[#0e4d35] hover:bg-[#093625] text-white"
                }`}
              >
                {isTodayCompleted ? "Ya, Batalkan" : "Ya, Selesaikan"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
