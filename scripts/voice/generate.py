"""Generate voice-line audio with Kokoro (free, Apache-2.0 neural TTS).

Reads scripts/voice/lines.json (from collect-lines.mjs) and writes
public/audio/voice/<id>.mp3 plus public/audio/voice/manifest.json.
Lines that already have a file are skipped, so re-running only makes new lines.

Setup (once):  bash scripts/voice/setup-kokoro.sh <model-dir>
Run:           <venv>/bin/python scripts/voice/generate.py --model-dir <model-dir>

Family recordings can replace any file later: keep the same file name.
"""

import argparse
import json
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "public" / "audio" / "voice"

# Co-pilot: warm and clear. Tower: a different voice, band-limited like a real radio.
VOICES = {
    "copilot": {"voice": "af_heart", "speed": 0.95, "radio": False},
    "tower": {"voice": "am_michael", "speed": 1.05, "radio": True},
}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--model-dir", required=True, help="folder with model_quantized.onnx and voices.npz")
    ap.add_argument("--force", action="store_true", help="regenerate every line")
    ap.add_argument("--shard", help="k/n: make only every n-th missing line, starting at k (run n at once; then run once without --shard to write the manifest)")
    args = ap.parse_args()
    shard = tuple(int(x) for x in args.shard.split("/")) if args.shard else None

    import soundfile as sf  # noqa: PLC0415
    from kokoro_onnx import Kokoro  # noqa: PLC0415

    model_dir = Path(args.model_dir)
    if shard:
        # Several processes at once: one thread each.
        import onnxruntime as ort  # noqa: PLC0415

        opts = ort.SessionOptions()
        opts.intra_op_num_threads = 1
        opts.inter_op_num_threads = 1
        sess = ort.InferenceSession(str(model_dir / "model_quantized.onnx"), opts, providers=["CPUExecutionProvider"])
        kokoro = Kokoro.from_session(sess, str(model_dir / "voices.npz"))
    else:
        kokoro = Kokoro(str(model_dir / "model_quantized.onnx"), str(model_dir / "voices.npz"))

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
    for i, (line, name) in enumerate(missing):
        if shard and i % shard[1] != shard[0]:
            continue
        target = OUT / name
        target.parent.mkdir(parents=True, exist_ok=True)
        cfg = VOICES[line["who"]]
        audio, sr = kokoro.create(line["speak"], voice=cfg["voice"], speed=cfg["speed"], lang="en-us")
        with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
            sf.write(tmp.name, audio, sr)
            filters = ["silenceremove=start_periods=1:start_threshold=-45dB"]
            if cfg["radio"]:
                filters += ["highpass=f=320", "lowpass=f=3200", "acompressor=threshold=-18dB:ratio=4", "volume=1.6"]
            filters += ["apad=pad_dur=0.15", "loudnorm=I=-16:TP=-1.5:LRA=11"]
            # The hundreds of airports' own lines are a little smaller (the tower's radio voice has
            # nothing above 3.2 kHz anyway); the game's main lines keep the original quality.
            rate = "56k" if not line.get("group") else ("32k" if cfg["radio"] else "40k")
            def encode(chain):
                subprocess.run(
                    ["ffmpeg", "-nostdin", "-y", "-loglevel", "error", "-i", tmp.name, "-af", ",".join(chain),
                     "-ac", "1", "-ar", "24000", "-codec:a", "libmp3lame", "-b:a", rate, "-f", "mp3", str(target) + ".part"],
                    check=True, stdin=subprocess.DEVNULL, timeout=120,
                )
            try:
                encode(filters)
            except subprocess.TimeoutExpired:
                # ffmpeg very rarely hangs on apad followed by loudnorm; padding last gives the same result.
                encode([f for f in filters if not f.startswith("apad")] + ["apad=pad_dur=0.15"])
        # (Renamed only once finished: a run that's stopped never leaves half a file behind.)
        Path(str(target) + ".part").replace(target)
        Path(tmp.name).unlink(missing_ok=True)
        manifest[line["id"]] = name
        made += 1
        print(f"[{line['who']}] {line['text']}")

    if shard:
        print(f"made {made} new files (shard {args.shard}); run once without --shard to write the manifest")
        return 0
    # Drop entries for lines that no longer exist.
    ids = {l["id"] for l in lines}
    manifest = {k: v for k, v in manifest.items() if k in ids}
    manifest_path.write_text(json.dumps(manifest, indent=0, sort_keys=True))
    print(f"made {made} new files, {len(manifest)} lines in manifest")
    return 0


if __name__ == "__main__":
    sys.exit(main())
