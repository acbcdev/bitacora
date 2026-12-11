import { expect, test, type Page } from "@playwright/test"
import type { Editor, JSONContent } from "@tiptap/react"

async function openNote(page: Page, blocks: JSONContent[]) {
  await page.addInitScript((content) => {
    localStorage.setItem("bita-storage", "local")
    localStorage.setItem(
      "bita-local:notes",
      JSON.stringify([
        {
          id: "nota-prueba",
          notebook_id: null,
          title: "Nota de prueba",
          kind: "note",
          position: 0,
          content: { type: "doc", content },
        },
      ]),
    )
  }, blocks)
  await page.goto("/note/nota-prueba")
}

test.describe("Agente", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem("bita-storage", "local")
      localStorage.setItem(
        "agent.chats",
        JSON.stringify([
          {
            id: "guardado",
            createdAt: 0,
            updatedAt: 0,
            messages: [{ role: "user", content: "Primer mensaje guardado" }],
          },
          {
            id: "otro",
            createdAt: 0,
            updatedAt: 0,
            messages: [{ role: "user", content: "Otro mensaje guardado" }],
          },
        ]),
      )
      localStorage.setItem(
        "bita-agent-provider",
        JSON.stringify({
          providers: [
            {
              id: "local",
              kind: "openai-compatible",
              name: "Proveedor local",
              apiKey: "",
              models: [
                { id: "modelo-a", visible: true },
                { id: "modelo-b", visible: true },
              ],
            },
          ],
          active: { providerId: "local", modelId: "modelo-a" },
        }),
      )
    })
  })

  test("contraer un chat abierto por enlace vuelve a Inicio", async ({ page }) => {
    await page.goto("/chat/guardado")
    await expect(page.getByText("Primer mensaje guardado", { exact: true }).last()).toBeVisible()
    await page.getByRole("button", { name: "Contraer" }).click()
    await expect(page).toHaveURL(/\/$/)
    await expect(page.getByRole("button", { name: "Cerrar", exact: true })).toBeVisible()
  })

  test("contraer un chat abierto desde la app vuelve a la pantalla anterior", async ({ page }) => {
    await page.goto("/?origen=repaso")
    await page.getByRole("link", { name: "Primer mensaje guardado" }).click()
    await expect(page).toHaveURL(/\/chat\/guardado$/)
    await page.getByRole("button", { name: "Contraer" }).click()
    await expect(page).toHaveURL(/\/\?origen=repaso$/)
  })

  test("cambiar de chat en vista grande reemplaza la entrada y Atrás y Adelante conservan el hilo", async ({
    page,
  }) => {
    await page.goto("/?origen=repaso")
    await page.getByRole("link", { name: "Primer mensaje guardado" }).click()
    await expect(page).toHaveURL(/\/chat\/guardado$/)
    await page.getByRole("main").getByRole("button", { name: "Chats", exact: true }).click()
    await page.getByRole("menuitem", { name: /Otro mensaje guardado/ }).click()
    await expect(page).toHaveURL(/\/chat\/otro$/)

    await page.goBack()
    await expect(page).toHaveURL(/\/\?origen=repaso$/)
    await page.goForward()
    await expect(page).toHaveURL(/\/chat\/otro$/)
    await expect(
      page.locator("main").getByText("Otro mensaje guardado", { exact: true }).last(),
    ).toBeVisible()
  })

  test("un enlace inválido se normaliza y Nuevo chat conserva el nuevo hilo vacío", async ({
    page,
  }) => {
    await page.goto("/chat/ausente")
    await expect(page).toHaveURL(/\/chat\/guardado$/)
    await page.getByRole("button", { name: "Nuevo chat", exact: true }).click()
    await expect(page).toHaveURL(/\/chat\/[\da-f-]{36}$/)
    await expect(
      page.getByRole("main").getByRole("button", { name: "Chats", exact: true }),
    ).toHaveText("Nuevo chat")
  })

  test("al reabrir el menú queda resaltado el modelo que se eligió", async ({ page }) => {
    await page.goto("/chat/guardado")
    const menu = page.getByRole("button", { name: "Modelo", exact: true })
    await menu.click()
    await expect(page.getByRole("option", { name: /modelo-a/ })).toHaveAttribute(
      "aria-selected",
      "true",
    )
    await page.getByRole("option", { name: /modelo-b/ }).click()
    await expect(menu).toHaveText("modelo-b")
    await menu.click()
    await expect(page.getByRole("option", { name: /modelo-b/ })).toHaveAttribute(
      "aria-selected",
      "true",
    )
  })
})

