import { setStored } from "@/core/lib/hooks/use-stored"

// Nivel de aprobación: cuánto pregunta el Agente. Por dispositivo (localStorage), como el Proveedor.
export type ApprovalLevel = "ask" | "skip"

export const APPROVAL_LEVELS: { id: ApprovalLevel; name: string }[] = [
  { id: "ask", name: "Preguntar siempre" },
  { id: "skip", name: "Omitir aprobaciones" },
]

export const APPROVAL_KEY = "bita-agent-approval"

export function parseApprovalLevel(raw: string | null): ApprovalLevel {
  return APPROVAL_LEVELS.some((l) => l.id === raw) ? (raw as ApprovalLevel) : "ask"
}

export function saveApprovalLevel(level: ApprovalLevel) {
  setStored(APPROVAL_KEY, level)
}
