import type { ModelMessage } from "ai"
import type { Store } from "@/core/store/types"
import type { Op } from "@/core/agent/tool"

// La Propuesta de un turno: todo o nada. Aprobar aplica las Ops en orden vía `store.save`;
// descartar es no hacer nada (los Borradores nunca tocaron el Store).
export type Proposal = { ops: Op[] }

// Devuelve las Ops inversas listas para deshacer (ticket 09): las ediciones reaplican `before`.
// Las creaciones no tienen inversa (sin delete, ADR 0027) y quedan fuera.
export async function applyProposal(store: Store, proposal: Proposal): Promise<Op[]> {
  const undo: Op[] = []
  for (const op of proposal.ops) {
    await store.save(op.entity, op.after as never, {
      create: op.before === null,
    })
    if (op.before)
      undo.unshift({
        ...op,
        label: `Deshacer: ${op.label}`,
        before: op.after,
        after: op.before,
      })
  }
  return undo
}

// Lo que el modelo lee como resultado de una escritura. `PENDING` es el estado provisional (la
// Propuesta espera al usuario); `settleProposal` lo reemplaza por el desenlace real, como un CLI:
// el tool-result termina diciendo qué pasó de verdad, no qué se pidió.
export const PENDING = "Propuesto (pendiente de aprobación del usuario, aún no aplicado): "
const SETTLED = {
  applied: "Aplicado: ",
  discarded: "DESCARTADO por el usuario, NO se aplicó: ",
}

// Reescribe en el historial los tool-results `PENDING` de las Ops dadas. Una Op ↔ un resultado
// (se empareja por label y se consume, así dos Ops iguales no pisan el mismo resultado).
export function settleProposal(
  messages: ModelMessage[],
  ops: Op[],
  outcome: keyof typeof SETTLED,
): ModelMessage[] {
  const left = ops.map((o) => o.label)
  return messages.map((m) => {
    if (m.role !== "tool") return m
    return {
      ...m,
      content: m.content.map((p) => {
        if (p.type !== "tool-result" || p.output.type !== "text") return p
        const { value } = p.output
        const i = left.findIndex((l) => value === PENDING + l)
        if (i < 0) return p
        const [label] = left.splice(i, 1)
        return { ...p, output: { ...p.output, value: SETTLED[outcome] + label } }
      }),
    }
  })
}
