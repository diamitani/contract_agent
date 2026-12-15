"use client"

import React, { useEffect, useRef, useState } from "react"
import { Eraser, PenTool, Type } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

export interface SignatureValue {
  type: "drawn" | "typed"
  typedName: string
  dataUrl?: string
}

interface SignaturePadProps {
  defaultName?: string
  onChange: (value: SignatureValue | null) => void
}

export function SignaturePad({ defaultName = "", onChange }: SignaturePadProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [mode, setMode] = useState<"drawn" | "typed">("drawn")
  const [typedName, setTypedName] = useState(defaultName)
  const [isDrawing, setIsDrawing] = useState(false)
  const [hasStrokes, setHasStrokes] = useState(false)

  useEffect(() => {
    setTypedName(defaultName)
  }, [defaultName])

  useEffect(() => {
    if (mode === "typed") {
      if (typedName.trim().length >= 2) {
        onChange({ type: "typed", typedName: typedName.trim() })
      } else {
        onChange(null)
      }
    } else if (!hasStrokes) {
      onChange(null)
    }
  }, [mode, typedName, hasStrokes, onChange])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext("2d")
    if (!ctx) return
    ctx.fillStyle = "#FFFFFF"
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.strokeStyle = "#111111"
    ctx.lineWidth = 2.4
    ctx.lineCap = "round"
    ctx.lineJoin = "round"
  }, [mode])

  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    if (!canvas) return { x: 0, y: 0 }
    const rect = canvas.getBoundingClientRect()
    const scaleX = canvas.width / rect.width
    const scaleY = canvas.height / rect.height
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    }
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext("2d")
    if (!canvas || !ctx) return
    canvas.setPointerCapture(e.pointerId)
    const pt = getPoint(e)
    ctx.beginPath()
    ctx.moveTo(pt.x, pt.y)
    setIsDrawing(true)
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return
    const canvas = canvasRef.current
    const ctx = canvas?.getContext("2d")
    if (!canvas || !ctx) return
    const pt = getPoint(e)
    ctx.lineTo(pt.x, pt.y)
    ctx.stroke()
    if (!hasStrokes) setHasStrokes(true)
  }

  const handlePointerUp = () => {
    if (!isDrawing) return
    setIsDrawing(false)
    const canvas = canvasRef.current
    if (canvas && hasStrokes) {
      const dataUrl = canvas.toDataURL("image/png")
      onChange({
        type: "drawn",
        typedName: typedName.trim() || defaultName || "Signer",
        dataUrl,
      })
    }
  }

  const clearCanvas = () => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext("2d")
    if (!canvas || !ctx) return
    ctx.fillStyle = "#FFFFFF"
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    setHasStrokes(false)
    onChange(null)
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex rounded-md border border-white/10 bg-[#0A0A0A] p-0.5">
          <button
            type="button"
            onClick={() => setMode("drawn")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors ${
              mode === "drawn"
                ? "bg-[#C9A227] text-black"
                : "text-white/65 hover:text-white"
            }`}
          >
            <PenTool className="h-3.5 w-3.5" />
            Draw Signature
          </button>
          <button
            type="button"
            onClick={() => setMode("typed")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors ${
              mode === "typed"
                ? "bg-[#C9A227] text-black"
                : "text-white/65 hover:text-white"
            }`}
          >
            <Type className="h-3.5 w-3.5" />
            Type Signature
          </button>
        </div>

        {mode === "drawn" && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={clearCanvas}
            className="h-8 text-xs text-white/60 hover:text-white"
          >
            <Eraser className="h-3.5 w-3.5 mr-1.5" />
            Clear
          </Button>
        )}
      </div>

      {mode === "drawn" ? (
        <div className="relative rounded-md border border-white/15 bg-white overflow-hidden">
          <canvas
            ref={canvasRef}
            width={620}
            height={170}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="w-full h-36 sm:h-40 touch-none cursor-crosshair block"
          />
          <div className="pointer-events-none absolute bottom-3 left-4 right-4 border-b border-black/20 flex justify-between text-[10px] uppercase tracking-wider text-black/40">
            <span>Sign above this line</span>
            <span>X</span>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <Input
            value={typedName}
            onChange={(e) => setTypedName(e.target.value)}
            placeholder="Type your full legal name"
            className="bg-[#0A0A0A] border-white/15 text-white h-11"
          />
          <div className="rounded-md border border-white/15 bg-white px-5 py-6 text-center">
            <p className="font-serif italic text-3xl text-[#111111] tracking-wide min-h-[2.25rem]">
              {typedName.trim() || "Your Signature"}
            </p>
            <div className="mt-3 border-t border-black/15 pt-1 text-[10px] uppercase tracking-wider text-black/45">
              Electronic Typed Signature Preview
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
