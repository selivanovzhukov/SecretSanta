import { NextResponse } from "next/server";
import { getSessionCookieName } from "@/lib/auth";

export async function POST(
  _request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const response = NextResponse.json({ ok: true });
  response.cookies.delete(getSessionCookieName(slug));
  return response;
}
