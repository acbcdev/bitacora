import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import type { ReactNode } from "react"
import { createRoot } from "react-dom/client"
import { Plugin, PluginKey } from "@tiptap/pm/state"
import type { Node } from "@tiptap/pm/model"
import { Decoration, DecorationSet } from "@tiptap/pm/view"
import type { Editor as TiptapEditor } from "@tiptap/react"
import {
  AlertCircleIcon,
  CheckIcon,
  CircleCheckIcon,
  LanguagesIcon,
  Loader2Icon,
  ScissorsIcon,
  SparklesIcon,
  Undo2Icon,
  WandSparklesIcon,
} from "lucide-react"
import { toast } from "sonner"
import { Editor } from "@/core/components/editor"
import { Button } from "@/core/ui/button"
import { Dialog, DialogContent, DialogTitle } from "@/core/ui/dialog"
import { Kbd } from "@/core/ui/kbd"
import type { TiptapDoc } from "@/core/types/database"
import "./picker.css"

// PROTOTIPO (ticket 01, ronda 3) — rama prototype/editar-con-ia. Nada de acá entra a main: el
// ticket 02 reescribe el plugin real. Real: el Editor, sus controles de bloque y el menú ⋮⋮.
// Mock: el Proveedor y la respuesta del modelo.
//
// Ronda 3: sin input libre ni atajo. La Acción AI son Habilidades (presets) solo desde el menú ⋮⋮; el
// prompt libre es "Preguntar a la IA" = abrir el chat del Agente.

type Phase = "loading" | "preview" | "error" | "noprovider"
type AiState = {
  pos: number[] // bloques objetivo (1 o N, ordenados); la barra se ancla arriba del primero
  ranges: { from: number; to: number }[] // texto que se reescribe (un rango por bloque, o la selección)
  mode: "text" | "blocks" // selección de texto (resalte en línea) vs de bloques (bloque teñido)
  phase: Phase
  skill: number // índice en SKILLS
  result?: string[] // un texto por bloque
  error?: string
}
type Variant = { name: string }
const SKILLS = [
  {
    label: "Mejora la redacción",
    doing: "Mejorando la redacción",
    did: "Mejoré la redacción",
    Icon: WandSparklesIcon,
  },
  {
    label: "Revisa",
    doing: "Revisando ortografía y gramática",
    did: "Revisé la ortografía y la gramática",
    Icon: CircleCheckIcon,
  },
  { label: "Acorta", doing: "Acortando", did: "Acorté", Icon: ScissorsIcon },
  {
    label: "Traduce al inglés",
    doing: "Traduciendo al inglés",
    did: "Traduje al inglés",
    Icon: LanguagesIcon,
  },
]
const VARIANTS: Variant[] = [{ name: "Texto y bloques" }]

