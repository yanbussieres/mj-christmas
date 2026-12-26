import { defineEnv, email, string } from "void/env";

export default defineEnv({
  OWNER_EMAIL: email(),
  MJ_EMAIL: email(),
  TELNYX_API_KEY: string().optional(),
  TELNYX_FROM_NUMBER: string().default("+14184315087"),
  MJ_SMS_NUMBER: string().optional(),
  OWNER_SMS_NUMBER: string().optional(),
  VAPID_PUBLIC_KEY: string().optional(),
  VAPID_PRIVATE_KEY: string().optional(),
  ACCOUNT_SETUP_TOKEN: string().optional(),
});
