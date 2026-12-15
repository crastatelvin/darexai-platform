import { NextRequest, NextResponse } from "next/server";
import { getTenantContext, roleAtLeast, type Role, type TenantContext } from "./session";
import { logger } from "./logger";

export type { TenantContext };

type Handler = (
  req: NextRequest,
  ctx: TenantContext,
) => Promise<Response>;

/**
 * Auth guard for API route handlers.
 * Handler may return a streamed `Response` (agent chat) or `NextResponse`.
 * Optional `minRole` enforces workspace RBAC (member < admin < owner).
 */
export function withAuth(handler: Handler, opts?: { minRole?: Role }) {
  return async (req: NextRequest): Promise<Response> => {
    const ctx = await getTenantContext();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (opts?.minRole && !roleAtLeast(ctx.role, opts.minRole)) {
      return NextResponse.json(
        { error: `Requires ${opts.minRole} role or higher` },
        { status: 403 },
      );
    }
    try {
      return await handler(req, ctx);
    } catch (error) {
      logger.error({ err: error, path: req.nextUrl.pathname }, "API error");
      return NextResponse.json(
        { error: "Internal Server Error" },
        { status: 500 },
      );
    }
  };
}
