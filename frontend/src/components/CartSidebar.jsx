import DietBadge from './DietBadge'

export default function CartSidebar({
  open,
  onClose,
  cart,
  user,
  loading,
  error,
  actionId,
  onUpdateQuantity,
  onRemoveItem,
  onClearCart,
  onCheckout,
  onOpenAuth,
}) {
  if (!open) return null

  return (
    <div className="tg-drawer-backdrop" onClick={onClose}>
      <aside className="tg-cart-drawer" onClick={(e) => e.stopPropagation()}>
        <div className="tg-drawer-head">
          <div>
            <h2>Your Cart</h2>
            <p className="tg-muted">
              {cart.item_count} item{cart.item_count === 1 ? '' : 's'}
              {cart.restaurant_name ? ` · ${cart.restaurant_name}` : ''}
            </p>
          </div>
          <button type="button" className="tg-icon-close" onClick={onClose} aria-label="Close cart">
            ✕
          </button>
        </div>

        <div className="tg-drawer-body">
          {!user && (
            <div className="tg-empty-state">
              <div className="tg-empty-emoji">🛒</div>
              <h3>Sign in to start ordering</h3>
              <p>Your cart and safety checks are tied strictly to your account.</p>
              <button type="button" className="tg-btn tg-btn-primary" onClick={onOpenAuth}>
                Log in / Sign up
              </button>
            </div>
          )}

          {user && loading && <p className="tg-muted">Syncing cart...</p>}
          {error && <div className="tg-alert error">{error}</div>}

          {user && !loading && cart.items.length === 0 && (
            <div className="tg-empty-state">
              <div className="tg-empty-emoji">🍽️</div>
              <h3>Your cart is empty</h3>
              <p>Explore restaurants or ask Genie to build a safe meal for you.</p>
            </div>
          )}

          {user && cart.items.length > 0 && (
            <>
              <div className="tg-cart-rest-bar">
                <div>
                  <strong>{cart.restaurant_name}</strong>
                  {cart.estimated_eta_minutes != null && (
                    <span className="tg-muted"> · ~{cart.estimated_eta_minutes} mins</span>
                  )}
                </div>
                <button type="button" className="tg-text-danger" onClick={onClearCart}>
                  Clear
                </button>
              </div>

              <div className="tg-cart-items">
                {cart.items.map((item) => {
                  const busy = actionId === item.cart_item_id
                  return (
                    <div key={item.cart_item_id} className="tg-cart-item">
                      <div className="tg-cart-item-info">
                        <DietBadge vegType={item.veg_type} jainFriendly={item.jain_friendly} />
                        <div>
                          <strong>{item.dish_name}</strong>
                          <small>₹{item.unit_price} each</small>
                        </div>
                      </div>
                      <div className="tg-cart-item-right">
                        <div className="tg-qty-control sm">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onUpdateQuantity(item.cart_item_id, item.quantity - 1)}
                          >
                            −
                          </button>
                          <span>{item.quantity}</span>
                          <button
                            type="button"
                            disabled={busy || item.quantity >= 20}
                            onClick={() => onUpdateQuantity(item.cart_item_id, item.quantity + 1)}
                          >
                            +
                          </button>
                        </div>
                        <div className="tg-cart-subtotal">₹{item.subtotal}</div>
                        <button
                          type="button"
                          className="tg-remove-link"
                          disabled={busy}
                          onClick={() => onRemoveItem(item.cart_item_id)}
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>

              {cart.over_budget && (
                <div className="tg-alert warning">
                  ⚠️ Total ₹{cart.total} is above your saved budget of ₹{cart.user_budget}.
                </div>
              )}

              {cart.requires_extra_confirmation && (
                <div className="tg-alert info">
                  🔒 Orders above ₹2,000 require explicit extra acknowledgement before checkout.
                </div>
              )}
            </>
          )}
        </div>

        {user && cart.items.length > 0 && (
          <div className="tg-drawer-foot">
            <div className="tg-bill-line">
              <span>Item subtotal</span>
              <span>₹{cart.subtotal ?? cart.total}</span>
            </div>
            <div className="tg-bill-line">
              <span>Delivery fee</span>
              <span className="tg-free">FREE</span>
            </div>
            <div className="tg-bill-line">
              <span>Taxes & charges</span>
              <span>₹{cart.tax ?? 0}</span>
            </div>
            <div className="tg-bill-line total">
              <strong>To pay</strong>
              <strong>₹{cart.total}</strong>
            </div>

            <button
              type="button"
              className="tg-btn tg-btn-primary tg-btn-lg"
              onClick={onCheckout}
            >
              Preview & Checkout →
            </button>
          </div>
        )}
      </aside>
    </div>
  )
}
