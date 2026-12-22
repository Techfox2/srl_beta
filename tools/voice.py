"""Renders the spoken lines in src/client/audio/lines.json with Kokoro (Apache-2.0) and gives each speaker a room.
Usage: python tools/voice.py <folder with kokoro-v1.0.onnx and voices-v1.0.bin> [only-these-ids ...]
The model comes in six parts in the npm package kokoro-q8-shards, the voices are in the npm package kokoro-js (both Apache-2.0)."""
import json, subprocess, sys, tempfile, os
from concurrent.futures import ThreadPoolExecutor
import soundfile as sf
from kokoro_onnx import Kokoro
root = os.path.join(os.path.dirname(__file__), ".."); src, only = sys.argv[1], sys.argv[2:]
k = Kokoro(f"{src}/kokoro-v1.0.onnx", f"{src}/voices-v1.0.bin")
VOICE = {"eng": ("bf_emma", 1.06, "en-gb"), "stw": ("bm_george", 0.86, "en-gb"), "ad": ("af_heart", 1.0, "en-us"), "call": ("bf_isabella", 0.98, "en-gb")}
# Radio: narrow band and a little grit. Steward: two detuned copies in a large dark room. Phone: narrower still.
FX = {"eng": "highpass=f=380,lowpass=f=3600,acompressor=threshold=-22dB:ratio=5:makeup=5,acrusher=bits=10:mix=0.22,volume=1.5",
      "stw": "asplit=3[a][b][c];[b]asetrate=24000*0.94,aresample=24000,atempo=1.0638[b1];[c]asetrate=24000*1.012,aresample=24000,atempo=0.988[c1];[a][b1][c1]amix=inputs=3:weights=1 0.7 0.4:normalize=0,aecho=0.8:0.5:60|130|210:0.28|0.2|0.13,lowpass=f=6800,volume=0.85",
      "ad": "highpass=f=200,lowpass=f=8000,acompressor=threshold=-20dB:ratio=4:makeup=3", "call": "highpass=f=420,lowpass=f=3200,acompressor=threshold=-22dB:ratio=4:makeup=4"}
def post(job):
    i, who, wav = job
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", wav, "-filter_complex", FX[who], "-ac", "1", "-ar", "24000", "-b:a", "48k", f"{root}/src/client/audio/voice/{i}.mp3"], check=True); os.unlink(wav)
with ThreadPoolExecutor(3) as pool:
    for i, (who, text) in json.load(open(f"{root}/src/client/audio/lines.json")).items():
        if only and i not in only: continue
        v, speed, lang = VOICE[who]; a, sr = k.create(text, voice=v, speed=speed, lang=lang); f = tempfile.mktemp(".wav"); sf.write(f, a, sr); pool.submit(post, (i, who, f)); print(i, round(len(a) / sr, 1), flush=True)
