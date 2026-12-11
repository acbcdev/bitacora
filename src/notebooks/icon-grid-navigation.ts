// Flechas sobre la grilla agrupada. Izq/der recorren la lista plana; arriba/abajo saltan una
// fila respetando la columna, y al cruzar de grupo caen en la misma columna del grupo vecino
// (o en su último ítem si esa fila es corta) — con índice plano ± cols se desalinearía, porque
// cada grupo arranca fila nueva.
export function step(sizes: number[], i: number, key: string, cols: number) {
  const total = sizes.reduce((a, b) => a + b, 0)
  if (key === "ArrowLeft") return Math.max(i - 1, 0)
  if (key === "ArrowRight") return Math.min(i + 1, total - 1)
  let g = 0
  let start = 0
  while (i >= start + sizes[g]) start += sizes[g++]
  const j = i - start
  const col = j % cols
  if (key === "ArrowDown") {
    if (j + cols < sizes[g]) return i + cols
    // Fila corta debajo dentro del mismo grupo: su último ítem.
    if (Math.floor(j / cols) < Math.floor((sizes[g] - 1) / cols)) return start + sizes[g] - 1
    if (g + 1 < sizes.length) return start + sizes[g] + Math.min(col, sizes[g + 1] - 1)
    return i
  }
  if (key === "ArrowUp") {
    if (j >= cols) return i - cols
    if (g === 0) return i
    const prev = sizes[g - 1]
    const lastRow = Math.floor((prev - 1) / cols) * cols
    return start - prev + Math.min(lastRow + col, prev - 1)
  }
  return i
}
