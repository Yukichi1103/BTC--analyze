import type { Metadata, Viewport } from "next";
import "./globals.css";

const base = process.env.NEXT_PUBLIC_BASE_PATH || "";
export const metadata: Metadata = { title: "BTC AI Analyzer", description: "実データに基づく個人用ビットコイン分析", manifest: `${base}/manifest.webmanifest`, appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "BTC Analyzer" } };
export const viewport: Viewport = { themeColor: "#080D16", width: "device-width", initialScale: 1, viewportFit: "cover" };
export default function RootLayout({children}:{children:React.ReactNode}) { return <html lang="ja"><body>{children}</body></html>; }
