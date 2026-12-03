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
