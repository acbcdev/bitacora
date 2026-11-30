import { useEffect, useRef } from "react"
import type { ReactNode } from "react"
import { createRoot } from "react-dom/client"
import { Fragment } from "@tiptap/pm/model"
import type { Node } from "@tiptap/pm/model"
import { Plugin, PluginKey } from "@tiptap/pm/state"
import type { EditorState } from "@tiptap/pm/state"
import { Decoration, DecorationSet } from "@tiptap/pm/view"
import type { Editor } from "@tiptap/react"
import { AlertCircleIcon, CheckIcon, Loader2Icon, Undo2Icon } from "lucide-react"
import { Button } from "@/core/ui/button"
import { Kbd } from "@/core/ui/kbd"
import { useAgentUi } from "@/agent/agent-ui"
import { diffWords, EDIT_SKILLS, NoProviderError, runEditSkill } from "@/core/agent/edit-skill"
import { markdownToDoc } from "@/core/lib/tiptap-markdown"

// Habilidades inline (Acción AI): plugin de ProseMirror con estado por meta. El preview es
// decoración, NUNCA una transacción del doc (el autosave de 800 ms lo persistiría).
type AiState = {
  // Bloques objetivo en orden de doc; from/to = texto que se reescribe, en coords del doc.
  targets: Array<{ pos: number; from: number; to: number }>
  skill: number
  texts: string[] // lo que se envió a la IA, para validar al aceptar
  inline?: boolean // selección dentro del bloque (burbuja): resalte en línea, no bloque teñido
  phase: "loading" | "preview" | "error"
  results?: string[] // uno por bloque
  error?: string
  noProvider?: boolean
}
const key = new PluginKey<AiState | null>("aiEdit")
const setState = (editor: Editor, s: AiState | null) =>
  editor.view.dispatch(editor.state.tr.setMeta(key, { set: s }))

// La burbuja de formato se oculta mientras hay una Habilidad en curso.
export const aiActive = (state: EditorState) => !!key.getState(state)

// `run` de cada editor, para que la burbuja dispare Habilidades sin registrar el plugin otra vez.
const runners = new WeakMap<Editor, Run>()
type Run = (positions: number[], skill: number, range?: { from: number; to: number }) => void
export const runAiEdit: (editor: Editor, ...a: Parameters<Run>) => void = (editor, ...a) =>
  runners.get(editor)?.(...a)

const surface =
  "-mx-3 my-4 flex min-h-14 items-center gap-3 rounded-lg border border-foreground/8 bg-secondary px-5 py-3 text-base shadow-lg animate-in fade-in-0 slide-in-from-top-1 duration-100 motion-reduce:animate-none"

type Actions = { accept: () => void; discard: () => void; retry: () => void; settings: () => void }

