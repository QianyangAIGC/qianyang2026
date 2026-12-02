import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

try {
  const value = JSON.parse(
    await readFile(resolve(".local", "acceptance-credentials.json"), "utf8"),
  );
  console.log("仅供本机UAT，请勿复制到聊天、工单或Git：");
  for (const account of value.accounts ?? []) {
    console.log(`${account.label}: 用户名=${account.username}  临时密码=${account.password}`);
  }
  console.log("学生入口请从 http://localhost:3000/dev/acceptance 打开。");
} catch {
  console.error("尚未生成验收凭据。请先配置测试数据库并运行 pnpm acceptance:reset。");
  process.exit(1);
}
