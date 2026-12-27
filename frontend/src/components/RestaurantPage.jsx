import { useEffect, useMemo, useState } from 'react'
import { apiRequest } from '../api/client'
import { getDishImage, getRestaurantImage } from '../data/foodImages'
import DietBadge from './DietBadge'
import FoodImage from './FoodImage'

function SpiceDots({ level = 0 }) {
  if (!level) return <span className="tg-spice-label mild">Mild</span>
  const dots = Math.min(5, Math.max(1, level))
  return (
    <span className="tg-spice-label" title={`Spice level ${dots}/5`}>
      {'🌶'.repeat(Math.min(3, dots))}
      <span>{dots}/5</span>
    </span>
  )
}

function getCategoryName(dishName = '') {
  const n = dishName.toLowerCase()
  if (n.includes('combo')) return 'Combos'
  if (n.includes('special')) return 'House Specials'
  if (n.includes('biryani') || n.includes('rice') || n.includes('pulao')) return 'Rice & Biryani'
  if (n.includes('dosa') || n.includes('idli') || n.includes('vada') || n.includes('upma')) return 'South Classics'
  if (n.includes('cake') || n.includes('gulab') || n.includes('ice') || n.includes('sweet') || n.includes('halwa')) return 'Desserts & Sweets'
  return 'Popular Dishes'
}

