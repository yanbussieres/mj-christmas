import { integer, primaryKey, sqliteTable, text } from "void/schema-d1";

export const sudokuProgress = sqliteTable(
  "sudoku_progress",
  {
    visitorId: text("visitor_id").notNull(),
    difficulty: text("difficulty", { enum: ["easy", "medium"] }).notNull(),
    puzzle: text("puzzle").notNull(),
    solution: text("solution").notNull(),
    progress: text("progress").notNull(),
    revision: integer("revision").notNull().default(0),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.visitorId, table.difficulty] })],
);

export const restaurantRequests = sqliteTable("restaurant_requests", {
  requestId: text("request_id").primaryKey(),
  payload: text("payload").notNull(),
  status: text("status", { enum: ["sending", "sent", "delivery_unknown"] }).notNull(),
  providerMessageId: text("provider_message_id"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

// Existing sudoku_progress rows remain untouched. Each additional puzzle keeps
// its own progress and revision, including while another grid is being played.
export const sudokuLibrary = sqliteTable(
  "sudoku_library",
  {
    visitorId: text("visitor_id").notNull(),
    id: text("id").notNull(),
    difficulty: text("difficulty", { enum: ["easy", "medium"] }).notNull(),
    status: text("status", { enum: ["generating", "ready", "failed"] }).notNull(),
    puzzle: text("puzzle"),
    solution: text("solution"),
    progress: text("progress"),
    title: text("title"),
    description: text("description"),
    revision: integer("revision").notNull().default(0),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.visitorId, table.id] })],
);

export const pushSubscriptions = sqliteTable("push_subscriptions", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  sessionId: text("session_id").notNull(),
  subscription: text("subscription", { mode: "json" })
    .$type<import("web-push").PushSubscription>()
    .notNull(),
  lastEvent: text("last_event"),
  updatedAt: integer("updated_at").notNull(),
});
