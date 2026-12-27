import FoodImage from './FoodImage'
import { getRestaurantImage } from '../data/foodImages'

export default function RestaurantCard({ restaurant, isFavourite, onToggleFavourite, onOpen }) {
  const priceLabel = '₹'.repeat(Math.max(1, Math.min(4, restaurant.price_band || 2)))

  return (
    <article
      className={`tg-rest-card ${restaurant.is_open ? '' : 'is-closed'}`}
      onClick={() => onOpen(restaurant)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onOpen(restaurant)
        }
      }}
    >
      <div className="tg-rest-media">
        <FoodImage
          src={getRestaurantImage(restaurant)}
          alt={restaurant.name}
          fallbackLabel={restaurant.name}
          cuisine={restaurant.cuisine}
          className="tg-rest-img"
        />
        <div className="tg-rest-scrim" />

        <button
          type="button"
          className={`tg-fav-btn ${isFavourite ? 'active' : ''}`}
          aria-label={isFavourite ? 'Remove from favourites' : 'Save to favourites'}
          onClick={(e) => {
            e.stopPropagation()
            onToggleFavourite(restaurant)
          }}
        >
          {isFavourite ? '♥' : '♡'}
        </button>

        <div className="tg-rest-overlay-bottom">
          <span className="tg-offer-tag">
            {restaurant.is_open
              ? restaurant.minimum_matching_dish_price
                ? `ITEMS AT ₹${restaurant.minimum_matching_dish_price}`
                : 'FRESHLY MADE'
              : 'CURRENTLY CLOSED'}
          </span>
          {restaurant.estimated_eta_minutes != null && (
            <span className="tg-eta-pill">{restaurant.estimated_eta_minutes} mins</span>
          )}
        </div>
      </div>

      <div className="tg-rest-body">
        <div className="tg-rest-title-row">
          <h3>{restaurant.name}</h3>
          <span className={`tg-rating-badge ${restaurant.rating >= 4.2 ? 'high' : ''}`}>
            ★ {Number(restaurant.rating).toFixed(1)}
          </span>
        </div>

        <p className="tg-rest-cuisine">
          {restaurant.cuisine} · {priceLabel}
        </p>

        <div className="tg-rest-meta">
          <span>{restaurant.city}</span>
          {restaurant.is_pure_veg && <span className="tg-mini-tag veg">Pure Veg</span>}
          {restaurant.has_jain_options && <span className="tg-mini-tag jain">Jain Options</span>}
          {!restaurant.is_open && <span className="tg-mini-tag closed">Closed</span>}
        </div>
      </div>
    </article>
  )
}
