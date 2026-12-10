import type { Metadata, Viewport } from "next";
import { Archivo, Geist, Geist_Mono, Roboto_Flex } from "next/font/google";
import { DomTranslator } from "@/components/i18n/dom-translator";
import { ThemeProvider } from "@/components/theme/theme-provider";
import { PwaRegister } from "@/components/shell/pwa-register";
import { VisualViewportSync } from "@/components/shell/visual-viewport-sync";
import { AppBootGate } from "@/components/shell/app-boot-gate";
import { RuntimeConfigProvider } from "@/components/config/runtime-config-provider";
import { isServerLocalOnlyEnv } from "@/lib/config/local-only";
import { MotionRoot } from "@/components/motion/motion-primitives";
import { RouteDirectionProvider } from "@/components/motion/route-direction-context";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { UI_STYLE_BOOT_SCRIPT } from "@/lib/ui-style-shared";
import { UiStyleSync } from "@/components/theme/ui-style-sync";
import "./globals.css";
import "./macrofactor-theme.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin", "cyrillic"],
});

const archivo = Archivo({
  variable: "--font-archivo",
  subsets: ["latin"],
  axes: ["wdth"],
});

// Archivo has no Cyrillic: Ukrainian titles fall through to Roboto Flex, a similar wide grotesque.
const robotoFlex = Roboto_Flex({
  variable: "--font-title-cyrillic",
  subsets: ["cyrillic"],
  axes: ["wdth"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "OpenFactor",
  description: "100% free, offline-first calorie and macro tracking with AI meal scanning and adherence-neutral analytics.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/icons/icon.svg", type: "image/svg+xml" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "OpenFactor",
  },
  formatDetection: {
    telephone: false,
    date: false,
    email: false,
    address: false,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#1f1f1f" },
    { media: "(prefers-color-scheme: light)", color: "#f2f4f8" },
  ],
};

export const dynamic = "force-dynamic";

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const serverLocalOnly = isServerLocalOnlyEnv();

  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${archivo.variable} ${robotoFlex.variable} dark h-full antialiased`}
      data-ui="mf"
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: UI_STYLE_BOOT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col bg-background text-foreground font-sans">
        <ThemeProvider defaultTheme="dark">
          <UiStyleSync />
          <RuntimeConfigProvider serverLocalOnly={serverLocalOnly}>
            <MotionRoot>
              <RouteDirectionProvider>
                <PwaRegister />
                <VisualViewportSync />
                <DomTranslator />
                <AppBootGate>{children}</AppBootGate>
              </RouteDirectionProvider>
            </MotionRoot>
          </RuntimeConfigProvider>
          {!serverLocalOnly && <Analytics />}
          {!serverLocalOnly && <SpeedInsights />}
        </ThemeProvider>
      </body>
    </html>
  );
}
