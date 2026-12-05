import { useRef } from "react"
import type { ModelMessage } from "ai"

// ↑/↓ como en el shell: recorre lo que el usuario envió en este chat. `hist` es el cursor
// (null = no navegando) y `stash` guarda el borrador para volver con ↓.
export function useDraftHistory(messages: ModelMessage[], fill: (text: string) => void) {
  const sent = messages.flatMap((m) =>
    m.role !== "user"
      ? []
      : [typeof m.content === "string" ? m.content : (m.content[0] as { text: string }).text],
  )
  const hist = useRef<number | null>(null)
  const stash = useRef("")
  function recall(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    const { value, selectionStart: a, selectionEnd: b } = e.currentTarget
    const up = e.key === "ArrowUp"
    if (e.shiftKey || a !== b || (hist.current === null && !up)) return false
    // Solo en la primera (↑) / última (↓) línea: en el medio de un texto multilínea mueve el cursor.
    if (up ? value.slice(0, a).includes("\n") : value.slice(a).includes("\n")) return false
    const i = up ? (hist.current ?? sent.length) - 1 : hist.current! + 1
    if (i < 0) return false
    if (hist.current === null) stash.current = value
    hist.current = i < sent.length ? i : null
    fill(i < sent.length ? sent[i] : stash.current)
    e.preventDefault()
    return true
  }
  return { recall, reset: () => (hist.current = null) }
}
