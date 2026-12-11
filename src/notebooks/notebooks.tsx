import { useEffect, useRef, useState } from "react"
import { useNavigate, useSearchParams } from "react-router-dom"
import { NotebookCard } from "@/notebooks/notebook-card"
import { NotebookDeleteConfirm } from "@/notebooks/notebook-delete-confirm"
import { NotebookEmpty } from "@/notebooks/notebook-empty"
import { NotebookEditCard } from "@/notebooks/notebook-edit-card"
import { useNotebookFilters } from "@/notebooks/notebook-filters"
import { useNotebookHotkeys } from "@/notebooks/notebook-hotkeys"
import { NotebookPagination } from "@/notebooks/notebook-pagination"
import { NotebookTable } from "@/notebooks/notebook-table"
import { NotebookToolbar } from "@/notebooks/notebook-toolbar"
import { NotebookCardsSkeleton } from "@/core/components/skeletons"
import { forceLoading, useSaveSample } from "@/core/lib/sample"
import { useIsMobile } from "@/core/lib/hooks/use-mobile"
import { useSafeHotkeys } from "@/core/lib/hooks/use-safe-hotkeys"
import {
  PAGE_SIZE,
  PAGE_SIZE_MOBILE,
  useNotebooksPage,
  useDeleteNotebook,
} from "@/notebooks/notebooks.api"
import type { Notebook, NotebookRow } from "@/core/types/database"

// Pantalla Notebooks (screen 2) como database view del diseño: buscar, filtrar por estado, ordenar,
// y alternar tabla / tarjetas. Búsqueda, filtro, orden y paginado los resuelve la función pura
// `derive.notebooksPage` sobre el snapshot — el cliente sólo guarda el estado de los controles.
// hotkeys: embebida en Repaso las teclas de la lista se prenden sólo cuando Review se las cede.
export function Notebooks({ embed, hotkeys = !embed }: { embed?: boolean; hotkeys?: boolean }) {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const del = useDeleteNotebook()
  const isMobile = useIsMobile()

  const [view, setView] = useState<"tabla" | "tarjetas">("tarjetas")
  const [editing, setEditing] = useState<Notebook | null | "new">(null)
  // `?new=1` derivado y no como estado inicial: si ya estás en el home, el link del sidebar
  // sólo cambia la URL (no remonta) y el form tiene que abrirse igual.
  const form = editing ?? (params.get("new") ? "new" : null)
  const [confirmingDelete, setConfirmingDelete] = useState<NotebookRow | null>(null)
  const searchRef = useRef<HTMLInputElement>(null)

  const filters = useNotebookFilters(searchRef)

  const { rows, total, pages, filtering, isLoading } = useNotebookResults(filters, isMobile)

  // Borrar el último notebook de la última página la deja vacía: retroceder en vez de mostrar nada.
  useEffect(() => {
    if (filters.page > pages) filters.goToPage(pages)
  }, [filters, pages])

  useSafeHotkeys("n", () => setEditing("new"), { preventDefault: true })
  // "slash", no "/": la lib matchea por e.code (ver comentario de mod+slash en app.tsx).
  useSafeHotkeys("slash", () => searchRef.current?.focus(), {
    preventDefault: true,
    enabled: hotkeys,
  })

  const cursor = useNotebookHotkeys({
    // Con el editor inline abierto las teclas son suyas (E/Delete sobre otra fila, no).
    enabled: hotkeys && !form,
    rows,
    selected: filters.selected,
    page: filters.page,
    pages,
    goToPage: filters.goToPage,
    setSelected: filters.setSelected,
    setEditing,
    setConfirmingDelete,
  })

  // Mobile: cambiar de página deja el scroll al fondo (la paginación está abajo) → volver arriba de la
  // lista, con el header metido bajo la barra (scroll-mt-5).
  const headRef = useRef<HTMLDivElement>(null)
  function goToPage(p: number) {
    filters.goToPage(p)
    if (isMobile) headRef.current?.scrollIntoView({ block: "start" })
  }

  function close() {
    setEditing(null)
    if (params.get("new")) setParams({}, { replace: true })
  }

  return (
    <div className={embed ? "fade-in" : "fade-in mx-auto max-w-shell px-4 pt-9 pb-16 sm:px-8"}>
      <div
        ref={headRef}
        data-section={embed ? "notebooks" : undefined}
        className="mb-4 flex scroll-mt-5 items-baseline gap-3"
      >
        {/* Embebido en Hoy es una sección más (h2, como Repaso/Hábitos): el h1 es de la nota. */}
        {embed ? (
          <h2 className="text-xl font-semibold tracking-tight">Notebooks</h2>
        ) : (
          <h1 className="text-2xl font-semibold tracking-tight">Notebooks</h1>
        )}
        <span className="mono-dim">
          {total} {total === 1 ? "notebook" : "notebooks"}
        </span>
      </div>

      <NotebookToolbar
        q={filters.q}
        onQ={filters.setQ}
        searchRef={searchRef}
        onSearchKey={filters.onSearchKey}
        status={filters.status}
        onStatus={filters.changeStatus}
        sort={filters.sort}
        onSort={filters.changeSort}
        reverse={filters.reverse}
        onReverse={filters.toggleReverse}
        view={view}
        onView={setView}
        onNew={() => setEditing("new")}
      />

      {isLoading || forceLoading() ? (
        <NotebookCardsSkeleton />
      ) : (
        <NotebookResults
          table={view === "tabla" && !isMobile}
          rows={rows}
          selected={hotkeys && cursor ? filters.selected : -1}
          filtering={filtering}
          form={form}
          onClose={close}
          onOpen={(nb) => navigate(`/notebook/${nb.id}`)}
          onEdit={setEditing}
          onDelete={(id) => del.mutate(id)}
        />
      )}

      {pages > 1 && <NotebookPagination page={filters.page} pages={pages} goToPage={goToPage} />}

      {/* Borrar por teclado (Delete/Backspace sobre la fila seleccionada) — separado del
          ConfirmDelete de RowActions, que ya cubre el flujo de mouse. */}
      <NotebookDeleteConfirm
        target={confirmingDelete}
        onConfirm={(id) => del.mutate(id)}
        onClose={() => setConfirmingDelete(null)}
      />
    </div>
  )
}

