import { execSync } from "node:child_process"
import { writeFileSync } from "node:fs"
execSync("npx tsc functions/earn/index.ts --target es2022 --module esnext --moduleResolution bundler --skipLibCheck --ignoreConfig --strict --outDir /tmp/earnjs", { stdio: "inherit" })
const m = await import("/tmp/earnjs/index.js")
const eq = (a,b,n)=>{ if(a!==b){console.error("FAIL",n,a,b);process.exit(1)} }
eq(m.levelFor(0),1,"lvl0"); eq(m.levelFor(50),2,"lvl50"); eq(m.levelFor(200),3,"lvl200")
eq(m.feeFor(1000000,1000),100000,"fee"); eq(m.feeFor(1,1000),1,"fee ceil")
eq(m.streakNext(10,11,3),4,"cont"); eq(m.streakNext(10,12,3),1,"reset"); eq(m.streakNext(11,11,3),3,"same")
eq(m.dayOf(86400*5+5),5,"day"); eq(m.weekOf(86400*4),1,"week"); eq(m.weekOf(86400*3),0,"week0"); eq(m.MISSIONS.length,7,"missions")
console.log("unit ok")
