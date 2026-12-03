import { spawn } from "node:child_process";

const passedArgs = process.argv.slice(2);
const portIndex = passedArgs.indexOf("--port");
const port = portIndex >= 0 ? passedArgs[portIndex + 1] : "3000";

const child = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", "dev", "--hostname", "0.0.0.0", "--port", port],
  { stdio: "inherit" },
);

child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 0);
});
