import { useEffect, useReducer, type RefObject } from "react"
import type { NotebookStatus } from "@/core/types/database"

type Sort = "recientes" | "nombre" | "rondas"
export type { Sort }

// El buscador dispara una query por cambio: sin debounce sería una RPC por tecla.
const SEARCH_DEBOUNCE = 300

type State = {
  q: string
  debouncedQ: string
  status: NotebookStatus | "todos"
  sort: Sort
  reverse: boolean
  page: number
  selected: number
}

type Action =
  | { type: "q"; q: string }
  | { type: "search" }
  | { type: "status"; status: State["status"] }
  | { type: "sort"; sort: Sort }
  | { type: "reverse" }
  | { type: "page"; page: number }
  | { type: "select"; update: (i: number) => number }

const INITIAL: State = {
  q: "",
  debouncedQ: "",
  status: "todos",
  sort: "recientes",
  reverse: false,
  page: 1,
  selected: 0,
}

// Cambiar filtro/orden/búsqueda vuelve a la página 1 y suelta la selección en la MISMA transición:
// la página vieja puede no existir en el resultado filtrado y la selección apuntaría a un
// notebook que ya no está. Navegar de página también suelta la selección (la fila i es otra).
function reducer(s: State, a: Action): State {
  switch (a.type) {
    case "q":
      return { ...s, q: a.q }
    case "search":
      return { ...s, debouncedQ: s.q, page: 1, selected: 0 }
    case "status":
      return { ...s, status: a.status, page: 1, selected: 0 }
    // Elegir otro criterio vuelve a su dirección natural; la flecha la invierte.
    case "sort":
      return { ...s, sort: a.sort, reverse: false, page: 1, selected: 0 }
    case "reverse":
      return { ...s, reverse: !s.reverse, page: 1, selected: 0 }
    case "page":
      return { ...s, page: a.page, selected: 0 }
    case "select":
      return { ...s, selected: a.update(s.selected) }
  }
}

// Estado de los controles de la database view (búsqueda debounced, estado, orden, página y
// selección de teclado).
export function useNotebookFilters(searchRef: RefObject<HTMLInputElement | null>) {
  const [s, dispatch] = useReducer(reducer, INITIAL)
  const { q, debouncedQ } = s

  // Búsqueda por debounce (tipeo sin Enter): único efecto legítimo, hay un timer externo.
  // Tras disparar queda en no-op (q === debouncedQ).
  useEffect(() => {
    if (q === debouncedQ) return
    const t = setTimeout(() => dispatch({ type: "search" }), SEARCH_DEBOUNCE)
    return () => clearTimeout(t)
  }, [q, debouncedQ])

  // Enter dispara la búsqueda sin esperar el debounce. Escape limpia y desenfoca.
  function onSearchKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") return dispatch({ type: "search" })
    if (e.key !== "Escape") return
    if (q) dispatch({ type: "q", q: "" })
    searchRef.current?.blur()
  }

  return {
    q,
    setQ: (v: string) => dispatch({ type: "q", q: v }),
    onSearchKey,
    status: s.status,
    changeStatus: (status: State["status"]) => dispatch({ type: "status", status }),
    sort: s.sort,
    changeSort: (sort: Sort) => dispatch({ type: "sort", sort }),
    reverse: s.reverse,
    toggleReverse: () => dispatch({ type: "reverse" }),
    page: s.page,
    goToPage: (page: number) => dispatch({ type: "page", page }),
    selected: s.selected,
    setSelected: (update: (i: number) => number) => dispatch({ type: "select", update }),
    debouncedQ,
  }
}
