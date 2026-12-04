import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig(async () => {
  const migrations = await readD1Migrations("./migrations");
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: "./wrangler.jsonc" },
        miniflare: {
          bindings: {
            VAPI_SECRET: "test-secret",
            SHARED_MAILBOX: "office@brightwell.example",
            TRANSFER_NUMBER: "+17145550100",
            GRAPH_TENANT_ID: "t",
            GRAPH_CLIENT_ID: "c",
            GRAPH_CLIENT_SECRET: "s",
            TEST_MIGRATIONS: migrations,
          },
        },
      }),
    ],
    test: { setupFiles: ["./test/setup.ts"] },
  };
});
