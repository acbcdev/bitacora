import { useEffect, useRef, useState } from "react"
import type { RefObject } from "react"
import { DragHandle } from "@tiptap/extension-drag-handle-react"
import { Node } from "@tiptap/pm/model"
import type { Editor } from "@tiptap/react"
import { GripVerticalIcon, PlusIcon } from "lucide-react"
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/core/ui/dropdown-menu"
import { preventFocus } from "@/core/components/prevent-focus"
import { useAiEdit } from "@/core/components/ai-edit"
import { useAgentUi } from "@/agent/agent-ui"
import {
  NESTED_CONFIG,
  POSITION_CONFIG,
  firstLineRect,
  useDropLine,
  useHandleVisibility,
  type BlockTarget,
} from "@/core/components/block-drag"
import { blockMenu } from "@/core/components/block-menu"
import { useBlockSelection } from "@/core/components/block-selection"

// API pública: los consumidores siguen importando de acá.
export { isBlockPart, type BlockTarget } from "@/core/components/block-drag"
export { CONVERTS, blockLabel, duplicate } from "@/core/components/block-menu"

// Bloques: + ⋮⋮ en el margen izquierdo del bloque hovered (spec historia 6, issue 05).
// El drag (reordenar, rango multi-bloque, línea guía en drop) lo maneja el plugin oficial
// de @tiptap/extension-drag-handle + NodeRange; acá vive solo la UI: los dos glifos, el
// menú del ⋮⋮ y el overlay de la guía. Todo botón de overlay usa mousedown → preventDefault
// para no robar el foco — EXCEPCIÓN: el ⋮⋮, que no puede cancelarlo (el drag nativo es una
// acción default del mousedown: cancelarlo lo mata). Skip: unique-id (el plugin no lee ids
// y meterlo grabaría `id` en el JSON persistido de cada nota); auto-scroll (notas cortas).

const btnCls =
  "pointer-events-auto grid size-7 cursor-grab place-items-center rounded-md border border-popover bg-popover text-fg-secondary shadow-sm hover:bg-muted hover:text-foreground active:cursor-grabbing"

