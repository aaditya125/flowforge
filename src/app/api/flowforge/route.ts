import { NextResponse } from "next/server";
import { z } from "zod";
import { createClarifications, buildWorkflow } from "@/agent/orchestrator";

export const runtime = "nodejs";

const ProcessTextSchema = z.string().trim().min(20).max(20_000);
const RequestSchema = z.discriminatedUnion("stage", [
  z
    .object({
      stage: z.literal("clarify"),
      processText: ProcessTextSchema,
    })
    .strict(),
  z
    .object({
      stage: z.literal("build"),
      processText: ProcessTextSchema,
      clarifications: z
        .array(
          z
            .object({
              question: z.string().min(8).max(240),
              answer: z.string().trim().min(1).max(500),
            })
            .strict(),
        )
        .min(2)
        .max(3),
    })
    .strict(),
]);

const WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 12;
const requestCounts = new Map<string, { count: number; resetAt: number }>();

function takeRequestSlot(request: Request): boolean {
  const now = Date.now();
  const forwardedFor = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const key = request.headers.get("x-real-ip") ?? forwardedFor ?? "unknown";
  const current = requestCounts.get(key);

  if (!current || current.resetAt <= now) {
    if (requestCounts.size >= 1_000) {
      requestCounts.forEach((entry, ip) => {
        if (entry.resetAt <= now) requestCounts.delete(ip);
      });
    }
    if (requestCounts.size >= 1_000 && !requestCounts.has(key)) return false;
    requestCounts.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return true;
  }

  if (current.count >= MAX_REQUESTS_PER_WINDOW) return false;
  current.count += 1;
  return true;
}

export async function POST(request: Request) {
  if (!takeRequestSlot(request)) {
    return NextResponse.json(
      { error: "Too many requests. Please wait a minute and try again." },
      { status: 429, headers: { "Retry-After": "60" } },
    );
  }

  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return NextResponse.json({ error: "Unable to read the request body." }, { status: 400 });
  }

  if (rawBody.length > 30_000) {
    return NextResponse.json({ error: "The request is too large." }, { status: 413 });
  }

  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  const parsed = RequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Please provide process notes and complete all clarification answers." },
      { status: 400 },
    );
  }

  try {
    if (parsed.data.stage === "clarify") {
      const result = await createClarifications(parsed.data.processText);
      return NextResponse.json(result);
    }

    const result = await buildWorkflow(
      parsed.data.processText,
      parsed.data.clarifications,
    );
    return NextResponse.json(result);
  } catch (error) {
    console.error("FlowForge generation failed.", error);
    const isTimeout =
      error instanceof Error &&
      (error.name === "TimeoutError" || error.name === "AbortError");
    return NextResponse.json(
      {
        error: isTimeout
          ? "The generation took too long. Please try again."
          : "FlowForge couldn't complete that step. Please try again.",
      },
      { status: isTimeout ? 504 : 502 },
    );
  }
}
