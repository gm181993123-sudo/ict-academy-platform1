import { definePrivilegedContracts, definePrivilegedHandlers, z } from "@hatch/space-sdk";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
closeSync,
existsSync,
mkdirSync,
openSync,
readdirSync,
readFileSync,
renameSync,
rmSync,
statSync,
writeFileSync,
} from "node:fs";
import { connect, type Socket } from "node:net";
import { join } from "node:path";

/* ===== LOCAL OPEN-SOURCE VOICE — Piper TTS on the platform server
   (Mai, 2026-12-11: «جرّبي صوت مفتوح المصدر على السيرفر… إلغاء
   موضوع الحصة المجانية… الصوت يبقى شغال دايماً من غير عدد مسموح»)
   The «استمع للشرح» voice is generated ON THIS SERVER by Piper
   (open source, OHF-Voice/piper1-gpl, GPL-3.0) — no external
   service, no API key, no free-tier quota, no allowed-requests
   count, however many students listen. One MALE voice per
   language, fixed forever:
     Arabic  → ar_JO-kareem-medium (a man's voice, F0 ≈ 118 Hz
               measured on the generated audio 2026-12-11)
     English → en_US-joe-medium (a man's voice)
   The engine + voices install ONCE, on first use, into
   <spaceDir>/.local-tts (a private Python venv with the pinned
   piper-tts==1.9.0 from PyPI + the two voice files from the
   official rhasspy/piper-voices Hugging Face repo, SHA-256
   verified before use). While that one-time install runs, the handler waits for it
   and then synthesizes locally — Mai chose option 2 on
   2026-12-12, so no outside voice ever speaks instead. After the install, synthesis is
   served by a small resident daemon (models stay loaded, so the
   first sound starts in a couple of seconds; it exits by itself
   after 45 idle minutes and is restarted on demand), with a
   one-shot Piper process as its fallback. Every generated
   segment is cached on disk keyed by its exact text, so a
   repeated explanation — by the same student or any other —
   replays instantly with zero generation. If local synthesis fails, ok:false is reported honestly;
   no external engine is used for «استمع للشرح» or the podcast. */

/* The unified lesson memo PDF (Mai, 2026-12-11 — «اعمل دي على طول
   بلاش الأولى»): ONE agreed memo for every student of the same
   grade/track/lesson, carrying a FULL explanation plus solved
   partial and cumulative questions — never lesson names and points
   only. The memo HTML is built on the server (actions.ts) and
   rendered to a real PDF here, on this host, by headless
   LibreOffice (free, zero-cost; Arabic shaping/RTL verified live
   2026-12-11). The same PDF is what the student downloads from the
   platform and what is sent to his linked Telegram after the
   lesson. If LibreOffice is unavailable the handler answers
   ok:false and the caller falls back honestly (printable HTML
   download on the platform; the bridge's send_personal_memo path
   on Telegram) — a names-and-points file is never sent instead. */
export const localVoiceContracts = definePrivilegedContracts({
  renderMemoPdf: {
    request: z.object({
      spaceDir: z.string().min(1).max(500),
      html: z.string().min(100).max(600000),
    }),
    response: z.object({
      ok: z.boolean(),
      pdfBase64: z.string(),
      note: z.string(),
    }),
    timeoutMs: 120000,
  },
  // The ACTUAL uploaded school books (Mai, 2026-12-11): the six
  // book PDFs Mai uploaded live in <spaceDir>/books/ and «مرجع
  // الكتاب» shows the student's own grade/track/term book with
  // its real pages. This handler only reads one whitelisted book
  // file; the action stores it once in blobs and serves its URL.
  readBookFile: {
    request: z.object({
      spaceDir: z.string().min(1).max(500),
      fileName: z.enum([
        "g1-arabic.pdf", "g1-languages.pdf",
        "g2-arabic-t1.pdf", "g2-arabic-t2.pdf",
        "g2-languages-t1.pdf", "g2-languages-t2.pdf",
      ]),
    }),
    response: z.object({
      ok: z.boolean(),
      pdfBase64: z.string(),
      note: z.string(),
    }),
    timeoutMs: 120000,
  },
  // «مرجع الكتاب» lesson pages (Mai, 2026-12-19 — the reference
  // showed «تعذّر تحميل الكتاب» in the presentation video): most
  // uploaded books are NOT linearized, so the PDF viewer had to
  // download the whole 5–20 MB book before its first page could
  // appear, and on a slow connection that load failed outright.
  // This handler renders ONLY the current lesson's pages of the
  // same uploaded book to JPEGs on this host (pdftoppm, free);
  // the action caches each page in blobs, so a lesson's pages
  // open instantly and the full-book PDF stays for download.
  renderBookPages: {
    request: z.object({
      spaceDir: z.string().min(1).max(500),
      fileName: z.enum([
        "g1-arabic.pdf", "g1-languages.pdf",
        "g2-arabic-t1.pdf", "g2-arabic-t2.pdf",
        "g2-languages-t1.pdf", "g2-languages-t2.pdf",
      ]),
      fromPage: z.number().int().min(1).max(400),
      toPage: z.number().int().min(1).max(400),
    }),
    response: z.object({
      ok: z.boolean(),
      pagesBase64: z.array(z.string()),
      note: z.string(),
    }),
    timeoutMs: 120000,
  },
  synthesizeLocalSpeech: {
    request: z.object({
      spaceDir: z.string().min(1).max(500),
      text: z.string().trim().min(1).max(1000),
      lang: z.enum(["ar", "en"]),
      dialect: z.enum(["eg", "msa"]),
      // "lesson" = the «استمع للشرح» Piper man (unchanged);
      // "video" = the retired lesson-video path's own man;
      // podcast-teacher / podcast-omar = the two local Piper
      // podcast voices (same open-source engine, distinct pitch
      // and delivery, generated on this server only).
      voice: z.enum(["lesson", "lesson-eg2", "video", "podcast-teacher", "podcast-omar", "podcast-teacher-eg2", "podcast-omar-eg2"]).optional(),
    }),
    response: z.object({
      ok: z.boolean(),
      audioBase64: z.string(),
      mimeType: z.literal("audio/wav"),
      cached: z.boolean(),
      note: z.string(),
    }),
    timeoutMs: 120000,
  },
});

const ENGINE_VERSION = "piper-tts-1.9.0+kareem-medium+joe-medium+v1";
const VOICES = {
  ar: {
    file: "ar_JO-kareem-medium.onnx",
    url: "https://huggingface.co/rhasspy/piper-voices/resolve/main/ar/ar_JO/kareem/medium/ar_JO-kareem-medium.onnx",
    sha256: "4b8adef5312e5fce20abb2b10a2426f423b83a662e1dbb32aa12127a4af38bca",
    configUrl: "https://huggingface.co/rhasspy/piper-voices/resolve/main/ar/ar_JO/kareem/medium/ar_JO-kareem-medium.onnx.json",
    configSha256: "09f4f2134f392f7bd006708252bead7e0b836c51d368df0133dbd0f8efce3f22",
  },
  en: {
    file: "en_US-joe-medium.onnx",
    url: "https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/joe/medium/en_US-joe-medium.onnx",
    sha256: "abf4b998e34045cbd00eaf050de2de620f81ded6eb8b85a24b022a1c2b3f08d2",
    configUrl: "https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/joe/medium/en_US-joe-medium.onnx.json",
    configSha256: "9b91a652090ffa8a49e36569afa9acc8ead2b3a22a950e8e6ca11914f3e85d56",
  },
} as const;

/* Delivery follows the text's own register (Mai's rule): an
   Egyptian-colloquial part is read a touch livelier, a fusha part
   at a calm natural reading pace, English at a plain natural
   pace — never one stiff fixed cadence. Piper's length_scale
   below 1 speaks faster; Kareem's default pace is slow, so both
   Arabic registers sit slightly under 1. */
/* Podcast voices, retuned (Mai, 2026-12-12: «خلي صوت البودكاست
   أحلى من كده، الصوت ده مش عاجبني») on the SAME zero-cost local
   Piper engine — no new service, key or quota. The old tuning
   shifted Omar up 16-20% (chipmunk/robotic) and dragged the
   teacher down 6-8% with only 0.22s between sentences. Now the
   pitch gap is small and natural (teacher a touch deeper, Omar
   a touch younger), the teacher reads calmly and Omar a little
   livelier, sentence pauses breathe, and slightly richer noise
   scales restore natural intonation. Daemon and one-shot use
   these identical numbers. */