// ── Documento de muestra + respuestas mock (clave = texto del bloque) ───────────────────────────
const para = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] })
const REWRITES: Record<string, string> = {
  "La repetición espaciada funciona porque el cerebro olvida rápido lo que no vuelve a ver, así que conviene repasar justo antes de que se borre, no cuando ya se borró del todo.":
    "La repetición espaciada funciona porque olvidamos rápido lo que no volvemos a ver: conviene repasar justo antes de que se borre.",
  "Cómo repasar mejor": "Repasar con intención",
  "Leer la nota una vez y marcarla como leída sin pensar mucho en ella":
    "Leer la nota con atención antes de marcarla como leída",
  "revisar las notas atrasadas del notebook de redes antes del viernes":
    "Revisar las notas atrasadas de Redes antes del viernes",
  "Lo que no se repasa se olvida; lo que se olvida hay que volver a aprenderlo.":
    "Lo que no se repasa se olvida, y lo olvidado hay que aprenderlo de nuevo.",
}
const SAMPLE: TiptapDoc = {
  type: "doc",
  content: [
    {
      type: "heading",
      attrs: { level: 2 },
      content: [{ type: "text", text: "Cómo repasar mejor" }],
    },
    para(Object.keys(REWRITES)[0]),
    {
      type: "bulletList",
      content: [
        {
          type: "listItem",
          content: [para("Leer la nota una vez y marcarla como leída sin pensar mucho en ella")],
        },
        { type: "listItem", content: [para("Dejar pasar los atrasados hasta que se acumulan")] },
      ],
    },
    {
      type: "taskList",
      content: [
        {
          type: "taskItem",
          attrs: { checked: false },
          content: [para("revisar las notas atrasadas del notebook de redes antes del viernes")],
        },
      ],
    },
    {
      type: "blockquote",
      content: [
        para("Lo que no se repasa se olvida; lo que se olvida hay que volver a aprenderlo."),
      ],
    },
    {
      type: "codeBlock",
      attrs: { language: "ts" },
      content: [{ type: "text", text: "const next = queue.shift()" }],
    },
    {
      type: "table",
      content: [
        {
          type: "tableRow",
          content: [
            { type: "tableHeader", content: [para("Intervalo")] },
            { type: "tableHeader", content: [para("Cuándo")] },
          ],
        },
        {
          type: "tableRow",
          content: [
            { type: "tableCell", content: [para("1")] },
            { type: "tableCell", content: [para("Mañana")] },
          ],
        },
      ],
    },
  ],
}

const mockModel = (skill: number, texts: string[], signal: AbortSignal, fail: boolean) =>
  new Promise<string[]>((resolve, reject) => {
    const t = setTimeout(() => {
      if (fail) reject(new Error("Key inválida (401). Revisá el Proveedor en Ajustes."))
      else resolve(texts.map((x) => REWRITES[x] ?? x.split(/[.;:]/)[0].trim() + "."))
    }, 1400)
    signal.addEventListener("abort", () => {
      clearTimeout(t)
      reject(new DOMException("abort", "AbortError"))
    })
    void skill
  })

// Diff por palabras (LCS). ponytail: O(n·m) está bien para un bloque; no maneja marcas inline.
type Op = { t: "eq" | "del" | "ins"; s: string }
function diffWords(a: string, b: string): Op[] {
  const x = a.split(/(\s+)/).filter(Boolean)
  const y = b.split(/(\s+)/).filter(Boolean)
  const L = Array.from({ length: x.length + 1 }, () =>
    Array.from({ length: y.length + 1 }, () => 0),
  )
  for (let i = x.length - 1; i >= 0; i--)
    for (let j = y.length - 1; j >= 0; j--)
      L[i][j] = x[i] === y[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1])
  const ops: Op[] = []
  let i = 0
  let j = 0
  while (i < x.length || j < y.length) {
    if (i < x.length && j < y.length && x[i] === y[j]) {
      ops.push({ t: "eq", s: x[i++] })
      j++
    } else if (j < y.length && (i === x.length || L[i][j + 1] >= L[i + 1][j]))
      ops.push({ t: "ins", s: y[j++] })
    else ops.push({ t: "del", s: x[i++] })
  }
  // Fusiona rachas del mismo tipo: "el cerebro olvida" es UN tachado, no tres (y los espacios no se parten).
  return ops.reduce<Op[]>((acc, op) => {
    const last = acc[acc.length - 1]
    if (last && last.t === op.t) last.s += op.s
    else acc.push({ ...op })
    return acc
  }, [])
}

// Primer textblock del bloque: { from, to } en coords del doc (el texto que se reescribe).
function textRange(node: Node, pos: number) {
  if (node.isTextblock) return { from: pos + 1, to: pos + 1 + node.content.size }
  let from = -1
  let to = -1
  node.descendants((n, off) => {
    if (from < 0 && n.isTextblock) {
      from = pos + 1 + off + 1
      to = from + n.content.size
    }
    return from < 0
  })
  return from < 0 ? null : { from, to }
}

