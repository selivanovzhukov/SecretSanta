import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { db, ensureDbInitialized } from "@/db";
import { events, participants } from "@/db/schema";
import { generateAdminToken, generateSlug, hashAdminToken } from "@/lib/auth";
import { jsonError } from "@/lib/api-helpers";

export async function POST(request: Request) {
  try {
    await ensureDbInitialized();
    const body = await request.json();

    const title = typeof body.title === "string" ? body.title.trim() : "";
    if (!title || title.length > 100) {
      return jsonError("Вкажіть коректну назву події (до 100 символів)");
    }

    const description =
      typeof body.description === "string" ? body.description.trim().slice(0, 1000) : "";
    const budget =
      typeof body.budget === "string" ? body.budget.trim().slice(0, 100) : "";
    const eventDate =
      typeof body.eventDate === "string" ? body.eventDate.trim().slice(0, 100) : "";
    const location =
      typeof body.location === "string" ? body.location.trim().slice(0, 120) : "";
    const allowSelfRegister =
      typeof body.allowSelfRegister === "boolean" ? body.allowSelfRegister : true;
    const enableWishlist =
      typeof body.enableWishlist === "boolean" ? body.enableWishlist : true;
    const enableChat =
      typeof body.enableChat === "boolean" ? body.enableChat : true;
    const organizerName =
      typeof body.organizerName === "string" ? body.organizerName.trim().slice(0, 60) : "";

    const eventId = crypto.randomUUID();
    const slug = generateSlug(title);
    const adminToken = generateAdminToken();
    const adminTokenHash = hashAdminToken(adminToken);
    const now = Date.now();

    await db.insert(events).values({
      id: eventId,
      slug,
      title,
      description,
      budget,
      eventDate,
      location,
      allowSelfRegister,
      enableWishlist,
      enableChat,
      status: "OPEN",
      adminTokenHash,
      createdAt: now,
    });

    if (organizerName) {
      await db.insert(participants).values({
        id: crypto.randomUUID(),
        eventId,
        name: organizerName,
        pinHash: null,
        wishlist: "",
        createdAt: now,
      });
    }

    return NextResponse.json({ slug, adminToken }, { status: 201 });
  } catch (err) {
    console.error("POST /api/events error:", err);
    return jsonError("Не вдалося створити подію", 500);
  }
}
