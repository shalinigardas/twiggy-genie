# Twiggy Genie — Feature Status (Pre-Implementation Audit)

Snapshot of the existing codebase before our fixes and completions.

| Area / Requirement | Initial Audit Status | Gaps / Bugs Identified |
|---|---|---|
| M1: Auth (signup, login, profile, isolation) | Partial | PBKDF2 hashing & hashed bearer tokens existed; missing `name` field, password confirmation, default city lat/lng, default eval address, and per-user chat history |
| M1: `POST /api/eval/token` | Implemented (buggy edge case) | Created user without default address or lat/lng, which caused `preview_order` and ETA calculation to fail for automated evaluator flows |
| M2: Dataset seeding (120 restaurants, 3,000 dishes) | Partial | `data/*.json` matches official ZIP; `app/seed.py` only supported PostgreSQL syntax (no SQLite support) and lacked validation reporting |
| M2: Restaurant search & menu API | Partial | Required auth even for homepage browsing; lacked restaurant details endpoint, ETA calculation, spice/query filters, and had N+1 dish queries |
| M2: Cart API | Partial | Diet/allergen & closed checks existed; missing single-restaurant guard, clear-cart endpoint, `quantity=0` removal, fee/tax/budget breakdown |
| M2: Order lifecycle & simulator | Partial | `PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED` & cancel existed; missing status history audit trail, restaurant name/items in list response, SQLite compatibility |
| M3: MCP Server (`/mcp`, 8 exact tools) | Partial (critical bug) | All 8 tool names existed; `search_restaurants` filtered `price_band <= max_price` instead of dish prices; missing `veg_only`/query/spice filters, restaurant details/ETA in `get_menu`, history in `track_order` |
| M3: Server-side confirmation ID | Implemented | One-time, 5-min expiry, SHA-256 hashed, bound to user + cart snapshot; `tests/test_safety.py` was out of sync with SQLAlchemy refactor |
| M4: Genie AI Agent | Partial | Gemini 2.5 Flash + MCP loop existed; missing DB chat history, SSE streaming, preference memory, cart snapshot return, Hinglish confirmation phrases, and structured metrics |
| M5: Backend guardrails | Partial | Pure functions in `guardrails.py` tested & wired to cart/order/MCP; `public_restaurant()` strips `description` (6 prompt injections neutralized); > ₹2,000 rule existed |
| M6: Evaluation runner (25+ / 40 intents) | Missing | No eval script or report existed |
| Frontend UX | Incomplete prototype | Single 1,802-line `App.jsx`; inline styles; emoji-only cards; modal menu instead of dedicated page; no name/confirm-password on signup; no tool traces; no order stepper/cancel; logged-out homepage failed with 401 |
| G1: Streaming replies + tool trace | Missing | Non-streaming JSON endpoint only |
| G2: Preference memory from past orders | Missing | Not injected into agent prompt |
| G3: Live order tracking (SSE) | Missing | Manual refresh button only |
| Bonus: Voice & Hinglish | Missing | No Web Speech API or Hinglish prompt/confirmation support |
| Testing & CI | Broken | `tests/test_safety.py` had 2 errors (`confirm.connect` missing); no API/MCP/Postgres tests |
| Deployment readiness | Missing | No `requirements.txt`, no `.env.example`, no CORS middleware, no static frontend serving |
