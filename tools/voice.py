"""Renders the spoken lines in src/client/audio/lines.json and gives each speaker a room.
Usage: python tools/voice.py <model folder> <ears folder> [--takes 4] [--part 0/4] [only-these-ids ...]
The model is Supertonic 3 (weights under OpenRAIL-M), as files for sherpa-onnx: duration_predictor, text_encoder, vector_estimator, vocoder (.onnx), tts.json, unicode_indexer.bin, voice.bin.
The ears are a small English Vosk model (Apache-2.0). Every line is spoken several times. A take only counts if the ears understand it, and of those the liveliest one wins.
Then its melody is opened up: highs a little higher, lows a little lower, the words untouched. --keep saves the plain takes, so that rooms and melody can be changed without speaking again.
Needs sherpa-onnx, vosk, pyworld, soundfile, numpy and ffmpeg. All voices are synthetic; nobody's real voice is copied."""
import argparse, json, os, re, subprocess, tempfile
import numpy as np, pyworld, sherpa_onnx, soundfile as sf, vosk

# speaker, speed, shift in semitones (body and pitch together), room, how far the pitch should travel at least (semitones)
CAST = {"eng": (3, 1.12, 0.6, "radio", 3.7), "stw": (6, 0.88, -0.4, "dark", 3.7), "ad": (0, 1.04, 0, "advert", 3.7), "call": (4, 0.99, -0.8, "phone", 3.8), "rc": (5, 1.05, 0, "tannoy", 3.0),
        "mum": (1, 1.02, 0.4, "door", 4.4), "dad": (9, 1.04, 0.6, "door", 4.4), "gran": (2, 0.92, -1.4, "gran", 4.2), "mika": (8, 1.1, 1.6, "room", 4.4)}
# Said face to face instead of through the wall.
NEAR = {"d_kitchen", "d_kitchen2", "m_call", "d_call"}
# How a line is said, where the caption alone does not tell: other spelling, speed, lift in semitones.
HIGH = dict.fromkeys("e_in e_in~2 e_win e_win~2 e_win~3 e_pod e_pod~2 e_through e_final~2 e_pitgo~2 e_go~2 h_wheel r_pole e_p3~2 e_p1~2 i_win i_brake d_race e_near~2".split(), (1.1, 1.3))
LOW = dict.fromkeys("e_out e_out~2 h_care e_bad e_fail e_quiet r_hello r_hello2 d_call m_call p_3 w_dq w_s6 w_last w_end".split(), (0.94, -0.3))
SAY = {"e_limit": "The limiter's on! Hold it there.", "e_pitslow": "That took a while! Sorry! Go!", "e_go~2": "And, go! Off you go!", "e_fail~2": "No! That's time. <sigh> All right. Shake your hands out, and we go again.", "e_win~3": "First! First! <laugh> I'm going to need a minute.", "e_pod~2": "That's a trophy! I'm shouting! Am I shouting? <laugh>",
       "e_bad": "<sigh> Long night. Those are the ones you learn from.", "e_bad~2": "Well. Nobody saw that. <laugh> Apart from everyone.", "e_lost~2": "Ah, that hurt! Fine. Go and take it back!", "e_chew": "Are you, <laugh> chewing?", "e_man": "There's a man in your cockpit, asking for a screwdriver. <laugh> Is that normal?",
       "i_win": "You won? You won! <laugh> I'm telling everyone! I've dropped the crisps!", "i_end": "<breath> That was the most stressful thing I've ever watched! When's the next one?", "m_call": "Real cars? With, petrol in them? Oh! Oh, darling. <breath> Have you eaten?", "h_ok": "Big one! Checking. No, you're fine! It's only scratches. Go!",
       "r_grid~2": "Tyres are warm, crew's ready, and I've had four coffees! <laugh> Let's go racing!", "r_goal": "That's exactly what the sponsor asked for! <laugh> Somebody in a suit is hugging somebody in a suit."}
ROOM = {"radio": "highpass=f=340,lowpass=f=4200,acompressor=threshold=-22dB:ratio=3.5:makeup=4,acrusher=bits=11:mix=0.16",
        "dark": "asplit=3[a][b][c];[b]asetrate=44100*0.94,aresample=44100,atempo=1.0638[b1];[c]asetrate=44100*1.012,aresample=44100,atempo=0.988[c1];[a][b1][c1]amix=inputs=3:weights=1 0.7 0.4:normalize=0,aecho=0.8:0.5:60|130|210:0.28|0.2|0.13,lowpass=f=6800",
        "advert": "highpass=f=120,lowpass=f=10000,acompressor=threshold=-20dB:ratio=4:makeup=3", "phone": "highpass=f=380,lowpass=f=3500,acompressor=threshold=-22dB:ratio=3:makeup=3",
        "gran": "vibrato=f=5.2:d=0.05,highpass=f=420,lowpass=f=3200,acompressor=threshold=-22dB:ratio=3:makeup=3", "tannoy": "highpass=f=450,lowpass=f=3600,acompressor=threshold=-24dB:ratio=6:makeup=4,aecho=0.8:0.6:90|180:0.35|0.18",
        "door": "lowpass=f=1150,lowpass=f=2600,bass=g=4:f=180,aecho=0.8:0.5:22|41:0.3|0.2", "near": "highpass=f=90,lowpass=f=9000,aecho=0.8:0.4:17|31:0.22|0.14", "room": "highpass=f=90,lowpass=f=9000,aecho=0.8:0.35:13|29:0.2|0.12"}

