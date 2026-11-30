import { useEffect, useRef } from "react"
import type { ReactNode } from "react"
import { createRoot } from "react-dom/client"
import { Fragment } from "@tiptap/pm/model"
import type { Node } from "@tiptap/pm/model"
import { Plugin, PluginKey } from "@tiptap/pm/state"
import { Decoration, DecorationSet } from "@tiptap/pm/view"
import type { Editor } from "@tiptap/react"
import { AlertCircleIcon, CheckIcon, Loader2Icon, Undo2Icon } from "lucide-react"
import { Button } from "@/core/ui/button"
import { Kbd } from "@/core/ui/kbd"
import { diffWords, EDIT_SKILLS, runEditSkill } from "@/core/agent/edit-skill"
import { markdownToDoc } from "@/core/lib/tiptap-markdown"

// Habilidades inline (Acción AI): plugin de ProseMirror con estado por meta. El preview es
// decoración, NUNCA una transacción del doc (el autosave de 800 ms lo persistiría).
type AiState = {
  pos: number // bloque objetivo
  from: number // texto que se reescribe, en coords del doc
  to: number
  skill: number
  phase: "loading" | "preview" | "error"
  result?: string
  error?: string
}
const key = new PluginKey<AiState | null>("aiEdit")
const setState = (editor: Editor, s: AiState | null) =>
  editor.view.dispatch(editor.state.tr.setMeta(key, { set: s }))

const surface =
  "-mx-3 my-4 flex min-h-14 items-center gap-3 rounded-lg border border-foreground/8 bg-secondary px-5 py-3 text-base shadow-lg animate-in fade-in-0 slide-in-from-top-1 duration-100 motion-reduce:animate-none"

function Bar({ s, accept, discard }: { s: AiState; accept: () => void; discard: () => void }) {
  if (s.phase === "loading")
    return (
      <div className={surface}>
        <Loader2Icon className="size-5 shrink-0 animate-spin text-muted-foreground motion-reduce:animate-none" />
        <span className="flex-1 text-muted-foreground">Trabajando…</span>
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          Cancelar <Kbd>Esc</Kbd>
        </span>
      </div>
    )
  if (s.phase === "error")
    return (
      <div className={surface}>
        <AlertCircleIcon className="size-4 shrink-0 text-destructive" />
        <span className="flex-1 text-destructive">{s.error}</span>
        <Kbd>Esc</Kbd>
      </div>
    )
  return (
    <div className={surface}>
      <span className="flex-1 truncate">{EDIT_SKILLS[s.skill].label}</span>
      <Button
        size="icon"
        variant="ghost"
        aria-label="Descartar (Esc)"
        onMouseDown={(e) => e.preventDefault()}
        onClick={discard}
      >
        <Undo2Icon className="size-4" />
      </Button>
      <Button
        size="icon"
        aria-label="Aceptar (Enter)"
        onMouseDown={(e) => e.preventDefault()}
        onClick={accept}
      >
        <CheckIcon className="size-4" />
      </Button>
    </div>
  )
}

// Cita e ítems: la IA reescribe el primer párrafo y el resultado (markdown best-effort, ADR 0018)
// se reinterpreta. Ítems: se reusan los ítems de la lista parseada, nunca la lista (no anida);
// texto plano = un ítem del mismo tipo. Lo que sigue al primer párrafo (sublistas) se conserva.
// ponytail: en una cita con varios párrafos solo se reescribe el primero.
function rebuild(schema: Editor["schema"], node: Node, result: string): Node | Fragment {
  // El parser no entiende `- [ ]`: se quita el checkbox (el tipo del ítem lo da el nodo original).
  const md = result.replace(/^(\s*[-*+] )\[[ xX]\] /gm, "$1")
  const parsed = schema.nodeFromJSON(markdownToDoc(md)).content
  const rest = Fragment.fromArray(node.content.content.slice(1))
  const first = parsed.firstChild
  if (node.type.name === "blockquote")
    return node.copy((first?.type === node.type ? first.content : parsed).append(rest))
  const list = first?.type.name.endsWith("List") ? first : null
  const items = list ? list.content.content : [first ? parsed : Fragment.empty]
  return Fragment.fromArray(
    items.map((it, i) => {
      const body = it instanceof Fragment ? it : it.content
      return node.type.create(node.attrs, i === items.length - 1 ? body.append(rest) : body)
    }),
  )
}

function widget(render: () => ReactNode) {
  return () => {
    const el = document.createElement("div")
    el.contentEditable = "false"
    const root = createRoot(el)
    root.render(render())
    return Object.assign(el, { unmount: () => queueMicrotask(() => root.unmount()) })
  }
}

