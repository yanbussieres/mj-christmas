import { defineHandler } from "void";
import { requireAuth } from "void/auth";
import { env } from "void/env";
import { isAllowedEmail } from "../../server/auth-policy";
import app from "../../worker/index";

const handler = defineHandler((context) => {
  const user = requireAuth(context);
  if (!isAllowedEmail(user.email, env))
    return context.json({ error: "Ce site est réservé à MJ et Yan." }, 403);
  return app.fetch(context.req.raw, context.env, context.executionCtx);
});

export const GET = handler;
export const POST = handler;
export const PUT = handler;
