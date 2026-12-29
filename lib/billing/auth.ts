// Server-side check of the Firebase sign-in: verifies the ID token sent by the browser.
import { createRemoteJWKSet, jwtVerify } from "jose"
import firebaseConfig from "../../firebase-applet-config.json"

const keys = createRemoteJWKSet(
  new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"),
)

export interface Buyer {
  uid: string
  email: string
  name?: string
}

export async function getBuyer(request: Request): Promise<Buyer | null> {
  const header = request.headers.get("authorization") || ""
  const token = header.startsWith("Bearer ") ? header.slice(7) : ""
  if (!token) return null
  try {
    const { payload } = await jwtVerify(token, keys, {
      issuer: `https://securetoken.google.com/${firebaseConfig.projectId}`,
      audience: firebaseConfig.projectId,
      algorithms: ["RS256"],
    })
    if (!payload.sub || typeof payload.email !== "string" || payload.email_verified !== true) return null
    return { uid: payload.sub, email: payload.email, name: typeof payload.name === "string" ? payload.name : undefined }
  } catch {
    return null
  }
}
