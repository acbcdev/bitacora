import type { ReactNode } from "react"
import { Node } from "@tiptap/pm/model"
import type { Editor } from "@tiptap/react"
import {
  ClipboardIcon,
  CodeIcon,
  CopyIcon,
  Heading1Icon,
  Heading2Icon,
  Heading3Icon,
  ListIcon,
  ListTodoIcon,
  QuoteIcon,
  SigmaIcon,
  SettingsIcon,
  SparklesIcon,
  WandSparklesIcon,
  Trash2Icon,
  TypeIcon,
} from "lucide-react"
import {
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/core/ui/dropdown-menu"
import { toast } from "sonner"
import { docToMarkdown, NODE } from "@/core/lib/tiptap-markdown"
import { EDIT_SKILLS } from "@/core/agent/edit-skill"
import { sliceMd } from "@/core/components/ai-edit"
import type { Picked } from "@/agent/attach-menu"
import { parseAgentSettings, PROVIDER_KEY, resolveSkillModel } from "@/core/agent/provider"
import { editEmptyMath } from "@/core/components/ecuacion"
import type { BlockTarget } from "@/core/components/block-drag"

const itemIcon = "size-4 text-fg-secondary"

export const CONVERTS: Array<{
  label: string
  icon: ReactNode
  can: (editor: Editor) => boolean
  apply: (editor: Editor, t: BlockTarget) => unknown
}> = [
  {
    label: "Párrafo",
    icon: <TypeIcon />,
    can: (e) => e.can().setParagraph(),
    apply: (e, t) => e.chain().setTextSelection(rangeOf(t)).focus().setParagraph().run(),
  },
  {
    label: "Heading 1",
    icon: <Heading1Icon />,
    can: (e) => e.can().setHeading({ level: 1 }),
    apply: (e, t) => e.chain().setTextSelection(rangeOf(t)).focus().setHeading({ level: 1 }).run(),
  },
  {
    label: "Heading 2",
    icon: <Heading2Icon />,
    can: (e) => e.can().setHeading({ level: 2 }),
    apply: (e, t) => e.chain().setTextSelection(rangeOf(t)).focus().setHeading({ level: 2 }).run(),
  },
  {
    label: "Heading 3",
    icon: <Heading3Icon />,
    can: (e) => e.can().setHeading({ level: 3 }),
    apply: (e, t) => e.chain().setTextSelection(rangeOf(t)).focus().setHeading({ level: 3 }).run(),
  },
  {
    label: "Lista",
    icon: <ListIcon />,
    can: (e) => e.can().toggleBulletList(),
    apply: (e, t) => e.chain().setTextSelection(rangeOf(t)).focus().toggleBulletList().run(),
  },
  {
    label: "To-do",
    icon: <ListTodoIcon />,
    can: (e) => e.can().toggleTaskList(),
    apply: (e, t) => e.chain().setTextSelection(rangeOf(t)).focus().toggleTaskList().run(),
  },
  {
    label: "Cita",
    icon: <QuoteIcon />,
    can: (e) => e.can().toggleBlockquote(),
    apply: (e, t) => e.chain().setTextSelection(rangeOf(t)).focus().toggleBlockquote().run(),
  },
  {
    label: "Código",
    icon: <CodeIcon />,
    can: (e) => e.can().toggleCodeBlock(),
    apply: (e, t) => e.chain().setTextSelection(rangeOf(t)).focus().toggleCodeBlock().run(),
  },
  // blockMath es atom (sin contenido, solo attrs.latex): no se transforma, se reemplaza el
  // nodo. El texto del bloque pasa a ser el LaTeX; bloque vacío → editor de ecuación.
  {
    label: "Ecuación",
    icon: <SigmaIcon />,
    can: () => true,
    apply: (e, t) => {
      const item = t.node.type.name === "listItem" || t.node.type.name === "taskItem"
      // Ítem: solo su primer párrafo (textContent del ítem incluye las sublistas).
      const latex = (item ? t.node.firstChild : t.node)?.textContent.trim() ?? ""
      const math = { type: NODE.blockMath, attrs: { latex } }
      if (!item) {
        e.chain()
          .focus()
          .insertContentAt({ from: t.pos, to: t.pos + t.node.nodeSize }, math)
          .run()
      } else {
        // blockMath no cabe en bulletList/taskList: reemplazar el ítem directo partía la lista
        // y dejaba un resto arriba. Primero lift (el ítem sale como párrafo), luego se reemplaza.
        e.chain()
          .setTextSelection(t.pos + 2)
          .focus()
          .liftListItem(t.node.type.name)
          .command(({ tr }) => {
            const $p = tr.selection.$from
            tr.replaceWith($p.before(), $p.after(), e.schema.nodeFromJSON(math))
            return true
          })
          .run()
      }
      if (!latex) editEmptyMath(e.view)
    },
  },
]

// Selección de texto dentro del contenido del bloque: los comandos de conversión
// (toggleList incluido) operan sobre ella y transforman el bloque entero.
const rangeOf = (t: BlockTarget) => ({
  from: t.pos + 1,
  to: t.pos + t.node.nodeSize - 1,
})

// Duplicar = clone del nodo vía JSON + insert debajo (mismo build propio de la spec).
export function duplicate(editor: Editor) {
  return (t: { node: Node; pos: number }) => {
    const clone = Node.fromJSON(editor.state.schema, t.node.toJSON())
    editor.view.dispatch(editor.view.state.tr.insert(t.pos + t.node.nodeSize, clone))
  }
}

// Header del menú (estilo Notion): tipo del bloque. Nodo sin entrada → sin header.
const BLOCK_LABELS: Record<string, string> = {
  paragraph: "Párrafo",
  bulletList: "Lista",
  orderedList: "Lista numerada",
  taskList: "To-do",
  blockquote: "Cita",
  codeBlock: "Código",
  horizontalRule: "Divisor",
  table: "Tabla",
  image: "Imagen",
  [NODE.blockMath]: "Ecuación en bloque",
  [NODE.callout]: "Callout",
  [NODE.details]: "Desplegable",
}
const labelOf = (n: Node) =>
  n.type.name === "heading" ? `Heading ${n.attrs.level}` : BLOCK_LABELS[n.type.name]
// El ítem de lista no tiene nombre propio: toma el de su lista (Lista, Lista numerada, To-do).
export const blockLabel = (doc: Node, t: BlockTarget) =>
  labelOf(t.node) ?? labelOf(doc.resolve(t.pos).parent)

// Copiar como Markdown. Ítem suelto: se envuelve en su lista padre (con sus attrs) para que
// salga con su marcador (`- `, `1. `, `- [ ] `) — un listItem pelado no serializa.
async function copyMarkdown(editor: Editor, t: BlockTarget) {
  const parent = editor.state.doc.resolve(t.pos).parent
  const node = t.node.type.name.endsWith("Item")
    ? {
        type: parent.type.name,
        attrs: parent.attrs,
        content: [t.node.toJSON()],
      }
    : t.node.toJSON()
  await navigator.clipboard.writeText(docToMarkdown({ type: "doc", content: [node] }))
  toast.success("Bloque copiado")
}

// Items del menú de bloque, operando sobre el target t: el mismo menú para el asa de
// hover (fija su target al abrir). Los
// handlers capturan t en render y validan contra el doc vivo (un undo/edición externa
// puede borrar el bloque entre apertura y click).
const preview = (md: string) => {
  const t = md.replace(/\s+/g, " ")
  return t.length > 30 ? `${t.slice(0, 30)}…` : t
}
const AI_EDITABLE = new Set(["paragraph", "heading", "blockquote", "listItem", "taskItem"])

export function blockMenu(
  t: BlockTarget,
  editor: Editor,
  runAi: (positions: number[], skill: number) => void,
  openSettings: () => void,
  ask: (p: Picked) => void,
  sel: BlockTarget[] = [],
): ReactNode {
  const staleAny = (bs: BlockTarget[]) =>
    bs.some((b) => !b.node.eq(editor.state.doc.nodeAt(b.pos) ?? ({} as Node)))
  const stale = () => staleAny([t])
  const multi = sel.length > 1
  // El set del multi-select puede estar en cualquier orden; el diff y el tr van en orden de doc.
  const blocks = multi ? sel.toSorted((a, b) => a.pos - b.pos) : [t]
  // Habilidades se habilitan si hay algún bloque de texto; todo el rango viaja como markdown.
  const editable = blocks.filter((b) => AI_EDITABLE.has(b.node.type.name))
  // Misma resolución que corre la Habilidad (runEditSkill): modelo de Habilidades, si no el activo.
  const hasProvider = !!resolveSkillModel(parseAgentSettings(localStorage.getItem(PROVIDER_KEY)))
  const label = multi ? `${sel.length} bloques` : blockLabel(editor.state.doc, t)
  return (
    <>
      {label && <DropdownMenuLabel className="text-fg-secondary">{label}</DropdownMenuLabel>}
      <DropdownMenuSub>
        <DropdownMenuSubTrigger>
          <TypeIcon className={itemIcon} /> Convertir a
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent className="min-w-40">
          {CONVERTS.map((c) => (
            <DropdownMenuItem
              key={c.label}
              disabled={!c.can(editor)}
              onSelect={() => {
                if (stale()) return
                c.apply(editor, t)
              }}
            >
              <span className="[&>svg]:size-3.5">{c.icon}</span> {c.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuSubContent>
      </DropdownMenuSub>
      <DropdownMenuItem
        onSelect={() => {
          if (stale()) return
          duplicate(editor)(t)
        }}
      >
        <CopyIcon className={itemIcon} /> Duplicar
        <DropdownMenuShortcut>⌘D</DropdownMenuShortcut>
      </DropdownMenuItem>
      <DropdownMenuItem
        onSelect={() => {
          if (stale()) return
          void copyMarkdown(editor, t)
        }}
      >
        <ClipboardIcon className={itemIcon} /> Copiar
      </DropdownMenuItem>
      <DropdownMenuItem
        onSelect={() => {
          if (stale()) return
          editor.view.dispatch(editor.view.state.tr.delete(t.pos, t.pos + t.node.nodeSize))
        }}
      >
        <Trash2Icon className={itemIcon} /> Eliminar
        <DropdownMenuShortcut>Del</DropdownMenuShortcut>
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuSub>
        <DropdownMenuSubTrigger disabled={!editable.length}>
          <WandSparklesIcon className={itemIcon} /> Habilidades
          {!editable.length && (
            <span className="ml-auto mr-2 whitespace-nowrap text-xs text-muted-foreground">
              Solo texto
            </span>
          )}
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent className="min-w-48">
          {!hasProvider && (
            <DropdownMenuItem onSelect={openSettings}>
              <SettingsIcon className={itemIcon} /> Configurá un Proveedor
            </DropdownMenuItem>
          )}
          {hasProvider &&
            EDIT_SKILLS.map(({ label: skill, Icon }, i) => (
              <DropdownMenuItem
                key={skill}
                onSelect={() => {
                  if (staleAny(blocks)) return
                  runAi(
                    blocks.map((b) => b.pos),
                    i,
                  )
                }}
              >
                <Icon className={itemIcon} /> {skill}
              </DropdownMenuItem>
            ))}
        </DropdownMenuSubContent>
      </DropdownMenuSub>
      <DropdownMenuItem
        className="whitespace-nowrap"
        onSelect={() => {
          if (staleAny(blocks)) return
          // Un slice por bloque: un multi-select con huecos no arrastra los bloques no elegidos.
          const body = blocks
            .map((b) => sliceMd(editor.state, b.pos, b.pos + b.node.nodeSize).trim())
            .join("\n\n")
          ask({
            label: multi ? `${blocks.length} bloques` : `Bloque: «${preview(t.node.textContent)}»`,
            attachment: { kind: "text", tag: "bloque", attrs: {}, body },
          })
        }}
      >
        <SparklesIcon className={itemIcon} /> Preguntar a la IA
      </DropdownMenuItem>
    </>
  )
}
