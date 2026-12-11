import type { RankedItem } from "@/core/agent/rank-context"
import type { Attachment } from "@/core/agent/attachments"
import { docToMarkdown } from "@/core/lib/tiptap-markdown"
import { habitState, notebookNotes } from "@/core/store/derive"
import type { Store } from "@/core/store/types"

export type AttachRef = { kind: "nota" | "notebook" | "habito" | "habitos"; id: string }
export const ALL_HABITS: AttachRef = { kind: "habitos", id: "*" }

// Referencia → contenido COMPLETO de ese turno (no un puntero): nota, notebook con todas sus
// notas, o hábito con su estado.
export async function resolveRef(
  store: Store,
  r: AttachRef,
  now = new Date(),
): Promise<Attachment> {
  if (r.kind === "nota") {
    const n = await store.note(r.id)
    return {
      kind: "text",
      tag: "nota",
      attrs: { id: n.id, titulo: n.title || "(sin título)" },
      body: docToMarkdown(n.content),
    }
  }
  const snap = await store.snapshot()
  if (r.kind === "notebook") {
    const nb = snap.notebooks.find((x) => x.id === r.id)
    const notes = await Promise.all(notebookNotes(snap, r.id).map((n) => store.note(n.id)))
    return {
      kind: "text",
      tag: "notebook",
      attrs: { id: r.id, nombre: nb?.name ?? "" },
      body: notes
        .map((n) => `# ${n.title || "(sin título)"}\n\n${docToMarkdown(n.content)}`)
        .join("\n\n"),
    }
  }
  if (r.kind === "habitos") {
    const lines = snap.habits.map((h) => {
      const s = habitState(snap, h.id, now)
      return `${h.name} (id ${h.id}) · ${h.kind} ${h.metric} · meta ${h.target}/${h.period} · hoy ${s?.today ?? 0} · racha ${s?.streak ?? 0} · cumple ${s?.met ? "si" : "no"}`
    })
    return { kind: "text", tag: "habitos", attrs: { total: lines.length }, body: lines.join("\n") }
  }
  const h = snap.habits.find((x) => x.id === r.id)
  const s = habitState(snap, r.id, now)
  return {
    kind: "text",
    tag: "habito",
    attrs: {
      id: r.id,
      nombre: h?.name ?? "",
      tipo: h?.kind ?? null,
      metrica: h?.metric ?? null,
      meta: h?.target ?? null,
      periodo: h?.period ?? null,
      hoy: s?.today ?? 0,
      racha: s?.streak ?? 0,
      cumple: s?.met ? "si" : "no",
    },
    body: "",
  }
}

const TEXT_EXT =
  /\.(md|txt|csv|json|ya?ml|toml|xml|html?|css|[cm]?[jt]sx?|py|rb|go|rs|java|kt|swift|c|h|cpp|sh|sql)$/i

// PDF y binarios quedan fuera: solo texto plano / código.
export const isTextFile = (f: File) => f.type.startsWith("text/") || TEXT_EXT.test(f.name)

export async function readFile(f: File): Promise<Attachment> {
  if (f.type.startsWith("image/")) {
    const data = await new Promise<string>((ok, fail) => {
      const r = new FileReader()
      r.addEventListener("load", () => ok((r.result as string).split(",")[1] ?? ""))
      r.addEventListener("error", () => fail(r.error))
      r.readAsDataURL(f)
    })
    return { kind: "image", name: f.name, mediaType: f.type, data }
  }
  if (!isTextFile(f))
    throw new Error(`"${f.name}": solo acepto imágenes y archivos de texto (PDF no).`)
  return {
    kind: "text",
    tag: "archivo",
    attrs: { nombre: f.name },
    body: await f.text(),
  }
}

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
export const toRef = (o: Pick<RankedItem, "kind" | "id">): AttachRef =>
  o.kind === "habito" && o.id === "*" ? ALL_HABITS : { kind: o.kind, id: o.id }

// Un chip por referencia: re-elegir la misma no la duplica.
export const addPicked = <T extends Picked>(list: T[], p: T): T[] =>
  list.some(
    (x) => x.label === p.label && JSON.stringify(x.attachment) === JSON.stringify(p.attachment),
  )
    ? list
    : [...list, p]

// `@` tras inicio o espacio, hasta el caret. `start` = índice del `@`.
export function findMention(text: string, caret: number) {
  const m = /(^|\s)@(\S*)$/.exec(text.slice(0, caret))
  return m ? { query: m[2], start: caret - m[2].length - 1 } : null
}
