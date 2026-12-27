const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune']

export default function Header({
  city,
  onCityChange,
  search,
  onSearchChange,
  user,
  cartCount,
  onNavigate,
  onOpenCart,
  onOpenGenie,
  onOpenAuth,
}) {
  return (
    <header className="tg-header">
      <div className="tg-header-inner">
        <div className="tg-header-left">
          <button
            type="button"
            className="tg-logo-btn"
            onClick={() => onNavigate('home')}
            aria-label="Twiggy Genie home"
          >
            <span className="tg-logo-mark">T</span>
            <span className="tg-logo-text">
              twiggy<span className="tg-logo-accent"> genie</span>
            </span>
          </button>

          <label className="tg-city-picker" aria-label="Select delivery city">
            <span className="tg-pin">📍</span>
            <select value={city} onChange={(e) => onCityChange(e.target.value)}>
              {CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="tg-search-bar">
          <span className="tg-search-icon">⌕</span>
          <input
            type="search"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search restaurants, biryani, dosa, paneer..."
            aria-label="Search restaurants or dishes"
          />
          {search && (
            <button
              type="button"
              className="tg-clear-search"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
            >
              ✕
            </button>
          )}
        </div>

        <nav className="tg-header-actions" aria-label="Main navigation">
          <button
            type="button"
            className="tg-btn tg-btn-genie"
            onClick={onOpenGenie}
          >
            <span>✨</span> Ask Genie
          </button>

          {user && (
            <button
              type="button"
              className="tg-btn tg-btn-ghost hide-sm"
              onClick={() => onNavigate('orders')}
            >
              Orders
            </button>
          )}

          <button
            type="button"
            className="tg-btn tg-btn-ghost tg-cart-trigger"
            onClick={onOpenCart}
            aria-label="Open cart"
          >
            <span>🛒</span>
            <span className="hide-sm">Cart</span>
            {cartCount > 0 && <span className="tg-cart-badge">{cartCount}</span>}
          </button>

          {user ? (
            <button
              type="button"
              className="tg-user-chip"
              onClick={() => onNavigate('account')}
              title="Open account and profile"
            >
              <span className="tg-user-avatar">
                {(user.name || user.email || 'U').charAt(0).toUpperCase()}
              </span>
              <span className="hide-sm">{user.name || 'Account'}</span>
            </button>
          ) : (
            <div className="tg-auth-buttons">
              <button
                type="button"
                className="tg-btn tg-btn-ghost"
                onClick={() => onOpenAuth('login')}
              >
                Log in
              </button>
              <button
                type="button"
                className="tg-btn tg-btn-primary hide-sm"
                onClick={() => onOpenAuth('signup')}
              >
                Sign up
              </button>
            </div>
          )}
        </nav>
      </div>
    </header>
  )
}
