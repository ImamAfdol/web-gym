import { useState, useEffect, useRef, useCallback } from "react";
import { supabase } from "../lib/supabaseClient";

// ==================== KONFIGURASI CHATBOT (CUKUP UBAH DI SINI) ====================
const EDGE_FUNCTION_NAME = "gym-ai-chat";
const LOGO_SRC = "/logo-gym.jpg";
const MAX_INPUT_LENGTH = 500;
const MAX_SAVED_MESSAGES = 60;
const MAX_CONTEXT_MESSAGES = 8;

const getTodayWIB = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

const DEFAULT_CHAT_MESSAGES = [
  {
    sender: "ai",
    text: "Halo! Saya GYM AI Coach. Ada yang bisa saya bantu terkait jadwal latihan, teknik gerakan, atau tips kebugaran umum?",
  },
];

const FormatChatMessage = ({ text }) => {
  const lines = String(text).split("\n");

  const formatInlineMarkdown = (line) =>
    line.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).map((part, partIndex) => {
      if (part.startsWith("**") && part.endsWith("**")) {
        return <strong key={partIndex}>{part.slice(2, -2)}</strong>;
      }
      if (part.startsWith("*") && part.endsWith("*")) {
        return <em key={partIndex}>{part.slice(1, -1)}</em>;
      }
      return part.replace(/\*/g, "");
    });

  return (
    <div className="break-words leading-relaxed space-y-1.5">
      {lines.map((line, lineIndex) => {
        const trimmedLine = line.trim();
        const bulletMatch = trimmedLine.match(/^[*-]\s+(.+)$/);
        const isDayTitle = /^(?:\*\*)?Hari\s+\d+/i.test(trimmedLine);

        if (!trimmedLine) {
          return <div key={lineIndex} className="h-1" />;
        }

        if (bulletMatch) {
          return (
            <div key={lineIndex} className="flex items-start gap-2">
              <span className="shrink-0 mt-0.5">•</span>
              <span>{formatInlineMarkdown(bulletMatch[1])}</span>
            </div>
          );
        }

        return (
          <div
            key={lineIndex}
            className={isDayTitle ? "font-bold mt-3" : "min-h-[1em]"}
          >
            {formatInlineMarkdown(trimmedLine)}
          </div>
        );
      })}
    </div>
  );
};