export function BlockControls({
  editor,
  host,
}: {
  editor: Editor
  host: RefObject<HTMLElement | null>
}) {
  // Bloque bajo el cursor (el mismo que arrastra el plugin) y su pos.
  const target = useRef<BlockTarget | null>(null)
  const { dragging, line, startDrag } = useDropLine(editor, host)
  const [menuOpen, setMenuOpen] = useState(false)
  const runAi = useAiEdit(editor)
  const { openSettings, ask } = useAgentUi()
  const menuOpenRef = useRef(false)
  useEffect(() => {
    menuOpenRef.current = menuOpen
  }, [menuOpen])

  // Zona muerta del wrapper del asa (padding de gracia + ::after de index.css): click
  // ahí NO roba el foco del editor. Listener nativo: el wrapper lo crea el plugin por
  // fuera de React (portal) y no acepta handlers; el ref del contenido portalado
  // llega a él por parentNode. Solo la zona muerta (target === wrapper): el grip no
  // puede cancelar el mousedown (el drag nativo es su acción default).
  const innerRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const wrap = innerRef.current?.parentElement
    if (!wrap) return
    const onMouseDown = (e: MouseEvent) => {
      if (e.target === wrap) e.preventDefault()
    }
    wrap.addEventListener("mousedown", onMouseDown)
    return () => wrap.removeEventListener("mousedown", onMouseDown)
  }, [])

  const { selRef, addToSel, selectBlock } = useBlockSelection(editor, target)
  useHandleVisibility(editor, host, target, menuOpenRef)

  const withTarget = (fn: (t: BlockTarget) => void) => () => {
    const t = target.current
    if (!t) return
    // Un undo/edición externa puede borrar el bloque sin mover el mouse.
    if (!t.node.eq(editor.state.doc.nodeAt(t.pos) ?? ({} as Node))) return
    fn(t)
  }

  return (
    <>
      {/* El wrapper del handle lo agrega el plugin a view.dom.parentElement (tiptap-host):
          floating-ui lo ubica a la izquierda del bloque hovered (placement left-start). */}
      <DragHandle
        editor={editor}
        className="block-drag-handle"
        nested={NESTED_CONFIG}
        // placement "left" centrado contra el virtual element de primera línea
        // (getReferencedVirtualElement): el asa queda alineada al principio del bloque.
        computePositionConfig={POSITION_CONFIG}
        onNodeChange={({ node, pos }) => {
          target.current = node && pos >= 0 ? { node, pos } : null
        }}
        // Centrar el asa (+ ⋮⋮) contra la PRIMERA LÍNEA del bloque (target.current lo fija
        // onNodeChange, que el plugin llama justo antes de re-posicionar).
        getReferencedVirtualElement={() => {
          const t = target.current
          if (!t) return null
          const dom = editor.view.nodeDOM(t.pos)
          if (!(dom instanceof HTMLElement)) return null
          const rect = firstLineRect(dom)
          return { getBoundingClientRect: () => rect }
        }}
        onElementDragStart={startDrag}
      >
        {/* pr-2: aire entre el asa y el texto — floating-ui pega el borde derecho del wrapper
            (cuenta todo el box, padding incluido) al borde izquierdo del bloque. */}
        <div ref={innerRef} className="flex items-center gap-0.5 pr-2">
          {/* +: párrafo vacío debajo del bloque, enfocado (sin menú: escribir / ya abre slash). */}
          <button
            type="button"
            data-testid="block-add"
            aria-label="Añadir bloque"
            className={btnCls}
            onMouseDown={preventFocus}
            onDragStart={(e) => e.preventDefault()}
            onClick={withTarget((t) => {
              // insertContentAt deja el cursor en el párrafo nuevo (after + 1 a mano fallaba
              // debajo de un ítem: el párrafo parte la lista y queda un nivel más afuera).
              const after = t.pos + t.node.nodeSize
              editor.chain().insertContentAt(after, { type: "paragraph" }).focus().run()
            })}
          >
            <PlusIcon className="size-4.5" />
          </button>

          {/* ⋮⋮: click selecciona el bloque (node-range), Shift+click extiende, drag mueve.
              El menú lockea el handle (el plugin lo esconde al salir del editor y con el
              menú abierto el mouse viaja al portal del DropdownMenu). */}
          <DropdownMenu
            open={menuOpen}
            onOpenChange={(open) => {
              setMenuOpen(open)
              editor.view.dispatch(editor.view.state.tr.setMeta("lockDragHandle", open))
            }}
          >
            {/* El trigger de Radix abre el menú en pointerdown y hace preventDefault — un
                pointerdown cancelado suprime el drag nativo en Chromium/Firefox: el ⋮⋮
                nunca arrastraba (abría el menú y moría). La captura corta ese handler sin
                cancelar nada; el menú abre en click (tras un drag no hay click, así que
                el gesto drag no dispara el menú). Enter/Space siguen abriendo vía Radix
                (el keydown del grip burbujea al trigger). */}
            <DropdownMenuTrigger asChild>
              {/* inline-flex (NO contents): Radix ancla el menú al rect del trigger — un
                  span display:contents no tiene box (getBoundingClientRect = 0,0) y el
                  menú abría en la esquina de la pantalla. */}
              <span className="inline-flex" onPointerDownCapture={(e) => e.stopPropagation()}>
                {/* span con role=button, NO <button>: Chromium no inicia drag nativo desde
                    un form control ni con draggable=true (probado con Chrome headless —
                    dragstart solo dispara desde el wrapper). */}
                <span
                  role="button"
                  tabIndex={0}
                  data-testid="block-handle"
                  aria-label="Menú de bloque"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  draggable={!menuOpen}
                  className={btnCls}
                  // Contrato v5: click selecciona (Mod+click agrega al multi-select) y
                  // abre el menú; Shift+click extiende el rango contiguo. El
                  // drag agarra el bloque/rango sin pasar por acá (el node-range lo fija
                  // el propio plugin en el dragstart). SIN preventDefault: iniciar el
                  // drag es una acción default del mousedown — cancelarlo lo mata.
                  onMouseDown={(e) => {
                    if (!e.shiftKey) return
                    selectBlock(true)
                    setTimeout(() => editor.view.focus(), 0)
                  }}
                  onClick={(e) => {
                    const t = target.current
                    // Estilo explorador de archivos: click simple sobre un bloque FUERA del
                    // set lo reemplaza; Mod+click agrega; click sobre uno ya seleccionado
                    // conserva el set (el menú opera sobre todos).
                    const mod = e.metaKey || e.ctrlKey
                    if (t && !mod && !selRef.current.some((b) => b.pos === t.pos)) {
                      selRef.current = []
                    }
                    if (t) addToSel(t)
                    // Mod+click = solo multi-select, sin menú (Shift ya lo hacía: la
                    // selección se hace en mousedown; el click no existe tras el gesto).
                    // Foco al editor: si queda en el ⋮⋮, el Esc global (editor.tsx) lo ignora.
                    if (mod) return editor.view.focus()
                    setMenuOpen((o) => !o)
                  }}
                >
                  <GripVerticalIcon className="size-4.5" />
                </span>
              </span>
            </DropdownMenuTrigger>
            {/* Al cerrar, el foco vuelve al editor (no al trigger): si no, el Esc que
                limpia la selección de bloques no llega (exige editor.view.hasFocus()). */}
            <DropdownMenuContent
              align="start"
              className="min-w-44"
              onCloseAutoFocus={(e) => {
                e.preventDefault()
                // Desmontar el editor con el menú abierto también lo cierra (sin view).
                if (!editor.isDestroyed) editor.view.focus()
              }}
            >
              {target.current
                ? blockMenu(target.current, editor, runAi, openSettings, ask, selRef.current)
                : null}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </DragHandle>

      {/* Guía de drop: solo durante el drag, no captura el mouse. */}
      {dragging && (
        <div className="absolute inset-0 z-20 pointer-events-none">
          {line && (
            <>
              {/* Línea de drop + punto (estilo Notion): el dot marca exactamente el punto
                  de inserción al margen, la línea cruza todo el ancho del bloque destino. */}
              <div
                data-testid="drop-dot"
                className="absolute size-2 rounded-dot bg-foreground"
                style={{ top: line.top - 3, left: line.left - 3 }}
              />
              <div
                data-testid="drop-line"
                className="absolute rounded-dot bg-foreground"
                style={{
                  top: line.top,
                  left: line.left,
                  width: line.width,
                  height: 2,
                }}
              />
            </>
          )}
        </div>
      )}
    </>
  )
}
