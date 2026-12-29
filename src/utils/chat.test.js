// Run: node --test src/utils/chat.test.js
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mergeLatestPage, mergeMessages } from './chat.js'

const msg = (n, readAt = null) => ({
  _id: String(n),
  createdAt: new Date(n * 1000).toISOString(),
  readAt,
})
const range = (from, to) =>
  Array.from({ length: to - from + 1 }, (_, i) => msg(from + i))
const ids = (list) => list.map((m) => Number(m._id))

test('dedupes, sorts and keeps local readAt', () => {
  const merged = mergeMessages([msg(1, 'seen'), msg(3)], [msg(2), msg(1), msg(3)])
  assert.deepEqual(ids(merged), [1, 2, 3])
  assert.equal(merged[0].readAt, 'seen')
})

test('overlapping refetch keeps older pages and their hasMore', () => {
  const next = mergeLatestPage(
    { messages: range(1, 40), hasMore: false },
    { messages: range(12, 41), hasMore: true },
  )
  assert.deepEqual(ids(next.messages), ids(range(1, 41)))
  assert.equal(next.hasMore, false)
})

test('a gap drops old messages but keeps newer pushes', () => {
  const next = mergeLatestPage(
    { messages: [...range(1, 5), msg(100)], hasMore: false },
    { messages: range(50, 79), hasMore: true },
  )
  assert.deepEqual(ids(next.messages), [...ids(range(50, 79)), 100])
  assert.equal(next.hasMore, true)
})

test('empty conversation', () => {
  assert.deepEqual(
    mergeLatestPage({ messages: [], hasMore: false }, { messages: [], hasMore: false }),
    { messages: [], hasMore: false },
  )
})
