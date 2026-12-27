# Twiggy Genie — Implementation Plan

Generated from a full audit of `twiggy-genie/`, the official dataset archive (`twiggy_genie_v1`), and the AccioJob AI Engineer challenge brief.

## Phase Overview

| Phase | Scope | Key Files | Verification |
|---|---|---|---|
| 1 | Audit project, dataset, env & gaps | `IMPLEMENTATION_PLAN.md`, `FEATURE_STATUS.md`, `DATASET_AUDIT.md`, `scripts/audit_dataset.py` | Completed |
| 2 | Database schema, auth, profiles & isolation | `app/database.py`, `app/auth.py`, `app/confirm.py` | User name, address, city coordinates, isolated tokens, `/api/eval/token` |
| 3 | Idempotent dataset seeding & commerce API | `app/seed.py`, `app/restaurants.py`, `app/cart.py`, `app/orders.py`, `app/simulator.py`, `app/main.py` | 120 restaurants & 3,000 dishes, filters, ETA, lifecycle, closed-restaurant blocking, CORS, SSE tracking |
| 4 | MCP server with 8 exact tools | `app/mcp_server.py` | `search_restaurants` (fixed `max_price` dish-price filter), `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order` |
| 5 | Genie AI agent & chat history | `app/agent.py` | Multi-turn Gemini + MCP, DB chat history, SSE streaming trace, preference memory, confirmation gate, Hinglish support |
| 6 | Modern Swiggy/Zomato-grade React frontend | `frontend/src/*` | Public homepage, real food photography + fallbacks, dedicated restaurant details, auth pages, profile, live cart, checkout, order tracking, Genie drawer with tool traces & voice |
| 7 | Guardrails & automated test suite | `tests/test_safety.py`, `tests/test_api_and_guardrails.py`, `tests/test_mcp.py` | SQLite isolated tests + live Neon PostgreSQL integration tests + MCP client tests |
| 8 | Evaluation runner (all 40 official intents + adversarial) | `evals/run_evals.py`, `evals/results.json`, `evals/RESULTS.md` | Task success, violations, tool calls, latency, cost |
| 9 | Full build, live verification & fix cycle | Frontend `npm run build`, backend startup, live checks | Zero broken routes/buttons, verified live DB & Gemini |
| 10 | Docs, deployment prep & final ZIP | `README.md`, `ARCHITECTURE.md`, `DEPLOYMENT.md`, `INTERVIEW_PREP.md`, `FINAL_SUBMISSION_REPORT.md`, `requirements.txt`, `.env.example` | Clean submission ZIP |

## Critical Bugs Targeted First

1. **`app/mcp_server.py` `max_price` bug**: Previously compared `Restaurant.price_band <= max_price` (1–4 vs rupees like 300). Fixed to filter by actual safe dish prices (`dish.price <= max_price`).
2. **`app/restaurants.py` public browsing blocked**: Previously required auth for `GET /api/restaurants`, breaking the homepage for logged-out users. Now allows safe public browsing (with `description` stripped) and applies saved diet/allergen rules when authenticated.
3. **`app/database.py` schema gaps**: Added `User.name`, `Order.status_history`, `Order.eta_minutes`, `ChatMessage` persistence, and explicit model import for `Confirmation` in `create_tables()`.
4. **`app/auth.py` missing city coordinates on signup/eval token**: Added fixed city-center coordinates for all 6 cities so ETA = prep time + travel time works reliably even when only `city` is supplied. Eval token users get a default city address so automated MCP checkout tests succeed cleanly.
5. **`app/simulator.py` & `app/seed.py` SQLite compatibility**: Made `with_for_update()` and batch `on_conflict_do_nothing` dialect-aware so both PostgreSQL and SQLite test suites run cleanly.
6. **`app/agent.py` confirmation persistence & streaming**: Added persistent DB chat history, SSE streaming endpoint (`/api/agent/chat/stream`), live cart payload on response, Hinglish confirmations, preference memory from past orders, and structured latency/tool-call metrics.
7. **`tests/test_safety.py` broken import**: Updated tests to match SQLAlchemy-based `app/confirm.py`.
8. **`frontend/src/App.jsx` UX overhaul**: Replaced 1,800-line single file and emoji cards with clean modular components, real food photography with ID-based mapping and graceful fallbacks, dedicated restaurant details view, separate login/signup pages with name & password confirmation, order tracking stepper with SSE live updates & cancel button, and Genie streaming UI with tool traces.
