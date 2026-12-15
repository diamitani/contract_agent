"use client"

import { useFirebase } from "@/lib/firebase/provider"

export function useAuthUser() {
  const { user, profile, authReady, logOut } = useFirebase()

  return {
    user: user
      ? {
          id: user.uid,
          email: user.email || "",
          name: profile?.stageName || profile?.displayName || user.displayName || "Artist",
        }
      : null,
    loading: !authReady,
    logout: logOut,
    signOut: logOut,
  }
}
