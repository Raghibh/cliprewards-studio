import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ClipRewards Studio — AI Video Clipper & Line-by-Line Captions",
  description:
    "Create viral 9:16 vertical clips from YouTube or desktop videos for Content Rewards campaigns with interactive line-by-line captions, credits, and subscriptions.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#07090f] text-slate-100 antialiased selection:bg-amber-400/30 selection:text-amber-200">
        {children}
      </body>
    </html>
  );
}
