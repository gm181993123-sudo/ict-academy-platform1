/* Scheduler-or-teacher guard for the scheduled trigger actions
   (pre-export audit residual, 2026-12-21): the alert triggers
   (sendScheduledExamReminders, sendScheduledLectureReminders,
   warmBridgeForReminders) and the all-students preparation trigger
   (prewarmExplanations scope "all") used to answer any caller —
   including a bare {} with no identity at all. They now run only
   for (a) the authorized scheduler, or (b) a verified supervising
   teacher.

   The runtime distinguishes scheduler invocations itself: when a
   schedule calls an action directly, ctx.viewer is the owner's
   LocalViewer with delegate === "schedule" (see the SDK's
   server-contract: "schedule" when a schedule calls the action
   directly, "agent" otherwise; a page session carries no delegate,
   and work done for a connection carries isOwner === false plus
   onBehalfOf). So no scheduler token in the cron args is needed
   and the live crons keep their exact existing args — {} for the
   alert/warm triggers, {scope:"all",…} for prewarm. A teacher
   pressing through with his own verified session credentials is
   the only other way in; students, parents, page sessions, agent
   calls and unauthenticated callers are refused before any window
   check, warm-up, sync or send can happen. */

export type ViewerLike = {
  source?: string;
  isOwner?: boolean;
  delegate?: string;
  onBehalfOf?: unknown;
} | null | undefined;

/** True only for the owner's own schedule calling the action directly. */
export function isAuthorizedScheduler(viewer: ViewerLike): boolean {
  return Boolean(
    viewer
    && viewer.source === "local"
    && viewer.isOwner === true
    && viewer.delegate === "schedule"
    && !viewer.onBehalfOf,
  );
}

/**
 * Refuses unless the caller is the authorized scheduler or the
 * injected teacher verification proves a supervising-teacher
 * identity. The scheduler path never consults teacher credentials,
 * so the existing crons (which carry none) keep working unchanged.
 */
export async function assertSchedulerOrTeacher(
  viewer: ViewerLike,
  verifyTeacher: () => Promise<boolean>,
): Promise<void> {
  if (isAuthorizedScheduler(viewer)) return;
  if (await verifyTeacher()) return;
  throw new Error("🔒 الإجراء المجدول ده للجدولة المعتمدة أو المعلم المشرف بس — مفيش تشغيل من غير هوية موثّقة.");
}
