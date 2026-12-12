import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";

/** RFC 9457 problem details. `code` is a stable machine-readable identifier. */
export interface Problem {
  type: string;
  title: string;
  status: number;
  code: string;
  detail?: string;
  requestId?: string;
}

export function problem(
  c: Context,
  status: ContentfulStatusCode,
  code: string,
  title: string,
  detail?: string,
): Response {
  const body: Problem = {
    type: `https://hara.app/problems/${code}`,
    title,
    status,
    code,
    ...(detail === undefined ? {} : { detail }),
    requestId: c.get("requestId"),
  };
  return c.json(body, status, { "content-type": "application/problem+json" });
}
