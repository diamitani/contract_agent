"use client"

import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  limit,
  serverTimestamp,
  type Timestamp,
} from "firebase/firestore"
import { auth, db } from "./client"
import { handleFirestoreError, OperationType } from "./errors"

export interface SavedContractRecord {
  id: string
  ownerUid: string
  templateSlug: string
  title: string
  category: string
  content: string
  fields?: Record<string, string>
  deliverables?: Record<string, unknown>
  status: "draft" | "finalized" | "sent" | "signed"
  createdAt?: Timestamp
  updatedAt?: Timestamp
}

export interface SignerEntry {
  id: string
  name: string
  email: string
  role: string
  status: "pending" | "signed"
  signedAt?: string
  signatureDataUrl?: string
  signatureType?: "drawn" | "typed"
  typedName?: string
  consentAccepted?: boolean
}

export interface AuditLogEntry {
  action: string
  actor: string
  timestamp: string
  details?: string
}

export interface SignatureRequestRecord {
  token: string
  ownerUid: string
  contractId?: string
  contractTitle: string
  contractContent: string
  contentHash: string
  senderName: string
  senderEmail?: string
  note?: string
  provider: "native" | "opensign" | "documenso"
  externalDocumentId?: string
  externalSignUrl?: string
  signers: SignerEntry[]
  status: "pending" | "partially_signed" | "completed"
  auditLog: AuditLogEntry[]
  createdAt?: Timestamp
  updatedAt?: Timestamp
  completedAt?: Timestamp
}

function generateSafeId(prefix: string, bytes = 12): string {
  const arr = new Uint8Array(bytes)
  crypto.getRandomValues(arr)
  const hex = Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("")
  return `${prefix}_${hex}`
}

export async function sha256Hex(text: string): Promise<string> {
  const encoded = new TextEncoder().encode(text)
  const digest = await crypto.subtle.digest("SHA-256", encoded)
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("")
}

export async function listUserContracts(ownerUid: string): Promise<SavedContractRecord[]> {
  if (!ownerUid) return []
  const path = "contracts"
  try {
    const q = query(
      collection(db, path),
      where("ownerUid", "==", ownerUid),
      limit(50),
    )
    const snap = await getDocs(q)
    const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SavedContractRecord, "id">) }))
    return rows.sort((a, b) => (b.updatedAt?.toMillis?.() || 0) - (a.updatedAt?.toMillis?.() || 0))
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path)
  }
}

export async function createSavedContract(input: {
  templateSlug: string
  title: string
  category: string
  content: string
  fields?: Record<string, string>
  deliverables?: Record<string, unknown>
  status?: "draft" | "finalized" | "sent" | "signed"
}): Promise<SavedContractRecord> {
  const uid = auth.currentUser?.uid
  if (!uid) throw new Error("Sign in to save contracts to your cloud vault.")
  const id = generateSafeId("ctr", 10)
  const path = `contracts/${id}`
  const safeSlug = input.templateSlug.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 100) || "custom-contract"

  const payload = {
    ownerUid: uid,
    templateSlug: safeSlug,
    title: input.title.trim().slice(0, 200) || "Untitled Contract",
    category: input.category.trim().slice(0, 80) || "Music Business",
    content: input.content.slice(0, 150000),
    fields: input.fields || {},
    deliverables: input.deliverables || {},
    status: input.status || "finalized",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }

  try {
    await setDoc(doc(db, "contracts", id), payload)
    return {
      id,
      ownerUid: uid,
      templateSlug: payload.templateSlug,
      title: payload.title,
      category: payload.category,
      content: payload.content,
      fields: payload.fields,
      deliverables: payload.deliverables,
      status: payload.status,
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path)
  }
}

export async function updateSavedContractStatus(
  contractId: string,
  status: "draft" | "finalized" | "sent" | "signed",
): Promise<void> {
  const path = `contracts/${contractId}`
  try {
    await updateDoc(doc(db, "contracts", contractId), {
      status,
      updatedAt: serverTimestamp(),
    })
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path)
  }
}

export async function deleteSavedContract(contractId: string): Promise<void> {
  const path = `contracts/${contractId}`
  try {
    await deleteDoc(doc(db, "contracts", contractId))
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path)
  }
}

