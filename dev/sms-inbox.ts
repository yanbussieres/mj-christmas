import { readFileSync } from "node:fs";
import type { Plugin } from "vite-plus";
import { z } from "zod";

const capture = z.strictObject({
  recipient: z.enum(["MJ", "Yan"]),
  appointment: z
    .strictObject({
      title: z.string().max(80),
      action: z.string().max(200),
      startsAt: z.int().min(0).max(8e15),
      durationMinutes: z.int().positive().max(4320),
    })
    .optional(),
  lastFour: z.string().regex(/^\d{4}$/),
  text: z.string().min(1).max(1000),
});

const loopback = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);
const localHost = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

export const smsInbox: Plugin = {
  name: "local-sms-inbox",
  apply: "serve",
  enforce: "pre",
  configureServer(server) {
    if (server.config.isProduction) throw new Error("Run the SMS inbox in development mode.");
    const messages: (z.infer<typeof capture> & { time: number })[] = [];
    const html = readFileSync("dev/sms-inbox.html");
    server.middlewares.use("/__dev/sms", async (req, res) => {
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("X-Frame-Options", "DENY");
      res.setHeader("X-Content-Type-Options", "nosniff");
      const end = (status: number) => {
        res.writeHead(status);
        res.end();
      };
      if (!loopback.has(req.socket.remoteAddress ?? "") || !localHost.test(req.headers.host ?? ""))
        return end(403);
      if (req.url !== "/") return end(404);
      const action = req.headers["x-sms-inbox"];
      if (req.headers["sec-fetch-site"] === "cross-site") return end(403);
      if (req.method === "GET") {
        if (action === "list") {
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify(messages));
        } else {
          res.setHeader("Content-Type", "text/html; charset=utf-8");
          res.end(html);
        }
        return;
      }
      if (
        req.method === "DELETE" &&
        action === "clear" &&
        (req.headers.origin === "http://" + req.headers.host ||
          req.headers.origin === "https://" + req.headers.host)
      ) {
        messages.length = 0;
        return end(204);
      }
      if (req.method !== "POST" || action !== "capture" || req.headers.origin) return end(403);
      try {
        let body = "";
        req.setEncoding("utf8");
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 4096) return end(413);
        }
        const data = capture.parse(JSON.parse(body));
        messages.unshift({ ...data, time: Date.now() });
        if (messages.length > 100) messages.pop();
        end(204);
      } catch {
        end(400);
      }
    });
  },
};
