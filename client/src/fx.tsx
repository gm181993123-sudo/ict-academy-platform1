import { useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent, type ReactNode } from "react";
import * as THREE from "three";

/* Reference-video backdrop: a living geometric network drawn on a 2D
   canvas — gold and mint nodes drifting slowly, tied by thin lines that
   fade with distance, over the deep-emerald base. This replaces the old
   Three.js fantasy scene on the entry screen (Mai: the platform's face
   must be the video's, robot page removed). Pure decoration; renders
   one static frame when the user prefers reduced motion. */
export function NetworkBg({ className = "" }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx2d = canvas.getContext("2d");
    if (!ctx2d) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0;
    let h = 0;
    let raf = 0;
    type Node = { x: number; y: number; vx: number; vy: number; gold: boolean };
    let nodes: Node[] = [];
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = rect.width;
      h = rect.height;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.max(36, Math.min(120, Math.round((w * h) / 19000)));
      nodes = Array.from({ length: count }, (_, i) => ({
        x: Math.random() * w,
        y: Math.random() * h,
        vx: (Math.random() - 0.5) * 0.22,
        vy: (Math.random() - 0.5) * 0.22,
        gold: i % 3 === 0,
      }));
      if (reduced) draw();
    };
    const draw = () => {
      ctx2d.clearRect(0, 0, w, h);
      const LINK = 155;
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        if (!a) continue;
        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j];
          if (!b) continue;
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < LINK * LINK) {
            const alpha = (1 - Math.sqrt(d2) / LINK) * 0.18;
            ctx2d.strokeStyle = `rgba(90,107,140,${alpha})`;
            ctx2d.lineWidth = 1;
            ctx2d.beginPath();
            ctx2d.moveTo(a.x, a.y);
            ctx2d.lineTo(b.x, b.y);
            ctx2d.stroke();
          }
        }
      }
      for (const n of nodes) {
        ctx2d.fillStyle = n.gold ? "rgba(154,107,0,0.8)" : "rgba(90,107,140,0.55)";
        ctx2d.beginPath();
        ctx2d.arc(n.x, n.y, n.gold ? 2.2 : 1.6, 0, Math.PI * 2);
        ctx2d.fill();
      }
    };
    const step = () => {
      for (const n of nodes) {
        n.x += n.vx;
        n.y += n.vy;
        if (n.x < 0 || n.x > w) n.vx *= -1;
        if (n.y < 0 || n.y > h) n.vy *= -1;
      }
      draw();
      raf = window.requestAnimationFrame(step);
    };
    resize();
    if (!reduced) raf = window.requestAnimationFrame(step);
    window.addEventListener("resize", resize);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return <canvas ref={ref} className={className} aria-hidden="true" />;
}

/* Entry-screen robot mascot (Mai, 2026-12-08: «رجع فى الواجهة شكل
   روبوت ال كان موجود فى الواجهة القديمة»): the friendly robot from
   the old interface returns to the entry hero — a drawn SVG figure in
   the platform's emerald/gold/mint palette, hovering gently (the .floaty
   class on its wrapper) with a soft periodic eye-blink. Pure
   decoration; the login flow beside it is untouched. */
