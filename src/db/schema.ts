import { sqliteTable, text, integer, real, uniqueIndex, index } from "drizzle-orm/sqlite-core";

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
    lastSantaChatNotifiedAt: integer("last_santa_chat_notified_at"),
    lastRecipientChatNotifiedAt: integer("last_recipient_chat_notified_at"),
    lastWishlistNotifiedAt: integer("last_wishlist_notified_at"),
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

export const wishlistItems = sqliteTable(
  "wishlist_items",
  {
    id: text("id").primaryKey(),
    telegramUserId: text("telegram_user_id"),
    participantId: text("participant_id").references(() => participants.id, {
      onDelete: "cascade",
    }),
    url: text("url"),
    title: text("title").notNull(),
    imageUrl: text("image_url"),
    priceAmount: real("price_amount"),
    priceCurrency: text("price_currency"),
    priceText: text("price_text"),
    comment: text("comment").notNull().default(""),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    index("wishlist_items_tg_user_idx").on(table.telegramUserId),
    index("wishlist_items_participant_idx").on(table.participantId),
  ]
);

export const eventWishlistItems = sqliteTable(
  "event_wishlist_items",
  {
    id: text("id").primaryKey(),
    eventId: text("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    participantId: text("participant_id")
      .notNull()
      .references(() => participants.id, { onDelete: "cascade" }),
    itemId: text("item_id")
      .notNull()
      .references(() => wishlistItems.id, { onDelete: "cascade" }),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("event_wishlist_participant_item_idx").on(
      table.participantId,
      table.itemId
    ),
    index("event_wishlist_event_idx").on(table.eventId),
  ]
);

export const botUsers = sqliteTable("bot_users", {
  telegramUserId: text("telegram_user_id").primaryKey(),
  updatesOptIn: integer("updates_opt_in", { mode: "boolean" })
    .notNull()
    .default(true),
  createdAt: integer("created_at").notNull(),
  lastSeenAt: integer("last_seen_at").notNull(),
});

export const announcements = sqliteTable("announcements", {
  id: text("id").primaryKey(),
  releaseId: text("release_id"),
  text: text("text").notNull(),
  createdByTelegramUserId: text("created_by_telegram_user_id").notNull(),
  status: text("status", { enum: ["DRAFT", "SENT", "CANCELLED"] })
    .notNull()
    .default("DRAFT"),
  sentCount: integer("sent_count").notNull().default(0),
  failedCount: integer("failed_count").notNull().default(0),
  createdAt: integer("created_at").notNull(),
  sentAt: integer("sent_at"),
});
