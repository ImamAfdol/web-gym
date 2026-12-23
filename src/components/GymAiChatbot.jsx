import { useState, useEffect, useRef, useCallback } from "react";
import { supabase } from "../lib/supabaseClient";

// ==================== KONFIGURASI CHATBOT (CUKUP UBAH DI SINI) ====================
const EDGE_FUNCTION_NAME = "gym-ai-chat";
const LOGO_SRC = "/logo-gym.jpg";
const MAX_INPUT_LENGTH = 500;
const MAX_SAVED_MESSAGES = 60;
const MAX_CONTEXT_MESSAGES = 8;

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
        const isDayTitle = /^Hari\s+\d+/i.test(trimmedLine);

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
  const [chatMessages, setChatMessages] = useState(DEFAULT_CHAT_MESSAGES);
  const [chatInput, setChatInput] = useState("");
  const [isChatLoading, setIsChatLoading] = useState(false);
  const [remainingQuota, setRemainingQuota] = useState(null);

  const chatEndRef = useRef(null);
  const isMountedRef = useRef(true);
  const hasSentMessageRef = useRef(false);

  const isFreeUser = !isAdmin && !isVip;

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Tutup panel otomatis jika akses VIP habis atau akun dibekukan saat tab terbuka
  useEffect(() => {
    if (isFreeUser || isSuspended) {
      setIsChatOpen(false);
    }
  }, [isFreeUser, isSuspended]);

  // Muat riwayat chat milik user aktif dari Supabase
  useEffect(() => {
    if (!userId) {
      setChatMessages(DEFAULT_CHAT_MESSAGES);
      setRemainingQuota(null);
      return;
    }

    let isCancelled = false;

    const loadChatHistory = async () => {
      try {
        const { data, error } = await supabase
          .from("user_home_states")
          .select("chat_messages")
          .eq("user_id", userId)
          .maybeSingle();

        if (isCancelled || hasSentMessageRef.current) return;

        if (error) {
          console.error(
            "Gagal memuat riwayat chatbot dari Supabase:",
            error.message,
          );
          return;
        }

        if (
          Array.isArray(data?.chat_messages) &&
          data.chat_messages.length > 0
        ) {
          setChatMessages(data.chat_messages);
        } else {
          setChatMessages(DEFAULT_CHAT_MESSAGES);
        }
      } catch (err) {
        if (!isCancelled) {
          console.error("Error memuat riwayat chatbot:", err);
        }
      }
    };

    loadChatHistory();

    return () => {
      isCancelled = true;
    };
  }, [userId]);

  const persistMessages = useCallback(
    async (messages) => {
      if (!userId) return;
      const trimmedMessages = Array.isArray(messages)
        ? messages.slice(-MAX_SAVED_MESSAGES)
        : [];

      const { error } = await supabase.from("user_home_states").upsert(
        {
          user_id: userId,
          chat_messages: trimmedMessages,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" },
      );

      if (error) {
        console.error(
          "Gagal menyimpan riwayat chatbot ke Supabase:",
          error.message,
        );
      }
    },
    [userId],
  );

  useEffect(() => {
    if (isChatOpen) {
      chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [chatMessages, isChatLoading, isChatOpen]);

  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (isSuspended) {
      setIsChatOpen(false);
      return;
    }
    if (isFreeUser) {
      setIsChatOpen(false);
      onRequireUpgrade?.();
      return;
    }
    if (!chatInput.trim() || isChatLoading || !userId) return;

    const userText = chatInput.trim().slice(0, MAX_INPUT_LENGTH);
    setChatInput("");
    hasSentMessageRef.current = true;

    // Kirim hanya beberapa pesan terakhir (sebelum pesan baru) untuk konteks AI
    const historyPayload = chatMessages.slice(-MAX_CONTEXT_MESSAGES);

    const messagesWithUser = [
      ...chatMessages,
      { sender: "user", text: userText },
    ];
    setChatMessages(messagesWithUser);
    void persistMessages(messagesWithUser);
    setIsChatLoading(true);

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

      const aiReply =
        String(data?.reply || "").trim() ||
        "Maaf, tidak dapat memproses jawaban saat ini.";

      const nextMessages = [
        ...messagesWithUser,
        { sender: "ai", text: aiReply },
      ];
      if (isMountedRef.current) {
        setChatMessages(nextMessages);
      }
      void persistMessages(nextMessages);
    } catch (error) {
      if (!isMountedRef.current) return;
      console.error("Global Chatbot Error:", error);

      const errorMsg =
        error?.message && !/failed to send|edge function/i.test(error.message)
          ? error.message
          : "Maaf, terjadi kendala koneksi ke server AI. Silakan coba beberapa saat lagi.";

      // Sengaja tidak disimpan ke Supabase agar riwayat tetap bersih
      setChatMessages((prev) => [...prev, { sender: "ai", text: errorMsg }]);
    } finally {
      if (isMountedRef.current) {
        setIsChatLoading(false);
      }
    }
  };

  return (
    <div className="fixed bottom-5 right-4 sm:bottom-6 sm:right-6 z-50 font-sans-clean">
      {!isChatOpen && (
        <button
          type="button"
          onClick={() => {
            if (isFreeUser) {
              onRequireUpgrade?.();
              return;
            }
            setIsChatOpen(true);
          }}
          className="w-14 h-14 rounded-full bg-white hover:bg-emerald-50 border border-emerald-900/10 shadow-lg flex items-center justify-center p-2 overflow-hidden transition-all duration-300 hover:scale-105 cursor-pointer"
          title={
            isFreeUser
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
      )}

      {isChatOpen && !isFreeUser && (
        <div className="w-[calc(100vw-2rem)] sm:w-96 max-w-sm bg-white/55 backdrop-blur-xl border border-white/80 shadow-[0_20px_50px_rgba(16,42,32,0.18)] rounded-3xl overflow-hidden flex flex-col h-[min(480px,calc(100vh-6.5rem))] sm:h-[480px] animate-in slide-in-from-bottom-5 duration-200">
          <div className="bg-[#3A6353] border-b border-white/25 text-white p-4 flex items-center justify-between">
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
            <button
              type="button"
              onClick={() => setIsChatOpen(false)}
              className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-xs font-bold transition-colors cursor-pointer"
            >
              ✕
            </button>
          </div>

          <div className="flex-1 p-4 overflow-y-auto glass-scroll space-y-3 bg-transparent text-xs">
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
            <div ref={chatEndRef} />
          </div>

          <form
            onSubmit={handleSendMessage}
            className="p-3 bg-white/95 border-t border-stone-200/70 flex gap-2"
          >
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              maxLength={MAX_INPUT_LENGTH}
              disabled={isChatLoading}
              placeholder="Tanyakan jadwal gym, gerakan..."
              className="flex-1 bg-white/80 backdrop-blur-sm border border-white/80 rounded-xl px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#4E7A69]/50 font-medium disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={isChatLoading || !chatInput.trim()}
              className="bg-[#3A6353] hover:bg-[#2E5043] text-white font-extrabold text-xs px-3.5 py-2 rounded-xl transition-all disabled:opacity-50 cursor-pointer"
            >
              ➔
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
