import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const cwd = fileURLToPath(new URL("../", import.meta.url));
const env = { ...process.env };
for (const name of [
  "DOCKER_HOST",
  "DOCKER_CONTEXT",
  "DOCKER_TLS",
  "DOCKER_TLS_VERIFY",
  "DOCKER_CERT_PATH",
  "COMPOSE_FILE",
  "COMPOSE_PROFILES",
  "COMPOSE_ENV_FILES",
])
  delete env[name];

const [action, flag] = process.argv.slice(2);
if (action === "preview") env.TRIP_BIND = "0.0.0.0";
else env.TRIP_BIND = "127.0.0.1";

function compose(...args) {
  const result = spawnSync(
    "docker",
    [
      "--host=unix:///var/run/docker.sock",
      "compose",
      "--env-file",
      "/dev/null",
      "-f",
      "compose.yaml",
      "-p",
      "trip-codex",
      ...args,
    ],
    { cwd, env, stdio: "inherit" },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
function start() {
  if (
    !existsSync(new URL("../node_modules/next/dist/bin/next", import.meta.url))
  )
    throw Error("먼저 Linux에서 npm ci를 실행하세요.");
  if (action === "preview") compose("up", "--abort-on-container-exit");
  else compose("up", "-d", "--wait", "--wait-timeout", "120");
}
switch (action) {
  case "preview":
  case "up":
    start();
    break;
  case "down":
    compose("down");
    break;
  case "reset":
    if (flag !== "--confirm")
      throw Error(
        "로컬 시험 데이터가 삭제됩니다. npm run env:reset -- --confirm 으로 확인하세요.",
      );
    compose("down", "--volumes");
    start();
    break;
  case "password":
    compose("exec", "-T", "app", "cat", "/local/login");
    break;
  case "test":
    compose("exec", "-T", "app", "node", "docker/smoke.mjs");
    compose("exec", "-T", "app", "npm", "test");
    break;
  default:
    throw Error("알 수 없는 개발 환경 명령입니다.");
}
