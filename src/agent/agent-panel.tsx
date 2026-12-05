import { useEffect, useRef, useState } from "react"
import { useLocation, useMatch, useNavigate } from "react-router-dom"
import {
  Bot,
  Check,
  ChevronDown,
  Maximize2,
  Minimize2,
  ArrowUp,
  Square,
  Plus,
  Trash2,
  ChevronsRight,
  X,
} from "lucide-react"
import { toast } from "sonner"
import { useIsMobile } from "@/core/lib/hooks/use-mobile"
import { cn } from "@/core/lib/utils"
import type { ModelMessage } from "ai"
import { Button } from "@/core/ui/button"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/core/ui/alert-dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/core/ui/dropdown-menu"
import { Textarea } from "@/core/ui/textarea"
import { Kbd } from "@/core/ui/kbd"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/core/ui/tooltip"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/core/ui/empty"
import { useSnapshot } from "@/core/lib/snapshot"
import { chatTitle, relativeDay, type Chat } from "@/core/agent/chats"
import type { OpenContext } from "@/core/agent/prompt"
import type { AgentSettings, ProviderConfig } from "@/core/agent/provider"
import { SKILL_TAG } from "@/core/agent/attachments"
import { useAgentUi } from "@/agent/agent-ui"
import { SlashMenu, useSlash } from "@/agent/slash-menu"
import { useSkills } from "@/agent/use-skills"
import {
  AttachMenu,
  addPicked,
  takenKeys,
  toRef,
  usePickRef,
  type Picked,
} from "@/agent/attach-menu"
import { ChatMarkdown } from "@/agent/chat-markdown"
import { ErrorLine, describeError } from "@/agent/error-line"
import { UserMessage } from "@/agent/user-message"
import { MentionMenu, useMention } from "@/agent/mention-menu"
import { ToolBlock } from "@/agent/tool-block"
import { ReasoningBlock } from "@/agent/reasoning-block"
import { thinkingMs } from "@/core/agent/turn"
import { ProposalCard } from "@/agent/proposal-card"
import { useAgentChat } from "@/agent/use-agent-chat"
import { ApprovalPicker } from "@/agent/approval-picker"
import { ContextRing } from "@/agent/context-ring"
import { ModelPicker } from "@/agent/model-picker"
import { useAgentSettings } from "@/agent/use-provider"

// Qué tiene abierto el usuario, según la ruta: la nota (con notebook o suelta) o el notebook.
function useOpenContext(): OpenContext {
  const { dialogNote } = useAgentUi()
  const inNote = useMatch("/notebook/:id/:noteId")
  const inNotebook = useMatch("/notebook/:id")
  const standalone = useMatch("/note/:id")
  const noteId = inNote?.params.noteId ?? standalone?.params.id
  const notebookId = inNote?.params.id ?? inNotebook?.params.id
  const { data } = useSnapshot((s): OpenContext => {
    const note = noteId ? s.notes.find((n) => n.id === noteId) : undefined
    if (note) return { kind: "nota", id: note.id, title: note.title }
    const nb = notebookId ? s.notebooks.find((n) => n.id === notebookId) : undefined
    return nb ? { kind: "notebook", id: nb.id, title: nb.name } : null
  })
  return dialogNote ? { kind: "nota", ...dialogNote } : (data ?? null)
}

// Resultado de cada tool-call (viene en un mensaje `tool` aparte, por toolCallId).
export function toolResults(messages: ModelMessage[]) {
  const out = new Map<string, { text: string; isError: boolean }>()
  for (const m of messages)
    if (m.role === "tool")
      for (const p of m.content)
        if (p.type === "tool-result") {
          const o = p.output as { type?: string; value?: unknown }
          out.set(p.toolCallId, {
            text: typeof o.value === "string" ? o.value : JSON.stringify(o.value ?? o, null, 2),
            isError: o.type === "error-text" || o.type === "error-json",
          })
        }
  return out
}

const RECENT = 5