export function RobotHero({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 240 286" className={className} role="img" aria-label="روبوت مدرّسك الذكي">
      <defs>
        <linearGradient id="rb-head" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#1c3d5c" />
          <stop offset="55%" stopColor="#0c1d40" />
          <stop offset="100%" stopColor="#070d1d" />
        </linearGradient>
        <linearGradient id="rb-body" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#16324f" />
          <stop offset="100%" stopColor="#0c1d40" />
        </linearGradient>
        <linearGradient id="rb-gold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fcd34d" />
          <stop offset="55%" stopColor="#f59e0b" />
          <stop offset="100%" stopColor="#b45309" />
        </linearGradient>
        <linearGradient id="rb-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#7dd3fc" />
          <stop offset="100%" stopColor="#2563eb" />
        </linearGradient>
      </defs>

      {/* hover shadow */}
      <ellipse cx="120" cy="274" rx="64" ry="9" fill="#000000" opacity="0.38" />
      <ellipse cx="120" cy="274" rx="38" ry="5" fill="#34d399" opacity="0.14" />

      {/* antenna */}
      <line x1="120" y1="36" x2="120" y2="16" stroke="#8fc3e8" strokeWidth="4" strokeLinecap="round" />
      <circle cx="120" cy="13" r="11" fill="#f59e0b" opacity="0.22" />
      <circle cx="120" cy="13" r="6.5" fill="url(#rb-gold)" stroke="#ffe1a1" strokeWidth="1" />

      {/* ears */}
      <rect x="42" y="72" width="13" height="36" rx="6.5" fill="url(#rb-gold)" />
      <rect x="185" y="72" width="13" height="36" rx="6.5" fill="url(#rb-gold)" />

      {/* head */}
      <rect x="54" y="34" width="132" height="100" rx="32" fill="url(#rb-head)" stroke="rgba(180,205,235,0.4)" strokeWidth="1.5" />
      {/* face screen */}
      <rect x="69" y="50" width="102" height="68" rx="24" fill="#0d2148" stroke="rgba(52,211,153,0.35)" strokeWidth="1" />
      {/* eyes (blink group) */}
      <g className="robot-eyes">
        <circle cx="97" cy="79" r="13" fill="#34d399" opacity="0.18" />
        <circle cx="143" cy="79" r="13" fill="#34d399" opacity="0.18" />
        <circle cx="97" cy="79" r="7" fill="#7dd3fc" />
        <circle cx="143" cy="79" r="7" fill="#7dd3fc" />
        <circle cx="99.5" cy="76.5" r="2.2" fill="#ffffff" />
        <circle cx="145.5" cy="76.5" r="2.2" fill="#ffffff" />
      </g>
      {/* smile */}
      <path d="M 104 98 Q 120 110 136 98" fill="none" stroke="#34d399" strokeWidth="3.5" strokeLinecap="round" />
      {/* cheeks */}
      <circle cx="80" cy="97" r="4" fill="#f59e0b" opacity="0.5" />
      <circle cx="160" cy="97" r="4" fill="#f59e0b" opacity="0.5" />

      {/* neck */}
      <rect x="107" y="134" width="26" height="10" rx="4" fill="#2f5d8a" />

      {/* arms: left resting; right extended POINTING toward the
          login/registration panel beside the robot (Mai's addition,
          2026-12-08) — the static pose is this -104° rotation about
          the shoulder; the .robot-point-arm CSS animation only adds
          a gentle repeated nudge, and two soft sparkles pulse at the
          fingertip. The arm stays inside the hero area and never
          overlaps the role cards or buttons. */}
      <g transform="rotate(16 66 152)">
        <rect x="57" y="150" width="17" height="54" rx="8.5" fill="url(#rb-body)" stroke="rgba(180,205,235,0.3)" strokeWidth="1" />
      </g>
      <circle cx="56" cy="206" r="9" fill="url(#rb-gold)" />
      <g className="robot-point-arm" transform="rotate(-104 174 152)">
        <rect x="166" y="150" width="17" height="46" rx="8.5" fill="url(#rb-body)" stroke="rgba(180,205,235,0.3)" strokeWidth="1" />
        {/* hand with an extended index finger — in this group's local
            space "down" becomes "toward the registration panel" once
            the group is rotated into the pointing pose */}
        <circle cx="174.5" cy="199" r="9.5" fill="url(#rb-gold)" stroke="#ffe1a1" strokeWidth="1" />
        <rect x="170.5" y="198" width="8" height="13" rx="4" fill="url(#rb-gold)" />
      </g>
      {/* fingertip sparkles (global coords beside the pointing hand) */}
      <g className="point-spark" stroke="#fcd34d" strokeWidth="2.2" strokeLinecap="round">
        <path d="M234 115 v10 M229 120 h10" />
      </g>
      <circle className="point-spark" cx="236" cy="148" r="2.2" fill="#fcd34d" />

      {/* body */}
      <rect x="72" y="144" width="96" height="76" rx="26" fill="url(#rb-body)" stroke="rgba(180,205,235,0.35)" strokeWidth="1.5" />
      {/* chest core */}
      <circle cx="120" cy="176" r="17" fill="#f59e0b" opacity="0.16" />
      <circle cx="120" cy="176" r="11" fill="url(#rb-gold)" stroke="#ffe1a1" strokeWidth="1" />
      <path d="M 114 176 h4 l2.5 -5 3.5 9 2.5 -4 h6" fill="none" stroke="#231a02" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" opacity="0.75" />
      {/* circuit traces */}
      <path d="M 86 200 h14 M 140 200 h14 M 92 158 h10 M 138 158 h10" stroke="#34d399" strokeWidth="2.4" strokeLinecap="round" opacity="0.55" />
      <circle cx="86" cy="200" r="2.6" fill="#34d399" opacity="0.8" />
      <circle cx="154" cy="200" r="2.6" fill="#34d399" opacity="0.8" />

      {/* Two real legs with feet (Mai, 2026-12-13 — «الريبوت ليه
          رجلين ويتحرك ويقف فالاخر ويشاور عند التسجيل»): no more
          hovering base. The legs swing in a walking stride while
          the robot travels toward the registration panel, then
          plant still while it stands at the end pointing at it
          (.robot-leg-l/.robot-leg-r, synced to the same 9s guide
          loop in theme.css). */}
      <g className="robot-leg robot-leg-l">
        <rect x="92" y="214" width="17" height="42" rx="8.5" fill="url(#rb-body)" stroke="rgba(180,205,235,0.35)" strokeWidth="1" />
        <rect x="86" y="252" width="32" height="13" rx="6.5" fill="url(#rb-gold)" stroke="#ffe1a1" strokeWidth="1" />
      </g>
      <g className="robot-leg robot-leg-r">
        <rect x="131" y="214" width="17" height="42" rx="8.5" fill="url(#rb-body)" stroke="rgba(180,205,235,0.35)" strokeWidth="1" />
        <rect x="122" y="252" width="32" height="13" rx="6.5" fill="url(#rb-gold)" stroke="#ffe1a1" strokeWidth="1" />
      </g>
    </svg>
  );
}

