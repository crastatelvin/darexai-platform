import { NextResponse } from "next/server";
import { db } from "@/lib/db";

// Fly.io liveness/readiness endpoint (no auth — reveals no internals).
export async function GET() {
  let dbStatus: "ok" | "down" = "down";
  try {
    await Promise.race([
      db.$queryRaw`SELECT 1`,
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("db timeout")), 2000),
      ),
    ]);
    dbStatus = "ok";
  } catch {
    dbStatus = "down";
  }
  const healthy = dbStatus === "ok";
  return NextResponse.json(
    {
      status: healthy ? "ok" : "degraded",
      db: dbStatus,
      timestamp: new Date().toISOString(),
      version: process.env.npm_package_version || "0.2.0",
    },
    { status: healthy ? 200 : 503 },
  );
}
