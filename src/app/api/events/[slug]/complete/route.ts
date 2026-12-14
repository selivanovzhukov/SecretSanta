import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { events } from "@/db/schema";
import { jsonError, requireAdmin } from "@/lib/api-helpers";

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const auth = await requireAdmin(request, slug);
  if ("error" in auth) return auth.error;

  if (auth.event.status === "OPEN") {
    return jsonError(
      "Не можна завершити подію до проведення жеребкування",
      400
    );
  }
  if (auth.event.status === "COMPLETED") {
    return jsonError("Подію вже завершено", 400);
  }

  let showReportToParticipants = auth.event.showReportToParticipants;
  try {
    const body = await request.json().catch(() => null);
    if (body && typeof body.showReportToParticipants === "boolean") {
      showReportToParticipants = body.showReportToParticipants;
    }
  } catch {
    // Empty body is fine
  }

  await db
    .update(events)
    .set({
      status: "COMPLETED",
      showReportToParticipants,
    })
    .where(eq(events.id, auth.event.id));

  return NextResponse.json({ ok: true, showReportToParticipants });
}
