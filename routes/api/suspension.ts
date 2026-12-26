import { Buffer } from "node:buffer";
import { bodyLimit } from "hono/body-limit";
import { defineHandler } from "void";
import { and, db, eq, isNull, sql } from "void/db";
import { z } from "zod";
import { videoPlays } from "../../db/schema";
import { ownCalendar } from "../../server/booking-profiles";
import { sendPlaybackNotice } from "../../server/booking-sms";
import clip from "../../server/rendez-vous-suspended.mp4?inline";

// The client plays a private blob. Neither the public asset directory nor the
// client bundle may contain the video.
export const GET = defineHandler((c) => {
  c.header("Cache-Control", "private, no-store");
  c.header("Cross-Origin-Resource-Policy", "same-origin");
  if (!ownCalendar()) return c.text("Accès réservé.", 403);
  c.header("Content-Type", "video/mp4");
  return c.body(new Uint8Array(Buffer.from(clip.slice(clip.indexOf(",") + 1), "base64")));
});

const report = z.strictObject({
  playback: z.uuid(),
  event: z.enum(["start", "complete"]),
});

export const POST = defineHandler(bodyLimit({ maxSize: 512 }), async (c) => {
  c.header("Cache-Control", "private, no-store");
  const viewer = ownCalendar();
  if (
    !viewer ||
    c.req.header("Origin") !== new URL(c.req.url).origin ||
    c.req.header("Content-Type")?.split(";")[0] !== "application/json"
  )
    return c.text("Accès réservé.", 403);
  const data = report.safeParse(await c.req.json().catch(() => null));
  if (!data.success) return c.text("Lecture invalide.", 400);
  const { playback, event } = data.data;
  if (event === "complete") {
    await db
      .update(videoPlays)
      .set({ completedAt: Date.now() })
      .where(
        and(
          eq(videoPlays.viewer, viewer),
          eq(videoPlays.playback, playback),
          isNull(videoPlays.completedAt),
        ),
      );
  } else {
    const [created] = await db
      .insert(videoPlays)
      .values({ viewer, playback, startedAt: Date.now() })
      .onConflictDoNothing()
      .returning();
    if (created && viewer === "MJ") {
      // SQLite serializes inserts. Even simultaneous tabs can only have one first row.
      const first = await db
        .select({ playback: videoPlays.playback })
        .from(videoPlays)
        .where(eq(videoPlays.viewer, "MJ"))
        .orderBy(sql`rowid`)
        .limit(1)
        .get();
      if (first?.playback === playback) await sendPlaybackNotice();
    }
  }
  return c.body(null, 204);
});
