import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { participants } from "@/db/schema";
import {
  getEventBySlug,
  jsonError,
  validatePinFormat,
} from "@/lib/api-helpers";
import {
  getSessionCookieName,
  getSessionCookieOptions,
  hashPin,
  signSessionToken,
  verifyAdminToken,
} from "@/lib/auth";

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const event = await getEventBySlug(slug);
  if (!event) {
    return jsonError("Подію не знайдено", 404);
  }

  if (event.status !== "OPEN") {
    return jsonError("Жеребкування вже проведено, додавати учасників не можна", 400);
  }

  const adminToken = request.headers.get("x-admin-token");
  const isAdmin = verifyAdminToken(adminToken, event.adminTokenHash);

  if (!isAdmin && !event.allowSelfRegister) {
    return jsonError("Самостійна реєстрація вимкнена організатором", 403);
  }

  try {
    const body = await request.json();
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name || name.length > 60) {
      return jsonError("Вкажіть ім'я учасника (до 60 символів)");
    }

    const [existing] = await db
      .select({ id: participants.id })
      .from(participants)
      .where(
        and(eq(participants.eventId, event.id), eq(participants.name, name))
      );

    if (existing) {
      return jsonError("Учасник із таким ім'ям уже є у списку", 409);
    }

    let pinHash: string | null = null;
    if (body.pin !== undefined && body.pin !== "") {
      const validPin = validatePinFormat(body.pin);
      if (!validPin) {
        return jsonError("PIN-код має містити від 4 до 8 символів");
      }
      pinHash = hashPin(validPin);
    }

    const id = crypto.randomUUID();
    await db.insert(participants).values({
      id,
      eventId: event.id,
      name,
      pinHash,
      wishlist: "",
      createdAt: Date.now(),
    });

    const response = NextResponse.json(
      {
        participant: {
          id,
          name,
          hasPin: Boolean(pinHash),
          hasWishlist: false,
        },
      },
      { status: 201 }
    );

    // If self-registering with a PIN, log the participant in immediately (session-only cookie)
    if (!isAdmin && pinHash) {
      const token = signSessionToken(slug, id, "pin");
      response.cookies.set(
        getSessionCookieName(slug),
        token,
        getSessionCookieOptions({ persistent: false })
      );
    }

    return response;
  } catch (err) {
    console.error("POST /api/events/[slug]/participants error:", err);
    return jsonError("Не вдалося додати учасника", 500);
  }
}
