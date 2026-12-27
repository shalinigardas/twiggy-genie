import { useEffect, useState } from 'react'
import { apiRequest } from '../api/client'

const LIFECYCLE = [
  { key: 'PLACED', label: 'Placed', icon: '📝' },
  { key: 'ACCEPTED', label: 'Accepted', icon: '✅' },
  { key: 'PREPARING', label: 'Preparing', icon: '🍳' },
  { key: 'OUT_FOR_DELIVERY', label: 'On the way', icon: '🛵' },
  { key: 'DELIVERED', label: 'Delivered', icon: '🎉' },
]

export default function OrderTrackingPage({ orderId, token, onBack, onOrderUpdated }) {
  const [order, setOrder] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!orderId || !token) return
    let cancelled = false

    async function load() {
      try {
        setLoading(true)
        setError('')
        const data = await apiRequest(`/api/orders/${orderId}`, { token })
        if (!cancelled) setOrder(data)
      } catch (err) {
        if (!cancelled) setError(err.message)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()

    // Live SSE tracking updates (G3).
    const es = new EventSource(`/api/orders/${orderId}/events?token=${encodeURIComponent(token)}`)
    es.onmessage = (event) => {
      try {
        const updated = JSON.parse(event.data)
        if (!cancelled) {
          setOrder(updated)
          onOrderUpdated?.()
        }
      } catch {
        // Ignore parse issues
      }
    }
    es.onerror = () => {
      es.close()
    }

    return () => {
      cancelled = true
      es.close()
    }
  }, [orderId, token])

  async function handleCancel() {
    if (!order) return
    try {
      setBusy(true)
      setError('')
      const updated = await apiRequest(`/api/orders/${order.order_id}/cancel`, {
        method: 'POST',
        token,
      })
      setOrder(updated)
      onOrderUpdated?.()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function handleAdvance() {
    if (!order) return
    try {
      setBusy(true)
      setError('')
      const updated = await apiRequest(`/api/orders/${order.order_id}/advance`, {
        method: 'POST',
        token,
      })
      setOrder(updated)
      onOrderUpdated?.()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const currentIdx = order ? LIFECYCLE.findIndex((s) => s.key === order.status) : -1
  const canCancel = order && ['PLACED', 'ACCEPTED'].includes(order.status)
  const canAdvance = order && currentIdx >= 0 && currentIdx < LIFECYCLE.length - 1

  return (
    <section className="tg-tracking-page">
      <button type="button" className="tg-back-link" onClick={onBack}>
        ← Back to orders
      </button>

      {loading && <div className="tg-loading-block">Loading order tracking...</div>}
      {error && <div className="tg-alert error">{error}</div>}

      {!loading && order && (
        <div className="tg-card tg-tracking-card">
          <div className="tg-tracking-head">
            <div>
              <span className="tg-auth-eyebrow">LIVE ORDER TRACKING</span>
              <h1>Order #{order.order_id}</h1>
              <p className="tg-muted">
                {order.restaurant_name} · Delivering to {order.delivery_address}
              </p>
            </div>
            <div className="tg-tracking-badges">
              {order.eta_minutes && order.status !== 'DELIVERED' && order.status !== 'CANCELLED' && (
                <span className="tg-eta-pill lg">~{order.eta_minutes} mins ETA</span>
              )}
              <span className={`tg-status-pill lg ${order.status === 'CANCELLED' ? 'cancelled' : order.status === 'DELIVERED' ? 'done' : ''}`}>
                {order.status.replaceAll('_', ' ')}
              </span>
            </div>
          </div>

          {order.status !== 'CANCELLED' ? (
            <div className="tg-stepper">
              {LIFECYCLE.map((step, index) => {
                const done = index <= currentIdx
                const current = index === currentIdx
                return (
                  <div key={step.key} className={`tg-step ${done ? 'done' : ''} ${current ? 'current' : ''}`}>
                    <div className="tg-step-circle">{step.icon}</div>
                    <span>{step.label}</span>
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="tg-alert error">
              This order has been cancelled.
            </div>
          )}

          <div className="tg-tracking-grid">
            <div>
              <h3>Ordered Items</h3>
              <div className="tg-items-list">
                {(order.items || []).map((item, i) => (
                  <div key={`${item.dish_id}-${i}`} className="tg-item-line">
                    <span>
                      {item.dish_name} × {item.quantity}
                    </span>
                    <strong>₹{item.subtotal ?? item.unit_price * item.quantity}</strong>
                  </div>
                ))}
                <div className="tg-item-line total">
                  <strong>Total Paid</strong>
                  <strong>₹{order.total}</strong>
                </div>
              </div>
            </div>

            <div>
              <h3>Status History</h3>
              <ul className="tg-history-list">
                {(order.status_history || []).map((entry, idx) => (
                  <li key={idx}>
                    <strong>{entry.status.replaceAll('_', ' ')}</strong>
                    {entry.note && <span> — {entry.note}</span>}
                    {entry.timestamp && (
                      <small>{new Date(entry.timestamp).toLocaleString()}</small>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="tg-tracking-actions">
            {canAdvance && (
              <button
                type="button"
                className="tg-btn tg-btn-ghost"
                disabled={busy}
                onClick={handleAdvance}
              >
                Advance status (Demo)
              </button>
            )}
            {canCancel && (
              <button
                type="button"
                className="tg-btn tg-btn-danger"
                disabled={busy}
                onClick={handleCancel}
              >
                Cancel order
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
