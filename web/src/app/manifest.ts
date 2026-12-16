import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Kavach: UPI scam check",
    short_name: "Kavach",
    description: "Check a message, QR or UPI request for scams in under a second.",
    start_url: "/",
    display: "standalone",
    background_color: "#f4f6fb",
    theme_color: "#0b1f4b",
    lang: "en-IN",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // Android share target: "Share" a WhatsApp or SMS message to Kavach.
    share_target: {
      action: "/",
      method: "GET",
      params: { title: "title", text: "text", url: "url" },
    },
  } as MetadataRoute.Manifest;
}
