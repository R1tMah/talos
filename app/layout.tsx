import type { Metadata, Viewport } from "next";
import { Space_Grotesk, Source_Serif_4 } from "next/font/google";
import type { ReactNode } from "react";
import { ErrorReporter } from "@/components/ErrorReporter";
import { AccountPaused } from "@/components/AccountPaused";
import { StorageOwnerGuard } from "@/components/StorageOwnerGuard";
import { KeyboardInset } from "@/components/KeyboardInset";
import { TabBar } from "@/components/TabBar";
import { RestWatcher } from "@/components/RestWatcher";
import { ServiceWorker } from "@/components/ServiceWorker";
import { SwipeNav } from "@/components/SwipeNav";
import { UndoToast } from "@/components/UndoToast";
import { InboxBanner } from "@/components/InboxBanner";
import { OnboardingGate } from "@/components/onboarding/OnboardingGate";
import { Ready, StoreProvider } from "@/lib/store";
import { featuresScript } from "@/lib/features/featuresScript";
import "./globals.css";

export const metadata: Metadata = {
  title: "TALOS",
  description: "Personal tracking",
  applicationName: "TALOS",
  appleWebApp: { capable: true, title: "TALOS", statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#3d1a78" }, // top of the purple gradient
    { media: "(prefers-color-scheme: light)", color: "#f5f6f8" },
  ],
};

// The TALOS wordmark's typeface, self-hosted at build time (the rest of the app uses the system font).
const wordmark = Space_Grotesk({ subsets: ["latin"], display: "swap", variable: "--font-wordmark" });
// Chat replies are set in a serif, like Claude's chat.
const reply = Source_Serif_4({ subsets: ["latin"], display: "swap", variable: "--font-reply" });

// Applies a saved theme override before first paint.
const themeScript = `try{var t=localStorage.getItem("talos.theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${wordmark.variable} ${reply.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <script dangerouslySetInnerHTML={{ __html: featuresScript }} />
      </head>
      <body>
        <ErrorReporter />
        <StorageOwnerGuard />
        <KeyboardInset />
        <StoreProvider>
          <Ready>{children}</Ready>
          <TabBar />
          <SwipeNav />
          <RestWatcher />
          <UndoToast />
          <InboxBanner />
          <OnboardingGate />
          <ServiceWorker />
          <AccountPaused />
        </StoreProvider>
      </body>
    </html>
  );
}
