import { Editor } from "@tiptap/react"
import StarterKit from "@tiptap/starter-kit"
import { Details, DetailsContent, DetailsSummary } from "@tiptap/extension-details"
import {
  allBlocks,
  blockAround,
  dropSlots,
  duplicate,
  insertBelow,
  isLive,
  moveBlock,
  removeBlock,
} from "@/core/components/block-ops"

const para = (text: string) => ({
  type: "paragraph",
  content: [{ type: "text", text }],
})
const editors: Editor[] = []
// Se destruyen en afterEach: si no, el timer del DOMObserver de ProseMirror dispara tras el teardown de jsdom ("document is not defined").
afterEach(() => editors.splice(0).forEach((e) => e.destroy()))
const make = (content: object[]) => {
  const e = new Editor({
    extensions: [StarterKit, Details, DetailsSummary, DetailsContent],
    content: { type: "doc", content },
  })
  editors.push(e)
  return e
}
const order = (e: Editor) => e.getText({ blockSeparator: "" })
const block = (e: Editor, text: string) =>
  allBlocks(e.state.doc).find((b) => b.node.textContent === text)!

test("moveBlock reordena hacia abajo, hacia arriba, al final y ignora no-ops", () => {
  const e = make(["A", "B", "C", "D"].map(para))
  moveBlock(e, block(e, "A"), block(e, "D").pos) // A cae antes de D
  expect(order(e)).toBe("BCAD")
  moveBlock(e, block(e, "D"), 0) // D cae al principio
  expect(order(e)).toBe("DBCA")
  moveBlock(e, block(e, "D"), e.state.doc.content.size) // D cae al final
  expect(order(e)).toBe("BCAD")
  moveBlock(e, block(e, "C"), block(e, "C").pos) // no-op
  moveBlock(e, block(e, "C"), block(e, "A").pos) // no-op (queda en el mismo lugar)
  expect(order(e)).toBe("BCAD")
})

// Modelo Notion: el Desplegable es un bloque y cada bloque de su cuerpo es un sub-bloque; la
// lista no es bloque, sus ítems sí.
test("sub-bloques: el cuerpo de un Desplegable y los ítems de una lista se mueven solos", () => {
  const e = make([
    {
      type: "details",
      content: [
        { type: "detailsSummary", content: [{ type: "text", text: "T" }] },
        { type: "detailsContent", content: [para("a"), para("b")] },
      ],
    },
    {
      type: "bulletList",
      content: ["x", "y"].map((t) => ({
        type: "listItem",
        content: [para(t)],
      })),
    },
    para("Z"),
  ])
  const names = () => allBlocks(e.state.doc).map((b) => b.node.type.name)
  expect(names()).toEqual([
    "details",
    "paragraph",
    "paragraph",
    "listItem",
    "listItem",
    "paragraph",
  ])

  // Cursor en el título → el Desplegable entero; en el cuerpo → ese párrafo; en un ítem → el ítem.
  const around = (text: string, offset = 1) => {
    let pos = 0
    e.state.doc.descendants((n, p) => void (n.isText && n.text === text && (pos = p)))
    return blockAround(e.state.doc.resolve(pos + offset))!.node.type.name
  }
  expect([around("T"), around("b"), around("y")]).toEqual(["details", "paragraph", "listItem"])

  // Un párrafo no cae ENTRE ítems (la lista no lo acepta) pero sí antes/después de la lista.
  const slots = dropSlots(e, block(e, "Z")).map((s) => s.pos)
  const list = e.state.doc.child(0).nodeSize
  expect(slots).toContain(list) // antes de la lista
  expect(slots).not.toContain(block(e, "y").pos)

  moveBlock(e, block(e, "b"), e.state.doc.content.size) // sale del Desplegable
  expect(order(e)).toBe("TaxyZb")
  moveBlock(e, block(e, "Z"), block(e, "a").pos) // entra al Desplegable
  expect(order(e)).toBe("TZaxyb")
  expect(e.state.doc.child(0).lastChild!.childCount).toBe(2)
  moveBlock(e, block(e, "y"), block(e, "x").pos) // ítem sobre ítem
  expect(order(e)).toBe("TZayxb")
})

test("eliminar, duplicar e insertar debajo operan sobre el target explícito", () => {
  const e = make(["A", "B", "C"].map(para))
  removeBlock(e, block(e, "B"))
  expect(order(e)).toBe("AC")
  duplicate(e, block(e, "A"))
  expect(order(e)).toBe("AAC")
  insertBelow(e, block(e, "C"))
  expect(e.state.doc.childCount).toBe(4)
  expect(e.state.doc.lastChild!.type.name).toBe("paragraph")
  expect(e.state.doc.lastChild!.content.size).toBe(0)
  expect(e.state.selection.$from.parent).toBe(e.state.doc.lastChild) // cursor en el párrafo nuevo
})

test("insertar debajo de un ítem de lista deja el cursor en el párrafo nuevo", () => {
  const e = make([
    {
      type: "bulletList",
      content: ["x", "y"].map((t) => ({ type: "listItem", content: [para(t)] })),
    },
  ])
  insertBelow(e, block(e, "x"))
  const { parent } = e.state.selection.$from
  expect(parent.type.name).toBe("paragraph")
  expect(parent.content.size).toBe(0)
  expect(order(e)).toBe("xy") // nada se movió ni se perdió
})

test("target viejo (el doc cambió bajo él): ninguna op hace nada", () => {
  const e = make(["A", "B"].map(para))
  const stale = block(e, "B")
  e.commands.insertContentAt(stale.pos + 1, "X") // B → XB
  expect(isLive(e, stale)).toBe(false)
  const before = e.state.doc
  removeBlock(e, stale)
  duplicate(e, stale)
  insertBelow(e, stale)
  expect(e.state.doc.eq(before)).toBe(true)
  expect(isLive(e, block(e, "XB"))).toBe(true)
})
