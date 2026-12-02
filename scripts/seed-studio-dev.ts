import { loadEnvConfig } from "@next/env";
import { databaseOptions } from "../src/db/postgres";
import { connectStudioDatabase } from "../src/db/studio/client";
import { isolatedDatabaseUrl } from "../src/db/studio/isolated";
import { icons, projectCategories, projects, services, technologyModules } from "../src/db/studio/schema";
import { isStudioIconName } from "../src/lib/studio-icon-keys";

async function main() {
  loadEnvConfig(process.cwd());
  try {
    const url = isolatedDatabaseUrl("STUDIO_SEED_DATABASE_URL");
    const connection = connectStudioDatabase(databaseOptions({ ...process.env, STUDIO_DATABASE_URL: url }));
    try {
      await connection.db.transaction(async (tx) => {
        for (const [registryKey, label] of [["film", "影视"], ["box", "3D"], ["layers", "设计"]]) {
          if (!isStudioIconName(registryKey)) throw new Error("UNKNOWN_ICON");
          await tx.insert(icons).values({ registryKey, label }).onConflictDoNothing({ target: icons.registryKey });
        }
        await tx.insert(projectCategories).values({ slug: "demo-editorial", name: "开发示例 · 视觉", enabled: false })
          .onConflictDoNothing({ target: projectCategories.slug });
        await tx.insert(projects).values({ slug: "demo-material-study", title: "开发示例 · 材质测试" })
          .onConflictDoNothing({ target: projects.slug });
        await tx.insert(services).values({ slug: "demo-production-service", title: "开发示例 · 制作服务" })
          .onConflictDoNothing({ target: services.slug });
        await tx.insert(technologyModules).values({ slug: "demo-model-pipeline", title: "开发示例 · 模型流程" })
          .onConflictDoNothing({ target: technologyModules.slug });
      });
      console.log("Isolated Studio draft seeds prepared.");
    } finally {
      await connection.close();
    }
  } catch {
    console.error("Studio seed rejected or failed. Use an explicit local/test scratch database named studio_dev or studio_test (suffixes allowed).");
    process.exitCode = 1;
  }
}
void main();
