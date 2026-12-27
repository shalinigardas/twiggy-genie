# Architecture (planned unless marked built)

    Genie web UI -> Genie agent --MCP--> MCP server /mcp --+
    Claude / Cursor / Inspector --------^                  +-> commerce services -> Postgres
    Eval + REST clients ----------------> REST API --------+

One Python FastAPI deployment: REST, MCP (official SDK, Streamable HTTP) and a static
chat page. One service means one place for rules and one thing to deploy.

## Modules
- guardrails.py (built): diet, allergen, ETA, safe restaurant fields.
- confirm.py (built, SQLite): single-use, 5 minute, bound to user + cart. Port to Postgres.
- db, auth, commerce, mcp_server, agent (planned).

## Data model
users(email, password_hash), profiles(diet, allergens, budget, address, lat, lng, city),
tokens(token_hash, user_id, expires), restaurants, dishes, carts, cart_items,
orders, order_items, confirmations.
Passwords: Argon2. Tokens: random, stored hashed. user_id comes only from the token,
never from tool arguments, and every cart/order query filters on it.

## MCP tools (the brief fixes names; these schemas are our proposal)
| Tool | Input |
|---|---|
| search_restaurants | cuisine?, veg_only?, max_price?, min_rating?, max_eta? |
| get_menu | restaurant_id |
| add_to_cart | dish_id, quantity (absolute; 0 removes) |
| view_cart | none |
| preview_order | max_total?, acknowledged_total? |
| place_order | confirmation_id |
| track_order | order_id |
| cancel_order | order_id |

## Decisions
- Rules run at add_to_cart AND preview_order AND place_order: a profile can change.
- Delivery address is editable only through the profile API; no tool can change it.
- Over ₹2,000: preview issues no id until the exact total is acknowledged.
- A server cannot prove a human said yes to an external MCP client. Genie will also
  require a user "yes" turn before it may call place_order.
- is_open=false always blocks. open_hours sits behind ENFORCE_HOURS (default off), so
  tests run at night do not find nearly everything closed.