function podcastDelivery(lang: "ar" | "en", voice: string) {
  if (voice.startsWith("podcast-teacher")) {
    return { factor: 0.965, pace: lang === "en" ? 1.04 : 1.03, silence: 0.42, noise: 0.56, noiseW: 0.5, volume: 0.97 };
  }
  return { factor: 1.075, pace: lang === "en" ? 1.0 : 0.985, silence: 0.32, noise: 0.62, noiseW: 0.62, volume: 1.0 };
}
function isPodcastVoice(voice: string): boolean {
  return voice.startsWith("podcast-teacher") || voice.startsWith("podcast-omar");
}
/* The approved improved-dialect delivery (Mai, 2026-12-16 —
   «غيره لجديد»): every eg2 voice (lesson + both podcast
   speakers) gets the Egyptianized spoken text, calmer pace and
   longer breaths she approved in the sample. */
function isEg2Voice(voice: string): boolean {
  return voice === "lesson-eg2" || voice.endsWith("-eg2");
}
function lengthScale(lang: "ar" | "en", dialect: "eg" | "msa", voice = "lesson"): number {
  const base = lang === "en" ? 1.0 : dialect === "eg" ? 0.9 : 0.96;
  // Podcast pitch is shifted by the WAV sample-rate header; the
  // generation length compensates by the same factor so the
  // chosen calm/lively pace survives the pitch shift.
  if (isPodcastVoice(voice)) {
    const d = podcastDelivery(lang, voice);
    return d.pace * d.factor;
  }
  return base;
}
function pitchFactor(lang: "ar" | "en", voice = "lesson"): number {
  return isPodcastVoice(voice) ? podcastDelivery(lang, voice).factor : 1;
}
/* Fusha pronunciation prep for podcast Arabic only — the words
   and meaning never change; Latin acronyms Piper would mangle
   are spelled the way an Arabic presenter says them, and
   punctuation gets room to breathe. */
/* Egyptian-dialect improved variant (Mai, 2026-12-16 — «ممكن
   اللهجه تبق احسن كمان شويه», then after hearing the sample:
   «غيره لجديد»): the eg2 delivery is now THE student voice for
   «استمع للشرح» and both podcast speakers. Same Egyptian neural
   man, slightly calmer pace, longer breaths, and the SPOKEN text
   (never the written explanation) is gently Egyptianized: fusha
   connectors become the everyday Cairene words a teacher
   actually says, so the dialect lands stronger. */
const EG_SPOKEN_MAP: [string, string][] = [
  ["بالإضافة إلى ذلك", "وكمان"], ["على سبيل المثال", "يعني مثلًا"],
  ["في الحقيقة", "بصراحة"], ["لذلك", "عشان كده"], ["لهذا", "عشان كده"],
  ["يجب أن", "لازم"], ["يمكن أن", "ممكن"], ["نريد أن", "عايزين"],
  ["أريد أن", "عايز"], ["قبل أن", "قبل ما"], ["بعد أن", "بعد ما"],
  ["الآن", "دلوقتي"], ["اليوم", "النهاردة"], ["غدًا", "بكرة"], ["أمس", "إمبارح"],
  ["ماذا", "إيه"], ["لماذا", "ليه"], ["كيف", "إزاي"], ["عندما", "لما"],
  ["هذا", "ده"], ["هذه", "دي"], ["هؤلاء", "دول"], ["الذي", "اللي"],
  ["التي", "اللي"], ["الذين", "اللي"], ["ليس", "مش"], ["ليست", "مش"],
  ["جدًا", "أوي"], ["جدا", "أوي"], ["أيضًا", "كمان"], ["ايضا", "كمان"],
  ["كثيرًا", "كتير"], ["قليلًا", "شوية"], ["دائمًا", "دايمًا"],
  ["انظر", "بص"], ["لاحظ", "خد بالك"], ["تذكر", "افتكر"],
];
function egyptianizeSpokenText(text: string): string {
  let out = text;
  for (const [from, to] of EG_SPOKEN_MAP) {
    out = out.replace(new RegExp(`(?<![\u0600-\u06FF])${from}(?![\u0600-\u06FF])`, "g"), to);
  }
  out = out.replace(/\s*([،؛:؟!\.])\s*/g, "$1 ").replace(/\s+/g, " ").trim();
  if (out && !/[\.؟!…]$/.test(out)) out += ".";
  return out;
}
function preparePodcastText(text: string, lang: "ar" | "en", voice: string): string {
  if (lang === "ar" && isEg2Voice(voice)) return egyptianizeSpokenText(text);
  if (lang !== "ar" || !isPodcastVoice(voice)) return text;
  // Mai, 2026-12-16: English terms are read AS English by the
  // code-switching Egyptian engine — no acronym respelling, the
  // words never change; punctuation just gets room to breathe.
  let out = text.replace(/\s*([،؛:؟!\.])\s*/g, "$1 ").replace(/\s+/g, " ").trim();
  if (out && !/[\.؟!…]$/.test(out)) out += ".";
  return out;
}
/* Gentle podcast mastering: a soft low-pass takes the harsh
   synthetic edge off (warmer for the teacher), soft compression
   evens the level without clipping, and tiny fades remove
   clicks between segments. 16-bit PCM WAV only; anything else
   passes through untouched. */
function masterPodcastWav(wav: Buffer, voice: string): Buffer {
  if (!isPodcastVoice(voice) || wav.length <= 44) return wav;
  try {
    let dataAt = -1; let dataLen = 0; let bits = 0; let channels = 1;
    for (let at = 12; at + 8 <= wav.length;) {
      const id = wav.toString("latin1", at, at + 4);
      const size = wav.readUInt32LE(at + 4);
      if (id === "fmt ") { channels = wav.readUInt16LE(at + 10); bits = wav.readUInt16LE(at + 22); }
      if (id === "data") { dataAt = at + 8; dataLen = Math.min(size, wav.length - dataAt); break; }
      at += 8 + size + (size % 2);
    }
    if (dataAt < 0 || bits !== 16 || channels < 1) return wav;
    const out = Buffer.from(wav);
    const alpha = voice.startsWith("podcast-teacher") ? 0.34 : 0.46;
    const frames = Math.floor(dataLen / (2 * channels));
    const fade = Math.min(frames, 220);
    let lp = 0; let peak = 0;
    const samples = new Float64Array(frames * channels);
    for (let i = 0; i < frames * channels; i++) {
      const x = out.readInt16LE(dataAt + i * 2) / 32768;
      lp += alpha * (x - lp);
      let y = Math.tanh(1.12 * lp) / Math.tanh(1.12);
      const frame = Math.floor(i / channels);
      if (frame < fade) y *= frame / fade;
      if (frame >= frames - fade) y *= Math.max(0, (frames - frame) / fade);
      samples[i] = y;
      peak = Math.max(peak, Math.abs(y));
    }
    const gain = peak > 0.01 ? Math.min(1.6, 0.92 / peak) : 1;
    for (let i = 0; i < samples.length; i++) {
      const v = Math.max(-1, Math.min(1, (samples[i] ?? 0) * gain));
      out.writeInt16LE(Math.round(v * 32767), dataAt + i * 2);
    }
    return out;
  } catch {
    return wav;
  }
}

function shiftWavPitch(wav: Buffer, factor: number): Buffer {
  if (factor === 1 || wav.length <= 44) return wav;
  const out = Buffer.from(wav);
  try {
    const rate = out.readUInt32LE(24);
    const channels = out.readUInt16LE(22);
    const bits = out.readUInt16LE(34);
    const nextRate = Math.max(8000, Math.round(rate * factor));
    out.writeUInt32LE(nextRate, 24);
    out.writeUInt32LE(nextRate * channels * (bits / 8), 28);
  } catch { /* return the unshifted local audio */ }
  return out;
}

