import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as THREE from "three";
import { api } from "./api";
import { accessibleLesson } from "./lessonLab";
import { SectionTitle, revealById, type Bootstrap, type Unit } from "./shared";

/* 🎲 مكعبات المعرفة (Mai, 2026-12-12 — reference video: «عايزك
   تعملي ألعاب زي دي بالظبط»): a literal copy of the video's form
   and method — a 3D dark-grid arena, the question above the
   scene, glowing option cubes picked by tapping the cube itself
   or the answer buttons under the scene, a top bar with points /
   question ١/٥ / correct streak / time, instant feedback that
   explains the correct answer from the lesson, a completion
   screen with the round points and «العب جولة جديدة», difficulty
   levels سهل/متوسط/صعب, game stats under the arena, and the
   other game cards — «تحدي التحويلات العددية», «مطابقة وتصنيف
   المفاهيم», «اكتشف الخطأ». Content comes from the CURRENT
   session lesson alone and changes automatically with it; only
   the current lesson's game is open, every other lesson's game
   stays locked, and playing never unlocks content. INSTANT OPEN
   (Mai, 2026-12-19 — games took long to load): a round opens
   immediately (prepared Agent round from cache, else this
   lesson's own approved bank) while prewarmLessonGames invents
   the Agent rounds behind the scenes on entry and while this
   tab is open — the student never waits on generation. Wrong
   answers are recorded in the error notebook with their
   correction, and round points join the student's totals. */

type GameMode = "cubes" | "conversions" | "matching" | "spot";
type Difficulty = "easy" | "medium" | "hard";
type GameItem = { prompt: string; options: string[]; correctIndex: number; explanation: string; errorType: string; originalIndex?: number; optionOrder?: number[] };
type Phase = "intro" | "playing" | "done";

const MODE_META: Record<GameMode, { icon: string; ar: string; en: string; descAr: string; descEn: string; tint: string }> = {
  cubes: {
    icon: "🎲", ar: "مكعبات المعرفة", en: "Knowledge Cubes",
    descAr: "أسئلة اختيار من متعدد من فحص الفهم واختبار الدرس تطفو إجاباتها على مكعبات متوهجة",
    descEn: "Multiple-choice questions from the lesson check, answers floating on glowing cubes",
    tint: "#f59e0b",
  },
  conversions: {
    icon: "⇄", ar: "تحدي التحويلات العددية", en: "Number Conversions Challenge",
    descAr: "حوّل بين الثنائي والعشري والست عشري ضد الوقت — من دروس الأنظمة العددية في الكتاب",
    descEn: "Convert between binary, decimal and hexadecimal against the clock — from the book's number-system lessons",
    tint: "#8b5cf6",
  },
  matching: {
    icon: "⊞", ar: "مطابقة وتصنيف المفاهيم", en: "Match & Classify Concepts",
    descAr: "صِل كل مصطلح من المنهج بتعريفه الصحيح قبل انتهاء الوقت",
    descEn: "Match each curriculum term to its correct definition before time runs out",
    tint: "#10b981",
  },
  spot: {
    icon: "🔍", ar: "اكتشف الخطأ", en: "Spot the Error",
    descAr: "عبارة أو تحويل أو حساب فيه خطأ واحد مخفي، مهمتك أن تجده وتصححه",
    descEn: "A statement, conversion or calculation with one hidden error — find it and fix it",
    tint: "#f472b6",
  },
};
const DIFF_META: Record<Difficulty, { ar: string; en: string; hintAr: string; hintEn: string }> = {
  easy: { ar: "سهل", en: "Easy", hintAr: "أرقام أصغر ووقت أطول وقاعدة أساسية", hintEn: "Smaller numbers, more time, a basic rule" },
  medium: { ar: "متوسط", en: "Medium", hintAr: "ربط بين فكرتين ووقت أقصر ونقاط أكثر", hintEn: "Linking two ideas, less time, more points" },
  hard: { ar: "صعب", en: "Hard", hintAr: "مواقف مركبة وفخاخ ذكية وأعلى نقاط", hintEn: "Compound situations, smart traps, top points" },
};

function hashSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function shuffled<T>(arr: T[], seed: string): T[] {
  const out = [...arr];
  let a = hashSeed(seed) || 1;
  const rand = () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = out[i] as T; out[i] = out[j] as T; out[j] = tmp;
  }
  return out;
}

/* The 3D arena exactly as the video frames it: a deep-emerald hall,
   a teal perspective grid floor fading into fog, stars, floating
   wireframe polyhedra at the sides, and four glowing option
   cubes standing on the grid with their answer text on the front
   face. Tapping a cube answers; the picked cube glows green or
   red with the feedback. */
