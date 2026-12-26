import { defineConfig } from "vite-plus";
import { voidPlugin } from "void";
import { smsInbox } from "./dev/sms-inbox";

export default defineConfig({
  // The unit tests mock Void bindings and do not need a development server.
  plugins: process.env.VITEST ? [] : [smsInbox, voidPlugin()],
  environments: {
    client: {
      build: {
        rolldownOptions: {
          input: { main: "index.html", montage: "montage/index.html" },
        },
      },
    },
  },
  staged: {
    "*": "vp check --fix",
  },
  fmt: {},
  lint: {
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    rules: { "vite-plus/prefer-vite-plus-imports": "error" },
    options: { typeAware: true, typeCheck: true },
  },
});
