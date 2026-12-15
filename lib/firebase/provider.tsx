"use client"

import React, { createContext, useContext, useEffect, useState, useCallback } from "react"
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth"
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  serverTimestamp,
  type Timestamp,
} from "firebase/firestore"
import { auth, db, googleProvider } from "./client"
import { handleFirestoreError, OperationType } from "./errors"

export interface ContractArsenalDefaults {
  legalName?: string
  businessName?: string
  proAffiliation?: string
  businessAddress?: string
  cityStateZip?: string
  phone?: string
  contactEmail?: string
  website?: string
  defaultBookingFee?: string
  defaultBeatLeaseFee?: string
  defaultExclusiveFee?: string
  defaultRoyaltySplit?: string
  defaultDepositPercent?: string
  defaultState?: string
  defaultPaymentTerms?: string
  defaultCancellationNotice?: string
  brandTagline?: string
  onboardingCompleted?: boolean
}

export interface ArtistProfile {
  uid: string
  email: string
  displayName: string
  stageName?: string
  artistType?: string
  genre?: string
  careerStage?: string
  contractDefaults?: ContractArsenalDefaults
  createdAt?: Timestamp
  updatedAt?: Timestamp
}

interface FirebaseContextValue {
  user: User | null
  profile: ArtistProfile | null
  authReady: boolean
  profileLoading: boolean
  signInWithGoogle: () => Promise<User | null>
  logOut: () => Promise<void>
  saveProfile: (input: {
    displayName?: string
    stageName?: string
    artistType?: string
    genre?: string
    careerStage?: string
    contractDefaults?: ContractArsenalDefaults
  }) => Promise<void>
  refreshProfile: () => Promise<void>
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null)

function sanitizeArsenal(input?: ContractArsenalDefaults): ContractArsenalDefaults {
  if (!input) return {}
  const cleanStr = (v?: string, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "")
  return {
    legalName: cleanStr(input.legalName, 120),
    businessName: cleanStr(input.businessName, 140),
    proAffiliation: cleanStr(input.proAffiliation, 40),
    businessAddress: cleanStr(input.businessAddress, 200),
    cityStateZip: cleanStr(input.cityStateZip, 120),
    phone: cleanStr(input.phone, 40),
    contactEmail: cleanStr(input.contactEmail, 254),
    website: cleanStr(input.website, 200),
    defaultBookingFee: cleanStr(input.defaultBookingFee, 60),
    defaultBeatLeaseFee: cleanStr(input.defaultBeatLeaseFee, 60),
    defaultExclusiveFee: cleanStr(input.defaultExclusiveFee, 60),
    defaultRoyaltySplit: cleanStr(input.defaultRoyaltySplit, 120),
    defaultDepositPercent: cleanStr(input.defaultDepositPercent, 40),
    defaultState: cleanStr(input.defaultState, 60),
    defaultPaymentTerms: cleanStr(input.defaultPaymentTerms, 200),
    defaultCancellationNotice: cleanStr(input.defaultCancellationNotice, 200),
    brandTagline: cleanStr(input.brandTagline, 180),
    onboardingCompleted: Boolean(input.onboardingCompleted),
  }
}

