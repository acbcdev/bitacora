// Like Promise.all(items.map(task)), but keeps at most `limit` tasks in flight.
export async function mapConcurrent<T, R>(
  items: readonly T[],
  limit: number,
  task: (item: T) => Promise<R>,
): Promise<R[]> {
  if (!Number.isSafeInteger(limit) || limit < 1) throw new RangeError("Invalid concurrency")
  const results: R[] = []
  let next = 0
  let stopped = false
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (!stopped && next < items.length) {
        const i = next++
        try {
          results[i] = await task(items[i])
        } catch (error) {
          stopped = true
          throw error
        }
      }
    }),
  )
  return results
}
