import { useEffect } from "react"
import { useLocation, useMatch, useNavigate } from "react-router-dom"
import { useAgentUi } from "@/agent/agent-ui"
import type { Chat } from "@/core/agent/chats"

// En la ruta `/chat/:id` la URL manda: cambiar de chat navega junto con el estado.
export function useChatRoute(
  chatId: string,
  chats: Chat[],
  canSwitch: boolean,
  openChat: (id: string) => void,
) {
  const route = useMatch("/chat/:id")
  const routeId = route?.params.id
  const navigate = useNavigate()
  const { setOpen } = useAgentUi()
  const fromApp = useLocation().key !== "default"
  const back = ({ reopen }: { reopen: boolean }) => {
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
  return { route, back, navigate }
}
