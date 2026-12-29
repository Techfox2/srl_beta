"""Records the spoken lines in src/client/audio/lines.json and gives each speaker a room.
Usage: python tools/voice.py <model folder> <ears folder> [--takes 4] [--keep <folder>] [--out <folder>] [only-these-ids ...]
       python tools/voice.py <model folder> <ears folder> --cast dad --seed 3 --keep <folder>     tries out new voices for a part
The model is VoxCPM2 (OpenBMB, Apache-2.0): config.json, the tokenizer files, audiovae.pth and model.safetensors. The ears are distil-whisper small.en (MIT).
Every part was cast once from a description in words (CAST). The sample that won lies in tools/voices, and every line is spoken in that voice, so new lines still sound like the same person. Nobody's real voice is copied.
A line is spoken several times at once. A take only counts if the ears understand it, and if it neither stumbles into long silences nor breaks off; of those the one that stays closest to the voice wins.
The voice itself is left as the model speaks it: stretching the melody afterwards made people sound like machines. --keep saves the plain takes, so that rooms can be changed without speaking again.
Needs torch, voxcpm, transformers, pyworld, soundfile, scipy, numpy and ffmpeg. On four cores with AMX about two hours for everything."""
import argparse, contextlib, io, json, os, re, subprocess, time
import numpy as np, pyworld, scipy.signal as sg, soundfile as sf, torch

