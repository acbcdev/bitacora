import { useState } from "react"
import type { Skill } from "@/core/agent/skills"

// `/` solo al inicio del mensaje, hasta el caret y sin espacios: `/res`.
export function findSlash(text: string, caret: number) {
  const m = /^\/([a-z0-9-]*)$/.exec(text.slice(0, caret))
  return m ? m[1] : null
}

// Comandos built-in: se ejecutan al elegirlos, no escriben nada en el composer.
const COMMANDS = [{ name: "new", alias: "clear", description: "Empezar un chat nuevo" }]

// Menú `/`: elegir un Skill solo escribe `/nombre ` en el composer; los argumentos van después y
// el envío es lo que lo dispara.
export function useSlash(
  draft: string,
  caret: number,
  skills: Skill[],
  fill: (text: string) => void,
  newChat: () => void,
) {
  const [active, setActive] = useState(0)
  const [dismissed, setDismissed] = useState<string | null>(null)
  const query = findSlash(draft, caret)
  const open = query !== null && dismissed !== draft
  const options =
    query === null ? [] : [...COMMANDS, ...skills].filter((s) => s.name.includes(query))
  const cur = Math.min(active, Math.max(options.length - 1, 0))

  const choose = (s: { name: string }) =>
    COMMANDS.some((c) => c.name === s.name) ? newChat() : fill(`/${s.name} `)

  // true = la tecla era del menú.
  function onKeyDown(e: React.KeyboardEvent): boolean {
    if (!open) return false
    const n = options.length
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!n) return false
      setActive((cur + (e.key === "ArrowDown" ? 1 : n - 1)) % n)
    } else if ((e.key === "Enter" && !e.shiftKey) || e.key === "Tab") {
      // Sin coincidencias, Enter envía como texto normal.
      if (!options[cur]) return false
      choose(options[cur])
    } else if (e.key === "Escape") setDismissed(draft)
    else return false
    e.preventDefault()
    return true
  }

  return { open, options, active: cur, setActive, choose, onKeyDown }
}