// ── Plugin: estado por meta + decorations. NUNCA transacciona el doc para el preview ────────────
const key = new PluginKey<AiState | null>("protoEditAi")
type Ctl = {
  run: (skill: number) => void
  accept: () => void
  discard: () => void
  ask: () => void
  settings: () => void
}

function mountWidget(tag: "li" | "div", render: () => ReactNode, cls = "") {
  return () => {
    const el = document.createElement(tag)
    el.contentEditable = "false"
    el.className = (tag === "li" ? "list-none " : "") + cls
    createRoot(el).render(render())
    return el
  }
}

function aiPlugin(_variant: Variant, ctl: Ctl) {
  return new Plugin<AiState | null>({
    key,
    state: {
      init: () => null,
      apply(tr, prev) {
        const meta = tr.getMeta(key) as { set: AiState | null } | undefined
        if (meta) return meta.set
        // Cualquier cambio del doc cierra la barra (spec: no aplicar sobre texto que ya cambió).
        return tr.docChanged ? null : prev
      },
    },
    props: {
      decorations(state) {
        const s = key.getState(state)
        if (!s) return null
        const nodes = s.pos.map((p) => state.doc.nodeAt(p))
        if (nodes.some((n) => !n)) return null
        const first = s.pos[0]
        const tag = ["listItem", "taskItem"].includes(nodes[0]!.type.name) ? "li" : "div"
        const wopts = { stopEvent: () => true, ignoreSelection: true }
        const decos: Decoration[] = []
        const working = s.phase === "loading" || s.phase === "preview"

        // Qué está seleccionado: texto → resalte en línea sobre el rango; bloques → bloque teñido entero
        if (working) {
          // Texto: sin fondo (el diff ya marca lo que cambia). Bloques: el bloque entero teñido.
          if (s.mode === "blocks")
            s.pos.forEach((p, i) =>
              decos.push(Decoration.node(p, p + nodes[i]!.nodeSize, { class: "proto-ai-block" })),
            )
        }

        // Cuántos cambios hizo (rachas de del/ins): dato real del diff, no del modelo
        const changes =
          s.phase === "preview" && s.result
            ? s.ranges.reduce((n, r, i) => {
                let prev: Op["t"] = "eq"
                for (const op of diffWords(state.doc.textBetween(r.from, r.to), s.result![i])) {
                  if (op.t !== "eq" && prev === "eq") n++
                  prev = op.t
                }
                return n
              }, 0)
            : 0

        // Una sola barra, siempre ARRIBA del primer bloque: Trabajando… / Confirmar / error / sin Proveedor
        decos.push(
          Decoration.widget(
            first,
            mountWidget(tag, () =>
              s.phase === "preview" ? (
                <Confirm s={s} ctl={ctl} changes={changes} />
              ) : (
                <Bar s={s} ctl={ctl} />
              ),
            ),
            { ...wopts, side: -1, key: `bar-${s.phase}-${s.error ?? ""}` },
          ),
        )

        // Propuesta: diff en línea (tachado sobre lo viejo + widget con lo nuevo)
        if (s.phase === "preview" && s.result)
          s.ranges.forEach((r, i) => {
            let cur = r.from
            for (const op of diffWords(state.doc.textBetween(r.from, r.to), s.result![i])) {
              if (op.t === "eq") cur += op.s.length
              else if (op.t === "del") {
                decos.push(Decoration.inline(cur, cur + op.s.length, { class: "proto-ai-del" }))
                cur += op.s.length
              } else {
                const span = document.createElement("span")
                span.className = "proto-ai-ins"
                span.textContent = op.s
                decos.push(Decoration.widget(cur, () => span, { side: 1, ...wopts }))
              }
            }
          })
        return DecorationSet.create(state.doc, decos)
      },
    },
  })
}

