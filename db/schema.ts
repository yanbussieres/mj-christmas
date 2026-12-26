import { hosts } from "../shared/booking";
import { sql } from "void/db";
import {
  integer,
  primaryKey,
  sqliteTable,
  sqliteTrigger,
  text,
  type SQLiteTriggerRows,
} from "void/schema-d1";

export const videoPlays = sqliteTable(
  "suspension_plays",
  {
    viewer: text("viewer", { enum: hosts }).notNull(),
    playback: text("playback").notNull(),
    startedAt: integer("started_at").notNull(),
    completedAt: integer("completed_at"),
  },
  (table) => [primaryKey({ columns: [table.viewer, table.playback] })],
);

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

// Transaction history only. Never copy the invitation token, note or private answers.
export const bookingSubmissions = sqliteTable("booking_submissions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  submittedAt: integer("submitted_at").notNull(),
  participant: text("participant", { enum: hosts }).notNull(),
  startsAt: integer("starts_at").notNull(),
  action: text("action", { enum: ["confirm", "reschedule"] }).notNull(),
  outcome: text("outcome", {
    enum: ["confirmed", "waiting", "moved", "unchanged", "stale", "unavailable", "closed"],
  }).notNull(),
  movedTo: integer("moved_to"),
});

// Every appointment occupies both calendars. Contact details live only in server configuration.
export const bookings = sqliteTable("bookings", {
  startsAt: integer("starts_at").primaryKey(),
  // Existing invitations retain their original half hour. New durations are validated by the API.
  durationMinutes: integer("duration_minutes").notNull().default(30),
  host: text("host", { enum: hosts }).notNull(),
  token: text("token").notNull().unique(),
  hostToken: text("host_token").notNull().unique(),
  hostProtection: integer("host_protection", { mode: "boolean" }),
  guestProtection: integer("guest_protection", { mode: "boolean" }),
  note: text("note").notNull(),
  awaiting: text("awaiting", { enum: ["guest", "host", "none"] })
    .notNull()
    .default("guest"),
  reminder: integer("reminder", { mode: "boolean" }).notNull(),
  remindAt: integer("remind_at"),
  // Zero until the cutoff. A claim postpones retries, and null means sent.
  guestFinalAt: integer("guest_final_at").default(0),
  hostFinalAt: integer("host_final_at").default(0),
});

// Adjacent bookings are allowed. A rescheduled booking must not conflict with itself.
function overlapsBooking(rows: SQLiteTriggerRows<typeof bookings, "insert" | "update">) {
  const { NEW } = rows;
  const excludeSelf =
    "OLD" in rows ? sql`${bookings.startsAt} <> ${rows.OLD.startsAt} AND ` : sql.empty();
  return sql`EXISTS (
    SELECT 1 FROM ${bookings}
    WHERE ${excludeSelf}${bookings.startsAt} < ${NEW.startsAt} + ${NEW.durationMinutes} * 60000
      AND ${bookings.startsAt} + ${bookings.durationMinutes} * 60000 > ${NEW.startsAt}
  )`;
}

export const bookingsNoOverlapInsert = sqliteTrigger("bookings_no_overlap_insert", {
  on: bookings,
  timing: "before",
  event: "insert",
  when: overlapsBooking,
  run: () => sql`SELECT RAISE(IGNORE)`,
});

export const bookingsNoOverlapUpdate = sqliteTrigger("bookings_no_overlap_update", {
  on: bookings,
  timing: "before",
  event: "update",
  of: [bookings.startsAt, bookings.durationMinutes],
  when: overlapsBooking,
  run: () => sql`SELECT RAISE(IGNORE)`,
});

export const bookingProfiles = sqliteTable("booking_profiles", {
  host: text("host", { enum: hosts }).primaryKey(),
  name: text("name").notNull(),
  photo: text("photo"),
  smsConsentAt: integer("sms_consent_at"),
});

// Initial API responses include rejections that never get a Telnyx message ID.
export const smsReceipts = sqliteTable("sms_receipts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  attemptedAt: integer("attempted_at").notNull(),
  recipient: text("recipient", { enum: hosts }).notNull(),
  title: text("title").notNull(),
  statusCode: integer("status_code"),
  response: text("response", { mode: "json" }).$type<unknown>(),
});
