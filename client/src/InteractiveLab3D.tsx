import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { Bootstrap, Lang, Unit } from "./shared";
import {
accessibleLesson, bindingFor, lessonAccessible,
type LabShape,
} from "./lessonLab";

/* «مختبر 3D التفاعلي» — the hands-on EXPERIMENT bench of the
   student's current lesson (Mai, 2026-12-15: «محاكاة حية» and
   «المعمل ثلاثي الأبعاد» and «مختبر 3D التفاعلي» all led to the
   same result; every button must give a completely different shape
   and result, bound to the lesson and changing with it).

   The three are now three different activities, not three names:
   - «محاكاة حية» (LiveSimulation.tsx) RUNS the lesson's process:
     elements enter, queue at stages and finish over time.
   - «المعمل ثلاثي الأبعاد» (Lab3D.tsx) EXPLORES the lesson's
     model: rotate it and tap a component for its book definition.
   - «مختبر 3D التفاعلي» (this file) MEASURES the lesson: the
     student predicts an outcome, sets the experiment conditions
     (the lesson's own two controls plus intensity / repetitions /
     noise around the lesson's focus component), runs the test in a
     3D measurement chamber, and gets a measured report —
     efficiency, accuracy, stability — with a trial log to compare
     attempts and improve the setup.

   Everything on the bench belongs to the current unlocked lesson:
   the sample is the lesson's focus component, the two condition
   switches are the lesson's catalog controls, the checkpoints are
   the lesson's stages, and the conclusion is the lesson's own
   outcome / off-notes. The balanced intensity differs per lesson,
   so the setup that wins one lesson is not the setup that wins the
   next. Locked-content rule is the lab's own: it clamps to
   accessibleLesson and the picker only offers reached lessons. */

export type ExperimentGrade = "strong" | "medium" | "weak";

export interface ExperimentInput {
  intensity: number;
  repetitions: number;
  noise: number;
  warnOn: boolean;
  failOn: boolean;
  optimum: number;
}

export interface ExperimentResult {
  efficiency: number;
  accuracy: number;
  stability: number;
  overall: number;
  grade: ExperimentGrade;
  stopped: boolean;
  flawed: boolean;
}

const clampScore = (v: number) => Math.max(4, Math.min(98, Math.round(v)));

/* One measured trial, as a pure function so the cause and effect can
   be checked directly: a balanced intensity (near this lesson's own
   optimum), more repetitions and less noise raise the readings;
   switching the lesson's check off lets the trial finish flawed,
   and switching its essential condition off stops the experiment. */
export function evaluateInteractiveExperiment(input: ExperimentInput): ExperimentResult {
  const { intensity, repetitions, noise, warnOn, failOn, optimum } = input;
  const balance = Math.max(0, 100 - Math.abs(intensity - optimum) * 1.15);
  const efficiency = clampScore(
    18 + balance * 0.48 + repetitions * 1.7 - noise * 0.28
    + (warnOn ? 7 : -10) + (failOn ? 8 : -34),
  );
  const accuracy = clampScore(
    24 + balance * 0.34 + repetitions * 3.4 - noise * 0.42
    + (warnOn ? 13 : -24) + (failOn ? 6 : -28),
  );
  const stability = clampScore(
    28 + balance * 0.38 + repetitions * 2.2 - noise * 0.5
    + (warnOn ? 8 : -14) + (failOn ? 10 : -38),
  );
  const overall = Math.round(efficiency * 0.34 + accuracy * 0.38 + stability * 0.28);
  return {
    efficiency,
    accuracy,
    stability,
    overall,
    grade: overall >= 75 ? "strong" : overall >= 50 ? "medium" : "weak",
    stopped: !failOn,
    flawed: !warnOn,
  };
}

/* Each lesson has its own balanced intensity, derived from the
   lesson itself — the winning setup changes from lesson to lesson. */
function optimumFor(seed: string): number {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return 58 + (hash % 25);
}

function firstSentence(s: string): string {
  return (s.split(/(?<=[.!؟?])\s+/)[0] ?? s).trim();
}

type Prediction = ExperimentGrade;
type Phase = "idle" | "running" | "done";

interface Trial {
  id: number;
  intensity: number;
  repetitions: number;
  noise: number;
  warnOn: boolean;
  failOn: boolean;
  prediction: Prediction | null;
  result: ExperimentResult;
}

const GRADE_META: Record<ExperimentGrade, { icon: string; ar: string; en: string; tone: string }> = {
  strong: { icon: "🏆", ar: "ناجحة بقوة", en: "Strong success", tone: "var(--green)" },
  medium: { icon: "⚖️", ar: "متوسطة", en: "Medium", tone: "var(--amber)" },
  weak: { icon: "🧯", ar: "ضعيفة", en: "Weak", tone: "var(--red)" },
};

function sampleGeometry(shape: LabShape): THREE.BufferGeometry {
  switch (shape) {
    case "ai": case "orb": case "sample":
      return new THREE.IcosahedronGeometry(1.05, 1);
    case "chart": case "regression":
      return new THREE.ConeGeometry(1.05, 1.9, 7);
    case "loop": case "channel": case "wave": case "api":
      return new THREE.TorusGeometry(0.92, 0.34, 18, 44);
    case "shield": case "lock": case "check":
      return new THREE.OctahedronGeometry(1.18, 0);
    case "bits": case "byte": case "queue":
      return new THREE.DodecahedronGeometry(1.08, 0);
    case "code": case "layout": case "web": case "screen": case "document":
      return new THREE.BoxGeometry(1.75, 1.25, 0.42);
    case "cpu": case "server": case "router": case "phone": case "keyboard":
      return new THREE.BoxGeometry(1.45, 1.45, 0.72);
    case "database": case "storage": case "ram":
      return new THREE.CylinderGeometry(0.95, 0.95, 1.45, 28);
    case "city": case "person": case "dns": case "prompt": case "media":
      return new THREE.SphereGeometry(1.02, 36, 24);
    default:
      return new THREE.IcosahedronGeometry(1.05, 0);
  }
}

