// Typed RPC client. Types come straight from `server/src/actions.ts` — no
// codegen. `createActionClient` returns a proxy that POSTs `{action, args}`
// to `./actions` and returns the typed response.
//
// `import type { Actions }` is type-only by design: the client bundle never
// pulls in any server runtime (bun:sqlite, file APIs, etc.). With
// `verbatimModuleSyntax: true`, dropping `type` is a compile error.

import type { Actions } from "../../server/src/actions";
import { createActionClient } from "@hatch/space-sdk/client";

export type SessionAuth = {
  role: "student" | "teacher" | "parent";
  name: string;
  code: string;
  telegram: string;
};

const rawApi = createActionClient<typeof Actions>();

/* Session identity layer (pre-export audit, 2026-12-21): after a
   verified sign-in, every action call carries that session's own
   credentials unless the caller already supplied an explicit auth
   object. The server resolves the identity from these credentials
   on every request — there is no global "current student" for a
   second signed-in student to overwrite. Signing out (or the idle
   timeout) clears the session here immediately. */
let sessionAuth: SessionAuth | null = null;
export function setSessionAuth(auth: SessionAuth | null): void {
  sessionAuth = auth;
}

export const api = new Proxy(rawApi, {
  get(target, prop, receiver) {
    const value = Reflect.get(target, prop, receiver) as unknown;
    if (typeof value !== "function") return value;
    return (args: unknown = {}) => {
      if (
        sessionAuth
        && args !== null
        && typeof args === "object"
        && !Array.isArray(args)
        && !("auth" in (args as Record<string, unknown>))
      ) {
        return (value as (a: unknown) => unknown).call(target, {
          ...(args as Record<string, unknown>),
          auth: sessionAuth,
        });
      }
      return (value as (a: unknown) => unknown).call(target, args);
    };
  },
}) as typeof rawApi;

// Re-exported for convenience so client code can do
//
//     import { api, type ApiResponse } from "./api";
//     type Article = ApiResponse<typeof api, "listArticles">["articles"][number];
//
// They are also available directly from "@hatch/space-sdk/client".
export type { ApiRequest, ApiResponse } from "@hatch/space-sdk/client";