function paths(spaceDir: string) {
  const root = join(spaceDir, ".local-tts");
  return {
    root,
    venvPython: join(root, "venv", "bin", "python"),
    voicesDir: join(root, "voices"),
    cacheDir: join(root, "cache"),
    readyFile: join(root, "ready.json"),
    lockDir: join(root, "install.lock"),
    installScript: join(root, "install.sh"),
    installLog: join(root, "install.log"),
    daemonScript: join(root, "daemon.py"),
    daemonLog: join(root, "daemon.log"),
    socketPath: join(root, "tts-v3.sock"),
    daemonPidFile: join(root, "tts-v3.pid"),
    videoDir: join(root, "video-voice-eg"),
    videoReadyFile: join(root, "video-ready.json"),
    videoLockDir: join(root, "video-install.lock"),
    videoInstallScript: join(root, "video-install.sh"),
    videoInstallLog: join(root, "video-install.log"),
    videoDaemonScript: join(root, "video-daemon.py"),
    videoDaemonLog: join(root, "video-daemon.log"),
    videoSocketPath: join(root, "video-tts-v5.sock"),
  };
}

type Paths = ReturnType<typeof paths>;

export function isReady(p: Paths): boolean {
  try {
    if (!existsSync(p.venvPython)) return false;
    for (const v of Object.values(VOICES)) {
      if (!existsSync(join(p.voicesDir, v.file))) return false;
      if (!existsSync(join(p.voicesDir, `${v.file}.json`))) return false;
    }
    const ready = JSON.parse(readFileSync(p.readyFile, "utf8")) as { version?: string };
    return ready.version === ENGINE_VERSION;
  } catch {
    return false;
  }
}

/* One-time install, detached: create the venv, pip-install the
   pinned Piper, download + hash-verify the two male voices, then
   stamp ready.json LAST (its presence is the readiness signal).
   A lock directory keeps concurrent first presses from installing
   twice; a lock older than 25 minutes is treated as crashed and
   retried. The student never waits on this: the handler returns
   ok:false at once and the Gemini backup speaks meanwhile. */
export function startInstall(p: Paths): void {
  try {
    mkdirSync(p.root, { recursive: true });
    mkdirSync(p.voicesDir, { recursive: true });
    mkdirSync(p.cacheDir, { recursive: true });
    try {
      mkdirSync(p.lockDir);
    } catch {
      const age = Date.now() - statSync(p.lockDir).mtimeMs;
      if (age < 25 * 60_000) return; // an install is already running
      rmSync(p.lockDir, { recursive: true, force: true });
      mkdirSync(p.lockDir);
    }
    const downloads = Object.values(VOICES)
      .map(
        (v) => [
          `curl -fsSL --retry 3 -o "$VOICES/${v.file}.tmp" "${v.url}"`,
          `echo "${v.sha256}  $VOICES/${v.file}.tmp" | sha256sum -c -`,
          `mv "$VOICES/${v.file}.tmp" "$VOICES/${v.file}"`,
          `curl -fsSL --retry 3 -o "$VOICES/${v.file}.json.tmp" "${v.configUrl}"`,
          `echo "${v.configSha256}  $VOICES/${v.file}.json.tmp" | sha256sum -c -`,
          `mv "$VOICES/${v.file}.json.tmp" "$VOICES/${v.file}.json"`,
        ].join("\n"),
      )
      .join("\n");
    const script = [
      "#!/usr/bin/env bash",
      "set -euo pipefail",
      `ROOT=${JSON.stringify(p.root)}`,
      `VOICES=${JSON.stringify(p.voicesDir)}`,
      `trap 'rmdir "$ROOT/install.lock" 2>/dev/null || true' EXIT`,
      'echo "[local-tts] install started $(date -Is)"',
      'if [ ! -x "$ROOT/venv/bin/python" ]; then python3 -m venv "$ROOT/venv"; fi',
      '"$ROOT/venv/bin/pip" install --quiet --disable-pip-version-check "piper-tts==1.9.0"',
      downloads,
      `printf '{"version":"${ENGINE_VERSION}"}' > "$ROOT/ready.json.tmp"`,
      'mv "$ROOT/ready.json.tmp" "$ROOT/ready.json"',
      'echo "[local-tts] install ready $(date -Is)"',
      "",
    ].join("\n");
    writeFileSync(p.installScript, script, { mode: 0o755 });
    const logFd = openSync(p.installLog, "a");
    const child = spawn("bash", [p.installScript], {
      detached: true,
      stdio: ["ignore", logFd, logFd],
      env: process.env,
    });
    child.unref();
    closeSync(logFd);
  } catch {
    /* install could not even start — the backup chain speaks */
  }
}

/* Resident synthesis daemon: keeps both male voices loaded so a
   segment starts generating immediately. Sequential by design
   (the server CPU is shared; parallel inference would only make
   every student slower) — requests queue on the socket backlog,
   and the on-disk cache absorbs repeats. Exits after 45 idle
   minutes to hand the memory back; the handler restarts it on
   the next press. Protocol: 4-byte big-endian length + JSON
   request; reply: 4-byte length + JSON header, then (on ok)
   4-byte length + WAV bytes. */
const DAEMON_PY = `
import io, json, os, queue, socket, struct, sys, threading, wave
ROOT = sys.argv[1]
SOCK = os.path.join(ROOT, "tts-v3.sock")
PID = os.path.join(ROOT, "tts-v3.pid")
VOICE_FILES = {"ar": "ar_JO-kareem-medium.onnx", "en": "en_US-joe-medium.onnx"}
jobs = queue.Queue()

def synth(voices, text, lang, dialect, voice):
    from piper import PiperVoice, SynthesisConfig
    if lang not in voices:
        voices[lang] = PiperVoice.load(os.path.join(ROOT, "voices", VOICE_FILES[lang]))
    if lang == "en":
        scale = 1.0
    elif dialect == "eg":
        scale = 0.90
    else:
        scale = 0.96
    factor = 1.0
    silence = 0.22
    noise = 0.5
    noise_w = 0.333
    volume = 1.0
    if voice == "podcast-teacher":
        factor = 0.965
        scale = (1.04 if lang == "en" else 1.03) * factor
        silence = 0.42
        noise = 0.56
        noise_w = 0.5
        volume = 0.97
    elif voice == "podcast-omar":
        factor = 1.075
        scale = (1.0 if lang == "en" else 0.985) * factor
        silence = 0.32
        noise = 0.62
        noise_w = 0.62
        volume = 1.0
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        voices[lang].synthesize_wav(
            text, w,
            syn_config=SynthesisConfig(length_scale=scale, sentence_silence=silence, noise_scale=noise, noise_w_scale=noise_w, volume=volume),
        )
    wav = bytearray(buf.getvalue())
    if factor != 1.0 and len(wav) > 44:
        rate = int.from_bytes(wav[24:28], "little")
        channels = int.from_bytes(wav[22:24], "little")
        bits = int.from_bytes(wav[34:36], "little")
        next_rate = max(8000, round(rate * factor))
        wav[24:28] = next_rate.to_bytes(4, "little")
        wav[28:32] = (next_rate * channels * (bits // 8)).to_bytes(4, "little")
    return bytes(wav)

def worker():
    voices = {}
    while True:
        conn, req = jobs.get()
        try:
            wav = synth(voices, req["text"], req["lang"], req["dialect"], req.get("voice", "lesson"))
            send_frame(conn, json.dumps({"ok": True}).encode("utf-8"))
            send_frame(conn, wav)
        except Exception as exc:
            try:
                send_frame(conn, json.dumps({"ok": False, "error": str(exc)[:200]}).encode("utf-8"))
            except Exception:
                pass
        finally:
            try:
                conn.close()
            except Exception:
                pass
            jobs.task_done()

def recv_exact(conn, n):
    data = b""
    while len(data) < n:
        chunk = conn.recv(n - len(data))
        if not chunk:
            raise ConnectionError("closed")
        data += chunk
    return data

def send_frame(conn, payload):
    conn.sendall(struct.pack(">I", len(payload)) + payload)

try:
    os.unlink(SOCK)
except FileNotFoundError:
    pass
server = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
server.bind(SOCK)
server.listen(64)
server.settimeout(45 * 60)
with open(PID, "w", encoding="utf-8") as f:
    f.write(str(os.getpid()))
for _ in range(2):
    threading.Thread(target=worker, daemon=True).start()
print("[local-tts] daemon ready (2 workers)", flush=True)
while True:
    try:
        conn, _ = server.accept()
    except socket.timeout:
        break
    try:
        conn.settimeout(110)
        (size,) = struct.unpack(">I", recv_exact(conn, 4))
        req = json.loads(recv_exact(conn, size).decode("utf-8"))
        jobs.put((conn, req))
    except Exception:
        try:
            conn.close()
        except Exception:
            pass
try:
    os.unlink(SOCK)
except FileNotFoundError:
    pass
try:
    os.unlink(PID)
except FileNotFoundError:
    pass
`;

