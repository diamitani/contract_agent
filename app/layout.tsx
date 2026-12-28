import Script from "next/script";
import type React from "react"
import type { Metadata } from "next"
import { Analytics } from "@vercel/analytics/next"
import "./globals.css"
import { Toaster } from "@/components/ui/toaster"
import { FirebaseProvider } from "@/lib/firebase/provider"

export const metadata: Metadata = {
  title: "ArtispreneurContracts — Powered by Artispreneur",
  description:
    "AI-powered music contract agent with 30 industry templates, contract risk review, cloud vault, and built-in e-signature sending — powered by Artispreneur.",
  icons: {
    icon: "/assets/aistudio/artispreneur-logo_810f79e5.png",
    apple: "/assets/aistudio/artispreneur-logo_810f79e5.png",
  },
  openGraph: {
    title: "ArtispreneurContracts — Powered by Artispreneur",
    description:
      "Generate, review, and e-sign 30 vetted music industry contracts in minutes — built for independent artists, producers, songwriters, and managers.",
  },
}

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="dark">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;700&family=Playfair+Display:ital,wght@0,400..800;1,400..700&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="font-sans antialiased bg-[#050505] text-[#FAFAFA]">
        <FirebaseProvider>
          {children}
          <Toaster />
        </FirebaseProvider>
        <Analytics />
        <Script src="https://www.googletagmanager.com/gtag/js?id=G-GE8HM4V772" strategy="afterInteractive" />
        <Script id="ga4" strategy="afterInteractive">{`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','G-GE8HM4V772');`}</Script>
      </body>
    </html>
  )
}
