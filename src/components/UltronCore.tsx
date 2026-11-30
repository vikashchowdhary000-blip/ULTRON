"use client";

import React from "react";

export type CoreState =
  | "idle"
  | "wake_standby"
  | "listening"
  | "processing"
  | "speaking"
  | "meeting";

interface UltronCoreProps {
  state: CoreState;
  audioLevel: number; // 0.0 to 1.0
  onClick?: () => void;
}

const STATE_LABELS: Record<CoreState, { label: string; sub: string; tone: string }> = {
  idle: {
    label: "CORE STANDBY",
    sub: "Tap Mic or Core to engage",
    tone: "text-slate-300",
  },
  wake_standby: {
    label: "WAKE ARMED",
    sub: 'Say "Hey Ultron" anytime',
    tone: "text-[#00f0ff]",
  },
  listening: {
    label: "LISTENING",
    sub: "Speak now — English or Hinglish",
    tone: "text-[#ff3046]",
  },
  processing: {
    label: "NEURAL PROCESSING",
    sub: "Consulting Gemini Core...",
    tone: "text-[#00f0ff]",
  },
  speaking: {
    label: "TRANSMITTING",
    sub: "Ultron speaking",
    tone: "text-[#ff596c]",
  },
  meeting: {
    label: "MEETING MONITOR",
    sub: "Capturing live speaker transcript",
    tone: "text-amber-400",
  },
};