# Who it is, said in words, and a sentence to be cast with. Then the room, and how fast this person usually talks (syllables a second, pauses left out).
CAST = {
    "eng": ("A woman of about thirty, British, warm low voice, relaxed and quick, dry humour, speaking closely into a headset microphone", "Right. I'm Tilda, and I'm in your ear from now on. Gap behind is one point two, so you're fine. Just breathe.", "radio", (3.9, 6.4)),
    "stw": ("A calm, low, androgynous voice, neither clearly man nor woman, soft-spoken and very close to the microphone, slow, precise, patient", "You are up early. The others are still asleep. I have kept a place for you.", "dark", (3.2, 5.2)),
    "ad": ("A confident man with a deep, smooth voice, modern advert voice-over, unhurried", "Twenty-one seats. Twenty are taken. No experience required.", "advert", (3.6, 5.8)),
    "call": ("A woman in her fifties with a slight Scandinavian accent, confident, calm and friendly, on the telephone", "Good evening. My name is Ida Halden. I run a racing team, with real cars, and I have been watching you.", "phone", (3.8, 6)),
    "rc": ("A man of fifty with a deep, firm voice, British, official announcement over a loudspeaker, calm and matter-of-fact", "Race control. Yellow flag in sector two. Slow down, and no overtaking.", "tannoy", (3.4, 5.8)),
    "mum": ("A woman in her late forties, British, friendly, a little busy, speaking up so that somebody upstairs can hear", "Dinner's ready! It's chicken, and it won't get any warmer. Are you still on that computer?", "door", (3.8, 6.4)),
    "dad": ("A man in his fifties, British, warm and slightly hoarse, slow, amused by everything", "I'm only here for a glass of water. Is that my chicken? No, no. You carry on.", "door", (3.4, 6)),
    "gran": ("A very old woman, more than eighty, thin and slightly shaky warm voice, speaking loudly into an old telephone", "Hello? Hello, is that you? I'm knitting you a vest. It gets cold in those cars.", "gran", (3, 5.6)),
    "mika": ("A lively seventeen-year-old with a bright young voice, fast, cheerful, close to laughing", "Okay, okay, okay. You were on the television! Well, on my phone. I told everybody I know you.", "room", (4.2, 7.2)),
    "arno": ("An old man of about sixty-five with a German accent, gravelly, patient and dry, standing outdoors", "Now make a mistake for me. Slowly. You look where you want to go, and the kart goes there. That's the whole secret.", "yard", (3.5, 6)),
    "com": ("A man of about forty-five with a resonant baritone voice, British, a television sports commentator, wide awake and well-spoken, close to the microphone", "Good afternoon, and welcome to Spielberg. The sun is out, the stands are full, and ten cars are on their way to the grid.", "studio", (3.8, 6.6)),
    "gus": ("A big, warm-hearted man in his late forties with a deep, soft voice, British, unhurried and kind, speaking into a headset microphone", "Morning, Tilda, it's Gus. The car's ready when you are. Take your time, and mind the cold tyres out of the pits.", "radio", (3.3, 6)),
    "doc": ("A woman of about fifty, a hospital doctor, British, low calm voice, gentle and honest, speaking quietly at a bedside", "Good morning. I'm your doctor. There's no hurry at all. Just tell me if you can feel my hand.", "near", (3.2, 5.6)),
}
# Said face to face instead of through the wall.
NEAR = {"d_kitchen", "d_kitchen2", "m_call", "d_call", "d_cook1", "d_cook2", "d_cook3", "d_cook4", "d_drawer", "d_found", "d_nofind", "d_cable", "d_cable2", "d_cable3", "d_bins2", "o_dad1", "o_dad2", "o_dad3", "o_dad4", "o_mum1"}
# Said on an old television at the other end of the room.
TELLY = {"o_com1", "o_com2"}
# The mood of a line, where the words alone don't tell. Everything else is said the way the person usually speaks.
USUAL = {"eng": "relaxed, conversational, to a friend over the radio", "stw": "calm, slow, soft, very close", "dad": "easy, amused", "arno": "patient, dry"}
MOOD = {
    "happy, excited, smiling": "e_in e_in~2 e_win e_win~2 e_win~3 e_pod e_pod~2 e_through r_pole e_p3~2 h_wheel e_scgo e_scgo~2 e_scgo~3 e_in~3 e_in~4 e_in~6 e_win~4 e_win~5 e_win~6 e_win~7 e_pod~3 e_pod~4 e_pod~5 e_p1~4 e_p1~5 e_p3~3 e_ups e_ups~2 e_ups~3 e_ten~3 e_fast v_wrenup k_slide_ok k_calm_ok i_win i_fair2 d_cable2 d_found k_online",
    "excited, loud, the race is being decided": "o_com2 o_gus8 o_dad4", "shocked, voice breaking, struggling for words": "o_com3 o_com4", "shouting in alarm": "o_gus9", "frightened, very quiet, pleading": "o_gus10", "proud, warm, a little dreamy": "o_dad2 o_dad3", "fond, teasing": "o_mum1", "quiet, serious, slow": "o_np1 o_np2", "very quiet, very slow, sorry to have to say it": "o_doc3", "gentle, slow, reassuring": "o_doc1 o_doc2 o_gus1", "calm, encouraging": "o_gus2 o_gus3 o_gus4 o_gus5 o_gus6 o_gus7",
    "quick, awake, clear": "e_go~4 e_go~6 e_go~8 e_final~3 e_final~4 e_pitgo~3 e_pitgo~4 e_pitgo~5 e_pitslow~2 e_sc~4 e_sc~5 e_scin~3 h_bad~3 e_up~6 e_losts~2 e_box~3 e_go~2 e_final e_final~2 e_pitgo e_pitgo~2 e_pitslow e_sc e_sc~2 e_box e_scin~2 h_bad h_bad~2 h_ok h_wheelno e_drop i_brake e_near~2 c_mika2",
    "quiet, gentle, caring": "e_bad~3 e_bad~4 e_bad~5 e_fail~3 e_fail~4 e_losts~3 l_far n_out n_bad z_07 z_10 z_13 z_15 z_18 z_19 z_20 z_24 z_27 e_out e_out~2 h_care e_bad e_fail e_fail~2 e_held e_quiet r_hello r_hello2 c_tilda1 m_call d_call p_3 k_late k_close m_ball",
    "very quiet, a little sad": "w_last w_end w_s6 w_r2 w_r4", "cold, quiet, firm": "w_dq w_pen w_warn w_rule", "calling up the stairs, friendly": "m_parcel m_box m_box~2 m_box~3 m_box~4 d_hum m_chicken m_notnow m_lasagne m_soup m_light m_bang m_phone m_quiet d_screw d_screw2 d_router d_router2 d_race d_ball",
}
MOODS = {i: m for m, ids in MOOD.items() for i in ids.split()}
# Where the caption is written for the eye and the mouth needs other spelling.
SAY = {"o_doc3": "But... you will never... be able to race again.", "e_man": "There's a man in your cockpit, asking for a screwdriver. Is that normal?", "m_call": "Real cars? With, petrol in them? Oh. Oh, darling. Have you eaten?", "i_sit": "Okay, I'm sitting. I brought crisps. Is that it? You just, drive in the dark?", "e_chew": "Are you, chewing?", "d_race": "Go on! Go on! I mean, good night!", "e_bins": "Were you just, taking the bins out? With twenty cars waiting? I love this job.", "e_fail~2": "No. That's time. All right. Shake your hands out, and we go again.", "h_ok": "Big one! Checking. No, you're fine. It's only scratches. Go!"}
ROOM = {
    "radio": "highpass=f=190,lowpass=f=6800,equalizer=f=2600:t=q:w=1.1:g=2,acompressor=threshold=-20dB:ratio=2.2:attack=8:release=140:makeup=2.2",
    "dark": "asplit=2[a][b];[b]asetrate=46200,aresample=48000,atempo=1.039[c];[a][c]amix=inputs=2:weights=1 0.32:normalize=0,aecho=0.85:0.5:70|150:0.16|0.1,lowpass=f=8500",
    "advert": "highpass=f=80,lowpass=f=11000,acompressor=threshold=-20dB:ratio=3.5:makeup=3", "phone": "highpass=f=330,lowpass=f=3600,acompressor=threshold=-22dB:ratio=3:makeup=3", "gran": "highpass=f=380,lowpass=f=3300,acompressor=threshold=-22dB:ratio=3:makeup=3",
    "tannoy": "highpass=f=420,lowpass=f=3800,acompressor=threshold=-24dB:ratio=5:makeup=4,aecho=0.8:0.6:90|180:0.3|0.15", "door": "lowpass=f=1500,lowpass=f=3000,bass=g=3:f=180,aecho=0.8:0.5:22|41:0.28|0.18",
    "near": "highpass=f=80,lowpass=f=10500,aecho=0.8:0.4:17|31:0.2|0.12", "room": "highpass=f=80,lowpass=f=10500,aecho=0.8:0.35:13|29:0.18|0.11", "yard": "highpass=f=80,lowpass=f=9500,aecho=0.8:0.25:95:0.1",
    "studio": "highpass=f=90,lowpass=f=11000,acompressor=threshold=-20dB:ratio=2.6:makeup=2", "telly": "highpass=f=260,lowpass=f=4200,equalizer=f=1500:t=q:w=0.9:g=3,acompressor=threshold=-22dB:ratio=4:makeup=3,aecho=0.8:0.4:19|37:0.24|0.14",
}

