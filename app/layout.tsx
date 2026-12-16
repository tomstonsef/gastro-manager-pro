import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ZAP Manager",
  description: "Operativni sustav za ZAP i ugostiteljske lokacije.",
  applicationName: "ZAP Manager",
  icons: {
    icon: [{ url: "/brand/icon-192.png", sizes: "192x192", type: "image/png" }],
    apple: [{ url: "/brand/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="hr">
      <body>{children}</body>
    </html>
  );
}
