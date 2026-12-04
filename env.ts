import { defineEnv, email, string } from "void/env";

export default defineEnv({
  OWNER_EMAIL: email(),
  MJ_EMAIL: email(),
  VAPID_PUBLIC_KEY: string().optional(),
  VAPID_PRIVATE_KEY: string().optional(),
  ACCOUNT_SETUP_TOKEN: string().optional(),
});
