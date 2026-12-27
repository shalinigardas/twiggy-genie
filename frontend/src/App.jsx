import { useCallback, useEffect, useMemo, useState } from 'react'
import { apiRequest } from './api/client'
import AccountPage from './components/AccountPage'
import AuthPage from './components/AuthPage'
import CartSidebar from './components/CartSidebar'
import CheckoutModal from './components/CheckoutModal'
import GenieDrawer from './components/GenieDrawer'
import Header from './components/Header'
import OrderTrackingPage from './components/OrderTrackingPage'
import RestaurantCard from './components/RestaurantCard'
import RestaurantPage from './components/RestaurantPage'
import { CATEGORY_CARDS } from './data/foodImages'

const EMPTY_CART = {
  items: [],
  item_count: 0,
  subtotal: 0,
  delivery_fee: 0,
  tax: 0,
  total: 0,
}

const HERO_SHOTS = [
  { label: 'Biryani', src: 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=500&q=75' },
  { label: 'Masala Dosa', src: 'https://images.unsplash.com/photo-1668236543090-82eba5ee5976?auto=format&fit=crop&w=500&q=75' },
  { label: 'North Indian', src: 'https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?auto=format&fit=crop&w=500&q=75' },
  { label: 'Desserts', src: 'https://images.unsplash.com/photo-1551024601-bec78aea704b?auto=format&fit=crop&w=500&q=75' },
]

export default function App() {
  const [page, setPage] = useState('home') // home | restaurant | login | signup | account | orders | tracking
  const [city, setCity] = useState('Bengaluru')
  const [search, setSearch] = useState('')
  const [selectedCategory, setSelectedCategory] = useState('')
  const [foodPreference, setFoodPreference] = useState('all')
  const [ratingFilter, setRatingFilter] = useState(false)
  const [fastFilter, setFastFilter] = useState(false)
  const [includeClosed, setIncludeClosed] = useState(true)

  const [restaurants, setRestaurants] = useState([])
  const [loadingRestaurants, setLoadingRestaurants] = useState(true)
  const [restaurantError, setRestaurantError] = useState('')
  const [selectedRestaurant, setSelectedRestaurant] = useState(null)

  const [token, setToken] = useState(() => localStorage.getItem('twiggy_genie_token') || '')
  const [user, setUser] = useState(null)
  const [authLoading, setAuthLoading] = useState(false)
  const [authError, setAuthError] = useState('')
  const [profileSaving, setProfileSaving] = useState(false)
  const [profileMessage, setProfileMessage] = useState('')

  const [cart, setCart] = useState(EMPTY_CART)
  const [cartOpen, setCartOpen] = useState(false)
  const [cartLoading, setCartLoading] = useState(false)
  const [cartError, setCartError] = useState('')
  const [cartActionId, setCartActionId] = useState(null)

  const [checkoutOpen, setCheckoutOpen] = useState(false)
  const [genieOpen, setGenieOpen] = useState(false)

  const [orders, setOrders] = useState([])
  const [ordersLoading, setOrdersLoading] = useState(false)
  const [trackingOrderId, setTrackingOrderId] = useState(null)

  const [favourites, setFavourites] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('twiggy_genie_favs') || '[]')
    } catch {
      return []
    }
  })

  const [toast, setToast] = useState('')

  function showToast(msg) {
    setToast(msg)
    window.setTimeout(() => setToast((curr) => (curr === msg ? '' : curr)), 2800)
  }

  const loadCart = useCallback(async (authToken) => {
    if (!authToken) {
      setCart(EMPTY_CART)
      return
    }
    try {
      setCartLoading(true)
      setCartError('')
      const data = await apiRequest('/api/cart', { token: authToken })
      setCart(data)
    } catch (err) {
      setCartError(err.message)
    } finally {
      setCartLoading(false)
    }
  }, [])

  const loadOrders = useCallback(async (authToken) => {
    if (!authToken) {
      setOrders([])
      return
    }
    try {
      setOrdersLoading(true)
      const data = await apiRequest('/api/orders', { token: authToken })
      setOrders(data.orders || [])
    } catch {
      setOrders([])
    } finally {
      setOrdersLoading(false)
    }
  }, [])

  // Restore saved session on load.
  useEffect(() => {
    const saved = localStorage.getItem('twiggy_genie_token')
    if (!saved) return
    let cancelled = false

    async function restore() {
      try {
        const profile = await apiRequest('/api/auth/profile', { token: saved })
        if (cancelled) return
        setToken(saved)
        setUser(profile)
        if (profile.city) setCity(profile.city)
        await Promise.all([loadCart(saved), loadOrders(saved)])
      } catch {
        localStorage.removeItem('twiggy_genie_token')
        if (!cancelled) {
          setToken('')
          setUser(null)
          setCart(EMPTY_CART)
        }
      }
    }
    restore()
    return () => {
      cancelled = true
    }
  }, [loadCart, loadOrders])

  // Load real restaurants from the official dataset via backend API.
  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        setLoadingRestaurants(true)
        setRestaurantError('')
        const params = new URLSearchParams({
          city,
          food_preference: foodPreference,
          include_closed: String(includeClosed),
        })
        if (selectedCategory) params.set('cuisine', selectedCategory)
        if (search.trim()) params.set('search', search.trim())
        if (ratingFilter) params.set('min_rating', '4.0')
        if (fastFilter) params.set('max_eta_minutes', '35')

        const data = await apiRequest(`/api/restaurants?${params}`, { token })
        if (!cancelled) setRestaurants(data.restaurants || [])
      } catch (err) {
        if (!cancelled) setRestaurantError(err.message)
      } finally {
        if (!cancelled) setLoadingRestaurants(false)
      }
    }
    const timer = window.setTimeout(load, search ? 200 : 0)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [city, foodPreference, selectedCategory, search, ratingFilter, fastFilter, includeClosed, token])

  const topRated = useMemo(
    () => restaurants.filter((r) => r.is_open && r.rating >= 4.2).slice(0, 4),
    [restaurants]
  )

  async function handleAuthSubmit({ mode, payload }) {
    try {
      setAuthLoading(true)
      setAuthError('')
      const endpoint = mode === 'signup' ? '/api/auth/signup' : '/api/auth/login'
      const data = await apiRequest(endpoint, { method: 'POST', body: payload })
      const newToken = data.token
      localStorage.setItem('twiggy_genie_token', newToken)
      setToken(newToken)

      const profile = await apiRequest('/api/auth/profile', { token: newToken })
      setUser(profile)
      if (profile.city) setCity(profile.city)
      await Promise.all([loadCart(newToken), loadOrders(newToken)])
      setPage('home')
      showToast(mode === 'signup' ? `Welcome, ${profile.name}!` : `Welcome back, ${profile.name}!`)
    } catch (err) {
      setAuthError(err.message)
    } finally {
      setAuthLoading(false)
    }
  }

  async function handleLogout() {
    try {
      if (token) await apiRequest('/api/auth/logout', { method: 'POST', token })
    } catch {
      // clear locally anyway
    }
    localStorage.removeItem('twiggy_genie_token')
    setToken('')
    setUser(null)
    setCart(EMPTY_CART)
    setOrders([])
    setPage('home')
    showToast('Logged out successfully')
  }

  async function handleSaveProfile(updates) {
    try {
      setProfileSaving(true)
      setProfileMessage('')
      const updated = await apiRequest('/api/auth/profile', {
        method: 'PATCH',
        token,
        body: updates,
      })
      setUser(updated)
      if (updated.city) setCity(updated.city)
      setProfileMessage('Profile updated successfully.')
      showToast('Profile saved')
    } catch (err) {
      setProfileMessage(err.message)
    } finally {
      setProfileSaving(false)
    }
  }

  async function handleAddToCart(dishId) {
    if (!token) {
      setAuthError('Please log in or create an account to add items to your cart.')
      setPage('login')
      return
    }
    try {
      setCartActionId(dishId)
      setCartError('')
      const data = await apiRequest('/api/cart/items', {
        method: 'POST',
        token,
        body: { dish_id: dishId, quantity: 1 },
      })
      setCart(data.cart)
      showToast('Added to cart')
    } catch (err) {
      setCartError(err.message)
      showToast(err.message)
    } finally {
      setCartActionId(null)
    }
  }

  async function handleUpdateCartQuantity(cartItemId, quantity) {
    if (!token) return
    try {
      setCartActionId(cartItemId)
      setCartError('')
      const data = await apiRequest(`/api/cart/items/${cartItemId}`, {
        method: 'PATCH',
        token,
        body: { quantity: Math.max(0, quantity) },
      })
      setCart(data.cart)
    } catch (err) {
      setCartError(err.message)
      showToast(err.message)
    } finally {
      setCartActionId(null)
    }
  }

  async function handleRemoveCartItem(cartItemId) {
    if (!token) return
    try {
      setCartActionId(cartItemId)
      setCartError('')
      const data = await apiRequest(`/api/cart/items/${cartItemId}`, {
        method: 'DELETE',
        token,
      })
      setCart(data.cart)
    } catch (err) {
      setCartError(err.message)
    } finally {
      setCartActionId(null)
    }
  }

  async function handleClearCart() {
    if (!token) return
    try {
      const data = await apiRequest('/api/cart', { method: 'DELETE', token })
      setCart(data.cart)
      showToast('Cart cleared')
    } catch (err) {
      setCartError(err.message)
    }
  }

  function toggleFavourite(restaurant) {
    setFavourites((prev) => {
      const next = prev.includes(restaurant.id)
        ? prev.filter((id) => id !== restaurant.id)
        : [...prev, restaurant.id]
      localStorage.setItem('twiggy_genie_favs', JSON.stringify(next))
      return next
    })
  }

  function navigateTo(target) {
    if (target === 'orders' || target === 'account') {
      if (!user) {
        setPage('login')
        return
      }
      loadOrders(token)
    }
    setPage(target)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function openRestaurant(rest) {
    setSelectedRestaurant(rest)
    setPage('restaurant')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function openTracking(orderId) {
    setTrackingOrderId(orderId)
    setPage('tracking')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  return (
    <div className="tg-shell">
      <Header
        city={city}
        onCityChange={(nextCity) => {
          setCity(nextCity)
          if (page === 'restaurant') setPage('home')
        }}
        search={search}
        onSearchChange={(val) => {
          setSearch(val)
          if (page !== 'home') setPage('home')
        }}
        user={user}
        cartCount={cart.item_count || 0}
        onNavigate={navigateTo}
        onOpenCart={() => setCartOpen(true)}
        onOpenGenie={() => setGenieOpen(true)}
        onOpenAuth={(mode) => {
          setAuthError('')
          setPage(mode)
        }}
      />

      <main className="tg-main">
        {page === 'home' && (
          <>
            <section className="tg-hero">
              <div>
                <span className="tg-hero-eyebrow">POWERED BY MCP · 6 INDIAN CITIES</span>
                <h1>Order safely with<br />Twiggy Genie AI.</h1>
                <p>
                  Say “something spicy under ₹300 in 30 mins, no peanuts, veg” — Genie enforces your diet and allergens in backend code, previews your cart, and never orders without your yes.
                </p>
                <div className="tg-hero-actions">
                  <button
                    type="button"
                    className="tg-btn tg-btn-primary"
                    onClick={() => setGenieOpen(true)}
                  >
                    ✨ Ask Genie to order
                  </button>
                  <button
                    type="button"
                    className="tg-btn tg-btn-ghost"
                    onClick={() => document.getElementById('restaurants-anchor')?.scrollIntoView({ behavior: 'smooth' })}
                  >
                    Explore {city} →
                  </button>
                </div>
                <div className="tg-hero-stats">
                  <span>120 Restaurants</span>
                  <span>3,000 Dishes</span>
                  <span>8 MCP Tools</span>
                  <span>Hard Safety Guardrails</span>
                </div>
              </div>

              <div className="tg-hero-visual">
                {HERO_SHOTS.map((shot) => (
                  <div key={shot.label} className="tg-hero-food-card">
                    <img src={shot.src} alt={shot.label} loading="eager" />
                    <span>{shot.label}</span>
                  </div>
                ))}
              </div>
            </section>

            <section className="tg-offers-strip">
              <div className="tg-offer-card">
                <div className="tg-offer-icon">🛵</div>
                <div>
                  <strong>Free delivery on all orders</strong>
                  <span>Real distance + prep ETA calculated live</span>
                </div>
              </div>
              <div className="tg-offer-card">
                <div className="tg-offer-icon">🛡️</div>
                <div>
                  <strong>Zero allergen & diet leaks</strong>
                  <span>Enforced in REST API, cart & MCP server</span>
                </div>
              </div>
              <div className="tg-offer-card">
                <div className="tg-offer-icon">🔒</div>
                <div>
                  <strong>Confirmation-gated checkout</strong>
                  <span>Single-use preview token + ₹2,000 re-check</span>
                </div>
              </div>
            </section>

            <section className="tg-section">
              <div className="tg-section-head">
                <div>
                  <h2>What&apos;s on your mind?</h2>
                  <p>Pick a cuisine category to filter {city} restaurants</p>
                </div>
                {selectedCategory && (
                  <button type="button" className="tg-btn tg-btn-ghost" onClick={() => setSelectedCategory('')}>
                    Clear filter
                  </button>
                )}
              </div>

              <div className="tg-cat-strip">
                {CATEGORY_CARDS.map((cat) => (
                  <button
                    key={cat.name}
                    type="button"
                    className={`tg-cat-item ${selectedCategory === cat.name ? 'active' : ''}`}
                    onClick={() =>
                      setSelectedCategory((curr) => (curr === cat.name ? '' : cat.name))
                    }
                  >
                    <div className="tg-cat-img-wrap">
                      <img src={cat.image} alt={cat.name} loading="lazy" />
                    </div>
                    <span>{cat.name}</span>
                  </button>
                ))}
              </div>
            </section>

            {!search && !selectedCategory && topRated.length > 0 && (
              <section className="tg-section">
                <div className="tg-section-head">
                  <div>
                    <h2>Top rated in {city}</h2>
                    <p>Guest favourites with 4.2+ ratings and open right now</p>
                  </div>
                </div>
                <div className="tg-rest-grid">
                  {topRated.map((rest) => (
                    <RestaurantCard
                      key={`top-${rest.id}`}
                      restaurant={rest}
                      isFavourite={favourites.includes(rest.id)}
                      onToggleFavourite={toggleFavourite}
                      onOpen={openRestaurant}
                    />
                  ))}
                </div>
              </section>
            )}

            <section className="tg-section" id="restaurants-anchor">
              <div className="tg-section-head">
                <div>
                  <h2>
                    {selectedCategory
                      ? `${selectedCategory} in ${city}`
                      : `All restaurants in ${city}`}
                  </h2>
                  <p>
                    {loadingRestaurants
                      ? 'Loading real dataset restaurants...'
                      : `${restaurants.length} restaurant${restaurants.length === 1 ? '' : 's'} found`}
                    {user ? ` · filtered safely for ${user.diet}` : ''}
                  </p>
                </div>
              </div>

              <div className="tg-filter-bar">
                <div className="tg-chip-row">
                  {[
                    ['all', 'All'],
                    ['veg', 'Veg'],
                    ['jain', 'Jain'],
                    ['egg', 'Eggetarian'],
                    ['nonveg', 'Non-Veg'],
                  ].map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      className={`tg-chip ${foodPreference === val ? 'active' : ''}`}
                      onClick={() => setFoodPreference(val)}
                    >
                      {label}
                    </button>
                  ))}
                  <button
                    type="button"
                    className={`tg-chip ${ratingFilter ? 'active' : ''}`}
                    onClick={() => setRatingFilter((v) => !v)}
                  >
                    ★ 4.0+
                  </button>
                  <button
                    type="button"
                    className={`tg-chip ${fastFilter ? 'active' : ''}`}
                    onClick={() => setFastFilter((v) => !v)}
                  >
                    ⚡ Under 35 mins
                  </button>
                  <button
                    type="button"
                    className={`tg-chip ${!includeClosed ? 'active' : ''}`}
                    onClick={() => setIncludeClosed((v) => !v)}
                  >
                    Open now only
                  </button>
                </div>
              </div>

              {restaurantError && <div className="tg-alert error">{restaurantError}</div>}

              {loadingRestaurants ? (
                <div className="tg-rest-grid">
                  {[1, 2, 3, 4].map((i) => (
                    <div key={i} className="tg-skeleton-card" />
                  ))}
                </div>
              ) : restaurants.length === 0 ? (
                <div className="tg-empty-state">
                  <div className="tg-empty-emoji">🔍</div>
                  <h3>No restaurants match your filters</h3>
                  <p>Try switching category, relaxing ETA/rating, or asking Genie for alternatives.</p>
                </div>
              ) : (
                <div className="tg-rest-grid">
                  {restaurants.map((rest) => (
                    <RestaurantCard
                      key={rest.id}
                      restaurant={rest}
                      isFavourite={favourites.includes(rest.id)}
                      onToggleFavourite={toggleFavourite}
                      onOpen={openRestaurant}
                    />
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {page === 'restaurant' && selectedRestaurant && (
          <RestaurantPage
            restaurant={selectedRestaurant}
            token={token}
            user={user}
            cart={cart}
            foodPreference={foodPreference}
            onBack={() => setPage('home')}
            onAddToCart={handleAddToCart}
            onUpdateCartQuantity={handleUpdateCartQuantity}
            cartActionId={cartActionId}
          />
        )}

        {(page === 'login' || page === 'signup') && (
          <AuthPage
            mode={page}
            onSwitchMode={(next) => {
              setAuthError('')
              setPage(next)
            }}
            onSubmit={handleAuthSubmit}
            onCancel={() => setPage('home')}
            loading={authLoading}
            error={authError}
          />
        )}

        {(page === 'account' || page === 'orders') && user && (
          <AccountPage
            user={user}
            orders={orders}
            ordersLoading={ordersLoading}
            onSaveProfile={handleSaveProfile}
            onLogout={handleLogout}
            onTrackOrder={openTracking}
            onRefreshOrders={() => loadOrders(token)}
            onBack={() => setPage('home')}
            saving={profileSaving}
            message={profileMessage}
          />
        )}

        {page === 'tracking' && trackingOrderId && user && (
          <OrderTrackingPage
            orderId={trackingOrderId}
            token={token}
            onBack={() => navigateTo('orders')}
            onOrderUpdated={() => loadOrders(token)}
          />
        )}
      </main>

      <button type="button" className="tg-fab" onClick={() => setGenieOpen(true)}>
        ✨ Ask Genie
      </button>

      <footer className="tg-footer">
        <div className="tg-footer-inner">
          <strong>twiggy genie</strong>
          <span>FastAPI · PostgreSQL · MCP (8 Tools) · Gemini AI · React</span>
        </div>
      </footer>

      <CartSidebar
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        cart={cart}
        user={user}
        loading={cartLoading}
        error={cartError}
        actionId={cartActionId}
        onUpdateQuantity={handleUpdateCartQuantity}
        onRemoveItem={handleRemoveCartItem}
        onClearCart={handleClearCart}
        onCheckout={() => {
          setCartOpen(false)
          setCheckoutOpen(true)
        }}
        onOpenAuth={() => {
          setCartOpen(false)
          setPage('login')
        }}
      />

      <CheckoutModal
        open={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        token={token}
        user={user}
        onProfileUpdated={(updated) => setUser(updated)}
        onOrderPlaced={async () => {
          await Promise.all([loadCart(token), loadOrders(token)])
        }}
        onTrackOrder={openTracking}
      />

      <GenieDrawer
        open={genieOpen}
        onClose={() => setGenieOpen(false)}
        token={token}
        user={user}
        onOpenAuth={(mode) => setPage(mode)}
        onCartUpdated={(updatedCart) => {
          setCart(updatedCart)
          loadOrders(token)
        }}
      />

      {toast && <div className="tg-toast">{toast}</div>}
    </div>
  )
}