# How a recording is stored: samples a second and the quality LAME should keep, 0 to 9. Where the room takes the high notes away, less of both is enough.
# Measured against the sound before packing, both are as close to it as 40 kbit/s all the time, for a quarter less space.
KEPT = {"radio": ("16000", "8"), "phone": ("16000", "9"), "gran": ("16000", "9"), "tannoy": ("16000", "9"), "door": ("16000", "9"), "telly": ("16000", "9")}

class Talker:
    """VoxCPM2 on a processor. What costs time is reading the weights, not the arithmetic, so many takes of several lines are spoken at once, with a memory only as long as they need."""
    def __init__(self, folder):
        with contextlib.redirect_stderr(io.StringIO()):
            from voxcpm.model.voxcpm2 import VoxCPM2Model
            from voxcpm.modules.minicpm4.model import MiniCPMAttention, apply_rotary_pos_emb
            self.m = VoxCPM2Model.from_local(folder, optimize=False, device="cpu")
        self.rate = self.m.sample_rate; self.dtype = next(self.m.base_lm.parameters()).dtype; self.refs = {}; self.seen = None
        def step(a, x, rope, at, kv):
            """One more moment for every row. Rows start at different places, so each one is told how far back it may look."""
            n = x.shape[0]; q, k, v = a.q_proj(x).view(n, 1, a.num_heads, a.head_dim).transpose(1, 2), a.k_proj(x).view(n, 1, a.num_key_value_heads, a.head_dim).transpose(1, 2), a.v_proj(x).view(n, 1, a.num_key_value_heads, a.head_dim).transpose(1, 2)
            if rope is not None: q, k = apply_rotary_pos_emb(q, k, *rope)
            p = int(at); kv[0][:, :, p:p + 1] = k; kv[1][:, :, p:p + 1] = v
            y = torch.nn.functional.scaled_dot_product_attention(q, kv[0][:, :, :p + 1], kv[1][:, :, :p + 1], attn_mask=self.seen[:, None, None, :p + 1], enable_gqa=True); return a.o_proj(y.transpose(1, 2).reshape(n, a.num_heads * a.head_dim))
        MiniCPMAttention.forward_step = lambda a, hidden_states, position_emb, position_id, kv_cache: step(a, hidden_states, position_emb, position_id, kv_cache)
    def voice(self, path):
        if path not in self.refs: self.refs[path] = self.m._encode_wav(path)
        return self.refs[path]
    def start(self, text, ref):
        """The line as the model wants to read it: the sample of the voice, the mood and the words."""
        m, P, D = self.m, self.m.patch_size, self.m.audio_vae.latent_dim; words = torch.LongTensor(m.text_tokenizer(text)); tok = torch.cat([words, torch.tensor([m.audio_start_token])]).long(); L = len(tok); feat = torch.zeros((L, P, D)); tm, am = torch.ones(L, dtype=torch.int32), torch.zeros(L, dtype=torch.int32)
        if ref is not None: a, b, c, d = m._make_ref_prefix(self.voice(ref), tok.device); tok, feat, tm, am = torch.cat([a.long(), tok]), torch.cat([b, feat]), torch.cat([c, tm]), torch.cat([d, am])
        return tok[None], feat[None].to(self.dtype), tm[None, :, None], am[None, :, None], len(words)
    @staticmethod
    def read(lm, x, off):
        rope = lm.rope_emb(torch.arange(off, off + x.shape[1])) if lm.rope_emb is not None else None; kv = []
        for layer in lm.layers: x, c = layer(x, rope, True); kv.append(c)
        return lm.norm(x), kv
    @torch.inference_mode()
    def speak(self, texts, ref=None, n=4, steps=9, cfg=2.0, seed=0, longest=18.0):
        """`n` takes of every text. Returns a list of takes for each."""
        m, P, D = self.m, self.m.patch_size, self.m.audio_vae.latent_dim; torch.manual_seed(seed); J = [self.start(t, ref) for t in texts]; far = max(j[0].shape[1] for j in J); most = [int(min(j[4] * 6 + 10, longest * 6.25 + 4)) for j in J]; room = far + max(most) + 4; B = n * len(J)
        lms = (m.base_lm, m.residual_lm); mup = m.config.lm_config.scale_emb if m.config.lm_config.use_mup else 1.0; self.seen = torch.zeros((B, room), dtype=torch.bool); lh, rh, cond = [], [], []
        for lm in lms: lm.setup_cache(B, room, "cpu", self.dtype); lm.kv_cache.current_length = far
        for r, (tok, feat, tm, am, _) in enumerate(J):
            off = far - tok.shape[1]; rows = slice(r * n, r * n + n); self.seen[rows, off:] = True; fe = m.enc_to_lm_proj(m.feat_encoder(feat)); out, k1 = self.read(m.base_lm, tm * (m.base_lm.embed_tokens(tok) * mup) + am * fe, off); out = m.fsq_layer(out) * am + out * tm; res, k2 = self.read(m.residual_lm, m.fusion_concat_proj(torch.cat((out, am * fe), -1)), off)
            for lm, kv in zip(lms, (k1, k2)):
                for i, (k, v) in enumerate(kv): lm.kv_cache.kv_cache[0, i, rows, :, off:far] = k; lm.kv_cache.kv_cache[1, i, rows, :, off:far] = v
            lh.append(out[:, -1].expand(n, -1)); rh.append(res[:, -1].expand(n, -1)); cond.append(feat[:, -1].expand(n, -1, -1))
        lh, rh, cond = torch.cat(lh), torch.cat(rh), torch.cat(cond); live = torch.arange(B); got = [[] for _ in range(B)]; end = torch.tensor([q for q in most for _ in range(n)])
        for i in range(max(most)):
            f = m.feat_decoder(mu=torch.cat((m.lm_to_dit_proj(lh), m.res_to_dit_proj(rh)), -1), patch_size=P, cond=cond.transpose(1, 2).contiguous(), n_timesteps=steps, cfg_value=cfg).transpose(1, 2)
            for k, j in enumerate(live.tolist()): got[j].append(f[k])
            if i > 2:
                go = (m.stop_head(m.stop_actn(m.stop_proj(lh))).argmax(-1) != 1) & (end[live] > i + 1)
                if not go.any(): break
                if not go.all():
                    live, f, self.seen = live[go], f[go], self.seen[go]
                    for lm in lms: lm.kv_cache.kv_cache = lm.kv_cache.kv_cache[:, :, go].contiguous()
            cond = f; e = m.enc_to_lm_proj(m.feat_encoder(f[:, None]))[:, 0]; at = lambda lm: torch.tensor([lm.kv_cache.step()])
            lh = m.fsq_layer(m.base_lm.forward_step(e, at(m.base_lm)).clone()); rh = m.residual_lm.forward_step(m.fusion_concat_proj(torch.cat((lh, e), -1)), at(m.residual_lm)).clone()
        wav = [m.audio_vae.decode(torch.stack(g).reshape(-1, D).T[None].float()).squeeze().numpy() for g in got]; return [wav[r * n:r * n + n] for r in range(len(J))]

