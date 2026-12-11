import { act, renderHook } from "@testing-library/react"
import { LINGER, useHabitLinger } from "@/habits/use-habit-linger"
import { habit } from "@/test/harness"

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms))

function setup() {
  const h = habit({ kind: "good" })
  const hook = renderHook(({ met }) => useHabitLinger([{ h, state: { met } }]), {
    initialProps: { met: false },
  })
  hook.rerender({ met: true })
  return { id: h.id, ...hook }
}

test("deshacer durante la salida no muestra el aviso de hábito cumplido", () => {
  const { id, result, rerender } = setup()
  advance(LINGER)
  expect(result.current.leaving).toBe(id)

  rerender({ met: false })
  advance(200)
  expect(result.current.leaving).toBeNull()
  expect(result.current.lingering.has(id)).toBe(false)
  expect(result.current.arrived).toBeNull()
})

test("cerrar la pantalla cancela la animación pendiente", () => {
  const { unmount } = setup()
  advance(LINGER)
  expect(vi.getTimerCount()).toBe(1)

  unmount()
  expect(vi.getTimerCount()).toBe(0)
})

test("volver a recibir los datos no reinicia una animación en curso", () => {
  const { id, rerender, result } = setup()
  advance(1000)
  rerender({ met: true })
  advance(LINGER - 1000)
  expect(result.current.leaving).toBe(id)
  advance(200)
  expect(result.current.arrived).toBe(id)
  expect(result.current.lingering.has(id)).toBe(false)
  advance(2600)
  expect(result.current.arrived).toBeNull()
})
