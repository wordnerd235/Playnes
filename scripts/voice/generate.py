"""Generate voice-line audio with Google Cloud Text-to-Speech (Chirp 3 HD voices).

Reads scripts/voice/lines.json (from collect-lines.mjs) and writes
public/audio/voice/<id>.mp3 plus public/audio/voice/manifest.json.

Needs an API key for texttospeech.googleapis.com. In the cloud session it's a network secret
(the proxy adds the X-Goog-Api-Key header); elsewhere, set GOOGLE_TTS_KEY.
Run:  python3 scripts/voice/generate.py [--force] [--jobs 4]
(Until Dec 2026 the lines came from Kokoro; see git history for that version.)
"""

import argparse
import base64
import json
import os
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "public" / "audio" / "voice"

# Co-pilot: warm and clear. Tower: a different voice, band-limited like a real radio.
# (Chosen by the owner from samples, Dec 2026.)
VOICES = {
    "copilot": {"voice": "en-US-Chirp3-HD-Aoede", "radio": False},
    "tower": {"voice": "en-US-Chirp3-HD-Charon", "radio": True},
}
API = "https://texttospeech.googleapis.com/v1/text:synthesize"


def synthesize(text: str, voice: str) -> bytes:
    """WAV bytes (24 kHz, 16-bit) for one line, retrying when Google asks us to slow down."""
    body = json.dumps({
        "input": {"text": text},
        "voice": {"languageCode": "en-US", "name": voice},
        "audioConfig": {"audioEncoding": "LINEAR16", "sampleRateHertz": 24000},
    }).encode()
    headers = {"Content-Type": "application/json", "Referer": "https://wordnerd235.github.io/Playnes/",
               "X-Goog-Api-Key": os.environ.get("GOOGLE_TTS_KEY", "from-network")}
    for attempt in range(8):
        try:
            req = urllib.request.Request(API, data=body, headers=headers)
            with urllib.request.urlopen(req, timeout=60) as r:
                return base64.b64decode(json.load(r)["audioContent"])
        except urllib.error.HTTPError as e:
            if e.code not in (429, 500, 503) or attempt == 7:
                raise RuntimeError(f"{e.code}: {e.read()[:300]!r}") from e
        except (urllib.error.URLError, TimeoutError):
            if attempt == 7:
                raise
        time.sleep(2 ** attempt)
    raise RuntimeError("unreachable")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--force", action="store_true", help="regenerate every line")
    ap.add_argument("--jobs", type=int, default=4, help="lines made at once")
    ap.add_argument("--only", help="comma-separated line ids (a sample); the manifest is left alone")
    args = ap.parse_args()

    lines = json.loads((ROOT / "scripts" / "voice" / "lines.json").read_text())
    OUT.mkdir(parents=True, exist_ok=True)
    manifest_path = OUT / "manifest.json"
    manifest = json.loads(manifest_path.read_text()) if manifest_path.exists() else {}

    made = 0
    # A line only one airport uses lives in that airport's folder (the offline download takes
    # only the airports it covers). The missing ones are listed first, so shards split the same list.
    missing = []
    for line in lines:
        name = f"{line['group']}/{line['id']}.mp3" if line.get("group") else f"{line['id']}.mp3"
        if (OUT / name).exists() and not args.force:
            manifest[line["id"]] = name
        else:
            missing.append((line, name))
    only = set(args.only.split(",")) if args.only else None
    if only:
        missing = [(l, n) for l, n in ((l, f"{l['group']}/{l['id']}.mp3" if l.get("group") else f"{l['id']}.mp3") for l in lines) if l["id"] in only]

    def make(item) -> str:
        line, name = item
        target = OUT / name
        target.parent.mkdir(parents=True, exist_ok=True)
        cfg = VOICES[line["who"]]
        wav = synthesize(line["speak"], cfg["voice"])
        with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
            tmp.write(wav)
        filters = ["silenceremove=start_periods=1:start_threshold=-45dB"]
        if cfg["radio"]:
            filters += ["highpass=f=320", "lowpass=f=3200", "acompressor=threshold=-18dB:ratio=4", "volume=1.6"]
        filters += ["loudnorm=I=-16:TP=-1.5:LRA=11", "apad=pad_dur=0.15"]
        # The hundreds of airports' own lines are a little smaller (the tower's radio voice has
        # nothing above 3.2 kHz anyway); the game's main lines keep the original quality.
        rate = "56k" if not line.get("group") else ("32k" if cfg["radio"] else "40k")
        subprocess.run(
            ["ffmpeg", "-nostdin", "-y", "-loglevel", "error", "-i", tmp.name, "-af", ",".join(filters),
             "-ac", "1", "-ar", "24000", "-codec:a", "libmp3lame", "-b:a", rate, "-f", "mp3", str(target) + ".part"],
            check=True, stdin=subprocess.DEVNULL, timeout=120,
        )
        # (Renamed only once finished: a run that's stopped never leaves half a file behind.)
        Path(str(target) + ".part").replace(target)
        Path(tmp.name).unlink(missing_ok=True)
        return name

    with ThreadPoolExecutor(max_workers=args.jobs) as pool:
        for (line, _), name in zip(missing, pool.map(make, missing)):
            manifest[line["id"]] = name
            made += 1
            if made % 100 == 0 or only:
                print(f"{made}/{len(missing)} [{line['who']}] {line['text']}", flush=True)

    if only:
        print(f"made {made} sample files")
        return 0
    # Drop entries for lines that no longer exist.
    ids = {l["id"] for l in lines}
    manifest = {k: v for k, v in manifest.items() if k in ids}
    manifest_path.write_text(json.dumps(manifest, indent=0, sort_keys=True))
    print(f"made {made} new files, {len(manifest)} lines in manifest")
    return 0


if __name__ == "__main__":
    sys.exit(main())