// ── UI ──────────────────────────────────────────────────────────────────────────────────────────
const enter =
  "animate-in fade-in-0 slide-in-from-top-1 duration-200 ease-out motion-reduce:animate-none"
const surface = `-mx-3 my-4 flex min-h-14 items-center gap-3 rounded-md border border-foreground/8 bg-secondary px-5 py-3 text-base shadow-lg ${enter}`

function Bar({ s, ctl }: { s: AiState; ctl: Ctl }) {
  if (s.phase === "loading")
    return (
      <div className={surface}>
        <Loader2Icon className="size-5 shrink-0 animate-spin text-muted-foreground motion-reduce:animate-none" />
        <span className="flex-1 text-muted-foreground">{SKILLS[s.skill].doing}…</span>
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          Cancelar <Kbd>Esc</Kbd>
        </span>
      </div>
    )

  if (s.phase === "noprovider")
    return (
      <div className={surface}>
        <SparklesIcon className="size-4 shrink-0 text-muted-foreground" />
        <span className="flex-1 text-muted-foreground">Configurá un Proveedor para usar la IA</span>
        <Button size="sm" className="rounded-sm" onClick={ctl.settings}>
          Abrir Ajustes
        </Button>
        <Kbd>Esc</Kbd>
      </div>
    )

  // error
  return (
    <div className={surface}>
      <AlertCircleIcon className="size-4 shrink-0 text-destructive" />
      <span className="flex-1 text-destructive">{s.error}</span>
      <Button
        size="sm"
        variant="secondary"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => ctl.run(s.skill)}
      >
        Reintentar
      </Button>
      <Kbd>Esc</Kbd>
    </div>
  )
}

function Confirm({ s, ctl, changes }: { s: AiState; ctl: Ctl; changes: number }) {
  const { did, Icon } = SKILLS[s.skill]
  const target =
    s.mode === "text"
      ? "del texto seleccionado"
      : s.pos.length > 1
        ? `de ${s.pos.length} bloques`
        : "del bloque"
  return (
    <div className={surface}>
      <Icon className="size-5 shrink-0 text-muted-foreground" />
      <span className="flex-1 truncate">
        {did} {target}.{" "}
        <span className="text-muted-foreground">
          {changes === 0 ? "Sin cambios." : changes === 1 ? "1 cambio." : `${changes} cambios.`}
        </span>
      </span>
      <Button
        size="icon"
        className="rounded-sm"
        variant="ghost"
        aria-label="Descartar (Esc)"
        title="Descartar · Esc"
        onMouseDown={(e) => e.preventDefault()}
        onClick={ctl.discard}
      >
        <Undo2Icon className="size-4" />
      </Button>
      <Button
        size="icon"
        className="rounded-sm"
        aria-label="Aceptar (Enter)"
        title="Aceptar · ↵"
        onMouseDown={(e) => e.preventDefault()}
        onClick={ctl.accept}
      >
        <CheckIcon className="size-4" />
      </Button>
    </div>
  )
}

