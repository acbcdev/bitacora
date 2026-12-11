// For read-only data without IDs: changes to unrelated items don't change the key.
// Identical items are indistinguishable; number only their repeated occurrences.
export function keyedItems<T>(items: readonly T[], identity: (item: T) => string) {
  const seen = new Map<string, number>()
  return items.map((item) => {
    const id = identity(item)
    const count = (seen.get(id) ?? 0) + 1
    seen.set(id, count)
    return { item, key: JSON.stringify([id, count]) }
  })
}
