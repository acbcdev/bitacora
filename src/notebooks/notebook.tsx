import { useEffect, useLayoutEffect, useRef, useState } from "react"
import type { NoteRef } from "@/core/store/types"
import { createPortal } from "react-dom"
import { Link, useNavigate, useParams } from "react-router-dom"
import {
  Check,
  ChevronDown,
  ListTree,
  Bot,
  MoreHorizontal,
  PanelRight,
  PanelRightClose,
  Pencil,
  Pin,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from "lucide-react"
import { ConfirmDelete } from "@/core/components/confirm-delete"
import { NotebookForm } from "@/notebooks/notebook-form"
import { NotebookIcon } from "@/notebooks/notebook-icon"
import { STATUS, STATUS_DOT } from "@/notebooks/notebook-status"
import { NoteActions } from "@/notes/note-actions"
import { NotebookSkeleton } from "@/core/components/skeletons"
import { Badge } from "@/core/ui/badge"
import { Button } from "@/core/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/core/ui/dropdown-menu"
import {
  DRAWER_TALL,
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
} from "@/core/ui/drawer"
import { Kbd } from "@/core/ui/kbd"
import { Sidebar, SidebarProvider } from "@/core/ui/sidebar"
import { Tabs, TabsList, TabsTrigger } from "@/core/ui/tabs"
import { useAgentUi } from "@/agent/agent-ui"
import { AgentSlot, useSidebarWidth } from "@/agent/agent-sidebar"
import { useLocalStorage, type Codec } from "@/core/lib/hooks/use-stored"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/core/ui/tooltip"
import { useQueryClient } from "@tanstack/react-query"
import {
  toggleNotebookDone,
  useNotebooks,
  useDeleteNotebook,
  useUpdateNotebook,
} from "@/notebooks/notebooks.api"
import { togglePinnedNotebook, usePinnedNotebookIds } from "@/notebooks/pinned-notebooks"
import { NoteEditor } from "@/notes/note"
import { useCreateNote, useNotes, useUpdateNote } from "@/notes/notes.api"
import { useIsMobile } from "@/core/lib/hooks/use-mobile"
import { useSafeHotkeys } from "@/core/lib/hooks/use-safe-hotkeys"
import { daysSince } from "@/core/lib/day"
import { useSnapshot } from "@/core/lib/snapshot"
import { EMPTY_READ_STATS, lastEditedNote, readStats, type ReadStats } from "@/core/store/derive"
import { alt, cn, mod } from "@/core/lib/utils"
import { store } from "@/core/store"

// Variant E ("UI Bitácora", .scratch/sidebar-redesign): el título usa todo el ancho de la fila;
// frescura y menú viven en una pastilla absoluta al pie derecho que los tapa (bg-inherit: siempre
// matchea el bg de la fila, transparente/muted/activo) — el título gana ancho cuando no hay rótulo.
// `shrink-0`: la lista es un flex-col que scrollea — sin esto, con muchas notas el browser achica
// las filas para que entren en vez de scrollear. Hover a media intensidad: el activo es el único sólido.
const NOTE_ROW =
  "group/note flex h-8 shrink-0 items-center rounded-lg px-2.5 max-md:h-12 max-md:text-base text-sm text-fg-secondary hover:bg-muted/50 data-[active=true]:bg-muted data-[active=true]:text-foreground"

// Frescura por nota: el rótulo y su color. ≤7d verde (recién repasada), ≥30d amarillo (se está
// enfriando), null = nunca repasada → celda vacía (sin ruido). El repaso vive en Home/Repaso:
// el sidebar sólo diagnostica.
// "bita-nb-index": abierto salvo que valga "0".
const indexCodec: Codec<boolean> = {
  parse: (raw) => raw !== "0",
  serialize: (v) => (v ? "1" : "0"),
}

function freshness(last: string | null | undefined, now = new Date()) {
  const d = daysSince(last, now)
  if (d === null) return null
  return {
    label: `hace ${d}d`,
    cls: d <= 7 ? "text-signal" : d >= 30 ? "text-warning" : "text-muted-foreground",
    dot: d <= 7 ? "bg-signal" : d >= 30 ? "bg-warning" : "bg-muted-foreground",
  }
}

// Pantalla Notebook: la nota a la izquierda (NoteEditor embedded, notes/06: mismo componente que
// /note/:id standalone, con focus mode/paste-smart/etc) y el índice del notebook a la derecha.
// La URL manda: /notebook/:id/:noteId siempre apunta a una nota real (se auto-corrige si no).
// J / K se mueven entre notas sin tocar el mouse. Focus mode esconde este aside (y el
// Sidebar global, en App) igual que en la nota standalone.
// Grupo fijo en la esquina superior derecha (mismo lugar que el Sidebar `fixed` que controla):
// toggle Notas ⇄ Agente (el ícono dice A DÓNDE vas) + trigger del sidebar. Colapsado: solo el
// trigger, en el mismo lugar. Pegados y a 24px del tope = centro del header del chat (h-12).
function PanelControls({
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

// Búsqueda + lista del índice. El filtro (`q`) vive acá: teclear re-renderiza solo esto, no el
// notebook entero. Renombrar y confirmar borrado son modos exclusivos de UNA fila (`mode`).
// `visibleIds` le cuenta al padre qué filas se ven, para que alt+J/K salte solo entre ellas.
function NoteIndex({
  notebookId,
  notes,
  stats,
  selectedId,
  visibleIds,
  onSelect,
  onRename,
}: {
  notebookId: string
  notes: NoteRef[]
  stats: ReadStats
  selectedId: string | undefined
  visibleIds: React.RefObject<string[] | null>
  onSelect: (n: { id: string }) => void
  onRename: (n: { id: string; title: string }, value: string) => void
}) {
  const navigate = useNavigate()
  const [q, setQ] = useState("")
  const [mode, setMode] = useState<{ type: "rename" | "confirm"; id: string } | null>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  // Filtro de búsqueda del índice: por título, en cliente (el snapshot ya trae los títulos).
  const visible = q
    ? notes.filter((n) => (n.title || "(sin título)").toLowerCase().includes(q.toLowerCase()))
    : notes
  useEffect(() => {
    visibleIds.current = visible.map((n) => n.id)
  }, [visible, visibleIds])
  useEffect(() => () => void (visibleIds.current = null), [visibleIds])
  useSafeHotkeys(
    // "slash", no "/": la lib matchea por e.code (ver comentario en notebooks.tsx).
    "slash",
    () => searchRef.current?.focus(),
    { preventDefault: true },
  )
  const noMatch = q !== "" && visible.length === 0
  return (
    <>
      <div className="shrink-0 px-4 pb-1">
        {/* Mismo campo que "Buscar notebook…" (notebook-toolbar): ring sutil en vez del borde de
                InputGroup, y el `/` se va al enfocar o con texto. */}
        <label className="chip group flex items-center gap-2 px-3 max-md:h-11 focus-within:ring-border-strong">
          <Search className="size-3.5 shrink-0 text-muted-foreground" />
          <input
            ref={searchRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                if (q) setQ("")
                searchRef.current?.blur()
              }
            }}
            placeholder="Buscar nota…"
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground max-md:text-md"
          />
          {!q && <Kbd className="group-focus-within:hidden max-md:hidden">/</Kbd>}
        </label>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-2 py-1.5 pb-2">
        {visible.map((n) => {
          const f = freshness(stats?.byNote.get(n.id)?.last)
          return (
            <div key={n.id} data-active={n.id === selectedId} className={NOTE_ROW}>
              {mode?.type === "rename" && mode.id === n.id ? (
                <input
                  autoFocus
                  defaultValue={n.title}
                  aria-label="Renombrar nota"
                  onFocus={(e) => e.currentTarget.select()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur()
                    if (e.key === "Escape") {
                      e.currentTarget.value = n.title // blur guarda: igualar el valor = no-op
                      e.currentTarget.blur()
                    }
                  }}
                  onBlur={(e) => {
                    setMode(null)
                    onRename(n, e.currentTarget.value)
                  }}
                  className="min-w-0 flex-1 bg-transparent outline-none"
                />
              ) : (
                <button
                  onClick={() => onSelect(n)}
                  onDoubleClick={() => setMode({ type: "rename", id: n.id })}
                  className="flex min-w-0 flex-1 items-center rounded-lg text-left"
                >
                  <span className="mr-3 w-5 shrink-0 text-2xs text-muted-foreground tabular-nums md:hidden">
                    {notes.indexOf(n) + 1}
                  </span>
                  <span className="truncate">{n.title || "(sin título)"}</span>
                </button>
              )}
              {/* Frescura como dot (el rótulo "hace 94d" en cada fila era ruido y le robaba ancho
                      al título); el detalle va en el tooltip del dot, con hit area de 20px. El ⋯
                      aparece a la izquierda en hover: el dot queda fijo en el borde. En el flujo (no absoluto): el título se encoge y su
                      `truncate` pone el `…` antes en vez de quedar tapado. */}
              <div className="flex shrink-0 items-center">
                <span className="hidden group-focus-within/note:grid group-has-[[aria-expanded=true]]/note:grid group-hover/note:grid">
                  <NoteActions
                    note={n}
                    // El índice lista refs sin content: se pide la nota entera recién al
                    // copiar/exportar — igual que el editor, que es el único que la necesita.
                    content={() => store.note(n.id).then((full) => full.content)}
                    hideNotebook
                    onRename={() => setMode({ type: "rename", id: n.id })}
                    confirming={mode?.type === "confirm" && mode.id === n.id}
                    onConfirmingChange={(open) =>
                      setMode(open ? { type: "confirm", id: n.id } : null)
                    }
                    onDeleted={() => navigate(`/notebook/${notebookId}`)}
                  />
                </span>
                {f && (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span
                        aria-label={`Repasada ${f.label}`}
                        className="-mr-1.5 grid size-5 place-items-center"
                      >
                        <i className={cn("size-1.5 rounded-dot", f.dot)} />
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>
                      Repasada <span className={cn("font-mono", f.cls)}>{f.label}</span>
                    </TooltipContent>
                  </Tooltip>
                )}
              </div>
            </div>
          )
        })}
        {/* Búsqueda sin match: sin esto la lista quedaba en blanco y parecía rota. */}
        {noMatch && (
          <div className="flex h-8 items-center gap-2 px-2.5 text-sm text-muted-foreground">
            <span className="truncate">Ninguna nota con “{q}”</span>
            <Kbd className="ml-auto max-md:hidden">Esc</Kbd>
          </div>
        )}
      </div>
    </>
  )
}