// ── Picker (chrome del harness, verbatim de PICKER.md) ──────────────────────────────────────────
function Picker({
  current,
  onPick,
  onReplay,
}: {
  current: number
  onPick: (i: number) => void
  onReplay: () => void
}) {
  const nav = useRef<HTMLElement>(null)
  const hl = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const el = nav.current?.querySelectorAll<HTMLElement>(
      ".proto-picker-item:not(.proto-picker-replay)",
    )[current]
    if (!el || !hl.current) return
    hl.current.style.width = el.offsetWidth + "px"
    hl.current.style.transform = `translateX(${el.offsetLeft}px)`
  }, [current])
  useEffect(() => {
    requestAnimationFrame(() =>
      requestAnimationFrame(() => nav.current?.setAttribute("data-ready", "")),
    )
  }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const n = parseInt(e.key, 10)
      if (n >= 1 && n <= VARIANTS.length) onPick(n - 1)
      else if (e.key === "ArrowRight") onPick((current + 1) % VARIANTS.length)
      else if (e.key === "ArrowLeft") onPick((current - 1 + VARIANTS.length) % VARIANTS.length)
      else if (e.key === "r" || e.key === "R") onReplay()
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [current, onPick, onReplay])
  return (
    <nav ref={nav} className="proto-picker" aria-label="Prototype variants">
      <span ref={hl} className="proto-picker-highlight" aria-hidden="true" />
      {VARIANTS.map((v, i) => (
        <button
          key={v.name}
          className="proto-picker-item"
          {...(i === current ? { "data-active": "", "aria-current": "true" } : {})}
          onClick={() => onPick(i)}
        >
          {v.name}
        </button>
      ))}
      <span className="proto-picker-divider" aria-hidden="true" />
      <button
        className="proto-picker-item proto-picker-replay"
        aria-label="Replay animation (R)"
        onClick={onReplay}
      >
        ↻
      </button>
    </nav>
  )
}

// ── Escenario: Editor real + plugin registrado en runtime ───────────────────────────────────────
type Force =
  | "loading"
  | "text-loading"
  | "text-preview"
  | "preview"
  | "preview-item"
  | "preview-heading"
  | "multi-preview"
  | "error"
  | "noprovider"
const FORCES: { id: Force; label: string }[] = [
  { id: "loading", label: "Trabajando (bloque)" },
  { id: "text-loading", label: "Trabajando (texto)" },
  { id: "text-preview", label: "Preview texto" },
  { id: "preview", label: "Preview párrafo" },
  { id: "preview-item", label: "Preview ítem" },
  { id: "preview-heading", label: "Preview heading" },
  { id: "multi-preview", label: "Preview 3 bloques" },
  { id: "error", label: "Error" },
  { id: "noprovider", label: "Sin Proveedor" },
]
const FORCE_TARGET: Partial<Record<Force, string>> = {
  "preview-item": "listItem",
  "preview-heading": "heading",
}
let failNext = false // "Error" fuerza un fallo; Reintentar ya sale bien

