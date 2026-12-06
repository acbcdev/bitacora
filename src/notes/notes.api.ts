import { useEffect, useRef, useState } from "react"
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { store } from "@/core/store"
import { notebookNotes, noteRefs } from "@/core/store/derive"
import { useLatest } from "@/core/lib/hooks/use-latest"
import { onExternalWrite, useSnapshot, useSnapshotMutation } from "@/core/lib/snapshot"
import type { Note, TiptapDoc } from "@/core/types/database"

const EMPTY_DOC: TiptapDoc = { type: "doc", content: [] }

export type { NoteRef } from "@/core/store/types"

// Notas vivas de un notebook, en orden de position. Son refs (sin `content`): la lista muestra
// títulos, y el cuerpo lo trae `useNote` sólo de la nota abierta.
export function useNotes(notebookId: string) {
  return useSnapshot((snap) => notebookNotes(snap, notebookId))
}

// Índice de todas las notas para la command palette y el "últ. repaso" por notebook.
export function useAllNoteRefs() {
  return useSnapshot(noteRefs)
}

// La única lectura que NO sale del snapshot: el documento Tiptap de una nota. Se pide por id y se
// cachea aparte, así abrir una nota no arrastra el content de las otras 1.499.
// keepPrevious: mientras llega la nueva queda la anterior (la card de Repaso, ADR 0025).
export function useNote(id: string | undefined, { keepPrevious = false } = {}) {
  return useQuery({
    queryKey: ["note", id],
    enabled: !!id,
    queryFn: () => store.note(id!),
    placeholderData: keepPrevious ? keepPreviousData : undefined,
  })
}

// Crea nota al final del notebook (position = max+1) y devuelve la fila entera para navegar al editor
// sin volver a pedirla — un solo roundtrip en todo el flujo (ADR 0008). Sembrar `['note', id]` y el
// ref en el snapshot lo hace `useSnapshotMutation`: el cache no es decisión de esta mutation.
export function useCreateNote() {
  return useSnapshotMutation(async (notebookId: string, snap): Promise<Note> => {
    // El position sale del snapshot que ya está en cache; sin él, 0. Colisión de position =
    // orden ambiguo entre dos notas, no error (no hay unique constraint).
    const cached = snap ? notebookNotes(snap, notebookId) : []
    const position = Math.max(-1, ...cached.map((n) => n.position)) + 1
    return store.save("notes", {
      notebook_id: notebookId,
      position,
      content: EMPTY_DOC,
    })
  })
}

export function useUpdateNote() {
  const qc = useQueryClient()
  return useSnapshotMutation(
    (input: { id: string; title: string; content: TiptapDoc }) => store.save("notes", input),
    {
      onSuccess: (_r, { id }) => qc.invalidateQueries({ queryKey: ["note", id] }),
    },
  )
}

// ponytail: reorder (drag/up-down) no implementado. position se setea al crear (append al final).
// Agregar move-up/down si el orden manual se vuelve necesario — hoy el append alcanza.

// Borrador editable de una nota: título + doc + autosave debounced. Lo comparten la pantalla Nota,
// el panel de Notebook y el diálogo de Repaso (ADR 0021) — sin botón guardar (keyboard-first).
// `open`: el hook guarda lo pendiente en el flanco true→false (cierre programático incluido).
export function useNoteDraft(id: string | undefined, open = true) {
  const { data: note, isLoading } = useNote(id)
  const update = useUpdateNote()
  const qc = useQueryClient()
  // Sube con cada escritura externa: NoteBody lo usa en la key para remontar el Editor.
  const [rev, setRev] = useState(0)
  const [title, setTitle] = useState("")
  const [savedAt, setSavedAt] = useState<string | null>(null)
  const doc = useRef<TiptapDoc>(EMPTY_DOC)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const latest = useLatest({ id, title })

  // Reset del draft SOLO al abrir otra nota: keyea al id (ADR 0015), no a la identidad del
  // objeto de la query. Con [note], el refetch del autosave (onSuccess invalida ["note", id])
  // volvía a pisar el tipeo en curso y borraba el "Guardado HH:MM" recién puesto.
  // oxlint-disable react-hooks/exhaustive-deps -- keyea a note?.id por ADR 0015: el draft local
  // es la autoridad dentro de la nota; el server no re-sincroniza post-refetch.
  useEffect(() => {
    if (!note) return
    setTitle(note.title)
    doc.current = note.content
    setSavedAt(null)
  }, [note?.id])
  // oxlint-enable react-hooks/exhaustive-deps

  // Escritura del Agente (aprobar/deshacer): descarta el draft y relee. fetchQuery espera el
  // dato fresco antes de remontar el Editor, que solo lee `content` al montar.
  useEffect(() => {
    if (!id) return
    return onExternalWrite(async () => {
      clearTimeout(timer.current)
      timer.current = undefined
      const fresh = await qc.fetchQuery({
        queryKey: ["note", id],
        queryFn: () => store.note(id),
        staleTime: 0,
      })
      if (!fresh) return
      setTitle(fresh.title)
      latest.current.title = fresh.title
      doc.current = fresh.content
      setRev((r) => r + 1)
    })
  }, [id, qc, latest])

  // Guarda lo pendiente (y solo eso). flush() guarda la nota del commit actual; flushFor(id), la de
  // un id dado (el saliente, desde el cleanup de abajo).
  function flush() {
    flushFor(latest.current.id)
  }
  function flushFor(noteId: string | undefined) {
    if (timer.current === undefined) return
    clearTimeout(timer.current)
    timer.current = undefined
    const t = latest.current.title
    if (!noteId) return
    update.mutate(
      { id: noteId, title: t, content: doc.current },
      { onSuccess: () => setSavedAt(new Date().toLocaleTimeString()) },
    )
  }

  // Cambiar de nota o desmontar con tipeo pendiente: el cleanup corre ANTES de que `doc` pase a
  // la nota nueva, así guarda el draft saliente. `latest` (layout effect) ya apunta al id nuevo
  // cuando corre este cleanup: el id saliente llega por la closure del effect. El título NO: acá
  // `latest.current.title` sigue siendo el SALIENTE, porque el reset (setTitle del effect de
  // arriba) corre en un effect pasivo DESPUÉS de todos los cleanups. Si ese reset pasara a ser
  // síncrono, este flush guardaría el título de la nota nueva sobre la vieja.
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- flushFor lee solo refs; keyea a [id].
  useEffect(() => () => flushFor(id), [id])

  // Flanco true→false de `open` (o desmontaje): el cleanup solo existe mientras estuvo abierto.
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- flush lee solo refs.
  useEffect(() => (open ? flush : undefined), [open])

  function schedule() {
    clearTimeout(timer.current)
    timer.current = setTimeout(flush, 800)
  }

  return {
    note,
    isLoading,
    title,
    savedAt,
    rev,
    flush,
    onTitleChange: (t: string) => {
      setTitle(t)
      latest.current.title = t
      schedule()
    },
    onDocChange: (d: TiptapDoc) => {
      doc.current = d
      schedule()
    },
    // El doc en vivo, no el de la query: entre keystroke y autosave (800ms) `note.content`
    // está atrasado. Lo consume NoteActions para copiar/exportar markdown.
    getDoc: () => doc.current,
  }
}

// Soft delete (ADR 0002). Nunca DELETE.
export function useDeleteNote() {
  return useSnapshotMutation((id: string) => store.softDelete("notes", id), {
    onSuccess: () => toast.success("Nota borrada"),
  })
}
