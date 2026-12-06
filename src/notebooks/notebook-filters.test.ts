import { act, renderHook } from "@testing-library/react"
import { useNotebookFilters } from "@/notebooks/notebook-filters"

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

const setup = () => renderHook(() => useNotebookFilters({ current: null }))

test("tipear busca tras 300ms y vuelve a la página 1", () => {
  const { result } = setup()
  act(() => result.current.goToPage(3))
  act(() => result.current.setQ("ab"))
  expect(result.current.debouncedQ).toBe("")
  act(() => vi.advanceTimersByTime(300))
  expect(result.current.debouncedQ).toBe("ab")
  expect(result.current.page).toBe(1)
})

test("Enter busca sin esperar el debounce", () => {
  const { result } = setup()
  act(() => result.current.setQ("ab"))
  act(() => result.current.onSearchKey({ key: "Enter" } as React.KeyboardEvent<HTMLInputElement>))
  expect(result.current.debouncedQ).toBe("ab")
})

test("tipear y volver al mismo texto no resetea página ni selección", () => {
  const { result } = setup()
  act(() => result.current.setQ("ab"))
  act(() => vi.advanceTimersByTime(300))
  act(() => result.current.goToPage(3))
  act(() => result.current.setSelected(() => 2))

  act(() => result.current.setQ("abc"))
  act(() => result.current.setQ("ab"))
  act(() => vi.advanceTimersByTime(300))

  expect(result.current.page).toBe(3)
  expect(result.current.selected).toBe(2)
})