interface ChamberState {
  intensity: number;
  repetitions: number;
  noise: number;
  phase: Phase;
  grade: ExperimentGrade | null;
  activeCheckpoint: number;
  checkpointCount: number;
  stopped: boolean;
}

/* The measurement chamber: ONE lesson sample held in glowing rings
   while the experiment runs — deliberately not the component-network
   model of «المعمل ثلاثي الأبعاد». The rings spin faster with
   intensity, the particle field shakes with noise, the orbiting
   beads count the repetitions, and the checkpoint lamps light in
   sequence as the trial passes the lesson's stages. Drag rotates. */
function ExperimentChamber({ shape, color, state, en, sampleLabel }: {
  shape: LabShape;
  color: number;
  state: ChamberState;
  en: boolean;
  sampleLabel: string;
}) {
  const mountRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const dragRef = useRef<{ x: number; y: number; rotY: number; rotX: number } | null>(null);
  const targetRef = useRef({ rotY: 0.35, rotX: 0.12 });
  const [webglError, setWebglError] = useState(false);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      setWebglError(true);
      return;
    }
    setWebglError(false);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 60);
    camera.position.set(0, 1.5, 8.4);
    camera.lookAt(0, 0, 0);

    scene.add(new THREE.HemisphereLight(0xd8f7ff, 0x140a2e, 0.95));
    const key = new THREE.DirectionalLight(0xffe3a3, 2.3);
    key.position.set(5, 7, 6);
    scene.add(key);
    const rim = new THREE.PointLight(0x7dd3fc, 34, 26, 1.8);
    rim.position.set(-6, 3.5, -4);
    scene.add(rim);
    const glow = new THREE.PointLight(color, 26, 22, 1.9);
    glow.position.set(0, 2.4, 4.2);
    scene.add(glow);

    const root = new THREE.Group();
    scene.add(root);

    const sampleMat = new THREE.MeshPhysicalMaterial({
      color, roughness: 0.24, metalness: 0.42,
      clearcoat: 0.85, clearcoatRoughness: 0.2,
      emissive: new THREE.Color(color).multiplyScalar(0.32),
      emissiveIntensity: 0.65,
    });
    const sample = new THREE.Mesh(sampleGeometry(shape), sampleMat);
    root.add(sample);
    const wire = new THREE.Mesh(
      sampleGeometry(shape),
      new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.16 }),
    );
    wire.scale.setScalar(1.045);
    root.add(wire);

    const ringMats: THREE.MeshBasicMaterial[] = [];
    const rings: THREE.Mesh[] = [];
    const ringDefs: [number, number, number, number][] = [
      [2.05, 0xf5c542, Math.PI / 2.35, 0.25],
      [2.38, 0x2dd4bf, Math.PI / 1.72, -0.55],
      [2.72, 0x7dd3fc, Math.PI / 2.9, 0.95],
    ];
    ringDefs.forEach(([radius, ringColor, rx, rz]) => {
      const mat = new THREE.MeshBasicMaterial({ color: ringColor, transparent: true, opacity: 0.78 });
      ringMats.push(mat);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.035, 10, 96), mat);
      ring.rotation.set(rx, 0, rz);
      rings.push(ring);
      root.add(ring);
    });

    // Repetition beads orbiting the sample.
    const beadMat = new THREE.MeshStandardMaterial({
      color: 0xffe9a8, emissive: 0x8a5a00, roughness: 0.3, metalness: 0.5,
    });
    const beads: THREE.Mesh[] = [];
    for (let i = 0; i < 10; i++) {
      const bead = new THREE.Mesh(new THREE.SphereGeometry(0.11, 18, 14), beadMat);
      beads.push(bead);
      root.add(bead);
    }

    // Checkpoint lamps around the base — one per lesson stage.
    const lampMats: THREE.MeshStandardMaterial[] = [];
    const lamps: THREE.Mesh[] = [];
    for (let i = 0; i < 4; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0x334155, emissive: 0x0b1220, roughness: 0.35, metalness: 0.4,
      });
      lampMats.push(mat);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.17, 22, 16), mat);
      lamps.push(lamp);
      root.add(lamp);
    }
    const base = new THREE.Mesh(
      new THREE.TorusGeometry(2.55, 0.05, 10, 96),
      new THREE.MeshBasicMaterial({ color: 0xf5c542, transparent: true, opacity: 0.55 }),
    );
    base.rotation.x = Math.PI / 2;
    base.position.y = -2.05;
    root.add(base);
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(2.55, 48),
      new THREE.MeshBasicMaterial({ color: 0x1e1b4b, transparent: true, opacity: 0.5 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -2.06;
    root.add(floor);

    // Noise particles: calm dust at low noise, a shaking field at high.
    const particleCount = 220;
    const positions = new Float32Array(particleCount * 3);
    const seeds = new Float32Array(particleCount);
    for (let i = 0; i < particleCount; i++) {
      const angle = (i / particleCount) * Math.PI * 2 + (i % 13) * 0.37;
      const radius = 2.9 + ((i * 37) % 100) / 62;
      positions[i * 3] = Math.cos(angle) * radius;
      positions[i * 3 + 1] = (((i * 53) % 100) / 100 - 0.5) * 4.4;
      positions[i * 3 + 2] = Math.sin(angle) * radius * 0.72;
      seeds[i] = (i % 29) / 29;
    }
    const particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const particleMat = new THREE.PointsMaterial({
      color: 0xa5f3fc, size: 0.055, transparent: true, opacity: 0.55, depthWrite: false,
    });
    const particles = new THREE.Points(particleGeo, particleMat);
    root.add(particles);

    const resize = () => {
      const w = mount.clientWidth || 320;
      const h = mount.clientHeight || 330;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    ro?.observe(mount);
    window.addEventListener("resize", resize);

    let raf = 0;
    const clock = new THREE.Clock();
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.elapsedTime;
      const s = stateRef.current;
      const running = s.phase === "running";
      const speed = reduced ? 0 : (0.22 + s.intensity / 130) * (running ? 2.5 : 1);

      root.rotation.y += (targetRef.current.rotY - root.rotation.y) * Math.min(1, dt * 7)
        + speed * dt * 0.55;
      root.rotation.x += (targetRef.current.rotX - root.rotation.x) * Math.min(1, dt * 7);
      const jitter = reduced ? 0 : (s.noise / 100) * (running ? 0.085 : 0.035);
      root.position.x = Math.sin(t * 23.7) * jitter;
      root.position.y = Math.cos(t * 19.3) * jitter * 0.7
        + (reduced ? 0 : Math.sin(t * 1.5) * 0.07);

      const pulse = reduced ? 0 : Math.sin(t * (running ? 5.2 : 2.1)) * (0.025 + s.intensity / 2600);
      const scale = 0.84 + s.intensity / 330 + pulse;
      sample.scale.setScalar(scale);
      wire.scale.setScalar(scale * 1.045);
      sample.rotation.y += speed * dt * 1.15;
      sample.rotation.x += speed * dt * 0.32;
      wire.rotation.copy(sample.rotation);
      sampleMat.emissiveIntensity = 0.42 + s.intensity / 150 + (running ? 0.42 : 0);
      glow.intensity = 15 + s.intensity / 4 + (running ? 16 : 0);

      const statusColor = s.phase === "done"
        ? (s.grade === "strong" ? 0x34d399 : s.grade === "medium" ? 0xf5c542 : 0xfb7185)
        : running ? 0xf5c542 : null;
      rings.forEach((ring, i) => {
        ring.rotation.z += speed * dt * (i % 2 === 0 ? 0.85 : -0.62);
        ring.rotation.y += speed * dt * 0.4;
        const mat = ringMats[i];
        if (mat && statusColor !== null) mat.color.setHex(statusColor);
      });

      beads.forEach((bead, i) => {
        bead.visible = i < s.repetitions;
        const a = t * (reduced ? 0 : 0.55 + s.intensity / 160) + (i / 10) * Math.PI * 2;
        bead.position.set(Math.cos(a) * 2.18, Math.sin(a * 1.7) * 0.62, Math.sin(a) * 2.18);
      });

      lamps.forEach((lamp, i) => {
        lamp.visible = i < s.checkpointCount;
        const spread = Math.max(1, s.checkpointCount - 1);
        lamp.position.set(-2.25 + (i / spread) * 4.5, -2.02, 0.72);
        const mat = lampMats[i];
        if (!mat) return;
        const passed = s.phase === "done"
          ? (s.stopped ? i < s.activeCheckpoint : true)
          : i < s.activeCheckpoint;
        const active = running && i === s.activeCheckpoint;
        const failedHere = s.phase === "done" && s.stopped && i === s.activeCheckpoint;
        mat.color.setHex(failedHere ? 0xfb7185 : passed || active ? 0x34d399 : 0x334155);
        mat.emissive.setHex(failedHere ? 0x881337 : passed || active ? 0x065f46 : 0x0b1220);
        lamp.scale.setScalar(active && !reduced ? 1.28 + Math.sin(t * 7) * 0.16 : 1);
      });

      particleMat.opacity = 0.28 + s.noise / 160;
      particles.rotation.y += (reduced ? 0 : dt * (0.025 + s.noise / 900));
      particles.position.x = reduced ? 0 : Math.sin(t * 17.1) * (s.noise / 100) * 0.06;
      particles.position.y = reduced ? 0 : Math.cos(t * 21.7) * (s.noise / 100) * 0.05;

      renderer.render(scene, camera);
    };
    loop();

    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
      window.removeEventListener("resize", resize);
      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else if (mat) mat.dispose();
      });
      renderer.dispose();
      if (renderer.domElement.parentElement === mount) mount.removeChild(renderer.domElement);
    };
  }, [shape, color]);

  return (
    <div
      className="relative h-[330px] w-full touch-pan-y overflow-hidden rounded-[22px] border border-[rgba(167,139,250,0.45)] shadow-[0_24px_60px_rgba(0,0,0,0.45)]"
      style={{
        background:
          "radial-gradient(ellipse 88% 62% at 50% 0%, rgba(167,139,250,0.34), transparent 62%),"
          + "radial-gradient(ellipse 70% 55% at 84% 88%, rgba(45,212,191,0.22), transparent 62%),"
          + "radial-gradient(ellipse 62% 50% at 12% 82%, rgba(245,197,66,0.18), transparent 60%),"
          + "linear-gradient(180deg, rgba(30,27,75,0.94) 0%, rgba(17,24,39,0.96) 55%, rgba(5,10,24,0.98) 100%)",
      }}
      role="img"
      aria-label={en
        ? `3D measurement chamber holding this lesson's sample: ${sampleLabel}. Drag sideways to rotate the chamber.`
        : `حجرة قياس ثلاثية الأبعاد فيها عينة درسك: ${sampleLabel}. اسحب يمين وشمال لتدوير الحجرة.`}
      onPointerDown={(e) => {
        dragRef.current = { x: e.clientX, y: e.clientY, rotY: targetRef.current.rotY, rotX: targetRef.current.rotX };
      }}
      onPointerMove={(e) => {
        const drag = dragRef.current;
        if (!drag) return;
        targetRef.current = {
          rotY: drag.rotY + (e.clientX - drag.x) / 90,
          rotX: Math.max(-0.45, Math.min(0.55, drag.rotX + (e.clientY - drag.y) / 220)),
        };
      }}
      onPointerUp={() => { dragRef.current = null; }}
      onPointerCancel={() => { dragRef.current = null; }}
      onPointerLeave={() => { dragRef.current = null; }}
    >
      <div ref={mountRef} className="absolute inset-0" aria-hidden />
      {webglError && (
        <p className="absolute inset-0 flex items-center justify-center px-6 text-center text-sm font-bold text-white" role="alert">
          {en
            ? "The 3D chamber could not start on this device — the experiment controls and report below still work."
            : "حجرة القياس ثلاثية الأبعاد ما اشتغلتش على الجهاز ده — أزرار التجربة والتقرير تحت شغالين عادي."}
        </p>
      )}
      <p className="pointer-events-none absolute bottom-3 start-3 rounded-full bg-black/75 px-3 py-1.5 text-[11px] font-bold text-white/90">
        {en ? "Drag sideways to rotate the chamber" : "اسحب يمين وشمال لتدوير الحجرة"}
      </p>
      <p className="pointer-events-none absolute end-3 top-3 max-w-[72%] truncate rounded-full bg-black/75 px-3 py-1.5 text-[11px] font-black text-[#ffe9a8]">
        🧪 {en ? "Sample" : "عينة التجربة"}: {sampleLabel}
      </p>
    </div>
  );
}

