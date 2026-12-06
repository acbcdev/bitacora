import { useEffect, useState } from "react"
import type { RefObject } from "react"
import type { NestedOptions } from "@tiptap/extension-drag-handle"
import type { Node } from "@tiptap/pm/model"
import { dropPoint } from "@tiptap/pm/transform"
import type { EditorView } from "@tiptap/pm/view"
import type { Editor } from "@tiptap/react"
import { NODE } from "@/core/lib/tiptap-markdown"

// Constante de módulo (NO inline): el useEffect del DragHandle depende de esta config —
// un objeto nuevo por render re-registraba el plugin entero y re-escondía el asa
// (visibility: hidden) en cada re-render del editor (autosave, refetch...).
export const POSITION_CONFIG = { placement: "left", strategy: "absolute" } as const

// Modelo Notion: un bloque tiene sub-bloques. La PRIMERA línea de un contenedor es el contenedor
// (título del Desplegable, primer párrafo de ítem / cita / callout); todo lo demás adentro es un
// sub-bloque con asa propia. "Parte" = estructura que nunca es target: esa primera línea, el
// summary/content del Desplegable y el wrapper de lista (el bloque es el ítem).
const HEADED = new Set(["listItem", "taskItem", "blockquote", NODE.callout])
export const isBlockPart = (node: Node, parent: Node | null, isFirst: boolean) =>
  node.type.name === NODE.detailsSummary ||
  node.type.name === NODE.detailsContent ||
  node.type.name.endsWith("List") ||
  (isFirst && !!parent && HEADED.has(parent.type.name))

// edgeDetection "none": el default del plugin ("left") le regala el hover al PADRE a <12px del
// borde izquierdo/superior del bloque anidado — justo el camino del mouse hacia el asa: el asa
// saltaba al contenedor antes de poder clickearla.
export const NESTED_CONFIG: NestedOptions = {
  edgeDetection: "none",
  rules: [
    {
      id: "blockParts",
      evaluate: ({ node, parent, isFirst }) => (isBlockPart(node, parent, isFirst) ? 1000 : 0),
    },
    {
      // Adentro de una tabla manda TableHoverControls (⋯ y grips): la tabla es UN bloque; sus
      // filas/celdas/párrafos no tienen asa propia (tapaban el texto de la celda).
      id: "insideTable",
      evaluate: ({ node, $pos }) => {
        for (let d = 1; d <= $pos.depth; d++) {
          const n = $pos.node(d)
          if (n !== node && n.type.spec.tableRole === "table") return 1000
        }
        return 0
      },
    },
  ],
}

// Bloque bajo el handle (hover del plugin) — el menú siempre opera sobre él.
export type BlockTarget = { node: Node; pos: number }

// Línea guía de 2px en el punto de drop, coordenadas relativas al host (mismo patrón que
// TableHoverControls). `width` = ancho del bloque destino. Sin highlight del bloque destino:
// la guía es la línea (y el dot), no un rect sobre el bloque (decisión del usuario).
type DropLine = { top: number; left: number; width: number }

function locateLine(
  view: EditorView,
  host: HTMLElement,
  clientX: number,
  clientY: number,
): DropLine | null {
  const coords = view.posAtCoords({ left: clientX, top: clientY })
  const slice = view.dragging?.slice
  if (!coords || !slice) return null
  // El MISMO cálculo que hace ProseMirror en el drop (dropPoint): la guía no puede mentir. Baja al
  // nivel más profundo donde el bloque cabe — sub-bloque cae entre sub-bloques, ítem entre ítems.
  const pos = dropPoint(view.state.doc, coords.pos, slice)
  if (pos == null) return null
  const $pos = view.state.doc.resolve(pos)
  const below = $pos.nodeAfter
  const dom = view.nodeDOM(below ? pos : pos - ($pos.nodeBefore?.nodeSize ?? 0))
  if (!(dom instanceof HTMLElement)) return null
  const hostBox = host.getBoundingClientRect()
  const box = dom.getBoundingClientRect()
  return {
    top: (below ? box.top : box.bottom) - hostBox.top - 1,
    left: box.left - hostBox.left,
    width: box.width,
  }
}

