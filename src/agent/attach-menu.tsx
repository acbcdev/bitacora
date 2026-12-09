import { useRef, useState } from "react"
import { Paperclip, Plus, Search } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/core/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/core/ui/popover"
import { store } from "@/core/store"
import type { OpenContext } from "@/core/agent/prompt"
import { ContextList, useContextList, type ContextOption } from "@/agent/context-list"
import type { Caps } from "@/core/agent/capabilities"
import { supportsVision, type Attachment } from "@/core/agent/attachments"
import { ALL_HABITS, readFile, resolveRef, type AttachRef } from "@/agent/attachments"

export type Picked = { label: string; attachment: Attachment }

// Adjunto → clave `kind:id` de `rankContext`, para no volver a ofrecer lo ya adjuntado.
export const takenKeys = (picked: Picked[]) =>
  picked.flatMap(({ attachment: a }) => {
    if (a.kind !== "text") return []
    if (a.tag === "habitos") return ["habito:*"]
    return a.tag === "nota" || a.tag === "notebook" || a.tag === "habito"
      ? [`${a.tag}:${a.attrs.id}`]
      : []
  })

// Opción del picker → referencia que sabe resolver `resolveRef`.
export const toRef = (o: ContextOption): AttachRef =>
  o.kind === "habito" && o.id === "*" ? ALL_HABITS : { kind: o.kind, id: o.id }

// Un chip por referencia: re-elegir la misma no la duplica.
export const addPicked = (list: Picked[], p: Picked) =>
  list.some(
    (x) => x.label === p.label && JSON.stringify(x.attachment) === JSON.stringify(p.attachment),
  )
    ? list
    : [...list, p]

// Referencia → adjunto (con toast si falla). Lo comparten el `+` y el `@` del composer.
export function usePickRef(onPick: (p: Picked) => void) {
  return async (r: AttachRef, label: string) => {
    try {
      onPick({ label, attachment: await resolveRef(store, r) })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e))
    }
  }
}

// El `+` del composer: un picker con buscador (mismo que `@`) más archivos. Imágenes solo con visión.
export function AttachMenu({
  caps,
  open,
  taken,
  onPick,
}: {
  caps?: Caps
  open: OpenContext
  taken: string[]
  onPick: (p: Picked) => void
}) {
  const fileInput = useRef<HTMLInputElement>(null)
  const [on, setOn] = useState(false)
  const [q, setQ] = useState("")
  const vision = supportsVision(caps)
  const list = useContextList(open, q, taken, { arrows: false })
  const pickRef = usePickRef(onPick)

  function close() {
    setOn(false)
    setQ("")
  }
  function choose(o: ContextOption) {
    void pickRef(toRef(o), o.label || "(sin título)")
    close()
  }

  async function pickFiles(files: FileList | null) {
    for (const f of files ?? []) {
      try {
        onPick({ label: f.name, attachment: await readFile(f) })
      } catch (e) {
        toast.error(e instanceof Error ? e.message : String(e))
      }
    }
    if (fileInput.current) fileInput.current.value = ""
  }

  return (
    <>
      <input
        ref={fileInput}
        type="file"
        multiple
        hidden
        accept={`text/*,.md,.csv,.json,.yml,.yaml,.ts,.tsx,.js,.jsx,.py,.sql${vision ? ",image/*" : ""}`}
        onChange={(e) => void pickFiles(e.target.files)}
      />
      <Popover open={on} onOpenChange={(o) => (o ? setOn(true) : close())}>
        <PopoverTrigger asChild>
          <Button variant="ghost" size="icon" aria-label="Adjuntar">
            <Plus />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          side="top"
          align="start"
          variant="search"
          className="h-80 w-96 max-w-[calc(100vw-1.5rem)]"
        >
          <div className="flex shrink-0 items-center gap-2 border-b px-3">
            <Search className="size-4 text-muted-foreground" />
            <input
              autoFocus
              aria-label="Buscar contexto"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => list.onKeyDown(e, choose, close)}
              placeholder="Buscar nota, notebook o hábito"
              className="h-10 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </div>
          <ContextList list={list} onPick={choose} />
          <button
            type="button"
            onClick={() => {
              close()
              fileInput.current?.click()
            }}
            className="flex shrink-0 items-center gap-3 border-t px-4 py-2.5 text-left text-sm hover:bg-muted"
          >
            <Paperclip className="size-4 text-muted-foreground" />
            Archivo{vision ? " o imagen" : ""}…
            {!vision && (
              <span className="ml-auto text-xs text-muted-foreground">sin visión: solo texto</span>
            )}
          </button>
        </PopoverContent>
      </Popover>
    </>
  )
}