function ensureDaemonScript(p: Paths): void {
  try {
    const current = existsSync(p.daemonScript) ? readFileSync(p.daemonScript, "utf8") : "";
    if (current !== DAEMON_PY) writeFileSync(p.daemonScript, DAEMON_PY);
  } catch {
    /* the one-shot fallback below still works */
  }
}

function daemonAlive(p: Paths): boolean {
  try {
    const pid = Number(readFileSync(p.daemonPidFile, "utf8").trim());
    if (!Number.isInteger(pid) || pid <= 0) return false;
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export function startDaemon(p: Paths): void {
  try {
    if (daemonAlive(p)) return;
    ensureDaemonScript(p);
    const logFd = openSync(p.daemonLog, "a");
    const child = spawn(p.venvPython, [p.daemonScript, p.root], {
      detached: true,
      stdio: ["ignore", logFd, logFd],
      env: process.env,
    });
    child.unref();
    closeSync(logFd);
  } catch {
    /* caller falls back to one-shot / backup chain */
  }
}

export function daemonSynth(
  p: Paths,
  text: string,
  lang: "ar" | "en",
  dialect: "eg" | "msa",
  timeoutMs: number,
  voice = "lesson",
): Promise<Buffer | null> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (value: Buffer | null) => {
      if (settled) return;
      settled = true;
      try { socket.destroy(); } catch { /* noop */ }
      resolve(value);
    };
    const socket: Socket = connect(p.socketPath);
    const timer = setTimeout(() => done(null), timeoutMs);
    timer.unref?.();
    let buf = Buffer.alloc(0);
    let header: { ok?: boolean } | null = null;
    socket.on("connect", () => {
      const payload = Buffer.from(JSON.stringify({ text, lang, dialect, voice }), "utf8");
      const frame = Buffer.alloc(4 + payload.length);
      frame.writeUInt32BE(payload.length, 0);
      payload.copy(frame, 4);
      socket.write(frame);
    });
    socket.on("data", (chunk: Buffer) => {
      buf = Buffer.concat([buf, chunk]);
      for (;;) {
        if (buf.length < 4) return;
        const size = buf.readUInt32BE(0);
        if (buf.length < 4 + size) return;
        const payload = buf.subarray(4, 4 + size);
        buf = buf.subarray(4 + size);
        if (header === null) {
          try {
            header = JSON.parse(payload.toString("utf8")) as { ok?: boolean };
          } catch {
            clearTimeout(timer);
            done(null);
            return;
          }
          if (!header.ok) {
            clearTimeout(timer);
            done(null);
            return;
          }
        } else {
          clearTimeout(timer);
          done(Buffer.from(payload));
          return;
        }
      }
    });
    socket.on("error", () => { clearTimeout(timer); done(null); });
    socket.on("close", () => { clearTimeout(timer); done(null); });
  });
}

/* One-shot Piper process — the daemon's fallback (model reload
   costs a couple of seconds, still local, still no quota). */
export function oneShotSynth(
  p: Paths,
  text: string,
  lang: "ar" | "en",
  dialect: "eg" | "msa",
  voice = "lesson",
): Promise<Buffer | null> {
  return new Promise((resolve) => {
    const outFile = join(p.cacheDir, `.tmp-${process.pid}-${Date.now()}.wav`);
    let settled = false;
    const done = (value: Buffer | null) => {
      if (settled) return;
      settled = true;
      try { rmSync(outFile, { force: true }); } catch { /* noop */ }
      resolve(value);
    };
    try {
      const child = spawn(
        p.venvPython,
        [
          "-m", "piper",
          "-m", join(p.voicesDir, VOICES[lang].file),
          "--length-scale", String(lengthScale(lang, dialect, voice)),
          "--sentence-silence", String(isPodcastVoice(voice) ? podcastDelivery(lang, voice).silence : 0.22),
          ...(isPodcastVoice(voice) ? [
            "--noise-scale", String(podcastDelivery(lang, voice).noise),
            "--noise-w-scale", String(podcastDelivery(lang, voice).noiseW),
            "--volume", String(podcastDelivery(lang, voice).volume),
          ] : []),
          "-f", outFile,
        ],
        { stdio: ["pipe", "ignore", "ignore"], env: process.env },
      );
      const timer = setTimeout(() => {
        try { child.kill("SIGKILL"); } catch { /* noop */ }
        done(null);
      }, 40_000);
      timer.unref?.();
      child.on("error", () => { clearTimeout(timer); done(null); });
      child.on("close", (code) => {
        clearTimeout(timer);
        if (code !== 0) { done(null); return; }
        try {
          const wav = readFileSync(outFile);
          done(wav.length > 44 ? shiftWavPitch(wav, pitchFactor(lang, voice)) : null);
        } catch {
          done(null);
        }
      });
      child.stdin.end(text);
    } catch {
      done(null);
    }
  });
}


/* ===== THE VIDEO VOICE — a DIFFERENT man for «فيديو شرح الدرس»
   (Mai, 2026-12-11: «صوت مختلف عن اللي موجود نهائي ولهجة أحسن»,
   then, after hearing the first video voice: «اللهجه مش مصريه
   كفايه والصوت روبوتى ومش طبيعي»). The first video voice
   (tiny-voca arcs_male, an MSA/code-switching model with Egyptian
   consonants patched on at the phoneme level and a -2.4 pitch
   shift) is RETIRED: it sounded robotic and not Egyptian enough.
   The video now speaks with tiny-voca-NEURAL-EGYPTIAN
   (Apache-2.0, oddadmix) — a model TRAINED on Egyptian Arabic
   (Cairene) with English code-switching, whose hand-built
   source-filter synthesizer is replaced by a small neural sound
   generator, which removes the buzzy robotic timbre. Male voice
   `arzcs_male`: measured F0 median ≈ 120-133 Hz on generated
   lesson narration — the warm, deep register of Mai's reference
   narrator (≈134 Hz) NATURALLY, with no pitch shifting at all,
   and a wide natural intonation range. Egyptian dialect is not
   patched on: the front end is a Cairene G2P (arz_frontend + a
   fork of espeak-ng with a native `arz` voice, GPL-3.0 like
   espeak-ng, built once at install) that adds Egyptian vowels,
   gemination and Cairene stress, so even a fusha book sentence
   is PRONOUNCED the Egyptian way (ج = g, ق = glottal stop,
   ث = s/t, الـ assimilation, Egyptian numbers). English ICT
   terms inside Arabic sentences go through the dizione
   phonemizer, and full English narration (Languages track) is
   read by the same man. Runs ON THIS SERVER (ONNX, ~35x real
   time measured: a scene generates in well under a second) —
   no external service, no key, no quota, however many students
   watch. Files install once into .local-tts/video-voice-eg,
   SHA-256 pinned; a resident daemon (own socket, so the lesson
   voice is never touched) keeps the model + front end loaded
   and warm. While installing, the handler answers ok:false and
   the action chain uses its Gemini backup man (Achird — also
   different from the lesson voice). */
const VIDEO_ENGINE_VERSION = "tiny-voca-neural-egyptian-arzcs-male+espeak-arz+v2";
const VIDEO_VOICE_BASE =
  "https://huggingface.co/oddadmix/tiny-voca-neural-egyptian-code-switching/resolve/main/";
