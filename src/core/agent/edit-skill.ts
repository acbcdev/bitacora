import { CircleCheckIcon, LanguagesIcon, ScissorsIcon, WandSparklesIcon } from "lucide-react"
import { createModel, parseAgentSettings, PROVIDER_KEY, resolveActive } from "@/core/agent/provider"

// Habilidades inline (Acción AI): un preset = un prompt de sistema fijo, una sola llamada sin tools
// ni chat. Comparten el Proveedor y el modelo activos con el Agente (ADR 0027).
const RULE =
  "Devolvé SOLO el texto reescrito: sin explicaciones, sin comillas, sin cercos de código. Mismo idioma que el original, salvo que la tarea sea traducir."
export const EDIT_SKILLS = [
  {
    label: "Mejora la redacción",
    Icon: WandSparklesIcon,
    task: "Mejorá la redacción del texto: más claro y fluido, sin cambiar el sentido.",
  },
  {
    label: "Revisa",
    Icon: CircleCheckIcon,
    task: "Corregí ortografía y gramática del texto sin cambiar nada más.",
  },
  { label: "Acorta", Icon: ScissorsIcon, task: "Acortá el texto conservando la idea." },
  {
    label: "Traduce al inglés",
    Icon: LanguagesIcon,
    task: "Traducí el texto al inglés.",
  },
] as const

export class NoProviderError extends Error {
  constructor() {
    super("Configurá un Proveedor para usar la IA")
  }
}

// Algunos modelos locales envuelven la respuesta en ``` aunque se les pida que no.
const unfence = (t: string) =>
  t
    .trim()
    .replace(/^```[^\n]*\n?/, "")
    .replace(/\n?```$/, "")
    .trim()

// ponytail: N bloques = un texto con separador y se valida la cantidad al volver; si el modelo
// mete el separador dentro de un bloque, falla con error (no hay reparación).
const SEP = "\n=====\n"
const TIMEOUT_MS = 30_000

// Devuelve un resultado por texto de entrada.
// ponytail: sin streaming, una generación completa. Sumarlo si la espera molesta.
export async function runEditSkill(skill: number, texts: string[], abortSignal: AbortSignal) {
  const active = resolveActive(parseAgentSettings(localStorage.getItem(PROVIDER_KEY)))
  if (!active) throw new NoProviderError()
  const model = await createModel(active.provider, active.modelId)
  // El SDK baja recién acá, no con el bundle principal.
  const { generateText } = await import("ai")
  const n = texts.length
  const multi =
    n > 1
      ? `\nHay ${n} bloques separados por una línea "=====". Devolvé los ${n} reescritos, en el mismo orden y separados por esa misma línea.`
      : ""
  // Sin streaming, un modelo colgado dejaría "Trabajando…" para siempre: tope de tiempo.
  const timeout = AbortSignal.timeout(TIMEOUT_MS)
  const { text: out } = await generateText({
    model,
    instructions: `${EDIT_SKILLS[skill].task}\n${RULE}${multi}`,
    prompt: texts.join(SEP),
    abortSignal: AbortSignal.any([abortSignal, timeout]),
  }).catch((e: unknown) => {
    if (timeout.aborted && !abortSignal.aborted)
      throw new Error(
        `El modelo no respondió en ${TIMEOUT_MS / 1000} s. Probá con otro modelo en Ajustes.`,
      )
    throw e
  })
  const clean = unfence(out)
  if (!clean) throw new Error("La IA devolvió una respuesta vacía")
  if (n === 1) return [clean]
  const parts = clean.split(/\n\s*={5}\s*\n/).map((x) => x.trim())
  if (parts.length !== n || parts.some((x) => !x))
    throw new Error(`La IA devolvió ${parts.length} bloques en vez de ${n}`)
  return parts
}

// Diff por palabras (LCS). ponytail: O(n·m) alcanza para un bloque; ignora marcas inline.
export type Op = { t: "eq" | "del" | "ins"; s: string }
export function diffWords(a: string, b: string): Op[] {
  const x = a.split(/(\s+)/).filter(Boolean)
  const y = b.split(/(\s+)/).filter(Boolean)
  const L = Array.from({ length: x.length + 1 }, () => Array<number>(y.length + 1).fill(0))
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
  // Rachas del mismo tipo = un solo tramo ("el cerebro olvida" es UN tachado, no tres).
  return ops.reduce<Op[]>((acc, op) => {
    const last = acc[acc.length - 1]
    if (last?.t === op.t) last.s += op.s
    else acc.push({ ...op })
    return acc
  }, [])
}