class Ears:
    """Writes down what it hears. The share of words that come out right is what counts."""
    def __init__(self, folder):
        from transformers import WhisperForConditionalGeneration, WhisperProcessor
        self.p = WhisperProcessor.from_pretrained(folder); self.m = WhisperForConditionalGeneration.from_pretrained(folder, torch_dtype=torch.float32).eval()
    def words(self, s):
        """Words as they sound: nobody can hear the difference between a brake and a break."""
        s = re.sub(r"\bcrew's\b", "cruise", s.lower().replace("\u2019", "'")); s = re.sub(r"\bbrak(e|es|ing)\b", r"break\1", s).replace("breake", "break"); return re.sub(r"[^a-z0-9 ]", " ", self.p.tokenizer.normalize(re.sub(r"(\w)'s\b", r"\1s", s))).split()
    def hear(self, takes, rate):
        x = [sg.resample_poly(t / max(1e-6, np.abs(t).max()) * 0.8, 16000, rate).astype(np.float32) for t in takes]; f = self.p(x, sampling_rate=16000, return_tensors="pt").input_features
        with torch.inference_mode(): return self.p.batch_decode(self.m.generate(f, max_new_tokens=90, num_beams=1, do_sample=False), skip_special_tokens=True)
    def right(self, got, text):
        g, want = self.words(got), self.words(text); d = np.arange(len(g) + 1)
        for i, w in enumerate(want):
            n = [i + 1]
            for j, q in enumerate(g): n.append(min(d[j] + (w != q), d[j + 1] + 1, n[j] + 1))
            d = n
        return 1 - d[len(g)] / max(1, len(want))

