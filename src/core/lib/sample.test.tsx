import { renderHook } from "@testing-library/react"
import { readSample, useSaveSample } from "@/core/lib/sample"

beforeEach(() => localStorage.clear())

test("no escribe con ready=false", () => {
  const set = vi.spyOn(Storage.prototype, "setItem")
  renderHook(() => useSaveSample(false, { habits: 7 }))
  expect(set).not.toHaveBeenCalled()
  expect(readSample().habits).toBe(3)
  set.mockRestore()
})

test("escribe una vez por cambio de contenido, no por render", () => {
  const set = vi.spyOn(Storage.prototype, "setItem")
  const { rerender } = renderHook(({ n }) => useSaveSample(true, { habits: n }), {
    initialProps: { n: 5 },
  })
  expect(set).toHaveBeenCalledTimes(1)
  rerender({ n: 5 })
  rerender({ n: 5 })
  expect(set).toHaveBeenCalledTimes(1)
  rerender({ n: 6 })
  expect(set).toHaveBeenCalledTimes(2)
  expect(readSample().habits).toBe(6)
  set.mockRestore()
})

test("escribe cuando ready pasa a true", () => {
  const { rerender } = renderHook(({ ready }) => useSaveSample(ready, { notebooks: 2 }), {
    initialProps: { ready: false },
  })
  expect(readSample().notebooks).toBe(6)
  rerender({ ready: true })
  expect(readSample().notebooks).toBe(2)
})