const VIDEO_VOICE_FILES: { path: string; sha256: string }[] = [
  { path: "LICENSE", sha256: "cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30" },
  { path: "code/arz_frontend/__init__.py", sha256: "40dc0249e44006738683171d8763760813c675742d29e8073806f0349792c0aa" },
  { path: "code/arz_frontend/clean.py", sha256: "18c57b37904acd0f85a6896f3601f3a9bf5b15557fb5504fc61074b9e37c7ded" },
  { path: "code/arz_frontend/gender.py", sha256: "61d5ef229e6592bee164a50bf6b257c2a65bc1be49366e5df6882873202cb5b2" },
  { path: "code/arz_frontend/homographs.py", sha256: "6beb4dc66a31d047da9dd36667c182992bc02f284a345705ab2c61b163157233" },
  { path: "code/arz_frontend/latin.py", sha256: "910b19a760a41fe176575f635c4fc984366780b3728c0f8a9236bd1bc75fd8f2" },
  { path: "code/arz_frontend/lexdata.py", sha256: "115edd15d170933cc1f5b2230f986fbf59ba2a5c6c57099d4b0d3462d9a42288" },
  { path: "code/arz_frontend/lexicon.py", sha256: "a0b098419a1ef9089f7fbabcf72709f387878aca5e1c9a7175e13bd5b61698b2" },
  { path: "code/arz_frontend/normalize.py", sha256: "d07b04d983ac6903cd03178bb81933849cf907b2a3f7b3fd0c0b68b82a6024da" },
  { path: "code/arz_frontend/numbers.py", sha256: "85424a5cf9966c551f8ede92d53ecbc6b08adf05cdf1aff719472a80a20075a3" },
  { path: "code/arz_frontend/phonemize.py", sha256: "861561364b5b56496c983cdb382ecbd74c0f5727c1bb5913b10879a16d7b2311" },
  { path: "code/arz_frontend/pipeline.py", sha256: "ddef7c700b7fa6d94a931e3c11ab8881501a988ba885c18a7c99916ff84b48ac" },
  { path: "code/arz_frontend/postprocess.py", sha256: "019e46ea9ca1fc6430dc46b79d358d279f2b208c047bc9b9079bc88b5466b65c" },
  { path: "code/arz_frontend/sandhi.py", sha256: "b1c765b7e33a256f88bfe2c24553c70a8394890d09c3c7acad7f644adb3f7c39" },
  { path: "code/arz_frontend/variants.py", sha256: "151c945b070972fa19a9c419d18c9d413fe6303b7d375e6717b2a860d6c2beee" },
  { path: "code/arz_frontend/vocab.py", sha256: "6ceb3be661f7cdb866b74a98b438afbbe95df303eca3eb430308ec83acabe75c" },
  { path: "code/dizione/LICENSE", sha256: "cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30" },
  { path: "code/dizione/__init__.py", sha256: "24217fbe139a40de36a7cbb73dafb771559c87194c9ce9098e8e65b9d7f4a4f3" },
  { path: "code/dizione/__main__.py", sha256: "7283fe453b4d25042748b617a0b5f436d2965dac1f2cddc2d1d6c859fff5a3b1" },
  { path: "code/dizione/align.py", sha256: "9c14ba39de859f8008df6138dbd8cbed50f254043ddadfd4ebfef1dd3ca9b794" },
  { path: "code/dizione/convert.py", sha256: "a88320f514615ec5e790983ddd800f9de6849af096fa36d0b4c962122d986405" },
  { path: "code/dizione/data/abbreviations.txt", sha256: "89064821a56c06aa38756642b9774b561edc53399b433f2b2dbc07156c6df2f7" },
  { path: "code/dizione/data/chat.txt", sha256: "6b8e80ffca0c15917aff103d5805a0a62b43d7e3fbce5a7c9a4ca0b707eec1ce" },
  { path: "code/dizione/data/endings.txt", sha256: "ce4ab4798e96b6adec09d3bd5d1d0413976460cb8d02092377d67bd18f34d9c3" },
  { path: "code/dizione/data/exceptions.txt", sha256: "978f6687c0c919b59ef391f29d64d2f82ef43d37150ef4b5a88a6c9394c1fcbd" },
  { path: "code/dizione/data/function_words.txt", sha256: "d74956771ca5dcd8247b2eb9c2ceadcf525ad3e6df621361071a3e1ee6f9e148" },
  { path: "code/dizione/data/homograph_fixes.txt", sha256: "fcaa38ab846ed3f9122c90a027b770e59f37d46581295acb2a797f33e7e5e504" },
  { path: "code/dizione/data/homograph_rules.txt", sha256: "7971282ac2f3ed80934881f4c9f9a2348b2f1e7634df6947cb5f1847a87782ec" },
  { path: "code/dizione/data/letters.txt", sha256: "1cb533378c70c437b952b3938df48f5e94e18187bf612f4881b339ccf5b06882" },
  { path: "code/dizione/data/phrases.txt", sha256: "9cd5e6b2ed62cfe838738aae88287a163055ae09493a56568ccdd9daab9183bd" },
  { path: "code/dizione/data/units.txt", sha256: "b1ebe3d00c9da9579e9d6dcef6cd6a843505c82f1553fa7ec111a740b7a06e5a" },
  { path: "code/dizione/engine.py", sha256: "2d85a4a9d6295c085caf3676a791e470b613abcf4ddaf284d6afce84288a1c1a" },
  { path: "code/dizione/g2p.py", sha256: "7eae21ddbb9722f45e68f514eeaf6720cec9b7b230b9215b2dd05b84a80ea79a" },
  { path: "code/dizione/homographs.py", sha256: "3d194cedfaab6351e7f70690b22fe46ca30d29edac56ce0c07b0b19cf6eee2b9" },
  { path: "code/dizione/morphology.py", sha256: "4f529bc6f6e42f5ada13ff4abb9219559d0d405e999ed0814df117e08e679ced" },
  { path: "code/dizione/normalize.py", sha256: "1bc131f6de7afcdc713d162f9a5f186caf3f2a36b3d89a1887913530b8a09bf9" },
  { path: "code/dizione/sentence.py", sha256: "e2f973a67d7d681d6fc88a28d3337687b095da297dbfa2fcd7f0f1c2e131876b" },
  { path: "code/dizione/symbols.py", sha256: "e66f42fc7f14f7971151abd28b1c1c4c080e2697552a934ee445afd91e8ee879" },
  { path: "code/dizione/tables.py", sha256: "3ea77dd4ce7eb1c11af4ea59befff912c64ab0810c44048acd2f7ac4638ec567" },
  { path: "code/tiny_voca/text.py", sha256: "e1c2378243e995096b77baa568d8c8f3b78310566b998fc145fdc673ea82924c" },
  { path: "config.json", sha256: "86549e48e51f1556d64f6c405aa29a94d3fb1a94e03b0935651006fb59d34086" },
  { path: "espeak-ng-arz.tar.gz", sha256: "d6d1c6444acd0263b2aebcebf87fe516e3a8708fed012af8607ecb8044e9030f" },
  { path: "phonemizer/LICENSE.cmudict", sha256: "bd4ce8e44170a5f9f481310ca85c51de3c4f851a65e679b40e603b143bd3542a" },
  { path: "phonemizer/LICENSE.homograph-data", sha256: "cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30" },
  { path: "phonemizer/align.json", sha256: "864763dbd558a864950266b2c30627f1cad203e75062ee842ee63c653e823b75" },
  { path: "phonemizer/g2p.json", sha256: "c518fd839ea0109c0b2b4f778c17506bf0d7653557b8b8c97a4c8dd9883d4432" },
  { path: "phonemizer/g2p.npz", sha256: "eb3fd519ff00e72d850928d2fccb968adc36134bca2f3bda09de7e794c2ed01b" },
  { path: "phonemizer/homographs.json", sha256: "9c3a96fcdf79fa27d1b3686dc6a507c37e4f754966928608ee9ddb617ba39192" },
  { path: "phonemizer/lexicon.json", sha256: "4d67c1f94b86405a5b8766fb13b8cd92a1371204767dd709582a337e8e0ab334" },
  { path: "phonemizer/lexicon.tsv", sha256: "3fc930345c6b3cabc533981c4b212fa309eec83913fcdbd42919338270d64b06" },
  { path: "phonemizer/sources.json", sha256: "f4c54924d30a5bc0bc1e3d7b058adb924484b3fab8541bc8d8bcecfb028fdbad" },
  { path: "tiny-voca-neural-egyptian-fp32.onnx", sha256: "f3099dc042bfb9c66d0f61802c23e11c0f601102c618a751deb3dee4e8716a64" },
];