def levels(x, rate, n=100):
    """Loudness a hundred times a second, in dB below the loudest."""
    m = rate // n; e = np.array([np.sqrt(np.mean(x[i:i + m] ** 2) + 1e-12) for i in range(0, len(x) - m + 1, m)]); return 20 * np.log10(e / np.percentile(e, 97))
def pitch(x, rate):
    f, _ = pyworld.harvest(sg.resample_poly(x, 16000, rate).astype(np.float64), 16000, f0_floor=60, f0_ceil=600, frame_period=10); v = f[f > 0]
    if len(v) < 8: return 0.0, 0.0
    m = np.median(v); w = v[np.abs(np.log2(v / m)) < 0.7]; return float(m), float(12 * np.log2(np.percentile(w, 90) / np.percentile(w, 10)))
def silences(d, below=-34):
    """Start and length of every quiet stretch, in hundredths of a second."""
    out, a = [], None
    for i, q in enumerate(np.append(d < below, False)):
        if q and a is None: a = i
        if not q and a is not None: out.append((a, i - a)); a = None
    return out
def tidy(x, rate, longest):
    """No air before and after, and no pause longer than somebody would make. Cuts only where it is quiet."""
    d = levels(x, rate); loud = np.flatnonzero(d > -34); m = rate // 100
    if not len(loud): return x
    a, b = max(0, loud[0] - 4), min(len(d), loud[-1] + 13); keep, at = [], a; far = int(longest * 100)
    for s, n in silences(d[a:b]):
        if s > 0 and s + n < b - a and n > far: keep.append((at, a + s + far // 2)); at = a + s + n - (far - far // 2)
    keep.append((at, b)); out, fade = np.zeros(0, np.float32), rate // 200; up = np.linspace(0, 1, fade, dtype=np.float32)
    for s, e in keep:
        p = x[s * m:e * m].copy()
        if len(p) < 2 * fade: continue
        p[:fade] *= up; p[-fade:] *= up[::-1]; out = np.concatenate([out[:-fade], out[-fade:] + p[:fade], p[fade:]]) if len(out) else p
    return out
def syllables(s): return max(1, sum(max(1, len(re.findall(r"[aeiouy]+", re.sub(r"e$", "", w)))) for w in re.findall(r"[a-z']+", s.lower())))
def cost(x, rate, text, who, usual):
    """What is wrong with the sound of a take. Zero is a clean one in the right voice."""
    lo, hi = CAST[who][3]; d = levels(x, rate); quiet = silences(d); body = [n for s, n in quiet if s > 5 and s + n < len(d) - 8]; spoken = max(0.2, (len(d) - sum(n for _, n in quiet)) / 100); pace = syllables(text) / spoken; f, mel = pitch(x, rate)
    c = max(0, lo - pace) * 0.5 + max(0, pace - hi) * 0.6 + max(0, max(body, default=0) / 100 - (1.2 if who == "stw" or "..." in text else 0.85)) * 0.8 + max(0, float(np.percentile(d, 5)) + 34) * 0.05 + (0.8 if d[-3:].mean() > -26 else 0) + max(0, 4.5 - mel) * 0.12 + max(0, mel - 15) * 0.12
    return c + (max(0, abs(12 * np.log2(f / usual)) - 3.5) * 0.12 if f else 2), f"{len(x) / rate:.1f}s pace {pace:.1f} pitch {f:.0f} melody {mel:.1f}"
def ffmpeg(x, rate, graph, *out): subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "f32le", "-ar", str(rate), "-ac", "1", "-i", "-", "-filter_complex", graph, "-ac", "1", *out], input=np.asarray(x, np.float32).tobytes(), check=True)

