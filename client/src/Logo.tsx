// Platform logo (Mai, 2026-12-19 — «اعمل للمنصة لوجو وتبقه عليها»):
// the generated royal cream/gold emblem — robot in a graduation cap
// holding a book inside a gold plaque, «أكاديمية ICT» lettered under
// it. One shared component so the same mark sits on the entry panel
// (large) and in every signed-in interface header (small: student,
// supervising teacher, parent, teacher content). The name lives in
// the logo itself, so no separate name text sits beside it.
import logoUrl from "./assets/ict-academy-logo.webp";

export function PlatformLogo({ className = "h-11 w-11" }: { className?: string }) {
  return (
    <img
      src={logoUrl}
      alt="شعار أكاديمية ICT"
      width={800}
      height={800}
      draggable={false}
      className={`shrink-0 select-none rounded-[22%] object-cover shadow-[0_6px_18px_rgba(146,104,18,0.28)] ring-1 ring-[rgba(198,150,44,0.55)] ${className}`}
    />
  );
}