export function InteractiveLab3D({ data, unit, lessonIdx = 0, lang }: {
  data: Bootstrap;
  unit: Unit;
  lessonIdx?: number; // 0-based part inside the unit
  lang?: Lang;
}) {
  const uiLang: Lang = lang ?? (data.student.track === "languages" ? "en" : "ar");
  const en = uiLang === "en";
  const units = useMemo(
    () => data.units.filter((u) => u.grade === data.student.grade),
    [data.units, data.student.grade],
  );
  const accessible = accessibleLesson(data, units);

  const [picked, setPicked] = useState<{ unitId: number; lessonIdx: number }>(
    { unitId: unit.id, lessonIdx },
  );
  // Follow the lesson the student is actually in, like the other two.
  useEffect(() => {
    setPicked({ unitId: unit.id, lessonIdx });
  }, [unit.id, lessonIdx]);

  const pickedUnitIndex = units.findIndex((u) => u.id === picked.unitId);
  const pickedAccessible = pickedUnitIndex >= 0
    && lessonAccessible(data, units, pickedUnitIndex, picked.lessonIdx);
  const safeUnit = pickedAccessible ? units[pickedUnitIndex]! : (accessible?.unit ?? unit);
  const safeLessonIdx = pickedAccessible ? picked.lessonIdx : (accessible?.lessonIdx ?? 0);
  const binding = bindingFor(safeUnit, safeLessonIdx);
  const { model, focusNode } = binding;
  const lessonTitle = binding.lesson?.title ?? safeUnit.title;
  const isCurrent = Boolean(accessible
    && accessible.unit.id === safeUnit.id
    && accessible.lessonIdx === safeLessonIdx
    && !accessible.nextLessonLocked);
  const isFinishedLesson = Boolean(accessible?.nextLessonLocked && !accessible.locked
    && accessible.unit.id === safeUnit.id
    && accessible.lessonIdx === safeLessonIdx);

  const warnControl = model.controls[0];
  const failControl = model.controls[1];
  const failCheckpoint = Math.max(
    0, Math.min(model.stages.length - 1, (failControl.failStep ?? 3) - 1),
  );
  const optimum = useMemo(
    () => optimumFor(`${model.key}:${focusNode.key}:${lessonTitle}`),
    [model.key, focusNode.key, lessonTitle],
  );

  const [intensity, setIntensity] = useState(45);
  const [repetitions, setRepetitions] = useState(3);
  const [noise, setNoise] = useState(35);
  const [controlOn, setControlOn] = useState<[boolean, boolean]>([true, true]);
  const [prediction, setPrediction] = useState<Prediction | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [activeCheckpoint, setActiveCheckpoint] = useState(-1);
  const [result, setResult] = useState<ExperimentResult | null>(null);
  const [stale, setStale] = useState(false);
  const [trials, setTrials] = useState<Trial[]>([]);
  const runIdRef = useRef(0);
  const completedRunRef = useRef(0);

  const resetBench = (clearTrials: boolean) => {
    runIdRef.current += 1;
    setIntensity(45);
    setRepetitions(3);
    setNoise(35);
    setControlOn([true, true]);
    setPrediction(null);
    setPhase("idle");
    setActiveCheckpoint(-1);
    setResult(null);
    setStale(false);
    if (clearTrials) setTrials([]);
  };

  // A new lesson gets a fresh bench built around THAT lesson.
  useEffect(() => {
    resetBench(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [safeUnit.id, safeLessonIdx]);

  const markChanged = () => {
    if (phase === "done") setStale(true);
  };

  const startExperiment = () => {
    if (phase === "running") return;
    runIdRef.current += 1;
    setResult(null);
    setStale(false);
    setActiveCheckpoint(0);
    setPhase("running");
  };

  // The trial passes the lesson's checkpoints one by one; with the
  // essential condition off it stops at that condition's checkpoint.
  useEffect(() => {
    if (phase !== "running") return;
    const lastStep = controlOn[1] ? model.stages.length - 1 : failCheckpoint;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const timer = window.setTimeout(() => {
      if (activeCheckpoint < lastStep) {
        setActiveCheckpoint(activeCheckpoint + 1);
        return;
      }
      const runId = runIdRef.current;
      if (completedRunRef.current === runId) return;
      completedRunRef.current = runId;
      const measured = evaluateInteractiveExperiment({
        intensity, repetitions, noise,
        warnOn: controlOn[0], failOn: controlOn[1], optimum,
      });
      setResult(measured);
      setPhase("done");
      setTrials((prev) => [...prev, {
        id: runId, intensity, repetitions, noise,
        warnOn: controlOn[0], failOn: controlOn[1],
        prediction, result: measured,
      }].slice(-5));
    }, reduced ? 260 : 640);
    return () => window.clearTimeout(timer);
  }, [
    phase, activeCheckpoint, controlOn, model.stages.length, failCheckpoint,
    intensity, repetitions, noise, optimum, prediction,
  ]);

  const bestTrial = trials.reduce<Trial | null>(
    (best, trial) => (!best || trial.result.overall > best.result.overall ? trial : best),
    null,
  );
  const predictionRight = Boolean(result && prediction && prediction === result.grade);

  const conclusion = !result
    ? ""
    : result.stopped
      ? (en ? failControl.offNoteEn : failControl.offNote)
      : result.flawed
        ? (en ? warnControl.offNoteEn : warnControl.offNote)
        : result.grade === "strong"
          ? (en ? model.doneEn : model.done)
          : (en
            ? `The sample «${focusNode.labelEn}» worked, but the readings are not balanced yet. ${firstSentence(focusNode.descEn)}`
            : `عينة «${focusNode.label}» اشتغلت، بس القياسات لسه مش متوازنة. ${firstSentence(focusNode.desc)}`);

  const nextAdjustment = !result
    ? ""
    : result.stopped
      ? (en
        ? `Next trial: switch «${failControl.labelEn}» back on first — without it the experiment cannot pass its checkpoint.`
        : `المحاولة الجاية: شغّل «${failControl.label}» الأول — من غيره التجربة مش هتعدي نقطة القياس بتاعته.`)
      : result.flawed
        ? (en
          ? `Next trial: switch «${warnControl.labelEn}» back on and compare the accuracy reading.`
          : `المحاولة الجاية: شغّل «${warnControl.label}» وقارن قراءة الدقة.`)
        : noise > 45
          ? (en
            ? "Next trial: lower the noise around the sample and watch stability climb."
            : "المحاولة الجاية: قلّل التشويش حوالين العينة وبص على الثبات وهو بيعلى.")
          : repetitions < 5
            ? (en
              ? "Next trial: repeat the measurement more times — repeated readings make accuracy trustworthy."
              : "المحاولة الجاية: كرّر القياس مرات أكتر — تكرار القراءة بيخلي الدقة موثوقة.")
            : Math.abs(intensity - optimum) > 12
              ? (en
                ? `Next trial: move the intensity ${intensity < optimum ? "up" : "down"} a little — this lesson has its own balanced point.`
                : `المحاولة الجاية: ${intensity < optimum ? "زوّد" : "قلّل"} الشدة شوية — الدرس ده له نقطة توازن خاصة بيه.`)
              : (en
                ? "This setup is balanced for this lesson. Change one condition only and see which reading moves most."
                : "الإعداد ده متوازن للدرس ده. غيّر شرط واحد بس وشوف أي قراءة بتتحرك أكتر.");

  const sliderRow = (
    id: string, label: string, value: number, min: number, max: number, step: number,
    onChange: (v: number) => void, unitLabel: string,
  ) => (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 flex items-center justify-between gap-2 text-xs font-extrabold">
        <span className="min-w-0">{label}</span>
        <span className="shrink-0 rounded-full bg-[rgba(167,139,250,0.18)] px-2 py-0.5 text-[11px] font-black text-[#7c5cd6]">
          {value} {unitLabel}
        </span>
      </label>
      <input
        id={id} type="range" min={min} max={max} step={step} value={value}
        disabled={phase === "running"}
        aria-label={`${label}: ${value} ${unitLabel}`}
        onChange={(e) => { onChange(Number(e.target.value)); markChanged(); }}
        className="w-full accent-[#7c5cd6] disabled:opacity-50"
      />
    </div>
  );

  const metricBar = (label: string, value: number, color: string) => (
    <div key={label} className="min-w-0">
      <p className="mb-1 flex items-center justify-between gap-2 text-xs font-extrabold">
        <span>{label}</span>
        <span style={{ color }}>{value}٪</span>
      </p>
      <div className="h-2.5 overflow-hidden rounded-full bg-[var(--surface2)]" aria-hidden>
        <div
          className="h-full rounded-full transition-all duration-700"
          style={{ width: `${value}%`, background: color }}
        />
      </div>
    </div>
  );

  return (
    <div aria-label={en ? `Interactive 3D lab — ${lessonTitle}` : `مختبر 3D التفاعلي — ${lessonTitle}`}>
      <div className="mb-3 rounded-2xl border border-[rgba(167,139,250,0.55)] bg-[linear-gradient(135deg,rgba(167,139,250,0.16),rgba(45,212,191,0.1))] px-4 py-3">
        <p className="flex flex-wrap items-center gap-2 text-[11px] font-black text-[#7c5cd6]">
          <span>🔬 {en ? "INTERACTIVE 3D LAB — EXPERIMENT & MEASUREMENT BENCH" : "مختبر 3D التفاعلي — منصة تجارب وقياس"}</span>
          <span className="rounded-full bg-black/10 px-2 py-0.5 text-[10px] text-[var(--dim)]">
            {isCurrent
              ? (en ? "📍 Your current lesson" : "📍 درسك الحالي")
              : isFinishedLesson
                ? (en ? "📍 Finished lesson — next lesson still locked" : "📍 الدرس اللي خلّصته — الدرس الجديد لسه مقفول")
                : (en ? "↩️ Review bench — a lesson you reached" : "↩️ منصة مراجعة — درس وصلت له")}
          </span>
        </p>
        <p className="font-display mt-1 text-base font-black leading-snug">
          {lessonTitle}
          <span className="text-[var(--dim)]"> — {en ? "sample" : "العينة"}: {en ? focusNode.labelEn : focusNode.label}</span>
        </p>
        <p className="mt-0.5 text-xs font-semibold leading-relaxed text-[var(--dim)]">
          {en
            ? "Predict the result, set this lesson's experiment conditions, run the test in the chamber, then read the measured report and beat your best trial."
            : "اتنبأ بالنتيجة، ظبّط شروط تجربة الدرس ده، شغّل الاختبار في الحجرة، وبعدين اقرأ تقرير القياس وحاول تكسر أحسن محاولة ليك."}
        </p>
        {isFinishedLesson && (
          <p className="mt-1 text-[11px] font-bold text-[var(--amber)]">
            {en
              ? "🔒 The next lesson's bench opens only after homework is submitted and its session time comes."
              : "🔒 منصة الدرس الجديد هتفتح بس بعد تسليم الواجب وميعاد حصته."}
          </p>
        )}
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <label htmlFor="interactive-lab-lesson-picker" className="text-xs font-extrabold text-[var(--dim)]">
          {en ? "Lesson benches" : "منصات الدروس"}
        </label>
        <select
          id="interactive-lab-lesson-picker"
          aria-label={en ? "Choose a reached lesson bench; unreached lessons are locked" : "اختر منصة درس وصلت له؛ الدروس اللي لسه موصلتلهاش مقفولة"}
          value={`${safeUnit.id}:${safeLessonIdx}`}
          onChange={(e) => {
            const [uid, li] = e.target.value.split(":").map(Number);
            if (uid !== undefined && li !== undefined) setPicked({ unitId: uid, lessonIdx: li });
          }}
          className="min-w-0 flex-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-bold text-[var(--text)] sm:max-w-md"
        >
          {units.map((u, ui) => {
            const anyOpen = u.lessons.some((_, li) => lessonAccessible(data, units, ui, li));
            return (
              <optgroup key={u.id} label={anyOpen ? `${en ? "Unit" : "الوحدة"} ${u.orderIdx}: ${en && u.titleEn ? u.titleEn : u.title}` : (en ? "🔒 Locked unit" : "🔒 وحدة مقفولة")}>
                {u.lessons.map((l, li) => {
                  const open = lessonAccessible(data, units, ui, li);
                  const current = accessible?.unit.id === u.id && accessible?.lessonIdx === li;
                  return (
                    <option key={`${u.id}:${li}`} value={`${u.id}:${li}`} disabled={!open}>
                      {open ? `${current ? "📍 " : "✓ "}${l.title}` : (en ? "🔒 Locked lesson" : "🔒 درس مقفول")}
                    </option>
                  );
                })}
              </optgroup>
            );
          })}
        </select>
      </div>

      <ol
        className="mb-3 grid grid-cols-2 gap-2 text-center text-[11px] font-extrabold sm:grid-cols-4"
        aria-label={en ? "Experiment steps" : "خطوات التجربة"}
      >
        {[
          en ? "1 · Predict" : "١ · اتنبأ",
          en ? "2 · Set conditions" : "٢ · ظبّط الشروط",
          en ? "3 · Run & measure" : "٣ · شغّل وقيس",
          en ? "4 · Compare trials" : "٤ · قارن المحاولات",
        ].map((step) => (
          <li key={step} className="rounded-full border border-[rgba(167,139,250,0.45)] bg-[rgba(167,139,250,0.12)] px-2 py-2">
            {step}
          </li>
        ))}
      </ol>

      <div className="grid items-start gap-3 xl:grid-cols-[1.15fr_0.85fr]">
        <div>
          <ExperimentChamber
            shape={focusNode.shape}
            color={focusNode.color}
            en={en}
            sampleLabel={en ? focusNode.labelEn : focusNode.label}
            state={{
              intensity, repetitions, noise, phase,
              grade: result?.grade ?? null,
              activeCheckpoint,
              checkpointCount: model.stages.length,
              stopped: Boolean(result?.stopped),
            }}
          />
          <div
            className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-4"
            role="group"
            aria-label={en ? "Measurement checkpoints" : "نقاط القياس"}
          >
            {model.stages.map((stage, i) => {
              const passed = phase === "done"
                ? (result?.stopped ? i < activeCheckpoint : true)
                : i < activeCheckpoint;
              const active = phase === "running" && i === activeCheckpoint;
              const failedHere = phase === "done" && result?.stopped && i === activeCheckpoint;
              return (
                <div
                  key={`${stage.label}-${i}`}
                  className={`rounded-2xl border-2 p-2.5 text-center transition-all duration-500 ${failedHere
                    ? "border-[var(--red)] bg-[var(--red-soft)]"
                    : active
                      ? "border-[#7c5cd6] bg-[rgba(167,139,250,0.16)]"
                      : passed
                        ? "border-[var(--green)] bg-[var(--accent-soft)]"
                        : "border-[var(--border)] bg-[var(--surface)]"}`}
                >
                  <span className="text-xl" aria-hidden>{failedHere ? "⛔" : passed ? "✅" : stage.icon}</span>
                  <p className="mt-0.5 text-[11px] font-extrabold leading-tight" dir="auto">
                    {i + 1}. {en ? stage.labelEn : stage.label}
                  </p>
                  <p className="text-[10px] font-bold text-[var(--dim)]">
                    {failedHere
                      ? (en ? "stopped here" : "وقفت هنا")
                      : active
                        ? (en ? "measuring…" : "بيقيس…")
                        : passed
                          ? (en ? "measured" : "اتقاست")
                          : (en ? "waiting" : "مستنية")}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface2)] p-3">
          <p className="mb-2 text-sm font-black">
            🔮 {en ? "First: your prediction" : "أولًا: تنبؤك بالنتيجة"}
          </p>
          <div className="grid grid-cols-3 gap-2" role="group" aria-label={en ? "Predict the experiment result" : "اتنبأ بنتيجة التجربة"}>
            {(Object.keys(GRADE_META) as ExperimentGrade[]).map((grade) => (
              <button
                key={grade}
                type="button"
                disabled={phase === "running"}
                aria-pressed={prediction === grade}
                aria-label={`${en ? "Predict" : "أتوقع"}: ${en ? GRADE_META[grade].en : GRADE_META[grade].ar}`}
                onClick={() => { setPrediction(grade); markChanged(); }}
                className={`rounded-2xl border-2 px-2 py-2.5 text-xs font-black transition-all disabled:opacity-50 ${prediction === grade
                  ? "border-[#7c5cd6] bg-[rgba(167,139,250,0.2)]"
                  : "border-[var(--border)] bg-[var(--surface)]"}`}
              >
                <span className="block text-lg" aria-hidden>{GRADE_META[grade].icon}</span>
                {en ? GRADE_META[grade].en : GRADE_META[grade].ar}
              </button>
            ))}
          </div>

          <p className="mb-2 mt-4 text-sm font-black">
            🎛️ {en ? "Experiment conditions" : "شروط التجربة"}
          </p>
          <div className="grid gap-3">
            {sliderRow(
              "bench-intensity",
              en ? `Intensity of «${focusNode.labelEn}»` : `شدة تشغيل «${focusNode.label}»`,
              intensity, 15, 100, 5, setIntensity, "٪",
            )}
            {sliderRow(
              "bench-repetitions",
              en ? "Measurement repetitions" : "عدد مرات تكرار القياس",
              repetitions, 1, 10, 1, setRepetitions, en ? "times" : "مرة",
            )}
            {sliderRow(
              "bench-noise",
              en ? `Noise / load around «${focusNode.labelEn}»` : `التشويش والحمل حوالين «${focusNode.label}»`,
              noise, 0, 90, 5, setNoise, "٪",
            )}
          </div>

          <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={en ? "Lesson experiment conditions" : "شروط تجربة الدرس"}>
            {model.controls.map((control, i) => {
              const on = controlOn[i as 0 | 1];
              return (
                <button
                  key={control.key}
                  type="button"
                  disabled={phase === "running"}
                  aria-pressed={on}
                  aria-label={`${en ? control.labelEn : control.label}: ${on ? (en ? "on" : "شغّال") : (en ? "off" : "مقفول")}`}
                  onClick={() => {
                    setControlOn((c) => (i === 0 ? [!c[0], c[1]] : [c[0], !c[1]]));
                    markChanged();
                  }}
                  className={`rounded-full border px-4 py-2 text-sm font-extrabold transition-all disabled:opacity-50 ${on
                    ? "border-[var(--green)] bg-[var(--accent-soft)] text-[var(--green)]"
                    : "border-[var(--red)] bg-[var(--red-soft)] text-[var(--red)]"}`}
                >
                  {on ? "🟢" : "🔴"} {en ? control.labelEn : control.label}: {on ? (en ? "on" : "شغّال") : (en ? "off" : "مقفول")}
                </button>
              );
            })}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={phase === "running"}
              onClick={startExperiment}
              aria-label={en ? "Run the experiment and measure the result" : "شغّل التجربة وقيس النتيجة"}
              className="btn-gold rounded-full px-6 py-2.5 text-sm disabled:opacity-50"
            >
              {phase === "running"
                ? (en ? "🧪 Measuring…" : "🧪 بيقيس…")
                : trials.length > 0
                  ? (en ? "🧪 Run another trial" : "🧪 شغّل محاولة جديدة")
                  : (en ? "🧪 Run the experiment" : "🧪 شغّل التجربة")}
            </button>
            <button
              type="button"
              disabled={phase === "running"}
              onClick={() => resetBench(true)}
              aria-label={en ? "Reset the bench and clear trials" : "صفّر المنصة وامسح المحاولات"}
              className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-5 py-2.5 text-sm font-extrabold disabled:opacity-50"
            >
              {en ? "↺ Reset bench" : "↺ إعادة ضبط منصة التجربة"}
            </button>
          </div>
          <p className="mt-2 text-[11px] font-semibold leading-relaxed text-[var(--dim)]" role="status">
            {phase === "running"
              ? (en
                ? `Measuring at checkpoint ${activeCheckpoint + 1} of ${model.stages.length}…`
                : `بيقيس عند نقطة ${activeCheckpoint + 1} من ${model.stages.length}…`)
              : stale
                ? (en
                  ? "You changed the conditions — run a new trial to compare it with the report below."
                  : "غيّرت الشروط — شغّل محاولة جديدة عشان تقارنها بالتقرير اللي تحت.")
                : prediction
                  ? (en
                    ? "Prediction locked in. Run the experiment and see if the measurement agrees with you."
                    : "تنبؤك اتسجل. شغّل التجربة وشوف القياس هيوافقك ولا لأ.")
                  : (en
                    ? "Pick a prediction first if you like — then run the test."
                    : "اختار تنبؤك الأول لو تحب — وبعدين شغّل الاختبار.")}
          </p>
        </div>
      </div>

      {result && phase === "done" && (
        <section
          className="mt-3 rounded-2xl border-2 bg-[var(--surface)] p-4"
          style={{ borderColor: GRADE_META[result.grade].tone }}
          aria-label={en ? "Experiment measurement report" : "تقرير قياس التجربة"}
          aria-live="polite"
        >
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-4xl" aria-hidden>{GRADE_META[result.grade].icon}</span>
            <div className="min-w-0 flex-1">
              <p className="font-display text-lg font-black leading-snug">
                {en ? "Measurement report" : "تقرير القياس"} — {en ? GRADE_META[result.grade].en : GRADE_META[result.grade].ar}
              </p>
              <p className="text-xs font-bold text-[var(--dim)]">
                {prediction
                  ? predictionRight
                    ? (en ? "🎯 Your prediction matched the measurement." : "🎯 تنبؤك طلع مطابق للقياس.")
                    : (en
                      ? `🔮 You predicted «${GRADE_META[prediction].en}» — the measurement says otherwise. That gap is the lesson.`
                      : `🔮 انت توقعت «${GRADE_META[prediction].ar}» — والقياس قال غير كده. الفرق ده هو الدرس.`)
                  : (en ? "No prediction this trial — predict the next one before you run it." : "المحاولة دي من غير تنبؤ — اتنبأ باللي جاية قبل ما تشغّلها.")}
              </p>
            </div>
            <div className="text-center">
              <p className="text-3xl font-black" style={{ color: GRADE_META[result.grade].tone }}>
                {result.overall}٪
              </p>
              <p className="text-[11px] font-extrabold text-[var(--dim)]">{en ? "Overall reading" : "القراءة الكلية"}</p>
            </div>
          </div>

          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {metricBar(en ? "Efficiency" : "الكفاءة", result.efficiency, "#2dd4bf")}
            {metricBar(en ? "Accuracy" : "الدقة", result.accuracy, "#7c5cd6")}
            {metricBar(en ? "Stability" : "الثبات", result.stability, "#d9a441")}
          </div>

          <p className="mt-3 text-sm font-extrabold leading-relaxed">
            {result.stopped ? "💥 " : result.flawed ? "⚠️ " : result.grade === "strong" ? "✅ " : "🧪 "}
            {conclusion}
          </p>
          <p className="mt-1 text-xs font-bold leading-relaxed text-[var(--dim)]">{nextAdjustment}</p>
        </section>
      )}

      {trials.length > 0 && (
        <section className="mt-3" aria-label={en ? "Trial comparison log" : "سجل مقارنة المحاولات"}>
          <h4 className="mb-2 text-sm font-black">
            📋 {en ? "Trial log — compare your setups" : "سجل المحاولات — قارن إعداداتك"}
            {bestTrial && (
              <span className="ms-2 rounded-full bg-[var(--amber-soft)] px-2.5 py-1 text-[11px] font-black text-[var(--gold)]">
                🏆 {en ? "Best" : "الأحسن"}: {bestTrial.result.overall}٪
              </span>
            )}
          </h4>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {trials.map((trial, i) => (
              <article
                key={trial.id}
                className={`rounded-2xl border-2 p-3 ${bestTrial?.id === trial.id
                  ? "border-[var(--gold)] bg-[var(--amber-soft)]"
                  : "border-[var(--border)] bg-[var(--surface)]"}`}
              >
                <p className="flex items-center justify-between gap-2 text-sm font-black">
                  <span>{GRADE_META[trial.result.grade].icon} {en ? `Trial ${i + 1}` : `محاولة ${i + 1}`}</span>
                  <span style={{ color: GRADE_META[trial.result.grade].tone }}>{trial.result.overall}٪</span>
                </p>
                <p className="mt-1 text-[11px] font-bold leading-relaxed text-[var(--dim)]">
                  {en
                    ? `Intensity ${trial.intensity}٪ · repetitions ${trial.repetitions} · noise ${trial.noise}٪ · check ${trial.warnOn ? "on" : "off"} · essential ${trial.failOn ? "on" : "off"}`
                    : `شدة ${trial.intensity}٪ · تكرار ${trial.repetitions} · تشويش ${trial.noise}٪ · التحقق ${trial.warnOn ? "شغّال" : "مقفول"} · الشرط الأساسي ${trial.failOn ? "شغّال" : "مقفول"}`}
                </p>
                <p className="mt-0.5 text-[11px] font-bold text-[var(--dim)]">
                  {en
                    ? `Efficiency ${trial.result.efficiency}٪ · accuracy ${trial.result.accuracy}٪ · stability ${trial.result.stability}٪`
                    : `كفاءة ${trial.result.efficiency}٪ · دقة ${trial.result.accuracy}٪ · ثبات ${trial.result.stability}٪`}
                  {trial.prediction
                    ? (trial.prediction === trial.result.grade
                      ? (en ? " · prediction ✓" : " · التنبؤ ✓")
                      : (en ? " · prediction ✗" : " · التنبؤ ✗"))
                    : ""}
                </p>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
