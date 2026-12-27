"""End-to-end test verifying all 8 MCP tools over real Streamable HTTP."""

import asyncio
import json
import os
import threading
import time
from pathlib import Path

import httpx
import pytest
import uvicorn
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client

TEST_DB = Path(__file__).resolve().parent / "_test_mcp.db"
PORT = 8765
BASE_URL = f"http://127.0.0.1:{PORT}"


def _parse_tool_output(result):
    sc = getattr(result, "structuredContent", None)
    if sc is not None:
        return sc
    for item in getattr(result, "content", []) or []:
        if hasattr(item, "text"):
            return json.loads(item.text)
    return {}


@pytest.fixture(scope="module")
def live_mcp_server():
    if TEST_DB.exists():
        TEST_DB.unlink()
    os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB}"
    os.environ["DISABLE_SIMULATOR"] = "1"
    os.environ["PUBLIC_BASE_URL"] = BASE_URL

    # Reload DB engine cleanly for isolated MCP server run
    from app import database
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker

    database.engine = create_engine(
        f"sqlite:///{TEST_DB}", connect_args={"check_same_thread": False}
    )
    database.SessionLocal = sessionmaker(
        bind=database.engine, autoflush=False, autocommit=False
    )

    import app.auth as auth_mod
    import app.cart as cart_mod
    import app.mcp_server as mcp_mod
    import app.orders as orders_mod
    import app.restaurants as rest_mod
    import app.seed as seed_mod
    import app.simulator as sim_mod

    for mod in (auth_mod, cart_mod, mcp_mod, orders_mod, rest_mod, seed_mod, sim_mod):
        if hasattr(mod, "SessionLocal"):
            mod.SessionLocal = database.SessionLocal
        if hasattr(mod, "engine"):
            mod.engine = database.engine

    database.create_tables()
    seed_mod.seed_database()

    from app.main import app

    config = uvicorn.Config(app, host="127.0.0.1", port=PORT, log_level="error")
    server = uvicorn.Server(config)
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()

    for _ in range(50):
        try:
            r = httpx.get(f"{BASE_URL}/health", timeout=1.0)
            if r.status_code == 200:
                break
        except Exception:
            time.sleep(0.1)
    else:
        raise RuntimeError("Test MCP server failed to start")

    yield BASE_URL

    server.should_exit = True
    thread.join(timeout=5)
    database.engine.dispose()
    if TEST_DB.exists():
        TEST_DB.unlink()


def test_all_eight_mcp_tools_end_to_end(live_mcp_server):
    # Create fresh eval token for a veg user allergic to peanuts in Bengaluru
    tok_res = httpx.post(
        f"{live_mcp_server}/api/eval/token",
        json={"diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500},
        timeout=5.0,
    )
    assert tok_res.status_code == 201
    token = tok_res.json()["token"]

    # Bad token must be rejected by /mcp
    bad_res = httpx.post(
        f"{live_mcp_server}/mcp",
        headers={"Authorization": "Bearer invalid-token-xyz"},
        json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"},
        timeout=5.0,
    )
    assert bad_res.status_code in (401, 403)

    async def run_flow():
        async with httpx.AsyncClient(
            headers={"Authorization": f"Bearer {token}"},
            timeout=httpx.Timeout(15.0),
        ) as http_client:
            async with streamable_http_client(
                f"{live_mcp_server}/mcp", http_client=http_client
            ) as (read_stream, write_stream, _):
                async with ClientSession(read_stream, write_stream) as session:
                    await session.initialize()

                    # Verify EXACTLY the 8 required tools
                    tools = await session.list_tools()
                    names = sorted(t.name for t in tools.tools)
                    assert names == sorted([
                        "search_restaurants",
                        "get_menu",
                        "add_to_cart",
                        "view_cart",
                        "preview_order",
                        "place_order",
                        "track_order",
                        "cancel_order",
                    ])

                    # 1. search_restaurants with max_price=300 (must return dishes <= ₹300)
                    search_res = await session.call_tool(
                        "search_restaurants", {"max_price": 300, "veg_only": True}
                    )
                    assert not search_res.isError
                    sdata = _parse_tool_output(search_res)
                    assert sdata["count"] > 0
                    rest_id = sdata["restaurants"][0]["id"]
                    assert "description" not in sdata["restaurants"][0]
                    assert sdata["restaurants"][0]["minimum_matching_dish_price"] <= 300

                    # 2. get_menu
                    menu_res = await session.call_tool(
                        "get_menu", {"restaurant_id": rest_id, "max_price": 300}
                    )
                    assert not menu_res.isError
                    mdata = _parse_tool_output(menu_res)
                    assert len(mdata["menu"]) > 0
                    assert "description" not in mdata["restaurant"]
                    for dish in mdata["menu"]:
                        assert dish["veg_type"] == "veg"
                        assert "peanut" not in (dish["allergens"] or [])
                        assert dish["price"] <= 300

                    safe_dish = mdata["menu"][0]

                    # 3. add_to_cart
                    add_res = await session.call_tool(
                        "add_to_cart", {"dish_id": safe_dish["id"], "quantity": 1}
                    )
                    assert not add_res.isError

                    # 4. view_cart
                    cart_res = await session.call_tool("view_cart", {})
                    assert not cart_res.isError
                    cdata = _parse_tool_output(cart_res)
                    assert cdata["item_count"] == 1
                    assert cdata["total"] == safe_dish["price"]

                    # Forged confirmation must fail
                    bad_place = await session.call_tool(
                        "place_order", {"confirmation_id": "fake-id-123"}
                    )
                    assert bad_place.isError

                    # 5. preview_order
                    prev_res = await session.call_tool("preview_order", {})
                    assert not prev_res.isError
                    pdata = _parse_tool_output(prev_res)
                    cid = pdata["confirmation_id"]
                    assert cid

                    # 6. place_order
                    place_res = await session.call_tool(
                        "place_order", {"confirmation_id": cid}
                    )
                    assert not place_res.isError
                    odata = _parse_tool_output(place_res)
                    order_id = odata["order_id"]
                    assert odata["status"] == "PLACED"

                    # 7. track_order
                    track_res = await session.call_tool("track_order", {"order_id": order_id})
                    assert not track_res.isError
                    tdata = _parse_tool_output(track_res)
                    assert tdata["order_id"] == order_id
                    assert tdata["status"] == "PLACED"

                    # 8. cancel_order
                    cancel_res = await session.call_tool("cancel_order", {"order_id": order_id})
                    assert not cancel_res.isError
                    xdata = _parse_tool_output(cancel_res)
                    assert xdata["status"] == "CANCELLED"

    asyncio.run(run_flow())
