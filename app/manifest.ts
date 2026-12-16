import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ZAP Manager",
    short_name: "ZAP",
    description: "Operativni sustav za ZAP lokacije.",
    start_url: "/",
    display: "standalone",
    background_color: "#F7F3EC",
    theme_color: "#BBAD93",
    lang: "hr",
    icons: [
      { src: "/brand/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/brand/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