export function Notebook({ focus, onToggleFocus }: { focus: boolean; onToggleFocus: () => void }) {
  const { id, noteId } = useParams()
  const navigate = useNavigate()
  const { data: notebooks = [] } = useNotebooks()
  const { data: notes = [], isLoading } = useNotes(id!)
  const { data: stats = EMPTY_READ_STATS } = useSnapshot((s) => readStats(s))
  const createNote = useCreateNote()
  const updateNote = useUpdateNote()
  const qc = useQueryClient()
  const updateNotebook = useUpdateNotebook()
  const isMobile = useIsMobile()
  const deleteNotebook = useDeleteNotebook()
  const pinned = usePinnedNotebookIds().includes(id!)
  // Mobile ("Hoja", prototype notebook-mobile): la nota ocupa la pantalla y el índice es un bottom
  // sheet que se abre desde la pastilla "3 / 15" de la MobileBar (por portal al slot de la barra).
  const [indexSheet, setIndexSheet] = useState(false)
  const [barSlot, setBarSlot] = useState<HTMLElement | null>(null)
  // Layout effect: el slot lo monta el shell en el mismo commit que este notebook, así que no
  // existe aún durante el render; antes del paint ya está y no hay frame sin barra.
  useLayoutEffect(() => {
    setBarSlot(isMobile ? document.getElementById("mobile-bar-slot") : null)
  }, [isMobile])
  // Modales del notebook (editar / borrar): exclusivos.
  const [dialog, setDialog] = useState<"edit" | "delete" | null>(null)
  const visibleIds = useRef<string[] | null>(null)
  // ponytail: remonta el editor al renombrar la nota abierta (su draft local pisaría el título
  // nuevo en el próximo autosave). Si hay tipeo sin guardar, el flush del unmount va primero.
  const [editorKey, setEditorKey] = useState(0)
  // Nota recién creada desde este pane: su título monta con foco (ver `ghostType`, Nueva nota).
  const [created, setCreated] = useState<string | null>(null)
  const ghost = useRef("")
  // Índice = segundo Sidebar (derecha), ⌘⌥B lo colapsa (el provider con `alt`). Solo desktop —
  // en mobile va apilado arriba de la nota (collapsible="none") y no estorba.
  const [indexOpen, setIndexOpen] = useLocalStorage("bita-nb-index", indexCodec)

  // ⌘. con el índice colapsado: abrir el Agente también despliega el sidebar.
  const agent = useAgentUi()
  useEffect(() => {
    if (agent.open) setIndexOpen(true)
  }, [agent.open, setIndexOpen])

  const notebook = notebooks.find((c) => c.id === id)
  // Selección inicial = la última editada (spec .scratch/editor-flow, issue 02). El índice NO se
  // reordena — la lista queda por `position`; sólo cambia la nota en la que caés al entrar.
  // Con noteId válido, nada cambia.
  const selected = notes.find((n) => n.id === noteId) ?? lastEditedNote(notes)

  async function rename(n: { id: string; title: string }, value: string) {
    const title = value.trim()
    if (!title || title === n.title) return
    if (n.id === selected?.id) setEditorKey((k) => k + 1)
    // El índice lista refs sin content, y save exige title+content: se pide la nota entera.
    const { content } = await store.note(n.id)
    updateNote.mutate({ id: n.id, title, content })
  }

  function select(target: { id: string }) {
    navigate(`/notebook/${id}/${target.id}`)
    // Mobile: cierra el sheet y la nota nueva arranca desde arriba (scrollea `main`, no el pane).
    if (isMobile) {
      setIndexSheet(false)
      document.getElementById("note-pane")?.closest("main")?.scrollTo({ top: 0 })
    }
  }

  // Auto-corrige la URL: sin noteId, o uno que no matchea ninguna nota del notebook -> la 1ra.
  useEffect(() => {
    if (!isLoading && selected && selected.id !== noteId) {
      navigate(`/notebook/${id}/${selected.id}`, { replace: true })
    }
  }, [id, noteId, selected, isLoading, navigate])

  // Nav del índice entre notas en alt+J/K (ADR 0024): ⌘K es la palette y ⌘←/→ es inicio/fin de
  // línea en el editor. Forzado con enableOnContentEditable para andar con el foco en el editor.
  // Se mueven sobre las notas VISIBLES (el filtro de búsqueda): saltar a una fila escondida
  // se sentiría como un bug. Nueva nota no tiene tecla: ⌘N es del browser (ADR 0024).
  function step(dir: "back" | "forward") {
    const ids = visibleIds.current ?? notes.map((n) => n.id)
    const i = ids.indexOf(selected?.id ?? "")
    const target = ids[dir === "forward" ? Math.min(i + 1, ids.length - 1) : Math.max(i - 1, 0)]
    if (target) select({ id: target })
  }
  useSafeHotkeys(
    "alt+j",
    () => step("back"),
    { enableOnContentEditable: true, preventDefault: true },
    [notes, selected],
  )
  useSafeHotkeys(
    "alt+k",
    () => step("forward"),
    { enableOnContentEditable: true, preventDefault: true },
    [notes, selected],
  )

  function create() {
    createNote.mutate(id!, {
      onSuccess: (note) => {
        setCreated(note.id)
        setIndexSheet(false)
        navigate(`/notebook/${id}/${note.id}`)
      },
    })
  }

  // Notebook vacío = editor fantasma: el 1er keystroke crea la nota y el tipeo sigue en el textarea
  // mientras vuela el insert. Al volver, lo tipeado se siembra en ["note", id] (el editor monta con
  // eso) y se persiste — si no, el server quedaría con el título del instante del create.
  function ghostType(value: string) {
    const first = !ghost.current
    ghost.current = value
    if (!first) return
    createNote.mutate(id!, {
      onSuccess: (note) => {
        const title = ghost.current
        qc.setQueryData(["note", note.id], { ...note, title })
        updateNote.mutate({ id: note.id, title, content: note.content })
        ghost.current = ""
        setCreated(note.id)
        navigate(`/notebook/${id}/${note.id}`)
      },
    })
  }

  const read = notes.filter((n) => (stats?.byNote.get(n.id)?.count ?? 0) > 0).length
  const pct = notes.length ? Math.round((read / notes.length) * 100) : 0

  // Loading ANTES que "no encontrado": notebooks y notas salen del mismo snapshot, así que mientras
  // carga `notebook` es undefined y sin este orden flasheaba el "no existe".
  // Default por pantalla (si el usuario nunca lo arrastró): más ancho en monitores grandes, donde
  // 272px se veía chico para el índice y sobre todo para el chat.
  const { width, dragging, handle } = useSidebarWidth(
    "notebook-sidebar-width",
    innerWidth >= 1536 ? 400 : innerWidth >= 1280 ? 336 : 272,
  )
  if (isLoading) return <NotebookSkeleton />
  if (!notebook)
    return (
      <div className="mx-auto max-w-read px-4 pt-9 sm:px-8 md:max-w-note md:px-20">
        <div className="mb-8 flex h-8 items-center">
          <Link to="/" className="mono-dim hover:text-foreground">
            ← notebooks
          </Link>
        </div>
        <h1 className="text-4xl font-semibold tracking-tighter text-muted-foreground">
          Este notebook no existe.
        </h1>
      </div>
    )

  // Índice del notebook: header + búsqueda + notas + Nueva nota. Desktop: segundo Sidebar (derecha).
  // Mobile: adentro del bottom sheet. Mismo contenido, otro contenedor. Variant E ("UI Bitácora",
  // .scratch/sidebar-redesign): header compacto + chips, búsqueda con /, filas con frescura y
  // footer con Nueva nota. Solo la lista scrollea — cabecera y acciones quedan fijas.
  const index = (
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
              <DropdownMenuItem onSelect={() => setDialog("edit")}>
                <Pencil />
                Editar notebook
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={() => setDialog("delete")}>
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
              {read} de {notes.length} repasadas
            </span>
          </div>
        </div>
      </div>

      <NoteIndex
        notebookId={id!}
        notes={notes}
        stats={stats}
        selectedId={selected?.id}
        visibleIds={visibleIds}
        onSelect={select}
        onRename={rename}
      />

      <div className="shrink-0 border-t p-3 max-md:pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <Button className="w-full max-md:h-11" onClick={create}>
          <Plus />
          Nueva nota
        </Button>
      </div>
    </>
  )

  return (
    // Mobile: una columna — índice del notebook arriba, nota abajo (a 393px la nota partida en dos
    // columnas queda de ~120px y el título rompe letra por letra). Scrollea `main`, no cada panel.
    <SidebarProvider
      alt
      open={indexOpen}
      onOpenChange={setIndexOpen}
      className={`fade-in flex-col md:h-full md:min-h-0 md:flex-row${dragging ? " **:transition-none!" : ""}`}
      style={{ "--sidebar-width": `${width}px` } as React.CSSProperties}
    >
      {!focus && !isMobile && (
        <PanelControls
          open={indexOpen}
          onToggleOpen={() => setIndexOpen((o) => !o)}
          agent={agent.open}
          onToggleAgent={() => agent.setOpen(!agent.open)}
        />
      )}
      <div id="note-pane" className="min-w-0 flex-1 md:overflow-y-auto">
        {selected ? (
          <NoteEditor
            key={`${selected.id}:${editorKey}`}
            id={selected.id}
            focus={focus}
            onToggleFocus={onToggleFocus}
            embedded
            autoFocusTitle={selected.id === created}
          />
        ) : (
          // Sin pantalla de vacío: es la primera nota sin escribir. Tipear la crea.
          <div className="mx-auto max-w-read px-4 pt-9 sm:px-8 md:max-w-note md:px-20">
            <div className="mb-8 flex h-8 items-center">
              <span className="mono-dim">nota nueva · todavía no existe</span>
            </div>
            <textarea
              autoFocus
              rows={1}
              aria-label="Título de la primera nota"
              placeholder="Título"
              onChange={(e) => ghostType(e.target.value)}
              className="field-sizing-content w-full resize-none bg-transparent text-4xl font-semibold tracking-tighter outline-none placeholder:text-muted-foreground"
            />
            <p className="mt-6 text-base text-muted-foreground">
              Escribí para crear la primera nota de este notebook.
            </p>
          </div>
        )}
      </div>

      {!focus && !isMobile && (
        <Sidebar side="right" collapsible="offcanvas">
          {handle}
          {agent.open ? <AgentSlot /> : index}
        </Sidebar>
      )}

      {isMobile && (
        // Un solo Drawer con pestañas "Notas | Agente": la pastilla abre en Notas, el ícono en Agente.
        <Drawer
          open={indexSheet || agent.open}
          onOpenChange={(o) => {
            if (o) return
            setIndexSheet(false)
            agent.setOpen(false)
          }}
        >
          <DrawerContent className={DRAWER_TALL}>
            <DrawerTitle className="sr-only">Notas y Agente</DrawerTitle>
            <DrawerDescription className="sr-only">
              Elegí una nota para abrirla o hablá con el Agente
            </DrawerDescription>
            <Tabs
              value={agent.open ? "agent" : "notes"}
              onValueChange={(v) => {
                agent.setOpen(v === "agent")
                setIndexSheet(v !== "agent")
              }}
              className="shrink-0 px-4 pt-3"
            >
              <TabsList className="w-full">
                <TabsTrigger value="notes">Notas</TabsTrigger>
                <TabsTrigger value="agent">Agente</TabsTrigger>
              </TabsList>
            </Tabs>
            {agent.open ? <AgentSlot /> : index}
          </DrawerContent>
        </Drawer>
      )}
      {isMobile &&
        !focus &&
        barSlot &&
        createPortal(
          <>
            <button
              onClick={() => agent.setOpen(true)}
              aria-label="Agente"
              className="ml-auto grid size-11 shrink-0 cursor-pointer place-items-center rounded-pill text-muted-foreground transition-[color,scale] duration-150 ease-out hover:text-foreground active:scale-95"
            >
              <Bot className="size-5" />
            </button>
            <button
              onClick={() => {
                agent.setOpen(false)
                setIndexSheet(true)
              }}
              aria-label="Ver todas las notas"
              className="mr-1 flex h-11 shrink-0 cursor-pointer items-center gap-2 rounded-pill bg-muted px-4 text-base whitespace-nowrap transition-[background-color,scale] duration-150 ease-out active:scale-[0.98]"
            >
              <ListTree className="size-4 shrink-0 text-muted-foreground" />
              <span className="tabular-nums">
                {selected ? `${notes.indexOf(selected) + 1} / ${notes.length}` : "Notas"}
              </span>
              <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
            </button>
          </>,
          barSlot,
        )}

      {/* Mismo dialog que la lista de notebooks: `NotebookForm` se monta abierto y se desmonta al
              cerrar, así el form arranca siempre con los valores frescos del notebook. */}
      {dialog === "edit" && <NotebookForm notebook={notebook} onClose={() => setDialog(null)} />}

      {/* Borrar deja la pantalla sin notebook que mostrar, así que vuelve a la lista. */}
      <ConfirmDelete
        open={dialog === "delete"}
        onOpenChange={(open) => setDialog(open ? "delete" : null)}
        what={notebook.name}
        onConfirm={() => deleteNotebook.mutate(notebook.id, { onSuccess: () => navigate("/") })}
      />
    </SidebarProvider>
  )
}