export default function RestaurantPage({
  restaurant,
  token,
  user,
  cart,
  foodPreference,
  onBack,
  onAddToCart,
  onUpdateCartQuantity,
  cartActionId,
}) {
  const [details, setDetails] = useState(restaurant)
  const [menu, setMenu] = useState([])
  const [hiddenCount, setHiddenCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [dishSearch, setDishSearch] = useState('')
  const [localFilter, setLocalFilter] = useState('all')

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        setLoading(true)
        setError('')
        const params = new URLSearchParams({ food_preference: foodPreference || 'all' })
        const data = await apiRequest(`/api/restaurants/${restaurant.id}/menu?${params}`, { token })
        if (cancelled) return
        setDetails(data.restaurant || restaurant)
        setMenu(data.menu || [])
        setHiddenCount(data.hidden_for_profile_count || 0)
      } catch (err) {
        if (!cancelled) setError(err.message)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [restaurant.id, foodPreference, token])

  const cartQtyByDish = useMemo(() => {
    const map = {}
    for (const item of cart?.items || []) {
      map[item.dish_id] = item
    }
    return map
  }, [cart])

  const filteredMenu = useMemo(() => {
    const q = dishSearch.trim().toLowerCase()
    return menu.filter((dish) => {
      if (q && !dish.name.toLowerCase().includes(q)) return false
      if (localFilter === 'veg' && dish.veg_type !== 'veg') return false
      if (localFilter === 'jain' && !dish.jain_friendly) return false
      if (localFilter === 'spicy' && dish.spice_level < 3) return false
      if (localFilter === 'under250' && dish.price > 250) return false
      return true
    })
  }, [menu, dishSearch, localFilter])

  const grouped = useMemo(() => {
    const groups = {}
    for (const dish of filteredMenu) {
      const cat = getCategoryName(dish.name)
      if (!groups[cat]) groups[cat] = []
      groups[cat].push(dish)
    }
    return Object.entries(groups)
  }, [filteredMenu])

  return (
    <section className="tg-rest-page">
      <button type="button" className="tg-back-link" onClick={onBack}>
        ← Back to restaurants
      </button>

      <div className="tg-rest-hero">
        <FoodImage
          src={getRestaurantImage(details)}
          alt={details.name}
          fallbackLabel={details.name}
          cuisine={details.cuisine}
          className="tg-rest-hero-img"
        />
        <div className="tg-rest-hero-overlay">
          <div className="tg-rest-hero-copy">
            <div className="tg-hero-badges">
              <span className="tg-rating-badge high">★ {Number(details.rating).toFixed(1)}</span>
              {details.estimated_eta_minutes != null && (
                <span className="tg-hero-pill">⏱ {details.estimated_eta_minutes} mins</span>
              )}
              <span className={`tg-hero-pill ${details.is_open ? 'open' : 'closed'}`}>
                {details.is_open ? 'Open now' : 'Closed'}
              </span>
            </div>
            <h1>{details.name}</h1>
            <p>
              {details.cuisine} · {details.city}
              {details.open_hours ? ` · Hours: ${details.open_hours}` : ''}
            </p>
          </div>
        </div>
      </div>

      {!details.is_open && (
        <div className="tg-alert warning">
          <strong>This restaurant is currently closed.</strong> You can browse the menu, but orders cannot be placed until it reopens.
        </div>
      )}

      {user && hiddenCount > 0 && (
        <div className="tg-alert info">
          🛡️ <strong>Safety filter active:</strong> {hiddenCount} dish{hiddenCount === 1 ? '' : 'es'} hidden to protect your <strong>{user.diet}</strong> diet
          {user.allergens?.length ? ` and exclude ${user.allergens.join(', ')}` : ''}.
        </div>
      )}

      <div className="tg-menu-controls">
        <div className="tg-menu-search">
          <span>⌕</span>
          <input
            type="search"
            value={dishSearch}
            onChange={(e) => setDishSearch(e.target.value)}
            placeholder="Search dishes in this menu..."
          />
        </div>
        <div className="tg-chip-row">
          {[
            ['all', 'All'],
            ['veg', 'Veg'],
            ['jain', 'Jain'],
            ['spicy', 'Spicy'],
            ['under250', 'Under ₹250'],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`tg-chip ${localFilter === key ? 'active' : ''}`}
              onClick={() => setLocalFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {loading && <div className="tg-loading-block">Loading menu...</div>}
      {error && <div className="tg-alert error">{error}</div>}

      {!loading && !error && grouped.length === 0 && (
        <div className="tg-empty-state">
          <h3>No matching dishes found</h3>
          <p>Try clearing your menu filter or search query.</p>
        </div>
      )}

      {!loading &&
        !error &&
        grouped.map(([categoryName, dishes]) => (
          <div key={categoryName} className="tg-menu-section">
            <h2 className="tg-menu-section-title">
              {categoryName} <span>({dishes.length})</span>
            </h2>
            <div className="tg-dish-list">
              {dishes.map((dish) => {
                const inCart = cartQtyByDish[dish.id]
                const busy = cartActionId === dish.id || cartActionId === inCart?.cart_item_id

                return (
                  <article key={dish.id} className="tg-dish-card">
                    <div className="tg-dish-info">
                      <DietBadge vegType={dish.veg_type} jainFriendly={dish.jain_friendly} showLabel />
                      <h3>{dish.name}</h3>
                      <div className="tg-dish-price">₹{dish.price}</div>
                      <div className="tg-dish-meta">
                        <span className="tg-dish-rating">★ {Number(dish.rating).toFixed(1)}</span>
                        <span>·</span>
                        <SpiceDots level={dish.spice_level} />
                        <span>·</span>
                        <span>⏱ {dish.prep_minutes} min prep</span>
                      </div>
                      {dish.allergens?.length > 0 && (
                        <div className="tg-allergen-row">
                          {dish.allergens.map((a) => (
                            <span key={a} className="tg-allergen-tag">
                              {a.replace('_', ' ')}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="tg-dish-right">
                      <FoodImage
                        src={getDishImage(dish, details.cuisine)}
                        alt={dish.name}
                        fallbackLabel={dish.name}
                        cuisine={details.cuisine}
                        className="tg-dish-img"
                      />
                      <div className="tg-add-slot">
                        {inCart ? (
                          <div className="tg-qty-control">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => onUpdateCartQuantity(inCart.cart_item_id, inCart.quantity - 1)}
                              aria-label="Decrease quantity"
                            >
                              −
                            </button>
                            <span>{inCart.quantity}</span>
                            <button
                              type="button"
                              disabled={busy || inCart.quantity >= 20}
                              onClick={() => onUpdateCartQuantity(inCart.cart_item_id, inCart.quantity + 1)}
                              aria-label="Increase quantity"
                            >
                              +
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="tg-add-btn"
                            disabled={!details.is_open || busy}
                            onClick={() => onAddToCart(dish.id)}
                          >
                            {busy ? '...' : details.is_open ? 'ADD' : 'CLOSED'}
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          </div>
        ))}
    </section>
  )
}