function isVideoReady(p: Paths): boolean {
  try {
    if (!existsSync(p.venvPython)) return false;
    if (!existsSync(join(p.videoDir, "tiny-voca-neural-egyptian-fp32.onnx"))) return false;
    if (!existsSync(join(p.videoDir, "espeak-arz", "build", "src", "espeak-ng"))) return false;
    const ready = JSON.parse(readFileSync(p.videoReadyFile, "utf8")) as { version?: string };
    return ready.version === VIDEO_ENGINE_VERSION;
  } catch {
    return false;
  }
}

function startVideoInstall(p: Paths): void {
  try {
    ensureVideoDaemonScript(p);
    mkdirSync(p.root, { recursive: true });
    mkdirSync(p.videoDir, { recursive: true });
    mkdirSync(p.cacheDir, { recursive: true });
    try {
      mkdirSync(p.videoLockDir);
    } catch {
      const age = Date.now() - statSync(p.videoLockDir).mtimeMs;
      if (age < 25 * 60_000) return;
      rmSync(p.videoLockDir, { recursive: true, force: true });
      mkdirSync(p.videoLockDir);
    }
    const downloads = VIDEO_VOICE_FILES.map((f) =>
      [
        `mkdir -p "$VIDEO/$(dirname "${f.path}")"`,
        // A file already on disk with the pinned hash is kept, so a
        // retried install never re-downloads the 54 MB espeak fork.
        `if [ -f "$VIDEO/${f.path}" ] && echo "${f.sha256}  $VIDEO/${f.path}" | sha256sum -c - >/dev/null 2>&1; then echo "[video-tts] keep ${f.path}"; else curl -fsSL --retry 3 -o "$VIDEO/${f.path}.tmp" "${VIDEO_VOICE_BASE}${f.path}" && echo "${f.sha256}  $VIDEO/${f.path}.tmp" | sha256sum -c - && mv "$VIDEO/${f.path}.tmp" "$VIDEO/${f.path}"; fi`,
      ].join("\n"),
    ).join("\n");
    const script = [
      "#!/usr/bin/env bash",
      "set -euo pipefail",
      `ROOT=${JSON.stringify(p.root)}`,
      `VIDEO=${JSON.stringify(p.videoDir)}`,
      'trap \'rmdir "$ROOT/video-install.lock" 2>/dev/null || true\' EXIT',
      'echo "[video-tts] install started $(date -Is)"',
      'if [ ! -x "$ROOT/venv/bin/python" ]; then python3 -m venv "$ROOT/venv"; fi',
      // piper-tts brings the pinned CPU onnxruntime + numpy the
      // video daemon runs on (same venv as the lesson voice).
      '"$ROOT/venv/bin/pip" install --quiet --disable-pip-version-check "piper-tts==1.9.0"',
      downloads,
      // Build the espeak-ng fork with the native Cairene `arz`
      // voice (the Egyptian front end's G2P; a stock espeak-ng
      // would silently produce non-Egyptian phonemes).
      'mkdir -p "$VIDEO/espeak-arz"',
      'tar xzf "$VIDEO/espeak-ng-arz.tar.gz" -C "$VIDEO/espeak-arz"',
      'cmake -S "$VIDEO/espeak-arz" -B "$VIDEO/espeak-arz/build" -DCMAKE_BUILD_TYPE=Release -DUSE_LIBPCAUDIO=OFF -DUSE_LIBSONIC=OFF -DUSE_MBROLA=OFF',
      'cmake --build "$VIDEO/espeak-arz/build" -j4 --target espeak-ng',
      'cmake --build "$VIDEO/espeak-arz/build" -j4 --target data',
      'ESPEAK_DATA_PATH="$VIDEO/espeak-arz/build" "$VIDEO/espeak-arz/build/src/espeak-ng" --voices | grep -q " arz "',
      // End-to-end warmup: phonemize + synthesize one Egyptian
      // sentence through the real daemon code before stamping
      // ready, so a broken install never claims to be ready.
      '"$ROOT/venv/bin/python" "$ROOT/video-daemon.py" "$ROOT" --check',
      `printf '{"version":"${VIDEO_ENGINE_VERSION}"}' > "$ROOT/video-ready.json.tmp"`,
      'mv "$ROOT/video-ready.json.tmp" "$ROOT/video-ready.json"',
      'echo "[video-tts] install ready $(date -Is)"',
      "",
    ].join("\n");
    writeFileSync(p.videoInstallScript, script, { mode: 0o755 });
    const logFd = openSync(p.videoInstallLog, "a");
    const child = spawn("bash", [p.videoInstallScript], {
      detached: true,
      stdio: ["ignore", logFd, logFd],
      env: process.env,
    });
    child.unref();
    closeSync(logFd);
  } catch {
    /* install could not start — the backup chain speaks */
  }
}

