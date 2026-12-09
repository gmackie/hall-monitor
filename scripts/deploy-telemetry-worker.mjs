// Checks the telemetry receiver's bundle and posture. It is a DRY RUN ONLY gate (HM-21): there is no
// live-deploy path in this script, because the receiver must not be deployed or enrolled until its
// retention and enrolment are separately approved. CI runs it next to the evaluator bundle check.
//
//   node scripts/deploy-telemetry-worker.mjs --dry-run
//
// It fails if the configuration stops being internal-only (a route, workers.dev, a service or
// storage binding it should not have) or if the bundle no longer contains the aggregate store.
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

const { values } = parseArgs({ options: { "dry-run": { type: "boolean" } } });
if (!values["dry-run"]) {
  console.error("deploy-telemetry-worker.mjs only supports --dry-run: the receiver is not deployed by this repository's tooling yet.");
  process.exit(2);
}

const worker = resolve(import.meta.dirname, "..", "apps", "telemetry-worker");
execFileSync("pnpm", ["exec", "cf", "build"], { cwd: worker, stdio: "inherit" });
const output = join(worker, ".cloudflare", "output", "v1", "workers", "default");
const config = JSON.parse(readFileSync(join(output, "worker.config.json"), "utf8"));

const problems = [];
if (config.workersDev !== false) problems.push("workersDev must be false");
if (config.previewUrls !== false) problems.push("previewUrls must be false");
if (config.observability?.enabled !== false) problems.push("observability must be disabled");
for (const key of ["domains", "triggers", "assets", "tailConsumers", "logpush"]) {
  if (config[key] !== undefined) problems.push(`${key} must not be configured`);
}
const env = config.env ?? {};
const store = env.AGGREGATES;
if (Object.keys(env).length !== 1 || store?.type !== "durable-object" ||
    store.worker !== config.name || store.exportName !== "TelemetryAggregateStore") {
  problems.push("the only binding must be the AGGREGATES Durable Object (TelemetryAggregateStore)");
}
const declaration = config.exports?.TelemetryAggregateStore;
if (declaration?.type !== "durable-object" || declaration.storage !== "sqlite") {
  problems.push("TelemetryAggregateStore must be a SQLite-backed Durable Object class");
}
if (problems.length > 0) {
  console.error(`telemetry receiver configuration is not internal-only:\n- ${problems.join("\n- ")}`);
  process.exit(1);
}

execFileSync("pnpm", ["exec", "cf", "deploy", "--dry-run", "--prebuilt"], { cwd: worker, stdio: "inherit" });
const bundleDir = join(output, "bundle");
const bundle = readdirSync(bundleDir).filter((name) => name.endsWith(".js") || name.endsWith(".mjs"));
const text = bundle.map((name) => readFileSync(join(bundleDir, name), "utf8")).join("\n");
for (const needle of ["TelemetryAggregateStore", "hall-monitor-telemetry-v2", "hall-monitor-telemetry-ack-v2", "hall-monitor-telemetry-v1"]) {
  if (!text.includes(needle)) {
    console.error(`telemetry receiver bundle is missing ${needle}`);
    process.exit(1);
  }
}
console.log(`telemetry receiver bundle ok (${bundle.length} module(s)); nothing was deployed`);
