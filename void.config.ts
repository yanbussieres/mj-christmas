import { defineConfig } from "void/config";

export default defineConfig({
  target: "cloudflare",
  auth: { providers: ["email"] },
  email: { from: "Noël du campeur <cadeaux@camping.christmas>" },
  inference: { appType: "spa" },
  worker: {
    compatibility_date: "2026-11-30",
    compatibility_flags: ["nodejs_compat"],
  },
  cloudflare: {
    name: "mj-christmas",
    account_id: "8081f321e6bd77a3072e9e85069c1aaa",
    send_email: [{ name: "SEND_EMAIL", allowed_sender_addresses: ["cadeaux@camping.christmas"] }],
    vars: { __VOID_EMAIL_FROM: "Noël du campeur <cadeaux@camping.christmas>" },
    routes: [
      { pattern: "camping.christmas", custom_domain: true },
      { pattern: "www.camping.christmas", custom_domain: true },
    ],
    d1_databases: [
      {
        binding: "DB",
        database_name: "mj-christmas",
        database_id: "a5f159e9-18e4-428c-8afe-36a120e62a0f",
      },
    ],
  },
});
