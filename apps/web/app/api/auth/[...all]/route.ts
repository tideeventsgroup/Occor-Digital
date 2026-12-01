import { toNextJsHandler } from "better-auth/next-js";
import { NextResponse } from "next/server";
import { authMode } from "@/lib/env";
import { auth } from "@/lib/auth";

const notLive = () => NextResponse.json({ error: "Sign-in is in demo mode" }, { status: 404 });

export async function GET(req: Request) {
  return authMode === "live" ? toNextJsHandler(auth()).GET(req) : notLive();
}
export async function POST(req: Request) {
  return authMode === "live" ? toNextJsHandler(auth()).POST(req) : notLive();
}
