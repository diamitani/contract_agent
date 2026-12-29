"use client"

import { signInWithPopup } from "firebase/auth"
import { auth, googleProvider } from "@/lib/firebase/client"

export async function authHeaders(): Promise<Record<string, string>> {
  await auth.authStateReady()
  const token = await auth.currentUser?.getIdToken()
  return token ? { Authorization: `Bearer ${token}` } : {}
}

/**
 * Call before any export or signature. Signs the person in if needed, then
 * confirms a purchase. Sends them to pricing when they have not paid.
 */
export async function ensurePaid(contractKey: string): Promise<boolean> {
  try {
    await auth.authStateReady()
    if (!auth.currentUser) await signInWithPopup(auth, googleProvider)
    const res = await fetch("/api/entitlement", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(await authHeaders()) },
      body: JSON.stringify({ contractKey }),
    })
    if (res.ok) return true
    if (res.status === 402) {
      const url = `/pricing?contract=${encodeURIComponent(contractKey)}`
      if (confirm("Downloading and e-signing need a purchase: $9.99 for this contract or $4.99/month. Open pricing?")) {
        if (!window.open(url, "_blank")) window.location.href = url
      }
      return false
    }
    const data = await res.json().catch(() => ({}))
    alert(data.error || "Could not check your purchase. Please try again.")
    return false
  } catch {
    alert("Sign in with Google to download or send for signature.")
    return false
  }
}
