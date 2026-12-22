import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Capture Astro's public resolved-route integration hook. Astro 6+ removed
 * routes from astro:build:done; astro:routes:resolved is the supported source.
 */
export default function adminRouteInventory() {
  let projectRoot;

  return {
    name: "sa-opportunity-admin-route-inventory",
    hooks: {
      "astro:config:setup": ({ config }) => {
        projectRoot = fileURLToPath(config.root);
      },
      "astro:routes:resolved": async ({ routes }) => {
        if (!projectRoot || !Array.isArray(routes)) {
          throw new Error("Admin route inventory hook received invalid project routes");
        }

        const inventory = {
          formatVersion: 1,
          source: "astro:routes:resolved",
          routes: routes.map((route) => ({
            pattern: route.pattern,
            entrypoint: route.entrypoint,
            origin: route.origin,
            type: route.type,
            isPrerendered: route.isPrerendered,
          })),
        };

        const outputDirectory = join(projectRoot, ".astro");
        await mkdir(outputDirectory, { recursive: true });
        await writeFile(
          join(outputDirectory, "admin-route-inventory.json"),
          `${JSON.stringify(inventory, null, 2)}\n`,
          "utf8",
        );
      },
    },
  };
}
