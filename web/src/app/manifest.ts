import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Kavach (कवच): UPI Scam Shield",
    short_name: "Kavach",
    description: "Check a message, QR code, screenshot or UPI request for scams in under a second.",
    start_url: "/",
    display: "standalone",
    background_color: "#f3f6fa",
    theme_color: "#0b1628",
    lang: "en-IN",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // Android share target: share a message, link, screenshot or QR image to Kavach.
    // POST + files so apps that share as an attachment (like WhatsApp) also list Kavach.
    share_target: {
      action: "/share-target",
      method: "POST",
      enctype: "multipart/form-data",
      params: {
        title: "title", text: "text", url: "url",
        files: [{ name: "media", accept: ["image/*", "text/plain", "text/*", ".txt"] }],
      },
    },
  } as MetadataRoute.Manifest;
}
