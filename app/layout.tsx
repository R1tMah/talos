import type { Metadata, Viewport } from "next";
import { Space_Grotesk, Source_Serif_4 } from "next/font/google";
import type { ReactNode } from "react";
import { ErrorReporter } from "@/components/ErrorReporter";
import { FakePrivateJournals } from "@/components/FakePrivateJournals";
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
import { StagingBanner } from "@/components/StagingBanner";
import { VersionCheck } from "@/components/VersionCheck";
import { IS_STAGING } from "@/lib/isStaging";
import { Ready, StoreProvider } from "@/lib/store";
import { PrivateJournalsProvider } from "@/components/PrivateJournalsProvider";
import { featuresScript } from "@/lib/features/featuresScript";
import { themeScript } from "@/lib/themeScript";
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
  themeColor: "#3d1a78",
};

// The TALOS wordmark's typeface, self-hosted at build time (the rest of the app uses the system font).
const wordmark = Space_Grotesk({ subsets: ["latin"], display: "swap", variable: "--font-wordmark" });
// Chat replies are set in a serif, like Claude's chat.
const reply = Source_Serif_4({ subsets: ["latin"], display: "swap", variable: "--font-reply" });

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="dark" className={`${wordmark.variable} ${reply.variable}${IS_STAGING ? " staging" : ""}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <script dangerouslySetInnerHTML={{ __html: featuresScript }} />
      </head>
      <body>
        <StagingBanner />
        <ErrorReporter />
        <StorageOwnerGuard />
        <KeyboardInset />
        <VersionCheck />
        <StoreProvider>
          <PrivateJournalsProvider>
            <Ready>
              <FakePrivateJournals>{children}</FakePrivateJournals>
            </Ready>
            <TabBar />
            <SwipeNav />
            <RestWatcher />
            <UndoToast />
            <InboxBanner />
            <OnboardingGate />
            <ServiceWorker />
            <AccountPaused />
          </PrivateJournalsProvider>
        </StoreProvider>
      </body>
    </html>
  );
}
