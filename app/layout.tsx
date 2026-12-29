import type { Metadata } from "next";
import type { ReactNode } from "react";
// Self-hosted fonts, so the page makes no requests to a font service.
import "@fontsource-variable/archivo/wdth.css";
import "@fontsource-variable/newsreader/opsz.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "@fontsource/tiro-devanagari-hindi/400.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Ask about Higher Education in India",
  description: "Question answering over the National Education Policy 2020 and official higher education sources, with page citations.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-GB">
      <body>{children}</body>
    </html>
  );
}
