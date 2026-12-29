/** Merge message lists: unique by _id, oldest first. A local readAt survives a stale server copy. */
export function mergeMessages(current, incoming) {
  const byId = new Map(current.map((m) => [m._id, m]))
  for (const m of incoming) {
    byId.set(m._id, { ...m, readAt: m.readAt ?? byId.get(m._id)?.readAt ?? null })
  }
  return [...byId.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}

/**
 * Merge a refetched latest page into what is on screen.
 * If more than one page arrived while offline, keeping the old messages would
 * leave a silent gap, so they are dropped and "Load older" fetches them again.
 */
export function mergeLatestPage(state, page) {
  const first = page.messages[0]
  const newest = page.messages.at(-1)?.createdAt ?? ''
  const contiguous = !page.hasMore || state.messages.some((m) => m._id === first._id)
  const kept = contiguous
    ? state.messages
    : state.messages.filter((m) => m.createdAt > newest)
  const messages = mergeMessages(kept, page.messages)
  return {
    messages,
    hasMore: messages[0]?._id === first?._id ? page.hasMore : state.hasMore,
  }
}