function useNotebookResults(filters: ReturnType<typeof useNotebookFilters>, isMobile: boolean) {
  const pageSize = isMobile ? PAGE_SIZE_MOBILE : PAGE_SIZE
  const { data, isLoading } = useNotebooksPage(
    {
      q: filters.debouncedQ,
      status: filters.status,
      sort: filters.sort,
      reverse: filters.reverse,
      page: filters.page,
    },
    pageSize,
  )
  const rows = data?.rows ?? []
  const total = data?.total ?? 0
  const pages = Math.max(Math.ceil(total / pageSize), 1)
  // Distingue "todavía no creaste ningún notebook" de "los filtros no matchean nada": con paginado
  // en server no hay una lista completa en cliente contra la cual comparar.
  const filtering = !!filters.debouncedQ || filters.status !== "todos"
  // Filas de la última carga sin filtrar, para dimensionar el skeleton (sample.ts).
  useSaveSample(!!data && !filtering, { notebooks: Math.min(data?.total ?? 0, pageSize) })

  return { rows, total, pages, filtering, isLoading }
}

function NotebookResults({
  table,
  rows,
  selected,
  filtering,
  form,
  onClose,
  onOpen,
  onEdit,
  onDelete,
}: {
  table: boolean
  rows: NotebookRow[]
  selected: number
  filtering: boolean
  form: Notebook | "new" | null
  onClose: () => void
  onOpen: (notebook: NotebookRow) => void
  onEdit: (notebook: Notebook) => void
  onDelete: (id: string) => void
}) {
  const editing = form === "new" ? null : form
  if (table) {
    return (
      <>
        {form === "new" && (
          <div className="mb-3 max-w-md">
            <NotebookEditCard notebook={null} onClose={onClose} />
          </div>
        )}
        <NotebookTable
          rows={rows}
          selected={selected}
          filtering={filtering}
          onOpen={onOpen}
          onEdit={onEdit}
          onDelete={onDelete}
          editing={editing?.id ?? null}
          editor={editing && <NotebookEditCard notebook={editing} onClose={onClose} />}
        />
      </>
    )
  }
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {form === "new" && <NotebookEditCard notebook={null} onClose={onClose} />}
      {rows.map((c, i) =>
        editing && editing.id === c.id ? (
          <NotebookEditCard key={c.id} notebook={editing} onClose={onClose} />
        ) : (
          <NotebookCard
            key={c.id}
            notebook={c}
            active={i === selected}
            onOpen={onOpen}
            onEdit={onEdit}
            onDelete={onDelete}
          />
        ),
      )}
      {rows.length === 0 && form !== "new" && <NotebookEmpty filtering={filtering} />}
    </div>
  )
}
