import { fireEvent, screen, waitFor } from "@testing-library/react"
import { ReadGoalForm } from "@/review/read-goal-form"
import { habit, renderApp } from "@/test/harness"

const goal = habit({ id: "g1", name: "Leer notas", metric: "count", tracks: "reads", target: 3 })

test("con meta, se guarda sola ~800ms después de tipear", async () => {
  const { store } = renderApp(<ReadGoalForm />, { habits: [goal] })
  fireEvent.change(await screen.findByLabelText("Notas por día"), { target: { value: "5" } })
  expect((await store.snapshot()).habits[0].target).toBe(3)
  await waitFor(async () => expect((await store.snapshot()).habits[0].target).toBe(5), {
    timeout: 2000,
  })
})

test("sin meta, tipear no crea nada: queda el botón", async () => {
  const { store } = renderApp(<ReadGoalForm />)
  fireEvent.change(await screen.findByLabelText("Notas por día"), { target: { value: "5" } })
  await new Promise((r) => setTimeout(r, 1000))
  expect((await store.snapshot()).habits).toHaveLength(0)
  expect(screen.getByRole("button", { name: "Guardar" })).toBeInTheDocument()
})