/* 3D tilt card: subtle depth tilt that follows the pointer (fine pointers
   only — touch devices keep the flat, stable layout). */
export function Tilt({ children, className = "", max = 6 }: { children: ReactNode; className?: string; max?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const onMove = (e: React.MouseEvent) => {
    const el = ref.current;
    if (!el || !window.matchMedia("(pointer: fine)").matches) return;
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - 0.5;
    const py = (e.clientY - r.top) / r.height - 0.5;
    el.style.transform = `perspective(900px) rotateY(${(-px * max).toFixed(2)}deg) rotateX(${(py * max).toFixed(2)}deg) translateZ(0)`;
  };
  const onLeave = () => { if (ref.current) ref.current.style.transform = ""; };
  return (
    <div ref={ref} onMouseMove={onMove} onMouseLeave={onLeave} className={`tilt-el ${className}`}>
      {children}
    </div>
  );
}

/* Animated 3D background (Mai's request, 2026-12-08 — enlarged the
   same evening to match her reference photos): real Three.js shapes
   tied to networks & programming — a LARGE connected node network
   with glowing gold nodes and golden linking lines spread across the
   whole screen, big wireframe geometric polyhedra and code cubes,
   connection rings (torus) and < /> code glyphs — in the photos'
   colors: light gilded gold #FCD34D / #F59E0B mesh, calm teal
   #2DD4BF and luminous mint #7dd3fc / #34d399 halos,
   over the deep-emerald base (#070d1d → #0c1d40 → #12294d in theme.css). The scene
   is deliberately BIG and present — much larger than the
   registration card — so the shapes behind ARE the platform's face,
   on the entry screen and inside the student, teacher and parent
   dashboards alike. One fixed canvas sits BEHIND every screen at
   z-index -3 (behind the orb/grid layers and all content), with
   pointer-events: none, so it can never cover a text, card or button.
   Motion is slow and calm (gentle floating + very slow rotation),
   the scene is low-poly with a capped pixel ratio for light
   performance, it pauses while the tab is hidden, and under
   prefers-reduced-motion it renders a single still frame. Pure
   decoration — no workflow, sequence or linking is touched. */
export function BgShapes3D() {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "low-power" });
    } catch {
      return;
    }
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setClearColor(0x000000, 0);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 100);
    camera.position.set(0, 0, 14);
    camera.lookAt(0, 0, 0);

    // Reference-photo decoration colors: dark-gold nodes, blue-gray
    // mesh lines, sky/indigo and turquoise accents (theme.css lifts
    // the same drawing with a filter on the dark backdrop).
    const GOLD = 0xb97e04;
    const GOLD_LT = 0xf5b301;
    const TEAL = 0x2a9d8f;
    const SKY = 0x4fc3f7;
    const SKY_LT = 0x5a6b8c;
    const palette = [GOLD, GOLD_LT, GOLD, TEAL, GOLD];

    const world = new THREE.Group();
    // The whole scene is scaled up so the network fills the screen
    // edge-to-edge and dwarfs the foreground cards (Mai's photos).
    world.scale.setScalar(1.35);
    scene.add(world);

    type Floater = { obj: THREE.Object3D; baseY: number; amp: number; speed: number; phase: number; spinX: number; spinY: number };
    const floaters: Floater[] = [];
    const track = (obj: THREE.Object3D, opts: Partial<{ amp: number; speed: number; spinX: number; spinY: number }> = {}) => {
      floaters.push({
        obj,
        baseY: obj.position.y,
        amp: opts.amp ?? 0.35,
        speed: opts.speed ?? 0.35,
        phase: Math.random() * Math.PI * 2,
        spinX: opts.spinX ?? 0,
        spinY: opts.spinY ?? 0,
      });
    };

    // — Connected network: a BIG glowing golden mesh — many nodes
    // spread wide across the whole screen, tied together by golden
    // lines that fade with distance, exactly like the photos' web —
    const netGroup = new THREE.Group();
    world.add(netGroup);
    {
      const nodePos: THREE.Vector3[] = [];
      const nodeGeo = new THREE.SphereGeometry(1, 14, 14);
      for (let i = 0; i < 34; i++) {
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        const r = 5.6 + Math.random() * 4.4;
        const p = new THREE.Vector3(
          r * Math.sin(phi) * Math.cos(theta),
          r * Math.cos(phi) * 0.72,
          r * Math.sin(phi) * Math.sin(theta) * 0.5 - 1.5,
        );
        nodePos.push(p);
        const color = palette[i % palette.length] ?? GOLD;
        const s = 0.07 + Math.random() * 0.08;
        const node = new THREE.Mesh(nodeGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1, depthWrite: false }));
        node.position.copy(p);
        node.scale.setScalar(s);
        netGroup.add(node);
        const halo = new THREE.Mesh(nodeGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.14, depthWrite: false }));
        halo.position.copy(p);
        halo.scale.setScalar(s * 2);
        netGroup.add(halo);
      }
      const linePts: number[] = [];
      for (let i = 0; i < nodePos.length; i++) {
        const a = nodePos[i];
        if (!a) continue;
        for (let j = i + 1; j < nodePos.length; j++) {
          const b = nodePos[j];
          if (!b) continue;
          if (a.distanceTo(b) < 5.8) linePts.push(a.x, a.y, a.z, b.x, b.y, b.z);
        }
      }
      const lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute("position", new THREE.Float32BufferAttribute(linePts, 3));
      netGroup.add(new THREE.LineSegments(lineGeo, new THREE.LineBasicMaterial({ color: 0x5a6b8c, transparent: true, opacity: 0.5, depthWrite: false })));
    }
    track(netGroup, { amp: 0.22, speed: 0.22, spinY: 0.045 });

    // — Large wireframe geometric polyhedra (the photos' golden
    // geometric solids floating at the sides of the hero) —
    const polySpots: [number, number, number, number][] = [
      [-8.2, 1.6, -3, 2.3], [8.6, -0.8, -3.5, 1.7], [5.2, 4.2, -4.5, 1.15],
    ];
    polySpots.forEach(([x, y, z, r], i) => {
      const color = i === 1 ? SKY_LT : GOLD_LT;
      const geo = new THREE.IcosahedronGeometry(r, 0);
      const g = new THREE.Group();
      const fill = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.06, depthWrite: false }));
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.55, depthWrite: false }));
      g.add(fill, edges);
      g.position.set(x, y, z);
      g.rotation.set(Math.random(), Math.random(), 0);
      world.add(g);
      track(g, { amp: 0.35, speed: 0.22 + i * 0.04, spinX: 0.07, spinY: 0.1 });
    });

    // — Floating wireframe code cubes around the edges —
    const cubeSpots: [number, number, number, number][] = [
      [-9.8, 3.4, -2.5, 1.7], [10, 3.8, -3, 1.4], [-10.6, -3.2, -2, 1.2],
      [10.5, -3.6, -2.5, 1.85], [7.2, 0.6, -4, 0.95], [-7.8, -0.9, -4, 1.05], [0.6, 5, -3.5, 0.9],
    ];
    cubeSpots.forEach(([x, y, z, s], i) => {
      const color = palette[(i + 1) % palette.length] ?? SKY;
      const g = new THREE.Group();
      const geo = new THREE.BoxGeometry(s, s, s);
      const fill = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.07, depthWrite: false }));
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.6, depthWrite: false }));
      g.add(fill, edges);
      g.position.set(x, y, z);
      g.rotation.set(Math.random(), Math.random(), 0);
      world.add(g);
      track(g, { amp: 0.4, speed: 0.28 + i * 0.03, spinX: 0.11, spinY: 0.15 });
    });

    // — Connection rings (thin torus circles) —
    const ringSpots: [number, number, number, number][] = [
      [-5.2, 4.3, -3, 1.5], [5.5, -4.4, -3, 1.7], [-2.5, -5.1, -4, 1.15], [12.2, 0.9, -4.5, 1.3], [-12.8, 0.5, -4.5, 1.3],
    ];
    ringSpots.forEach(([x, y, z, r], i) => {
      const color = palette[(i + 2) % palette.length] ?? SKY;
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(r, 0.015, 8, 64),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, depthWrite: false }),
      );
      ring.position.set(x, y, z);
      ring.rotation.set(Math.random() * 1.2, Math.random() * 1.2, 0);
      world.add(ring);
      track(ring, { amp: 0.3, speed: 0.24 + i * 0.04, spinX: 0.09, spinY: 0.12 });
    });

    // — Floating code glyphs: </>  { }  ( )  01  < >  # —
    const glyphSprite = (text: string, color: string) => {
      const c = document.createElement("canvas");
      c.width = 256;
      c.height = 128;
      const g = c.getContext("2d");
      if (g) {
        g.font = "700 60px 'IBM Plex Mono', monospace";
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.shadowColor = color;
        g.shadowBlur = 16;
        g.fillStyle = color;
        g.fillText(text, 128, 66);
      }
      const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, opacity: 0.7, depthWrite: false }));
      spr.scale.set(2.7, 1.35, 1);
      return spr;
    };
    const glyphs: [string, string, number, number, number][] = [
      ["</>", "#b97e04", -8.4, -4.1, -2], ["{ }", "#3a3f9e", 8.2, 4.9, -2.5],
      ["( )", "#b97e04", 11.8, -1.6, -3], ["01", "#2a7f76", -12, 2, -3],
      ["< >", "#5a6b8c", -3.8, 5.2, -4], ["#", "#b97e04", 3.6, -5.4, -3.5],
      ["AI", "#2a7f76", -12.4, -2.2, -3.5], ["010", "#b97e04", 12.6, 3.4, -3.5],
    ];
    glyphs.forEach(([text, color, x, y, z], i) => {
      const spr = glyphSprite(text, color);
      spr.position.set(x, y, z);
      world.add(spr);
      track(spr, { amp: 0.32, speed: 0.26 + i * 0.035 });
    });

    const resize = () => {
      const w = window.innerWidth || 1;
      const h = window.innerHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      if (reduced) renderer.render(scene, camera);
    };
    resize();
    window.addEventListener("resize", resize);

    let raf = 0;
    let running = false;
    let lastNow = performance.now();
    let elapsed = 0;
    const loop = () => {
      raf = window.requestAnimationFrame(loop);
      const now = performance.now();
      const dt = Math.min((now - lastNow) / 1000, 0.05);
      lastNow = now;
      elapsed += dt;
      const t = elapsed;
      world.rotation.y = Math.sin(t * 0.05) * 0.16;
      world.position.y = Math.sin(t * 0.16) * 0.22;
      for (const f of floaters) {
        f.obj.position.y = f.baseY + Math.sin(t * f.speed + f.phase) * f.amp;
        if (f.spinX) f.obj.rotation.x += f.spinX * dt;
        if (f.spinY) f.obj.rotation.y += f.spinY * dt;
      }
      renderer.render(scene, camera);
    };
    const start = () => {
      if (running || reduced) return;
      running = true;
      lastNow = performance.now();
      raf = window.requestAnimationFrame(loop);
    };
    const stop = () => {
      running = false;
      window.cancelAnimationFrame(raf);
    };
    const onVis = () => {
      if (document.hidden) stop();
      else start();
    };
    document.addEventListener("visibilitychange", onVis);
    if (reduced) renderer.render(scene, camera);
    else start();

    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("resize", resize);
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) o.geometry.dispose();
        const mat = (o as { material?: THREE.Material | THREE.Material[] }).material;
        if (Array.isArray(mat)) {
          mat.forEach((m) => {
            (m as THREE.SpriteMaterial).map?.dispose();
            m.dispose();
          });
        } else if (mat) {
          (mat as THREE.SpriteMaterial).map?.dispose();
          mat.dispose();
        }
      });
      renderer.dispose();
    };
  }, []);

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      className="bg3d-canvas pointer-events-none fixed inset-0 h-full w-full"
      style={{ zIndex: -1 }}
    />
  );
}

