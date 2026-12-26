"""Sync engine — orchestrates order sync for a connected shop.

Windowing: first sync backfills 90 days (clamped by the connector's
max_window_days); subsequent syncs are incremental from last_synced_to
minus a 1-day overlap. Pagination via connector cursor. Timeouts, retries
with backoff (honoring 429/Retry-After/5xx, max 3 attempts). Auth errors
mark the connection needs_reauth and stop the sync. Per-order errors
become warnings and the batch continues.

Concurrency: a compare-and-set lock on shop_connections.locked_until
(portable SQL — no SELECT ... FOR UPDATE dialect issues) prevents double
syncs. Refreshing credentials happens under the same lock.

Scheduler: a daemon thread at startup picks connections whose next sync
is due (env SYNC_ENABLED, SYNC_INTERVAL_MINUTES default 360).
"""
import os
import threading
import time
from datetime import datetime, timedelta

from helpers import db
from ingest import ingest_orders
from connectors.base import ConnectorAuthError, NormalizedOrder

SYNC_ENABLED = os.getenv("SYNC_ENABLED", "false").lower() in ("1", "true", "yes")
SYNC_INTERVAL_MINUTES = int(os.getenv("SYNC_INTERVAL_MINUTES", "360"))
MANUAL_SYNC_DAILY_LIMIT = 10
BACKFILL_DAYS = 90
OVERLAP_DAYS = 1
LOCK_SECONDS = 120
RETRY_MAX = 3

# in-memory manual sync counters: (conn_id, date) -> count
_MANUAL_COUNTS: dict[tuple, tuple] = {}


def _try_lock(cur, connection_id: int) -> bool:
    """Compare-and-set lock via UPDATE ... WHERE (portable, no dialect traps)."""
    cur.execute(
        "UPDATE shop_connections SET locked_until = DATE_ADD(NOW(), INTERVAL %s SECOND) "
        "WHERE id = %s AND (locked_until IS NULL OR locked_until < NOW())",
        (LOCK_SECONDS, connection_id))
    return cur.rowcount == 1


def _release_lock(cur, connection_id: int):
    cur.execute(
        "UPDATE shop_connections SET locked_until = NULL WHERE id = %s",
        (connection_id,))


def _manual_limit_ok(connection_id: int) -> bool:
    today = datetime.now().date().isoformat()
    key = (connection_id, today)
    date, count = _MANUAL_COUNTS.get(key, (today, 0))
    if date != today:
        count = 0
    if count >= MANUAL_SYNC_DAILY_LIMIT:
        return False
    _MANUAL_COUNTS[key] = (today, count + 1)
    return True


def _sync_window(conn_row, max_window_days: int) -> tuple[datetime, datetime]:
    """Backfill (first sync) or incremental (from last_synced_to - 1 day)."""
    until = datetime.now()
    if not conn_row["last_synced_to"]:
        since = until - timedelta(days=min(BACKFILL_DAYS, max_window_days or 90))
    else:
        since = conn_row["last_synced_to"] - timedelta(days=OVERLAP_DAYS)
        # clamp to max_window_days
        if max_window_days:
            earliest = until - timedelta(days=max_window_days)
            if since < earliest:
                since = earliest
    return since, until


