import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque } from "next/font/google";
import { AppShell } from "@/components/layout/AppShell";
import { StoreHydrator } from "@/components/StoreHydrator";
import "./globals.css";

const sans = Bricolage_Grotesque({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap"
});

export const metadata: Metadata = {
  title: {
    default: "VedaAI · AI Assessment Creator",
    template: "%s · VedaAI"
  },
  description: "Create AI-generated question papers for your classes."
};

export const viewport: Viewport = {
  themeColor: "#ECECEC"
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={sans.variable}>
      <body className="font-sans">
        <StoreHydrator />
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
