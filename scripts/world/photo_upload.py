"""Upload the photo map patches (see photo_patches.py) to the map host: Workers KV bundles,
served by the Worker in maps-host/. Only bundles that changed since the last upload are sent
(the free plan allows 1,000 KV writes a day; a full upload is about 450).

Usage: CF_ACCOUNT=<account id> python scripts/world/photo_upload.py <out> [namespace-title]
The Cloudflare token is added by the cloud environment's network proxy (Authorization header).
"""

import base64
import hashlib
import json
import os
import struct
import sys
from pathlib import Path

import requests

API = "https://api.cloudflare.com/client/v4"
PREFIX = os.environ.get("PREFIX", "")  # "next/": a separate list (see photo_airport.py)
HDR = {"Authorization": "Bearer proxy-injected"}


def bundle_key(rel):
    """Must match bundleKey() in maps-host/src/index.ts."""
    d, _, name = rel.rpartition("/")
    if name.endswith(".glb") and d.endswith("/b"):
        return f"{d}/{name.rsplit('_', 1)[0]}", name
    return d or "/", name


def main():
    out = Path(sys.argv[1])
    title = sys.argv[2] if len(sys.argv) > 2 else "playnes-maps"
    acct = os.environ["CF_ACCOUNT"]
    s = requests.Session()
    s.headers.update(HDR)
    ns = [n for n in s.get(f"{API}/accounts/{acct}/storage/kv/namespaces", params={"per_page": 100}).json()["result"] if n["title"] == title]
    nsid = ns[0]["id"] if ns else s.post(f"{API}/accounts/{acct}/storage/kv/namespaces", json={"title": title}).json()["result"]["id"]
    print("namespace", nsid)
    groups = {}
    for d, _, fs in os.walk(out):
        if "_raw" in Path(d).parts:
            continue
        for f in sorted(fs):
            if f.endswith((".tmp", ".log")) or f.startswith((".", "_")):
                continue
            rel = os.path.relpath(os.path.join(d, f), out).replace(os.sep, "/")
            key, name = bundle_key(rel)
            key = (PREFIX + ("" if key == "/" else key)).rstrip("/") if PREFIX else key
            groups.setdefault(key, []).append((name, os.path.join(d, f)))
    manifest_f = out / ".uploaded.json"
    done = json.loads(manifest_f.read_text()) if manifest_f.exists() else {}
    if done.get("_ns") != nsid:
        done = {"_ns": nsid}
    batch, batch_bytes, sent = [], 0, 0

    def flush():
        nonlocal batch, batch_bytes, sent
        if not batch:
            return
        r = s.put(f"{API}/accounts/{acct}/storage/kv/namespaces/{nsid}/bulk", json=[{"key": k, "value": v, "base64": True} for k, v, _ in batch], timeout=600)
        r.raise_for_status()
        assert r.json()["success"], r.text[:300]
        for k, _, h in batch:
            done[k] = h
        sent += len(batch)
        manifest_f.write_text(json.dumps(done))
        print(f"  sent {sent} bundles", flush=True)
        batch, batch_bytes = [], 0

    for key, files in sorted(groups.items()):
        index, blobs, off = {}, [], 0
        for name, path in files:
            data = Path(path).read_bytes()
            index[name] = [off, len(data)]
            blobs.append(data)
            off += len(data)
        js = json.dumps(index, separators=(",", ":")).encode()
        value = struct.pack("<I", len(js)) + js + b"".join(blobs)
        assert len(value) < 25 * 1024 * 1024, key
        h = hashlib.sha1(value).hexdigest()
        if done.get(key) == h:
            continue
        b64 = base64.b64encode(value).decode()
        batch.append((key, b64, h))
        batch_bytes += len(b64)
        if batch_bytes > 60e6:
            flush()
    flush()
    print(f"{len(groups)} bundles, {sent} uploaded; namespace id {nsid}")


if __name__ == "__main__":
    main()
