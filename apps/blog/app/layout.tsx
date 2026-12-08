import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Header } from "@mfe-lite/ui";
import { LikesProvider } from "@mfe-lite/ui/likes";
import "@mfe-lite/ui/styles.css";

// Exposed as CSS variables; the shared stylesheet reads them as --sans and --mono.
const geistSans = Geist({ subsets: ["latin"], variable: "--font-geist-sans" });
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono" });

export const metadata: Metadata = {
  title: { default: "MFE Lite", template: "%s · MFE Lite" },
  description: "Blog zone of MFE Lite without Vercel.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable}`}>
      <body>
        {/* This zone's likes store, for blog pages. Embedded in a shell page, blog components use the shell's. */}
        <LikesProvider owner="blog">
          <Header zone="blog" />
          <main>{children}</main>
        </LikesProvider>
      </body>
    </html>
  );
}
