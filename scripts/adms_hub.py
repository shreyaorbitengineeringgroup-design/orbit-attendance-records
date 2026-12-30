#!/usr/bin/env python3
"""
ADMS Cloud Push Fan-Out Hub -> Odoo (hr.attendance) + Orbit Attendance
Standalone, zero-touch replacement for adms_to_odoo.py (run alongside it during testing).

Features:
- Receives ZKTeco / eSSL ADMS Cloud Push requests on /iclock/cdata, /iclock/getrequest, /iclock/devicecmd
- Immediately persists ATTLOG punch events into a durable local SQLite outbox queue
- Deduplicates punches via UNIQUE(device_sn, bio_id, punch_ts)
- Replies OK: <count> to the biometric terminal immediately (never blocks on downstream APIs)
- Strictly ignores biometric template/face/fingerprint tables (BIODATA, BIOPHOTO, TEMPLATE, FP, FACE)
- Two completely isolated background worker threads retry independently with exponential backoff:
  * Worker A: Odoo JSON-2 API (hr.attendance)
  * Worker B: Orbit Attendance ADMS endpoint (/iclock/cdata)
- Forwards device handshakes/heartbeats to Orbit so device connectivity stays "Online" in real time

Dependencies: pip3 install requests
"""

import os
import sqlite3
import threading
import time
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

import requests

# ==================== CONFIGURATION ====================
LISTEN_HOST = os.getenv("ADMS_LISTEN_HOST", "127.0.0.1")
LISTEN_PORT = int(os.getenv("ADMS_LISTEN_PORT", "8081"))
DB_PATH = os.getenv("ADMS_OUTBOX_DB", os.path.join(os.path.dirname(os.path.abspath(__file__)), "adms_outbox.sqlite3"))

# Target A: Odoo
ODOO_ENABLED = os.getenv("ODOO_ENABLED", "true").lower() in ("true", "1", "yes")
ODOO_URL = os.getenv("ODOO_URL", "https://aismartsys.in").rstrip("/")
ODOO_DB = os.getenv("ODOO_DB", "orbit_odoo")
ODOO_API_KEY = os.getenv("ODOO_API_KEY", "").strip()

# Target B: Orbit Attendance
ORBIT_ENABLED = os.getenv("ORBIT_ENABLED", "true").lower() in ("true", "1", "yes")
ORBIT_ADMS_BASE = os.getenv("ORBIT_ADMS_BASE", "http://127.0.0.1:8082").rstrip("/")
ORBIT_DEVICE_TOKEN = os.getenv("ORBIT_DEVICE_TOKEN", "").strip()

WORKER_POLL_SECONDS = int(os.getenv("WORKER_POLL_SECONDS", "5"))
MAX_BACKOFF_SECONDS = int(os.getenv("MAX_BACKOFF_SECONDS", "300"))

IST = timezone(timedelta(hours=5, minutes=30))
IGNORED_TABLES = {"BIODATA", "BIOPHOTO", "USERPIC", "TEMPLATE", "FP", "FACE"}

db_lock = threading.Lock()
# =======================================================


def init_db():
    with db_lock:
        conn = sqlite3.connect(DB_PATH)
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS outbox (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                device_sn TEXT NOT NULL,
                bio_id TEXT NOT NULL,
                punch_ts TEXT NOT NULL,
                direction TEXT DEFAULT '255',
                raw_line TEXT NOT NULL,
                odoo_status TEXT NOT NULL DEFAULT 'PENDING',
                odoo_retries INTEGER NOT NULL DEFAULT 0,
                odoo_next_retry REAL NOT NULL DEFAULT 0,
                odoo_error TEXT DEFAULT '',
                orbit_status TEXT NOT NULL DEFAULT 'PENDING',
                orbit_retries INTEGER NOT NULL DEFAULT 0,
                orbit_next_retry REAL NOT NULL DEFAULT 0,
                orbit_error TEXT DEFAULT '',
                created_at TEXT NOT NULL,
                UNIQUE(device_sn, bio_id, punch_ts)
            )
            """
        )
        conn.commit()
        conn.close()


def enqueue_punches(device_sn, lines):
    now_iso = datetime.now(IST).isoformat()
    initial_odoo = "PENDING" if ODOO_ENABLED else "SKIPPED"
    initial_orbit = "PENDING" if ORBIT_ENABLED else "SKIPPED"
    accepted = 0

    with db_lock:
        conn = sqlite3.connect(DB_PATH)
        for line in lines:
            parts = line.split("\t") if "\t" in line else line.split()
            if len(parts) < 2:
                continue
            bio_id = parts[0].strip()
            if len(parts) >= 3 and "-" in parts[1] and ":" in parts[2]:
                ts_str = f"{parts[1].strip()} {parts[2].strip()}"
                status_idx = 3
            else:
                ts_str = parts[1].strip()
                status_idx = 2

            try:
                datetime.strptime(ts_str, "%Y-%m-%d %H:%M:%S")
            except ValueError:
                continue

            direction = parts[status_idx].strip() if len(parts) > status_idx else "255"
            try:
                conn.execute(
                    """
                    INSERT INTO outbox (device_sn, bio_id, punch_ts, direction, raw_line, odoo_status, orbit_status, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (device_sn, bio_id, ts_str, direction, line[:500], initial_odoo, initial_orbit, now_iso),
                )
                accepted += 1
            except sqlite3.IntegrityError:
                # Duplicate punch already queued
                pass
        conn.commit()
        conn.close()
    return accepted


