// Error crudo del Proveedor → frase que dice qué hacer. El crudo sigue a un click ("Detalle"):
// el usuario necesita verlo tal cual (401, CORS, red). Heurística por regex: lo que no reconoce
// cae en el genérico.
export function describeError(raw: string): string {
  if (/401|authentication|invalid.*key|api[-_ ]?key/i.test(raw))
    return "La key del Proveedor no es válida. Revisala en Ajustes."
  if (/429|rate.?limit|quota|overloaded/i.test(raw))
    return "El Proveedor está limitando las llamadas. Esperá un momento y reintentá."
  if (/failed to fetch|econnrefused|network|cors/i.test(raw))
    return "No se pudo conectar con el Proveedor. ¿Está corriendo el servidor?"
  return "El Proveedor devolvió un error."
}