ap = argparse.ArgumentParser(); ap.add_argument("model"); ap.add_argument("ears"); ap.add_argument("--takes", type=int, default=4); ap.add_argument("--part", default="0/1"); ap.add_argument("--keep"); ap.add_argument("--out", default=os.path.join(os.path.dirname(os.path.abspath(__file__)), "../src/client/audio/voice")); ap.add_argument("--threads", type=int, default=1); ap.add_argument("only", nargs="*"); o = ap.parse_args()
m = lambda f: f"{o.model}/{f}"; root = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."); vosk.SetLogLevel(-1); ears = vosk.Model(o.ears)
tts = sherpa_onnx.OfflineTts(sherpa_onnx.OfflineTtsConfig(model=sherpa_onnx.OfflineTtsModelConfig(num_threads=o.threads, supertonic=sherpa_onnx.OfflineTtsSupertonicModelConfig(duration_predictor=m("duration_predictor.onnx"), text_encoder=m("text_encoder.onnx"), vector_estimator=m("vector_estimator.onnx"), vocoder=m("vocoder.onnx"), tts_json=m("tts.json"), unicode_indexer=m("unicode_indexer.bin"), voice_style=m("voice.bin")))))
words = lambda s: re.sub(r"[^a-z' ]", " ", re.sub(r"<[a-z]+>", " ", s.lower()).replace("-", " ")).replace(" '", " ").replace("' ", " ").split()

def ffmpeg(x, rate, graph, *out):
    return subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "f32le", "-ar", str(rate), "-ac", "1", "-i", "-", "-filter_complex", graph, "-ac", "1", *out], input=np.asarray(x, np.float32).tobytes(), capture_output=True, check=True).stdout
def heard(x, rate, text):
    """The share of words that come out right."""
    r = vosk.KaldiRecognizer(ears, 16000); r.AcceptWaveform(ffmpeg(x, rate, "aresample=16000", "-f", "s16le", "-ar", "16000", "-")); got, want = words(json.loads(r.FinalResult())["text"]), words(text)
    d = np.arange(len(got) + 1)
    for i, w in enumerate(want):
        n = [i + 1]
        for j, g in enumerate(got): n.append(min(d[j] + (w != g), d[j + 1] + 1, n[j] + 1))
        d = n
    return 1 - d[len(got)] / max(1, len(want))
def life(x, rate):
    """How far the pitch travels, in semitones. Jumps to the octave are the detector's mistake, not melody, so the ends don't count."""
    f, _ = pyworld.harvest(x.astype(np.float64), rate, f0_floor=60, f0_ceil=520, frame_period=10); v = f[f > 0]; v = v[np.abs(np.log2(v / np.median(v))) < 0.7] if len(v) else v; return float(12 * np.log2(np.percentile(v, 90) / np.percentile(v, 10)) / 2.56) if len(v) > 8 else 0.0
def melody(x, rate, least):
    """Opens up the pitch curve around its middle until it travels far enough, at most twice as far. Timing and voice stay as they are."""
    k = min(2.1, least / max(0.5, life(x, rate)))
    if k <= 1.05: return x
    d = x.astype(np.float64); f, t = pyworld.harvest(d, rate, f0_floor=60, f0_ceil=520); f = pyworld.stonemask(d, f, t, rate); on = f > 0; q = np.log2(np.where(on, f, 1)); mid = np.median(q[on]); u = q - mid
    bent = np.where(on, 2 ** (mid + np.sign(u) * np.minimum(np.abs(u) * k, np.abs(u) + 0.4)), 0); return pyworld.synthesize(bent, pyworld.cheaptrick(d, f, t, rate), pyworld.d4c(d, f, t, rate), rate).astype(np.float32)

part, parts = map(int, o.part.split("/")); jobs = [(i, *x) for i, x in json.load(open(f"{root}/src/client/audio/lines.json")).items() if not o.only or i in o.only][part::parts]
for i, who, text in jobs:
    sid, speed, shift, room, open_up = CAST[who]; kept = f"{o.keep}/{i}.wav" if o.keep else "";  q, lift = HIGH.get(i) or LOW.get(i) or (1, 0); say = SAY.get(i, text); best = None
    if kept and os.path.exists(kept): x, rate = sf.read(kept, dtype="float32"); best = (0, 1, life(x, rate), x, rate)
    for n in range(0 if best else o.takes + 3):
        g = sherpa_onnx.GenerationConfig(); g.sid = sid; g.num_steps = 10; g.speed = speed * q; g.extra = {"lang": "en"}; a = tts.generate(say, g); x = np.array(a.samples, np.float32); ok = heard(x, a.sample_rate, say); v = life(x, a.sample_rate)
        score = 2.2 * min(ok, 0.93) + 0.2 * min(v, 4.5)
        if best is None or score > best[0]: best = (score, ok, v, x, a.sample_rate)
        if n + 1 >= o.takes and best[1] >= 0.8: break
    _, ok, v, x, rate = best
    if kept and not os.path.exists(kept): sf.write(kept, x, rate)
    x = melody(x, rate, open_up); loud = np.flatnonzero(np.abs(x) > 0.012); x = x[max(0, loud[0] - rate // 25):loud[-1] + rate // 8]; k = 2 ** ((shift + lift) / 12)
    graph = f"asetrate={round(rate * k)},aresample=44100,atempo={1 / k:.4f},{ROOM['near' if i in NEAR else room]},loudnorm=I=-17:TP=-1.5:LRA=11,aresample=24000"
    ffmpeg(x, rate, graph, "-ar", "24000", "-b:a", "48k", "-map_metadata", "-1", f"{o.out}/{i}.mp3"); print(i, who, f"{len(x) / rate:.1f}s heard {ok:.2f} life {v:.1f} then {life(x, rate):.1f}", flush=True)