function CubeArena({ options, picked, correctIndex, interactive, onPick, en }: {
  options: string[];
  picked: number | null;
  correctIndex: number;
  interactive: boolean;
  onPick: (i: number) => void;
  en: boolean;
}) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef({ options, picked, correctIndex, interactive, onPick });
  stateRef.current = { options, picked, correctIndex, interactive, onPick };
  const reducedMotion = useMemo(
    () => typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches),
    [],
  );

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    mount.appendChild(renderer.domElement);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    renderer.domElement.style.touchAction = "manipulation";

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x060d24, 14, 34);
    const camera = new THREE.PerspectiveCamera(46, 2, 0.1, 80);
    camera.position.set(0, 3.4, 10.5);
    camera.lookAt(0, 1.1, 0);

    scene.add(new THREE.AmbientLight(0x8fe8c0, 1.1));
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(4, 8, 6);
    scene.add(key);
    const rim = new THREE.PointLight(0x2dd4bf, 30, 30);
    rim.position.set(-6, 4, 2);
    scene.add(rim);

    // Teal perspective grid floor, fading into the fog.
    const grid = new THREE.GridHelper(44, 44, 0x2dd4bf, 0x155e6b);
    const gridMat = grid.material as THREE.LineBasicMaterial;
    gridMat.transparent = true;
    gridMat.opacity = 0.55;
    grid.position.set(0, 0, -8);
    scene.add(grid);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 40),
      new THREE.MeshBasicMaterial({ color: 0x060d24 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, -0.02, -8);
    scene.add(floor);

    // Stars.
    const starCount = 260;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      starPos[i * 3] = (Math.random() - 0.5) * 44;
      starPos[i * 3 + 1] = Math.random() * 12 + 1;
      starPos[i * 3 + 2] = -Math.random() * 22 - 2;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
    const starCanvas = document.createElement("canvas");
    starCanvas.width = 32; starCanvas.height = 32;
    const sctx = starCanvas.getContext("2d");
    if (sctx) {
      const grad = sctx.createRadialGradient(16, 16, 0, 16, 16, 16);
      grad.addColorStop(0, "rgba(255,255,255,1)");
      grad.addColorStop(1, "rgba(255,255,255,0)");
      sctx.fillStyle = grad;
      sctx.fillRect(0, 0, 32, 32);
    }
    scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({
      size: 0.16, map: new THREE.CanvasTexture(starCanvas),
      transparent: true, depthWrite: false, color: 0xbff0d8,
    })));

    // Floating wireframe polyhedra at the sides, as in the video.
    const deco: THREE.Mesh[] = [];
    const decoDefs = [
      { geo: new THREE.IcosahedronGeometry(0.85, 0), x: -6.4, y: 3.6, z: -3, color: 0x2dd4bf },
      { geo: new THREE.TorusGeometry(0.62, 0.2, 10, 28), x: 6.4, y: 3.8, z: -3, color: 0x34d399 },
      { geo: new THREE.OctahedronGeometry(0.55, 0), x: 5.6, y: 2.2, z: -5, color: 0xf59e0b },
      { geo: new THREE.IcosahedronGeometry(0.45, 0), x: -5.8, y: 2.0, z: -5.5, color: 0x34d399 },
    ];
    for (const d of decoDefs) {
      const mesh = new THREE.Mesh(d.geo, new THREE.MeshBasicMaterial({
        color: d.color, wireframe: true, transparent: true, opacity: 0.75,
      }));
      mesh.position.set(d.x, d.y, d.z);
      scene.add(mesh);
      deco.push(mesh);
    }

    const wrapText = (ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] => {
      const words = text.split(/\s+/).filter(Boolean);
      const lines: string[] = [];
      let line = "";
      for (const w of words) {
        const trial = line ? `${line} ${w}` : w;
        if (ctx.measureText(trial).width > maxWidth && line) { lines.push(line); line = w; }
        else line = trial;
      }
      if (line) lines.push(line);
      return lines.slice(0, 5);
    };
    const faceTexture = (text: string, glow: string) => {
      const canvas = document.createElement("canvas");
      canvas.width = 384; canvas.height = 288;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#0d2a3d";
        ctx.fillRect(0, 0, 384, 288);
        ctx.strokeStyle = glow;
        ctx.lineWidth = 10;
        ctx.strokeRect(8, 8, 368, 272);
        ctx.fillStyle = "#eafff5";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        let size = 40;
        let lines: string[] = [];
        while (size > 20) {
          ctx.font = `800 ${size}px Cairo, Tajawal, sans-serif`;
          lines = wrapText(ctx, text, 330);
          if (lines.length * (size * 1.25) <= 240) break;
          size -= 4;
        }
        const startY = 144 - ((lines.length - 1) * size * 1.25) / 2;
        lines.forEach((l, i) => ctx.fillText(l, 192, startY + i * size * 1.25));
      }
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      return tex;
    };

    type Cube = { group: THREE.Group; body: THREE.Mesh; edges: THREE.LineSegments; index: number };
    let cubes: Cube[] = [];
    let builtKey = "";
    const buildCubes = (opts: string[]) => {
      for (const c of cubes) {
        scene.remove(c.group);
        c.group.traverse((o) => {
          const mesh = o as THREE.Mesh;
          mesh.geometry?.dispose?.();
          const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
          if (Array.isArray(mat)) mat.forEach((m) => { (m as THREE.MeshStandardMaterial).map?.dispose(); m.dispose(); });
          else if (mat) { (mat as THREE.MeshStandardMaterial).map?.dispose(); mat.dispose(); }
        });
      }
      cubes = opts.map((text, i) => {
        const group = new THREE.Group();
        const side = new THREE.MeshStandardMaterial({
          color: 0x0b2233, roughness: 0.35, metalness: 0.25,
          emissive: 0x0f766e, emissiveIntensity: 0.35,
        });
        const face = faceTexture(text, "#34d399");
        const front = new THREE.MeshStandardMaterial({
          map: face, roughness: 0.4, metalness: 0.1,
          emissive: 0xffffff, emissiveMap: face, emissiveIntensity: 0.55,
        });
        const body = new THREE.Mesh(
          new THREE.BoxGeometry(2.15, 1.6, 0.85),
          [side, side, side, side, front, side],
        );
        body.userData.index = i;
        const edges = new THREE.LineSegments(
          new THREE.EdgesGeometry(body.geometry),
          new THREE.LineBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.95 }),
        );
        group.add(body);
        group.add(edges);
        group.position.set(-4.05 + i * 2.7, 1.25, 0);
        group.rotation.y = (i - 1.5) * -0.09;
        scene.add(group);
        return { group, body, edges, index: i };
      });
    };

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let hovered = -1;
    const pickAt = (ev: PointerEvent): number => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(cubes.map((c) => c.body), false);
      const hit = hits[0];
      return hit ? Number(hit.object.userData.index ?? -1) : -1;
    };
    const onPointerMove = (ev: PointerEvent) => {
      hovered = stateRef.current.interactive ? pickAt(ev) : -1;
      renderer.domElement.style.cursor = hovered >= 0 ? "pointer" : "default";
    };
    const onPointerDown = (ev: PointerEvent) => {
      if (!stateRef.current.interactive) return;
      const i = pickAt(ev);
      if (i >= 0) stateRef.current.onPick(i);
    };
    renderer.domElement.addEventListener("pointermove", onPointerMove);
    renderer.domElement.addEventListener("pointerdown", onPointerDown);

    const resize = () => {
      const w = mount.clientWidth || 320;
      const h = mount.clientHeight || 300;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      // Keep all four cubes framed on a narrow phone.
      camera.position.z = camera.aspect < 1.1 ? 14.5 : camera.aspect < 1.6 ? 12 : 10.5;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(mount);

    let raf = 0;
    const clock = new THREE.Clock();
    const tick = () => {
      raf = requestAnimationFrame(tick);
      try {
        const t = clock.getElapsedTime();
        const st = stateRef.current;
        const key = st.options.join("\u0001");
        if (key !== builtKey) { builtKey = key; buildCubes(st.options); }
        deco.forEach((d, i) => {
          if (!reducedMotion) {
            d.rotation.x = t * (0.25 + i * 0.07);
            d.rotation.y = t * (0.35 + i * 0.05);
            d.position.y += Math.sin(t * 1.3 + i * 1.7) * 0.0016;
          }
        });
        cubes.forEach((c, i) => {
          const isPicked = st.picked === i;
          const isCorrect = st.picked !== null && i === st.correctIndex;
          const targetScale = isPicked || isCorrect ? 1.13 : hovered === i && st.interactive ? 1.07 : 1;
          const s = c.group.scale.x + (targetScale - c.group.scale.x) * 0.18;
          c.group.scale.setScalar(s);
          c.group.position.y = 1.25 + (reducedMotion ? 0 : Math.sin(t * 1.6 + i * 1.1) * 0.07);
          c.group.rotation.y = (i - 1.5) * -0.09 + (reducedMotion ? 0 : Math.sin(t * 0.7 + i) * 0.045);
          const edgeMat = c.edges.material as THREE.LineBasicMaterial;
          edgeMat.color.set(
            st.picked === null ? 0x34d399
              : isCorrect ? 0x22c55e
                : isPicked ? 0xef4444
                  : 0x1f6f5c,
          );
        });
        renderer.render(scene, camera);
      } catch { /* one bad frame never kills the arena */ }
    };
    tick();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        mesh.geometry?.dispose?.();
        const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((m) => { (m as THREE.MeshStandardMaterial).map?.dispose(); m.dispose(); });
        else if (mat) { (mat as THREE.MeshStandardMaterial).map?.dispose(); mat.dispose(); }
      });
      renderer.dispose();
      mount.removeChild(renderer.domElement);
    };
  }, [reducedMotion]);

  return (
    <div ref={mountRef} className="absolute inset-0" role="img"
      aria-label={en ? "3D Knowledge Cubes arena — tap the glowing cube with the correct answer" : "ساحة مكعبات المعرفة ثلاثية الأبعاد — اضغط المكعب المتوهج الذي يحمل الإجابة الصحيحة"} />
  );
}

