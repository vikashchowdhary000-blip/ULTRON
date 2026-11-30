"use client";

import {
  Calendar,
  Mic,
  MicOff,
  Pause,
  Play,
  Radio,
  Send,
  Sparkles,
  Square,
  Sunrise,
  Trash2,
  Volume2,
  VolumeX,
  Video,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  addOrDedupeMemories,
  loadChatHistory,
  loadMemories,
  loadWatchlist,
  saveChatHistory,
  selectRelevantMemories,
} from "@/lib/memory";
import type {
  ChatActionCard,
  ChatMessage,
  GoogleAuthStatus,
  MemoryItem,
  ServiceHealth,
} from "@/lib/types";
import { ChatActionCardView } from "./ChatActionCardView";
import { TopNav } from "./TopNav";
import { type CoreState, UltronCore } from "./UltronCore";

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionResultEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

interface SpeechRecognitionResultEvent {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      0: { transcript: string };
    };
  };
}

type SpeechCtor = new () => SpeechRecognitionInstance;

function getSpeechRecognitionCtor(): SpeechCtor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechCtor;
    webkitSpeechRecognition?: SpeechCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

const WAKE_REGEX = /\b(hey\s+ultron|hi\s+ultron|ok\s+ultron|a\s+ultron|hey\s+electron|hey\s+altron|ultron)\b/i;

function playWakeChime(ctx: AudioContext | null) {
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.14);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.14, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.24);
  } catch {
    // Ignore audio cue failures
  }
}

