"use client"

import React, { Suspense, useEffect, useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { ArrowRight, Loader2, ShieldCheck } from "lucide-react"
import { Header } from "@/components/header"
import { Button } from "@/components/ui/button"
import { useFirebase } from "@/lib/firebase/provider"

function SignInForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const rawNext = searchParams.get("next") || "/dashboard"
  const safeNext = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/dashboard"

  const { user, authReady, signInWithGoogle } = useFirebase()
  const [signingIn, setSigningIn] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (authReady && user) {
      router.replace(safeNext)
    }
  }, [authReady, user, router, safeNext])

  const handleGoogleSignIn = async () => {
    setError(null)
    setSigningIn(true)
    try {
      await signInWithGoogle()
      router.push(safeNext)
    } catch (err: any) {
      const code = err?.code || ""
      if (code === "auth/popup-closed-by-user") {
        setError("Sign-in popup was closed before completing authentication.")
      } else if (code === "auth/popup-blocked") {
        setError("Your browser blocked the Google sign-in popup. Please allow popups and try again.")
      } else {
        setError(err instanceof Error ? err.message : "Unable to sign in with Google right now.")
      }
    } finally {
      setSigningIn(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#050505] text-[#FAFAFA] flex flex-col">
      <Header />

      <main className="flex-1 flex items-center justify-center px-4 py-16">
        <div className="w-full max-w-md rounded-lg border border-white/12 bg-[#0A0A0A] p-8 space-y-7">
          <div className="space-y-2 text-center">
            <img
              src="/assets/aistudio/artispreneur-logo_810f79e5.png"
              alt="Artispreneur"
              className="h-14 w-14 mx-auto object-contain mb-2"
            />
            <p className="text-[11px] uppercase tracking-[0.22em] text-[#C9A227] font-semibold">
              ArtispreneurContracts · Powered by Artispreneur
            </p>
            <h1 className="font-serif text-3xl font-bold text-white">Sign In to Your Vault</h1>
            <p className="text-sm text-white/55">
              Access your saved music contracts, track electronic signatures, and sync across devices.
            </p>
          </div>

          {error && (
            <div className="rounded-md border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-300">
              {error}
            </div>
          )}

          <div className="space-y-3">
            <Button
              type="button"
              disabled={signingIn || !authReady}
              onClick={handleGoogleSignIn}
              className="w-full h-12 bg-white hover:bg-white/90 text-black font-semibold text-sm flex items-center justify-center gap-3"
            >
              {signingIn ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                  />
                  <path
                    fill="#34A853"
                    d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 000 10.76l3.98-3.09z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                  />
                </svg>
              )}
              {signingIn ? "Connecting to Google..." : "Continue with Google"}
            </Button>

            <div className="flex items-center justify-center gap-2 text-xs text-white/45 pt-1">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              <span>Secured by Firebase Authentication & Cloud Firestore</span>
            </div>
          </div>

          <div className="pt-5 border-t border-white/10 text-center space-y-2">
            <p className="text-xs text-white/55">
              New to ArtispreneurContracts?{" "}
              <Link href="/auth/sign-up" className="text-[#C9A227] hover:underline font-medium">
                Set up your artist profile
              </Link>
            </p>
            <p className="text-xs text-white/45">
              Or{" "}
              <Link href="/generate" className="text-white/75 hover:text-white inline-flex items-center gap-1">
                try the Contract Agent right now
                <ArrowRight className="h-3 w-3" />
              </Link>
            </p>
          </div>
        </div>
      </main>
    </div>
  )
}

export default function SignInPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#050505] flex items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-[#C9A227]" />
        </div>
      }
    >
      <SignInForm />
    </Suspense>
  )
}