const VIDEO_DAEMON_PY = `
import io, json, os, re, socket, struct, sys, types, wave
ROOT = sys.argv[1]
VIDEO = os.path.join(ROOT, "video-voice-eg")
SOCK = os.path.join(ROOT, "video-tts-v5.sock")
os.environ["DIZIONE_DATA"] = os.path.join(VIDEO, "phonemizer")
os.environ["ARZ_ESPEAK_ROOT"] = os.path.join(VIDEO, "espeak-arz", "build")
sys.path.insert(0, os.path.join(VIDEO, "code"))
# The tiny_voca package __init__ imports PyTorch; register a stub
# package pointing at the same directory so only the ONNX text
# front end loads (the model itself runs on onnxruntime CPU).
_pkg = types.ModuleType("tiny_voca")
_pkg.__path__ = [os.path.join(VIDEO, "code", "tiny_voca")]
sys.modules["tiny_voca"] = _pkg
import numpy as np
import onnxruntime as ort
from tiny_voca.text import phonemize

SESSION = ort.InferenceSession(
    os.path.join(VIDEO, "tiny-voca-neural-egyptian-fp32.onnx"),
    providers=["CPUExecutionProvider"])
MALE = 0  # arzcs_male, first speaker in config.json
SPEED = 1.0  # the reference narrator's steady pace, as trained

VOICE_DELIVERY = {
    # Mai, 2026-12-16: this Egyptian neural man is now THE platform
    # voice for «استمع للشرح» and both podcast speakers.
    "lesson": (1.0, 1.0),
    "lesson-eg2": (0.96, 1.0),
    "video": (1.0, 1.0),
    "podcast-teacher": (0.97, 1.0),
    "podcast-omar": (1.07, 1.06),
    # Approved eg2 delivery (Mai, 2026-12-16): each podcast
    # speaker keeps his own pitch/character, paced by the same
    # 0.96 factor as the approved lesson sample.
    "podcast-teacher-eg2": (0.9312, 1.0),
    "podcast-omar-eg2": (1.0272, 1.06),
}

def synth_chunk(text, speed):
    p = phonemize(text)
    audio, _dur = SESSION.run(None, {
        "tokens": np.array([p.ids], dtype=np.int64),
        "stress": np.array([p.stress], dtype=np.int64),
        "voice": np.array([MALE], dtype=np.int64),
        "speed": np.array([speed], np.float32),
    })
    return np.asarray(audio[0], dtype=np.float32)

def breaths(text):
    # Sentence-sized breaths with a natural pause between them,
    # like a real narrator: a longer breath after a full stop, a
    # shorter one after a clause comma in a long sentence. The
    # punctuation itself stays in the chunk, so the model also
    # lengthens the final syllable and lets the pitch fall.
    out = []
    for part in re.split(r"(?<=[.!?\u061f\u2026])\s+", text.strip()):
        part = part.strip()
        if not part:
            continue
        while len(part) > 230:
            cut = max(part.rfind("\u060c", 0, 230), part.rfind("\u061b", 0, 230),
                      part.rfind(",", 0, 230), part.rfind(" ", 0, 210))
            if cut < 60:
                break
            out.append((part[:cut + 1].strip(), 0.18))
            part = part[cut + 1:].strip()
        if part:
            out.append((part, 0.34))
    return out or [(text, 0.0)]

def synth(text, voice="lesson"):
    speed, pitch = VOICE_DELIVERY.get(voice, (1.0, 1.0))
    chunks = []
    parts = breaths(text)
    for i, (chunk, gap) in enumerate(parts):
        if i:
            gap_scale = 1.3 if voice.endswith("eg2") else 1.0
            chunks.append(np.zeros(int(24000 * parts[i - 1][1] * gap_scale), dtype=np.float32))
        chunks.append(synth_chunk(chunk, speed))
    a = np.concatenate(chunks) if chunks else np.zeros(2400, dtype=np.float32)
    peak = float(np.max(np.abs(a))) if a.size else 0.0
    if peak > 0:
        a = a * min(0.89 / peak, 3.5)
    pcm = (np.clip(a, -1, 1) * 32767).astype(np.int16)
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(24000)
        w.writeframes(pcm.tobytes())
    wav = bytearray(buf.getvalue())
    if pitch != 1.0 and len(wav) > 44:
        # Omar reads a touch younger: a small sample-rate pitch
        # lift on the SAME Egyptian man, never a different engine.
        rate = int.from_bytes(wav[24:28], "little")
        next_rate = max(8000, round(rate * pitch))
        wav[24:28] = next_rate.to_bytes(4, "little")
        wav[28:32] = (next_rate * 2).to_bytes(4, "little")
    return bytes(wav)

if "--check" in sys.argv:
    # Install-time end-to-end verification (front end + model).
    wav = synth("\u0623\u0647\u0644\u0627\u064b \u0628\u064a\u0643\u060c \u0627\u0644\u0646\u0647\u0627\u0631\u062f\u0629 \u0647\u0646\u0634\u0631\u062d \u0627\u0644\u062f\u0631\u0633 \u0639\u0644\u0649 \u0645\u0647\u0644\u0646\u0627.")
    assert len(wav) > 44, "warmup produced no audio"
    print("[video-tts] check ok", len(wav), flush=True)
    sys.exit(0)

# Warm the Egyptian front end (lexicon + espeak) and the model
# before accepting, so the first real scene starts at once.
try:
    synth("\u0623\u0647\u0644\u0627\u064b \u0628\u064a\u0643.")
except Exception:
    pass

def recv_exact(conn, n):
    data = b""
    while len(data) < n:
        chunk = conn.recv(n - len(data))
        if not chunk:
            raise ConnectionError("closed")
        data += chunk
    return data

def send_frame(conn, payload):
    conn.sendall(struct.pack(">I", len(payload)) + payload)

try:
    os.unlink(SOCK)
except FileNotFoundError:
    pass
server = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
server.bind(SOCK)
server.listen(64)
server.settimeout(45 * 60)
print("[video-tts] daemon ready", flush=True)
while True:
    try:
        conn, _ = server.accept()
    except socket.timeout:
        break
    try:
        conn.settimeout(100)
        (size,) = struct.unpack(">I", recv_exact(conn, 4))
        req = json.loads(recv_exact(conn, size).decode("utf-8"))
        wav = synth(req["text"], req.get("voice", "lesson"))
        send_frame(conn, json.dumps({"ok": True}).encode("utf-8"))
        send_frame(conn, wav)
    except Exception as exc:
        try:
            send_frame(conn, json.dumps({"ok": False, "error": str(exc)[:200]}).encode("utf-8"))
        except Exception:
            pass
    finally:
        try:
            conn.close()
        except Exception:
            pass
try:
    os.unlink(SOCK)
except FileNotFoundError:
    pass
`;

function ensureVideoDaemonScript(p: Paths): void {
  try {
    const current = existsSync(p.videoDaemonScript) ? readFileSync(p.videoDaemonScript, "utf8") : "";
    if (current !== VIDEO_DAEMON_PY) writeFileSync(p.videoDaemonScript, VIDEO_DAEMON_PY);
  } catch { /* one-shot fallback below */ }
}

function startVideoDaemon(p: Paths): void {
  try {
    // One waking daemon only (2026-12-21 podcast fix): the podcast
    // prefetches segments in parallel, and every parallel miss used
    // to spawn its own daemon; the spawns unlinked and rebound the
    // same socket over each other and the first requests died.
    // A fresh lock directory means a daemon is already waking.
    const lockDir = join(p.root, "video-daemon.lock");
    try {
      const age = Date.now() - statSync(lockDir).mtimeMs;
      if (age < 25_000) return;
      rmSync(lockDir, { recursive: true, force: true });
    } catch { /* no lock yet */ }
    try { mkdirSync(lockDir, { recursive: true }); } catch { /* best effort */ }
    ensureVideoDaemonScript(p);
    const logFd = openSync(p.videoDaemonLog, "a");
    const child = spawn(p.venvPython, [p.videoDaemonScript, p.root], {
      detached: true,
      stdio: ["ignore", logFd, logFd],
      env: process.env,
    });
    child.unref();
    closeSync(logFd);
  } catch { /* caller falls back to the backup chain */ }
}

function videoDaemonSynth(
  p: Paths,
  text: string,
  lang: "ar" | "en",
  dialect: "eg" | "msa",
  timeoutMs: number,
  voice = "lesson",
): Promise<Buffer | null> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (value: Buffer | null) => {
      if (settled) return;
      settled = true;
      try { socket.destroy(); } catch { /* noop */ }
      resolve(value);
    };
    const socket: Socket = connect(p.videoSocketPath);
    const timer = setTimeout(() => done(null), timeoutMs);
    timer.unref?.();
    let buf = Buffer.alloc(0);
    let header: { ok?: boolean } | null = null;
    socket.on("connect", () => {
      const payload = Buffer.from(JSON.stringify({ text, lang, dialect, voice }), "utf8");
      const frame = Buffer.alloc(4 + payload.length);
      frame.writeUInt32BE(payload.length, 0);
      payload.copy(frame, 4);
      socket.write(frame);
    });
    socket.on("data", (chunk: Buffer) => {
      buf = Buffer.concat([buf, chunk]);
      for (;;) {
        if (buf.length < 4) return;
        const size = buf.readUInt32BE(0);
        if (buf.length < 4 + size) return;
        const payload = buf.subarray(4, 4 + size);
        buf = buf.subarray(4 + size);
        if (header === null) {
          try {
            header = JSON.parse(payload.toString("utf8")) as { ok?: boolean };
          } catch {
            clearTimeout(timer);
            done(null);
            return;
          }
          if (!header.ok) {
            clearTimeout(timer);
            done(null);
            return;
          }
        } else {
          clearTimeout(timer);
          done(Buffer.from(payload));
          return;
        }
      }
    });
    socket.on("error", () => { clearTimeout(timer); done(null); });
    socket.on("close", () => { clearTimeout(timer); done(null); });
  });
}

function pruneCache(p: Paths): void {
  try {
    const entries = readdirSync(p.cacheDir)
      .filter((name) => name.endsWith(".wav") && !name.startsWith(".tmp-"))
      .map((name) => ({ name, mtime: statSync(join(p.cacheDir, name)).mtimeMs }))
      .sort((a, b) => a.mtime - b.mtime);
    if (entries.length <= 600) return;
    for (const entry of entries.slice(0, entries.length - 500)) {
      try { rmSync(join(p.cacheDir, entry.name), { force: true }); } catch { /* noop */ }
    }
  } catch {
    /* pruning is housekeeping only */
  }
}

const fail = (note: string) => ({
  ok: false,
  audioBase64: "",
  mimeType: "audio/wav" as const,
  cached: false,
  note,
});

let memoRenderSeq = 0;