// Registra el plugin y devuelve `run(pos, skill)` para el menú del bloque.
export function useAiEdit(editor: Editor) {
  const abort = useRef<AbortController | null>(null)
  const cur = () => key.getState(editor.state) ?? null

  const discard = () => {
    abort.current?.abort()
    setState(editor, null)
    editor.commands.focus()
  }
  const accept = () => {
    const s = cur()
    if (!s?.result) return
    // Un solo tr: el plugin se cierra con el mismo meta, un ⌘Z deshace todo.
    // ponytail: reemplaza texto plano (pierde marcas inline, como color/highlight).
    const node = editor.state.doc.nodeAt(s.pos)!
    const tr = node.isTextblock
      ? editor.state.tr.replaceWith(s.from, s.to, editor.schema.text(s.result))
      : editor.state.tr.replaceWith(
          s.pos,
          s.pos + node.nodeSize,
          rebuild(editor.schema, node, s.result),
        )
    editor.view.dispatch(tr.setMeta(key, { set: null }))
    editor.commands.focus()
  }

  const run = (pos: number, skill: number) => {
    const node = editor.state.doc.nodeAt(pos)
    // Cita e ítems no son textblock: el texto a reescribir es el de su primer párrafo.
    const tb = node?.isTextblock ? node : node?.firstChild
    if (!node || !tb?.isTextblock) return
    const from = node.isTextblock ? pos + 1 : pos + 2
    const base = { pos, from, to: from + tb.content.size, skill }
    abort.current?.abort()
    const ctl = (abort.current = new AbortController())
    setState(editor, { ...base, phase: "loading" })
    runEditSkill(skill, tb.textContent, ctl.signal).then(
      (result) => !ctl.signal.aborted && setState(editor, { ...base, phase: "preview", result }),
      (e: Error) =>
        !ctl.signal.aborted && setState(editor, { ...base, phase: "error", error: e.message }),
    )
  }

  // Siempre apunta al closure más reciente (el plugin se registra una sola vez).
  const ctl = useRef({ accept, discard })
  ctl.current = { accept, discard }

  useEffect(() => {
    const plugin = new Plugin<AiState | null>({
      key,
      state: {
        init: () => null,
        apply(tr, prev) {
          const meta = tr.getMeta(key) as { set: AiState | null } | undefined
          if (meta) return meta.set
          // Cualquier cambio del doc cierra la barra: no se aplica sobre texto que ya cambió.
          return tr.docChanged ? null : prev
        },
      },
      view: () => ({
        update: (view) => !key.getState(view.state) && abort.current?.abort(),
        destroy: () => abort.current?.abort(),
      }),
      props: {
        decorations(state) {
          const s = key.getState(state)
          if (!s || !state.doc.nodeAt(s.pos)) return null
          const stop = { stopEvent: () => true, ignoreSelection: true }
          const decos = [
            Decoration.node(s.pos, s.pos + state.doc.nodeAt(s.pos)!.nodeSize, {
              class: "ai-edit-block",
            }),
            Decoration.widget(
              s.pos,
              widget(() => (
                <Bar
                  s={s}
                  accept={() => ctl.current.accept()}
                  discard={() => ctl.current.discard()}
                />
              )),
              { ...stop, side: -1, key: `bar-${s.phase}-${s.error ?? ""}` },
            ),
          ]
          if (s.phase === "preview" && s.result) {
            let at = s.from
            for (const op of diffWords(state.doc.textBetween(s.from, s.to), s.result)) {
              if (op.t === "ins") {
                const span = document.createElement("span")
                span.className = "ai-edit-ins"
                span.textContent = op.s
                decos.push(Decoration.widget(at, () => span, { side: 1, ...stop }))
              } else {
                if (op.t === "del")
                  decos.push(Decoration.inline(at, at + op.s.length, { class: "ai-edit-del" }))
                at += op.s.length
              }
            }
          }
          return DecorationSet.create(state.doc, decos)
        },
      },
    })
    editor.registerPlugin(plugin)
    // `window` + capture corre ANTES que el keydown de Radix: Esc cancela la barra sin cerrar
    // el dialog de Repaso.
    const onKey = (e: KeyboardEvent) => {
      const s = key.getState(editor.state)
      if (!s || (e.key !== "Escape" && !(e.key === "Enter" && s.phase === "preview"))) return
      e.stopPropagation()
      e.preventDefault()
      if (e.key === "Escape") ctl.current.discard()
      else ctl.current.accept()
    }
    window.addEventListener("keydown", onKey, true)
    return () => {
      window.removeEventListener("keydown", onKey, true)
      editor.unregisterPlugin(key)
    }
  }, [editor])

  return run
}
