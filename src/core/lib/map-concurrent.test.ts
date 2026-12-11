import { mapConcurrent } from "@/core/lib/map-concurrent"

test("limita las tareas simultáneas y devuelve resultados en el orden original", async () => {
  const started: string[] = []
  const release = new Map<string, () => void>()
  const result = mapConcurrent(["a", "b", "c"], 2, async (item) => {
    started.push(item)
    await new Promise<void>((resolve) => release.set(item, resolve))
    return item.toUpperCase()
  })
  expect(started).toEqual(["a", "b"])

  release.get("b")!()
  await vi.waitFor(() => expect(started).toEqual(["a", "b", "c"]))
  release.get("c")!()
  release.get("a")!()

  await expect(result).resolves.toEqual(["A", "B", "C"])
})

test("si falla una tarea, deja de tomar trabajo pendiente", async () => {
  const task = vi.fn().mockRejectedValue(new Error("falló"))
  await expect(mapConcurrent(["a", "b"], 1, task)).rejects.toThrow("falló")
  expect(task).toHaveBeenCalledTimes(1)
})