export function UltronCore({ state, audioLevel, onClick }: UltronCoreProps) {
  const clamped = Math.max(0, Math.min(1, audioLevel));
  const isListening = state === "listening" || state === "meeting";
  const isSpeaking = state === "speaking";
  const isProcessing = state === "processing";

  const coreScale = isSpeaking
    ? 1 + clamped * 0.28
    : isListening
    ? 1.04 + clamped * 0.14
    : isProcessing
    ? 0.96
    : 1;

  const glowSpread = isSpeaking
    ? 36 + Math.round(clamped * 55)
    : isListening
    ? 34 + Math.round(clamped * 28)
    : 24;

  const meta = STATE_LABELS[state];
  const barCount = 32;

  return (
    <div className="relative flex flex-col items-center justify-center select-none">
      {/* Ambient radial halo */}
      <div
        className="pointer-events-none absolute h-72 w-72 rounded-full blur-3xl transition-all duration-150 sm:h-80 sm:w-80"
        style={{
          background:
            state === "processing"
              ? "radial-gradient(circle, rgba(0,240,255,0.22) 0%, rgba(255,48,70,0.16) 55%, transparent 75%)"
              : "radial-gradient(circle, rgba(255,48,70,0.34) 0%, rgba(0,240,255,0.08) 60%, transparent 78%)",
          transform: `scale(${1 + clamped * 0.18})`,
        }}
      />

      {/* Interactive Core Container */}
      <button
        type="button"
        onClick={onClick}
        aria-label="Toggle Ultron Microphone"
        className="group relative flex h-56 w-56 items-center justify-center rounded-full focus:outline-none sm:h-64 sm:w-64"
      >
        {/* Sonar ripples while listening or in meeting mode */}
        {(isListening || state === "wake_standby") && (
          <>
            <span
              className={`pointer-events-none absolute inset-4 rounded-full border ${
                state === "wake_standby"
                  ? "border-[#00f0ff]/35"
                  : state === "meeting"
                  ? "border-amber-400/50"
                  : "border-[#ff3046]/60"
              } animate-ultron-ripple`}
            />
            <span
              className={`pointer-events-none absolute inset-4 rounded-full border ${
                state === "wake_standby"
                  ? "border-[#00f0ff]/20"
                  : state === "meeting"
                  ? "border-amber-400/30"
                  : "border-[#ff3046]/35"
              } animate-ultron-ripple`}
              style={{ animationDelay: "0.95s" }}
            />
          </>
        )}

        {/* Outer Cyan HUD Telemetry Ring */}
        <svg
          viewBox="0 0 260 260"
          className={`pointer-events-none absolute inset-0 h-full w-full ${
            isProcessing || isSpeaking ? "animate-ultron-spin-fast" : "animate-ultron-spin"
          }`}
        >
          <circle
            cx="130"
            cy="130"
            r="122"
            fill="none"
            stroke="#00f0ff"
            strokeOpacity="0.28"
            strokeWidth="1.5"
            strokeDasharray="48 16 12 16"
          />
          <circle
            cx="130"
            cy="130"
            r="114"
            fill="none"
            stroke="#00f0ff"
            strokeOpacity="0.5"
            strokeWidth="2"
            strokeDasharray="4 14"
          />
        </svg>

        {/* Counter-rotating Crimson Arc Ring + Reactive Spectrum Spikes */}
        <svg
          viewBox="0 0 260 260"
          className="pointer-events-none absolute inset-0 h-full w-full animate-ultron-spin-reverse"
        >
          <circle
            cx="130"
            cy="130"
            r="96"
            fill="none"
            stroke="#ff3046"
            strokeOpacity="0.55"
            strokeWidth="2.5"
            strokeDasharray="80 28 32 22"
          />
          {Array.from({ length: barCount }).map((_, idx) => {
            const angle = (idx / barCount) * Math.PI * 2;
            const wave = isSpeaking
              ? 0.3 + Math.abs(Math.sin(idx * 1.3 + clamped * 12)) * clamped
              : isListening
              ? 0.22 + Math.abs(Math.cos(idx * 0.9)) * (0.25 + clamped * 0.5)
              : isProcessing
              ? 0.25 + Math.abs(Math.sin(idx * 0.7)) * 0.25
              : 0.12;
            const innerR = 72;
            const outerR = innerR + 6 + wave * 20;
            const x1 = 130 + Math.cos(angle) * innerR;
            const y1 = 130 + Math.sin(angle) * innerR;
            const x2 = 130 + Math.cos(angle) * outerR;
            const y2 = 130 + Math.sin(angle) * outerR;
            const stroke = idx % 4 === 0 ? "#00f0ff" : "#ff3046";
            return (
              <line
                key={idx}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={stroke}
                strokeWidth={idx % 2 === 0 ? "2.4" : "1.6"}
                strokeLinecap="round"
                strokeOpacity={isSpeaking || isListening ? 0.92 : 0.45}
              />
            );
          })}
        </svg>

        {/* Inner Reactor Orb */}
        <div
          className={`relative flex h-32 w-32 items-center justify-center rounded-full border border-[#ff3046]/70 transition-transform duration-75 sm:h-36 sm:w-36 ${
            state === "idle" || state === "wake_standby" ? "animate-ultron-breathe" : ""
          }`}
          style={{
            transform: `scale(${coreScale})`,
            background:
              "radial-gradient(circle at 50% 45%, #fff1f3 0%, #ff5a6c 26%, #ff3046 58%, #630715 88%, #1a0206 100%)",
            boxShadow: `0 0 ${glowSpread}px rgba(255,48,70,0.88), 0 0 ${
              glowSpread * 1.8
            }px rgba(255,48,70,0.35), inset 0 0 24px rgba(255,255,255,0.45)`,
          }}
        >
          {/* Inner HUD Aperture Slit */}
          <div className="h-14 w-14 rounded-full border border-white/40 bg-[#ff3046]/30 shadow-inner backdrop-blur-sm flex items-center justify-center">
            <div
              className="h-5 w-5 rounded-full bg-white/90 shadow-[0_0_18px_#fff]"
              style={{
                transform: `scale(${1 + clamped * 0.35})`,
              }}
            />
          </div>
        </div>
      </button>

      {/* Telemetry Status Readout */}
      <div className="mt-2 flex flex-col items-center text-center">
        <div className="flex items-center gap-2">
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              isListening
                ? "bg-[#ff3046] animate-ping"
                : isProcessing
                ? "bg-[#00f0ff] animate-pulse"
                : isSpeaking
                ? "bg-[#ff3046] animate-pulse"
                : "bg-[#00f0ff]/70"
            }`}
          />
          <span className={`font-display text-xs font-semibold tracking-[0.26em] ${meta.tone}`}>
            {meta.label}
          </span>
        </div>
        <p className="mt-0.5 font-mono text-[11px] text-slate-400">{meta.sub}</p>
      </div>
    </div>
  );
}
