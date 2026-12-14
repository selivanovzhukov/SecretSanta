import { sqliteTable, text, integer, uniqueIndex } from "drizzle-orm/sqlite-core";

export const events = sqliteTable("events", {
  id: text("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  budget: text("budget").notNull().default(""),
  eventDate: text("event_date").notNull().default(""),
  location: text("location").notNull().default(""),
  allowSelfRegister: integer("allow_self_register", { mode: "boolean" })
    .notNull()
    .default(true),
  enableWishlist: integer("enable_wishlist", { mode: "boolean" })
    .notNull()
    .default(true),
  enableChat: integer("enable_chat", { mode: "boolean" })
    .notNull()
    .default(true),
  showReportToParticipants: integer("show_report_to_participants", {
    mode: "boolean",
  })
    .notNull()
    .default(false),
  status: text("status", { enum: ["OPEN", "DRAWN", "COMPLETED"] })
    .notNull()
    .default("OPEN"),
  adminTokenHash: text("admin_token_hash").notNull(),
  adminTokenEnc: text("admin_token_enc"),
  creatorTelegramUserId: text("creator_telegram_user_id"),
  createdAt: integer("created_at").notNull(),
});

export const participants = sqliteTable(
  "participants",
  {
    id: text("id").primaryKey(),
    eventId: text("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    pinHash: text("pin_hash"),
    wishlist: text("wishlist").notNull().default(""),
    telegramUserId: text("telegram_user_id"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("participants_event_name_idx").on(table.eventId, table.name),
  ]
);

export const exclusions = sqliteTable(
  "exclusions",
  {
    id: text("id").primaryKey(),
    eventId: text("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    santaId: text("santa_id")
      .notNull()
      .references(() => participants.id, { onDelete: "cascade" }),
    recipientId: text("recipient_id")
      .notNull()
      .references(() => participants.id, { onDelete: "cascade" }),
  },
  (table) => [
    uniqueIndex("exclusions_unique_pair_idx").on(
      table.eventId,
      table.santaId,
      table.recipientId
    ),
  ]
);

export const assignments = sqliteTable(
  "assignments",
  {
    id: text("id").primaryKey(),
    eventId: text("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    santaId: text("santa_id")
      .notNull()
      .references(() => participants.id, { onDelete: "cascade" }),
    recipientId: text("recipient_id")
      .notNull()
      .references(() => participants.id, { onDelete: "cascade" }),
  },
  (table) => [
    uniqueIndex("assignments_event_santa_idx").on(table.eventId, table.santaId),
    uniqueIndex("assignments_event_recipient_idx").on(
      table.eventId,
      table.recipientId
    ),
  ]
);

export const messages = sqliteTable("messages", {
  id: text("id").primaryKey(),
  eventId: text("event_id")
    .notNull()
    .references(() => events.id, { onDelete: "cascade" }),
  assignmentId: text("assignment_id")
    .notNull()
    .references(() => assignments.id, { onDelete: "cascade" }),
  senderRole: text("sender_role", { enum: ["santa", "recipient"] }).notNull(),
  content: text("content").notNull(),
  createdAt: integer("created_at").notNull(),
});
