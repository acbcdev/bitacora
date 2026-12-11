import { CircleCheckIcon, CircleHelpIcon, ListTreeIcon, WandSparklesIcon } from "lucide-react"
import {
  createModel,
  parseAgentSettings,
  PROVIDER_KEY,
  resolveSkillModel,
} from "@/core/agent/provider"

// Habilidades inline (Acción AI): un preset = un prompt de sistema fijo, una sola llamada sin tools
// ni chat. Comparten el Proveedor y el modelo activos con el Agente (ADR 0027).
// Un solo disparo: no hay chat para responder una pregunta, así que el modelo decide solo.
const ONE_SHOT = "Es un solo disparo: ante una duda, elegí la lectura más razonable y seguí."
// Entra la selección como markdown y sale markdown que la reemplaza entera, como edita el chat:
// el modelo puede unir, separar, mover o quitar estructura.
// Texto que termina en ":" o a medias se completaba con datos falsos → "queda incompleto".
const RULE = `Recibís un fragmento de una nota en markdown. Tu respuesta es SOLO el markdown que lo reemplaza entero (sin \`\`\` alrededor ni comentarios), en su mismo idioma. Trabajá solo con lo que dice el original: si parece incompleto, queda incompleto. ${ONE_SHOT}`
const EXPLAIN_RULE = `Recibís un fragmento de una nota en markdown. Tu respuesta es la explicación misma, en el idioma del original, empezando directo por el contenido. ${ONE_SHOT}`
// mode: replace = el markdown devuelto reemplaza la selección · explain = cita debajo, sin tocar
// el original.
export const EDIT_SKILLS = [
  {
    label: "Mejora la redacción",
    Icon: WandSparklesIcon,
    mode: "replace",
    task: "Mejorá la redacción: más claro y fluido, con el mismo sentido y la voz del autor. Podés reorganizar la estructura (unir, separar o mover bloques) si eso lo aclara.",
  },
  {
    label: "Revisa",
    Icon: CircleCheckIcon,
    mode: "replace",
    task: "Corregí ortografía, gramática y puntuación. Todo lo demás queda idéntico: palabras, orden, estilo y estructura markdown.",
  },
  {
    label: "Explica",
    Icon: CircleHelpIcon,
    mode: "explain",
    task: "Explicá el texto de forma breve y clara, en un párrafo corto.",
  },
  {
    label: "Modificar formato",
    Icon: ListTreeIcon,
    mode: "replace",
    task: "Reestructurá el formato markdown: títulos (#), listas, citas, negrita y tablas donde el contenido lo pida; uní, separá, reordená o quitá estructura si mejora. Las palabras quedan idénticas.",
  },
] as const

export class NoProviderError extends Error {
  constructor() {
    super("Configurá un Proveedor para usar la IA")
  }
}

// Algunos modelos locales envuelven la respuesta en ``` aunque se les pida que no. Solo cuenta
// como envoltorio si abre Y cierra la respuesta entera y la entrada no era ya un bloque de código.
const unfence = (t: string, input: string) => {
  const r = t.trim()
  return r.startsWith("```") && r.endsWith("```") && !input.trimStart().startsWith("```")
    ? r
        .replace(/^```[^\n]*\n?/, "")
        .replace(/\n?```$/, "")
        .trim()
    : r
}

const TIMEOUT_MS = 30_000

// ponytail: el stream alimenta el timeout de inactividad y el reasoning en vivo; el resultado
// se sigue mostrando completo al final.
export async function runEditSkill(
  skill: number,
  markdown: string,
  abortSignal: AbortSignal,
  onReasoning?: (delta: string) => void,
) {
  const active = resolveSkillModel(parseAgentSettings(localStorage.getItem(PROVIDER_KEY)))
  if (!active) throw new NoProviderError()
  // El SDK baja recién acá, no con el bundle principal.
  const [model, { streamText }] = await Promise.all([
    createModel(active.provider, active.modelId),
    import("ai"),
  ])
  // Tope de INACTIVIDAD, no total: un modelo de razonamiento puede pensar más de 30 s seguidos
  // emitiendo reasoning (el chat lo muestra); solo se corta si pasan 30 s sin ningún chunk.
  const idle = new AbortController()
  let timer = setTimeout(() => idle.abort(), TIMEOUT_MS)
  const result = streamText({
    model,
    instructions: `${EDIT_SKILLS[skill].task}\n${EDIT_SKILLS[skill].mode === "explain" ? EXPLAIN_RULE : RULE}`,
    prompt: markdown,
    // Poco razonamiento: alcanza para no inventar sin los ~8 s del default.
    reasoning: "low",
    abortSignal: AbortSignal.any([abortSignal, idle.signal]),
  })
  let out = ""
  try {
    // streamText no lanza: error y abort llegan como partes del stream.
    for await (const part of result.fullStream) {
      clearTimeout(timer)
      timer = setTimeout(() => idle.abort(), TIMEOUT_MS)
      if (part.type === "text-delta") out += part.text
      else if (part.type === "reasoning-delta") onReasoning?.(part.text)
      else if (part.type === "error") throw part.error
      else if (part.type === "abort") throw new DOMException("Aborted", "AbortError")
    }
  } catch (e) {
    if (idle.signal.aborted && !abortSignal.aborted)
      throw new Error(
        `El modelo no respondió en ${TIMEOUT_MS / 1000} s. Probá con otro modelo en Ajustes.`,
        { cause: e },
      )
    throw e
  } finally {
    clearTimeout(timer)
  }
  const clean = unfence(out, markdown)
  if (!clean) throw new Error("La IA devolvió una respuesta vacía")
  return clean
}
