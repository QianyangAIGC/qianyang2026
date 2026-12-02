const response = await fetch("http://localhost:3000/api/dev/acceptance/reset", {
  method: "POST",
  headers: { "x-dev-acceptance": "local-cli" },
});
const body = await response.json().catch(() => ({}));
if (!response.ok) {
  console.error(body.error?.message ?? "验收数据重置失败；请先启动 pnpm dev。");
  process.exit(1);
}
console.log("本地验收数据已重置。使用 pnpm acceptance:credentials 在本机查看临时密码。");
