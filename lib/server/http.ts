import "server-only";
import { NextResponse } from "next/server";

export const json = (data: unknown, init?: number | ResponseInit) =>
  NextResponse.json(data, typeof init === "number" ? { status: init } : init);

export function fail(e: unknown) {
  console.error(e);
  const msg = e instanceof Error ? e.message : "Something went wrong";
  return json({ error: msg }, 500);
}
