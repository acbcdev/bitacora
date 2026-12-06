import { Check, MoreHorizontal, Pencil, Pin, RotateCcw, Trash2 } from "lucide-react"
import { NotebookIcon } from "@/notebooks/notebook-icon"
import { STATUS, STATUS_DOT } from "@/notebooks/notebook-status"
import { Badge } from "@/core/ui/badge"
import { Button } from "@/core/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/core/ui/dropdown-menu"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/core/ui/tooltip"
import { toggleNotebookDone, useUpdateNotebook } from "@/notebooks/notebooks.api"
import { togglePinnedNotebook } from "@/notebooks/pinned-notebooks"
import type { Notebook } from "@/core/types/database"
import { cn } from "@/core/lib/utils"

// Header del índice del notebook: nombre, acciones, chip de estado y progreso de repaso.
export function NotebookHeader({
  notebook,
  pinned,
  read,
  total,
  pct,
  onEdit,
  onDelete,
}: {
  notebook: Notebook
  pinned: boolean
  read: number
  total: number
  pct: number
  onEdit: () => void
  onDelete: () => void
}) {
  const updateNotebook = useUpdateNotebook()
  return (
    <>
      {/* Header "Glifo" (prototype notebook-header): ícono pelado alineado a la 1ra línea del
              nombre — sin caja, el nombre gana ancho y no se trunca. Source/area como subtítulo. */}
      <div className="shrink-0 px-4 pt-4 pb-2">
        <div className="flex items-start gap-2">
          <NotebookIcon icon={notebook.icon} className="mt-1 size-4.5 shrink-0" />
          <div className="min-w-0 flex-1">
            <h1 className="text-base leading-snug font-semibold tracking-tight text-balance">
              {notebook.name}
            </h1>
            {(notebook.source || notebook.area) && (
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                {[notebook.source, notebook.area].filter(Boolean).join(" · ")}
              </p>
            )}
          </div>
          <DropdownMenu>
            <Tooltip>
              <TooltipTrigger asChild>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="shrink-0 text-muted-foreground max-md:-mr-1.5 md:-mt-1.5"
                    aria-label="Acciones del notebook"
                  >
                    <MoreHorizontal className="size-3.5" />
                  </Button>
                </DropdownMenuTrigger>
              </TooltipTrigger>
              <TooltipContent>Acciones</TooltipContent>
            </Tooltip>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem onSelect={() => togglePinnedNotebook(notebook.id)}>
                <Pin className={cn(pinned && "fill-current")} />
                {pinned ? "Desfijar del sidebar" : "Fijar en el sidebar"}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => onEdit()}>
                <Pencil />
                Editar notebook
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={() => onDelete()}>
                <Trash2 />
                Borrar notebook
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          {/* Sitio para PanelControls (fijo en la esquina): ⋯ queda pegado al grupo. */}
          <div aria-hidden className="-ml-3 w-14 shrink-0 max-md:hidden" />
        </div>
        <div className="mt-3 flex items-center gap-2.5">
          {/* El chip de estado ES el toggle cerrar/reabrir: el fin es cuando apretás, no un date
                  picker. Reabrir limpia `finished_at` (toggleNotebookDone) — si no, un notebook activo
                  quedaría con fecha de fin. Hover cambia el dot por la acción (✓/↺) en un slot fijo de
                  12px, así el chip no cambia de ancho. */}
          <Tooltip>
            <TooltipTrigger asChild>
              <Badge
                asChild
                className={cn(
                  "cursor-pointer normal-case hover:bg-track",
                  STATUS[notebook.status].cls,
                )}
              >
                <button onClick={() => updateNotebook.mutate(toggleNotebookDone(notebook))}>
                  <span className="grid size-3 place-items-center">
                    <i
                      aria-hidden
                      className={cn(
                        "size-1.5 rounded-dot group-hover/badge:hidden",
                        STATUS_DOT[notebook.status],
                      )}
                    />
                    {notebook.status === "done" ? (
                      <RotateCcw className="hidden size-3 group-hover/badge:block" />
                    ) : (
                      <Check className="hidden size-3 group-hover/badge:block" />
                    )}
                  </span>
                  {STATUS[notebook.status].label}
                </button>
              </Badge>
            </TooltipTrigger>
            <TooltipContent>
              {notebook.status === "done" ? "Reabrir notebook" : "Marcar finalizado"}
            </TooltipContent>
          </Tooltip>
          {/* Rotulada: la frase dice QUÉ mide la barra (un % suelto no se entendía) y su total
                  reemplaza al chip "N notas". */}
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="h-0.5 overflow-hidden rounded-dot bg-track">
              <div className="h-full bg-fg-secondary" style={{ width: `${pct}%` }} />
            </div>
            <span className="truncate text-2xs text-muted-foreground">
              {read} de {total} repasadas
            </span>
          </div>
        </div>
      </div>
    </>
  )
}
