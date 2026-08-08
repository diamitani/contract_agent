/**
 * Frontend proxy for the Artispreneur Music Contract Agent backend.
 * 
 * All /api/agent/* requests are forwarded to the backend agent service.
 * This keeps the frontend thin — the agent is the single source of truth.
 */
import { NextRequest, NextResponse } from "next/server"

const BACKEND_AGENT_URL = process.env.BACKEND_AGENT_URL || "http://localhost:8000"

async function proxyToAgent(request: NextRequest, pathSegments: string[]) {
  const path = pathSegments.join("/")
  const url = `${BACKEND_AGENT_URL}/agent/${path}`

  // Forward query params
  const searchParams = request.nextUrl.searchParams
  const fullUrl = searchParams.toString() ? `${url}?${searchParams}` : url

  console.log(`[agent-proxy] ${request.method} ${fullUrl}`)

  try {
    // Forward headers (pass auth token)
    const headers: Record<string, string> = {}
    request.headers.forEach((value, key) => {
      // Forward relevant headers, strip host/origin
      if (!["host", "origin", "connection"].includes(key.toLowerCase())) {
        headers[key] = value
      }
    })

    const body = request.method !== "GET" && request.method !== "HEAD"
      ? await request.text()
      : undefined

    const response = await fetch(fullUrl, {
      method: request.method,
      headers: {
        "Content-Type": "application/json",
        ...headers,
      },
      body,
      // @ts-ignore - duplex is valid in fetch spec
      duplex: body ? "half" : undefined,
    })

    // For file downloads (render endpoint), pass through the raw response
    const contentType = response.headers.get("content-type") || ""
    if (contentType.includes("application/vnd.openxmlformats") || contentType.includes("application/octet-stream")) {
      const blob = await response.blob()
      const contentDisposition = response.headers.get("content-disposition")
      const responseHeaders: Record<string, string> = {
        "Content-Type": contentType,
      }
      if (contentDisposition) {
        responseHeaders["Content-Disposition"] = contentDisposition
      }
      return new NextResponse(blob, {
        status: response.status,
        headers: responseHeaders,
      })
    }

    const data = await response.json()

    if (!response.ok) {
      return NextResponse.json(
        { error: data.detail || "Agent backend error", ...data },
        { status: response.status }
      )
    }

    return NextResponse.json(data, { status: response.status })
  } catch (error) {
    console.error("[agent-proxy] Failed to reach backend:", error)

    // Fallback: return a helpful error so the frontend can degrade gracefully
    return NextResponse.json(
      {
        error: "Agent backend unavailable",
        message: "The contract agent backend is not running. Start it with: cd backend && uvicorn app.main:app --reload",
        fallback: true,
      },
      { status: 503 }
    )
  }
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  const { path } = await params
  return proxyToAgent(request, path)
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  const { path } = await params
  return proxyToAgent(request, path)
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  const { path } = await params
  return proxyToAgent(request, path)
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  const { path } = await params
  return proxyToAgent(request, path)
}