if __name__ == "__main__":
    here = os.path.dirname(os.path.abspath(__file__)); ap = argparse.ArgumentParser(); ap.add_argument("model"); ap.add_argument("ears"); ap.add_argument("--takes", type=int, default=4); ap.add_argument("--lines", type=int, default=8, help="lines spoken at once"); ap.add_argument("--keep"); ap.add_argument("--out", default=os.path.join(here, "../src/client/audio/voice")); ap.add_argument("--voices", default=os.path.join(here, "voices")); ap.add_argument("--cast"); ap.add_argument("--seed", type=int, default=1); ap.add_argument("only", nargs="*"); o = ap.parse_args(); torch.set_num_threads(os.cpu_count() or 4)
    for d in filter(None, (o.keep, o.out)): os.makedirs(d, exist_ok=True)
    if o.cast:
        d, text, _, _ = CAST[o.cast]; T, E = Talker(o.model), Ears(o.ears); L = T.speak([f"({d}){text}"], None, o.takes, 10, 2.0, o.seed)[0]
        for k, (x, got) in enumerate(zip(L, E.hear(L, T.rate))): sf.write(f"{o.keep or '.'}/{o.cast}-{o.seed}{k}.wav", x, T.rate); print(f"{o.cast}-{o.seed}{k}", cost(x, T.rate, text, o.cast, pitch(x, T.rate)[0] or 150)[1], f"right {E.right(got, text):.2f} |", got.strip())
        raise SystemExit
    source = os.path.join(here, "../src/client/audio/lines.json"); lines = {i: (who, SAY.get(i, text)) for i, (who, text, *_) in json.load(open(source)).items() if not o.only or i in o.only}; T = E = None; t0 = time.time()
    def finish(i, who, x, rate, note):
        x = tidy(x, rate, 0.95 if who == "stw" else 0.62); room = "near" if i in NEAR else "telly" if i in TELLY else "phone" if i.startswith("c_") else CAST[who][2]
        hz, q = KEPT.get(room, ("24000", "7")); ffmpeg(x, rate, f"{ROOM[room]},loudnorm=I=-17:TP=-1.5:LRA=11,aresample={hz}", "-ar", hz, "-q:a", q, "-map_metadata", "-1", f"{o.out}/{i}.mp3"); print(f"{time.time() - t0:5.0f}", i, who, note, f"-> {len(x) / rate:.1f}s", flush=True)
    for who in dict.fromkeys(w for w, _ in lines.values()):
        ref = f"{o.voices}/{who}.flac"; usual = pitch(*sf.read(ref, dtype="float32"))[0]; todo = sorted((i for i, (w, _) in lines.items() if w == who), key=lambda i: len(lines[i][1])); best = {}
        for i in [i for i in todo if o.keep and os.path.exists(f"{o.keep}/{i}.wav")]: todo.remove(i); finish(i, who, *sf.read(f"{o.keep}/{i}.wav", dtype="float32"), "kept")
        for n in range(3):
            again = []
            for k in range(0, len(todo), o.lines):
                ids = todo[k:k + o.lines]; T, E = T or Talker(o.model), E or Ears(o.ears); moods = [MOODS.get(i) or USUAL.get(who, "") for i in ids]
                for i, takes in zip(ids, T.speak([(f"({m})" if m else "") + lines[i][1] for i, m in zip(ids, moods)], ref, o.takes, 9, 2.0, 1000 * n + k + 11)):
                    # The ears are slow: they only hear a take when nothing better was understood.
                    for c, x, about in sorted(((c, x, a) for x in takes for c, a in [cost(x, T.rate, lines[i][1], who, usual)]), key=lambda q: q[0])[:3]:
                        got = E.hear([x], T.rate)[0].strip(); right = E.right(got, lines[i][1]); c += max(0, 0.92 - right) * 9
                        if i not in best or c < best[i][0]: best[i] = (c, x, f"{about} right {right:.2f} cost {c:.2f}" + ("" if c < 0.5 else f" | {got}"))
                        if right >= 0.92: break
                    if best[i][0] > 0.9 and n < 2: again.append(i); continue
                    if o.keep: sf.write(f"{o.keep}/{i}.wav", best[i][1], T.rate)
                    finish(i, who, best[i][1], T.rate, best[i][2])
            todo = again
