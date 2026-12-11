import { useState } from "react"
import { cn } from "@/core/lib/utils"

const link =
  "w-fit cursor-pointer text-sm text-muted-foreground transition-colors duration-150 hover:text-foreground"

// Error o corte del turno, solo texto: qué pasó, una acción opcional y el detalle crudo.
// `info` = no es un error (límite de pasos, detenido): color neutro.
export function ErrorLine({
  title,
  detail,
  action,
  onAction,
  info,
}: {
  title: string
  detail?: string
  action?: string
  onAction?: () => void
  info?: boolean
}) {
  const [open, setOpen] = useState(false)
  return (
    <div role={info ? "status" : "alert"} className="fade-in flex flex-col gap-1.5">
      <p className={cn("text-sm break-words", info ? "text-muted-foreground" : "text-destructive")}>
        {title}
      </p>
      {(action || detail) && (
        <div className="flex gap-3">
          {action && (
            <button type="button" onClick={onAction} className={cn(link, "text-foreground")}>
              {action}
            </button>
          )}
          {detail && (
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOpen((o) => !o)}
              className={link}
            >
              Detalle
            </button>
          )}
        </div>
      )}
      {open && detail && (
        <pre className="fade-in max-h-40 overflow-auto rounded-md bg-muted p-2 font-mono text-xs break-words whitespace-pre-wrap text-destructive">
          {detail}
        </pre>
      )}
    </div>
  )
}
