#!/usr/bin/env python3
"""
eSSL / ZKTeco X2008 -> Orbit Attendance Sync Bridge
Reads punches from the local biometric terminal (192.168.1.202:4370)
and pushes them to Orbit Attendance (/iclock/cdata?SN=...&table=ATTLOG).

Does NOT touch Odoo or zk_last_sync.json.
"""

import argparse
import json
import os
import time
from datetime import datetime, timedelta, timezone

import requests
from zk import ZK

DEVICE_IP = os.getenv("ZK_DEVICE_IP", "192.168.1.202")
DEVICE_PORT = int(os.getenv("ZK_DEVICE_PORT", "4370"))
COMM_KEY = int(os.getenv("ZK_COMM_KEY", "0"))
DEVICE_SN = os.getenv("ORBIT_DEVICE_SN", "ORBIT-DEV-001")

ORBIT_ADMS_URL = os.getenv("ORBIT_ADMS_URL", "http://127.0.0.1:11568/iclock/cdata")
ORBIT_DEVICE_TOKEN = os.getenv("ORBIT_DEVICE_TOKEN", "").strip()

IST = timezone(timedelta(hours=5, minutes=30))
STATE_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "orbit_last_sync.json")
POLL_SECONDS = int(os.getenv("ORBIT_POLL_SECONDS", "60"))


def load_last_sync(days_back=0):
    if os.path.exists(STATE_FILE):
        with open(STATE_FILE, "r", encoding="utf-8") as f:
            return datetime.fromisoformat(json.load(f)["last_time"])
    now_ist = datetime.now(IST) - timedelta(days=days_back)
    return now_ist.replace(hour=0, minute=0, second=0, microsecond=0)


def save_last_sync(dt):
    with open(STATE_FILE, "w", encoding="utf-8") as f:
        json.dump({"last_time": dt.isoformat()}, f)


def fetch_punches(since_dt):
    zk = ZK(DEVICE_IP, port=DEVICE_PORT, timeout=10, password=COMM_KEY, force_udp=False, ommit_ping=True)
    conn = zk.connect()
    try:
        logs = conn.get_attendance() or []
        events = []
        for log in logs:
            punch_dt = log.timestamp.replace(tzinfo=IST)
            if punch_dt > since_dt:
                events.append((str(log.user_id).strip(), punch_dt, getattr(log, "status", 0)))
        events.sort(key=lambda x: x[1])
        return events
    finally:
        conn.disconnect()


def push_to_orbit(events):
    if not events:
        return 0
    lines = [
        f"{bio_id}\t{punch_dt.strftime('%Y-%m-%d %H:%M:%S')}\t{status}\t1\t0"
        for bio_id, punch_dt, status in events
    ]
    headers = {"Content-Type": "text/plain; charset=utf-8"}
    if ORBIT_DEVICE_TOKEN:
        headers["X-Device-Token"] = ORBIT_DEVICE_TOKEN

    resp = requests.post(
        ORBIT_ADMS_URL,
        params={"SN": DEVICE_SN, "table": "ATTLOG"},
        headers=headers,
        data="\n".join(lines).encode("utf-8"),
        timeout=20,
    )
    resp.raise_for_status()
    return resp.text.strip()


def sync_once(days_back=0):
    since_dt = load_last_sync(days_back=days_back)
    events = fetch_punches(since_dt)
    if not events:
        print(f"[{datetime.now(IST).strftime('%H:%M:%S')}] No new punches since {since_dt.strftime('%Y-%m-%d %H:%M:%S')}", flush=True)
        return
    result = push_to_orbit(events)
    save_last_sync(events[-1][1])
    print(f"[{datetime.now(IST).strftime('%H:%M:%S')}] Pushed {len(events)} punches -> Orbit replied: {result}", flush=True)


def main():
    parser = argparse.ArgumentParser(description="Sync ZKTeco/eSSL punches to Orbit Attendance")
    parser.add_argument("--once", action="store_true", help="Run one sync and exit")
    parser.add_argument("--days-back", type=int, default=0, help="If no state file, fetch from N days ago")
    args = parser.parse_args()

    if args.once:
        sync_once(days_back=args.days_back)
        return

    print(f"ZKTeco -> Orbit Sync started (Device={DEVICE_IP}:{DEVICE_PORT}, Orbit={ORBIT_ADMS_URL}, SN={DEVICE_SN})", flush=True)
    while True:
        try:
            sync_once(days_back=args.days_back)
        except Exception as exc:
            print(f"[ERROR] {exc}", flush=True)
        time.sleep(POLL_SECONDS)


if __name__ == "__main__":
    main()
