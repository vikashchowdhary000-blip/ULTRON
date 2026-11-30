import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ULTRON // AI Core",
    short_name: "ULTRON",
    description:
      "Voice-first futuristic AI assistant powered by Gemini 2.5 Flash, ElevenLabs streaming TTS, Google Calendar, and YouTube Intelligence.",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#030407",
    theme_color: "#ff3046",
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icons/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
  };
}
