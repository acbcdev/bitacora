import { useEffect, useRef, useState } from "react"
import { cn, lastSentence } from "@/core/lib/utils"

// Mismo ritmo que la Habilidad en el editor: una frase cada 1.2 s como mucho, si no parpadea.
const STEP_MS = 1200

// Razonamiento del modelo, solo texto: siempre cerrado y abre al click. Terminado dice
// "Pensó durante N s"; en vivo muestra su última frase completa en una línea. El texto es
// salida del modelo: se pinta inerte (texto plano).
export function ReasoningBlock({
  ms,
  live,
  children,
}: {
  ms?: number
  // Llegando por stream; al cerrar el paso lo reemplaza el bloque final.
  live?: boolean
  children?: string
}) {
  const [open, setOpen] = useState(false)
  const [shown, setShown] = useState("")
  const at = useRef(0)
  const next = live ? lastSentence(children ?? "") : ""
  useEffect(() => {
    if (!next || next === shown) return
    const t = setTimeout(
      () => {
        setShown(next)
        at.current = Date.now()
      },
      Math.max(0, STEP_MS - (Date.now() - at.current)),
    )
    return () => clearTimeout(t)
  }, [next, shown])
  const secs = Math.max(1, Math.round((ms ?? 0) / 1000))
  const label = live ? shown || "Pensando…" : ms === undefined ? "Pensó" : `Pensó durante ${secs} s`
  return (
    <div className="flex flex-col gap-1.5">
      <button
        type="button"
        aria-expanded={open}
        disabled={!children}
        onClick={() => setOpen((o) => !o)}
        className="max-w-full cursor-pointer truncate text-left text-sm text-muted-foreground transition-colors duration-150 hover:text-foreground disabled:pointer-events-none"
      >
        <span className={cn(live && "shimmer")}>{label}</span>
      </button>
      {open && children && (
        <p className="fade-in border-l pl-3 text-sm leading-relaxed whitespace-pre-wrap text-muted-foreground">
          {children}
        </p>
      )}
    </div>
  )
}