function Bar({ s, accept, discard, retry, settings }: { s: AiState } & Actions) {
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
        <Button
          size="sm"
          variant="ghost"
          onMouseDown={(e) => e.preventDefault()}
          onClick={s.noProvider ? settings : retry}
        >
          {s.noProvider ? "Abrir Ajustes" : "Reintentar"}
        </Button>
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
  const { openSettings } = useAgentUi()
  const cur = () => key.getState(editor.state) ?? null

  const discard = () => {
    abort.current?.abort()
    setState(editor, null)
    editor.commands.focus()
  }
  const accept = () => {
    const s = cur()
    if (!s?.results) return
    // Un solo tr: el plugin se cierra con el mismo meta, un ⌘Z deshace todo.
    // ponytail: reemplaza texto plano (pierde marcas inline, como color/highlight). Decisión
    // ticket 08: en una selección, las marcas DENTRO del rango (negrita, itálica…) se pierden
    // igual; el resto del bloque conserva las suyas.
    const { tr, doc, schema } = editor.state
    // Validado contra el doc vivo: si el texto ya no es el que se envió, error y no se cierra.
    if (
      s.targets.some((t, i) => !doc.nodeAt(t.pos) || doc.textBetween(t.from, t.to) !== s.texts[i])
    )
      return setState(editor, {
        ...s,
        phase: "error",
        error: "El texto cambió mientras la IA trabajaba",
        noProvider: false,
      })
    // De atrás hacia adelante: las posiciones anteriores siguen valiendo.
    for (let i = s.targets.length - 1; i >= 0; i--) {
      const { pos, from, to } = s.targets[i]
      const node = doc.nodeAt(pos)!
      if (node.isTextblock) tr.replaceWith(from, to, schema.text(s.results[i]))
      else tr.replaceWith(pos, pos + node.nodeSize, rebuild(schema, node, s.results[i]))
    }
    editor.view.dispatch(tr.setMeta(key, { set: null }))
    editor.commands.focus()
  }

  // Sin `range` reescribe los bloques enteros; con `range` (burbuja) solo esa selección del bloque.
  const run: Run = (positions, skill, range) => {
    // Contenedor e hijo a la vez: queda el más externo (el hijo ya viaja dentro del contenedor).
    let end = -1
    const outer = positions
      .toSorted((a, b) => a - b)
      .filter((pos) => {
        if (pos < end) return false
        end = pos + (editor.state.doc.nodeAt(pos)?.nodeSize ?? 0)
        return true
      })
    const targets = outer.map((pos) => {
      const node = editor.state.doc.nodeAt(pos)
      // Cita e ítems no son textblock: el texto a reescribir es el de su primer párrafo.
      const tb = node?.isTextblock ? node : node?.firstChild
      if (!node || !tb?.isTextblock) return null
      const start = node.isTextblock ? pos + 1 : pos + 2
      return { pos, from: range?.from ?? start, to: range?.to ?? start + tb.content.size }
    })
    if (!targets.length || targets.some((t) => !t)) return
    const ts = targets as NonNullable<(typeof targets)[number]>[]
    const texts = ts.map((t) => editor.state.doc.textBetween(t.from, t.to))
    const base = { targets: ts, texts, inline: !!range, skill }
    abort.current?.abort()
    const ctl = (abort.current = new AbortController())
    setState(editor, { ...base, phase: "loading" })
    runEditSkill(skill, texts, ctl.signal).then(
      (results) => !ctl.signal.aborted && setState(editor, { ...base, phase: "preview", results }),
      (e: Error) =>
        !ctl.signal.aborted &&
        setState(editor, {
          ...base,
          phase: "error",
          error: e.message,
          noProvider: e instanceof NoProviderError,
        }),
    )
  }

  // Siempre apunta al closure más reciente (el plugin se registra una sola vez).
  const retry = () => {
    const s = cur()
    if (s)
      run(
        s.targets.map((t) => t.pos),
        s.skill,
        s.inline ? s.targets[0] : undefined,
      )
  }
  const ctl = useRef<Actions>({ accept, discard, retry, settings: openSettings })
  ctl.current = { accept, discard, retry, settings: openSettings }
  runners.set(editor, run)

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
          if (!s || s.targets.some((t) => !state.doc.nodeAt(t.pos))) return null
          const stop = { stopEvent: () => true, ignoreSelection: true }
          // La barra va siempre arriba del primer bloque.
          const decos = [
            Decoration.widget(
              s.targets[0].pos,
              widget(() => (
                <Bar
                  s={s}
                  accept={() => ctl.current.accept()}
                  discard={() => ctl.current.discard()}
                  retry={() => ctl.current.retry()}
                  settings={() => ctl.current.settings()}
                />
              )),
              { ...stop, side: -1, key: `bar-${s.phase}-${s.error ?? ""}` },
            ),
          ]
          s.targets.forEach(({ pos, from, to }, i) => {
            decos.push(
              s.inline
                ? Decoration.inline(from, to, { class: "ai-edit-sel" })
                : Decoration.node(pos, pos + state.doc.nodeAt(pos)!.nodeSize, {
                    class: "ai-edit-block",
                  }),
            )
            const result = s.phase === "preview" && s.results?.[i]
            if (!result) return
            let at = from
            for (const op of diffWords(state.doc.textBetween(from, to), result)) {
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
          })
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
      // Foco fuera del editor (p. ej. Ajustes abierto desde la barra): la tecla no es nuestra.
      // Sí lo es con foco en body, en el editor/barra o en un dialog que contiene al editor (Repaso).
      const a = document.activeElement
      if (
        a &&
        a !== document.body &&
        !editor.view.dom.contains(a) &&
        !a.closest("[role=dialog]")?.contains(editor.view.dom)
      )
        return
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
