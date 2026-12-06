import { useEffect, useRef } from "react"
import { NodeRangeSelection } from "@tiptap/extension-node-range"
import type { Node } from "@tiptap/pm/model"
import { Plugin, PluginKey } from "@tiptap/pm/state"
import type { Selection, Transaction } from "@tiptap/pm/state"
import { Decoration, DecorationSet } from "@tiptap/pm/view"
import type { Editor } from "@tiptap/react"
import type { BlockTarget } from "@/core/components/block-drag"
import { isLive } from "@/core/components/block-ops"

// Key de las decoraciones del multi-select de bloques (compartido plugin/componente).
export const selDecoKey = new PluginKey("blockSelDeco")

// Selección de bloques (multi-select NO contiguo): la lleva ESTA capa. Devuelve el set vivo
// (`selRef`), `addToSel` y `selectBlock`; el resto (plugin de decoraciones y sync con las
// transacciones del editor) es interno.
export function useBlockSelection(editor: Editor, target: { current: BlockTarget | null }) {
  // Selección de bloques (multi-select NO contiguo): la lleva ESTA capa — un set de
  // bloques que se arma con clicks en ⋮⋮ (estilo explorador: Mod+click AGREGA, click
  // simple fuera del set reemplaza) y con node-ranges contiguos (Shift+click extiende, drag del
  // plugin). El PM selection queda en node-range sobre el ÚLTIMO bloque clicado: drag y
  // suppression del bubble del plugin siguen andando; el halo de los bloques FUERA de
  // ese rango lo pinta el plugin de decoraciones (misma clase que el de NodeRange).
  const selRef = useRef<Array<{ pos: number; node: Node }>>([])
  const prevPmSel = useRef<Selection | null>(null)

  // Empuja las posiciones del set al plugin de decoraciones (halo nativo de PM). El
  // dispatch es meta-only (no toca doc/selection) y solo si cambió algo (sin bucle).
  const lastDecoPosRef = useRef<number[]>([])
  const updateDecos = (blocks: Array<{ pos: number }>) => {
    const positions = blocks.map((b) => b.pos)
    if (JSON.stringify(positions) === JSON.stringify(lastDecoPosRef.current)) return
    lastDecoPosRef.current = positions
    queueMicrotask(() => {
      editor.view.dispatch(editor.view.state.tr.setMeta(selDecoKey, positions))
    })
  }

  // ⋮⋮ click: agrega el bloque al set (multi-select) y deja el PM selection en node-range
  // sobre él (drag/bubble del plugin). Idempotente; valida contra el doc vivo (un undo
  // puede borrar el bloque bajo el mouse).
  const addToSel = (t: BlockTarget) => {
    if (!isLive(editor, t)) return
    if (!selRef.current.some((b) => b.pos === t.pos)) {
      selRef.current = [...selRef.current, { pos: t.pos, node: t.node }]
    }
    // Profundidad explícita: con anchor/head en los bordes del nodo NodeRange infiere un nivel de
    // menos y, en un sub-bloque, seleccionaba el contenedor entero (cuerpo del Desplegable, lista).
    const { doc } = editor.state
    editor.view.dispatch(
      editor.view.state.tr
        .setSelection(
          NodeRangeSelection.create(doc, t.pos, t.pos + t.node.nodeSize, doc.resolve(t.pos).depth),
        )
        .setMeta("blockSel", true),
    )
  }

  // Decoraciones del multi-select: la clase del halo la aplica PM vía decorations del
  // plugin — NUNCA classList manual (el update de decoraciones de otros plugins pisa
  // clases agregadas a mano). Estado = posiciones; docChanged las remapea.
  useEffect(() => {
    const plugin = new Plugin({
      key: selDecoKey,
      state: {
        init: () => [] as number[],
        apply: (tr, value) => {
          const meta = tr.getMeta(selDecoKey)
          if (meta !== undefined) return meta as number[]
          if (!tr.docChanged) return value
          return value.map((p) => tr.mapping.map(p, 1)).filter((p) => p >= 0)
        },
      },
      props: {
        decorations: (state) => {
          const positions = selDecoKey.getState(state) as number[]
          if (!positions?.length) return DecorationSet.empty
          const { doc } = state
          const decos = positions.flatMap((pos) => {
            const node = doc.nodeAt(pos)
            if (!node) return []
            return [
              Decoration.node(pos, pos + node.nodeSize, {
                class: "ProseMirror-selectednoderange",
              }),
            ]
          })
          return DecorationSet.create(doc, decos)
        },
      },
    })
    // Reemplaza cualquier instancia previa con la misma key: unregisterPlugin es no-op si
    // la view aún no está montada (isDestroyed === true sin editorView) y el re-run del
    // effect (StrictMode / remount) chocaba con "Adding different instances of a keyed plugin".
    editor.registerPlugin(plugin, (p, plugins) => [
      ...plugins.filter((x) => x.spec.key !== selDecoKey),
      p,
    ])
    return () => {
      editor.unregisterPlugin(selDecoKey)
    }
  }, [editor])

  // Sincroniza el set con el editor en cada transacción: un node-range contiguo externo
  // (Shift+click, drag del plugin, restauración tras drop) lo sobreescribe; el caret
  // moviéndose (texto) lo limpia; ediciones de doc remapean posiciones.
  useEffect(() => {
    const sync = (tr: Transaction) => {
      const selection = editor.state.selection
      const pmSelChanged = selection !== prevPmSel.current
      prevPmSel.current = selection
      if (tr.getMeta("blockSel") == null) {
        if (selection instanceof NodeRangeSelection && pmSelChanged) {
          // Rango contiguo externo (shift+click, drag, restauración): manda él. Solo si
          // CAMBIÓ — transacciones meta-only (nuestras decoraciones) no tocan el set.
          selRef.current = selection.ranges.flatMap((r) => {
            const node = r.$from.nodeAfter
            return node ? [{ pos: r.$from.pos, node }] : []
          })
        } else if (!(selection instanceof NodeRangeSelection) && pmSelChanged) {
          selRef.current = []
        } else if (tr.docChanged && selRef.current.length) {
          // else: un set recién armado desde la selección ya está en coords del doc nuevo —
          // re-mapearlo lo corría fuera del doc (doc + selección cambian juntos: ⌘D).
          selRef.current = selRef.current.flatMap((b) => {
            const pos = tr.mapping.map(b.pos, 1)
            const node = editor.state.doc.nodeAt(pos)
            return node && node.eq(b.node) ? [{ pos, node }] : []
          })
        }
      }
      updateDecos(selRef.current)
    }
    const onTr = ({ transaction }: { transaction: Transaction }) => sync(transaction)
    editor.on("transaction", onTr)
    return () => {
      editor.off("transaction", onTr)
    }
    // updateDecos solo lee refs y el editor (estables).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor])

  const selectBlock = (shift: boolean) => {
    const t = target.current
    if (!t) return
    if (!shift) {
      // Click simple: AGREGA el bloque al multi-select (no reemplaza la selección).
      addToSel(t)
      return
    }
    // Shift: extiende el rango desde el anchor actual hasta cubrir el bloque (contiguo:
    // sin meta, el sync lo adopta como set).
    const doc = editor.state.doc
    const to = t.pos + t.node.nodeSize
    const anchor = editor.state.selection.anchor
    editor.view.dispatch(
      editor.view.state.tr.setSelection(NodeRangeSelection.create(doc, anchor, to)),
    )
    editor.view.focus()
  }

  return { selRef, addToSel, selectBlock }
}