# ==================== ODOO WORKER ====================
def odoo_call(model, method, body):
    if not ODOO_API_KEY:
        raise RuntimeError("ODOO_API_KEY environment variable is missing")
    url = f"{ODOO_URL}/json/2/{model}/{method}"
    headers = {
        "Authorization": f"bearer {ODOO_API_KEY}",
        "Content-Type": "application/json",
        "X-Odoo-Database": ODOO_DB,
    }
    resp = requests.post(url, headers=headers, json=body, timeout=15)
    if not resp.ok:
        raise RuntimeError(f"Odoo API {resp.status_code}: {resp.text[:300]}")
    return resp.json()


def send_to_odoo(bio_id, punch_ts_str):
    punch_dt_ist = datetime.strptime(punch_ts_str, "%Y-%m-%d %H:%M:%S").replace(tzinfo=IST)
    emp_ids = odoo_call("hr.employee", "search", {
        "domain": [["barcode", "=", bio_id]],
        "limit": 1,
    })
    if not emp_ids:
        print(f"[ODOO SKIP] No employee with Barcode '{bio_id}'", flush=True)
        return

    emp_id = emp_ids[0]
    punch_utc = punch_dt_ist.astimezone(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")

    # Deduplicate exact timestamp in Odoo
    dup = odoo_call("hr.attendance", "search", {
        "domain": [
            ["employee_id", "=", emp_id],
            "|", ["check_in", "=", punch_utc], ["check_out", "=", punch_utc],
        ],
        "limit": 1,
    })
    if dup:
        return

    open_att = odoo_call("hr.attendance", "search_read", {
        "domain": [["employee_id", "=", emp_id], ["check_out", "=", False]],
        "fields": ["id", "check_in"],
        "order": "check_in desc",
        "limit": 1,
    })

    if not open_att:
        odoo_call("hr.attendance", "create", {
            "vals_list": [{"employee_id": emp_id, "check_in": punch_utc}],
        })
        print(f"[ODOO IN] Bio {bio_id} @ {punch_ts_str}", flush=True)
    else:
        check_in_dt = datetime.strptime(open_att[0]["check_in"], "%Y-%m-%d %H:%M:%S").replace(tzinfo=timezone.utc)
        if (punch_dt_ist.astimezone(timezone.utc) - check_in_dt).total_seconds() > 60:
            odoo_call("hr.attendance", "write", {
                "ids": [open_att[0]["id"]],
                "vals": {"check_out": punch_utc},
            })
            print(f"[ODOO OUT] Bio {bio_id} @ {punch_ts_str}", flush=True)


# ==================== ORBIT WORKER ====================
def send_to_orbit(device_sn, raw_line):
    url = f"{ORBIT_ADMS_BASE}/iclock/cdata"
    params = {"SN": device_sn, "table": "ATTLOG"}
    headers = {"Content-Type": "text/plain; charset=utf-8"}
    if ORBIT_DEVICE_TOKEN:
        headers["X-Device-Token"] = ORBIT_DEVICE_TOKEN

    resp = requests.post(url, params=params, headers=headers, data=(raw_line + "\n").encode("utf-8"), timeout=15)
    if not resp.ok:
        raise RuntimeError(f"Orbit API {resp.status_code}: {resp.text[:300]}")
    print(f"[ORBIT OK] SN={device_sn} -> {resp.text.strip()}", flush=True)


def forward_heartbeat_to_orbit(path, sn):
    if not ORBIT_ENABLED or not sn:
        return

    def _ping():
        try:
            headers = {}
            if ORBIT_DEVICE_TOKEN:
                headers["X-Device-Token"] = ORBIT_DEVICE_TOKEN
            endpoint = "/iclock/getrequest" if path.endswith("getrequest") or path.endswith("getrequest.aspx") else "/iclock/cdata"
            requests.get(f"{ORBIT_ADMS_BASE}{endpoint}", params={"SN": sn}, headers=headers, timeout=5)
        except Exception:
            pass

    threading.Thread(target=_ping, daemon=True).start()


def _backoff(retries):
    return min(MAX_BACKOFF_SECONDS, 10 * (2 ** min(retries, 5)))


def worker_loop(target_name):
    status_col = f"{target_name}_status"
    retries_col = f"{target_name}_retries"
    next_retry_col = f"{target_name}_next_retry"
    error_col = f"{target_name}_error"

    print(f"[WORKER] Started independent {target_name.upper()} worker.", flush=True)
    while True:
        try:
            now_ts = time.time()
            with db_lock:
                conn = sqlite3.connect(DB_PATH)
                rows = conn.execute(
                    f"""
                    SELECT id, device_sn, bio_id, punch_ts, raw_line, {retries_col}
                    FROM outbox
                    WHERE {status_col} = 'PENDING' AND {next_retry_col} <= ?
                    ORDER BY id ASC
                    LIMIT 50
                    """,
                    (now_ts,),
                ).fetchall()
                conn.close()

            for row_id, device_sn, bio_id, punch_ts, raw_line, retries in rows:
                try:
                    if target_name == "odoo":
                        send_to_odoo(bio_id, punch_ts)
                    else:
                        send_to_orbit(device_sn, raw_line)

                    with db_lock:
                        conn = sqlite3.connect(DB_PATH)
                        conn.execute(
                            f"UPDATE outbox SET {status_col}='SENT', {error_col}='' WHERE id=?",
                            (row_id,),
                        )
                        conn.commit()
                        conn.close()
                except Exception as exc:
                    delay = _backoff(retries)
                    print(f"[{target_name.upper()} RETRY] id={row_id} in {delay}s: {exc}", flush=True)
                    with db_lock:
                        conn = sqlite3.connect(DB_PATH)
                        conn.execute(
                            f"""
                            UPDATE outbox
                            SET {retries_col}=?, {next_retry_col}=?, {error_col}=?
                            WHERE id=?
                            """,
                            (retries + 1, time.time() + delay, str(exc)[:300], row_id),
                        )
                        conn.commit()
                        conn.close()
        except Exception as outer_exc:
            print(f"[{target_name.upper()} LOOP ERROR] {outer_exc}", flush=True)

        time.sleep(WORKER_POLL_SECONDS)


# ==================== HTTP SERVER ====================
class ADMSHubHandler(BaseHTTPRequestHandler):
    def _send_text(self, text, code=200):
        data = text.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        parsed = urlparse(self.path)
        qs = parse_qs(parsed.query)
        sn = (qs.get("SN") or qs.get("sn") or ["UNKNOWN"])[0].strip()

        forward_heartbeat_to_orbit(parsed.path, sn)

        if parsed.path.endswith("/iclock/cdata") or parsed.path.endswith("/iclock/cdata.aspx"):
            reply = (
                f"GET OPTION FROM: {sn}\n"
                "Stamp=9999\n"
                "ATTLOGStamp=None\n"
                "OPERLOGStamp=9999\n"
                "ErrorDelay=30\n"
                "Delay=10\n"
                "TransTimes=00:00;14:05\n"
                "TransInterval=1\n"
                "TransFlag=TransData AttLog\n"
                "TimeZone=5.5\n"
                "Realtime=1\n"
                "Encrypt=0\n"
            )
            self._send_text(reply)
            return

        self._send_text("OK\n")

    def do_POST(self):
        parsed = urlparse(self.path)
        qs = parse_qs(parsed.query)
        sn = (qs.get("SN") or qs.get("sn") or ["UNKNOWN"])[0].strip()
        table = (qs.get("table") or [""])[0].upper()

        length = int(self.headers.get("Content-Length", "0"))
        body = self.rfile.read(length).decode("utf-8", errors="ignore")

        if table in IGNORED_TABLES:
            self._send_text("OK: 0\n")
            return

        if (parsed.path.endswith("/iclock/cdata") or parsed.path.endswith("/iclock/cdata.aspx")) and (not table or table == "ATTLOG"):
            lines = [ln.strip() for ln in body.splitlines() if ln.strip()]
            queued = enqueue_punches(sn, lines)
            print(f"[ADMS] SN={sn} lines={len(lines)} new_queued={queued}", flush=True)
            self._send_text(f"OK: {len(lines)}\n")
            return

        self._send_text("OK\n")

    def log_message(self, fmt, *args):
        print(f"[HTTP] {self.address_string()} - {fmt % args}", flush=True)


def main():
    init_db()
    if ODOO_ENABLED:
        threading.Thread(target=worker_loop, args=("odoo",), daemon=True).start()
    if ORBIT_ENABLED:
        threading.Thread(target=worker_loop, args=("orbit",), daemon=True).start()

    print(
        f"ADMS Fan-Out Hub listening on http://{LISTEN_HOST}:{LISTEN_PORT} "
        f"(Odoo={ODOO_ENABLED}, Orbit={ORBIT_ENABLED}, Outbox={DB_PATH})",
        flush=True,
    )
    ThreadingHTTPServer((LISTEN_HOST, LISTEN_PORT), ADMSHubHandler).serve_forever()


if __name__ == "__main__":
    main()