export function FirebaseProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [profile, setProfile] = useState<ArtistProfile | null>(null)
  const [authReady, setAuthReady] = useState(false)
  const [profileLoading, setProfileLoading] = useState(false)

  const loadOrCreateProfile = useCallback(async (firebaseUser: User) => {
    setProfileLoading(true)
    const userRef = doc(db, "users", firebaseUser.uid)
    try {
      const snap = await getDoc(userRef)
      if (snap.exists()) {
        setProfile(snap.data() as ArtistProfile)
      } else {
        const displayName = (firebaseUser.displayName || firebaseUser.email?.split("@")[0] || "Artist").slice(0, 120)
        const email = (firebaseUser.email || "").slice(0, 254)
        const newProfile = {
          uid: firebaseUser.uid,
          email,
          displayName,
          stageName: displayName,
          artistType: "Independent Artist",
          genre: "",
          careerStage: "",
          contractDefaults: {
            contactEmail: email,
            defaultDepositPercent: "50%",
            onboardingCompleted: false,
          },
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }
        await setDoc(userRef, newProfile)
        const created = await getDoc(userRef)
        if (created.exists()) {
          setProfile(created.data() as ArtistProfile)
        }
      }
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.GET, `users/${firebaseUser.uid}`)
      } catch {
        setProfile({
          uid: firebaseUser.uid,
          email: firebaseUser.email || "",
          displayName: firebaseUser.displayName || "Artist",
          stageName: firebaseUser.displayName || "Artist",
        })
      }
    } finally {
      setProfileLoading(false)
    }
  }, [])

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser)
      setAuthReady(true)
      if (firebaseUser) {
        await loadOrCreateProfile(firebaseUser)
      } else {
        setProfile(null)
      }
    })
    return unsubscribe
  }, [loadOrCreateProfile])

  const signInWithGoogle = useCallback(async () => {
    const credential = await signInWithPopup(auth, googleProvider)
    return credential.user
  }, [])

  const logOut = useCallback(async () => {
    await signOut(auth)
    setProfile(null)
  }, [])

  const saveProfile = useCallback(
    async (input: {
      displayName?: string
      stageName?: string
      artistType?: string
      genre?: string
      careerStage?: string
      contractDefaults?: ContractArsenalDefaults
    }) => {
      if (!auth.currentUser) throw new Error("You must be signed in to update your profile.")
      const uid = auth.currentUser.uid
      const userRef = doc(db, "users", uid)
      const payload: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      }
      if (input.displayName !== undefined) payload.displayName = input.displayName.trim().slice(0, 120) || "Artist"
      if (input.stageName !== undefined) payload.stageName = input.stageName.trim().slice(0, 120)
      if (input.artistType !== undefined) payload.artistType = input.artistType.trim().slice(0, 80)
      if (input.genre !== undefined) payload.genre = input.genre.trim().slice(0, 80)
      if (input.careerStage !== undefined) payload.careerStage = input.careerStage.trim().slice(0, 80)
      if (input.contractDefaults !== undefined) {
        payload.contractDefaults = sanitizeArsenal(input.contractDefaults)
      }

      try {
        const snap = await getDoc(userRef)
        if (snap.exists()) {
          await updateDoc(userRef, payload)
        } else {
          await setDoc(userRef, {
            uid,
            email: (auth.currentUser.email || "").slice(0, 254),
            displayName: (input.displayName || auth.currentUser.displayName || "Artist").trim().slice(0, 120),
            stageName: (input.stageName || auth.currentUser.displayName || "").trim().slice(0, 120),
            artistType: (input.artistType || "Independent Artist").trim().slice(0, 80),
            genre: (input.genre || "").trim().slice(0, 80),
            careerStage: (input.careerStage || "").trim().slice(0, 80),
            contractDefaults: sanitizeArsenal(input.contractDefaults),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        }
        const refreshed = await getDoc(userRef)
        if (refreshed.exists()) {
          setProfile(refreshed.data() as ArtistProfile)
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`)
      }
    },
    [],
  )

  const refreshProfile = useCallback(async () => {
    if (auth.currentUser) {
      await loadOrCreateProfile(auth.currentUser)
    }
  }, [loadOrCreateProfile])

  return (
    <FirebaseContext.Provider
      value={{
        user,
        profile,
        authReady,
        profileLoading,
        signInWithGoogle,
        logOut,
        saveProfile,
        refreshProfile,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  )
}

export function useFirebase() {
  const ctx = useContext(FirebaseContext)
  if (!ctx) {
    throw new Error("useFirebase must be used within a FirebaseProvider")
  }
  return ctx
}
