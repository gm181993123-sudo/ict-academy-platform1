import { useEffect, useMemo, useRef, useState } from "react";
import type { Bootstrap, Lang, Unit } from "./shared";
import { accessibleLesson, bindingFor, lessonAccessible } from "./lessonLab";

/* «محاكاة حية» — a live PROCESS simulation of the student's current
   lesson (fixed 2026-12-14: it used to open the very same 3D lab as
   «المعمل ثلاثي الأبعاد» — all three innovative-section buttons were
   wired to the "lab3d" workspace tab, and the Activities copy even
   embedded the Lab3D model inside the simulation).

   This is deliberately NOT the 3D model: no rotatable scene and no
   click-to-define components. Instead the student runs the lesson's
   own process — elements enter, queue at each of the lesson's stages
   (from the same lessonLab binding the lab uses, so the scenario,
   stage labels, controls and outcome belong to the current unlocked
   lesson and move with it), and the student changes the inputs
   (how many elements, entry rate, per-stage capacity, and the
   lesson's two experiment controls) and watches the cause and effect
   over time: queues build at the bottleneck, switching the lesson's
   fail control off stops the flow mid-process, switching the warn
   control off lets it finish with flawed results, and the final
   outcome (ticks taken, quality) differs with the inputs.

   Locked-content rule is the lab's own: the simulation clamps to
   accessibleLesson (while the next lesson is locked by homework /
   gate / session time it stays on the finished lesson and says so),
   and the picker only ever offers reached lessons — locked ones are
   generic and disabled, with no title or content shown. */

export type SimState = {
  tick: number;
  pool: number;
  queues: number[];
  done: number;
  flawed: number;
  log: string[];
};

export interface SimInputs {
  capacity: number;
  entryRate: number;
  warnOn: boolean;
  failOn: boolean;
  failStageIdx: number;
  stageLabels: string[];
  en: boolean;
}

/* One tick of the lesson process, as a pure function so the cause
   and effect can be checked directly: elements exit the last stage,
   move stage-to-stage (except out of the fail stage while its
   control is off — they pile up there), and new elements enter.
   With the warn control off, half of what exits is flawed. */
export function advanceSimulation(prev: SimState, input: SimInputs): SimState {
  const { capacity, entryRate, warnOn, failOn, failStageIdx, stageLabels, en } = input;
  const queues = [...prev.queues];
  const events: string[] = [];
  let moved = 0;
  let done = prev.done;
  let flawed = prev.flawed;
  const label = (i: number) => stageLabels[i] ?? "";
  const last = queues.length - 1;
  const exitBlocked = !failOn && failStageIdx === last;
  const exit = exitBlocked ? 0 : Math.min(capacity, queues[last] ?? 0);
  if (exit > 0) {
    queues[last] = (queues[last] ?? 0) - exit;
    done += exit;
    moved += exit;
    if (!warnOn) flawed += Math.ceil(exit / 2);
    events.push(en
      ? `${exit} finished «${label(last)}» and came out`
      : `خرج ${exit} من «${label(last)}» وخلّصوا`);
  }
  for (let i = last - 1; i >= 0; i--) {
    if (!failOn && i === failStageIdx) continue;
    const move = Math.min(capacity, queues[i] ?? 0);
    if (move > 0) {
      queues[i] = (queues[i] ?? 0) - move;
      queues[i + 1] = (queues[i + 1] ?? 0) + move;
      moved += move;
      events.push(en
        ? `${move} moved to «${label(i + 1)}»`
        : `انتقل ${move} إلى «${label(i + 1)}»`);
    }
  }
  const enter = Math.min(entryRate, prev.pool);
  if (enter > 0) {
    queues[0] = (queues[0] ?? 0) + enter;
    moved += enter;
    events.push(en
      ? `${enter} entered «${label(0)}»`
      : `دخل ${enter} إلى «${label(0)}»`);
  }
  const tick = prev.tick + 1;
  if (moved === 0) {
    events.push(en
      ? `The flow is stopped at «${label(failStageIdx)}» — nothing can move`
      : `التدفق واقف عند «${label(failStageIdx)}» — مفيش حاجة بتتحرك`);
  }
  return {
    tick,
    pool: prev.pool - enter,
    queues,
    done,
    flawed,
    log: [`${en ? "Tick" : "نبضة"} ${tick}: ${events.join(" · ")}`, ...prev.log].slice(0, 5),
  };
}