function Stage({ variant, forced }: { variant: Variant; forced: { f: Force; n: number } | null }) {
  const host = useRef<HTMLDivElement>(null)
  const ed = useRef<TiptapEditor | null>(null)
  const abort = useRef<AbortController | null>(null)
  // Monta el Editor un tick después: evita que el registerPlugin de los controles corra sin vista.
  const [ready, setReady] = useState(false)
  useEffect(() => setReady(true), [])

  const set = useCallback((s: AiState | null) => {
    const e = ed.current
    if (!e) return
    e.view.dispatch(e.state.tr.setMeta(key, { set: s }))
  }, [])
  const cur = () => (ed.current ? (key.getState(ed.current.state) ?? null) : null)

  const ctl = useRef<Ctl>(null as unknown as Ctl)
  ctl.current = {
    run(skill) {
      const s = cur()
      const e = ed.current
      if (!s || !e) return
      const texts = s.ranges.map((r) => e.state.doc.textBetween(r.from, r.to))
      set({ ...s, phase: "loading", skill, result: undefined })
      abort.current?.abort()
      abort.current = new AbortController()
      const fail = failNext
      failNext = false
      mockModel(skill, texts, abort.current.signal, fail).then(
        (result) => set({ ...s, phase: "preview", skill, result }),
        (err) =>
          err.name !== "AbortError" && set({ ...s, phase: "error", skill, error: err.message }),
      )
    },
    accept() {
      const s = cur()
      const e = ed.current
      if (!s || !e || !s.result) return
      const tr = e.state.tr
      // De atrás para adelante: los rangos anteriores no se corren. Un solo tr = un solo ⌘Z.
      for (let i = s.ranges.length - 1; i >= 0; i--)
        tr.replaceWith(s.ranges[i].from, s.ranges[i].to, e.schema.text(s.result[i]))
      e.view.dispatch(tr)
      e.commands.focus()
    },
    discard() {
      abort.current?.abort()
      set(null)
      ed.current?.commands.focus()
    },
    ask() {
      set(null)
      toast("Abriría el chat del Agente con este bloque como contexto (mock)")
    },
    settings: () => toast("Abriría Ajustes → Proveedor (mock)"),
  }

  // Engancha al editor real y registra el plugin
  useEffect(() => {
    let raf = 0
    let dom: HTMLElement | null = null
    const onMenu = (ev: Event) => {
      const e = ed.current!
      const d = (ev as CustomEvent).detail as {
        positions?: number[] // selección de bloques
        range?: { from: number; to: number } // selección de texto
        skill: number
      }
      if (d.range) {
        const $f = e.state.doc.resolve(d.range.from)
        set({
          pos: [$f.before()],
          ranges: [d.range],
          mode: "text",
          phase: "loading",
          skill: d.skill,
        })
      } else {
        const pos = d.positions!
        const ranges = pos.map((p) => textRange(e.state.doc.nodeAt(p)!, p)!)
        set({ pos, ranges, mode: "blocks", phase: "loading", skill: d.skill })
      }
      ctl.current.run(d.skill)
    }
    const onAsk = () => toast("Abriría el chat del Agente con este bloque como contexto (mock)")
    const tryMount = () => {
      dom = host.current?.querySelector<HTMLElement>(".ProseMirror") ?? null
      const e = (dom as unknown as { editor?: TiptapEditor } | null)?.editor
      if (!dom || !e) return void (raf = requestAnimationFrame(tryMount))
      ed.current = e
      e.registerPlugin(
        aiPlugin(variant, {
          run: (x) => ctl.current.run(x),
          accept: () => ctl.current.accept(),
          discard: () => ctl.current.discard(),
          ask: () => ctl.current.ask(),
          settings: () => ctl.current.settings(),
        }),
      )
      dom.addEventListener("proto-edit-ai", onMenu)
      dom.addEventListener("proto-ask-ai", onAsk)
    }
    tryMount()
    // Esc / Enter mientras hay barra. `window` + capture corre ANTES que el keydown de Radix
    // (document, capture): así Esc cancela la barra sin cerrar el dialog de Repaso.
    const onWin = (ev: KeyboardEvent) => {
      const s = cur()
      if (!s) return
      if (ev.key === "Escape") {
        ev.stopPropagation()
        ev.preventDefault()
        ctl.current.discard()
      } else if (ev.key === "Enter" && s.phase === "preview") {
        ev.stopPropagation()
        ev.preventDefault()
        ctl.current.accept()
      }
    }
    window.addEventListener("keydown", onWin, true)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener("keydown", onWin, true)
      dom?.removeEventListener("proto-edit-ai", onMenu)
      dom?.removeEventListener("proto-ask-ai", onAsk)
      abort.current?.abort()
      ed.current?.unregisterPlugin(key)
      ed.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [variant])

  // Estados forzados desde la tira
  useEffect(() => {
    if (!forced) return
    // El Editor monta un tick después y el plugin un frame más tarde: esperar a que esté.
    let raf = 0
    const go = () => {
      const e = ed.current
      if (!e) return void (raf = requestAnimationFrame(go))
      const find = (type: string) => {
        let pos = -1
        e.state.doc.descendants((n, ps) => {
          if (pos < 0 && n.type.name === type) pos = ps
          return pos < 0
        })
        return pos
      }
      const multi = forced.f.startsWith("multi")
      const pos = multi
        ? ["heading", "paragraph", "blockquote"].map(find)
        : [find(FORCE_TARGET[forced.f] ?? "paragraph")]
      if (pos.some((p) => p < 0)) return
      const text = forced.f.startsWith("text")
      const ranges = text
        ? [{ from: pos[0] + 1 + 26, to: pos[0] + 1 + 61 }] // "el cerebro olvida rápido lo que no" aprox.
        : pos.map((p) => textRange(e.state.doc.nodeAt(p)!, p)!)
      const result = ranges.map((r) => {
        const t = e.state.doc.textBetween(r.from, r.to)
        return REWRITES[t] ?? (text ? "olvidamos rápido lo que no" : "")
      })
      const base = { pos, ranges, mode: text ? ("text" as const) : ("blocks" as const), skill: 0 }
      failNext = forced.f === "error"
      const map: Record<Force, AiState> = {
        loading: { ...base, phase: "loading" },
        "text-loading": { ...base, phase: "loading" },
        "text-preview": { ...base, phase: "preview", result },
        preview: { ...base, phase: "preview", result },
        "preview-item": { ...base, phase: "preview", result },
        "preview-heading": { ...base, phase: "preview", skill: 2, result },
        "multi-preview": { ...base, phase: "preview", result },
        error: {
          ...base,
          phase: "error",
          error: "Key inválida (401). Revisá el Proveedor en Ajustes.",
        },
        noprovider: { ...base, phase: "noprovider" },
      }
      set(map[forced.f])
    }
    go()
    return () => cancelAnimationFrame(raf)
  }, [forced, set])

  return <div ref={host}>{ready && <Editor content={SAMPLE} outline={false} />}</div>
}

// ── Página ──────────────────────────────────────────────────────────────────────────────────────
export function ProtoEditarIa() {
  const [v, setV] = useState(() =>
    Math.min(
      Math.max((parseInt(new URLSearchParams(location.search).get("v") ?? "1", 10) || 1) - 1, 0),
      VARIANTS.length - 1,
    ),
  )
  const [replay, setReplay] = useState(0)
  const [forced, setForced] = useState<{ f: Force; n: number } | null>(null)
  const [dialog, setDialog] = useState(false)

  const pick = useCallback((i: number) => {
    setV(i)
    setForced(null)
    const url = new URL(location.href)
    url.searchParams.set("v", String(i + 1))
    history.replaceState(null, "", url)
  }, [])
  const doReplay = useCallback(() => {
    setReplay((r) => r + 1)
    setForced(null)
  }, [])

  const stage = <Stage key={`${v}-${replay}-${dialog}`} variant={VARIANTS[v]} forced={forced} />

  return (
    <div className="min-h-svh bg-background text-foreground">
      <div className="sticky top-0 z-10 flex flex-wrap items-center justify-center gap-1.5 bg-background/90 px-4 py-2 backdrop-blur">
        <span className="mr-1 text-xs text-muted-foreground">Estado</span>
        {FORCES.map((f) => (
          <Button
            key={f.id}
            size="xs"
            variant={forced?.f === f.id ? "default" : "secondary"}
            onClick={() => setForced((c) => ({ f: f.id, n: (c?.n ?? 0) + 1 }))}
          >
            {f.label}
          </Button>
        ))}
        <Button
          size="xs"
          variant={dialog ? "default" : "outline"}
          onClick={() => setDialog((d) => !d)}
        >
          Dentro de dialog
        </Button>
      </div>

      {dialog ? (
        <Dialog open onOpenChange={setDialog}>
          <DialogContent className="max-w-3xl">
            <DialogTitle className="sr-only">Nota (prototipo)</DialogTitle>
            {stage}
          </DialogContent>
        </Dialog>
      ) : (
        <main className="mx-auto max-w-3xl px-6 pt-10 pb-40">
          <p className="mb-6 text-xs text-muted-foreground">
            Real: Editor + menú ⋮⋮ (hover → asa → Habilidades). El estado «Error» falla una vez;
            Reintentar sale bien.
          </p>
          {stage}
        </main>
      )}
      <Picker current={v} onPick={pick} onReplay={doReplay} />
    </div>
  )
}
