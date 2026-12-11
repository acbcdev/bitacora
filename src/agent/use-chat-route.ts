import { useLocation, useMatch, useNavigate } from "react-router-dom"
import { useAgentUi } from "@/agent/agent-ui"

// Abrir desde otra pantalla guarda una entrada de regreso. Cambiar de hilo en la vista
// expandida no agrega otro paso entre esa pantalla y el chat actual.
const FROM_APP = { chatFromApp: true }

export function useChatNavigation() {
  const route = useMatch("/chat/:id")
  const { state } = useLocation()
  const navigate = useNavigate()
  const linkOptions = { replace: !!route, state: route ? state : FROM_APP }
  const showChat = (id: string) => navigate(`/chat/${id}`, linkOptions)
  const { setOpen } = useAgentUi()
  const back = ({ reopen }: { reopen: boolean }) => {
    setOpen(reopen)
    if (state?.chatFromApp === true) navigate(-1)
    else navigate("/", { replace: true })
  }
  return { route, navigate, state, linkOptions, showChat, back }
}