/* ————————————————————————————————————————————————————————————————
   Digit boxes (Mai's photo, 2026-12-08): every code typed on the
   platform — the 6-digit email verification code and the 4-digit
   student / teacher / parent codes — is entered into separate
   rounded boxes, one digit per box, exactly like her reference
   photo: uniform glass boxes, the active/waiting box framed by a
   glowing pulsing gold ring, typing advancing automatically to the
   next box, Backspace stepping back, and paste/autofill spreading
   across the boxes. The boxes only ever display what the USER
   types — the platform never writes a verification code into them
   (codes travel by Gmail/Telegram only). Digit cleaning mirrors
   the entry screen's rule: Arabic/Persian keyboard digits convert
   to Latin digits and non-digits are dropped. */
const DB_AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const DB_FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
function cleanDigits(raw: string): string {
  return raw
    .replace(/[٠-٩]/g, (d) => String(DB_AR_DIGITS.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String(DB_FA_DIGITS.indexOf(d)))
    .replace(/\D/g, "");
}

export function DigitBoxes({ value, onChange, length, id, ariaLabel, autoFocus = false, onEnter, className = "" }: {
  value: string;
  onChange: (v: string) => void;
  length: number;
  id?: string;
  ariaLabel: string;
  autoFocus?: boolean;
  onEnter?: () => void;
  className?: string;
}) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const focusBox = (i: number) => {
    const el = refs.current[Math.max(0, Math.min(length - 1, i))];
    if (el) {
      el.focus();
      el.select();
    }
  };
  useEffect(() => {
    if (!autoFocus) return;
    const t = window.setTimeout(() => focusBox(Math.min(value.length, length - 1)), 80);
    return () => window.clearTimeout(t);
    // Mount-only: focus the first waiting box when the step appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Write digits starting at box `from`; returns the next free index.
  const setAt = (from: number, digits: string): number => {
    const chars = value.split("");
    while (chars.length < length) chars.push("");
    let i = from;
    for (const d of digits) {
      if (i >= length) break;
      chars[i] = d;
      i++;
    }
    onChange(chars.join("").slice(0, length));
    return i;
  };
  const handleChange = (i: number, raw: string) => {
    const digits = cleanDigits(raw);
    const current = value.charAt(i);
    if (digits.length === 0) {
      const chars = value.split("");
      chars[i] = "";
      onChange(chars.join(""));
      return;
    }
    if (digits.length === 1) {
      setAt(i, digits);
      focusBox(i + 1);
      return;
    }
    if (current && digits.length === 2 && digits.charAt(0) === current) {
      // Typed over an existing digit: the new (last) digit replaces it.
      setAt(i, digits.charAt(1));
      focusBox(i + 1);
      return;
    }
    // Paste / one-time-code autofill: spread the digits from this box.
    const next = setAt(i, digits);
    focusBox(Math.min(next, length - 1));
  };
  const handleKeyDown = (i: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      onEnter?.();
      return;
    }
    if (e.key === "Backspace") {
      e.preventDefault();
      const chars = value.split("");
      if (chars[i]) {
        chars[i] = "";
        onChange(chars.join(""));
      } else if (i > 0) {
        chars[i - 1] = "";
        onChange(chars.join(""));
        focusBox(i - 1);
      }
      return;
    }
    if (e.key === "ArrowLeft") { e.preventDefault(); focusBox(i - 1); }
    if (e.key === "ArrowRight") { e.preventDefault(); focusBox(i + 1); }
  };
  const handlePaste = (i: number, e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const digits = cleanDigits(e.clipboardData.getData("text"));
    if (!digits) return;
    const next = setAt(i, digits);
    focusBox(Math.min(next, length - 1));
  };
  return (
    <div dir="ltr" role="group" aria-label={ariaLabel} className={`flex flex-wrap items-center justify-center gap-2 sm:gap-2.5 ${className}`}>
      {Array.from({ length }, (_, i) => {
        const ch = value.charAt(i);
        const isNext = i === value.length && value.length < length;
        return (
          <span key={i} className={`digit-wrap ${isNext ? "digit-next" : ""}`} style={{ animationDelay: `${i * 90}ms` }}>
            <input
              ref={(el) => { refs.current[i] = el; }}
              id={i === 0 ? id : undefined}
              type="text"
              inputMode="numeric"
              autoComplete={i === 0 ? "one-time-code" : "off"}
              aria-label={`${ariaLabel} — الخانة ${i + 1} من ${length}`}
              className={`digit-box ${ch ? "digit-filled" : ""}`}
              value={ch}
              onChange={(e) => handleChange(i, e.target.value)}
              onKeyDown={(e) => handleKeyDown(i, e)}
              onPaste={(e) => handlePaste(i, e)}
              onFocus={(e) => e.target.select()}
            />
          </span>
        );
      })}
    </div>
  );
}

/* ————————————————————————————————————————————————————————————————
   Live code window (Mai, 2026-12-08): the entry hero's code-editor
   card types real curriculum code BY ITSELF — HTML, then
   JavaScript, then number systems, then CSS — character by
   character with a blinking gold caret, syntax colors per segment,
   a pause on the finished snippet, then the next file. Pure
   decoration (aria-hidden); under prefers-reduced-motion it shows
   the first snippet complete and still. */
type CodeSeg = { t: string; c: string };
type Snippet = { file: string; lang: string; lines: CodeSeg[][] };
const LIVE_SNIPPETS: Snippet[] = [
  {
    file: "lesson.html",
    lang: "HTML",
    lines: [
      [{ t: "<h1>", c: "text-sky-300" }, { t: "أهلاً بك في معمل الكود", c: "text-[#eef4fc]" }, { t: "</h1>", c: "text-sky-300" }],
      [{ t: "<p>", c: "text-sky-300" }, { t: "البرمجة لغة المستقبل", c: "text-[#eef4fc]" }, { t: "</p>", c: "text-sky-300" }],
    ],
  },
  {
    file: "app.js",
    lang: "JavaScript",
    lines: [
      [{ t: "for", c: "text-violet-300" }, { t: " (let u = 1; u <= 13; u++) {", c: "text-[#eef4fc]" }],
      [{ t: "  study(u); ", c: "text-[#eef4fc]" }, { t: "// درس جديد", c: "text-teal-300" }],
      [{ t: "}", c: "text-[#eef4fc]" }],
    ],
  },
  {
    file: "numbers.txt",
    lang: "أنظمة الأعداد",
    lines: [
      [{ t: "(1011)₂", c: "text-amber-300" }, { t: " = ", c: "text-[#eef4fc]" }, { t: "11₁₀", c: "text-teal-300" }],
      [{ t: "255₁₀", c: "text-amber-300" }, { t: " = ", c: "text-[#eef4fc]" }, { t: "FF₁₆", c: "text-teal-300" }],
      [{ t: "// التحويل بين الأنظمة", c: "text-sky-300" }],
    ],
  },
  {
    file: "style.css",
    lang: "CSS",
    lines: [
      [{ t: "body", c: "text-amber-300" }, { t: " {", c: "text-[#eef4fc]" }],
      [{ t: "  color", c: "text-sky-300" }, { t: ": ", c: "text-[#eef4fc]" }, { t: "#FFD831", c: "text-teal-300" }, { t: ";", c: "text-[#eef4fc]" }],
      [{ t: "}", c: "text-[#eef4fc]" }],
    ],
  },
];

export function LiveCodeWindow({ className = "" }: { className?: string }) {
  const [reduced] = useState(() => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [snip, setSnip] = useState(0);
  const [count, setCount] = useState(0);
  const snippet = LIVE_SNIPPETS[snip] ?? LIVE_SNIPPETS[0];
  const total = snippet ? snippet.lines.reduce((a, l) => a + l.reduce((b, s) => b + s.t.length, 0), 0) : 0;
  useEffect(() => {
    if (!snippet) return;
    if (reduced) {
      setCount(total);
      return;
    }
    let t: number;
    if (count < total) {
      t = window.setTimeout(() => setCount((c) => c + 1), 36);
    } else {
      t = window.setTimeout(() => {
        setSnip((s) => (s + 1) % LIVE_SNIPPETS.length);
        setCount(0);
      }, 2200);
    }
    return () => window.clearTimeout(t);
  }, [count, snip, total, reduced, snippet]);
  if (!snippet) return null;
  let remaining = count;
  const lineData = snippet.lines.map((line) => {
    const lineLen = line.reduce((a, s) => a + s.t.length, 0);
    const take = Math.max(0, Math.min(lineLen, remaining));
    remaining -= take;
    let left = take;
    const segs = line
      .map((s) => {
        const t = s.t.slice(0, Math.max(0, left));
        left -= t.length;
        return { c: s.c, t };
      })
      .filter((s) => s.t.length > 0);
    return { segs, take, lineLen };
  });
  let caretLine = lineData.findIndex((l) => l.take < l.lineLen);
  if (caretLine === -1) caretLine = lineData.length - 1;
  return (
    <div aria-hidden className={`panel-v w-full rounded-2xl p-3.5 ${className}`}>
      <div className="mb-2.5 flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 rounded-full bg-[#f87171]" />
        <span className="h-2.5 w-2.5 rounded-full bg-[#f59e0b]" />
        <span className="h-2.5 w-2.5 rounded-full bg-[#10b981]" />
        <span className="font-mono-num ms-2 text-[11px] font-bold text-[var(--dim)]" dir="ltr">{snippet.file}</span>
        <span className="ms-auto rounded-full border border-[rgba(245,158,11,0.4)] px-2 py-0.5 text-[10px] font-extrabold text-[var(--gold)]">{snippet.lang}</span>
      </div>
      <div className="font-mono-num space-y-1.5 text-left text-[11px] leading-relaxed" dir="ltr">
        {lineData.map((l, li) => (
          <p key={li} className="min-h-[1.1rem] whitespace-pre">
            {l.segs.map((s, si) => (
              <span key={si} className={s.c}>{s.t}</span>
            ))}
            {li === caretLine && <span className="code-caret" />}
          </p>
        ))}
      </div>
    </div>
  );
}

/* ————————————————————————————————————————————————————————————————
   Binary rain + floating code glyphs (Mai, 2026-12-08): faint
   columns of 0s and 1s falling slowly at the entry backdrop's
   edges, and code symbols (</>, { }, 01, #…) drifting gently over
   it — the project's own theme (networks & programming) woven into
   the background. Pure decoration behind all content
   (pointer-events none, aria-hidden), calm speeds, and still under
   prefers-reduced-motion (CSS). */
function binString(seed: number, n: number): string {
  let s = "";
  let x = seed * 7919 + 13;
  for (let i = 0; i < n; i++) {
    x = (x * 1103515245 + 12345) % 2147483648;
    s += (x >> 16) % 2 === 0 ? "0" : "1";
  }
  return s;
}
const BIN_COLS: { left: string; cls: string; dur: number; delay: number; opacity: number; seed: number }[] = [
  { left: "1.5%", cls: "bin-gold", dur: 46, delay: -12, opacity: 0.5, seed: 11 },
  { left: "7%", cls: "bin-teal", dur: 58, delay: -30, opacity: 0.38, seed: 23 },
  { left: "13%", cls: "bin-sky", dur: 52, delay: -6, opacity: 0.3, seed: 37 },
  { left: "86%", cls: "bin-teal", dur: 55, delay: -22, opacity: 0.38, seed: 41 },
  { left: "92%", cls: "bin-gold", dur: 48, delay: -18, opacity: 0.5, seed: 53 },
  { left: "97.5%", cls: "bin-sky", dur: 62, delay: -40, opacity: 0.3, seed: 67 },
];
export function BinaryRain() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 overflow-hidden"
      style={{
        maskImage: "linear-gradient(180deg, transparent, black 10%, black 90%, transparent)",
        WebkitMaskImage: "linear-gradient(180deg, transparent, black 10%, black 90%, transparent)",
      }}
    >
      {BIN_COLS.map((c) => {
        const s = binString(c.seed, 130);
        return (
          <div
            key={c.left}
            className={`binary-col ${c.cls}`}
            style={{ left: c.left, animationDuration: `${c.dur}s`, animationDelay: `${c.delay}s`, opacity: c.opacity }}
          >
            <div>{s}</div>
            <div>{s}</div>
          </div>
        );
      })}
    </div>
  );
}

