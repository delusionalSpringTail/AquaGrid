import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "AquaGrid SOS",
    short_name: "AquaGrid",
    description:
      "Offline-first citizen SOS for the Sylhet–Chhatak–Sunamganj Surma River corridor.",
    start_url: "/sos",
    display: "standalone",
    background_color: "#111518",
    theme_color: "#111518",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
    ],
  };
}
