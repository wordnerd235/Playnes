"""Send areas in pieces (photo_split.py) to Cloudflare R2, where the maps worker reads them (areas/ in the private bucket).

Usage: CLOUDFLARE_ACCOUNT_ID=<id> [CAP_GB=9] python scripts/world/photo_r2.py <out folder>
Only files that changed are sent; the list (patches.json) goes last, so the game never sees an area before its files.
It refuses to go past CAP_GB in the whole bucket (R2 is free up to 10 GB; then $0.015 per GB a month).
The token is added by the cloud environment's network.
"""

import hashlib
import json
import os
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import quote

import requests

ACCT = os.environ["CLOUDFLARE_ACCOUNT_ID"]
API = f"https://api.cloudflare.com/client/v4/accounts/{ACCT}/r2/buckets/playnes-maps/objects"
CAP = float(os.environ.get("CAP_GB", 9)) * 1e9
local = threading.local()


def call(method, url, **kw):
    if not hasattr(local, "s"):
        local.s = requests.Session()
        local.s.headers["Authorization"] = "Bearer proxy-injected"
    for i in range(6):
        try:
            r = local.s.request(method, url, timeout=300, **kw)
            if r.status_code < 400:
                return r
            why = f"{r.status_code} {r.text[:200]}"
            if r.status_code not in (408, 429) and r.status_code < 500:
                break
        except requests.RequestException as e:
            why = type(e).__name__
        time.sleep(2**i)
    raise SystemExit(f"R2: {why}".replace(ACCT, "ACCOUNT"))


def main():
    out = Path(sys.argv[1])
    there, cursor = {}, ""
    while True:
        j = call("GET", f"{API}?per_page=1000{cursor}").json()
        for o in j["result"]:
            there[o["key"]] = (int(o["size"]), o.get("etag", "").strip('"'))
        info = j.get("result_info") or {}
        if not info.get("is_truncated"):
            break
        cursor = f"&cursor={quote(info['cursor'])}"
    files = sorted((p for p in out.rglob("*") if p.is_file() and not p.name.startswith(".")), key=lambda p: p.name == "patches.json")
    todo, total = [], sum(v[0] for v in there.values())
    for p in files:
        key, size = f"areas/{p.relative_to(out).as_posix()}", p.stat().st_size
        had = there.get(key)
        if had and had[0] == size and had[1] == hashlib.md5(p.read_bytes()).hexdigest():
            continue
        total += size - (had[0] if had else 0)
        todo.append((key, p))
    print(f"{len(files)} files, {len(todo)} to send; the bucket will hold {total / 1e9:.2f} GB", flush=True)
    if total > CAP:
        raise SystemExit(f"Stopped: that is over {CAP / 1e9:.0f} GB")
    lists = [t for t in todo if t[1].name == "patches.json"]
    done = 0
    with ThreadPoolExecutor(12) as ex:
        for _ in ex.map(lambda t: call("PUT", f"{API}/{quote(t[0], safe='/')}", data=t[1].read_bytes()), [t for t in todo if t not in lists]):
            done += 1
            if done % 250 == 0:
                print(f"  {done} sent", flush=True)
    for key, p in lists:
        call("PUT", f"{API}/{key}", data=p.read_bytes())
    print("done")


if __name__ == "__main__":
    main()
