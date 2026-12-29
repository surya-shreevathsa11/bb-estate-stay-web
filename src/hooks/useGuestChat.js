import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { io } from 'socket.io-client'
import {
  API_BASE_URL,
  clearGuestToken,
  getChat,
  getGuestToken,
  getOlderChatMessages,
  markChatRead,
  sendChatMessage,
} from '../services/api'
import { mergeLatestPage, mergeMessages } from '../utils/chat'

const EMPTY = { messages: [], hasMore: false, loaded: false }

function subscribeToToken(onChange) {
  window.addEventListener('guest-auth-changed', onChange)
  window.addEventListener('storage', onChange) // sign-in/out in another tab
  return () => {
    window.removeEventListener('guest-auth-changed', onChange)
    window.removeEventListener('storage', onChange)
  }
}

/** Guest chat state: REST loads and sends, one socket per token pushes new messages. */
export function useGuestChat() {
  const token = useSyncExternalStore(subscribeToToken, getGuestToken)
  const [chat, setChat] = useState(EMPTY)
  const [error, setError] = useState('')
  const [unavailable, setUnavailable] = useState(false)

  /** Runs a request; returns null if it failed or the guest changed meanwhile. */
  const run = useCallback(
    async (request) => {
      try {
        const data = await request()
        if (getGuestToken() !== token) return null
        setError('')
        return data
      } catch (err) {
        if (getGuestToken() !== token) return null
        if (err.status === 401) {
          clearGuestToken()
          window.dispatchEvent(new Event('guest-auth-changed'))
        } else if (err.status === 402) {
          setUnavailable(true)
        } else {
          setError(err.message)
        }
        return null
      }
    },
    [token],
  )

  const load = useCallback(async () => {
    const page = await run(() => getChat(token))
    if (page) setChat((prev) => ({ ...mergeLatestPage(prev, page), loaded: true }))
  }, [run, token])

  useEffect(() => {
    if (!token || unavailable) return undefined

    // Load over REST right away, so history shows even if the socket cannot connect.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the fetch
    void load()

    const socket = io(API_BASE_URL || window.location.origin, { auth: { token } })
    // Also fires on every reconnect: the socket never replays missed messages.
    socket.on('connect', load)
    socket.on('message:new', ({ message }) => {
      setChat((prev) => ({ ...prev, messages: mergeMessages(prev.messages, [message]) }))
    })
    socket.on('connect_error', (err) => {
      if (err.message === 'Invalid or expired token' && getGuestToken() === token) {
        clearGuestToken()
        window.dispatchEvent(new Event('guest-auth-changed'))
      }
    })

    return () => {
      socket.disconnect()
      setChat(EMPTY)
      setError('')
    }
  }, [token, unavailable, load])

  const loadOlder = useCallback(
    async (before) => {
      const page = await run(() => getOlderChatMessages(before, token))
      if (page) {
        setChat((prev) => ({
          ...prev,
          messages: mergeMessages(prev.messages, page.messages),
          hasMore: page.hasMore,
        }))
      }
    },
    [run, token],
  )

  const send = useCallback(
    async (body) => {
      const data = await run(() => sendChatMessage(body, token))
      if (!data) return false
      setChat((prev) => ({
        ...prev,
        messages: mergeMessages(prev.messages, [data.message]),
      }))
      return true
    },
    [run, token],
  )

  const markRead = useCallback(() => {
    const readAt = new Date().toISOString()
    setChat((prev) => ({
      ...prev,
      messages: prev.messages.map((m) =>
        m.senderModel === 'User' && !m.readAt ? { ...m, readAt } : m,
      ),
    }))
    // Background call: a failure only means the dot returns after a reload.
    markChatRead(token).catch(() => {})
  }, [token])

  return {
    ...chat,
    signedIn: Boolean(token),
    error,
    unavailable,
    load,
    loadOlder,
    send,
    markRead,
  }
}
