import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import type { Bootstrap, Lang, Unit } from "./shared";
import {
accessibleLesson, bindingFor, lessonAccessible,
type LabNode, type LabShape,
} from "./lessonLab";

/* The lesson-bound interactive 3D lab (Mai, 2026-12-11).
   It no longer opens three fixed models for every lesson: the model,
   the highlighted node and the explanations all come from the
   student's actual current lesson/part (see lessonLab.ts), reached
   lessons can be reviewed from the picker, and lessons not reached
   yet are disabled there under the strict mastery lock. The scene is
   a premium emerald/gold Three.js stage — physical clearcoat materials,
   room-environment reflections, key/fill/rim lighting with soft
   shadows, glowing connection tubes with travelling pulses, glass
   labels and smooth inertial drag rotation. Clicking a component
   (or its chip below) shows its book explanation; the number-systems
   lesson keeps its clickable bit cubes. */

type Lab3DProps = {
  data: Bootstrap;
  unit: Unit;
  lessonIdx?: number; // 0-based part inside the unit
  lang?: Lang;
  showLessonPicker?: boolean;
  compact?: boolean;
};

const EMERALD = 0x0d3b2a;
const GOLD = 0xd9a441;

function labelSprite(text: string, focus: boolean): THREE.Sprite {
  const c = document.createElement("canvas");
  c.width = 760;
  c.height = 205;
  const g = c.getContext("2d");
  if (g) {
    const r = 58;
    g.beginPath();
    g.roundRect(10, 20, 740, 165, r);
    g.fillStyle = focus ? "rgba(58,38,4,0.92)" : "rgba(4,14,34,0.88)";
    g.fill();
    g.lineWidth = focus ? 7 : 4;
    g.strokeStyle = focus ? "rgba(245,197,66,0.98)" : "rgba(125,220,185,0.55)";
    g.stroke();
    let size = 70;
    g.textAlign = "center";
    g.textBaseline = "middle";
    do {
      g.font = `800 ${size}px 'Tajawal','Cairo',sans-serif`;
      size -= 4;
    } while (g.measureText(text).width > 680 && size > 34);
    g.shadowColor = "rgba(0,0,0,0.75)";
    g.shadowBlur = 8;
    g.fillStyle = focus ? "#ffe9a8" : "#faf5e9";
    g.fillText(text, 380, 105);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const spr = new THREE.Sprite(new THREE.SpriteMaterial({
    map: tex, transparent: true, depthWrite: false,
  }));
  const w = Math.min(2.3, Math.max(1.72, text.length * 0.145));
  spr.scale.set(w, w * (205 / 760), 1);
  spr.renderOrder = 20;
  return spr;
}

function softDotTexture(): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = c.getContext("2d");
  if (g) {
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.35, "rgba(255,233,168,0.75)");
    grad.addColorStop(1, "rgba(255,233,168,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function Lab3D({
  data, unit, lessonIdx = 0, lang, showLessonPicker = true, compact = false,
}: Lab3DProps) {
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
  // Follow the lesson the student is actually in: when the explanation
  // advances to a new part/unit, the lab moves with it on its own.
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
  const isCurrent = Boolean(accessible
    && accessible.unit.id === safeUnit.id
    && accessible.lessonIdx === safeLessonIdx
    && !accessible.nextLessonLocked);
  const isFinishedLesson = Boolean(accessible?.nextLessonLocked && !accessible.locked
    && accessible.unit.id === safeUnit.id
    && accessible.lessonIdx === safeLessonIdx);

  const [selectedKey, setSelectedKey] = useState(focusNode.key);
  useEffect(() => {
    setSelectedKey(focusNode.key);
  }, [safeUnit.id, safeLessonIdx, focusNode.key]);
  const selected = model.nodes.find((x) => x.key === selectedKey) ?? focusNode;

  const [bits, setBits] = useState<number[]>([0, 0, 0, 0, 1, 1, 0, 1]);
  const bitValue = bits.reduce((a, b, i) => a + b * 2 ** (7 - i), 0);
  const [zoom, setZoom] = useState(1);
  const [webglError, setWebglError] = useState(false);

  const mountRef = useRef<HTMLDivElement>(null);
  const selectedRef = useRef(selectedKey);
  selectedRef.current = selectedKey;
  const focusRef = useRef(focusNode.key);
  focusRef.current = focusNode.key;
  const bitsRef = useRef(bits);
  bitsRef.current = bits;
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const viewApiRef = useRef<{ reset: () => void }>({ reset: () => {} });
  const selectNodeRef = useRef<(key: string) => void>(() => {});
  selectNodeRef.current = setSelectedKey;
  const toggleBitRef = useRef<(i: number) => void>(() => {});
  toggleBitRef.current = (i) => setBits((b) => b.map((v, j) => (j === i ? (v === 1 ? 0 : 1) : v)));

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
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.14;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x071c14, 17, 32);
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    if ("environmentIntensity" in scene) {
      (scene as unknown as { environmentIntensity: number }).environmentIntensity = 0.5;
    }

    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 80);
    camera.position.set(0, 3.4, 10.6);
    camera.lookAt(0, 0.5, 0);

    scene.add(new THREE.HemisphereLight(0xc8ecd8, 0x0a2018, 0.85));
    const key = new THREE.DirectionalLight(0xffe3a3, 2.5);
    key.position.set(6, 10, 7);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -9;
    key.shadow.camera.right = 9;
    key.shadow.camera.top = 9;
    key.shadow.camera.bottom = -9;
    key.shadow.bias = -0.0004;
    scene.add(key);
    const rim = new THREE.PointLight(0x2dd4bf, 42, 30, 1.8);
    rim.position.set(-8, 4.5, -5);
    scene.add(rim);
    const glow = new THREE.PointLight(0xf5c542, 30, 26, 1.9);
    glow.position.set(0, 5.5, 4.5);
    scene.add(glow);

    const root = new THREE.Group();
    scene.add(root);

    const physical = (color: number, opts: Partial<THREE.MeshPhysicalMaterialParameters> = {}) =>
      new THREE.MeshPhysicalMaterial({
        color, roughness: 0.27, metalness: 0.38,
        clearcoat: 0.72, clearcoatRoughness: 0.24,
        emissive: new THREE.Color(color).multiplyScalar(0.1),
        ...opts,
      });
    const goldMat = physical(GOLD, { roughness: 0.2, metalness: 0.82, emissive: new THREE.Color(0x6b4a00) });
    const emeraldMat = physical(EMERALD, { roughness: 0.34, metalness: 0.5 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x9fe8c8, roughness: 0.08, metalness: 0.05,
      transparent: true, opacity: 0.5, clearcoat: 1, clearcoatRoughness: 0.08,
      emissive: new THREE.Color(0x12403a),
    });
    const screenMat = new THREE.MeshPhysicalMaterial({
      color: 0x0b3a2a, roughness: 0.12, metalness: 0.2, clearcoat: 1,
      emissive: new THREE.Color(0x1d9e7a), emissiveIntensity: 0.85,
    });

    const addMesh = (
      parent: THREE.Object3D,
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      x = 0, y = 0, z = 0,
      rx = 0, ry = 0, rz = 0,
    ): THREE.Mesh => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      mesh.rotation.set(rx, ry, rz);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };
    const rbox = (w: number, h: number, d: number, r = 0.07) =>
      new RoundedBoxGeometry(w, h, d, 4, Math.min(r, Math.min(w, h, d) / 2.2));

    const bitMeshes: THREE.Mesh[] = [];

    const buildShape = (node: LabNode): THREE.Group => {
      const g = new THREE.Group();
      const main = physical(node.color);
      const dark = physical(new THREE.Color(node.color).multiplyScalar(0.45).getHex(), { roughness: 0.38 });
      const shape: LabShape = node.shape;
      switch (shape) {
        case "data":
          [[-0.34, -0.28, 0], [0.3, -0.28, 0.12], [0, 0.22, -0.05], [-0.05, 0.68, 0.1]].forEach(([x, y, z], i) => {
            addMesh(g, rbox(0.62, 0.62, 0.62, 0.1), i === 3 ? goldMat : main, x, y, z, 0.12 * i, 0.35 * i, 0);
          });
          break;
        case "media":
        case "screen":
        case "web": {
          addMesh(g, rbox(1.45, 0.98, 0.13, 0.08), emeraldMat, 0, 0.18, 0);
          addMesh(g, new THREE.PlaneGeometry(1.28, 0.82), screenMat, 0, 0.18, 0.075);
          if (shape === "media") {
            addMesh(g, new THREE.ConeGeometry(0.3, 0.52, 3), goldMat, 0.04, 0.18, 0.14, 0, 0, -Math.PI / 2);
          } else if (shape === "web") {
            const globe = addMesh(g, new THREE.SphereGeometry(0.34, 24, 16),
              new THREE.MeshBasicMaterial({ color: 0x9fe8c8, wireframe: true, transparent: true, opacity: 0.9 }), 0, 0.18, 0.16);
            globe.castShadow = false;
          } else {
            addMesh(g, rbox(0.72, 0.1, 0.06, 0.03), goldMat, 0, 0.34, 0.11);
            addMesh(g, rbox(0.5, 0.08, 0.06, 0.03), physical(0xffffff), -0.1, 0.08, 0.11);
          }
          addMesh(g, new THREE.CylinderGeometry(0.07, 0.07, 0.42, 16), dark, 0, -0.48, 0);
          addMesh(g, rbox(0.72, 0.09, 0.42, 0.04), emeraldMat, 0, -0.72, 0.05);
          break;
        }
        case "process": {
          addMesh(g, new THREE.TorusGeometry(0.52, 0.17, 18, 42), main, 0, 0.05, 0);
          for (let i = 0; i < 8; i++) {
            const a = (i / 8) * Math.PI * 2;
            addMesh(g, rbox(0.24, 0.34, 0.3, 0.05), dark, Math.cos(a) * 0.68, 0.05 + Math.sin(a) * 0.68, 0, 0, 0, a + Math.PI / 2);
          }
          addMesh(g, new THREE.SphereGeometry(0.3, 28, 20), goldMat, 0, 0.05, 0.08);
          break;
        }
        case "shield":
        case "check": {
          const s = new THREE.Shape();
          s.moveTo(0, 0.82);
          s.quadraticCurveTo(0.58, 0.68, 0.66, 0.55);
          s.quadraticCurveTo(0.66, -0.25, 0, -0.88);
          s.quadraticCurveTo(-0.66, -0.25, -0.66, 0.55);
          s.quadraticCurveTo(-0.58, 0.68, 0, 0.82);
          const geo = new THREE.ExtrudeGeometry(s, {
            depth: 0.22, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 3,
          });
          addMesh(g, geo, main, 0, 0.05, -0.11);
          const pts = [new THREE.Vector3(-0.34, 0.02, 0.2), new THREE.Vector3(-0.1, -0.24, 0.2), new THREE.Vector3(0.42, 0.42, 0.2)];
          addMesh(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, 0.075, 10), goldMat);
          break;
        }
        case "person":
          addMesh(g, new THREE.SphereGeometry(0.36, 30, 22), physical(0xf2c49b, { roughness: 0.55, metalness: 0.02 }), 0, 0.58, 0);
          addMesh(g, new THREE.CapsuleGeometry(0.38, 0.55, 8, 20), main, 0, -0.18, 0);
          addMesh(g, new THREE.TorusGeometry(0.46, 0.055, 12, 36), goldMat, 0, 0.22, 0, Math.PI / 2.4, 0, 0);
          break;
        case "document":
          addMesh(g, rbox(0.92, 1.22, 0.13, 0.07), physical(0xf7f3e8, { roughness: 0.42, metalness: 0.05 }), 0, 0.05, 0, 0, -0.12, 0);
          [0.36, 0.12, -0.12, -0.36].forEach((y, i) => {
            addMesh(g, rbox(i === 0 ? 0.52 : 0.66, 0.075, 0.05, 0.03), i === 0 ? goldMat : main, i === 0 ? -0.08 : 0, y, 0.09, 0, -0.12, 0);
          });
          break;
        case "lock":
          addMesh(g, rbox(0.98, 0.82, 0.4, 0.14), main, 0, -0.18, 0);
          addMesh(g, new THREE.TorusGeometry(0.36, 0.095, 14, 36, Math.PI), goldMat, 0, 0.24, 0);
          addMesh(g, new THREE.CylinderGeometry(0.13, 0.13, 0.1, 24), emeraldMat, 0, -0.08, 0.23, Math.PI / 2);
          addMesh(g, rbox(0.11, 0.3, 0.08, 0.04), emeraldMat, 0, -0.34, 0.23);
          break;
        case "city":
          ([[-0.55, 0.75, 0], [0, 1.25, -0.12], [0.55, 0.95, 0.08]] as const).forEach(([x, h, z], i) => {
            addMesh(g, rbox(0.48, h, 0.48, 0.05), i === 1 ? main : dark, x, h / 2 - 0.62, z);
            for (let r = 0; r < Math.floor(h / 0.28); r++) {
              addMesh(g, new THREE.PlaneGeometry(0.09, 0.12),
                new THREE.MeshBasicMaterial({ color: r % 2 ? 0xffe9a8 : 0x9fe8c8 }),
                x - 0.12 + (r % 2) * 0.24, -0.42 + r * 0.28, z + 0.25);
            }
          });
          addMesh(g, new THREE.SphereGeometry(0.17, 22, 16), goldMat, 0, 0.86, -0.12);
          break;
        case "phone":
          addMesh(g, rbox(0.68, 1.24, 0.14, 0.12), emeraldMat, 0, 0.02, 0, 0, -0.14, 0);
          addMesh(g, new THREE.PlaneGeometry(0.55, 1.05), screenMat, 0, 0.02, 0.08).rotation.y = -0.14;
          addMesh(g, new THREE.SphereGeometry(0.11, 20, 14), goldMat, 0, 0.28, 0.13);
          addMesh(g, rbox(0.36, 0.07, 0.04, 0.03), physical(0xffffff), 0, -0.12, 0.12, 0, -0.14, 0);
          break;
        case "channel":
        case "loop": {
          addMesh(g, new THREE.TorusGeometry(0.58, 0.13, 16, 48, Math.PI * 1.55), main, 0, 0.05, 0, 0, 0, 0.5);
          addMesh(g, new THREE.ConeGeometry(0.24, 0.48, 22), goldMat, 0.58, 0.42, 0, 0, 0, -0.85);
          addMesh(g, new THREE.SphereGeometry(0.2, 24, 18), glassMat, -0.48, -0.38, 0.08);
          break;
        }
        case "wave": {
          const pts: THREE.Vector3[] = [];
          for (let i = 0; i <= 48; i++) {
            const x = -0.95 + (i / 48) * 1.9;
            pts.push(new THREE.Vector3(x, Math.sin(i / 48 * Math.PI * 4) * 0.42, 0));
          }
          addMesh(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 90, 0.065, 10), main);
          addMesh(g, new THREE.CylinderGeometry(0.025, 0.025, 2.05, 10), goldMat, 0, 0, -0.05, 0, 0, Math.PI / 2);
          break;
        }
        case "bits": {
          for (let i = 0; i < 8; i++) {
            const col = i % 4;
            const row = Math.floor(i / 4);
            const cube = addMesh(
              g, rbox(0.34, 0.34, 0.34, 0.07),
              physical(0x24473a, { roughness: 0.3 }),
              (col - 1.5) * 0.43, 0.34 - row * 0.52, row * 0.08,
              0.18, 0.35, 0,
            );
            cube.userData.bitIndex = i;
            bitMeshes[i] = cube;
          }
          addMesh(g, rbox(1.85, 0.12, 0.62, 0.05), emeraldMat, 0, -0.48, 0.02);
          break;
        }
        case "byte":
          for (let i = 0; i < 8; i++) {
            const a = (i / 8) * Math.PI * 2;
            addMesh(g, rbox(0.3, 0.3, 0.3, 0.06), i % 2 ? goldMat : main,
              Math.cos(a) * 0.55, Math.sin(a) * 0.55 + 0.05, 0, 0.2, a, 0);
          }
          addMesh(g, new THREE.SphereGeometry(0.24, 26, 18), glassMat, 0, 0.05, 0.08);
          break;
        case "cpu":
          addMesh(g, rbox(1.08, 1.08, 0.24, 0.1), dark, 0, 0.05, 0);
          addMesh(g, rbox(0.62, 0.62, 0.14, 0.07), main, 0, 0.05, 0.16);
          addMesh(g, rbox(0.34, 0.34, 0.1, 0.05), goldMat, 0, 0.05, 0.27);
          for (let i = -2; i <= 2; i++) {
            addMesh(g, rbox(0.09, 0.28, 0.09, 0.03), goldMat, i * 0.22, 0.72, 0);
            addMesh(g, rbox(0.09, 0.28, 0.09, 0.03), goldMat, i * 0.22, -0.62, 0);
            addMesh(g, rbox(0.28, 0.09, 0.09, 0.03), goldMat, 0.72, i * 0.22 + 0.05, 0);
            addMesh(g, rbox(0.28, 0.09, 0.09, 0.03), goldMat, -0.72, i * 0.22 + 0.05, 0);
          }
          break;
        case "ram":
          addMesh(g, rbox(1.5, 0.62, 0.14, 0.06), physical(0x14532d, { roughness: 0.36 }), 0, 0.12, 0, 0, -0.1, 0);
          for (let i = 0; i < 4; i++) {
            addMesh(g, rbox(0.28, 0.36, 0.1, 0.04), emeraldMat, -0.54 + i * 0.36, 0.18, 0.1, 0, -0.1, 0);
          }
          for (let i = 0; i < 8; i++) {
            addMesh(g, rbox(0.11, 0.18, 0.05, 0.02), goldMat, -0.62 + i * 0.18, -0.28, 0.05, 0, -0.1, 0);
          }
          break;
        case "storage":
        case "database":
          [0.48, 0.12, -0.24].forEach((y, i) => {
            addMesh(g, new THREE.CylinderGeometry(0.62, 0.62, 0.3, 40), i === 1 ? goldMat : main, 0, y, 0);
            addMesh(g, new THREE.TorusGeometry(0.62, 0.035, 10, 48), emeraldMat, 0, y + 0.15, 0, Math.PI / 2);
          });
          break;
        case "keyboard":
          addMesh(g, rbox(1.5, 0.18, 0.62, 0.07), emeraldMat, 0, -0.1, 0, -0.22, 0, 0);
          for (let r = 0; r < 3; r++) {
            for (let cix = 0; cix < 7; cix++) {
              addMesh(g, rbox(0.16, 0.07, 0.13, 0.03), (r + cix) % 5 === 0 ? goldMat : main,
                -0.6 + cix * 0.2, 0.02 + r * 0.035, -0.18 + r * 0.18, -0.22, 0, 0);
            }
          }
          break;
        case "router":
          addMesh(g, rbox(1.35, 0.34, 0.86, 0.14), emeraldMat, 0, -0.28, 0);
          addMesh(g, rbox(1.12, 0.12, 0.62, 0.06), main, 0, -0.05, 0);
          [-0.48, 0, 0.48].forEach((x, i) => {
            addMesh(g, new THREE.CylinderGeometry(0.035, 0.05, 0.95, 12), dark, x, 0.42, -0.22, 0, 0, (i - 1) * 0.28);
            addMesh(g, new THREE.SphereGeometry(0.075, 16, 12), goldMat, x + (i - 1) * -0.13, 0.9, -0.22);
          });
          [-0.36, -0.12, 0.12, 0.36].forEach((x) => {
            addMesh(g, new THREE.SphereGeometry(0.055, 14, 10),
              new THREE.MeshBasicMaterial({ color: 0x7dffb0 }), x, -0.22, 0.45);
          });
          break;
        case "server":
          addMesh(g, rbox(0.92, 1.42, 0.78, 0.1), emeraldMat, 0, 0.02, 0);
          [0.48, 0.12, -0.24].forEach((y, i) => {
            addMesh(g, rbox(0.72, 0.24, 0.08, 0.04), i === 1 ? main : dark, 0, y, 0.42);
            addMesh(g, new THREE.SphereGeometry(0.05, 14, 10),
              new THREE.MeshBasicMaterial({ color: i === 1 ? 0xffe9a8 : 0x7dffb0 }), 0.26, y, 0.48);
          });
          break;
        case "dns": {
          addMesh(g, new THREE.SphereGeometry(0.58, 36, 24), glassMat, 0, 0.08, 0);
          const wire = addMesh(g, new THREE.SphereGeometry(0.6, 18, 12),
            new THREE.MeshBasicMaterial({ color: node.color, wireframe: true, transparent: true, opacity: 0.75 }), 0, 0.08, 0);
          wire.castShadow = false;
          addMesh(g, new THREE.TorusGeometry(0.82, 0.045, 12, 56), goldMat, 0, 0.08, 0, Math.PI / 2.5, 0.4, 0);
          addMesh(g, new THREE.ConeGeometry(0.18, 0.42, 22), physical(0xfb7185), 0.34, 0.72, 0.18, Math.PI, 0, -0.35);
          break;
        }
        case "chart": {
          addMesh(g, new THREE.CylinderGeometry(0.035, 0.035, 1.45, 10), goldMat, -0.72, 0, 0);
          addMesh(g, new THREE.CylinderGeometry(0.035, 0.035, 1.65, 10), goldMat, 0, -0.68, 0, 0, 0, Math.PI / 2);
          [0.45, 0.8, 0.62, 1.12].forEach((h, i) => {
            addMesh(g, rbox(0.3, h, 0.34, 0.06), i === 3 ? goldMat : main, -0.42 + i * 0.38, h / 2 - 0.64, 0);
          });
          const pts = [new THREE.Vector3(-0.55, -0.25, 0.25), new THREE.Vector3(-0.1, 0.22, 0.25),
            new THREE.Vector3(0.35, 0.05, 0.25), new THREE.Vector3(0.78, 0.62, 0.25)];
          addMesh(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 32, 0.04, 10), physical(0xffffff));
          break;
        }
        case "queue":
          [-0.58, 0, 0.58].forEach((x, i) => {
            addMesh(g, new THREE.SphereGeometry(0.22, 24, 18), physical(0xf2c49b, { roughness: 0.55 }), x, 0.42, -i * 0.12);
            addMesh(g, new THREE.CapsuleGeometry(0.24, 0.36, 8, 18), i === 0 ? goldMat : main, x, -0.08, -i * 0.12);
          });
          addMesh(g, new THREE.CylinderGeometry(0.045, 0.045, 0.9, 12), emeraldMat, -0.88, -0.15, 0.28);
          addMesh(g, new THREE.CylinderGeometry(0.045, 0.045, 0.9, 12), emeraldMat, 0.88, -0.15, 0.28);
          const rope = [new THREE.Vector3(-0.88, 0.28, 0.28), new THREE.Vector3(0, 0.08, 0.34), new THREE.Vector3(0.88, 0.28, 0.28)];
          addMesh(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rope), 28, 0.04, 10), physical(0xfb7185));
          break;
        case "code": {
          addMesh(g, rbox(1.42, 1.0, 0.14, 0.08), emeraldMat, 0, 0.08, 0);
          addMesh(g, new THREE.PlaneGeometry(1.26, 0.84), screenMat, 0, 0.08, 0.08);
          [0.34, 0.12, -0.1, -0.32].forEach((y, i) => {
            addMesh(g, rbox([0.62, 0.86, 0.48, 0.72][i]!, 0.08, 0.04, 0.03),
              i === 1 ? goldMat : physical(0x9fe8c8), -0.18 + (i % 2) * 0.16, y, 0.12);
          });
          break;
        }
        case "ai": {
          const layers = [[-0.62, [0.48, 0, -0.48]], [0, [0.62, 0.2, -0.2, -0.62]], [0.62, [0.32, -0.32]]] as const;
          const pts: THREE.Vector3[][] = layers.map(([x, ys]) => ys.map((y) => new THREE.Vector3(x, y, 0)));
          const linePts: number[] = [];
          for (let l = 0; l < pts.length - 1; l++) {
            for (const a of pts[l]!) for (const b of pts[l + 1]!) linePts.push(a.x, a.y, a.z, b.x, b.y, b.z);
          }
          const lg = new THREE.BufferGeometry();
          lg.setAttribute("position", new THREE.Float32BufferAttribute(linePts, 3));
          const lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({
            color: 0x8fe8c8, transparent: true, opacity: 0.55,
          }));
          g.add(lines);
          pts.flat().forEach((p, i) => {
            addMesh(g, new THREE.SphereGeometry(i % 3 === 0 ? 0.17 : 0.14, 24, 18),
              i % 3 === 0 ? goldMat : main, p.x, p.y, p.z);
          });
          break;
        }
        case "prompt":
          addMesh(g, rbox(1.35, 0.88, 0.22, 0.18), physical(0xf7f3e8, { roughness: 0.35 }), 0, 0.18, 0);
          addMesh(g, new THREE.ConeGeometry(0.24, 0.5, 4), physical(0xf7f3e8), -0.38, -0.42, 0, Math.PI, 0, 0.5);
          [-0.36, 0, 0.36].forEach((x, i) => {
            addMesh(g, new THREE.SphereGeometry(0.11, 20, 14), i === 1 ? goldMat : main, x, 0.18, 0.16);
          });
          break;
        case "layout":
          addMesh(g, rbox(1.35, 1.05, 0.12, 0.07), emeraldMat, 0, 0.02, 0);
          addMesh(g, rbox(1.14, 0.24, 0.06, 0.04), goldMat, 0, 0.36, 0.09);
          addMesh(g, rbox(0.52, 0.52, 0.06, 0.04), main, -0.3, -0.16, 0.09);
          addMesh(g, rbox(0.52, 0.22, 0.06, 0.04), physical(0xffffff), 0.31, -0.02, 0.09);
          addMesh(g, rbox(0.52, 0.22, 0.06, 0.04), glassMat, 0.31, -0.34, 0.09);
          break;
        case "api":
          addMesh(g, new THREE.CylinderGeometry(0.34, 0.34, 0.72, 28), main, -0.58, 0, 0, 0, 0, Math.PI / 2);
          addMesh(g, new THREE.CylinderGeometry(0.4, 0.4, 0.62, 28), emeraldMat, 0.58, 0, 0, 0, 0, Math.PI / 2);
          addMesh(g, new THREE.CylinderGeometry(0.13, 0.13, 0.62, 18), goldMat, 0, 0, 0, 0, 0, Math.PI / 2);
          addMesh(g, new THREE.TorusGeometry(0.52, 0.05, 12, 44), goldMat, 0, 0.42, 0, Math.PI / 2.4, 0.3, 0);
          break;
        case "sample":
          addMesh(g, new THREE.ConeGeometry(0.72, 0.95, 36, 1, true),
            physical(node.color, { side: THREE.DoubleSide, transparent: true, opacity: 0.88 }), 0, 0.42, 0, Math.PI, 0, 0);
          addMesh(g, new THREE.CylinderGeometry(0.13, 0.13, 0.55, 18), goldMat, 0, -0.32, 0);
          [[-0.3, 0.78], [0.08, 0.9], [0.38, 0.72], [0, -0.72]].forEach(([x, y], i) => {
            addMesh(g, new THREE.SphereGeometry(0.13, 20, 14), i === 3 ? goldMat : main, x, y, 0.12);
          });
          break;
        case "regression": {
          addMesh(g, new THREE.CylinderGeometry(0.035, 0.035, 1.5, 10), goldMat, -0.75, 0, 0);
          addMesh(g, new THREE.CylinderGeometry(0.035, 0.035, 1.7, 10), goldMat, 0, -0.7, 0, 0, 0, Math.PI / 2);
          const pts = [[-0.55, -0.42], [-0.32, -0.12], [-0.08, -0.3], [0.16, 0.12], [0.42, 0.2], [0.68, 0.55]] as const;
          pts.forEach(([x, y]) => addMesh(g, new THREE.SphereGeometry(0.11, 20, 14), main, x, y, 0.08));
          const line = [new THREE.Vector3(-0.68, -0.52, 0.16), new THREE.Vector3(0.8, 0.68, 0.16)];
          addMesh(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(line), 8, 0.045, 10), goldMat);
          break;
        }
        default:
          addMesh(g, new THREE.SphereGeometry(0.58, 36, 24), main, 0, 0.05, 0);
          addMesh(g, new THREE.TorusGeometry(0.82, 0.05, 12, 52), goldMat, 0, 0.05, 0, Math.PI / 2.4, 0.35, 0);
      }
      return g;
    };

    // ---- Stage floor: reflective emerald disc, gold rings, radial spokes ----
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(6.3, 72),
      new THREE.MeshPhysicalMaterial({
        color: 0x0a2e22, roughness: 0.24, metalness: 0.62,
        clearcoat: 0.9, clearcoatRoughness: 0.18,
        transparent: true, opacity: 0.96,
      }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.92;
    floor.receiveShadow = true;
    root.add(floor);
    [1.9, 3.1, 4.4, 5.7].forEach((r, i) => {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(r - 0.035, r + 0.035, 96),
        new THREE.MeshBasicMaterial({
          color: i % 2 ? 0x34d399 : 0xf5c542, transparent: true,
          opacity: i % 2 ? 0.2 : 0.34, side: THREE.DoubleSide, depthWrite: false,
        }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = -0.9 + i * 0.004;
      root.add(ring);
    });
    const centerOrb = new THREE.Mesh(new THREE.SphereGeometry(0.34, 32, 22), goldMat);
    centerOrb.position.set(0, -0.35, -0.4);
    centerOrb.castShadow = true;
    root.add(centerOrb);
    const centerRing = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.045, 14, 64), goldMat);
    centerRing.position.copy(centerOrb.position);
    centerRing.rotation.x = Math.PI / 2.35;
    root.add(centerRing);

    // ---- Node placement by layout ----
    const nodes = model.nodes;
    const centerKeys: Record<string, string> = {
      rights: "person", computer: "cpu", network: "router", database: "table",
    };
    const centerKey = centerKeys[model.key.replace(/-lesson-\d+$/, "")];
    const positions = new Map<string, THREE.Vector3>();
    if (model.layout === "hub" && centerKey) {
      positions.set(centerKey, new THREE.Vector3(0, 0.15, -0.4));
      const others = nodes.filter((x) => x.key !== centerKey);
      others.forEach((node, i) => {
        const a = (i / others.length) * Math.PI * 2 - Math.PI / 2;
        positions.set(node.key, new THREE.Vector3(Math.cos(a) * 3.85, -0.08, Math.sin(a) * 1.95 + 0.25));
      });
    } else if (model.layout === "pipeline") {
      nodes.forEach((node, i) => {
        const t = nodes.length === 1 ? 0.5 : i / (nodes.length - 1);
        positions.set(node.key, new THREE.Vector3(
          -4.05 + t * 8.1,
          -0.12 + Math.sin(t * Math.PI) * 0.5,
          (i % 2 === 0 ? -0.85 : 0.75),
        ));
      });
    } else if (model.layout === "layers") {
      nodes.forEach((node, i) => {
        const t = nodes.length === 1 ? 0.5 : i / (nodes.length - 1);
        positions.set(node.key, new THREE.Vector3(-3.95 + t * 7.9, -0.25 + t * 0.95, 1.1 - t * 2.2));
      });
    } else if (model.layout === "neural") {
      nodes.forEach((node, i) => {
        const t = nodes.length === 1 ? 0.5 : i / (nodes.length - 1);
        positions.set(node.key, new THREE.Vector3(
          -4.05 + t * 8.1,
          -0.05 + Math.sin(t * Math.PI * 2) * 0.38,
          Math.cos(t * Math.PI * 2) * 0.85,
        ));
      });
    } else {
      nodes.forEach((node, i) => {
        const t = nodes.length === 1 ? 0.5 : i / (nodes.length - 1);
        const a = -1.18 + t * 2.36;
        positions.set(node.key, new THREE.Vector3(
          Math.sin(a) * 4.55,
          -0.08 + Math.cos(a) * 0.32,
          0.95 - (1 - Math.cos(a)) * 2.15,
        ));
      });
    }

    type NodeRig = {
      group: THREE.Group;
      baseY: number;
      phase: number;
      halo: THREE.Mesh;
      haloMat: THREE.MeshBasicMaterial;
      label: THREE.Sprite;
    };
    const rigs = new Map<string, NodeRig>();
    const pickables: THREE.Object3D[] = [];
    const nodeScale = nodes.length >= 7 ? 0.98 : nodes.length >= 6 ? 1.06 : 1.16;

    for (const [i, node] of nodes.entries()) {
      const pos = positions.get(node.key) ?? new THREE.Vector3();
      const group = new THREE.Group();
      group.position.copy(pos);
      group.scale.setScalar(nodeScale);
      group.userData.nodeKey = node.key;

      const pedestal = new THREE.Mesh(
        new THREE.CylinderGeometry(0.78, 0.92, 0.2, 40),
        physical(0x10382a, { roughness: 0.22, metalness: 0.65 }),
      );
      pedestal.position.y = -0.82;
      pedestal.castShadow = true;
      pedestal.receiveShadow = true;
      group.add(pedestal);
      const trim = new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.035, 12, 56), goldMat);
      trim.position.y = -0.72;
      trim.rotation.x = Math.PI / 2;
      group.add(trim);
      const haloMat = new THREE.MeshBasicMaterial({
        color: 0xf5c542, transparent: true, opacity: 0, depthWrite: false,
      });
      const halo = new THREE.Mesh(new THREE.TorusGeometry(1.02, 0.045, 14, 64), haloMat);
      halo.position.y = -0.66;
      halo.rotation.x = Math.PI / 2;
      group.add(halo);

      const shapeGroup = buildShape(node);
      shapeGroup.position.y = 0.18;
      group.add(shapeGroup);

      const label = labelSprite(en ? node.labelEn : node.label, node.key === focusRef.current);
      label.position.y = node.key === focusRef.current ? 1.86 : i % 2 === 0 ? 1.58 : 2.04;
      // Edge labels lean inward so their pills never clip the stage frame.
      label.position.x = pos.x > 3 ? -0.62 : pos.x < -3 ? 0.62 : 0;
      group.add(label);

      root.add(group);
      pickables.push(group);
      rigs.set(node.key, { group, baseY: pos.y, phase: i * 0.83, halo, haloMat, label });
    }

    // ---- Glowing connections + travelling pulses ----
    type Pulse = { mesh: THREE.Mesh; curve: THREE.QuadraticBezierCurve3; offset: number; speed: number };
    const pulses: Pulse[] = [];
    const connect = (aKey: string, bKey: string, strong: boolean) => {
      const a = positions.get(aKey);
      const b = positions.get(bKey);
      if (!a || !b) return;
      const start = a.clone().add(new THREE.Vector3(0, 0.28, 0));
      const end = b.clone().add(new THREE.Vector3(0, 0.28, 0));
      const mid = start.clone().add(end).multiplyScalar(0.5);
      mid.y += strong ? 1.05 : 0.62;
      const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 36, strong ? 0.035 : 0.022, 8),
        new THREE.MeshBasicMaterial({
          color: strong ? 0xf5c542 : 0x5dd9a8, transparent: true,
          opacity: strong ? 0.72 : 0.34, depthWrite: false,
        }),
      );
      root.add(tube);
      const pulse = new THREE.Mesh(
        new THREE.SphereGeometry(strong ? 0.09 : 0.065, 18, 12),
        new THREE.MeshBasicMaterial({ color: strong ? 0xffe9a8 : 0x9fe8c8 }),
      );
      root.add(pulse);
      pulses.push({ mesh: pulse, curve, offset: Math.random(), speed: strong ? 0.16 : 0.11 });
    };
    if (model.layout === "hub" && centerKey) {
      for (const node of nodes) if (node.key !== centerKey) connect(centerKey, node.key, node.key === focusRef.current);
    } else {
      for (let i = 0; i < nodes.length - 1; i++) {
        connect(nodes[i]!.key, nodes[i + 1]!.key,
          nodes[i]!.key === focusRef.current || nodes[i + 1]!.key === focusRef.current);
      }
    }

    // ---- Ambient golden dust ----
    const dustCount = 260;
    const dustPos = new Float32Array(dustCount * 3);
    const dustCol = new Float32Array(dustCount * 3);
    const palette = [new THREE.Color(0xf5c542), new THREE.Color(0x6ee7b7), new THREE.Color(0x2dd4bf)];
    for (let i = 0; i < dustCount; i++) {
      dustPos[i * 3] = (Math.random() - 0.5) * 17;
      dustPos[i * 3 + 1] = Math.random() * 6.5 - 0.7;
      dustPos[i * 3 + 2] = (Math.random() - 0.5) * 9 - 1;
      const col = palette[i % palette.length]!;
      dustCol[i * 3] = col.r;
      dustCol[i * 3 + 1] = col.g;
      dustCol[i * 3 + 2] = col.b;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
    dustGeo.setAttribute("color", new THREE.BufferAttribute(dustCol, 3));
    const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({
      size: 0.16, map: softDotTexture(), vertexColors: true,
      transparent: true, opacity: 0.72, depthWrite: false,
      blending: THREE.AdditiveBlending,
    }));
    scene.add(dust);

    // ---- Smooth inertial drag rotation + click picking ----
    let targetY = -0.16;
    let targetX = 0.08;
    let rotY = targetY;
    let rotX = targetX;
    let velY = 0;
    let dragging = false;
    let moved = 0;
    let lastX = 0;
    let lastY = 0;
    let lastMoveAt = 0;
    const el = renderer.domElement;
    el.style.touchAction = "none";
    el.style.cursor = "grab";
    viewApiRef.current = {
      reset: () => { targetY = -0.16; targetX = 0.08; velY = 0; },
    };
    const down = (e: PointerEvent) => {
      dragging = true;
      moved = 0;
      lastX = e.clientX;
      lastY = e.clientY;
      lastMoveAt = performance.now();
      el.style.cursor = "grabbing";
      el.setPointerCapture?.(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      moved += Math.abs(dx) + Math.abs(dy);
      lastX = e.clientX;
      lastY = e.clientY;
      const now = performance.now();
      const dt = Math.max(8, now - lastMoveAt);
      lastMoveAt = now;
      targetY += dx * 0.0085;
      targetX = Math.max(-0.34, Math.min(0.52, targetX + dy * 0.0045));
      velY = (dx * 0.0085) / (dt / 16.7);
    };
    const ray = new THREE.Raycaster();
    const ptr = new THREE.Vector2();
    const up = (e: PointerEvent) => {
      const wasDragging = dragging;
      dragging = false;
      el.style.cursor = "grab";
      if (!wasDragging || moved > 7) return;
      const rect = el.getBoundingClientRect();
      ptr.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      ptr.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      ray.setFromCamera(ptr, camera);
      const hit = ray.intersectObjects(pickables, true)[0];
      if (!hit) return;
      let obj: THREE.Object3D | null = hit.object;
      while (obj) {
        if (typeof obj.userData.bitIndex === "number") {
          toggleBitRef.current(obj.userData.bitIndex as number);
          selectNodeRef.current("bits");
          return;
        }
        if (typeof obj.userData.nodeKey === "string") {
          selectNodeRef.current(obj.userData.nodeKey as string);
          return;
        }
        obj = obj.parent;
      }
    };
    el.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);

    const resize = () => {
      const w = mount.clientWidth || 1;
      const h = mount.clientHeight || (compact ? 340 : 440);
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    window.addEventListener("resize", resize);
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    ro?.observe(mount);

    let raf = 0;
    let lastNow = performance.now();
    let elapsed = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const now = performance.now();
      const dt = Math.min((now - lastNow) / 1000, 0.05);
      lastNow = now;
      elapsed += dt;
      const t = elapsed;

      if (!dragging && !reduced) {
        targetY += velY;
        velY *= 0.94;
        if (Math.abs(velY) < 0.00035) targetY += dt * 0.055;
      }
      rotY += (targetY - rotY) * Math.min(1, dt * 7.5);
      rotX += (targetX - rotX) * Math.min(1, dt * 7.5);
      root.rotation.y = rotY;
      root.rotation.x = rotX;

      const aspect = camera.aspect || 1;
      const baseDist = aspect < 0.82 ? 12.6 : aspect < 1.15 ? 10.9 : aspect < 1.55 ? 9.9 : 9.0;
      const dist = baseDist / zoomRef.current;
      camera.position.set(0, 3.15 + (dist - 9.0) * 0.15, dist);
      camera.lookAt(0, 0.48, 0);

      for (const [nodeKey, rig] of rigs) {
        const isSel = nodeKey === selectedRef.current;
        const isFocus = nodeKey === focusRef.current;
        if (!reduced) {
          rig.group.position.y = rig.baseY + Math.sin(t * 1.25 + rig.phase) * 0.055;
        }
        const targetScale = nodeScale * (isSel ? 1.13 : isFocus ? 1.06 : 1);
        const cur = rig.group.scale.x;
        rig.group.scale.setScalar(cur + (targetScale - cur) * Math.min(1, dt * 8));
        const haloTarget = isSel ? 0.95 : isFocus ? 0.55 + Math.sin(t * 2.6) * 0.18 : 0;
        rig.haloMat.opacity += (haloTarget - rig.haloMat.opacity) * Math.min(1, dt * 8);
        const haloScale = 1 + (isSel && !reduced ? Math.sin(t * 3.2) * 0.045 : 0);
        rig.halo.scale.set(haloScale, haloScale, 1);
      }

      if (!reduced) {
        for (const p of pulses) {
          const u = (t * p.speed + p.offset) % 1;
          p.mesh.position.copy(p.curve.getPoint(u));
          const s = 0.75 + Math.sin(u * Math.PI) * 0.55;
          p.mesh.scale.setScalar(s);
        }
        dust.rotation.y = t * 0.012;
        centerRing.rotation.z = t * 0.35;
        centerOrb.position.y = -0.35 + Math.sin(t * 1.6) * 0.07;
      }

      // Live bit cubes for the number-systems lesson.
      bitMeshes.forEach((cube, i) => {
        if (!cube) return;
        const on = bitsRef.current[i] === 1;
        const mat = cube.material as THREE.MeshPhysicalMaterial;
        mat.color.set(on ? 0x22c55e : 0x24473a);
        mat.emissive.set(on ? 0x0d5c28 : 0x0a1730);
        cube.position.y = (i < 4 ? 0.34 : -0.18) + (on ? 0.13 : 0);
        if (!reduced) cube.rotation.y = 0.35 + Math.sin(t * 1.8 + i) * 0.1;
      });

      renderer.render(scene, camera);
    };
    loop();

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      el.removeEventListener("pointerdown", down);
      ro?.disconnect();
      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const mat = (mesh as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((m) => { (m as THREE.MeshBasicMaterial).map?.dispose(); m.dispose(); });
        else if (mat) { (mat as THREE.MeshBasicMaterial).map?.dispose(); mat.dispose(); }
        const spr = obj as THREE.Sprite;
        if (spr.isSprite) { spr.material.map?.dispose(); spr.material.dispose(); }
      });
      pmrem.dispose();
      renderer.dispose();
      if (el.parentElement === mount) mount.removeChild(el);
    };
    // Rebuild only when the model itself or its language changes; focus
    // and selection move through refs so rotation never resets mid-lesson.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model.key, uiLang, compact, focusNode.key]);

  const lessonTitle = binding.lesson?.title ?? safeUnit.title;
  const unitTitle = en && safeUnit.titleEn ? safeUnit.titleEn : safeUnit.title;

  return (
    <div aria-label={en ? `3D lab — ${lessonTitle}` : `المعمل ثلاثي الأبعاد — ${lessonTitle}`}>
      <div className="mb-3 rounded-2xl border border-[rgba(245,197,66,0.45)] bg-[linear-gradient(135deg,rgba(245,197,66,0.13),rgba(52,211,153,0.08))] px-4 py-3">
        <p className="flex flex-wrap items-center gap-2 text-[11px] font-black text-[var(--gold)]">
          <span>🧊 {en ? "3D LAB — EXPLORE THE MODEL" : "المعمل ثلاثي الأبعاد — استكشف النموذج"}</span>
          <span>{isCurrent
            ? (en ? "📍 YOUR CURRENT LESSON MODEL" : "📍 نموذج درسك الحالي")
            : isFinishedLesson
              ? (en ? "📍 FINISHED LESSON MODEL — NEXT LESSON STILL LOCKED" : "📍 نموذج الدرس اللي خلّصته — الدرس الجديد لسه مقفول")
              : (en ? "↩️ REVIEW MODEL — A LESSON YOU REACHED" : "↩️ نموذج مراجعة — درس وصلت له")}</span>
          <span className="rounded-full bg-black/25 px-2 py-0.5 text-[10px] text-[var(--dim)]">
            {en ? `Unit ${safeUnit.orderIdx}` : `الوحدة ${safeUnit.orderIdx}`} · {unitTitle}
          </span>
        </p>
        <p className="font-display mt-1 text-base font-black leading-snug">
          {en ? model.titleEn : model.title}
          <span className="text-[var(--dim)]"> — {lessonTitle}</span>
        </p>
        <p className="mt-0.5 text-xs font-semibold leading-relaxed text-[var(--dim)]">
          {en ? model.subtitleEn : model.subtitle}
          {" · "}
          {en ? "Highlighted: " : "المميّز بالذهبي: "}
          <b className="text-[var(--gold)]">{en ? focusNode.labelEn : focusNode.label}</b>
          {" · "}
          {en
            ? "Rotate the model and tap any component to read what it does."
            : "لفّ النموذج واضغط أي مكوّن عشان تعرف بيعمل إيه."}
        </p>
        {isFinishedLesson && (
          <p className="mt-1 text-[11px] font-bold text-[var(--amber)]">
            {en
              ? "🔒 The next lesson's model opens only after homework is submitted and its session time comes."
              : "🔒 نموذج الدرس الجديد هيفتح بس بعد تسليم الواجب وميعاد حصته."}
          </p>
        )}
      </div>

      {showLessonPicker && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <label htmlFor={`lab-lesson-picker-${safeUnit.id}`} className="text-xs font-extrabold text-[var(--dim)]">
            {en ? "Lesson models" : "نماذج الدروس"}
          </label>
          <select
            id={`lab-lesson-picker-${safeUnit.id}`}
            aria-label={en ? "Choose a reached lesson model; unreached lessons are locked" : "اختر نموذج درس وصلت له؛ الدروس اللي لسه موصلتلهاش مقفولة"}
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
                  const current = accessible?.unit.id === u.id && accessible.lessonIdx === li;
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
          <span className="text-[11px] font-semibold text-[var(--dim)]">
            {en ? "🔒 = not reached yet" : "🔒 = لسه موصلتلوش"}
          </span>
        </div>
      )}

      <div
        className="relative w-full overflow-hidden rounded-[22px] border border-[rgba(125,220,185,0.35)] shadow-[0_24px_60px_rgba(0,0,0,0.45)]"
        style={{
          height: compact ? 340 : 440,
          background:
            "radial-gradient(ellipse 90% 65% at 50% 0%, rgba(52,211,153,0.28), transparent 60%),"
            + "radial-gradient(ellipse 70% 55% at 82% 88%, rgba(245,197,66,0.2), transparent 62%),"
            + "radial-gradient(ellipse 60% 50% at 12% 82%, rgba(45,212,191,0.16), transparent 60%),"
            + "linear-gradient(180deg, rgba(14,50,72,0.85) 0%, rgba(7,32,51,0.88) 52%, rgba(4,16,28,0.92) 100%)",
        }}
      >
        <div
          ref={mountRef}
          className="absolute inset-0"
          role="img"
          aria-label={en
            ? `Interactive 3D model of your current lesson: ${model.titleEn}. Drag to rotate, tap a component for its explanation.`
            : `نموذج ثلاثي الأبعاد تفاعلي لدرسك الحالي: ${model.title}. اسحب للتدوير واضغط أي مكوّن لشرحه.`}
        />
        {webglError && (
          <p className="absolute inset-0 flex items-center justify-center px-6 text-center text-sm font-bold text-white" role="alert">
            {en
              ? "3D could not start on this device — use the component buttons below; their explanations still work."
              : "المشهد ثلاثي الأبعاد ما اشتغلش على الجهاز ده — استخدم أزرار المكونات تحت، وشرحها شغال عادي."}
          </p>
        )}
        <div className="absolute bottom-3 end-3 flex items-center gap-1.5">
          <button type="button" onClick={() => setZoom((z) => Math.min(1.45, +(z + 0.15).toFixed(2)))}
            aria-label={en ? "Zoom the 3D model in" : "كبّر النموذج ثلاثي الأبعاد"}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/25 bg-black/75 text-base font-black text-white">+</button>
          <button type="button" onClick={() => setZoom((z) => Math.max(0.7, +(z - 0.15).toFixed(2)))}
            aria-label={en ? "Zoom the 3D model out" : "صغّر النموذج ثلاثي الأبعاد"}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/25 bg-black/75 text-base font-black text-white">−</button>
          <button type="button" onClick={() => { viewApiRef.current.reset(); setZoom(1); }}
            aria-label={en ? "Reset the 3D view" : "ارجع بزاوية النموذج ثلاثي الأبعاد لوضعها الأول"}
            className="flex h-9 items-center justify-center rounded-full border border-white/25 bg-black/75 px-3 text-xs font-black text-white">
            ⟲ {en ? "View" : "الزاوية"}
          </button>
        </div>
        <p className="pointer-events-none absolute bottom-3 start-3 rounded-full bg-black/75 px-3 py-1.5 text-[11px] font-bold text-white/90">
          {en ? "Drag to rotate · tap a component" : "اسحب للتدوير · اضغط أي مكوّن"}
        </p>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5" role="group"
        aria-label={en ? "Model components" : "مكونات النموذج"}>
        {model.nodes.map((node) => (
          <button
            key={node.key}
            type="button"
            onClick={() => setSelectedKey(node.key)}
            aria-pressed={selected.key === node.key}
            className={`rounded-full px-3 py-1.5 text-xs font-extrabold transition-colors ${selected.key === node.key
              ? "btn-gold"
              : "border border-[var(--border)] bg-[var(--surface)] text-[var(--dim)]"}`}
          >
            {node.key === focusNode.key ? "⭐ " : ""}{en ? node.labelEn : node.label}
          </button>
        ))}
      </div>

      {model.key.replace(/-lesson-\d+$/, "") === "numbers" && (
        <div className="mt-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
          <div className="flex flex-wrap items-center justify-center gap-1.5" role="group"
            aria-label={en ? "Bit switches" : "مفاتيح البتات"}>
            {bits.map((b, i) => (
              <button
                key={i}
                type="button"
                onClick={() => { toggleBitRef.current(i); setSelectedKey("bits"); }}
                aria-pressed={b === 1}
                aria-label={en
                  ? `Bit worth ${2 ** (7 - i)}, currently ${b}. Tap to flip.`
                  : `بت قيمته ${2 ** (7 - i)} وحالته ${b}. اضغط لقلبه.`}
                className={`flex h-12 w-11 flex-col items-center justify-center rounded-xl border text-sm font-black ${b === 1
                  ? "border-[var(--green)] bg-[var(--accent-soft)] text-[var(--green)]"
                  : "border-[var(--border)] bg-[var(--surface2)] text-[var(--dim)]"}`}
              >
                {b}
                <span className="text-[9px] font-bold opacity-80">{2 ** (7 - i)}</span>
              </button>
            ))}
          </div>
          <p className="font-mono-num mt-2 text-center text-lg font-black" dir="ltr">
            {bits.join("")}₂ = {bitValue}₁₀ = {bitValue.toString(16).toUpperCase()}₁₆
          </p>
        </div>
      )}

      <div className="slide-in mt-3 rounded-2xl border border-[rgba(245,197,66,0.55)] bg-[var(--amber-soft)] p-4" aria-live="polite">
        <p className="font-display flex flex-wrap items-center gap-2 font-black">
          {en ? selected.labelEn : selected.label}
          {selected.key === focusNode.key && (
            <span className="rounded-full bg-[var(--gold)] px-2 py-0.5 text-[10px] font-black text-[#231a02]">
              {en ? "⭐ This lesson's focus" : "⭐ محور جزئية الدرس دي"}
            </span>
          )}
        </p>
        {/* Component definition (Mai, 2026-12-11): every node's
            definition is a fuller two-plus-line explanation from
            the book (see lessonLab.ts) — set a touch larger with
            loose leading so the two lines read comfortably. */}
        <p className="mt-1 text-[15px] leading-loose">{en ? selected.descEn : selected.desc}</p>
        <p className="mt-1.5 text-xs font-bold text-[var(--amber)]">
          📖 {en ? "From your lesson" : "من درسك"} «{lessonTitle}»
          {binding.lesson?.summary ? ` — ${binding.lesson.summary}` : ""}
        </p>
      </div>
    </div>
  );
}