const SPEEDS = [
  { key: "slow", ms: 1500, ar: "بطيئة", en: "Slow" },
  { key: "normal", ms: 950, ar: "عادية", en: "Normal" },
  { key: "fast", ms: 520, ar: "سريعة", en: "Fast" },
] as const;

export function LiveSimulation({ data, unit, lessonIdx = 0, lang }: {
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
  // Follow the lesson the student is actually in, like the lab does.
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

  const stages = model.stages;
  const warnControl = model.controls[0];
  const failControl = model.controls[1];
  // The catalog's failStep counts journey steps (intro = step 0), so
  // the stage where the flow stops is failStep - 1.
  const failStageIdx = Math.max(0, Math.min(stages.length - 1, (failControl.failStep ?? 3) - 1));

  const [inputCount, setInputCount] = useState(12);
  const [entryRate, setEntryRate] = useState(2);
  const [capacity, setCapacity] = useState(2);
  const [controlOn, setControlOn] = useState<[boolean, boolean]>([true, true]);
  const [speedKey, setSpeedKey] = useState<(typeof SPEEDS)[number]["key"]>("normal");
  const [playing, setPlaying] = useState(false);
  const freshState = (count: number): SimState => ({
    tick: 0, pool: count, queues: stages.map(() => 0), done: 0, flawed: 0, log: [],
  });
  const [sim, setSim] = useState<SimState>(() => freshState(12));

  const reset = (count = inputCount) => {
    setPlaying(false);
    setSim(freshState(count));
  };
  // A new lesson (or a new input size) starts a fresh run of THAT
  // lesson's process — no state carries across lessons.
  useEffect(() => {
    setControlOn([true, true]);
    setPlaying(false);
    setSim(freshState(inputCount));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [safeUnit.id, safeLessonIdx]);

  const finished = sim.done >= inputCount && inputCount > 0;
  const waiting = sim.pool + sim.queues.reduce((a, b) => a + b, 0);
  const quality = sim.done > 0 ? Math.round(((sim.done - sim.flawed) / sim.done) * 100) : 100;
  const bottleneckIdx = sim.queues.reduce(
    (best, q, i) => (q > (sim.queues[best] ?? 0) ? i : best), 0,
  );
  const blockedNow = !controlOn[1] && (sim.queues[failStageIdx] ?? 0) > 0 && !finished;

  const stageLabel = (i: number) => (en ? stages[i]?.labelEn : stages[i]?.label) ?? "";

  const stepOnce = () => {
    if (finished) { setPlaying(false); return; }
    setSim((prev) => advanceSimulation(prev, {
      capacity,
      entryRate,
      warnOn: controlOn[0],
      failOn: controlOn[1],
      failStageIdx,
      stageLabels: stages.map((s) => (en ? s.labelEn : s.label)),
      en,
    }));
  };

  // Play loop; a stalled flow (fail control off) pauses itself so the
  // student sees the stop instead of endless empty ticks.
  const stepRef = useRef(stepOnce);
  stepRef.current = stepOnce;
  useEffect(() => {
    if (!playing) return;
    const ms = SPEEDS.find((s) => s.key === speedKey)?.ms ?? 950;
    const id = window.setInterval(() => stepRef.current(), ms);
    return () => window.clearInterval(id);
  }, [playing, speedKey]);
  useEffect(() => {
    if (finished) setPlaying(false);
  }, [finished]);
  const lastLogRef = useRef("");
  useEffect(() => {
    const head = sim.log[0] ?? "";
    if (playing && head && head !== lastLogRef.current
      && (head.includes("nothing can move") || head.includes("مفيش حاجة بتتحرك"))) {
      setPlaying(false);
    }
    lastLogRef.current = head;
  }, [sim.log, playing]);

  const toggleControl = (i: 0 | 1) => {
    setControlOn((c) => (i === 0 ? [!c[0], c[1]] : [c[0], !c[1]]));
  };

  // Live prediction from the current inputs — it changes the moment
  // the student moves a slider or flips a control, before any run.
  const rate = Math.min(entryRate, capacity);
  const predictedTicks = Math.ceil(inputCount / Math.max(1, rate)) + stages.length - 1;
  const prediction = !controlOn[1]
    ? (en
      ? `⚠️ With «${failControl.labelEn}» off, the process will stop at «${stageLabel(failStageIdx)}» and never finish.`
      : `⚠️ و«${failControl.label}» مقفول، العملية هتقف عند «${stageLabel(failStageIdx)}» ومش هتكمّل.`)
    : en
      ? `Prediction: ${inputCount} elements at this rate finish in about ${predictedTicks} ticks${controlOn[0] ? " with full quality" : ", but with flawed results while the check is off"}.`
      : `التوقع: ${inputCount} عنصر بالمعدل ده يخلّصوا في حوالي ${predictedTicks} نبضة${controlOn[0] ? " وبجودة كاملة" : "، لكن بنتائج فيها عيوب طول ما التحقق مقفول"}.`;

  const outcome = finished
    ? (en
      ? `✅ ${model.doneEn} Finished in ${sim.tick} ticks · quality ${quality}%${sim.flawed > 0 ? ` (${sim.flawed} flawed)` : ""}. Change any input and run it again to compare.`
      : `✅ ${model.done} خلّصت في ${sim.tick} نبضة · الجودة ${quality}٪${sim.flawed > 0 ? ` (${sim.flawed} فيهم عيب)` : ""}. غيّر أي إدخال وشغّلها تاني وقارن.`)
    : blockedNow
      ? (en
        ? `💥 ${failControl.offNoteEn} Turn it back on and press play to let the flow continue.`
        : `💥 ${failControl.offNote} شغّله من الزر فوق ودوس تشغيل عشان التدفق يكمّل.`)
      : sim.tick === 0
        ? (en
          ? `Press play (or step) and watch elements travel through «${lessonTitle}»: ${stages.map((s) => s.labelEn).join(" ← ")}.`
          : `دوس تشغيل (أو خطوة) واتفرج على العناصر وهي بتمر بمراحل «${lessonTitle}»: ${stages.map((s) => s.label).join(" ← ")}.`)
        : (en
          ? `Running… the biggest queue is at «${stageLabel(bottleneckIdx)}» (${sim.queues[bottleneckIdx] ?? 0} waiting). ${stages[bottleneckIdx]?.actionEn ?? ""}${!controlOn[0] ? ` ⚠️ ${warnControl.offNoteEn}` : ""}`
          : `شغّالة… أكبر طابور عند «${stageLabel(bottleneckIdx)}» (${sim.queues[bottleneckIdx] ?? 0} مستنيين). ${stages[bottleneckIdx]?.action ?? ""}${!controlOn[0] ? ` ⚠️ ${warnControl.offNote}` : ""}`);

  const dots = (count: number, tone: string) => (
    <span className="flex min-h-[22px] flex-wrap items-center justify-center gap-1" aria-hidden>
      {Array.from({ length: Math.min(count, 12) }).map((_, i) => (
        <span key={i} className={`sim-token inline-block h-3 w-3 rounded-full ${tone}`}
          style={{ animationDelay: `${(i % 6) * 0.14}s` }} />
      ))}
      {count > 12 && <span className="text-[11px] font-black">+{count - 12}</span>}
      {count === 0 && <span className="text-[11px] font-bold text-[var(--dim)]">—</span>}
    </span>
  );

  const sliderRow = (
    id: string, label: string, value: number, min: number, max: number, step: number,
    onChange: (v: number) => void, unitLabel: string,
  ) => (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 flex items-center justify-between gap-2 text-xs font-extrabold">
        <span className="min-w-0">{label}</span>
        <span className="shrink-0 rounded-full bg-[var(--amber-soft)] px-2 py-0.5 text-[11px] font-black text-[var(--gold)]">
          {value} {unitLabel}
        </span>
      </label>
      <input id={id} type="range" min={min} max={max} step={step} value={value}
        aria-label={`${label}: ${value} ${unitLabel}`}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-[var(--gold)]" />
    </div>
  );

  return (
    <div aria-label={en ? `Live simulation — ${lessonTitle}` : `محاكاة حية — ${lessonTitle}`}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="rounded-full border border-[rgba(245,197,66,0.55)] bg-[var(--amber-soft)] px-3 py-1.5 text-xs font-black text-[var(--gold)]">
          {isCurrent
            ? (en ? "📍 Live simulation of your current lesson" : "📍 محاكاة حية لدرسك الحالي")
            : isFinishedLesson
              ? (en ? "📍 Finished lesson — next lesson still locked" : "📍 الدرس اللي خلّصته — الدرس الجديد لسه مقفول")
              : (en ? "↩️ Review simulation — a lesson you reached" : "↩️ محاكاة مراجعة — درس وصلت له")}
          {" · "}{lessonTitle}
        </span>
        <label htmlFor="live-sim-lesson-picker" className="text-xs font-extrabold text-[var(--dim)]">
          {en ? "Lesson simulations" : "محاكاة الدروس"}
        </label>
        <select
          id="live-sim-lesson-picker"
          aria-label={en ? "Choose a reached lesson simulation; unreached lessons are locked" : "اختر محاكاة درس وصلت له؛ الدروس اللي لسه موصلتلهاش مقفولة"}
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

      <p className="mb-3 text-sm leading-relaxed text-[var(--dim)]">
        {en ? model.subtitleEn : model.subtitle}
        {" — "}
        {en
          ? <>the element to watch here is <b className="text-[var(--text)]">«{focusNode.labelEn}»</b>. Change the inputs below and run the process: the queues, the time and the quality answer you immediately.</>
          : <>العنصر اللي تركز عليه هنا هو <b className="text-[var(--text)]">«{focusNode.label}»</b>. غيّر الإدخالات اللي تحت وشغّل العملية: الطوابير والوقت والجودة هيردّوا عليك فورًا.</>}
      </p>

      {/* Inputs the student controls */}
      <div className="mb-3 grid gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface2)] p-3 sm:grid-cols-3">
        {sliderRow(
          "sim-input-count",
          en ? `Elements entering «${stageLabel(0)}»` : `عدد العناصر اللي هتدخل «${stageLabel(0)}»`,
          inputCount, 4, 24, 2,
          (v) => { setInputCount(v); reset(v); },
          en ? "elements" : "عنصر",
        )}
        {sliderRow(
          "sim-entry-rate",
          en ? "Entry rate per tick" : "معدل الدخول في كل نبضة",
          entryRate, 1, 4, 1, setEntryRate,
          en ? "/ tick" : "/ نبضة",
        )}
        {sliderRow(
          "sim-capacity",
          en ? "Each stage handles per tick" : "كل مرحلة بتعالج في النبضة",
          capacity, 1, 4, 1, setCapacity,
          en ? "/ tick" : "/ نبضة",
        )}
        <div className="flex flex-wrap items-center gap-2 sm:col-span-3" role="group"
          aria-label={en ? "Lesson experiment controls" : "أزرار تجربة الدرس"}>
          {model.controls.map((control, i) => {
            const on = controlOn[i as 0 | 1];
            return (
              <button
                key={control.key}
                type="button"
                onClick={() => toggleControl(i as 0 | 1)}
                aria-pressed={on}
                aria-label={`${en ? control.labelEn : control.label}: ${on ? (en ? "on" : "شغّال") : (en ? "off" : "مقفول")}`}
                className={`rounded-full border px-4 py-2 text-sm font-extrabold transition-all ${on
                  ? "border-[var(--green)] bg-[var(--accent-soft)] text-[var(--green)]"
                  : "border-[var(--red)] bg-[var(--red-soft)] text-[var(--red)]"}`}
              >
                {on ? "🟢" : "🔴"} {en ? control.labelEn : control.label}: {on ? (en ? "on" : "شغّال") : (en ? "off" : "مقفول")}
              </button>
            );
          })}
          <span className="text-[11px] font-semibold text-[var(--dim)]">
            {en ? "Flip one mid-run and watch the flow answer." : "اقفل أي زر وهي شغّالة وشوف التدفق هيرد إزاي."}
          </span>
        </div>
        <p className="text-xs font-bold leading-relaxed text-[var(--amber)] sm:col-span-3" role="status">
          {prediction}
        </p>
      </div>

      {/* The process itself: input pool → lesson stages → finished */}
      <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6"
        role="group" aria-label={en ? "The lesson process, stage by stage" : "عملية الدرس مرحلة مرحلة"}>
        <div className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)] p-3 text-center">
          <span className="text-2xl" aria-hidden>📥</span>
          <p className="mt-1 text-[11px] font-extrabold leading-tight">{en ? "Waiting to enter" : "مستنيين الدخول"}</p>
          {dots(sim.pool, "bg-[var(--sky)]")}
          <p className="text-xs font-black">{sim.pool}</p>
        </div>
        {stages.map((s, i) => {
          const q = sim.queues[i] ?? 0;
          const isBottleneck = q > 0 && i === bottleneckIdx && !finished;
          const isBlockedStage = blockedNow && i === failStageIdx;
          return (
            <div key={`${s.label}-${i}`}
              className={`rounded-2xl border-2 p-3 text-center transition-all duration-500 ${isBlockedStage
                ? "border-[var(--red)] bg-[var(--red-soft)]"
                : isBottleneck
                  ? "border-[var(--gold)] bg-[var(--amber-soft)]"
                  : "border-[var(--border)] bg-[var(--surface)]"}`}>
              <span className="text-2xl" aria-hidden>{isBlockedStage ? "⛔" : s.icon}</span>
              <p className="mt-1 text-[11px] font-extrabold leading-tight" dir="auto">
                {i + 1}. {en ? s.labelEn : s.label}
              </p>
              {dots(q, isBlockedStage ? "bg-[var(--red)]" : "bg-[var(--gold)]")}
              <p className="text-xs font-black">
                {q} {en ? "inside" : "جوّه"}
                {isBottleneck && !isBlockedStage ? (en ? " · bottleneck" : " · عنق الزجاجة") : ""}
                {isBlockedStage ? (en ? " · stopped" : " · واقفة") : ""}
              </p>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[var(--surface2)]" aria-hidden>
                <div className={`h-full rounded-full transition-all duration-500 ${isBlockedStage ? "bg-[var(--red)]" : "bg-[linear-gradient(90deg,#34d399,#f5c542)]"}`}
                  style={{ width: `${inputCount ? Math.min(100, (q / inputCount) * 100) : 0}%` }} />
              </div>
            </div>
          );
        })}
        <div className={`rounded-2xl border-2 p-3 text-center transition-all duration-500 ${finished
          ? "border-[var(--green)] bg-[var(--accent-soft)]"
          : "border-dashed border-[var(--border)] bg-[var(--surface)]"}`}>
          <span className="text-2xl" aria-hidden>{finished ? "🏁" : "📤"}</span>
          <p className="mt-1 text-[11px] font-extrabold leading-tight">{en ? "Finished" : "خلّصوا"}</p>
          {dots(sim.done, "bg-[var(--green)]")}
          <p className="text-xs font-black">{sim.done} / {inputCount}</p>
        </div>
      </div>

      {/* Live meters */}
      <div className="mt-3 grid grid-cols-2 gap-2 text-center sm:grid-cols-4" role="status"
        aria-label={en ? "Simulation meters" : "عدادات المحاكاة"}>
        {[
          [en ? "Tick" : "النبضة", String(sim.tick)],
          [en ? "Still inside" : "لسه جوّه العملية", String(waiting)],
          [en ? "Finished" : "خلّصوا", `${sim.done} / ${inputCount}`],
          [en ? "Quality" : "الجودة", `${quality}٪`],
        ].map(([label, value]) => (
          <div key={label} className="rounded-2xl bg-[var(--surface2)] px-2 py-2.5">
            <p className="text-base font-black text-[var(--gold)]">{value}</p>
            <p className="text-[11px] font-extrabold text-[var(--dim)]">{label}</p>
          </div>
        ))}
      </div>

      <div className="mt-3 rounded-2xl bg-[var(--surface2)] px-4 py-3" aria-live="polite">
        <p className={`text-sm font-extrabold leading-relaxed ${finished ? "text-[var(--green)]" : blockedNow ? "text-[var(--red)]" : ""}`}>
          {outcome}
        </p>
        {sim.log.length > 0 && (
          <ol className="mt-2 space-y-1" aria-label={en ? "What just happened" : "إيه اللي حصل"}>
            {sim.log.map((entry, i) => (
              <li key={`${entry}-${i}`} className={`text-xs leading-relaxed ${i === 0 ? "font-extrabold" : "text-[var(--dim)]"}`}>
                {entry}
              </li>
            ))}
          </ol>
        )}
      </div>

      {/* Transport controls */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button type="button" disabled={finished}
          onClick={() => setPlaying((p) => !p)}
          aria-label={playing
            ? (en ? "Pause the simulation" : "إيقاف المحاكاة مؤقتًا")
            : (en ? "Play the simulation" : "تشغيل المحاكاة")}
          className="btn-gold rounded-full px-6 py-2.5 text-sm disabled:opacity-50">
          {playing ? (en ? "⏸️ Pause" : "⏸️ إيقاف مؤقت") : (en ? "▶ Play" : "▶ تشغيل")}
        </button>
        <button type="button" disabled={finished || playing} onClick={stepOnce}
          aria-label={en ? "Step one tick" : "خطوة واحدة — نبضة واحدة"}
          className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-5 py-2.5 text-sm font-extrabold disabled:opacity-50">
          {en ? "⏭️ Step" : "⏭️ خطوة"}
        </button>
        <button type="button" onClick={() => reset()}
          aria-label={en ? "Reset the simulation" : "إعادة المحاكاة من الأول"}
          className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-5 py-2.5 text-sm font-extrabold">
          {en ? "↺ Reset" : "↺ من الأول"}
        </button>
        <label htmlFor="sim-speed" className="ms-auto text-xs font-extrabold text-[var(--dim)]">
          {en ? "Speed" : "السرعة"}
        </label>
        <select id="sim-speed" value={speedKey}
          aria-label={en ? "Simulation speed" : "سرعة المحاكاة"}
          onChange={(e) => setSpeedKey(e.target.value as (typeof SPEEDS)[number]["key"])}
          className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-bold text-[var(--text)]">
          {SPEEDS.map((s) => (
            <option key={s.key} value={s.key}>{en ? s.en : s.ar}</option>
          ))}
        </select>
      </div>
    </div>
  );
}
