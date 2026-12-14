import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Gastro Manager Pro",
  description: "Operativni sustav za ugostiteljske tvrtke i njihove lokacije."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="hr"><body>{children}</body></html>;
}