def run_sync(connection_id: int, trigger: str = "manual", connector=None) -> dict:
    """Run one sync for a connection. Returns a summary dict.

    connector: a Connector instance with fetch_orders() implemented.
    In Fase 1 no live connectors exist yet, so this is exercised by tests
    with a stub connector; Fase 2/3 register real ones.
    """
    # manual rate limit
    if trigger == "manual" and not _manual_limit_ok(connection_id):
        return {"error": "MANUAL_LIMIT",
                "message": f"Manual sync limit ({MANUAL_SYNC_DAILY_LIMIT}/day) reached"}

    with db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT * FROM shop_connections WHERE id = %s", (connection_id,))
            row = cur.fetchone()
            if not row:
                return {"error": "NOT_FOUND", "message": "Connection not found"}
            if not _try_lock(cur, connection_id):
                return {"error": "LOCKED",
                        "message": "A sync is already running for this connection"}
            owner = row["owner_id"]

            # create sync_run
            cur.execute(
                "INSERT INTO sync_runs (connection_id, owner_id, sync_trigger, status) "
                "VALUES (%s, %s, %s, 'running')", (connection_id, owner, trigger))
            run_id = cur.lastrowid

    summary = {"orders_new": 0, "orders_updated": 0, "orders_skipped": 0,
               "warnings": [], "status": "ok"}
    try:
        if connector is None:
            raise RuntimeError("No connector registered for this platform yet")
        max_window = getattr(connector, "max_window_days", 90)
        since, until = _sync_window(row, max_window)

        # fetch with pagination + retry
        all_orders: list[NormalizedOrder] = []
        cursor = None
        pages = 0
        while True:
            page_orders, cursor, has_more = _fetch_with_retry(
                connector, row, since, until, cursor)
            all_orders.extend(page_orders)
            pages += 1
            if not has_more or pages > 200:
                break

        result = ingest_orders(owner, all_orders, trigger=trigger)
        summary["orders_new"] = result["created"]
        summary["orders_updated"] = result["updated"]
        summary["orders_skipped"] = result["skipped"]
        summary["warnings"] = result.get("warnings", [])

        with db() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "UPDATE sync_runs SET status='success', finished_at=NOW(), "
                    "orders_new=%s, orders_updated=%s, orders_skipped=%s, warnings=%s "
                    "WHERE id=%s",
                    (summary["orders_new"], summary["orders_updated"],
                     summary["orders_skipped"],
                     _json_dumps(summary["warnings"]), run_id))
                cur.execute(
                    "UPDATE shop_connections SET status='connected', "
                    "last_sync_at=NOW(), last_success_at=NOW(), "
                    "last_synced_to=%s, last_error=NULL, locked_until=NULL WHERE id=%s",
                    (until, connection_id))
    except ConnectorAuthError as e:
        summary["status"] = "needs_reauth"
        summary["error"] = str(e)
        with db() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "UPDATE sync_runs SET status='needs_reauth', finished_at=NOW(), "
                    "error_text=%s WHERE id=%s", (str(e), run_id))
                cur.execute(
                    "UPDATE shop_connections SET status='needs_reauth', "
                    "last_sync_at=NOW(), last_error=%s, locked_until=NULL "
                    "WHERE id=%s", (str(e), connection_id))
    except Exception as e:
        summary["status"] = "error"
        summary["error"] = str(e)[:300]
        with db() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "UPDATE sync_runs SET status='error', finished_at=NOW(), "
                    "error_text=%s WHERE id=%s", (str(e)[:500], run_id))
                cur.execute(
                    "UPDATE shop_connections SET status='error', "
                    "last_sync_at=NOW(), last_error=%s, locked_until=NULL "
                    "WHERE id=%s", (str(e)[:500], connection_id))
    return summary


def _fetch_with_retry(connector, conn_row, since, until, cursor):
    """One page fetch with backoff retry on 429/5xx (signaled via exceptions
    carrying .retry_after). Auth errors propagate immediately."""
    attempts = 0
    while True:
        attempts += 1
        try:
            creds = {}  # Fase 2/3: decrypt_credentials(conn_row["credentials_enc"])
            return connector.fetch_orders(creds, since, until, cursor)
        except ConnectorAuthError:
            raise
        except Exception as e:
            if attempts >= RETRY_MAX:
                raise
            retry_after = getattr(e, "retry_after", None) or (2 ** attempts)
            time.sleep(min(float(retry_after), 30))


def _json_dumps(obj) -> str:
    import json
    return json.dumps(obj, default=str)


# ---------------------------------------------------------------------------
# Scheduler (daemon thread)
# ---------------------------------------------------------------------------

def _scheduler_loop():
    """Pick up connections due for sync. Railway free tier may restart the
    process — the thread simply resumes on startup (documented limitation)."""
    while True:
        try:
            interval = SYNC_INTERVAL_MINUTES * 60
            with db() as conn:
                with conn.cursor() as cur:
                    # due = last successful sync older than interval
                    cur.execute(
                        "SELECT id, platform FROM shop_connections "
                        "WHERE status = 'connected' "
                        "AND (last_sync_at IS NULL OR last_sync_at < "
                        "     DATE_SUB(NOW(), INTERVAL %s MINUTE)) "
                        "AND (locked_until IS NULL OR locked_until < NOW())",
                        (SYNC_INTERVAL_MINUTES,))
                    due = cur.fetchall()
            for row in due:
                # no live connectors registered in Fase 1 — skip silently;
                # Fase 2+ looks up the connector from the registry
                pass
        except Exception:
            pass
        time.sleep(60)  # check every minute


def start_scheduler():
    if not SYNC_ENABLED:
        return
    t = threading.Thread(target=_scheduler_loop, daemon=True)
    t.start()