export default function GymAiChatbot({
  userId,
  isVip,
  isAdmin,
  isSuspended,
  onRequireUpgrade,
}) {
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [shouldRenderPanel, setShouldRenderPanel] = useState(false);
  const [isPanelVisible, setIsPanelVisible] = useState(false);

  const [chatMessages, setChatMessages] = useState(DEFAULT_CHAT_MESSAGES);
  const [chatInput, setChatInput] = useState("");
  const [isChatLoading, setIsChatLoading] = useState(false);
  const [isConfirmClearOpen, setIsConfirmClearOpen] = useState(false);
  const [isClearing, setIsClearing] = useState(false);
  const [clearError, setClearError] = useState("");
  const [remainingQuota, setRemainingQuota] = useState(null);

  const chatPanelRef = useRef(null);
  const chatScrollRef = useRef(null);
  const closeTimerRef = useRef(null);
  const isMountedRef = useRef(true);
  const isChatLoadingRef = useRef(false);
  const isClearingRef = useRef(false);
  const syncVersionRef = useRef(0);
  const chatPersistEpochRef = useRef(0);
  const chatPersistQueueRef = useRef(Promise.resolve());
  const pendingPersistCountRef = useRef(0);
  const quotaDateRef = useRef("");

  const applyRemainingQuota = useCallback((remaining, serverDate) => {
    if (typeof remaining === "number" && Number.isFinite(remaining)) {
      quotaDateRef.current = serverDate || getTodayWIB();
      setRemainingQuota(remaining);
    }
  }, []);

  const isFreeUser = !isAdmin && !isVip;
  const hasConversation =
    chatMessages.length > 1 ||
    (chatMessages.length === 1 &&
      chatMessages[0]?.text !== DEFAULT_CHAT_MESSAGES[0].text);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  // Tutup panel otomatis jika akses VIP habis atau akun dibekukan saat tab terbuka
  useEffect(() => {
    if (isFreeUser || isSuspended) {
      setIsChatOpen(false);
      setIsConfirmClearOpen(false);
      setClearError("");
    }
  }, [isFreeUser, isSuspended]);

  // Animasi buka & tutup chatbot yang mulus tanpa plugin tambahan
  useEffect(() => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }

    if (isChatOpen && !isFreeUser && !isSuspended) {
      setShouldRenderPanel(true);
      let raf1 = 0;
      let raf2 = 0;
      raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => {
          if (isMountedRef.current) {
            setIsPanelVisible(true);
          }
        });
      });
      return () => {
        cancelAnimationFrame(raf1);
        cancelAnimationFrame(raf2);
      };
    }

    setIsPanelVisible(false);
    closeTimerRef.current = setTimeout(() => {
      if (isMountedRef.current) {
        setShouldRenderPanel(false);
      }
    }, 260);

    return () => {
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };
  }, [isChatOpen, isFreeUser, isSuspended]);

  // Pisahkan scrolling chatbot dari halaman belakang
  useEffect(() => {
    if (!shouldRenderPanel || !isChatOpen || isFreeUser || isSuspended) return;
    const panel = chatPanelRef.current;
    const scrollEl = chatScrollRef.current;
    if (!panel) return;

    const handleWheel = (e) => {
      if (
        !scrollEl ||
        !(e.target instanceof Node) ||
        !scrollEl.contains(e.target)
      ) {
        e.preventDefault();
        return;
      }

      const { scrollTop, scrollHeight, clientHeight } = scrollEl;
      const isScrollable = scrollHeight > clientHeight + 1;
      const atTop = scrollTop <= 0 && e.deltaY < 0;
      const atBottom =
        Math.ceil(scrollTop + clientHeight) >= scrollHeight && e.deltaY > 0;

      if (!isScrollable || atTop || atBottom) {
        e.preventDefault();
      }
    };

    panel.addEventListener("wheel", handleWheel, { passive: false });

    // Di layar HP, kunci scroll halaman belakang selama chatbot terbuka
    const isMobile = window.innerWidth < 640;
    const prevBodyOverflow = document.body.style.overflow;
    if (isMobile) {
      document.body.style.overflow = "hidden";
    }
    return () => {
      panel.removeEventListener("wheel", handleWheel);
      if (isMobile) {
        document.body.style.overflow = prevBodyOverflow;
      }
    };
  }, [shouldRenderPanel, isChatOpen, isFreeUser, isSuspended]);

  // Ambil riwayat chat dari Supabase (otomatis sinkron lintas device & browser)
  const loadChatHistory = useCallback(async () => {
    if (
      !userId ||
      isChatLoadingRef.current ||
      isClearingRef.current ||
      pendingPersistCountRef.current > 0
    ) {
      return;
    }

    const requestVersion = syncVersionRef.current;

    try {
      const { data, error } = await supabase
        .from("user_home_states")
        .select("chat_messages")
        .eq("user_id", userId)
        .maybeSingle();

      if (
        !isMountedRef.current ||
        requestVersion !== syncVersionRef.current ||
        isChatLoadingRef.current ||
        isClearingRef.current ||
        pendingPersistCountRef.current > 0
      ) {
        return;
      }

      if (error) {
        console.error(
          "Gagal memuat riwayat chatbot dari Supabase:",
          error.message,
        );
        return;
      }

      const safeMessages = Array.isArray(data?.chat_messages)
        ? data.chat_messages
            .filter(
              (msg) =>
                msg &&
                typeof msg === "object" &&
                typeof msg.text === "string" &&
                msg.text.trim() &&
                !msg.isError,
            )
            .map(({ sender, text }) => ({
              sender: sender === "user" ? "user" : "ai",
              text,
            }))
        : [];

      if (safeMessages.length > 0) {
        setChatMessages(safeMessages);
      } else {
        setChatMessages(DEFAULT_CHAT_MESSAGES);
      }
    } catch (err) {
      if (isMountedRef.current && requestVersion === syncVersionRef.current) {
        console.error("Error memuat riwayat chatbot:", err);
      }
    }
  }, [userId]);
  // Reset state saat logout/ganti akun & muat riwayat akun aktif
  useEffect(() => {
    syncVersionRef.current += 1;
    chatPersistEpochRef.current += 1;
    pendingPersistCountRef.current = 0;
    quotaDateRef.current = "";
    isChatLoadingRef.current = false;
    isClearingRef.current = false;
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setIsChatOpen(false);
    setIsPanelVisible(false);
    setShouldRenderPanel(false);
    setIsChatLoading(false);
    setIsClearing(false);
    setIsConfirmClearOpen(false);
    setClearError("");
    setChatInput("");
    setChatMessages(DEFAULT_CHAT_MESSAGES);
    setRemainingQuota(null);

    if (!userId) {
      return;
    }

    void loadChatHistory();
  }, [userId, loadChatHistory]);

  // Sinkronkan ulang saat panel dibuka atau saat kembali ke tab browser ini
  useEffect(() => {
    if (!isChatOpen || !userId || isFreeUser || isSuspended) return;

    const resetStaleQuota = () => {
      if (quotaDateRef.current && quotaDateRef.current !== getTodayWIB()) {
        quotaDateRef.current = "";
        setRemainingQuota(null);
      }
    };

    resetStaleQuota();
    void loadChatHistory();

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        resetStaleQuota();
        void loadChatHistory();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [isChatOpen, userId, isFreeUser, isSuspended, loadChatHistory]);

  const persistMessages = useCallback(
    (messages, expectedEpoch) => {
      if (!userId) return Promise.resolve({ error: null });
      const epoch = expectedEpoch ?? chatPersistEpochRef.current;
      const targetUserId = userId;
      const cleanMessages = (Array.isArray(messages) ? messages : [])
        .filter(
          (msg) =>
            msg &&
            typeof msg === "object" &&
            typeof msg.text === "string" &&
            msg.text.trim() &&
            !msg.isError,
        )
        .map(({ sender, text }) => ({
          sender: sender === "user" ? "user" : "ai",
          text,
        }));
      const trimmedMessages = cleanMessages.slice(-MAX_SAVED_MESSAGES);

      if (epoch !== chatPersistEpochRef.current) {
        return Promise.resolve({ error: null });
      }
      pendingPersistCountRef.current += 1;

      const runPersist = async () => {
        if (epoch !== chatPersistEpochRef.current) {
          return { error: null };
        }
        const nowIso = new Date().toISOString();
        try {
          const { data: updatedRows, error: updateError } = await supabase
            .from("user_home_states")
            .update({
              chat_messages: trimmedMessages,
              updated_at: nowIso,
            })
            .eq("user_id", targetUserId)
            .select("user_id");

          let error = updateError;

          if (!updateError && (!updatedRows || updatedRows.length === 0)) {
            const { error: insertError } = await supabase
              .from("user_home_states")
              .upsert(
                {
                  user_id: targetUserId,
                  chat_messages: trimmedMessages,
                  updated_at: nowIso,
                },
                { onConflict: "user_id", ignoreDuplicates: true },
              );

            if (insertError) {
              error = insertError;
            } else {
              const { error: retryUpdateError } = await supabase
                .from("user_home_states")
                .update({
                  chat_messages: trimmedMessages,
                  updated_at: nowIso,
                })
                .eq("user_id", targetUserId);
              error = retryUpdateError;
            }
          }

          if (error) {
            console.error(
              "Gagal menyimpan riwayat chatbot ke Supabase:",
              error.message,
            );
          }

          return { error };
        } catch (err) {
          console.error("Error menyimpan riwayat chatbot:", err);
          return { error: err };
        } finally {
          if (epoch === chatPersistEpochRef.current) {
            pendingPersistCountRef.current = Math.max(
              0,
              pendingPersistCountRef.current - 1,
            );
          }
        }
      };

      const nextTask = chatPersistQueueRef.current.then(runPersist, runPersist);
      chatPersistQueueRef.current = nextTask.catch(() => ({ error: null }));
      return nextTask;
    },
    [userId],
  );

  // Auto-scroll hanya di dalam area chat (tidak menarik halaman belakang)
  useEffect(() => {
    if (shouldRenderPanel && isChatOpen && chatScrollRef.current) {
      chatScrollRef.current.scrollTo({
        top: chatScrollRef.current.scrollHeight,
        behavior: "smooth",
      });
    }
  }, [chatMessages, isChatLoading, shouldRenderPanel, isChatOpen]);

  const handleCloseChat = () => {
    setIsConfirmClearOpen(false);
    setClearError("");
    setIsChatOpen(false);
  };

  // Hapus riwayat chat manual (tidak menyentuh tabel kuota harian ai_chat_daily_usage)
  const handleConfirmClearChat = async () => {
    if (
      isSuspended ||
      isFreeUser ||
      isChatLoadingRef.current ||
      isClearingRef.current ||
      !userId
    ) {
      return;
    }

    const clearVersion = ++syncVersionRef.current;
    const clearEpoch = ++chatPersistEpochRef.current;
    pendingPersistCountRef.current = 0;
    isClearingRef.current = true;
    setIsClearing(true);
    setClearError("");

    try {
      const { error } = await persistMessages([], clearEpoch);

      if (!isMountedRef.current || clearVersion !== syncVersionRef.current) {
        return;
      }

      if (error) {
        setClearError("Gagal menghapus riwayat. Silakan coba lagi.");
        return;
      }

      setChatMessages(DEFAULT_CHAT_MESSAGES);
      setChatInput("");
      setIsConfirmClearOpen(false);
      setClearError("");
      chatScrollRef.current?.scrollTo({ top: 0 });
    } catch (err) {
      if (isMountedRef.current && clearVersion === syncVersionRef.current) {
        console.error("Error menghapus riwayat chatbot:", err);
        setClearError("Terjadi kesalahan koneksi. Silakan coba lagi.");
      }
    } finally {
      if (isMountedRef.current && clearVersion === syncVersionRef.current) {
        isClearingRef.current = false;
        setIsClearing(false);
      }
    }
  };

  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (isSuspended) {
      handleCloseChat();
      return;
    }
    if (isFreeUser) {
      handleCloseChat();
      onRequireUpgrade?.();
      return;
    }
    if (
      !chatInput.trim() ||
      isChatLoadingRef.current ||
      isClearingRef.current ||
      isConfirmClearOpen ||
      !userId
    ) {
      return;
    }

    const userText = chatInput.trim().slice(0, MAX_INPUT_LENGTH);
    setChatInput("");

    const sendVersion = ++syncVersionRef.current;
    const persistEpoch = chatPersistEpochRef.current;
    isChatLoadingRef.current = true;
    setIsChatLoading(true);

    // Kirim hanya beberapa pesan valid terakhir (sebelum pesan baru) untuk konteks AI
    const historyPayload = chatMessages
      .filter((msg) => msg && typeof msg.text === "string" && !msg.isError)
      .slice(-MAX_CONTEXT_MESSAGES)
      .map(({ sender, text }) => ({ sender, text }));

    const messagesWithUser = [
      ...chatMessages,
      { sender: "user", text: userText },
    ];
    setChatMessages(messagesWithUser);

    try {
      const { data, error } = await supabase.functions.invoke(
        EDGE_FUNCTION_NAME,
        {
          body: {
            message: userText,
            history: historyPayload,
          },
        },
      );

      if (!isMountedRef.current || sendVersion !== syncVersionRef.current) {
        return;
      }

      if (error) {
        let serverMessage = null;
        try {
          const errBody = await error.context?.json?.();
          if (!isMountedRef.current || sendVersion !== syncVersionRef.current) {
            return;
          }
          serverMessage = errBody?.error || null;
          applyRemainingQuota(errBody?.remaining, errBody?.serverDate);
        } catch {
          serverMessage = null;
        }
        throw new Error(serverMessage || error.message || "Request gagal.");
      }

      if (data?.error) {
        applyRemainingQuota(data?.remaining, data?.serverDate);
        throw new Error(data.error);
      }

      applyRemainingQuota(data?.remaining, data?.serverDate);

      const rawReply = String(data?.reply || "").trim();
      const aiIsError = Boolean(data?.isError) || !rawReply;
      const aiReply =
        rawReply || "Maaf, tidak dapat memproses jawaban saat ini.";

      const nextMessages = aiIsError
        ? [
            ...messagesWithUser.slice(0, -1),
            { sender: "user", text: userText, isError: true },
            { sender: "ai", text: aiReply, isError: true },
          ]
        : [
            ...messagesWithUser,
            {
              sender: "ai",
              text: aiReply,
            },
          ];
      setChatMessages(nextMessages);
      if (!aiIsError) {
        void persistMessages(nextMessages, persistEpoch);
      }
    } catch (error) {
      if (!isMountedRef.current || sendVersion !== syncVersionRef.current) {
        return;
      }
      console.error("Global Chatbot Error:", error);

      const errorMsg =
        error?.message && !/failed to send|edge function/i.test(error.message)
          ? error.message
          : "Maaf, terjadi kendala koneksi ke server AI. Silakan coba beberapa saat lagi.";

      // Tandai pesan user & pesan error dengan isError agar tidak ikut tersimpan atau dikirim sebagai riwayat yatim ke AI
      setChatMessages([
        ...messagesWithUser.slice(0, -1),
        { sender: "user", text: userText, isError: true },
        { sender: "ai", text: errorMsg, isError: true },
      ]);
    } finally {
      if (isMountedRef.current && sendVersion === syncVersionRef.current) {
        isChatLoadingRef.current = false;
        setIsChatLoading(false);
      }
    }
  };

  return (
    <div className="fixed bottom-5 right-4 sm:bottom-6 sm:right-6 z-50 font-sans-clean">
      {/* Tombol pembuka chatbot */}
      <button
        type="button"
        disabled={isSuspended}
        onClick={() => {
          if (isSuspended) return;
          if (isFreeUser) {
            onRequireUpgrade?.();
            return;
          }
          setIsChatOpen(true);
        }}
        className={`w-14 h-14 rounded-full bg-white hover:bg-emerald-50 border border-emerald-900/10 shadow-lg flex items-center justify-center p-2 overflow-hidden transition-all duration-200 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-white disabled:hover:scale-100 ${
          isChatOpen && !isFreeUser
            ? "opacity-0 scale-75 pointer-events-none"
            : "opacity-100 scale-100 hover:scale-105 active:scale-95"
        }`}
        title={
          isSuspended
            ? "Akses chatbot dibekukan sementara"
            : isFreeUser
              ? "GYM AI Coach (Khusus Member VIP)"
              : "Tanya GYM AI Coach"
        }
      >
        <img
          src={LOGO_SRC}
          alt="GYM AI Coach"
          onError={(e) => {
            e.currentTarget.style.display = "none";
            if (e.currentTarget.nextElementSibling) {
              e.currentTarget.nextElementSibling.style.display = "flex";
            }
          }}
          className="w-full h-full object-contain opacity-100"
        />
        <span
          style={{ display: "none" }}
          className="font-black text-xs tracking-tight text-stone-900 items-center justify-center"
        >
          GYM<span className="text-emerald-500">.</span>
        </span>
      </button>

      {/* Panel chatbot dengan animasi pop-up dari kanan bawah */}
      {shouldRenderPanel && !isFreeUser && (
        <div
          ref={chatPanelRef}
          aria-hidden={!isPanelVisible}
          style={{ transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)" }}
          className={`absolute bottom-0 right-0 origin-bottom-right w-[calc(100vw-2rem)] sm:w-96 max-w-sm bg-white/55 backdrop-blur-xl border border-white/80 shadow-[0_20px_50px_rgba(16,42,32,0.18)] rounded-3xl overflow-hidden overscroll-contain flex flex-col h-[min(480px,calc(100vh-6.5rem))] sm:h-[480px] transition-all duration-300 ${
            isPanelVisible
              ? "opacity-100 translate-y-0 scale-100 pointer-events-auto"
              : "opacity-0 translate-y-5 scale-90 pointer-events-none"
          }`}
        >
          {/* Header */}
          <div className="bg-[#3A6353] border-b border-white/25 text-white p-4 shrink-0 flex items-center justify-between">
            <div className="flex items-center space-x-2.5">
              <div className="w-10 h-10 bg-white rounded-full p-1.5 shrink-0 shadow-sm flex items-center justify-center">
                <img
                  src={LOGO_SRC}
                  alt="Logo GYM"
                  onError={(e) => {
                    e.currentTarget.style.display = "none";
                    if (e.currentTarget.nextElementSibling) {
                      e.currentTarget.nextElementSibling.style.display = "flex";
                    }
                  }}
                  className="w-full h-full object-contain opacity-100"
                />
                <span
                  style={{ display: "none" }}
                  className="font-black text-[10px] tracking-tight text-stone-900 items-center justify-center"
                >
                  GYM<span className="text-emerald-500">.</span>
                </span>
              </div>
              <div>
                <h4 className="text-xs text-white font-bold tracking-wide">
                  GYM AI COACH
                </h4>
                <p className="text-[10px] text-emerald-50 font-medium opacity-100">
                  Online •{" "}
                  {remainingQuota !== null
                    ? `Sisa ${remainingQuota} pesan hari ini`
                    : "Siap membantu"}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  if (isChatLoading || isClearing || !hasConversation) return;
                  setClearError("");
                  setIsConfirmClearOpen(true);
                }}
                disabled={
                  isSuspended || isChatLoading || isClearing || !hasConversation
                }
                title={
                  isChatLoading
                    ? "Tunggu AI selesai membalas"
                    : !hasConversation
                      ? "Belum ada riwayat chat untuk dihapus"
                      : "Hapus riwayat chat"
                }
                aria-label="Hapus riwayat chat"
                className="w-7 h-7 rounded-full bg-white/10 hover:bg-red-500/80 flex items-center justify-center transition-colors disabled:opacity-40 disabled:hover:bg-white/10 disabled:cursor-not-allowed cursor-pointer"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="w-3.5 h-3.5"
                >
                  <path d="M3 6h18" />
                  <path d="M8 6V4h8v2" />
                  <path d="M19 6l-1 14H6L5 6" />
                  <path d="M10 11v6" />
                  <path d="M14 11v6" />
                </svg>
              </button>
              <button
                type="button"
                onClick={handleCloseChat}
                aria-label="Tutup chatbot"
                className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-xs font-bold transition-colors cursor-pointer"
              >
                ✕
              </button>
            </div>
          </div>

          {/* Area pesan */}
          <div
            ref={chatScrollRef}
            className="flex-1 min-h-0 p-4 overflow-y-auto overscroll-contain touch-pan-y glass-scroll space-y-3 bg-transparent text-xs"
          >
            {chatMessages.map((msg, index) => (
              <div
                key={index}
                className={`flex ${
                  msg.sender === "user" ? "justify-end" : "justify-start"
                }`}
              >
                <div
                  className={`max-w-[85%] p-3 rounded-2xl break-words ${
                    msg.sender === "user"
                      ? "bg-[#3A6353] text-white font-medium shadow-sm rounded-br-none"
                      : "bg-white/95 border border-stone-200/80 shadow-sm text-slate-900 rounded-bl-none font-medium"
                  }`}
                >
                  <FormatChatMessage text={msg.text} />
                </div>
              </div>
            ))}

            {isChatLoading && (
              <div className="flex justify-start">
                <div className="bg-white border border-stone-200 text-stone-400 p-2.5 rounded-2xl text-xs animate-pulse">
                  AI sedang mengetik...
                </div>
              </div>
            )}
          </div>

          {/* Form input */}
          <form
            onSubmit={handleSendMessage}
            className="p-3 bg-white/95 border-t border-stone-200/70 shrink-0 flex gap-2"
          >
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              maxLength={MAX_INPUT_LENGTH}
              disabled={
                isSuspended || isChatLoading || isClearing || isConfirmClearOpen
              }
              placeholder="Tanyakan jadwal gym, gerakan..."
              className="flex-1 bg-white/80 backdrop-blur-sm border border-white/80 rounded-xl px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#4E7A69]/50 font-medium disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={
                isSuspended ||
                isChatLoading ||
                isClearing ||
                isConfirmClearOpen ||
                !chatInput.trim()
              }
              className="bg-[#3A6353] hover:bg-[#2E5043] text-white font-extrabold text-xs px-3.5 py-2 rounded-xl transition-all disabled:opacity-50 cursor-pointer"
            >
              ➔
            </button>
          </form>

          {/* Dialog konfirmasi hapus riwayat */}
          <div
            aria-hidden={!isConfirmClearOpen}
            className={`absolute inset-0 z-20 bg-slate-900/25 backdrop-blur-[2px] flex items-center justify-center p-4 transition-opacity duration-200 ${
              isConfirmClearOpen
                ? "opacity-100 pointer-events-auto"
                : "opacity-0 pointer-events-none"
            }`}
          >
            <div
              className={`w-full max-w-[260px] bg-white rounded-2xl shadow-xl border border-stone-200 p-4 text-center space-y-3 transition-all duration-200 ${
                isConfirmClearOpen
                  ? "scale-100 opacity-100"
                  : "scale-95 opacity-0"
              }`}
            >
              <div className="w-10 h-10 mx-auto rounded-full bg-red-50 text-red-600 flex items-center justify-center">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="w-5 h-5"
                >
                  <path d="M3 6h18" />
                  <path d="M8 6V4h8v2" />
                  <path d="M19 6l-1 14H6L5 6" />
                  <path d="M10 11v6" />
                  <path d="M14 11v6" />
                </svg>
              </div>
              <div className="space-y-1">
                <h5 className="text-xs font-bold text-slate-900">
                  Hapus riwayat chat?
                </h5>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Semua pesan akan dihapus dari semua perangkatmu.{" "}
                  <span className="font-semibold text-slate-700">
                    Kuota pesan harian tidak terpengaruh.
                  </span>
                </p>
              </div>
              {clearError && (
                <p className="text-[11px] text-red-600 font-medium">
                  {clearError}
                </p>
              )}
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  tabIndex={isConfirmClearOpen ? 0 : -1}
                  disabled={isClearing}
                  onClick={() => {
                    setIsConfirmClearOpen(false);
                    setClearError("");
                  }}
                  className="flex-1 py-2 rounded-xl border border-stone-200 bg-stone-50 hover:bg-stone-100 text-slate-700 text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  tabIndex={isConfirmClearOpen ? 0 : -1}
                  disabled={isSuspended || isClearing || isChatLoading}
                  onClick={handleConfirmClearChat}
                  className="flex-1 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {isClearing ? "Menghapus..." : "Hapus"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
