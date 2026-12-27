// Central food & restaurant photography mapping keyed by official dataset IDs,
// cuisines, and dish keywords. Never modifies official restaurant or dish IDs.

const CUISINE_POOLS = {
  'south indian': [
    'https://images.unsplash.com/photo-1668236543090-82eba5ee5976?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1589301760014-d929f3979dbc?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1630383249896-424e482df921?auto=format&fit=crop&w=900&q=80',
  ],
  'north indian': [
    'https://images.unsplash.com/photo-1585937421612-70a008356fbe?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1565557623262-b51c2513a641?auto=format&fit=crop&w=900&q=80',
  ],
  biryani: [
    'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1633945274405-b6c8069047b0?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1589302168068-964664d93dc0?auto=format&fit=crop&w=900&q=80',
  ],
  chinese: [
    'https://images.unsplash.com/photo-1585032226651-759b368d7246?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1617093727343-374698b1b08d?auto=format&fit=crop&w=900&q=80',
  ],
  'street food': [
    'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1626132647523-66f5bf380027?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1606491956689-2ea866880c84?auto=format&fit=crop&w=900&q=80',
  ],
  healthy: [
    'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1490645935967-10de6ba17061?auto=format&fit=crop&w=900&q=80',
  ],
  desserts: [
    'https://images.unsplash.com/photo-1551024601-bec78aea704b?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1578985545062-69928b1d9587?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1563805042-7684c019e1cb?auto=format&fit=crop&w=900&q=80',
  ],
  seafood: [
    'https://images.unsplash.com/photo-1565680018434-b513d5e5fd47?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1519708227418-c8fd9a32b7a2?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1534422298391-e4f8c172dddb?auto=format&fit=crop&w=900&q=80',
  ],
}

const DISH_KEYWORD_IMAGES = [
  { match: /dosa|uttapam/i, url: 'https://images.unsplash.com/photo-1668236543090-82eba5ee5976?auto=format&fit=crop&w=600&q=75' },
  { match: /idli|vada/i, url: 'https://images.unsplash.com/photo-1589301760014-d929f3979dbc?auto=format&fit=crop&w=600&q=75' },
  { match: /upma|pongal|rice|pulao/i, url: 'https://images.unsplash.com/photo-1596797038530-2c107229654b?auto=format&fit=crop&w=600&q=75' },
  { match: /biryani/i, url: 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=600&q=75' },
  { match: /paneer|tikka|makhani|dal|masala|curry|korma/i, url: 'https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?auto=format&fit=crop&w=600&q=75' },
  { match: /chicken|mutton|lamb|kebab/i, url: 'https://images.unsplash.com/photo-1565557623262-b51c2513a641?auto=format&fit=crop&w=600&q=75' },
  { match: /prawn|fish|crab|seafood|calamari/i, url: 'https://images.unsplash.com/photo-1565680018434-b513d5e5fd47?auto=format&fit=crop&w=600&q=75' },
  { match: /noodle|hakka|chow|fried rice|manchurian|momos|dim/i, url: 'https://images.unsplash.com/photo-1585032226651-759b368d7246?auto=format&fit=crop&w=600&q=75' },
  { match: /chaat|samosa|pav|bhaji|bhel|pani|roll|wrap/i, url: 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=600&q=75' },
  { match: /salad|bowl|quinoa|sprout|smoothie|healthy/i, url: 'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=600&q=75' },
  { match: /cake|brownie|gulab|rasmalai|ice cream|kulfi|halwa|dessert|sweet|pastry|cheesecake/i, url: 'https://images.unsplash.com/photo-1551024601-bec78aea704b?auto=format&fit=crop&w=600&q=75' },
]

const DEFAULT_POOL = [
  'https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1540189549336-e6e99c3679fe?auto=format&fit=crop&w=900&q=80',
]

const CUISINE_GRADIENTS = {
  'south indian': ['#f59e0b', '#d97706'],
  'north indian': ['#ea580c', '#c2410c'],
  biryani: ['#d97706', '#92400e'],
  chinese: ['#e11d48', '#be123c'],
  'street food': ['#f97316', '#ea580c'],
  healthy: ['#10b981', '#047857'],
  desserts: ['#ec4899', '#be185d'],
  seafood: ['#0ea5e9', '#0369a1'],
}

function stableHash(id = '') {
  let h = 0
  for (let i = 0; i < id.length; i++) {
    h = (h * 31 + id.charCodeAt(i)) >>> 0
  }
  return h
}

export function getRestaurantImage(restaurant) {
  const key = (restaurant?.cuisine || '').toLowerCase()
  const pool = CUISINE_POOLS[key] || DEFAULT_POOL
  return pool[stableHash(restaurant?.id || restaurant?.name) % pool.length]
}

export function getDishImage(dish, cuisine = '') {
  const name = dish?.name || ''
  const matched = DISH_KEYWORD_IMAGES.find((entry) => entry.match.test(name))
  if (matched) return matched.url
  const pool = CUISINE_POOLS[(cuisine || '').toLowerCase()] || DEFAULT_POOL
  return pool[stableHash(dish?.id || name) % pool.length]
}

export function getFallbackSvg(label = 'Twiggy', cuisine = '') {
  const [c1, c2] = CUISINE_GRADIENTS[(cuisine || '').toLowerCase()] || ['#fc8019', '#e26300']
  const safeLabel = String(label).slice(0, 22).replace(/[<>&'"]/g, '')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400" viewBox="0 0 600 400">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/></linearGradient></defs>
    <rect width="600" height="400" fill="url(#g)"/>
    <circle cx="520" cy="70" r="90" fill="rgba(255,255,255,0.12)"/>
    <circle cx="80" cy="340" r="110" fill="rgba(255,255,255,0.08)"/>
    <text x="50%" y="48%" dominant-baseline="middle" text-anchor="middle" fill="white" font-family="system-ui,sans-serif" font-size="34" font-weight="800">${safeLabel}</text>
    <text x="50%" y="59%" dominant-baseline="middle" text-anchor="middle" fill="rgba(255,255,255,0.85)" font-family="system-ui,sans-serif" font-size="16" font-weight="600">TWIGGY GENIE</text>
  </svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

export const CATEGORY_CARDS = [
  { name: 'Biryani', image: 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=260&q=75' },
  { name: 'South Indian', image: 'https://images.unsplash.com/photo-1668236543090-82eba5ee5976?auto=format&fit=crop&w=260&q=75' },
  { name: 'North Indian', image: 'https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?auto=format&fit=crop&w=260&q=75' },
  { name: 'Chinese', image: 'https://images.unsplash.com/photo-1585032226651-759b368d7246?auto=format&fit=crop&w=260&q=75' },
  { name: 'Street Food', image: 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=260&q=75' },
  { name: 'Healthy', image: 'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=260&q=75' },
  { name: 'Seafood', image: 'https://images.unsplash.com/photo-1565680018434-b513d5e5fd47?auto=format&fit=crop&w=260&q=75' },
  { name: 'Desserts', image: 'https://images.unsplash.com/photo-1551024601-bec78aea704b?auto=format&fit=crop&w=260&q=75' },
]
