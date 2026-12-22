// Production start wrapper. Uses the host's PORT (Render, Railway, etc.) or 3000 locally.
// Runs `next start` directly through Node so it works the same on Linux, macOS and Windows.
import { spawn } from "node:child_process";
import path from "node:path";

const nextBin = path.join(process.cwd(), "node_modules", "next", "dist", "bin", "next");
const port = String(process.env.PORT || "3000");
const host = process.env.HOST || "0.0.0.0";

const child = spawn(process.execPath, [nextBin, "start", "-p", port, "-H", host], { stdio: "inherit" });
child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 0);
});