// Rect de la primera línea de texto del bloque: para centrar el asa en el PRINCIPIO del
// block (estilo Notion) en vez del centro vertical del bloque entero (párrafos largos
// dejaban el asa al medio). Sin texto (imagen, tabla) → franja de arriba del bloque: el asa
// arranca arriba, nunca al medio de una imagen alta.
// Altura de la línea, pero x del BLOQUE: el primer texto puede arrancar corrido (título del
// Desplegable tras el chevron, to-do tras el checkbox, callout tras el ícono) y el asa
// quedaba encima de esos controles. Textblock vacío (título de Desplegable recién creado): no
// hay texto, solo el <br> de ProseMirror — su línea es el textblock que lo contiene.
// x del asa. listItem: la viñeta vive FUERA del li (en el pl-5 del ul) — contra el li el asa
// quedaba encima de ella. Lista top-level u ol: borde de la lista (misma columna que el resto
// de los bloques; "10." es más ancho). ul anidado: 12px = ancho del disc + su aire, el asa
// abraza la viñeta (marca el anidamiento). taskItem (data-type) trae el checkbox dentro del li.
const blockLeft = (dom: HTMLElement) => {
  const left = dom.getBoundingClientRect().left
  if (dom.tagName !== "LI" || dom.dataset.type) return left
  const list = dom.parentElement!
  const topLevel = list.parentElement?.classList.contains("ProseMirror")
  return topLevel || list.tagName === "OL" ? list.getBoundingClientRect().left : left - 12
}

export function firstLineRect(dom: HTMLElement): DOMRect {
  const walker = document.createTreeWalker(dom, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    let box: DOMRect
    // Text, no `instanceof HTMLElement`: KaTeX mete MathML (<math>, <mi>) que NO es
    // HTMLElement — caía a la rama de texto y `data.trim()` tiraba, matando el asa.
    if (!(n instanceof Text)) {
      if (!(n as Element).classList.contains("ProseMirror-trailingBreak")) continue
      box = n.parentElement!.getBoundingClientRect()
    } else {
      const t = n
      if (!t.data.trim()) continue
      const range = document.createRange()
      range.setStart(t, 0)
      range.setEnd(t, Math.min(1, t.data.length))
      box = range.getBoundingClientRect()
    }
    if (box.height > 0) return new DOMRect(blockLeft(dom), box.top, box.width, box.height)
  }
  // Imagen: va centrada en un wrapper de ancho completo — el asa se pega a la imagen, no al
  // wrapper (estilo Notion).
  const box = (dom.querySelector("img") ?? dom).getBoundingClientRect()
  // 28 = alto de los botones del asa (size-7).
  return new DOMRect(box.left, box.top, box.width, Math.min(box.height, 28))
}

// Posiciona el asa contra la primera línea del bloque: borde derecho contra el borde
// izquierdo del ref, centrado vertical — la MISMA matemática que floating-ui aplica al
// plugin con placement "left" + strategy "absolute" (coordenadas relativas al offsetParent;
// el host es el ancestro posicionado y sin borde, así que su rect es el origen).
function positionHandle(el: HTMLElement, ref: DOMRect, host: HTMLElement) {
  const hostBox = host.getBoundingClientRect()
  el.style.left = `${ref.left - hostBox.left - el.offsetWidth}px`
  el.style.top = `${ref.top + ref.height / 2 - hostBox.top - el.offsetHeight / 2}px`
}

// Mapeo por Y (contrato v2 de visibilidad): el bloque más cercano al cursor (distancia al
// intervalo vertical de su rect — 0 si lo contiene). Baja hasta el sub-bloque a esa altura con
// las MISMAS reglas que el hover (isBlockPart): gutter y texto anclan siempre el mismo bloque.
function blockAtY(view: EditorView, y: number): BlockTarget | null {
  // Fuera de la extensión vertical del contenido (header de la pantalla, pie): null.
  const doc = view.state.doc
  if (!doc.childCount) return null
  const firstDom = view.nodeDOM(0)
  const lastDom = view.nodeDOM(doc.content.size - doc.lastChild!.nodeSize)
  if (firstDom instanceof HTMLElement && lastDom instanceof HTMLElement) {
    const top = firstDom.getBoundingClientRect().top
    const bottom = lastDom.getBoundingClientRect().bottom
    if (y < top || y > bottom) return null
  }
  const pick = (parent: Node, basePos: number): BlockTarget | null => {
    let best: BlockTarget | null = null
    let bestDist = Infinity
    let pos = basePos
    for (let i = 0; i < parent.childCount; i++) {
      const child = parent.child(i)
      const dom = view.nodeDOM(pos)
      if (dom instanceof HTMLElement) {
        const box = dom.getBoundingClientRect()
        const dist = Math.max(box.top - y, y - box.bottom, 0)
        if (dist < bestDist) {
          bestDist = dist
          // null = el hijo a esa altura es una parte (título, primera línea): ancla el padre.
          best =
            (child.firstChild?.isBlock && child.type.spec.tableRole !== "table"
              ? pick(child, pos + 1)
              : null) ?? (isBlockPart(child, parent, i === 0) ? null : { node: child, pos })
        }
      }
      pos += child.nodeSize
    }
    return best
  }
  return pick(view.state.doc, 0)
}