// Título del header = trigger del historial. Bloqueado con el Agente ocupado o una Propuesta
// pendiente (cambiar de chat la perdería).
function ChatsMenu({
  title,
  chats,
  activeId,
  disabled,
  onOpen,
  onRemove,
}: {
  title: string
  chats: Chat[]
  activeId: string
  disabled: boolean
  onOpen: (id: string) => void
  onRemove: (id: string) => void
}) {
  const [all, setAll] = useState(false)
  const shown = all ? chats : chats.slice(0, RECENT)
  return (
    <DropdownMenu onOpenChange={(o) => o || setAll(false)}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          aria-label="Chats"
          disabled={disabled}
          className="min-w-0 shrink px-4 text-sm font-medium"
        >
          <span className="truncate">{title}</span>
          <ChevronDown />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80 w-72">
        <DropdownMenuLabel>Chats</DropdownMenuLabel>
        {shown.length === 0 && <p className="mono-dim px-2 py-1.5">Todavía no hay chats</p>}
        {shown.map((c) => (
          <DropdownMenuItem key={c.id} className="gap-2" onSelect={() => onOpen(c.id)}>
            <span className="truncate">{chatTitle(c.messages)}</span>
            {c.id === activeId ? (
              <Check className="ml-auto size-4 shrink-0" />
            ) : (
              <span className="mono-dim ml-auto shrink-0">
                {relativeDay(c.updatedAt, Date.now())}
              </span>
            )}
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label="Borrar chat"
              className="shrink-0"
              onClick={(e) => {
                e.stopPropagation()
                onRemove(c.id)
              }}
            >
              <Trash2 />
            </Button>
          </DropdownMenuItem>
        ))}
        {!all && chats.length > RECENT && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={(e) => {
                e.preventDefault()
                setAll(true)
              }}
            >
              Ver todos
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

// El Skill de un mensaje de usuario: nombre, argumentos (lo que sigue a `/nombre` en el texto) y
// la instrucción expandida. null = mensaje sin Skill.
function invokedSkill(content: ModelMessage["content"]) {
  if (typeof content === "string") return null
  const [first, second] = content
  if (first?.type !== "text" || second?.type !== "text") return null
  const name = new RegExp(`^<${SKILL_TAG} nombre="([^"]*)">`).exec(second.text)?.[1]
  if (!name) return null
  return {
    name,
    args: first.text.replace(/^\/\S+\s*/, ""),
    instruction: second.text,
  }
}

function Thread({
  messages,
  busy,
  from = 0,
  to = messages.length,
}: {
  messages: ModelMessage[]
  busy: boolean
  from?: number
  to?: number
}) {
  const results = toolResults(messages)
  return messages.slice(from, to).map((m, k) => {
    const i = from + k
    if (m.role === "user") {
      const parts = Array.isArray(m.content) ? m.content : []
      // El Skill invocado va como segunda parte (`userMessage`): en la UI es un ToolBlock, no texto.
      const skill = invokedSkill(m.content)
      const attached = parts.length - 1 - (skill ? 1 : 0)
      return (
        <div key={i} className="flex flex-col gap-2">
          <UserMessage>
            {typeof m.content === "string"
              ? m.content
              : parts.map((p) => (p.type === "text" ? p.text : "")).slice(0, 1)}
          </UserMessage>
          {attached > 0 && <span className="mono-dim">adjuntos: {attached}</span>}
          {skill && (
            <ToolBlock
              name={`skill_${skill.name}`}
              input={{ argumentos: skill.args }}
              result={skill.instruction}
              busy={false}
            />
          )}
        </div>
      )
    }
    if (m.role !== "assistant" || typeof m.content === "string")
      return m.role === "assistant" ? (
        <ChatMarkdown key={i}>{m.content as string}</ChatMarkdown>
      ) : null
    return (
      <div key={i} className="flex flex-col gap-2">
        {m.content.map((part, j) =>
          part.type === "text" ? (
            <ChatMarkdown key={j}>{part.text}</ChatMarkdown>
          ) : part.type === "reasoning" ? (
            part.text ? (
              <ReasoningBlock key={j} ms={thinkingMs(part)}>
                {part.text}
              </ReasoningBlock>
            ) : null
          ) : part.type === "tool-call" ? (
            <ToolBlock
              key={j}
              name={part.toolName}
              input={part.input}
              result={results.get(part.toolCallId)?.text}
              isError={results.get(part.toolCallId)?.isError}
              busy={busy}
            />
          ) : null,
        )}
      </div>
    )
  })
}

function Chat({
  provider,
  modelId,
  settings,
}: {
  provider: ProviderConfig
  modelId: string
  settings: AgentSettings
}) {
  const {
    messages,
    chatId,
    chats,
    canSwitch,
    openChat,
    remove,
    busy,
    error,
    malformed,
    last,
    meter,
    proposal,
    send,
    retry,
    resume,
    retryable,
    stop,
    approve,
    discard,
    undoable,
    blocked,
    undo,
    reset,
    hasApplied,
    tool,
    live,
  } = useAgentChat(provider, modelId)
  // En la ruta `/chat/:id` la URL manda: cambiar de chat navega junto con el estado.
  const route = useMatch("/chat/:id")
  const routeId = route?.params.id
  const navigate = useNavigate()
  const { setOpen, dialogHost, dialogUi, setDialogUi } = useAgentUi()
  const fromApp = useLocation().key !== "default"
  // En el dialog "Abrir en grande" navegaría a /chat/:id y sacaría de la nota: ahí agranda la card.
  const expandLabel = dialogHost
    ? dialogUi.wide
      ? "Reducir"
      : "Ampliar"
    : route
      ? "Contraer"
      : "Abrir en grande"
  const back = (reopen: boolean) => {
    setOpen(reopen)
    if (fromApp) navigate(-1)
    else navigate("/", { replace: true })
  }
  // URL externa (link, atrás, id borrado): un id que no es el activo se abre si existe; si no,
  // al chat más reciente, o al activo (nuevo) si no hay.
  useEffect(() => {
    if (!routeId || routeId === chatId) return
    const target = chats.some((c) => c.id === routeId) ? routeId : (chats[0]?.id ?? chatId)
    if (target !== chatId && !canSwitch) navigate(`/chat/${chatId}`, { replace: true })
    else {
      if (target !== chatId) openChat(target)
      navigate(`/chat/${target}`, { replace: true })
    }
  }, [routeId, chatId, chats, canSwitch, openChat, navigate])
  // Acción que pierde el undo (nuevo chat / cambiar de chat) pendiente de confirmar.
  const [confirm, setConfirm] = useState<(() => void) | null>(null)
  const guard = (fn: () => void) => (hasApplied() ? setConfirm(() => fn) : fn())
  const caps = provider.models.find((m) => m.id === modelId)?.caps
  const isMobile = useIsMobile()
  const docked = !!useMatch("/notebook/:id/*") && !isMobile && !route
  // Mobile: el toast con Deshacer sobrevive al Drawer (el chat vive en AgentHost, no en el Drawer).
  const applied = proposal?.status === "applied"
  useEffect(() => {
    if (!isMobile || !applied) return
    toast("Cambios aplicados", {
      description: undoable.join(" · "),
      duration: 8000,
      action: { label: "Deshacer", onClick: () => void undo() },
    })
    // Solo al pasar a "applied": undoable/undo cambian después sin ser un cambio nuevo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [applied])
  const open = useOpenContext()
  const [chipOff, setChipOff] = useState(false)
  const [draft, setDraft] = useState("")
  const [picked, setPicked] = useState<Picked[]>([])
  const [caret, setCaret] = useState(0)
  const pickRef = usePickRef((p) => setPicked((l) => addPicked(l, p)))
  // Lo que ya es chip (adjunto o contexto abierto) no se ofrece de nuevo en `@` ni en `+`.
  const taken = [...takenKeys(picked), ...(open && !chipOff ? [`${open.kind}:${open.id}`] : [])]
  const mention = useMention(
    draft,
    caret,
    (a, b) => setDraft((d) => d.slice(0, a) + d.slice(b)),
    (o) => void pickRef(toRef(o), o.label || "(sin título)"),
    open,
    taken,
  )
  const skills = useSkills()
  const input = useRef<HTMLTextAreaElement>(null)
  // "Preguntar a la IA" desde el editor: se consume una vez y enfoca el input.
  const { pending, clearPending } = useAgentUi()
  useEffect(() => {
    if (!pending.length) return
    setPicked((l) => pending.reduce(addPicked, l))
    clearPending()
    input.current?.focus()
  }, [pending, clearPending])
  // Elegir un skill (menú o estado vacío) solo escribe `/nombre `: los argumentos van después.
  function fill(text: string) {
    setDraft(text)
    setCaret(text.length)
    input.current?.focus()
  }
  function newChat() {
    setDraft("")
    if (busy || messages.length === 0) return
    guard(() => {
      const id = crypto.randomUUID()
      reset(id)
      if (route) navigate(`/chat/${id}`)
    })
  }
  // Otro dialog de otra nota = chat limpio (no arrastra el hilo de la nota anterior). Reabrir la
  // misma nota conserva el hilo. Sin `guard`: cambiar de nota ya es salir del chat, sin confirmar.
  const dialogNoteId = useAgentUi().dialogNote?.id
  const lastDialogNote = useRef(dialogNoteId)
  useEffect(() => {
    if (!dialogNoteId) return
    if (lastDialogNote.current && lastDialogNote.current !== dialogNoteId && !busy) {
      setDraft("")
      reset(crypto.randomUUID())
    }
    lastDialogNote.current = dialogNoteId
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dialogNoteId])
  const slash = useSlash(draft, caret, skills, fill, newChat)
  const turn = useRef<HTMLDivElement>(null)
  // Último turno = último mensaje del usuario + lo que vino después (estilo ChatGPT).
  const lastUser = messages.findLastIndex((m) => m.role === "user")
  const column = route ? "mx-auto w-full max-w-3xl" : ""
  // El chip quitado vuelve cuando cambia lo abierto: es contexto por turno, no preferencia.
  const openId = open?.id
  const [chipFor, setChipFor] = useState(openId)
  if (chipFor !== openId) {
    setChipFor(openId)
    setChipOff(false)
  }
  // Al enviar (o abrir un chat) el turno sube arriba; la respuesta crece hacia abajo sin arrastrar
  // el scroll, como ChatGPT.
  useEffect(() => {
    turn.current?.scrollIntoView({ block: "start" })
  }, [lastUser, chatId])

  // ↑/↓ como en el shell: recorre lo que el usuario envió en este chat. `hist` es el cursor
  // (null = no navegando) y `stash` guarda el borrador para volver con ↓.
  const sent = messages.flatMap((m) =>
    m.role !== "user"
      ? []
      : [typeof m.content === "string" ? m.content : (m.content[0] as { text: string }).text],
  )
  const hist = useRef<number | null>(null)
  const stash = useRef("")
  function recall(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    const { value, selectionStart: a, selectionEnd: b } = e.currentTarget
    const up = e.key === "ArrowUp"
    if (e.shiftKey || a !== b || (hist.current === null && !up)) return false
    // Solo en la primera (↑) / última (↓) línea: en el medio de un texto multilínea mueve el cursor.
    if (up ? value.slice(0, a).includes("\n") : value.slice(a).includes("\n")) return false
    const i = up ? (hist.current ?? sent.length) - 1 : hist.current! + 1
    if (i < 0) return false
    if (hist.current === null) stash.current = value
    hist.current = i < sent.length ? i : null
    fill(i < sent.length ? sent[i] : stash.current)
    e.preventDefault()
    return true
  }

  function submit() {
    const text = draft.trim()
    if (!text || busy) return
    hist.current = null
    setDraft("")
    setPicked([])
    void send(
      text,
      chipOff ? null : open,
      picked.map((p) => p.attachment),
    )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Acoplado al notebook (desktop): PanelControls ocupa la esquina — el header le deja sitio
          (56px + 12) y la ✕ sobra (el trigger oculta el panel). Sin ícono de Bot al inicio. */}
      <header className={cn("flex h-12 shrink-0 items-center gap-1 px-3", docked && "pr-17")}>
        <ChatsMenu
          title={chatTitle(messages)}
          chats={chats}
          activeId={chatId}
          disabled={!canSwitch}
          onOpen={(id) =>
            guard(() => {
              openChat(id)
              if (route) navigate(`/chat/${id}`)
            })
          }
          onRemove={remove}
        />
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Nuevo chat"
              className="ml-auto shrink-0"
              disabled={busy || messages.length === 0}
              onClick={newChat}
            >
              <Plus />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Nuevo chat</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={expandLabel}
              className="shrink-0"
              onClick={() =>
                dialogHost
                  ? setDialogUi({ wide: !dialogUi.wide })
                  : route
                    ? back(true)
                    : navigate(`/chat/${chatId}`)
              }
            >
              {route || (dialogHost && dialogUi.wide) ? <Minimize2 /> : <Maximize2 />}
            </Button>
          </TooltipTrigger>
          <TooltipContent>{expandLabel}</TooltipContent>
        </Tooltip>
        {!docked && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={dialogHost ? "Minimizar" : "Cerrar"}
                className="shrink-0"
                onClick={() =>
                  dialogHost ? setDialogUi({ min: true }) : route ? back(false) : setOpen(false)
                }
              >
                {dialogHost ? (
                  <ChevronDown />
                ) : route ? (
                  <X />
                ) : (
                  <ChevronsRight className="size-5" />
                )}
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              {dialogHost ? (
                <>
                  Minimizar <Kbd>Esc</Kbd>
                </>
              ) : (
                <>
                  Cerrar <Kbd>⌘.</Kbd>
                </>
              )}
            </TooltipContent>
          </Tooltip>
        )}
      </header>
      <AlertDialog open={!!confirm} onOpenChange={(o) => o || setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Salir de este chat?</AlertDialogTitle>
            <AlertDialogDescription>
              Ya se aplicaron cambios en este chat. Si seguís, ya no vas a poder deshacerlos desde
              acá.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => confirm?.()}>Continuar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <div className={`flex min-h-0 flex-1 flex-col gap-3 px-4 py-3 ${column}`}>
          {messages.length === 0 && (
            <div className="flex flex-1 flex-col justify-end gap-2 pb-2">
              <h3 className="text-lg font-medium">¿En qué te ayudo?</h3>
              <p className="text-sm text-muted-foreground">
                Pedime que explore tus notebooks, notas y hábitos. Si quiero cambiar algo, te lo
                propongo y vos aprobás o descartás.
              </p>
              <div className="flex flex-col">
                {skills.slice(0, 4).map((s) => (
                  <Button
                    key={s.name}
                    variant="ghost"
                    onClick={() => fill(`/${s.name} `)}
                    className="h-auto justify-start gap-3 rounded-lg px-2 py-2 text-left text-sm font-normal"
                  >
                    <span className="truncate">{s.description || s.name}</span>
                    <span className="ml-auto shrink-0 font-mono text-xs text-muted-foreground">
                      /{s.name}
                    </span>
                  </Button>
                ))}
              </div>
            </div>
          )}
          <Thread messages={messages} busy={busy} to={Math.max(lastUser, 0)} />
          {/* min-h-full: el turno ocupa al menos el alto visible, así el mensaje enviado puede
              subir arriba con espacio libre debajo para la respuesta. */}
          <div
            ref={turn}
            className={cn(
              "flex shrink-0 scroll-mt-3 flex-col gap-3",
              messages.length > 0 && "min-h-full pb-16",
            )}
          >
            <Thread messages={messages} busy={busy} from={Math.max(lastUser, 0)} />
            {proposal && (
              <ProposalCard
                proposal={proposal.value}
                status={proposal.status}
                onApprove={(edited) => void approve(edited)}
                onDiscard={discard}
              />
            )}
            {undoable.length > 0 && !busy && (
              <div className="flex flex-col gap-2 rounded-xl border p-3 text-sm">
                <span className="mono-dim">Último cambio aplicado: {undoable.join(" · ")}</span>
                {blocked && (
                  <p role="alert" className="text-destructive">
                    Esto cambió desde que se aplicó: {blocked.join(", ")}
                  </p>
                )}
                <div className="flex gap-2">
                  {blocked ? (
                    <Button size="sm" variant="destructive" onClick={() => void undo(true)}>
                      Deshacer igual
                    </Button>
                  ) : (
                    <Button size="sm" variant="outline" onClick={() => void undo()}>
                      Deshacer
                    </Button>
                  )}
                </div>
              </div>
            )}
            {live.reasoning && <ReasoningBlock live>{live.reasoning}</ReasoningBlock>}
            {live.text && <ChatMarkdown>{live.text}</ChatMarkdown>}
            {busy && !live.reasoning && !live.text && (
              <span role="status" className="shimmer w-fit text-sm text-muted-foreground">
                {tool === "read" ? "Leyendo…" : tool ? "Preparando cambios…" : "Pensando…"}
              </span>
            )}
            {error && (
              <ErrorLine
                title={describeError(error)}
                detail={error}
                action={retryable && !busy ? "Reintentar" : undefined}
                onAction={() => void retry(chipOff ? null : open)}
              />
            )}
            {malformed !== null && (
              <ErrorLine
                title="El modelo no logró llamar bien a las tools."
                detail={malformed}
                action="Reintentar"
                onAction={() => void retry(chipOff ? null : open)}
              />
            )}
            {/* Los tokens viven en el anillo del composer; acá solo cómo terminó el turno. */}
            {last && !busy && (last.finish === "limit" || last.finish === "aborted") && (
              <ErrorLine
                info
                title={last.finish === "limit" ? "Llegué al límite de pasos." : "Detenido."}
                action="Continuar"
                onAction={() => void resume(chipOff ? null : open)}
              />
            )}
          </div>
        </div>
      </div>
      <div className="relative shrink-0 p-3">
        <div className={column}>
          {mention.open && <MentionMenu mention={mention} />}
          {slash.open && <SlashMenu slash={slash} />}
          {/* Una sola tarjeta: chips, texto y barra de acciones (modelo, aprobación, enviar). */}
          <div className="flex flex-col gap-1 rounded-xl bg-card p-3 ring-1 ring-border transition-shadow duration-150 focus-within:ring-2 focus-within:ring-ring/50">
            {/* Chips solo si hay (contexto abierto o adjuntos): sin chips no hay fila vacía arriba. */}
            {((open && !chipOff) || picked.length > 0) && (
              <div className="flex min-w-0 flex-wrap gap-1">
                {open && !chipOff && (
                  <span className="flex w-fit max-w-full items-center gap-1 rounded-pill bg-muted py-0.5 pr-1 pl-3 text-xs">
                    <span className="truncate">{open.title || "(sin título)"}</span>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Quitar contexto"
                      onClick={() => setChipOff(true)}
                    >
                      <X />
                    </Button>
                  </span>
                )}
                {picked.map((p, i) => (
                  <span
                    key={i}
                    className="flex w-fit max-w-full items-center gap-1 rounded-pill bg-muted py-0.5 pr-1 pl-3 text-xs"
                  >
                    <span className="truncate">{p.label}</span>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Quitar adjunto"
                      onClick={() => setPicked((l) => l.filter((_, j) => j !== i))}
                    >
                      <X />
                    </Button>
                  </span>
                ))}
              </div>
            )}
            <Textarea
              aria-label="Mensaje al Agente"
              ref={input}
              rows={1}
              value={draft}
              placeholder="Preguntale al Agente, @ contexto, / skills"
              onChange={(e) => {
                hist.current = null
                setDraft(e.target.value)
                setCaret(e.target.selectionStart)
              }}
              onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
              onKeyDown={(e) => {
                if (mention.onKeyDown(e) || slash.onKeyDown(e)) return
                if ((e.key === "ArrowUp" || e.key === "ArrowDown") && recall(e)) return
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  submit()
                }
              }}
              className="max-h-40 min-h-10 resize-none rounded-none border-0 bg-transparent px-2 py-2 shadow-none focus-visible:ring-0 dark:bg-transparent"
            />
            <div className="flex items-center gap-0.5 [&_button]:max-md:h-11">
              <div className="shrink-0 [&_button]:max-md:size-11">
                <AttachMenu
                  caps={caps}
                  open={open}
                  taken={taken}
                  onPick={(p) => setPicked((l) => addPicked(l, p))}
                />
              </div>
              {/* min-w-0 + truncate: en el sidebar angosto los pickers se recortan, nunca empujan Enviar. */}
              <div className="flex min-w-0 flex-1 items-center [&_button]:min-w-0 [&_button]:shrink [&>*]:min-w-0">
                <ModelPicker settings={settings} active={{ provider, modelId }} />
                <ApprovalPicker />
              </div>
              <ContextRing provider={provider} modelId={modelId} meter={meter} />
              {busy ? (
                <Button
                  size="icon-sm"
                  aria-label="Detener"
                  onClick={stop}
                  className="shrink-0 rounded-pill max-md:size-11"
                >
                  <Square />
                </Button>
              ) : (
                <Button
                  size="icon-sm"
                  aria-label="Enviar"
                  disabled={!draft.trim()}
                  onClick={submit}
                  className="shrink-0 rounded-pill max-md:size-11"
                >
                  <ArrowUp />
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

// Contenido del Agente (sidebar propio o pestaña del notebook). Es el chunk lazy: el AI SDK
// baja recién la primera vez que se abre.
export default function AgentPanel() {
  const { settings, active } = useAgentSettings()
  const { openSettings } = useAgentUi()
  if (!active)
    return (
      <Empty>
        <EmptyHeader>
          <Bot className="size-6 text-muted-foreground" />
          <EmptyTitle>Sin Proveedor</EmptyTitle>
          <EmptyDescription>
            Configurá un Proveedor (Anthropic, OpenRouter o uno compatible con OpenAI) para hablar
            con el Agente. Las keys viven solo en este navegador.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button onClick={openSettings}>Configurar Proveedor</Button>
        </EmptyContent>
      </Empty>
    )
  // key: cambiar de Proveedor/modelo arranca un hilo limpio.
  return (
    <Chat
      key={`${active.provider.id}:${active.modelId}`}
      provider={active.provider}
      modelId={active.modelId}
      settings={settings}
    />
  )
}
