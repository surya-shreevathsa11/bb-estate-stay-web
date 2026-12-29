import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import Button from './Button'
import { useGuestChat } from '../hooks/useGuestChat'

const MAX_LENGTH = 2000

function formatTime(iso) {
  const date = new Date(iso)
  const isToday = date.toDateString() === new Date().toDateString()
  return date.toLocaleString('en-IN', {
    ...(isToday ? {} : { day: 'numeric', month: 'short' }),
    hour: 'numeric',
    minute: '2-digit',
  })
}

function ChatWidget() {
  const {
    messages,
    hasMore,
    loaded,
    signedIn,
    error,
    unavailable,
    load,
    loadOlder,
    send,
    markRead,
  } = useGuestChat()
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const fabRef = useRef(null)
  const panelRef = useRef(null)
  const inputRef = useRef(null)
  const listRef = useRef(null)
  const wasOpenRef = useRef(false)
  const distanceFromBottomRef = useRef(0)

  const firstId = messages[0]?._id
  const lastId = messages.at(-1)?._id
  const lastReplyId = messages.findLast((m) => m.senderModel === 'User')?._id
  const unread = messages.some((m) => m.senderModel === 'User' && !m.readAt)

  // Focus moves into the panel on open (and after sign-in), and back to the button on close.
  useEffect(() => {
    if (open) (inputRef.current ?? panelRef.current)?.focus()
    else if (wasOpenRef.current) fabRef.current?.focus()
    wasOpenRef.current = open
  }, [open, signedIn])

  useEffect(() => {
    if (!open) return undefined
    const onKeyDown = (event) => {
      // The sign-in modal sits on top of the panel; leave the chat open behind it.
      if (event.key === 'Escape' && !document.querySelector('.signin-modal')) setOpen(false)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open])

  useEffect(() => {
    if (open && signedIn) markRead()
  }, [open, signedIn, lastReplyId, markRead])

  // Older messages prepended: keep the guest's place in the list.
  useLayoutEffect(() => {
    const list = listRef.current
    if (list) list.scrollTop = list.scrollHeight - distanceFromBottomRef.current
  }, [firstId])

  // Declared after the effect above so the newest message wins on first load.
  useLayoutEffect(() => {
    const list = listRef.current
    if (list) list.scrollTop = list.scrollHeight
  }, [open, lastId])

  if (unavailable) return null

  if (!open) {
    return (
      <button
        ref={fabRef}
        type="button"
        className="chat-fab"
        onClick={() => setOpen(true)}
        aria-label={unread ? 'Message the villa, new reply' : 'Message the villa'}
      >
        <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="currentColor"
            d="M20 2H4a2 2 0 0 0-2 2v18l4-4h14a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2zm0 14H5.17L4 17.17V4h16v12zM7 9h2v2H7V9zm4 0h2v2h-2V9zm4 0h2v2h-2V9z"
          />
        </svg>
        {unread ? <span className="chat-fab-dot" aria-hidden="true" /> : null}
      </button>
    )
  }

  const handleSend = async (event) => {
    event.preventDefault()
    const body = draft.trim()
    if (!body || sending) return
    setSending(true)
    if (await send(body)) setDraft('')
    setSending(false)
    inputRef.current?.focus()
  }

  const handleLoadOlder = async () => {
    setLoadingOlder(true)
    await loadOlder(messages[0].createdAt)
    setLoadingOlder(false)
  }

  return (
    <section
      ref={panelRef}
      className="chat-panel"
      role="dialog"
      aria-labelledby="chat-panel-title"
      tabIndex={-1}
    >
      <header className="chat-panel-header">
        <h2 id="chat-panel-title">Message the villa</h2>
        <button
          type="button"
          className="chat-panel-close"
          onClick={() => setOpen(false)}
          aria-label="Close chat"
        >
          ×
        </button>
      </header>

      {!signedIn ? (
        <div className="chat-panel-signin">
          <p>Sign in to message the villa</p>
          <Button onClick={() => window.dispatchEvent(new Event('open-guest-signin'))}>
            Sign In
          </Button>
        </div>
      ) : (
        <>
          <div
            ref={listRef}
            className="chat-messages"
            role="log"
            aria-label="Messages"
            tabIndex={0}
            onScroll={(event) => {
              const { scrollHeight, scrollTop } = event.currentTarget
              distanceFromBottomRef.current = scrollHeight - scrollTop
            }}
          >
            {hasMore ? (
              <button
                type="button"
                className="chat-load-older"
                onClick={handleLoadOlder}
                disabled={loadingOlder}
              >
                {loadingOlder ? 'Loading…' : 'Load older'}
              </button>
            ) : null}
            {messages.length === 0 && !error ? (
              <p className="chat-empty">
                {loaded ? 'Ask us anything about your stay.' : 'Loading messages…'}
              </p>
            ) : null}
            {messages.map((m) => (
              <div
                key={m._id}
                className={`chat-message ${m.senderModel === 'GuestUser' ? 'chat-message--guest' : ''}`}
              >
                <span className="chat-sr-only">
                  {m.senderModel === 'GuestUser' ? 'You:' : 'Villa:'}
                </span>
                <p>{m.body}</p>
                <time dateTime={m.createdAt}>{formatTime(m.createdAt)}</time>
              </div>
            ))}
          </div>

          {error ? (
            <p className="chat-error" role="alert">
              {error}{' '}
              {!loaded ? (
                <button type="button" className="chat-load-older" onClick={load}>
                  Try again
                </button>
              ) : null}
            </p>
          ) : null}

          <form className="chat-form" onSubmit={handleSend}>
            <textarea
              ref={inputRef}
              rows={2}
              maxLength={MAX_LENGTH}
              placeholder="Write a message"
              aria-label="Your message"
              value={draft}
              readOnly={sending}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                // isComposing: Enter confirms an IME suggestion, it does not send.
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                  handleSend(event)
                }
              }}
            />
            <Button type="submit" disabled={sending || !draft.trim()}>
              Send
            </Button>
          </form>
        </>
      )}
    </section>
  )
}

export default ChatWidget
