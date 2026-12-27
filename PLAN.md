# Plan and marking checklist

## Checklist (audited Dec 23)
| Area (marks) | Implemented / where | Test and result | Gaps |
|---|---|---|---|
| Auth and data (10) | nothing | none | schema, Argon2, tokens, profile, address, isolation, /api/eval/token |
| Commerce (15) | ETA: app/guardrails.py | 1 test, pass | search, menus, carts, closed/hours, lifecycle |
| MCP (20) | confirmation core: app/confirm.py | 2 tests, pass | server, /mcp, auth, 8 tools, real client |
| Agent (20) | nothing | none | agent loop, clarify, edits, confirm gate, UI, live cart |
| Guardrails (15) | diet, allergen, safe fields | 4 tests, pass | wiring to cart/order, hours, budget, ₹2,000, injected text in tool output |
| Evals (10) | nothing | none | runner, extra cases, report |
| Engineering (10) | README, ARCHITECTURE, .gitignore | not reviewed | requirements, .env.example, API docs, deploy, public repo |

## Stack
Python 3.12, FastAPI (REST with automatic API docs), official MCP Python SDK,
PostgreSQL on Neon (order state survives restarts), plain HTML/JS chat served by
FastAPI (no second build or deploy), an LLM with tool calling (Gemini or Groq).

## Roadmap (all P0 before bonus)
| Phase | When | Exit test |
|---|---|---|
| 1 audit and safety | Dec 23 | unit tests pass on your PC |
| 2 database, auth, profile, eval token | Dec 23 | user A cannot read user B |
| 3 search, menu, cart, order, lifecycle | Dec 24 | closed, overnight, expired, modified-cart tests |
| 4 MCP | Dec 24 | Inspector orders; bad token rejected |
| 5-6 agent and UI | Dec 25 | multi-turn order in a browser |
| 7-8 adversarial and evals | Dec 26 | all 40 intents plus new cases, zero violations |
| 10 deploy | from Dec 24, final Dec 26 | incognito and external MCP client |
| 9 bonus, buffer | Dec 27 | only if all above pass |
Bonus order: streaming trace, live tracking, preference memory, Hinglish.

## Testing
Unit (rules), API (isolation, lifecycle), MCP (real client, forged and replayed ids),
agent (all intents; grade database state, not reply wording), deployed smoke test.

## Hidden-test risks
1. Profiles give a city but no address: default to a fixed point per city and document it.
2. Enforcing open hours at night blocks most orders: ENFORCE_HOURS flag; production value TBD.
3. ₹2,000: server withholds the id until the exact total is acknowledged.
4. An external client can call place_order without asking a human; the server cannot detect that.
5. Intents 10, 17, 24, 31, 34, 38 have no valid Chinese dish in that city: refuse or offer another cuisine.
6. Unknown allergen words are rejected, not ignored.
7. Confirmation must be consumed in the same transaction that creates the order.

## Not specified in the brief (check with organisers)
Tool schemas; whether open_hours applies besides is_open; how long the deployment
must stay up; whether budget is per order or per person. The dataset has no dish
availability field, so only restaurant open/closed is real availability.
