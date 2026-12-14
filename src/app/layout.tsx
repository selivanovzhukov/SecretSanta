import type { Metadata, Viewport } from "next";
import Script from "next/script";
import { AppNavbar } from "@/components/AppNavbar";
import { TelegramProvider } from "@/components/TelegramProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "Таємний Санта — Жеребкування подарунків",
  description:
    "Чесне жеребкування для Secret Santa, вішлісти та анонімний чат без зайвих реєстрацій.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="uk" suppressHydrationWarning>
      <body className="min-h-screen bg-[#fdf8f4] text-slate-900">
        <Script
          src="https://telegram.org/js/telegram-web-app.js"
          strategy="beforeInteractive"
        />
        <TelegramProvider>
          <AppNavbar />
          <div className="mx-auto min-h-screen max-w-2xl px-4 py-6 sm:px-6 sm:py-8">
            {children}
          </div>
        </TelegramProvider>
      </body>
    </html>
  );
}