function KnowledgeCubes({ data, unit, lessonIdx, initialMode }: {
  data: Bootstrap; unit: Unit; lessonIdx: number; initialMode: GameMode;
}) {
  const en = data.student.track === "languages";
  const lesson = unit.lessons[lessonIdx] ?? unit.lessons[0]!;
  const qc = useQueryClient();
  const [mode, setMode] = useState<GameMode>(initialMode);
  const [difficulty, setDifficulty] = useState<Difficulty>("easy");
  const [phase, setPhase] = useState<Phase>("intro");
  const [round, setRound] = useState(0);
  const [items, setItems] = useState<GameItem[]>([]);
  const [idx, setIdx] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [points, setPoints] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [timeLeft, setTimeLeft] = useState(90);
  const [note, setNote] = useState("");
  const finishedRef = useRef(false);
  const advanceTimer = useRef<number | null>(null);

  const auth = { name: data.student.name, code: data.student.code };
  const statsQuery = useQuery({
    queryKey: ["lesson-game-stats"],
    queryFn: () => api.getLessonGameState({ auth }),
  });
  const stats = statsQuery.data?.stats ?? { totalPoints: 0, rounds: 0, bestStreak: 0, best: {} as Record<string, number> };

  // Prefetch the selected round while the intro/cards are on
  // screen, so «ابدأ» lands straight in the arena.
  const roundQuery = useQuery({
    queryKey: ["lesson-game-round", unit.id, lessonIdx + 1, mode, difficulty],
    queryFn: () => api.startLessonGame({ auth, unitId: unit.id, lessonIdx: lessonIdx + 1, mode, difficulty }),
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });

  // Behind-the-scenes Agent-round preparation (Mai, 2026-12-19):
  // while the games tab is open, missing mode×difficulty rounds
  // of this lesson are invented and cached in the background, so
  // switching game/difficulty or playing a new round is instant.
  // The round on screen never waits for this.
  const warmRef = useRef({ mode, difficulty });
  warmRef.current = { mode, difficulty };
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  useEffect(() => {
    let alive = true;
    let busy = false;
    const fire = () => {
      if (busy) return;
      busy = true;
      api.prewarmLessonGames({ auth, mode: warmRef.current.mode, difficulty: warmRef.current.difficulty })
        .then((r) => {
          if (!alive) return;
          // Never swap questions mid-round: prepared Agent rounds
          // take over only from the start/completion screen, the
          // round being played keeps its items to the end.
          if (r.prepared > 0 && phaseRef.current !== "playing") {
            void qc.invalidateQueries({ queryKey: ["lesson-game-round"] });
          }
          if (r.remaining <= 0) window.clearInterval(iv);
        })
        .catch(() => { /* preparation retries on the next tick */ })
        .finally(() => { busy = false; });
    };
    fire();
    const iv = window.setInterval(fire, 45000);
    return () => { alive = false; window.clearInterval(iv); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qc, auth.name, auth.code]);

  const finishRound = useMutation({
    mutationFn: async () =>
      await api.finishLessonGame({
        auth, unitId: unit.id, lessonIdx: lessonIdx + 1, mode, difficulty,
      }),
    onSuccess: (r) => {
      qc.setQueryData(["lesson-game-stats"], { stats: r.stats });
      qc.invalidateQueries({ queryKey: ["bootstrap"] });
    },
    onError: (e) => setNote(e instanceof Error ? e.message : (en ? "Could not save the round points." : "تعذّر حفظ نقاط الجولة.")),
  });

  const current = items[idx];
  const pointsPerCorrect = roundQuery.data?.pointsPerCorrect ?? (difficulty === "easy" ? 10 : difficulty === "medium" ? 15 : 20);

  const startRound = (nextMode: GameMode, nextDifficulty: Difficulty) => {
    revealById("game-arena", "start", 60);
    setMode(nextMode);
    setDifficulty(nextDifficulty);
    setNote("");
    // The prefetched round for this exact mode+difficulty starts
    // at once; otherwise the arena shows its preparing state and
    // the effect below starts the moment the round lands.
    if (phase === "done") {
      // A new round needs a fresh server-side round (the finished
      // one is sealed against double scoring).
      setPhase("playing");
      setItems([]);
      setIdx(0);
      setPicked(null);
      void roundQuery.refetch().then((r) => {
        if (r.data) beginWith(r.data.items, r.data.seconds);
      });
    } else if (nextMode === mode && nextDifficulty === difficulty && roundQuery.data) {
      beginWith(roundQuery.data.items, roundQuery.data.seconds);
    } else {
      setPhase("playing");
      setItems([]);
      setIdx(0);
      setPicked(null);
    }
  };
  const beginWith = (rawItems: GameItem[], seconds: number) => {
    const seed = `${unit.id}:${lessonIdx}:${mode}:${difficulty}:${round}:${Date.now()}`;
    const prepared = shuffled(rawItems.map((item, originalIndex) => ({ ...item, originalIndex })), `q:${seed}`).map((item, qi) => {
      const order = shuffled(item.options.map((_, i) => i), `o:${seed}:${qi}`);
      return {
        ...item,
        options: order.map((i) => item.options[i] ?? ""),
        correctIndex: -1,
        explanation: "",
        optionOrder: order,
      };
    });
    finishedRef.current = false;
    setItems(prepared);
    setIdx(0);
    setPicked(null);
    setPoints(0);
    setStreak(0);
    setBestStreak(0);
    setCorrectCount(0);
    setTimeLeft(seconds);
    setPhase("playing");
  };
  // A round requested from a card/difficulty pill starts as soon
  // as its prefetched items land.
  useEffect(() => {
    if (phase === "playing" && items.length === 0 && roundQuery.data) {
      beginWith(roundQuery.data.items, roundQuery.data.seconds);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, items.length, roundQuery.data]);

  const endRound = (_finalPoints: number, _finalCorrect: number, _finalBest: number) => {
    if (advanceTimer.current) window.clearTimeout(advanceTimer.current);
    setPhase("done");
    if (!finishedRef.current) {
      finishedRef.current = true;
      finishRound.mutate();
    }
  };

  // Round clock, exactly as the video's top bar counts it down.
  useEffect(() => {
    if (phase !== "playing" || items.length === 0) return;
    if (timeLeft <= 0) { endRound(points, correctCount, bestStreak); return; }
    const t = window.setTimeout(() => setTimeLeft((v) => v - 1), 1000);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, items.length, timeLeft]);

  const advance = () => {
    if (advanceTimer.current) window.clearTimeout(advanceTimer.current);
    if (idx + 1 >= items.length) endRound(points, correctCount, bestStreak);
    else { setIdx(idx + 1); setPicked(null); }
  };
  const pick = async (i: number) => {
    if (phase !== "playing" || !current || picked !== null) return;
    setPicked(i);
    let result: { correct: boolean; correctIndex: number; explanation: string; errorType: string };
    try {
      result = await api.answerLessonGameItem({
        auth,
        itemIdx: current.originalIndex ?? idx,
        chosenIndex: current.optionOrder?.[i] ?? i,
      });
    } catch (e) {
      setPicked(null);
      setNote(e instanceof Error ? e.message : (en ? "Could not grade that pick — try again." : "تعذّر تصحيح الاختيار — حاول مرة أخرى."));
      return;
    }
    const correctDisplayIndex = current.optionOrder ? current.optionOrder.indexOf(result.correctIndex) : result.correctIndex;
    setItems((prev) => prev.map((item, itemIdx) => itemIdx === idx
      ? { ...item, correctIndex: correctDisplayIndex, explanation: result.explanation, errorType: result.errorType }
      : item));
    const right = result.correct;
    if (right) {
      setPoints((p) => p + pointsPerCorrect);
      setCorrectCount((c) => c + 1);
      setStreak((s) => { const next = s + 1; setBestStreak((b) => Math.max(b, next)); return next; });
    } else {
      setStreak(0);
      qc.invalidateQueries({ queryKey: ["bootstrap"] });
    }
    advanceTimer.current = window.setTimeout(() => {
      if (idx + 1 >= items.length) {
        endRound(
          points + (right ? pointsPerCorrect : 0),
          correctCount + (right ? 1 : 0),
          Math.max(bestStreak, right ? streak + 1 : bestStreak),
        );
      } else {
        setIdx(idx + 1);
        setPicked(null);
      }
    }, 3400);
  };

  const preparing = phase === "playing" && items.length === 0;
  const arenaOptions = current?.options ?? ["", "", "", ""];
  const meta = MODE_META[mode];

  return (
    <div className="space-y-4">
      {/* The arena panel, framed exactly as the video: dark emerald
          hall, HUD chips at the top, the question above the cubes. */}
      <section id="game-arena" aria-label={en ? `${meta.en} — your current lesson game` : `${meta.ar} — لعبة درسك الحالي`}
        className="relative scroll-mt-24 overflow-hidden rounded-[var(--radius)] border-2 border-[rgba(45,212,191,0.45)]"
        style={{ background: "linear-gradient(180deg,rgba(7,20,38,0.82) 0%,rgba(5,14,28,0.86) 58%,rgba(4,11,24,0.9) 100%)" }}>
        <div className="relative h-[430px] sm:h-[470px]">
          <CubeArena
            options={arenaOptions}
            picked={picked}
            correctIndex={current?.correctIndex ?? -1}
            interactive={phase === "playing" && Boolean(current) && picked === null}
            onPick={pick}
            en={en}
          />
          {phase === "playing" && current && (
            <>
              <div className="absolute inset-x-0 top-0 flex flex-wrap items-center justify-center gap-1.5 p-3" role="status"
                aria-label={en ? "Round points, question, streak and time" : "نقاط الجولة والسؤال وسلسلة الصح والوقت"}>
                <span className="rounded-full border border-[rgba(245,158,11,0.6)] bg-black/55 px-3 py-1 text-xs font-black text-[#fbbf24]">
                  {en ? "Points" : "النقاط"} <span className="font-mono-num">{points}</span>
                </span>
                <span className="rounded-full border border-[rgba(45,212,191,0.55)] bg-black/55 px-3 py-1 text-xs font-black text-[#5eead4]">
                  {en ? "Question" : "السؤال"} <span className="font-mono-num">{idx + 1}/{items.length}</span>
                </span>
                <span className="rounded-full border border-[rgba(52,211,153,0.55)] bg-black/55 px-3 py-1 text-xs font-black text-[#6ee7b7]">
                  {en ? "Streak" : "سلسلة الصح"} <span className="font-mono-num">{streak}</span>
                </span>
                <span className={`rounded-full border bg-black/55 px-3 py-1 text-xs font-black ${timeLeft <= 10 ? "border-[rgba(239,68,68,0.7)] text-[#fca5a5]" : "border-[rgba(52,211,153,0.55)] text-[#6ee7b7]"}`} role="timer"
                  aria-label={en ? "Time left" : "الوقت المتبقي"}>
                  {en ? "Time" : "الوقت"} <span className="font-mono-num">{timeLeft}</span>
                </span>
              </div>
              <p className="absolute inset-x-3 top-14 mx-auto max-w-2xl rounded-2xl border border-[rgba(45,212,191,0.35)] bg-black/60 px-4 py-2.5 text-center text-base font-black leading-relaxed text-white sm:text-lg">
                {current.prompt}
              </p>
            </>
          )}
          {phase === "intro" && (
            <div className="absolute inset-0 flex flex-col items-center justify-center px-5 text-center">
              <h3 className="font-display max-w-2xl text-2xl font-black leading-snug sm:text-3xl" style={{ color: "#ffffff" }}>
                {en ? `${meta.en} — Lesson: «${lesson.title}»` : `${meta.ar} — درس: «${lesson.title}»`}
              </h3>
              <p className="mt-3 max-w-xl text-sm font-semibold leading-relaxed text-white/85">
                {en
                  ? `${meta.descEn} — tap the cube carrying the correct answer. The content is taken from this very lesson in the unit arena «${unit.titleEn || unit.title}» — current level: ${DIFF_META[difficulty].en}, and a correct answer = ${pointsPerCorrect} points.`
                  : `${meta.descAr} — اضغط المكعب الذي يحمل الإجابة الصحيحة. المحتوى مأخوذ من هذا الدرس نفسه في ساحة بألوان الوحدة: ${unit.title} — المستوى الحالي: ${DIFF_META[difficulty].ar}، والإجابة الصحيحة = ${pointsPerCorrect} نقطة.`}
              </p>
              <button type="button" onClick={() => startRound(mode, difficulty)}
                aria-label={en ? `Start ${meta.en}` : `ابدأ ${meta.ar}`}
                className="btn-gold mt-5 rounded-2xl px-8 py-3.5 text-lg font-black">
                {en ? `▶ Start ${meta.en}` : `▶ ابدأ ${meta.ar}`}
              </button>
              {roundQuery.isError && (
                <p className="mt-3 max-w-md rounded-xl border border-[rgba(239,68,68,0.6)] bg-black/60 px-3 py-2 text-xs font-bold text-[#fca5a5]" role="alert">
                  {roundQuery.error instanceof Error ? roundQuery.error.message : (en ? "Could not prepare the round." : "تعذّر تجهيز الجولة.")}
                </p>
              )}
            </div>
          )}
          {preparing && (
            <div className="absolute inset-0 flex flex-col items-center justify-center px-5 text-center" role="status">
              <p className="text-4xl" aria-hidden>🎲</p>
              <p className="mt-2 text-base font-black text-white">
                {en ? "Preparing your lesson cubes…" : "بيجهّز مكعبات درسك…"}
              </p>
              {roundQuery.isError && (
                <>
                  <p className="mt-2 max-w-md text-xs font-bold text-[#fca5a5]" role="alert">
                    {roundQuery.error instanceof Error ? roundQuery.error.message : (en ? "Could not prepare the round." : "تعذّر تجهيز الجولة.")}
                  </p>
                  <button type="button" onClick={() => { setPhase("intro"); void roundQuery.refetch(); }}
                    className="btn-gold mt-3 rounded-full px-5 py-2 text-sm">
                    {en ? "Try again" : "حاول مرة أخرى"}
                  </button>
                </>
              )}
            </div>
          )}
          {phase === "done" && (
            <div className="absolute inset-0 flex flex-col items-center justify-center px-5 text-center">
              <h3 className="font-display text-2xl font-black sm:text-3xl" style={{ color: "#ffffff" }}>
                {en ? "You completed the 3D challenge!" : "أكملت التحدي ثلاثي الأبعاد!"}
              </h3>
              <p className="mt-3 max-w-xl text-sm font-semibold leading-relaxed text-white/85">
                {en
                  ? `You answered the ${meta.en} questions — lesson «${lesson.title}» — inside the 3D arena. The round points were added to your total, and the lesson mastery rose automatically.`
                  : `جاوبت عن أسئلة ${meta.ar} — درس «${lesson.title}» — داخل الساحة ثلاثية الأبعاد. أُضيفت نقاط الجولة إلى مجموع نقاطك، وازداد إتقان الدرس تلقائيًا.`}
              </p>
              <p className="mt-4 text-xl font-black text-[#fbbf24]">
                {en ? `Round points: ${points} points` : `نقاط الجولة: ${points} نقطة`}
                <span className="ms-2 text-sm font-extrabold text-white/80">({correctCount}/{items.length || 5} {en ? "correct" : "صحيحة"})</span>
              </p>
              <button type="button"
                onClick={() => { setRound((r) => r + 1); startRound(mode, difficulty); }}
                aria-label={en ? "Play a new round" : "العب جولة جديدة"}
                className="btn-gold mt-5 rounded-2xl px-8 py-3.5 text-lg font-black">
                {en ? "▶ Play a new round" : "▶ العب جولة جديدة"}
              </button>
            </div>
          )}
        </div>

        {phase === "playing" && current && (
          <div className="relative space-y-2.5 px-3 pb-4 sm:px-4">
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-4" role="group"
              aria-label={en ? "Answer buttons under the scene" : "أزرار الإجابة أسفل المشهد"}>
              {current.options.map((op, i) => {
                const isPicked = picked === i;
                const isCorrect = picked !== null && i === current.correctIndex;
                return (
                  <button key={i} type="button" disabled={picked !== null} onClick={() => pick(i)}
                    aria-pressed={isPicked}
                    aria-label={en ? `Answer ${i + 1}: ${op}` : `الإجابة ${i + 1}: ${op}`}
                    className={`min-h-[52px] rounded-2xl border px-3 py-2.5 text-sm font-extrabold leading-snug transition-colors ${
                      isCorrect
                        ? "border-[#22c55e] bg-[rgba(34,197,94,0.22)] text-[#bbf7d0]"
                        : isPicked
                          ? "border-[#ef4444] bg-[rgba(239,68,68,0.2)] text-[#fecaca]"
                          : "border-[rgba(150,220,190,0.35)] bg-[rgba(13,42,32,0.85)] text-white hover:border-[#2dd4bf]"
                    }`}>
                    {op}
                  </button>
                );
              })}
            </div>
            {picked !== null && (
              <div className={`flex flex-wrap items-center gap-2 rounded-2xl border px-4 py-3 text-sm font-bold leading-relaxed ${
                picked === current.correctIndex
                  ? "border-[rgba(34,197,94,0.6)] bg-[rgba(34,197,94,0.14)] text-[#bbf7d0]"
                  : "border-[rgba(239,68,68,0.6)] bg-[rgba(239,68,68,0.13)] text-[#fecaca]"
              }`} role="status">
                <span className="min-w-0 flex-1">
                  {picked === current.correctIndex
                    ? (en ? `Correct answer +${pointsPerCorrect} points — ${current.explanation}` : `إجابة صحيحة +${pointsPerCorrect} نقطة — ${current.explanation}`)
                    : (en
                      ? `Not the correct answer. The correct answer: ${current.options[current.correctIndex] ?? ""} — ${current.explanation} · Error type: ${current.errorType}`
                      : `ليست الإجابة الصحيحة. الإجابة الصحيحة: ${current.options[current.correctIndex] ?? ""} — ${current.explanation} · نوع الخطأ: ${current.errorType}`)}
                </span>
                <button type="button" onClick={advance}
                  aria-label={en ? "Next question" : "السؤال التالي"}
                  className="btn-gold shrink-0 rounded-full px-4 py-1.5 text-xs font-black">
                  {idx + 1 >= items.length ? (en ? "Finish" : "إنهاء") : (en ? "Next ←" : "التالي ←")}
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      <p className="text-xs font-semibold leading-relaxed text-[var(--dim)]">
        {en
          ? "You can answer by tapping the cube inside the arena directly, or the answer button under the scene. A wrong answer is recorded in the error notebook with its correction, and winning raises the linked lesson's mastery."
          : "يمكنك الإجابة بالضغط على المكعب داخل الساحة مباشرة، أو على زر الإجابة أسفلها. الإجابة الخاطئة تُسجَّل في دفتر الأخطاء مع تصحيحها، والفوز يرفع إتقان الدرس المرتبط."}
      </p>
      {note && <p className="rounded-xl bg-[var(--amber-soft)] px-3 py-2 text-xs font-bold" role="status">{note}</p>}

      {/* Under the arena, exactly as the video: varied-skill games
          tied to the current lesson, the stats row, the difficulty
          pills, and the three other game cards. */}
      <section aria-label={en ? "Varied-skill games tied to your current lesson" : "ألعاب متنوعة بمهارات مختلفة مرتبطة بدرسك الحالي"}>
        <h3 className="font-display mb-3 text-center text-base font-black">
          {en ? "Varied-skill games — tied to your current lesson too" : "ألعاب متنوعة بمهارات مختلفة — مرتبطة بدرسك الحالي أيضًا"}
        </h3>
        <div className="grid grid-cols-3 gap-2.5">
          {[
            { icon: "◎", label: en ? "Total game points" : "مجموع نقاط الألعاب", value: stats.totalPoints, tint: "#8b5cf6" },
            { icon: "🏅", label: en ? "Rounds played" : "جولات لعبتها", value: stats.rounds, tint: "#f59e0b" },
            { icon: "⚡", label: en ? "Longest correct streak" : "أطول سلسلة إجابات صح", value: stats.bestStreak, tint: "#10b981" },
          ].map((s) => (
            <div key={s.label} className="glass flex items-center gap-2.5 rounded-2xl px-3.5 py-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-lg"
                style={{ background: `${s.tint}22`, border: `1.5px solid ${s.tint}` }} aria-hidden>{s.icon}</span>
              <span className="min-w-0">
                <span className="font-mono-num block text-xl font-black leading-none">{s.value}</span>
                <span className="mt-1 block text-[11px] font-bold leading-tight text-[var(--dim)]">{s.label}</span>
              </span>
            </div>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-sm font-black">{en ? "Difficulty level:" : "مستوى الصعوبة:"}</span>
          {(Object.keys(DIFF_META) as Difficulty[]).map((d) => (
            <button key={d} type="button" aria-pressed={difficulty === d}
              aria-label={en ? `Difficulty ${DIFF_META[d].en}` : `مستوى الصعوبة ${DIFF_META[d].ar}`}
              onClick={() => { setDifficulty(d); if (phase !== "playing") setPhase("intro"); }}
              className={`rounded-full px-5 py-2 text-sm font-black transition-colors ${
                difficulty === d
                  ? "bg-[#7c3aed] text-white shadow-[0_8px_20px_rgba(124,58,237,0.45)]"
                  : "border border-[var(--border)] bg-[var(--surface)] text-[var(--dim)]"
              }`}>
              {en ? DIFF_META[d].en : DIFF_META[d].ar}
            </button>
          ))}
          <span className="text-xs font-bold text-[var(--dim)]">
            {en ? DIFF_META[difficulty].hintEn : DIFF_META[difficulty].hintAr}
          </span>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {(["conversions", "matching", "spot"] as GameMode[]).map((m) => {
            const card = MODE_META[m];
            const best = stats.best[m];
            return (
              <button key={m} type="button" onClick={() => startRound(m, difficulty)}
                aria-label={en ? `Play ${card.en} on your current lesson` : `العب ${card.ar} على درسك الحالي`}
                aria-current={mode === m || undefined}
                className={`glass rounded-[var(--radius)] p-4 text-start transition-colors ${mode === m ? "border-2" : ""}`}
                style={mode === m ? { borderColor: card.tint } : undefined}>
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl text-xl font-black"
                  style={{ background: `${card.tint}22`, border: `1.5px solid ${card.tint}`, color: card.tint }} aria-hidden>
                  {card.icon}
                </span>
                <span className="font-display mt-3 block text-lg font-black leading-snug">{en ? card.en : card.ar}</span>
                <span className="mt-1 block text-xs font-semibold leading-relaxed text-[var(--dim)]">
                  {m === "conversions" && !/ثنائي|عشري|ست عشري|أنظمة عددية|binary|hexadecimal/i.test(`${lesson.title} ${lesson.summary}`)
                    ? (en
                      ? "Numeric conversions and calculations from your current lesson's own numbers, against the clock"
                      : "تحويلات وحسابات عددية من أرقام درسك الحالي نفسه ضد الوقت")
                    : (en ? card.descEn : card.descAr)}
                </span>
                <span className="mt-3 block text-xs font-extrabold text-[var(--dim)]">
                  {en ? "Best result:" : "أفضل نتيجة:"} {best === undefined ? "—" : <span className="font-mono-num">{best}</span>}
                </span>
              </button>
            );
          })}
        </div>
        {mode !== "cubes" && phase === "intro" && (
          <button type="button" onClick={() => { setMode("cubes"); revealById("game-arena", "start", 60); }}
            className="mt-3 rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 py-1.5 text-xs font-extrabold text-[var(--dim)]">
            🎲 {en ? "Back to Knowledge Cubes" : "ارجع لمكعبات المعرفة"}
          </button>
        )}
      </section>
    </div>
  );
}

export function GamesLab({ initialGame = "", data }: { initialGame?: string; data?: Bootstrap }) {
  const en = data?.student.track === "languages";
  const units = useMemo(
    () => (data?.units ?? []).filter((u) => u.grade === data?.student.grade).sort((a, b) => a.orderIdx - b.orderIdx),
    [data],
  );
  const chain = useMemo(
    () => units.flatMap((unit) => unit.lessons.map((lesson, li) => ({ unit, lesson, lessonIdx: li }))),
    [units],
  );
  const acc = data ? accessibleLesson(data, units) : null;
  const currentPos = acc
    ? chain.findIndex((x) => x.unit.id === acc.unit.id && x.lessonIdx === acc.lessonIdx)
    : -1;
  const current = currentPos >= 0 ? chain[currentPos] : undefined;
  const placementDone = Boolean(data?.student.placement.done);
  const initialMode: GameMode = initialGame === "binary" ? "conversions" : "cubes";
  const deepLinkLocked = Boolean(initialGame && current && !(
    (initialGame === "binary" && /ثنائي/.test(current.lesson.title))
    || (initialGame === "caesar" && /تشفير/.test(current.lesson.title))
    || initialGame === "three"
  ));
  if (!data || !current) {
    return (
      <div className="glass rounded-[var(--radius)] p-5 text-center">
        <p className="text-4xl" aria-hidden>🎲</p>
        <p className="mt-2 text-sm font-bold">{en ? "Preparing your current lesson game…" : "بنجهّز لعبة درسك الحالي…"}</p>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <SectionTitle sub={en
        ? "Knowledge Cubes for your current lesson — every other lesson's game stays locked until you reach it"
        : "مكعبات المعرفة لدرسك الحالي — ولعبة أي درس تاني مقفولة لحد ما توصله"}>
        🎲 {en ? "Lesson Game" : "لعبة الدرس"}
      </SectionTitle>
      {!placementDone ? (
        <div className="glass rounded-[var(--radius)] border-2 border-dashed border-[var(--gold)] p-5 text-center" role="status">
          <p className="text-4xl" aria-hidden>🔒🎲</p>
          <h3 className="font-display mt-2 text-lg font-black">{en ? "The lesson game is locked" : "لعبة الدرس مقفولة"}</h3>
          <p className="mx-auto mt-1 max-w-md text-sm leading-relaxed text-[var(--dim)]">
            {en
              ? "Finish the placement exam first — then your current lesson's Knowledge Cubes open."
              : "خلّص امتحان تحديد المستوى الأول — وبعده مكعبات معرفة درسك الحالي تتفتح."}
          </p>
        </div>
      ) : (
        <>
          {deepLinkLocked && (
            <p className="rounded-2xl border border-[var(--amber)] bg-[var(--amber-soft)] px-4 py-2.5 text-xs font-extrabold leading-relaxed" role="status">
              🔒 {en
                ? "That challenge game belongs to another lesson and is locked — the open game is your current lesson's game below."
                : "لعبة التحدي دي بتاعة درس تاني ومقفولة — اللعبة المفتوحة هي لعبة درسك الحالي اللي تحت."}
            </p>
          )}
          {acc?.nextLessonLocked && (
            <p className="rounded-2xl border border-[var(--gold)] bg-[var(--amber-soft)] px-4 py-2.5 text-xs font-extrabold leading-relaxed" role="status">
              📍 {en
                ? `The next lesson is still locked, so the open game stays on your finished lesson «${current.lesson.title}».`
                : `الدرس الجديد لسه مقفول، فاللعبة المفتوحة لسه على درسك اللي خلّصته «${current.lesson.title}».`}
            </p>
          )}
          <KnowledgeCubes
            key={`${current.unit.id}:${current.lessonIdx}`}
            data={data}
            unit={current.unit}
            lessonIdx={current.lessonIdx}
            initialMode={initialMode}
          />
        </>
      )}
      <details className="glass rounded-[var(--radius)] p-4">
        <summary className="cursor-pointer text-sm font-black">
          {en ? "🎲 Games of all lessons — only the current one is open" : "🎲 ألعاب كل الدروس — المفتوحة هي لعبة الدرس الحالي بس"}
        </summary>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {chain.map((entry, i) => {
            const isCurrent = i === currentPos && placementDone;
            const reached = i < currentPos;
            return (
              <button key={`${entry.unit.id}:${entry.lessonIdx}`} type="button" disabled={!isCurrent}
                aria-disabled={!isCurrent}
                aria-label={isCurrent
                  ? (en ? `Open game of your current lesson: ${entry.lesson.title}` : `افتح لعبة درسك الحالي: ${entry.lesson.title}`)
                  : (en ? `Game ${i + 1} is locked` : `لعبة الدرس ${i + 1} مقفولة`)}
                onClick={() => revealById("games-zone", "start", 60)}
                className={`flex items-center gap-3 rounded-2xl border px-3 py-2.5 text-start ${isCurrent ? "border-[var(--gold)] bg-[var(--amber-soft)]" : "border-[var(--border)] bg-[var(--surface2)] opacity-60"}`}>
                <span className="text-xl" aria-hidden>{isCurrent ? "🎲" : "🔒"}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-black">
                    {isCurrent || reached ? entry.lesson.title : (en ? `Lesson game ${i + 1}` : `لعبة درس ${i + 1}`)}
                  </span>
                  <span className="block text-[11px] font-bold text-[var(--dim)]">
                    {isCurrent
                      ? (en ? "📍 Your current lesson — open now" : "📍 درسك الحالي — مفتوحة دلوقتي")
                      : reached
                        ? (en ? "🔒 Locked — only the current lesson's game is open" : "🔒 مقفولة — المفتوحة لعبة الدرس الحالي بس")
                        : (en ? "🔒 Locked until you reach this lesson" : "🔒 مقفولة لحد ما توصل للدرس ده")}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </details>
    </div>
  );
}
