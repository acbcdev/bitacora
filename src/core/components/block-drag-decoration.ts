import { Plugin, PluginKey } from "@tiptap/pm/state"
import { Decoration, DecorationSet } from "@tiptap/pm/view"

// Atenúa el bloque original mientras se arrastra. Decoración, NO `style` a mano: ProseMirror
// observa su DOM y una mutación ajena lo hace re-renderizar el nodo (la opacidad duraba un tick).
export const dimKey = new PluginKey<number | null>("holdDragDim")
export const dimPlugin = new Plugin<number | null>({
  key: dimKey,
  state: {
    init: () => null,
    apply: (tr, pos) => (tr.getMeta(dimKey) !== undefined ? tr.getMeta(dimKey) : pos),
  },
  props: {
    decorations(state) {
      const pos = dimKey.getState(state)
      const node = pos == null ? null : state.doc.nodeAt(pos)
      if (pos == null || !node) return null
      return DecorationSet.create(state.doc, [
        Decoration.node(pos, pos + node.nodeSize, { style: "opacity: 0.25" }),
      ])
    },
  },
})
