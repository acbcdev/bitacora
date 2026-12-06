import { fireEvent, screen, waitFor } from "@testing-library/react"
import { App } from "@/app"
import { renderApp } from "@/test/harness"

// El shell escribe la barra de estado del navegador: jsdom no trae el <meta> de index.html.
beforeAll(() => {
  const meta = document.createElement("meta")
  meta.name = "theme-color"
  document.head.append(meta)
})

// Bug: el shell y Ajustes leían "bita-sb" por separado; cambiarlo en Ajustes no movía el sidebar
// hasta recargar.
test("Ajustes → Sidebar al abrir: Colapsado colapsa el sidebar del shell al instante", async () => {
  renderApp(<App />)
  const sidebar = () => document.querySelector('[data-slot="sidebar"]')
  await waitFor(() => expect(sidebar()).toHaveAttribute("data-state", "expanded"))

  fireEvent.keyDown(document.body, { key: ",", code: "Comma", metaKey: true, ctrlKey: true })
  // Ajustes carga lazy: bajo la suite completa el import supera el timeout default de 1s.
  fireEvent.click(await screen.findByRole("radio", { name: "Colapsado" }, { timeout: 5000 }))

  await waitFor(() => expect(sidebar()).toHaveAttribute("data-state", "collapsed"))
})