const FLOAT_GLYPHS: { ch: string; left: string; top: string; size: number; color: string; dur: number; delay: number }[] = [
  { ch: "</>", left: "4%", top: "9%", size: 26, color: "#fcd34d", dur: 7.5, delay: 0 },
  { ch: "{ }", left: "90%", top: "7%", size: 24, color: "#7dd3fc", dur: 8.5, delay: 0.8 },
  { ch: "01", left: "12%", top: "64%", size: 20, color: "#34d399", dur: 6.8, delay: 0.4 },
  { ch: "0101", left: "84%", top: "58%", size: 18, color: "#fcd34d", dur: 9.2, delay: 1.2 },
  { ch: ";", left: "46%", top: "4%", size: 22, color: "#7dd3fc", dur: 7.2, delay: 0.2 },
  { ch: "#", left: "58%", top: "88%", size: 20, color: "#fbbf24", dur: 8.1, delay: 1.6 },
  { ch: "<div>", left: "26%", top: "90%", size: 17, color: "#7dd3fc", dur: 9.6, delay: 0.6 },
  { ch: "==", left: "70%", top: "12%", size: 20, color: "#34d399", dur: 7.8, delay: 1 },
];
export function FloatingGlyphs() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {FLOAT_GLYPHS.map((g) => (
        <span
          key={g.ch + g.left}
          className="floaty-slow font-mono-num absolute font-bold"
          style={{
            left: g.left,
            top: g.top,
            fontSize: g.size,
            color: g.color,
            opacity: 0.5,
            textShadow: `0 0 14px ${g.color}`,
            animationDuration: `${g.dur}s`,
            animationDelay: `${g.delay}s`,
          }}
        >
          {g.ch}
        </span>
      ))}
    </div>
  );
}

