import { defineEnv, email, string } from "void/env";

export default defineEnv({
  OWNER_EMAIL: email(),
  MJ_EMAIL: email(),
  ACCOUNT_SETUP_TOKEN: string().optional(),
});
