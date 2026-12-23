"""Keeps the finished photo-map tiles in Cloudflare R2 (private bucket), so a cleared build machine loses nothing.

  python r2_store.py save US      sends what isn't there yet, packed in tars of about 100 MB
  python r2_store.py load US      brings everything back to an empty machine

CLOUDFLARE_ACCOUNT_ID must be set (never in the repo); the token is added by the cloud environment's network.
It refuses to go past CAP: R2 is free up to 10 GB.
"""
import io, json, os, subprocess, sys, tarfile, time
from pathlib import Path

BUCKET, PREFIX = "playnes-maps", "build/us-z12/"
CAP = 9 * 10**9
PACK = 100 * 10**6
API = f"https://api.cloudflare.com/client/v4/accounts/{os.environ['CLOUDFLARE_ACCOUNT_ID']}/r2/buckets"


def curl(*args, data=None):
    r = subprocess.run(["curl", "-sS", "--fail-with-body", "--retry", "4", "--retry-all-errors", "-m", "600", "-H", "Authorization: Bearer proxy-injected", *args], input=data, capture_output=True)
    if r.returncode:
        raise SystemExit(f"R2: {r.stdout[:300]!r} {r.stderr[:300]!r}".replace(os.environ["CLOUDFLARE_ACCOUNT_ID"], "ACCOUNT"))
    return r.stdout


def listing():
    out, cursor = [], ""
    while True:
        j = json.loads(curl(f"{API}/{BUCKET}/objects?per_page=1000{cursor}"))
        out += j["result"]
        info = j.get("result_info") or {}
        if not info.get("is_truncated"):
            return out
        cursor = f"&cursor={info['cursor']}"


def save(root):
    if BUCKET not in [b["name"] for b in json.loads(curl(API))["result"]["buckets"]]:
        curl("-X", "POST", API, "-H", "Content-Type: application/json", "--data", json.dumps({"name": BUCKET}))
        print("made the bucket")
    there = listing()
    used = sum(int(o["size"]) for o in there)
    log = root / "sent.json"
    sent = set(json.loads(log.read_text())) if log.exists() else set()
    # (Markers of finished blocks first, so that no marker goes up without its tiles; the newest files may still be being written.)
    marks = [p for p in (root / "done").iterdir()]
    old = time.time() - 60
    tiles = [p for p in (root / "12").rglob("*") if p.is_file() and p.stat().st_mtime < old]
    todo = [p for p in sorted(tiles) + marks if p.is_file() and p.stat().st_mtime < old and str(p.relative_to(root)) not in sent]
    n = sum(o["key"].startswith(PREFIX) for o in there)
    while todo:
        buf, names = io.BytesIO(), []
        with tarfile.open(fileobj=buf, mode="w") as t:
            while todo and buf.tell() < PACK:
                p = todo.pop(0)
                t.add(p, str(p.relative_to(root)))
                names.append(str(p.relative_to(root)))
        body = buf.getvalue()
        if used + len(body) > CAP:
            raise SystemExit(f"Stopped: {used / 1e9:.1f} GB stored, the free amount is 10 GB")
        n += 1
        curl("-X", "PUT", f"{API}/{BUCKET}/objects/{PREFIX}part-{n:04d}.tar", "-H", "Content-Type: application/x-tar", "--data-binary", "@-", data=body)
        used += len(body)
        sent |= set(names)
        log.write_text(json.dumps(sorted(sent)))
        print(f"part {n}: {len(names)} files, {len(body) / 1e6:.0f} MB", flush=True)
    print(f"{used / 1e9:.2f} GB in the bucket")


def load(root):
    root.mkdir(parents=True, exist_ok=True)
    names = []
    for o in sorted(o["key"] for o in listing() if o["key"].startswith(PREFIX)):
        with tarfile.open(fileobj=io.BytesIO(curl(f"{API}/{BUCKET}/objects/{o}"))) as t:
            t.extractall(root, filter="data")
            names += t.getnames()
        print(o, flush=True)
    (root / "sent.json").write_text(json.dumps(sorted(set(names))))


if __name__ == "__main__":
    {"save": save, "load": load}[sys.argv[1]](Path(sys.argv[2]))