export async function createSignatureEnvelope(input: {
  contractId?: string
  contractTitle: string
  contractContent: string
  senderName: string
  senderEmail?: string
  note?: string
  provider: "native" | "opensign" | "documenso"
  externalDocumentId?: string
  externalSignUrl?: string
  signers: Array<{ name: string; email: string; role: string }>
}): Promise<SignatureRequestRecord> {
  const uid = auth.currentUser?.uid
  if (!uid) throw new Error("Sign in to send contracts for signature.")

  const token = generateSafeId("sig", 16)
  const contentHash = await sha256Hex(input.contractContent)
  const nowIso = new Date().toISOString()

  const normalizedSigners: SignerEntry[] = input.signers.slice(0, 10).map((s, idx) => ({
    id: `signer_${idx + 1}`,
    name: s.name.trim().slice(0, 120),
    email: s.email.trim().slice(0, 254),
    role: s.role.trim().slice(0, 80) || "Party",
    status: "pending",
  }))

  const auditLog: AuditLogEntry[] = [
    {
      action: "envelope_created",
      actor: input.senderName.trim().slice(0, 120),
      timestamp: nowIso,
      details: `Sent via ${input.provider} to ${normalizedSigners.length} recipient(s)`,
    },
  ]

  const payload: Record<string, unknown> = {
    token,
    ownerUid: uid,
    contractTitle: input.contractTitle.trim().slice(0, 200),
    contractContent: input.contractContent.slice(0, 150000),
    contentHash,
    senderName: input.senderName.trim().slice(0, 120),
    provider: input.provider,
    signers: normalizedSigners,
    status: "pending",
    auditLog,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }

  if (input.contractId) payload.contractId = input.contractId.slice(0, 128)
  if (input.senderEmail) payload.senderEmail = input.senderEmail.trim().slice(0, 254)
  if (input.note) payload.note = input.note.trim().slice(0, 1000)
  if (input.externalDocumentId) payload.externalDocumentId = input.externalDocumentId.slice(0, 200)
  if (input.externalSignUrl) payload.externalSignUrl = input.externalSignUrl.slice(0, 500)

  const path = `signatureRequests/${token}`
  try {
    await setDoc(doc(db, "signatureRequests", token), payload)
    return {
      token,
      ownerUid: uid,
      contractId: input.contractId,
      contractTitle: payload.contractTitle as string,
      contractContent: payload.contractContent as string,
      contentHash,
      senderName: payload.senderName as string,
      senderEmail: input.senderEmail,
      note: input.note,
      provider: input.provider,
      externalDocumentId: input.externalDocumentId,
      externalSignUrl: input.externalSignUrl,
      signers: normalizedSigners,
      status: "pending",
      auditLog,
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path)
  }
}

export async function listUserSignatureRequests(ownerUid: string): Promise<SignatureRequestRecord[]> {
  if (!ownerUid) return []
  const path = "signatureRequests"
  try {
    const q = query(
      collection(db, path),
      where("ownerUid", "==", ownerUid),
      limit(50),
    )
    const snap = await getDocs(q)
    const rows = snap.docs.map((d) => d.data() as SignatureRequestRecord)
    return rows.sort((a, b) => (b.updatedAt?.toMillis?.() || 0) - (a.updatedAt?.toMillis?.() || 0))
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path)
  }
}

export async function getSignatureEnvelopeByToken(token: string): Promise<SignatureRequestRecord | null> {
  if (!token || token.length < 16) return null
  const path = `signatureRequests/${token}`
  try {
    const snap = await getDoc(doc(db, "signatureRequests", token))
    if (!snap.exists()) return null
    return snap.data() as SignatureRequestRecord
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path)
  }
}

export async function recordSignerCompletion(input: {
  token: string
  signerId: string
  signatureDataUrl?: string
  signatureType: "drawn" | "typed"
  typedName: string
}): Promise<SignatureRequestRecord> {
  const path = `signatureRequests/${input.token}`
  try {
    const ref = doc(db, "signatureRequests", input.token)
    const snap = await getDoc(ref)
    if (!snap.exists()) {
      throw new Error("Signature envelope not found.")
    }
    const existing = snap.data() as SignatureRequestRecord
    if (existing.status === "completed") {
      throw new Error("This contract has already been fully executed.")
    }

    const nowIso = new Date().toISOString()
    const updatedSigners: SignerEntry[] = existing.signers.map((s) => {
      if (s.id !== input.signerId) return s
      return {
        ...s,
        status: "signed",
        signedAt: nowIso,
        signatureType: input.signatureType,
        typedName: input.typedName.trim().slice(0, 120),
        signatureDataUrl: input.signatureDataUrl ? input.signatureDataUrl.slice(0, 80000) : undefined,
        consentAccepted: true,
      }
    })

    const targetSigner = existing.signers.find((s) => s.id === input.signerId)
    const allSigned = updatedSigners.every((s) => s.status === "signed")
    const nextStatus: "pending" | "partially_signed" | "completed" = allSigned
      ? "completed"
      : "partially_signed"

    const nextAuditLog: AuditLogEntry[] = [
      ...existing.auditLog.slice(0, 48),
      {
        action: "signer_completed",
        actor: targetSigner ? `${targetSigner.name} (${targetSigner.email})` : input.typedName,
        timestamp: nowIso,
        details: `Signed electronically (${input.signatureType})`,
      },
    ]

    const updatePayload: Record<string, unknown> = {
      signers: updatedSigners,
      status: nextStatus,
      auditLog: nextAuditLog,
      updatedAt: serverTimestamp(),
    }
    if (allSigned) {
      updatePayload.completedAt = serverTimestamp()
    }

    await updateDoc(ref, updatePayload)
    return {
      ...existing,
      signers: updatedSigners,
      status: nextStatus,
      auditLog: nextAuditLog,
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path)
  }
}

export async function deleteSignatureEnvelope(token: string): Promise<void> {
  const path = `signatureRequests/${token}`
  try {
    await deleteDoc(doc(db, "signatureRequests", token))
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path)
  }
}
