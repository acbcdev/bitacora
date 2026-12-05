import { createContext, useContext } from "react"
import type { Picked } from "@/agent/attach-menu"

// Estado de superficie del Agente (abierto/cerrado), compartido entre Shell (⌘., sidebar propio)
// y Notebook (pestaña "Agente" del sidebar del índice). El Agente en sí vive en `agent-panel`.
export type AgentUi = {
  open: boolean
  setOpen: (open: boolean) => void
  openSettings: () => void
  // "Preguntar a la IA": adjunto pendiente para el composer del chat activo (AgentPanel lo consume).
  ask: (p: Picked) => void
  // Nota abierta en NoteDialog: el chip de contexto del chat (la ruta no la refleja).
  dialogNote: DialogNote
  setDialogNote: (n: DialogNote) => void
  pending: Picked[]
  clearPending: () => void
  // Un modal de Radix deja el resto de la página inerte: mientras NoteDialog está abierto el
  // Agente se muestra dentro del propio dialog (`dialogHost`).
  setDialogHost: (on: boolean) => void
  dialogHost: boolean
  // Card flotante del Agente dentro del dialog: minimizada (queda el lanzador) y/o ampliada.
  dialogUi: DialogUi
  setDialogUi: (patch: Partial<DialogUi>) => void
}

export type DialogNote = { id: string; title: string } | null
export type DialogUi = { min: boolean; wide: boolean }

export const noopAgentUi: AgentUi = {
  open: false,
  setOpen: () => {},
  openSettings: () => {},
  ask: () => {},
  dialogNote: null,
  setDialogNote: () => {},
  pending: [],
  clearPending: () => {},
  setDialogHost: () => {},
  dialogHost: false,
  dialogUi: { min: false, wide: false },
  setDialogUi: () => {},
}

export const AgentUiContext = createContext<AgentUi>(noopAgentUi)

export const useAgentUi = () => useContext(AgentUiContext)
