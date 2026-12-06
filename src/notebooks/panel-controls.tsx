import { ListTree, Bot, PanelRight, PanelRightClose } from "lucide-react"
import { Kbd } from "@/core/ui/kbd"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/core/ui/tooltip"
import { alt, mod } from "@/core/lib/utils"

// Pantalla Notebook: la nota a la izquierda (NoteEditor embedded, notes/06: mismo componente que
// /note/:id standalone, con focus mode/paste-smart/etc) y el índice del notebook a la derecha.
// La URL manda: /notebook/:id/:noteId siempre apunta a una nota real (se auto-corrige si no).
// J / K se mueven entre notas sin tocar el mouse. Focus mode esconde este aside (y el
// Sidebar global, en App) igual que en la nota standalone.
// Grupo fijo en la esquina superior derecha (mismo lugar que el Sidebar `fixed` que controla):
// toggle Notas ⇄ Agente (el ícono dice A DÓNDE vas) + trigger del sidebar. Colapsado: solo el
// trigger, en el mismo lugar. Pegados y a 24px del tope = centro del header del chat (h-12).
export function PanelControls({
  open,
  onToggleOpen,
  agent,
  onToggleAgent,
}: {
  open: boolean
  onToggleOpen: () => void
  agent: boolean
  onToggleAgent: () => void
}) {
  const Dest = agent ? ListTree : Bot
  const btn =
    "grid size-7 shrink-0 cursor-pointer place-items-center rounded-pill text-muted-foreground transition-[color,background-color,scale] duration-150 ease-out hover:bg-muted hover:text-foreground active:scale-95"
  return (
    <div className="fixed top-0 right-3 z-20 flex h-12 items-center">
      {open && (
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              onClick={onToggleAgent}
              aria-label={agent ? "Ir a Notas" : "Ir a Agente"}
              className={btn}
            >
              <Dest className="size-4" />
            </button>
          </TooltipTrigger>
          <TooltipContent>
            {agent ? "Notas" : "Agente"} {!agent && <Kbd>⌘.</Kbd>}
          </TooltipContent>
        </Tooltip>
      )}
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            onClick={onToggleOpen}
            aria-label={open ? "Ocultar panel" : "Mostrar panel"}
            className={btn}
          >
            {open ? <PanelRightClose className="size-5" /> : <PanelRight className="size-5" />}
          </button>
        </TooltipTrigger>
        <TooltipContent>
          {open ? "Ocultar panel" : "Mostrar panel"} · {mod(alt("B"))}
        </TooltipContent>
      </Tooltip>
    </div>
  )
}
