import fs from "node:fs";
fs.rmSync("dist",{recursive:true,force:true});
fs.cpSync("out","dist/client",{recursive:true});
fs.cpSync(".openai","dist/.openai",{recursive:true});
fs.mkdirSync("dist/server",{recursive:true});
fs.copyFileSync("worker/index.js","dist/server/index.js");
fs.writeFileSync("dist/server/homepage.js","export default "+JSON.stringify(fs.readFileSync("out/index.html","utf8"))+";");
fs.writeFileSync("dist/server/wrangler.json",JSON.stringify({name:"lumio-marketplace",main:"index.js",compatibility_date:"2026-06-01",assets:{directory:"../client",binding:"ASSETS",run_worker_first:["/api/*"]}}));
