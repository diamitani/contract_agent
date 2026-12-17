"use client"

import { initializeApp, getApps, getApp, type FirebaseApp } from "firebase/app"
import { getAuth, GoogleAuthProvider, type Auth } from "firebase/auth"
import { getFirestore, doc, getDocFromServer, type Firestore } from "firebase/firestore"
import firebaseConfig from "../../firebase-applet-config.json"

const app: FirebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig)

// CRITICAL: Always pass firebaseConfig.firestoreDatabaseId explicitly
export const db: Firestore = getFirestore(app, firebaseConfig.firestoreDatabaseId)
export const auth: Auth = getAuth(app)
export const googleProvider = new GoogleAuthProvider()
googleProvider.setCustomParameters({ prompt: "select_account" })

let connectionTested = false

async function testConnection() {
  if (connectionTested) return
  connectionTested = true
  try {
    await getDocFromServer(doc(db, "test", "connection"))
  } catch (error) {
    if (error instanceof Error && error.message.includes("the client is offline")) {
      console.error("Please check your Firebase configuration.")
    }
  }
}

if (typeof window !== "undefined") {
  testConnection()
}

export { app }