/* ————————————————————————————————————————————————————————————————
   Confetti celebration (Mai, 2026-12-08): a one-shot burst of gold /
   sky / teal pieces raining over the screen the moment a login
   succeeds; App removes the layer after ~3.4s. Deterministic
   pseudo-random layout (seeded by piece index) so it renders the
   same on every mount. Pointer-events none; hidden entirely under
   prefers-reduced-motion (CSS). */
export function CelebrationConfetti() {
  const colors = ["#f59e0b", "#fcd34d", "#34d399", "#34d399", "#10b981", "#ffffff"];
  const pieces = Array.from({ length: 44 }, (_, i) => {
    const r = (n: number) => {
      const x = Math.sin(i * 127.1 + n * 311.7) * 43758.5453;
      return x - Math.floor(x);
    };
    return {
      left: r(1) * 100,
      delay: r(2) * 0.7,
      dur: 2.4 + r(3) * 1.3,
      spinDur: 0.8 + r(4) * 0.7,
      size: 6 + Math.round(r(5) * 6),
      color: colors[i % colors.length] ?? "#f59e0b",
      round: i % 3 === 0,
    };
  });
  return (
    <div aria-hidden className="confetti-layer">
      {pieces.map((p, i) => (
        <span
          key={i}
          className="confetti-piece"
          style={{ left: `${p.left}%`, animationDelay: `${p.delay}s`, animationDuration: `${p.dur}s` }}
        >
          <span
            className="confetti-spin"
            style={{
              width: p.size,
              height: p.round ? p.size : Math.max(3, Math.round(p.size * 0.55)),
              background: p.color,
              borderRadius: p.round ? "50%" : "2px",
              animationDuration: `${p.spinDur}s`,
            }}
          />
        </span>
      ))}
    </div>
  );
}
