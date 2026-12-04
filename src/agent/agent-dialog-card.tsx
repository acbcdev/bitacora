import { Sparkles } from "lucide-react"
import { AgentSlot } from "@/agent/agent-sidebar"
import { useAgentUi } from "@/agent/agent-ui"
import { cn } from "@/core/lib/utils"

// Agente dentro de NoteDialog: card flotante sobre la nota (el modal deja inerte el sidebar).
// Minimizada queda un lanzador: círculo en desktop, solapa pegada al borde en mobile (Drawer).
// `data-vaul-no-drag`: scrollear el chat no debe arrastrar el Drawer.
export function AgentDialogCard() {
  const { dialogUi, setDialogUi } = useAgentUi()
  if (dialogUi.min)
    return (
      <button
        aria-label="Abrir Agente"
        title="Abrir Agente"
        onClick={() => setDialogUi({ min: false })}
        className="absolute right-0 bottom-24 flex h-12 w-9 animate-in items-center justify-center rounded-l-xl border border-r-0 bg-popover shadow-lg duration-150 ease-out fade-in-0 active:scale-95 md:right-4 md:bottom-4 md:size-11 md:rounded-full md:border md:shadow-xl md:zoom-in-95"
      >
        <Sparkles className="size-4 md:size-5" />
      </button>
    )
  return (
    <aside
      aria-label="Agente"
      data-vaul-no-drag
      className={cn(
        "absolute inset-x-3 bottom-3 flex origin-bottom-right animate-in flex-col overflow-hidden rounded-xl border bg-popover shadow-2xl transition-[width,height] duration-200 ease-out fade-in-0 zoom-in-95 md:inset-x-auto md:right-4 md:bottom-4",
        dialogUi.wide
          ? "h-[calc(100%-1.5rem)] md:h-[calc(100%-2rem)] md:w-[36rem]"
          : "h-[70%] md:h-[34rem] md:max-h-[calc(100%-2rem)] md:w-[24rem]",
      )}
    >
      <AgentSlot dialog />
    </aside>
  )
}
