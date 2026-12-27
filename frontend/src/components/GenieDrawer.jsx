import { useEffect, useRef, useState } from 'react'
import { apiRequest, streamGenieChat } from '../api/client'

const QUICK_PROMPTS = [
  'Spicy veg under ₹300 in 30 mins',
  'Jain food without peanuts',
  'Kuch light dinner dikhao',
  'Show my cart',
  'Preview my order',
]

function ToolTrace({ tools }) {
  const [expanded, setExpanded] = useState(false)
  if (!tools || tools.length === 0) return null

  return (
    <div className="tg-tool-trace">
      <button type="button" className="tg-trace-toggle" onClick={() => setExpanded((v) => !v)}>
        <span>🛠️ {tools.length} tool call{tools.length === 1 ? '' : 's'}</span>
        <span>{expanded ? 'Hide' : 'Inspect'}</span>
      </button>
      {expanded && (
        <div className="tg-trace-list">
          {tools.map((t, i) => (
            <div key={i} className={`tg-trace-item ${t.is_error ? 'err' : ''}`}>
              <div className="tg-trace-name">
                <strong>{t.tool}</strong>
                {t.is_error && <span className="tg-mini-tag closed">error</span>}
              </div>
              {t.arguments && Object.keys(t.arguments).length > 0 && (
                <pre>{JSON.stringify(t.arguments, null, 2)}</pre>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export default function GenieDrawer({
  open,
  onClose,
  token,
  user,
  onOpenAuth,
  onCartUpdated,
}) {
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      text: "Hey! 👋 I'm Twiggy Genie. Tell me what you're craving (English or Hinglish) and I'll find safe options, build your cart, and preview your order before placing it.",
      tool_activity: [],
    },
  ])
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [liveStatus, setLiveStatus] = useState('')
  const [liveTools, setLiveTools] = useState([])
  const [voiceOn, setVoiceOn] = useState(false)
  const [listening, setListening] = useState(false)
  const scrollRef = useRef(null)

  useEffect(() => {
    if (!open || !token) return
    let cancelled = false
    async function loadHistory() {
      try {
        const data = await apiRequest('/api/agent/history', { token })
        if (cancelled) return
        if (data.messages?.length > 0) {
          setMessages(data.messages)
        }
      } catch {
        // Keep welcome message silently if history fails
      }
    }
    loadHistory()
    return () => {
      cancelled = true
    }
  }, [open, token])

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [messages, liveTools, liveStatus, sending])

  function speakText(text) {
    if (!voiceOn || typeof window === 'undefined' || !window.speechSynthesis) return
    try {
      window.speechSynthesis.cancel()
      const utterance = new SpeechSynthesisUtterance(text.replace(/[^\w\s₹.,!?'-]/g, ''))
      utterance.lang = 'en-IN'
      window.speechSynthesis.speak(utterance)
    } catch {
      // Ignore speech errors
    }
  }

  function startVoiceInput() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechRecognition) {
      alert('Voice input is not supported in this browser. Try Chrome or Edge.')
      return
    }
    const recognition = new SpeechRecognition()
    recognition.lang = 'en-IN'
    recognition.interimResults = false
    recognition.onstart = () => setListening(true)
    recognition.onend = () => setListening(false)
    recognition.onerror = () => setListening(false)
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || ''
      if (transcript) setInput(transcript)
    }
    recognition.start()
  }

  async function handleClearHistory() {
    if (!token) return
    try {
      await apiRequest('/api/agent/history', { method: 'DELETE', token })
    } catch {
      // ignore
    }
    setMessages([
      {
        role: 'assistant',
        text: 'Fresh start! What are you in the mood for today?',
        tool_activity: [],
      },
    ])
  }

  async function handleSend(textOverride) {
    const text = (textOverride ?? input).trim()
    if (!text || sending) return

    if (!token) {
      onClose()
      onOpenAuth('login')
      return
    }

    const historyForApi = messages
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .slice(-10)
      .map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        content: m.text,
      }))

    setMessages((prev) => [...prev, { role: 'user', text }])
    setInput('')
    setSending(true)
    setLiveStatus('Thinking...')
    setLiveTools([])

    let completed = false

    try {
      await streamGenieChat({
        token,
        message: text,
        history: historyForApi,
        onEvent: (eventName, payload) => {
          if (eventName === 'status') {
            setLiveStatus(payload.message || 'Working...')
          } else if (eventName === 'tool_call') {
            setLiveStatus(`Running ${payload.tool}...`)
            setLiveTools((prev) => [...prev, { tool: payload.tool, arguments: payload.arguments }])
          } else if (eventName === 'tool_result') {
            setLiveTools((prev) =>
              prev.map((item, idx) =>
                idx === prev.length - 1 ? { ...item, is_error: payload.is_error } : item
              )
            )
          } else if (eventName === 'done') {
            completed = true
            const replyText = payload.reply || 'Done!'
            setMessages((prev) => [
              ...prev,
              {
                role: 'assistant',
                text: replyText,
                tool_activity: payload.tool_activity || [],
                latency_ms: payload.latency_ms,
              },
            ])
            if (payload.cart) onCartUpdated?.(payload.cart)
            speakText(replyText)
          } else if (eventName === 'error') {
            completed = true
            setMessages((prev) => [
              ...prev,
              {
                role: 'assistant',
                text: `Sorry, I ran into an issue: ${payload.detail || 'Unknown error'}`,
                tool_activity: [],
              },
            ])
          }
        },
      })

      if (!completed) {
        setMessages((prev) => [
          ...prev,
          { role: 'assistant', text: 'Connection ended before Genie finished replying. Please try again.' },
        ])
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: `Couldn't reach Genie: ${err.message}` },
      ])
    } finally {
      setSending(false)
      setLiveStatus('')
      setLiveTools([])
    }
  }

  if (!open) return null

  return (
    <div className="tg-drawer-backdrop" onClick={onClose}>
      <aside className="tg-genie-drawer" onClick={(e) => e.stopPropagation()}>
        <div className="tg-genie-head">
          <div className="tg-genie-brand">
            <div className="tg-genie-orb">✨</div>
            <div>
              <h2>Twiggy Genie</h2>
              <p>
                {user
                  ? `${user.city} · ${user.diet}${user.allergens?.length ? ` · no ${user.allergens.join(', ')}` : ''}`
                  : 'MCP-powered food assistant'}
              </p>
            </div>
          </div>
          <div className="tg-genie-head-actions">
            <button
              type="button"
              className={`tg-mini-icon ${voiceOn ? 'active' : ''}`}
              title="Toggle voice replies"
              onClick={() => setVoiceOn((v) => !v)}
            >
              {voiceOn ? '🔊' : '🔇'}
            </button>
            {user && (
              <button
                type="button"
                className="tg-mini-icon"
                title="Clear conversation"
                onClick={handleClearHistory}
              >
                🗑️
              </button>
            )}
            <button type="button" className="tg-icon-close" onClick={onClose} aria-label="Close Genie">
              ✕
            </button>
          </div>
        </div>

        <div className="tg-genie-messages" ref={scrollRef}>
          {!user && (
            <div className="tg-alert info">
              Sign in so Genie can enforce your diet, allergens, and save your cart.{' '}
              <button
                type="button"
                className="tg-inline-link"
                onClick={() => {
                  onClose()
                  onOpenAuth('login')
                }}
              >
                Log in now →
              </button>
            </div>
          )}

          {messages.map((msg, idx) => (
            <div key={idx} className={`tg-msg ${msg.role}`}>
              <div className="tg-msg-bubble">
                <p>{msg.text}</p>
                {msg.tool_activity?.length > 0 && <ToolTrace tools={msg.tool_activity} />}
                {msg.latency_ms != null && (
                  <small className="tg-latency">{(msg.latency_ms / 1000).toFixed(1)}s</small>
                )}
              </div>
            </div>
          ))}

          {sending && (
            <div className="tg-msg assistant">
              <div className="tg-msg-bubble thinking">
                <p className="tg-thinking-line">
                  <span className="tg-dot-pulse" /> {liveStatus || 'Thinking...'}
                </p>
                {liveTools.length > 0 && (
                  <div className="tg-live-pills">
                    {liveTools.map((t, i) => (
                      <span key={i} className="tg-live-pill">
                        ⚙️ {t.tool}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="tg-quick-prompts">
          {QUICK_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              disabled={sending}
              onClick={() => handleSend(prompt)}
            >
              {prompt}
            </button>
          ))}
        </div>

        <form
          className="tg-genie-input"
          onSubmit={(e) => {
            e.preventDefault()
            handleSend()
          }}
        >
          <button
            type="button"
            className={`tg-mic-btn ${listening ? 'listening' : ''}`}
            onClick={startVoiceInput}
            title="Voice input"
          >
            🎤
          </button>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask in English or Hinglish..."
            disabled={sending}
          />
          <button type="submit" className="tg-send-btn" disabled={sending || !input.trim()}>
            ↑
          </button>
        </form>
      </aside>
    </div>
  )
}