// Durante el drag, dragover sobre el editor ubica la línea guía. preventDefault: sin él
// el navegador no marca el drop como válido (dragover default = negar el drop).
export function useDropLine(editor: Editor, host: RefObject<HTMLElement | null>) {
  const [dragging, setDragging] = useState(false)
  const [line, setLine] = useState<DropLine | null>(null)
  useEffect(() => {
    if (!dragging) return
    const onDragOver = (e: DragEvent) => {
      e.preventDefault()
      if (!host.current) return
      setLine(locateLine(editor.view, host.current, e.clientX, e.clientY))
    }
    const clear = () => {
      setDragging(false)
      setLine(null)
    }
    const dom = editor.view.dom
    dom.addEventListener("dragover", onDragOver)
    document.addEventListener("dragend", clear)
    document.addEventListener("drop", clear)
    return () => {
      dom.removeEventListener("dragover", onDragOver)
      document.removeEventListener("dragend", clear)
      document.removeEventListener("drop", clear)
    }
  }, [dragging, editor, host])
  return { dragging, line, startDrag: () => setDragging(true) }
}

// Visibilidad del asa (contrato v2, grill 2026-09-27): el plugin la esconde en el
// mouseleave del editor y solo la revive con un mousemove sobre el texto. La detección
// de zona es PROPIA de esta capa y escucha en DOCUMENT, no en el host: el asa vive
// FUERA del box del host (a la izquierda del texto, sobre el padding del contenedor de
// la nota) — con listeners en el host, cruzar hacia ella dispara el mouseleave y la
// mata justo antes de llegar. Zona: franja izquierda del contenteditable a la altura
// del contenido, mapeo por Y al bloque más cercano (los gaps entre bloques incluidos).
// Sobre el texto manda el plugin; el resto (bajo el último bloque, sobre el header,
// controles de tabla, bubble) esconde. Sin eventos sintéticos al plugin: si su
// currentNode quedó reseteado, el dragstart resuelve el rango desde las coords.
export function useHandleVisibility(
  editor: Editor,
  host: RefObject<HTMLElement | null>,
  target: RefObject<BlockTarget | null>,
  menuOpenRef: RefObject<boolean>,
) {
  useEffect(() => {
    const hide = () => {
      if (menuOpenRef.current) return
      const el = document.querySelector<HTMLElement>(".block-drag-handle")
      if (el) {
        el.style.visibility = "hidden"
        el.style.pointerEvents = "none"
      }
    }
    const onMove = (e: MouseEvent) => {
      const t = e.target as HTMLElement | null
      if (!t) return
      if (editor.view.dom.contains(t)) return
      if (t.closest(".block-drag-handle")) return
      const domBox = editor.view.dom.getBoundingClientRect()
      const h = host.current
      if (!h) return
      // Menú abierto: el target queda congelado sobre su bloque — blockAtY
      // mapearía por Y al bloque bajo el menú y haría operar el menú sobre el equivocado.
      if (menuOpenRef.current) return
      // Franja izquierda del editor. clientX >= borde = columna de contenido (outline,
      // controles de tabla, bubble…): ahí no aparece el asa.
      // Resize de imagen en curso (overlay de image-resize): el asa va pegada al borde de la
      // imagen y lo perseguiría en cada move.
      if (e.clientX >= domBox.left || "resizeOverlay" in t.dataset) {
        hide()
        return
      }
      const block = blockAtY(editor.view, e.clientY)
      // Fuera de la extensión vertical del contenido (header de la pantalla, pie): esconder.
      if (!block) {
        hide()
        return
      }
      target.current = block
      const el = h.querySelector<HTMLElement>(".block-drag-handle")
      const dom = editor.view.nodeDOM(block.pos)
      if (!el || !(dom instanceof HTMLElement)) return
      el.style.visibility = ""
      el.style.pointerEvents = "auto"
      positionHandle(el, firstLineRect(dom), h)
    }
    // Scroll (wheel en la franja incluido) mueve los bloques bajo el asa: esconder; el
    // próximo mousemove la re-muestra en su posición.
    document.addEventListener("mousemove", onMove)
    document.addEventListener("scroll", hide, true)
    return () => {
      document.removeEventListener("mousemove", onMove)
      document.removeEventListener("scroll", hide, true)
    }
    // menuOpen vive en menuOpenRef (no re-suscribir por cada toggle del menú).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, host])
}