export function UltronConsole() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [watchlist, setWatchlist] = useState<string[]>([]);
  const [inputText, setInputText] = useState("");
  const [interimTranscript, setInterimTranscript] = useState("");

  const [coreState, setCoreState] = useState<CoreState>("idle");
  const [audioLevel, setAudioLevel] = useState(0);
  const [voiceMuted, setVoiceMuted] = useState(false);
  const [wakeEnabled, setWakeEnabled] = useState(false);
  const [speechLang, setSpeechLang] = useState<"en-IN" | "en-US" | "hi-IN">("en-IN");
  const [speechSupported, setSpeechSupported] = useState(true);

  // Meeting mode state
  const [meetingActive, setMeetingActive] = useState(false);
  const [meetingPaused, setMeetingPaused] = useState(false);
  const [meetingTranscript, setMeetingTranscript] = useState("");
  const [meetingInterim, setMeetingInterim] = useState("");
  const [meetingSeconds, setMeetingSeconds] = useState(0);

  // Status / error banners
  const [authStatus, setAuthStatus] = useState<GoogleAuthStatus | null>(null);
  const [health, setHealth] = useState<ServiceHealth | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Refs for async callbacks & audio
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const activeModeRef = useRef<"none" | "command" | "wake" | "meeting">("none");
  const wakeEnabledRef = useRef(wakeEnabled);
  const meetingPausedRef = useRef(meetingPaused);
  const voiceMutedRef = useRef(voiceMuted);
  const memoriesRef = useRef(memories);
  const messagesRef = useRef(messages);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    wakeEnabledRef.current = wakeEnabled;
    meetingPausedRef.current = meetingPaused;
    voiceMutedRef.current = voiceMuted;
    memoriesRef.current = memories;
    messagesRef.current = messages;
  }, [wakeEnabled, meetingPaused, voiceMuted, memories, messages]);

  const refreshAuth = useCallback(() => {
    fetch("/api/auth/status")
      .then((r) => r.json())
      .then((data: GoogleAuthStatus) => setAuthStatus(data))
      .catch(() => undefined);
  }, []);

  // Hydrate client state on mount
  useEffect(() => {
    const id = window.setTimeout(() => {
      setMemories(loadMemories());
      setWatchlist(loadWatchlist());
      const savedChat = loadChatHistory();
      if (savedChat.length > 0) {
        setMessages(savedChat);
      } else {
        setMessages([
          {
            id: "welcome",
            role: "assistant",
            text: "Core online, Boss. Tap the mic, say \"Hey Ultron\", or hit Morning Brief whenever you're ready.",
            timestamp: new Date().toISOString(),
          },
        ]);
      }
      setSpeechSupported(Boolean(getSpeechRecognitionCtor()));
      const params = new URLSearchParams(window.location.search);
      const authErr = params.get("auth_error");
      const authOk = params.get("auth");
      if (authErr) {
        setErrorBanner(`Google OAuth: ${authErr}`);
        window.history.replaceState({}, "", window.location.pathname);
      } else if (authOk === "connected") {
        window.history.replaceState({}, "", window.location.pathname);
      }
    }, 0);
    refreshAuth();
    fetch("/api/health")
      .then((r) => r.json())
      .then((d: ServiceHealth) => setHealth(d))
      .catch(() => undefined);
    return () => window.clearTimeout(id);
  }, [refreshAuth]);

  // Persist chat history
  useEffect(() => {
    if (messages.length > 0) {
      saveChatHistory(messages);
    }
  }, [messages]);

  // Scroll chat gently on new messages
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages.length]);

  // Meeting mode timer
  useEffect(() => {
    if (!meetingActive || meetingPaused) return;
    const id = window.setInterval(() => setMeetingSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [meetingActive, meetingPaused]);

  const ensureAudioContext = useCallback(() => {
    if (typeof window === "undefined") return null;
    if (!audioCtxRef.current) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (Ctx) {
        audioCtxRef.current = new Ctx();
      }
    }
    if (audioCtxRef.current?.state === "suspended") {
      audioCtxRef.current.resume().catch(() => undefined);
    }
    return audioCtxRef.current;
  }, []);

  const stopAudioMeter = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setAudioLevel(0);
  }, []);

  const startAudioMeter = useCallback(() => {
    const analyser = analyserRef.current;
    if (!analyser) return;
    const data = new Uint8Array(analyser.frequencyBinCount);
    const tick = () => {
      analyser.getByteFrequencyData(data);
      let sum = 0;
      const sampleCount = Math.min(20, data.length);
      for (let i = 0; i < sampleCount; i++) {
        sum += data[i];
      }
      const norm = Math.min(1, sum / (sampleCount * 165));
      setAudioLevel(norm);
      rafRef.current = requestAnimationFrame(tick);
    };
    tick();
  }, []);

  const stopRecognition = useCallback(() => {
    activeModeRef.current = "none";
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onresult = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onend = null;
        recognitionRef.current.abort();
      } catch {
        // Ignore stop errors
      }
      recognitionRef.current = null;
    }
    setInterimTranscript("");
  }, []);

  const stopPlayback = useCallback(() => {
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current.src = "";
    }
    stopAudioMeter();
  }, [stopAudioMeter]);

  // Forward declarations via refs so speakText & recognition loop never create circular hooks
  const startWakeListenerRef = useRef<() => void>(() => {});
  const sendToUltronRef = useRef<(text: string) => Promise<void>>(async () => {});

  const speakText = useCallback(
    async (text: string) => {
      if (voiceMutedRef.current || !text.trim()) return;

      // Pause wake listener while speaking to prevent self-triggering
      const wasWake = wakeEnabledRef.current && activeModeRef.current === "wake";
      if (wasWake) {
        stopRecognition();
      }

      stopPlayback();
      setCoreState("speaking");

      const ctx = ensureAudioContext();
      let objectUrl: string | null = null;

      try {
        const res = await fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text }),
        });

        if (!res.ok) {
          throw new Error("TTS unavailable");
        }

        const audio = new Audio();
        audio.crossOrigin = "anonymous";
        audioElRef.current = audio;

        if (ctx) {
          try {
            const source = ctx.createMediaElementSource(audio);
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 64;
            source.connect(analyser);
            analyser.connect(ctx.destination);
            analyserRef.current = analyser;
            startAudioMeter();
          } catch {
            // Fallback simulated meter if MediaElementSource fails
          }
        }

        // Stream via MediaSource where supported (desktop/Android Chrome), Blob fallback on iOS Safari
        const canStreamMSE =
          typeof window !== "undefined" &&
          "MediaSource" in window &&
          typeof MediaSource.isTypeSupported === "function" &&
          MediaSource.isTypeSupported("audio/mpeg") &&
          res.body !== null;

        if (canStreamMSE && res.body) {
          const mediaSource = new MediaSource();
          objectUrl = URL.createObjectURL(mediaSource);
          audio.src = objectUrl;

          const reader = res.body.getReader();
          await new Promise<void>((resolve, reject) => {
            mediaSource.addEventListener(
              "sourceopen",
              async () => {
                try {
                  const sb = mediaSource.addSourceBuffer("audio/mpeg");
                  const appendBuffer = (chunk: Uint8Array) =>
                    new Promise<void>((resAppend, rejAppend) => {
                      const onEnd = () => {
                        sb.removeEventListener("updateend", onEnd);
                        sb.removeEventListener("error", onErr);
                        resAppend();
                      };
                      const onErr = () => {
                        sb.removeEventListener("updateend", onEnd);
                        sb.removeEventListener("error", onErr);
                        rejAppend(new Error("SourceBuffer error"));
                      };
                      sb.addEventListener("updateend", onEnd);
                      sb.addEventListener("error", onErr);
                      sb.appendBuffer(chunk as BufferSource);
                    });

                  let started = false;
                  while (true) {
                    const { done, value } = await reader.read();
                    if (done) break;
                    if (value && value.length > 0) {
                      await appendBuffer(value);
                      if (!started) {
                        started = true;
                        audio.play().catch(() => undefined);
                      }
                    }
                  }
                  if (mediaSource.readyState === "open") {
                    mediaSource.endOfStream();
                  }
                  resolve();
                } catch (e) {
                  reject(e);
                }
              },
              { once: true }
            );
          });

          if (!audio.ended) {
            await new Promise<void>((resolve) => {
              audio.onended = () => resolve();
              audio.onerror = () => resolve();
              if (audio.paused) {
                audio.play().catch(() => resolve());
              }
            });
          }
        } else {
          const blob = await res.blob();
          objectUrl = URL.createObjectURL(blob);
          audio.src = objectUrl;
          await new Promise<void>((resolve) => {
            audio.onended = () => resolve();
            audio.onerror = () => resolve();
            audio.play().catch(() => resolve());
          });
        }
      } catch {
        // Fallback to browser Web Speech synthesis if ElevenLabs fails or quota is exhausted
        if (typeof window !== "undefined" && "speechSynthesis" in window) {
          await new Promise<void>((resolve) => {
            try {
              window.speechSynthesis.cancel();
              const utter = new SpeechSynthesisUtterance(text);
              utter.lang = speechLang;
              utter.rate = 1.03;
              utter.pitch = 0.85;
              utter.onend = () => resolve();
              utter.onerror = () => resolve();
              setAudioLevel(0.42);
              window.speechSynthesis.speak(utter);
            } catch {
              resolve();
            }
          });
        }
      } finally {
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        stopAudioMeter();
        setCoreState(wakeEnabledRef.current ? "wake_standby" : "idle");
        if (wakeEnabledRef.current && activeModeRef.current === "none") {
          startWakeListenerRef.current();
        }
      }
    },
    [ensureAudioContext, speechLang, startAudioMeter, stopAudioMeter, stopPlayback, stopRecognition]
  );

  const sendToUltron = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text) return;

      ensureAudioContext();
      setErrorBanner(null);

      const userMsg: ChatMessage = {
        id: `${Date.now()}-u`,
        role: "user",
        text,
        timestamp: new Date().toISOString(),
      };

      const nextMessages = [...messagesRef.current, userMsg];
      setMessages(nextMessages);
      setInputText("");
      setCoreState("processing");

      try {
        const relevantMemories = selectRelevantMemories(memoriesRef.current, text);
        const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";

        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: text,
            history: nextMessages.slice(-10).map((m) => ({ role: m.role, text: m.text })),
            memories: relevantMemories,
            timezone,
          }),
        });

        const data = (await res.json()) as {
          reply?: string;
          extractedMemories?: Array<{
            category: MemoryItem["category"];
            content: string;
          }>;
          actionCard?: ChatActionCard;
          error?: string;
        };

        if (!res.ok) {
          throw new Error(data.error || "Ultron neural link failed.");
        }

        let addedContents: string[] = [];
        if (Array.isArray(data.extractedMemories) && data.extractedMemories.length > 0) {
          const merged = addOrDedupeMemories(
            memoriesRef.current,
            data.extractedMemories,
            "chat"
          );
          setMemories(merged.updated);
          addedContents = merged.addedContents;
        }

        const replyText = data.reply || "Acknowledged, Boss.";
        const assistantMsg: ChatMessage = {
          id: `${Date.now()}-a`,
          role: "assistant",
          text: replyText,
          timestamp: new Date().toISOString(),
          memoriesSaved: addedContents.length > 0 ? addedContents : undefined,
          actionCard: data.actionCard,
        };

        setMessages((prev) => [...prev, assistantMsg]);

        // Refresh auth status if calendar action happened
        if (data.actionCard?.type === "calendar_created") {
          refreshAuth();
        }

        await speakText(replyText);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Communication error";
        setErrorBanner(msg);
        setCoreState(wakeEnabledRef.current ? "wake_standby" : "idle");
      }
    },
    [ensureAudioContext, refreshAuth, speakText]
  );

  useEffect(() => {
    sendToUltronRef.current = sendToUltron;
  }, [sendToUltron]);

  const startCommandCapture = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setErrorBanner("Web Speech API is not supported in this browser. Type your message below.");
      return;
    }

    ensureAudioContext();
    stopPlayback();
    stopRecognition();

    const rec = new Ctor();
    rec.lang = speechLang;
    rec.continuous = false;
    rec.interimResults = true;
    activeModeRef.current = "command";
    recognitionRef.current = rec;
    setCoreState("listening");
    setAudioLevel(0.35);

    let finalText = "";

    rec.onresult = (event) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          finalText += ` ${transcript}`;
        } else {
          interim += transcript;
        }
      }
      setInterimTranscript((finalText + " " + interim).trim());
      setAudioLevel(0.65);
    };

    rec.onerror = (event) => {
      if (event.error !== "aborted" && event.error !== "no-speech") {
        setErrorBanner(`Mic error: ${event.error}`);
      }
    };

    rec.onend = () => {
      const captured = finalText.trim();
      if (activeModeRef.current === "command") {
        activeModeRef.current = "none";
        recognitionRef.current = null;
        setInterimTranscript("");
        setAudioLevel(0);
        if (captured) {
          sendToUltronRef.current(captured);
        } else {
          setCoreState(wakeEnabledRef.current ? "wake_standby" : "idle");
          if (wakeEnabledRef.current) {
            startWakeListenerRef.current();
          }
        }
      }
    };

    try {
      rec.start();
    } catch {
      setCoreState("idle");
    }
  }, [ensureAudioContext, speechLang, stopPlayback, stopRecognition]);

  const startWakeListener = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor || activeModeRef.current === "meeting" || activeModeRef.current === "command") {
      return;
    }

    stopRecognition();
    const rec = new Ctor();
    rec.lang = speechLang;
    rec.continuous = true;
    rec.interimResults = true;
    activeModeRef.current = "wake";
    recognitionRef.current = rec;
    setCoreState("wake_standby");

    let awaitingAfterWake = false;

    rec.onresult = (event) => {
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const phrase = result[0].transcript.trim();
        if (!phrase) continue;

        if (!awaitingAfterWake && WAKE_REGEX.test(phrase)) {
          const stripped = phrase.replace(WAKE_REGEX, "").replace(/^[,.\s]+/, "").trim();
          playWakeChime(audioCtxRef.current);

          if (result.isFinal && stripped.length >= 3) {
            stopRecognition();
            sendToUltronRef.current(stripped);
            return;
          }
          if (!stripped) {
            awaitingAfterWake = true;
            setCoreState("listening");
            setInterimTranscript("Listening...");
          }
        } else if (awaitingAfterWake) {
          setInterimTranscript(phrase);
          if (result.isFinal) {
            const cmd = phrase.replace(WAKE_REGEX, "").trim();
            awaitingAfterWake = false;
            stopRecognition();
            if (cmd) {
              sendToUltronRef.current(cmd);
            } else if (wakeEnabledRef.current) {
              startWakeListenerRef.current();
            }
            return;
          }
        }
      }
    };

    rec.onerror = (event) => {
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        setWakeEnabled(false);
        setErrorBanner("Microphone permission denied. Enable mic access for Wake Mode.");
      }
    };

    rec.onend = () => {
      if (activeModeRef.current === "wake" && wakeEnabledRef.current) {
        // Restart wake loop smoothly
        window.setTimeout(() => {
          if (activeModeRef.current === "wake" && wakeEnabledRef.current) {
            try {
              rec.start();
            } catch {
              // Recreate listener if browser won't restart same instance
              startWakeListenerRef.current();
            }
          }
        }, 250);
      }
    };

    try {
      rec.start();
    } catch {
      // Wait for user interaction to unlock mic
    }
  }, [speechLang, stopRecognition]);

  useEffect(() => {
    startWakeListenerRef.current = startWakeListener;
  }, [startWakeListener]);

  const toggleWakeMode = () => {
    ensureAudioContext();
    if (wakeEnabled) {
      setWakeEnabled(false);
      if (activeModeRef.current === "wake") {
        stopRecognition();
        setCoreState("idle");
      }
    } else {
      setWakeEnabled(true);
      if (activeModeRef.current === "none") {
        // Start on next tick after ref updates
        wakeEnabledRef.current = true;
        startWakeListener();
      }
    }
  };

  const handleMicToggle = () => {
    ensureAudioContext();
    if (meetingActive) return;

    if (coreState === "listening" && activeModeRef.current === "command") {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          stopRecognition();
          setCoreState(wakeEnabled ? "wake_standby" : "idle");
        }
      }
      return;
    }

    if (coreState === "speaking") {
      stopPlayback();
      setCoreState(wakeEnabled ? "wake_standby" : "idle");
    }

    startCommandCapture();
  };

  // Meeting Mode Speech Capture
  const startMeetingSpeechRef = useRef<() => void>(() => {});

  const startMeetingSpeechLoop = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;
    stopRecognition();

    const rec = new Ctor();
    rec.lang = speechLang;
    rec.continuous = true;
    rec.interimResults = true;
    activeModeRef.current = "meeting";
    recognitionRef.current = rec;

    rec.onresult = (event) => {
      let interim = "";
      let finals = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const text = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          finals += ` ${text}`;
        } else {
          interim += text;
        }
      }
      if (finals.trim()) {
        setMeetingTranscript((prev) => `${prev} ${finals}`.trim());
      }
      setMeetingInterim(interim.trim());
      setAudioLevel(0.45);
    };

    rec.onend = () => {
      setMeetingInterim("");
      if (activeModeRef.current === "meeting" && !meetingPausedRef.current) {
        window.setTimeout(() => {
          if (activeModeRef.current === "meeting" && !meetingPausedRef.current) {
            try {
              rec.start();
            } catch {
              startMeetingSpeechRef.current();
            }
          }
        }, 250);
      }
    };

    try {
      rec.start();
    } catch {
      // Manual paste still works
    }
  }, [speechLang, stopRecognition]);

  useEffect(() => {
    startMeetingSpeechRef.current = startMeetingSpeechLoop;
  }, [startMeetingSpeechLoop]);

  const startMeetingMode = () => {
    ensureAudioContext();
    stopPlayback();
    setErrorBanner(null);
    setMeetingActive(true);
    setMeetingPaused(false);
    meetingPausedRef.current = false;
    setMeetingTranscript("");
    setMeetingInterim("");
    setMeetingSeconds(0);
    setCoreState("meeting");
    startMeetingSpeechLoop();
  };

  const toggleMeetingPause = () => {
    if (meetingPaused) {
      setMeetingPaused(false);
      meetingPausedRef.current = false;
      startMeetingSpeechLoop();
    } else {
      setMeetingPaused(true);
      meetingPausedRef.current = true;
      stopRecognition();
      setAudioLevel(0);
    }
  };

  const endAndSummarizeMeeting = async () => {
    const fullTranscript = `${meetingTranscript} ${meetingInterim}`.trim();
    stopRecognition();
    setMeetingActive(false);
    setMeetingPaused(false);
    setMeetingInterim("");

    if (fullTranscript.length < 15) {
      setErrorBanner("Not enough transcript captured to summarize. Try speaking or pasting notes.");
      setCoreState(wakeEnabled ? "wake_standby" : "idle");
      return;
    }

    setCoreState("processing");
    try {
      const res = await fetch("/api/meeting", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transcript: fullTranscript,
          memories: selectRelevantMemories(memoriesRef.current, fullTranscript),
        }),
      });
      const data = (await res.json()) as {
        title?: string;
        summary?: string;
        keyDecisions?: string[];
        actionItems?: string[];
        spokenBrief?: string;
        extractedMemories?: Array<{ category: MemoryItem["category"]; content: string }>;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Meeting summarization failed");

      const toSave: Array<{ category: MemoryItem["category"]; content: string }> = [
        {
          category: "meeting",
          content: `${data.title || "Meeting"}: ${data.summary || ""}${
            data.actionItems?.length ? ` Action items: ${data.actionItems.join("; ")}` : ""
          }`,
        },
        ...(data.extractedMemories || []),
      ];

      const merged = addOrDedupeMemories(memoriesRef.current, toSave, "meeting");
      setMemories(merged.updated);

      const summaryMsg: ChatMessage = {
        id: `${Date.now()}-mtg`,
        role: "assistant",
        text: data.spokenBrief || "Meeting debrief complete and saved to memory, Boss.",
        timestamp: new Date().toISOString(),
        memoriesSaved: merged.addedContents,
        actionCard: {
          type: "meeting_summary",
          title: data.title || "Meeting Debrief",
          summary: data.summary || "",
          keyDecisions: data.keyDecisions || [],
          actionItems: data.actionItems || [],
        },
      };
      setMessages((prev) => [...prev, summaryMsg]);
      await speakText(summaryMsg.text);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Meeting summary failed.");
      setCoreState(wakeEnabled ? "wake_standby" : "idle");
    }
  };

  const triggerMorningBrief = async () => {
    ensureAudioContext();
    setErrorBanner(null);
    setCoreState("processing");

    try {
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
      const res = await fetch("/api/morning-brief", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          watchlist,
          memories: selectRelevantMemories(memoriesRef.current, "morning brief market goals"),
          timezone,
        }),
      });
      const data = (await res.json()) as {
        disclaimer: string;
        calendarSummary: string;
        youtubeSummary: string;
        marketBrief: string;
        spokenBrief: string;
        sources: Array<{ title: string; uri: string }>;
        generatedAt: string;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Morning Brief failed.");

      const briefMsg: ChatMessage = {
        id: `${Date.now()}-brief`,
        role: "assistant",
        text: data.spokenBrief,
        timestamp: new Date().toISOString(),
        actionCard: {
          type: "morning_brief",
          disclaimer: data.disclaimer,
          calendarSummary: data.calendarSummary,
          youtubeSummary: data.youtubeSummary,
          marketBrief: data.marketBrief,
          sources: data.sources || [],
          generatedAt: data.generatedAt,
        },
      };
      setMessages((prev) => [...prev, briefMsg]);
      await speakText(data.spokenBrief);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Failed to run Morning Brief.");
      setCoreState(wakeEnabled ? "wake_standby" : "idle");
    }
  };

  const handleConfirmCalendarEvent = async (
    draft: Extract<ChatActionCard, { type: "calendar_pending" }>["draft"]
  ) => {
    const res = await fetch("/api/google/calendar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(draft),
    });
    const data = (await res.json()) as {
      event?: { id: string; summary: string; start: string; end: string; htmlLink?: string };
      error?: string;
    };
    if (!res.ok || !data.event) {
      throw new Error(data.error || "Failed to create event");
    }
    const createdMsg: ChatMessage = {
      id: `${Date.now()}-cal`,
      role: "assistant",
      text: `Done, Boss. "${data.event.summary}" is locked into your calendar.`,
      timestamp: new Date().toISOString(),
      actionCard: { type: "calendar_created", event: data.event },
    };
    setMessages((prev) => [...prev, createdMsg]);
    await speakText(createdMsg.text);
  };

  const handlePostYoutubeReply = async (commentId: string, text: string) => {
    const res = await fetch("/api/google/youtube/reply", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ parentId: commentId, text }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      throw new Error(data.error || "Failed to post YouTube reply");
    }
    return true;
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60)
      .toString()
      .padStart(2, "0");
    const s = (sec % 60).toString().padStart(2, "0");
    return `${m}:${s}`;
  };

  return (
    <div className="flex min-h-screen flex-col">
      <TopNav authStatus={authStatus} onRefreshAuth={refreshAuth} />

      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-3 py-5 sm:px-6">
        {/* Missing key hint if running unconfigured */}
        {health && !health.gemini && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-950/25 px-4 py-2.5 text-xs text-amber-200">
            <span className="font-semibold">Setup Note:</span> Add{" "}
            <code className="font-mono text-[#00f0ff]">GEMINI_API_KEY</code> (and ElevenLabs /
            Google OAuth keys) to <code className="font-mono text-[#00f0ff]">.env.local</code> to
            activate Ultron&apos;s live brain and voice.
          </div>
        )}

        {errorBanner && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-[#ff3046]/50 bg-[#ff3046]/15 px-4 py-2.5 text-xs text-red-100">
            <span>{errorBanner}</span>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              className="text-xs text-slate-300 hover:text-white"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* CENTERPIECE: ULTRON CORE + VOICE CONTROLS */}
        <section className="relative flex flex-col items-center rounded-3xl border border-white/10 bg-black/45 px-4 py-6 shadow-[0_0_60px_rgba(255,48,70,0.08)] backdrop-blur-md">
          {/* Top-right Core Telemetry Toggles */}
          <div className="flex w-full flex-wrap items-center justify-between gap-2 pb-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleWakeMode}
                disabled={!speechSupported || meetingActive}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
                  wakeEnabled
                    ? "border-[#00f0ff]/60 bg-[#00f0ff]/15 text-[#00f0ff] shadow-[0_0_16px_rgba(0,240,255,0.22)]"
                    : "border-white/15 bg-white/5 text-slate-400 hover:text-white"
                } disabled:opacity-40`}
                title='Enable continuous "Hey Ultron" wake phrase listening'
              >
                <Radio className={`h-3.5 w-3.5 ${wakeEnabled ? "animate-pulse" : ""}`} />
                <span>&ldquo;Hey Ultron&rdquo; {wakeEnabled ? "ON" : "OFF"}</span>
              </button>

              <select
                value={speechLang}
                onChange={(e) => setSpeechLang(e.target.value as "en-IN" | "en-US" | "hi-IN")}
                aria-label="Speech Recognition Language"
                className="rounded-full border border-white/15 bg-black/70 px-2.5 py-1 font-mono text-[11px] text-slate-300 focus:border-[#00f0ff]/50 focus:outline-none"
              >
                <option value="en-IN">EN + Hinglish (IN)</option>
                <option value="en-US">English (US)</option>
                <option value="hi-IN">Hindi (IN)</option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              <span className="hidden font-mono text-[11px] text-slate-400 sm:inline">
                {memories.length} memories loaded
              </span>
              <button
                type="button"
                onClick={() => {
                  if (!voiceMuted) stopPlayback();
                  setVoiceMuted((m) => !m);
                }}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition ${
                  voiceMuted
                    ? "border-[#ff3046]/40 bg-[#ff3046]/10 text-[#ff3046]"
                    : "border-white/15 bg-white/5 text-slate-300 hover:text-white"
                }`}
              >
                {voiceMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                <span>{voiceMuted ? "Muted" : "Voice On"}</span>
              </button>
            </div>
          </div>

          {/* Animated Glowing Red Core */}
          <div className="my-2">
            <UltronCore state={coreState} audioLevel={audioLevel} onClick={handleMicToggle} />
          </div>

          {/* Live Speech Transcript Preview */}
          {interimTranscript && (
            <div className="mt-2 max-w-md rounded-full border border-[#ff3046]/35 bg-[#ff3046]/10 px-4 py-1 text-center font-mono text-xs text-red-100">
              &ldquo;{interimTranscript}&rdquo;
            </div>
          )}

          {/* BIG MIC BUTTON */}
          <div className="mt-4 flex flex-col items-center gap-3">
            <button
              type="button"
              onClick={handleMicToggle}
              disabled={!speechSupported || meetingActive}
              className={`group relative flex h-18 w-18 items-center justify-center rounded-full border-2 transition-all duration-200 ${
                coreState === "listening"
                  ? "border-[#ff3046] bg-[#ff3046] text-white shadow-[0_0_36px_rgba(255,48,70,0.9)] scale-105"
                  : "border-[#ff3046]/70 bg-gradient-to-b from-[#ff3046]/25 to-black text-white shadow-[0_0_24px_rgba(255,48,70,0.45)] hover:border-[#ff3046] hover:shadow-[0_0_32px_rgba(255,48,70,0.75)]"
              } disabled:opacity-40`}
              aria-label="Talk to Ultron"
            >
              {coreState === "listening" ? (
                <MicOff className="h-8 w-8" />
              ) : (
                <Mic className="h-8 w-8 text-[#ff3046] group-hover:text-white transition-colors" />
              )}
            </button>

            {/* Quick Action Command Strip */}
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={triggerMorningBrief}
                disabled={coreState === "processing" || meetingActive}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#ff3046]/45 bg-[#ff3046]/12 px-3.5 py-1.5 text-xs font-medium text-white shadow-[0_0_16px_rgba(255,48,70,0.2)] transition hover:bg-[#ff3046]/25 disabled:opacity-40"
              >
                <Sunrise className="h-3.5 w-3.5 text-[#ff3046]" />
                <span>Morning Brief</span>
              </button>

              {!meetingActive ? (
                <button
                  type="button"
                  onClick={startMeetingMode}
                  disabled={coreState === "processing"}
                  className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/10 px-3.5 py-1.5 text-xs font-medium text-amber-200 transition hover:bg-amber-500/20 disabled:opacity-40"
                >
                  <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                  <span>Meeting Mode</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={endAndSummarizeMeeting}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#ff3046] bg-[#ff3046]/25 px-3.5 py-1.5 text-xs font-medium text-white animate-pulse"
                >
                  <Square className="h-3.5 w-3.5" />
                  <span>End &amp; Summarize</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => sendToUltron("What is on my calendar today?")}
                disabled={coreState === "processing" || meetingActive}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#00f0ff]/35 bg-[#00f0ff]/10 px-3.5 py-1.5 text-xs font-medium text-[#00f0ff] transition hover:bg-[#00f0ff]/20 disabled:opacity-40"
              >
                <Calendar className="h-3.5 w-3.5" />
                <span>Today&apos;s Meetings</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  sendToUltron("Give me my YouTube channel pulse, video ideas, and draft comment replies.")
                }
                disabled={coreState === "processing" || meetingActive}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-[#ff3046]/40 hover:text-white disabled:opacity-40"
              >
                <Video className="h-3.5 w-3.5 text-[#ff3046]" />
                <span>YouTube Pulse</span>
              </button>
            </div>
          </div>

          {/* LIVE MEETING MODE PANEL */}
          {meetingActive && (
            <div className="mt-5 w-full rounded-2xl border border-amber-400/40 bg-amber-950/20 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-400 animate-ping" />
                  <span className="font-display text-xs tracking-wider text-amber-300">
                    MEETING MODE ACTIVE
                  </span>
                  <span className="rounded bg-black/50 px-2 py-0.5 font-mono text-xs text-amber-200">
                    {formatTimer(meetingSeconds)}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={toggleMeetingPause}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-xs text-slate-200 hover:bg-white/10"
                  >
                    {meetingPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                    <span>{meetingPaused ? "Resume" : "Pause"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={endAndSummarizeMeeting}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#ff3046]/60 bg-[#ff3046]/25 px-3 py-1 text-xs font-medium text-white hover:bg-[#ff3046]/40"
                  >
                    <Square className="h-3.5 w-3.5" />
                    <span>Finish &amp; Save Summary</span>
                  </button>
                </div>
              </div>
              <textarea
                rows={4}
                value={meetingTranscript + (meetingInterim ? ` ${meetingInterim}` : "")}
                onChange={(e) => setMeetingTranscript(e.target.value)}
                placeholder="Ultron is listening to your speaker call... You can also paste or edit meeting notes here."
                className="w-full rounded-xl border border-white/10 bg-black/60 p-3 font-mono text-xs text-slate-200 placeholder:text-slate-500 focus:border-amber-400/60 focus:outline-none"
              />
            </div>
          )}

          {/* TEXT COMMAND INPUT */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendToUltron(inputText);
            }}
            className="mt-5 flex w-full items-center gap-2"
          >
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder='Type a command or speak ("meeting kal 4 baje set karo")...'
              disabled={coreState === "processing"}
              className="flex-1 rounded-full border border-white/15 bg-black/70 px-4 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-[#00f0ff]/60 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!inputText.trim() || coreState === "processing"}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#00f0ff]/50 bg-[#00f0ff]/15 text-[#00f0ff] transition hover:bg-[#00f0ff]/25 disabled:opacity-40"
              aria-label="Send message"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </section>

        {/* CHAT HISTORY BELOW */}
        <section className="flex flex-col gap-3 pb-10">
          <div className="flex items-center justify-between px-1">
            <h2 className="font-display text-xs tracking-[0.2em] text-slate-400">
              COMMS LOG
            </h2>
            {messages.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  const fresh: ChatMessage[] = [
                    {
                      id: "reset",
                      role: "assistant",
                      text: "Comms log cleared, Boss. Memory Vault remains intact.",
                      timestamp: new Date().toISOString(),
                    },
                  ];
                  setMessages(fresh);
                  saveChatHistory(fresh);
                }}
                className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-[#ff3046]"
              >
                <Trash2 className="h-3 w-3" />
                <span>Clear Log</span>
              </button>
            )}
          </div>

          <div className="space-y-3">
            {messages.map((msg) => {
              const isUser = msg.role === "user";
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}
                >
                  <div
                    className={`max-w-[92%] rounded-2xl border px-4 py-3 sm:max-w-[82%] ${
                      isUser
                        ? "border-[#00f0ff]/35 bg-[#00f0ff]/10 text-slate-100"
                        : "border-[#ff3046]/30 bg-black/65 text-slate-100 shadow-[0_0_24px_rgba(255,48,70,0.06)]"
                    }`}
                  >
                    <div className="mb-1 flex items-center justify-between gap-4">
                      <span
                        className={`font-display text-[10px] tracking-[0.18em] ${
                          isUser ? "text-[#00f0ff]" : "text-[#ff3046]"
                        }`}
                      >
                        {isUser ? "BOSS" : "ULTRON"}
                      </span>
                      <div className="flex items-center gap-2">
                        {!isUser && (
                          <button
                            type="button"
                            onClick={() => speakText(msg.text)}
                            className="text-slate-500 hover:text-[#00f0ff]"
                            title="Replay voice"
                          >
                            <Volume2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <span className="font-mono text-[10px] text-slate-500">
                          {new Date(msg.timestamp).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </div>
                    </div>

                    <p className="whitespace-pre-wrap text-sm leading-relaxed">{msg.text}</p>

                    {msg.memoriesSaved && msg.memoriesSaved.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {msg.memoriesSaved.map((m, idx) => (
                          <span
                            key={idx}
                            className="rounded-full border border-[#00f0ff]/30 bg-[#00f0ff]/10 px-2.5 py-0.5 font-mono text-[10px] text-[#00f0ff]"
                          >
                            + Memory: {m}
                          </span>
                        ))}
                      </div>
                    )}

                    {msg.actionCard && (
                      <ChatActionCardView
                        card={msg.actionCard}
                        authStatus={authStatus}
                        onConfirmCalendarEvent={handleConfirmCalendarEvent}
                        onPostYoutubeReply={handlePostYoutubeReply}
                      />
                    )}
                  </div>
                </div>
              );
            })}
            <div ref={chatEndRef} />
          </div>
        </section>
      </main>
    </div>
  );
}