test.describe("Barra móvil", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

  test("marca el borde al desplazar una nota y lo quita al volver arriba", async ({ page }) => {
    await openNote(
      page,
      Array.from({ length: 60 }, (_, i) => ({
        type: "paragraph",
        content: [{ type: "text", text: `Párrafo ${i + 1}` }],
      })),
    )
    await expect(page.getByText("Párrafo 60", { exact: true })).toBeAttached()
    const scroller = page.locator("main")
    const bar = scroller.locator("header").first()
    await expect(bar).toHaveClass(/\bborder-transparent\b/)
    await scroller.evaluate((main) => (main.scrollTop = 200))
    await expect(bar).toHaveClass(/\bborder-border\b/)
    await scroller.evaluate((main) => (main.scrollTop = 0))
    await expect(bar).toHaveClass(/\bborder-transparent\b/)
  })
})

test("el foco del Outline sigue en el mismo encabezado al insertar otro delante", async ({
  page,
}) => {
  await openNote(
    page,
    ["Uno", "Dos", "Tres"].map((text) => ({
      type: "heading",
      attrs: { level: 2 },
      content: [{ type: "text", text }],
    })),
  )
  const ticks = page.locator("[data-outline-tick]")
  const dos = ticks.and(page.getByRole("button", { name: "Dos", exact: true }))
  await dos.focus()
  await page.locator(".tiptap").evaluate((node) => {
    const { editor } = node as HTMLElement & { editor: Editor }
    editor.commands.insertContentAt(0, {
      type: "heading",
      attrs: { level: 2 },
      content: [{ type: "text", text: "Nuevo" }],
    })
  })
  await expect(ticks).toHaveCount(4)
  await expect(dos).toBeFocused()
})

test("al volver del login solo se aceptan rutas internas", async ({ page }) => {
  await openNote(page, [{ type: "paragraph", content: [{ type: "text", text: "Borrador" }] }])
  await page.goto(`/login?next=${encodeURIComponent("/note/nota-prueba?focus=1#borrador")}`)
  await expect(page).toHaveURL(/\/note\/nota-prueba\?focus=1#borrador$/)

  await page.goto(`/login?next=${encodeURIComponent("//example.invalid/")}`)
  await expect(page).toHaveURL("/")
})

test("el control de zoom de la imagen ampliada funciona con teclado", async ({ page }) => {
  const image = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><rect width="120" height="120" fill="red"/></svg>')}`
  await openNote(page, [{ type: "image", attrs: { src: image, alt: "Dibujo" } }])
  await page.getByRole("img", { name: "Dibujo" }).click()
  const lightbox = page.getByRole("dialog", { name: "Imagen ampliada" })
  await expect(lightbox.getByText("200%", { exact: true })).toBeVisible()
  await lightbox.getByRole("button", { name: "Ver al tamaño original" }).press("Enter")
  await expect(lightbox.getByText("100%", { exact: true })).toBeVisible()
  await lightbox.getByRole("button", { name: "Ajustar al encuadre" }).press("Space")
  await expect(lightbox.getByText("200%", { exact: true })).toBeVisible()
})

test("Tab encuentra el campo de contenido con su nombre accesible", async ({ page }) => {
  await openNote(page, [{ type: "paragraph", content: [{ type: "text", text: "Borrador" }] }])
  await page.getByRole("textbox", { name: "Título", exact: true }).press("Tab")
  await expect(page.getByRole("textbox", { name: "Contenido de la nota" })).toBeFocused()
})
