import { useEffect, useState } from 'react'
import { apiRequest } from '../api/client'

export default function CheckoutModal({
  open,
  onClose,
  token,
  user,
  onProfileUpdated,
  onOrderPlaced,
  onTrackOrder,
}) {
  const [stage, setStage] = useState('address')
  const [address, setAddress] = useState(user?.address || '')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [requiresAck, setRequiresAck] = useState(false)
  const [preview, setPreview] = useState(null)
  const [warning, setWarning] = useState('')
  const [confirmationId, setConfirmationId] = useState('')
  const [placedOrder, setPlacedOrder] = useState(null)

  useEffect(() => {
    if (open) {
      setStage('address')
      setAddress(user?.address || '')
      setError('')
      setRequiresAck(false)
      setPreview(null)
      setWarning('')
      setConfirmationId('')
      setPlacedOrder(null)
    }
  }, [open, user?.address])

  if (!open) return null

  async function requestPreview(ackOver2000 = false) {
    try {
      setLoading(true)
      setError('')
      const data = await apiRequest('/api/orders/preview', {
        method: 'POST',
        token,
        body: {
          acknowledge_over_2000: ackOver2000,
          acknowledged_total: ackOver2000 ? preview?.total : undefined,
        },
      })

      if (data.requires_extra_confirmation) {
        setRequiresAck(true)
        setPreview(data.order_preview || { total: data.total })
        setWarning(data.message)
        return
      }

      setRequiresAck(false)
      setPreview(data.order_preview)
      setWarning(data.over_budget_warning || '')
      setConfirmationId(data.confirmation_id)
      setStage('review')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  async function handleSaveAddressAndPreview(e) {
    e.preventDefault()
    if (address.trim().length < 5) {
      setError('Please enter a complete delivery address.')
      return
    }
    try {
      setLoading(true)
      setError('')
      const updated = await apiRequest('/api/auth/profile', {
        method: 'PATCH',
        token,
        body: { address: address.trim() },
      })
      onProfileUpdated?.(updated)
      await requestPreview(false)
    } catch (err) {
      setError(err.message)
      setLoading(false)
    }
  }

  async function handlePlaceOrder() {
    if (!confirmationId) {
      setError('Confirmation expired or missing. Please preview again.')
      return
    }
    try {
      setLoading(true)
      setError('')
      const result = await apiRequest('/api/orders/place', {
        method: 'POST',
        token,
        body: { confirmation_id: confirmationId },
      })
      setPlacedOrder(result)
      setStage('success')
      setConfirmationId('')
      onOrderPlaced?.(result)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="tg-modal-backdrop" onClick={onClose}>
      <div className="tg-modal" onClick={(e) => e.stopPropagation()}>
        <div className="tg-drawer-head">
          <div>
            <h2>
              {stage === 'address'
                ? 'Confirm Delivery Address'
                : stage === 'review'
                  ? 'Review Your Order'
                  : 'Order Placed!'}
            </h2>
            <p className="tg-muted">Confirmation-gated checkout</p>
          </div>
          <button type="button" className="tg-icon-close" onClick={onClose} aria-label="Close checkout">
            ✕
          </button>
        </div>

        <div className="tg-modal-body">
          {stage === 'address' && (
            <form onSubmit={handleSaveAddressAndPreview} className="tg-form">
              <div className="tg-field">
                <label>Delivery address ({user?.city}) *</label>
                <textarea
                  rows={3}
                  required
                  minLength={5}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="House/Flat number, street, landmark, city & PIN"
                />
              </div>

              {requiresAck && (
                <div className="tg-alert warning">
                  <p><strong>High-value order check:</strong> {warning}</p>
                  <button
                    type="button"
                    className="tg-btn tg-btn-primary"
                    disabled={loading}
                    onClick={() => requestPreview(true)}
                  >
                    I acknowledge ₹{preview?.total} — Continue
                  </button>
                </div>
              )}

              {error && <div className="tg-alert error">{error}</div>}

              {!requiresAck && (
                <button type="submit" className="tg-btn tg-btn-primary tg-btn-lg" disabled={loading}>
                  {loading ? 'Validating cart...' : 'Save address & Preview order →'}
                </button>
              )}
            </form>
          )}

          {stage === 'review' && preview && (
            <div className="tg-review-box">
              <div className="tg-review-meta">
                <strong>{preview.restaurant_name}</strong>
                {preview.eta_minutes && <span className="tg-eta-pill">~{preview.eta_minutes} mins</span>}
              </div>
              <p className="tg-muted">Delivering to: {preview.delivery_address}</p>

              <div className="tg-items-list">
                {preview.items.map((item) => (
                  <div key={item.dish_id} className="tg-item-line">
                    <span>
                      {item.dish_name} × {item.quantity}
                    </span>
                    <strong>₹{item.subtotal}</strong>
                  </div>
                ))}
                <div className="tg-item-line total">
                  <strong>Total to pay</strong>
                  <strong>₹{preview.total}</strong>
                </div>
              </div>

              {warning && <div className="tg-alert warning">{warning}</div>}
              {error && <div className="tg-alert error">{error}</div>}

              <p className="tg-small-note">
                🔒 Server issued a single-use confirmation token (expires in 5 minutes). Your order is placed only when you click below.
              </p>

              <button
                type="button"
                className="tg-btn tg-btn-primary tg-btn-lg"
                disabled={loading}
                onClick={handlePlaceOrder}
              >
                {loading ? 'Placing order...' : `Confirm & Place Order (₹${preview.total})`}
              </button>
            </div>
          )}

          {stage === 'success' && placedOrder && (
            <div className="tg-success-box">
              <div className="tg-success-emoji">🎉</div>
              <h3>Order #{placedOrder.order_id} confirmed!</h3>
              <p className="tg-muted">
                {placedOrder.restaurant_name} · ₹{placedOrder.total} ·{' '}
                {placedOrder.eta_minutes ? `ETA ~${placedOrder.eta_minutes} mins` : placedOrder.status}
              </p>
              <div className="tg-success-actions">
                <button
                  type="button"
                  className="tg-btn tg-btn-primary tg-btn-lg"
                  onClick={() => {
                    onClose()
                    onTrackOrder(placedOrder.order_id)
                  }}
                >
                  Track Live Order →
                </button>
                <button type="button" className="tg-btn tg-btn-ghost" onClick={onClose}>
                  Continue Browsing
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
