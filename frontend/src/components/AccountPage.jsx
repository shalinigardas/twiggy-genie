import { useEffect, useState } from 'react'

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune']
const ALLERGEN_OPTIONS = ['peanut', 'tree_nut', 'dairy', 'gluten', 'soy', 'egg', 'shellfish']

export default function AccountPage({
  user,
  orders,
  ordersLoading,
  onSaveProfile,
  onLogout,
  onTrackOrder,
  onRefreshOrders,
  onBack,
  saving,
  message,
}) {
  const [name, setName] = useState(user?.name || '')
  const [city, setCity] = useState(user?.city || 'Bengaluru')
  const [address, setAddress] = useState(user?.address || '')
  const [diet, setDiet] = useState(user?.diet || 'veg')
  const [allergens, setAllergens] = useState(user?.allergens || [])
  const [budget, setBudget] = useState(String(user?.budget || 500))

  useEffect(() => {
    if (!user) return
    setName(user.name || '')
    setCity(user.city || 'Bengaluru')
    setAddress(user.address || '')
    setDiet(user.diet || 'veg')
    setAllergens(user.allergens || [])
    setBudget(String(user.budget || 500))
  }, [user])

  function toggleAllergen(tag) {
    setAllergens((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag]
    )
  }

  function handleSubmit(e) {
    e.preventDefault()
    onSaveProfile({
      name: name.trim(),
      city,
      address: address.trim() || null,
      diet,
      allergens,
      budget: Number(budget),
    })
  }

  const activeOrders = (orders || []).filter(
    (o) => !['DELIVERED', 'CANCELLED'].includes(o.status)
  )
  const pastOrders = (orders || []).filter((o) =>
    ['DELIVERED', 'CANCELLED'].includes(o.status)
  )

  return (
    <section className="tg-account-page">
      <div className="tg-page-head">
        <button type="button" className="tg-back-link" onClick={onBack}>
          ← Back to home
        </button>
        <div className="tg-account-banner">
          <div className="tg-account-avatar">
            {(user?.name || user?.email || 'U').charAt(0).toUpperCase()}
          </div>
          <div>
            <h1>{user?.name || 'Your Account'}</h1>
            <p>{user?.email}</p>
          </div>
          <button type="button" className="tg-btn tg-btn-danger" onClick={onLogout}>
            Log out
          </button>
        </div>
      </div>

      <div className="tg-account-grid">
        <div className="tg-card">
          <h2>Profile & Safety Preferences</h2>
          <p className="tg-muted">
            These rules are enforced strictly in the backend API and MCP server on every search, cart, and order action.
          </p>

          <form onSubmit={handleSubmit} className="tg-form">
            <div className="tg-field-row">
              <div className="tg-field">
                <label>Full name</label>
                <input required value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div className="tg-field">
                <label>City</label>
                <select value={city} onChange={(e) => setCity(e.target.value)}>
                  {CITIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="tg-field-row">
              <div className="tg-field">
                <label>Diet</label>
                <select value={diet} onChange={(e) => setDiet(e.target.value)}>
                  <option value="veg">Vegetarian</option>
                  <option value="jain">Jain</option>
                  <option value="eggetarian">Eggetarian</option>
                  <option value="nonveg">Non-Vegetarian</option>
                </select>
              </div>
              <div className="tg-field">
                <label>Default budget (₹)</label>
                <input
                  type="number"
                  min="1"
                  max="100000"
                  required
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                />
              </div>
            </div>

            <div className="tg-field">
              <label>Delivery address</label>
              <textarea
                rows={3}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="House/flat number, street, area, city"
              />
            </div>

            <div className="tg-field">
              <label>Allergens to strictly exclude</label>
              <div className="tg-chip-row">
                {ALLERGEN_OPTIONS.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    className={`tg-chip danger ${allergens.includes(tag) ? 'active' : ''}`}
                    onClick={() => toggleAllergen(tag)}
                  >
                    {allergens.includes(tag) ? '✕ ' : ''}
                    {tag.replace('_', ' ')}
                  </button>
                ))}
              </div>
            </div>

            {message && (
              <div className={`tg-alert ${message.toLowerCase().includes('success') ? 'success' : 'error'}`}>
                {message}
              </div>
            )}

            <button type="submit" className="tg-btn tg-btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Save changes'}
            </button>
          </form>
        </div>

        <div className="tg-card">
          <div className="tg-card-head">
            <h2>Your Orders</h2>
            <button type="button" className="tg-btn tg-btn-ghost" onClick={onRefreshOrders}>
              Refresh
            </button>
          </div>

          {ordersLoading && <p className="tg-muted">Loading orders...</p>}

          {!ordersLoading && orders.length === 0 && (
            <div className="tg-empty-state compact">
              <p>No orders yet. Add something tasty to your cart or ask Genie!</p>
            </div>
          )}

          {activeOrders.length > 0 && (
            <div className="tg-order-group">
              <h3>Active ({activeOrders.length})</h3>
              {activeOrders.map((order) => (
                <div key={order.order_id} className="tg-order-row active">
                  <div>
                    <strong>
                      #{order.order_id} · {order.restaurant_name}
                    </strong>
                    <p className="tg-muted">
                      {order.items?.length || 0} item(s) · ₹{order.total} ·{' '}
                      <span className="tg-status-pill">{order.status.replaceAll('_', ' ')}</span>
                    </p>
                  </div>
                  <button
                    type="button"
                    className="tg-btn tg-btn-primary"
                    onClick={() => onTrackOrder(order.order_id)}
                  >
                    Track →
                  </button>
                </div>
              ))}
            </div>
          )}

          {pastOrders.length > 0 && (
            <div className="tg-order-group">
              <h3>Past ({pastOrders.length})</h3>
              {pastOrders.map((order) => (
                <div key={order.order_id} className="tg-order-row">
                  <div>
                    <strong>
                      #{order.order_id} · {order.restaurant_name}
                    </strong>
                    <p className="tg-muted">
                      ₹{order.total} ·{' '}
                      <span className={`tg-status-pill ${order.status === 'CANCELLED' ? 'cancelled' : 'done'}`}>
                        {order.status.replaceAll('_', ' ')}
                      </span>
                    </p>
                  </div>
                  <button
                    type="button"
                    className="tg-btn tg-btn-ghost"
                    onClick={() => onTrackOrder(order.order_id)}
                  >
                    Details
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