export const localVoiceHandlers = definePrivilegedHandlers(localVoiceContracts, {
  readBookFile: async (args) => {
    try {
      const pdf = readFileSync(join(args.spaceDir, "books", args.fileName));
      if (pdf.length < 1000 || pdf.subarray(0, 4).toString("latin1") !== "%PDF") {
        return { ok: false, pdfBase64: "", note: "bad-pdf" };
      }
      return { ok: true, pdfBase64: pdf.toString("base64"), note: "book" };
    } catch {
      return { ok: false, pdfBase64: "", note: "unavailable" };
    }
  },
  // Render one lesson's pages of an uploaded book to JPEGs with
  // pdftoppm (poppler, free, on this host) in an isolated per-run
  // folder. Only the whitelisted book file and a capped page range
  // are ever read; the caller caches the pages in blobs.
  renderBookPages: async (args) => {
    const failPages = (note: string) => ({ ok: false, pagesBase64: [] as string[], note });
    const from = Math.max(1, Math.min(args.fromPage, args.toPage));
    const to = Math.min(Math.max(args.fromPage, args.toPage), from + 39);
    const workRoot = join(args.spaceDir, ".book-pages");
    const runDir = join(workRoot, `run-${process.pid}-${Date.now()}-${++memoRenderSeq}`);
    try {
      const bookPath = join(args.spaceDir, "books", args.fileName);
      if (!existsSync(bookPath)) return failPages("unavailable");
      mkdirSync(runDir, { recursive: true });
      const rendered = await new Promise<boolean>((resolve) => {
        let settled = false;
        const done = (v: boolean) => { if (!settled) { settled = true; resolve(v); } };
        let child;
        try {
          child = spawn("pdftoppm", [
            "-jpeg", "-r", "120", "-jpegopt", "quality=82",
            "-f", String(from), "-l", String(to),
            bookPath, join(runDir, "p"),
          ], { stdio: "ignore" });
        } catch {
          done(false);
          return;
        }
        const timer = setTimeout(() => { try { child.kill("SIGKILL"); } catch { /* already gone */ } done(false); }, 90_000);
        child.on("error", () => { clearTimeout(timer); done(false); });
        child.on("close", (code) => { clearTimeout(timer); done(code === 0); });
      });
      if (!rendered) return failPages("render-failed");
      const files = readdirSync(runDir)
        .filter((f) => f.endsWith(".jpg"))
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      if (!files.length) return failPages("no-pages");
      const pagesBase64 = files.map((f) => readFileSync(join(runDir, f)).toString("base64"));
      if (pagesBase64.some((p) => p.length < 2000)) return failPages("bad-page");
      return { ok: true, pagesBase64, note: "pages" };
    } catch {
      return failPages("unavailable");
    } finally {
      try { rmSync(runDir, { recursive: true, force: true }); } catch { /* temp folder cleanup is best-effort */ }
    }
  },
  // Render the unified lesson-memo HTML to a real PDF with headless
  // LibreOffice in an isolated per-run profile (concurrent students
  // never collide). The HTML is server-built and fully escaped; no
  // script ever reaches the converter.
  renderMemoPdf: async (args) => {
    const failPdf = (note: string) => ({ ok: false, pdfBase64: "", note });
    const workRoot = join(args.spaceDir, ".memo-pdf");
    const runDir = join(workRoot, `run-${process.pid}-${Date.now()}-${++memoRenderSeq}`);
    try {
      mkdirSync(runDir, { recursive: true });
      const htmlFile = join(runDir, "memo.html");
      writeFileSync(htmlFile, args.html, "utf8");
      const converted = await new Promise<boolean>((resolve) => {
        let settled = false;
        const done = (v: boolean) => { if (!settled) { settled = true; resolve(v); } };
        let child;
        try {
          child = spawn("libreoffice", [
            `-env:UserInstallation=file://${join(runDir, "profile")}`,
            "--headless", "--norestore", "--convert-to", "pdf",
            "--outdir", runDir, htmlFile,
          ], { stdio: "ignore", env: { ...process.env, HOME: runDir } });
        } catch {
          done(false);
          return;
        }
        const timer = setTimeout(() => { try { child.kill("SIGKILL"); } catch { /* already gone */ } done(false); }, 90_000);
        child.on("error", () => { clearTimeout(timer); done(false); });
        child.on("close", (code) => { clearTimeout(timer); done(code === 0); });
      });
      if (!converted) return failPdf("convert-failed");
      const pdf = readFileSync(join(runDir, "memo.pdf"));
      if (pdf.length < 1000 || pdf.subarray(0, 4).toString("latin1") !== "%PDF") return failPdf("bad-pdf");
      return { ok: true, pdfBase64: pdf.toString("base64"), note: "libreoffice" };
    } catch {
      return failPdf("unavailable");
    } finally {
      try { rmSync(runDir, { recursive: true, force: true }); } catch { /* housekeeping only */ }
    }
  },
  synthesizeLocalSpeech: async (args) => {
    const p = paths(args.spaceDir);
    // Read-aloud cleaning that Piper needs: tatweel and control
    // characters only — the words themselves are read exactly as
    // the explanation wrote them (colloquial stays colloquial).
    const voiceKindEarly = args.voice ?? "lesson";
    const text = preparePodcastText(
      args.text.replace(/ـ/g, "").replace(/[\u0000-\u0008\u000b-\u001f]/g, " ").trim(),
      args.lang, voiceKindEarly,
    );
    if (!text) return fail("empty");
    try {
      mkdirSync(p.cacheDir, { recursive: true });
    } catch {
      return fail("unavailable");
    }
    const voiceKind = args.voice ?? "lesson";
    const cacheKey = createHash("sha256")
      .update(`${VIDEO_ENGINE_VERSION}|egvoice-v5-eg2|${voiceKind}|${args.lang}|${args.dialect}|${text}`)
      .digest("hex");
    const cacheFile = join(p.cacheDir, `${cacheKey}.wav`);
    try {
      const hit = readFileSync(cacheFile);
      if (hit.length > 44) {
        return { ok: true, audioBase64: hit.toString("base64"), mimeType: "audio/wav" as const, cached: true, note: "cache" };
      }
    } catch {
      /* cache miss — generate below */
    }
    // THE PLATFORM VOICE (Mai, 2026-12-16 — «صوت استمع لشرح وصوت
    // البودكاست مش عاجبني نهائي خالص عاوزه اغيرهم… لهجته حلوه
    // وبيقرا الاسماء صح وبيقرا الانجلش انجلش والعربي عربي بس يبق
    // متولد من داخل المنصه ومتاح لكل الطلبه»): lesson narration
    // AND both podcast speakers now speak with the Egyptian
    // neural man (tiny-voca-neural-egyptian arzcs_male) that used
    // to serve only the video — Cairene dialect natively, English
    // terms read as English inside Arabic sentences, full English
    // read as English, generated on this server, no key, no
    // quota, however many students listen. The Piper Kareem/Joe
    // voices are retired from every surface; if the Egyptian
    // engine cannot speak, the failure is honest — the disliked
    // voice never silently returns.
    if (!isVideoReady(p)) {
      startVideoInstall(p);
      const installDeadline = Date.now() + 90_000;
      while (!isVideoReady(p) && Date.now() < installDeadline) {
        await new Promise((r) => setTimeout(r, 2_000));
      }
      if (!isVideoReady(p)) return fail("installing");
    }
    // Cold-daemon wait, bounded inside the 120s privileged budget
    // (2026-12-21): the daemon rests after 45 idle minutes and
    // needs model-load + warmup time on the first press; the old
    // 30s retry window could expire before it answered, so the
    // first podcast/listen press failed and only the second worked.
    const synthStartedAt = Date.now();
    let wav = await videoDaemonSynth(p, text, args.lang, args.dialect, 60_000, voiceKind);
    if (!wav) {
      startVideoDaemon(p);
      const deadline = synthStartedAt + 100_000;
      while (!wav && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 1_500));
        const remaining = deadline - Date.now();
        if (remaining <= 2_000) break;
        wav = await videoDaemonSynth(p, text, args.lang, args.dialect, Math.min(45_000, remaining), voiceKind);
      }
    }
    if (!wav || wav.length <= 44) return fail("synthesis-failed");
    wav = masterPodcastWav(wav, voiceKind);
    try {
      const tmp = `${cacheFile}.tmp-${process.pid}`;
      writeFileSync(tmp, wav);
      renameSync(tmp, cacheFile);
      pruneCache(p);
    } catch { /* caching is an optimisation */ }
    return { ok: true, audioBase64: wav.toString("base64"), mimeType: "audio/wav" as const, cached: false, note: "tiny-voca-neural-egyptian" };
  },
});
