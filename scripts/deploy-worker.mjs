// Deploys apps/worker by hand with `cf deploy`, uploading the Worker's per-deployment
// configuration with the new version. ForgeGraph's production deploy does the same with its own
// steps (see .forgegraph.yaml); CI runs this with --dry-run to check the bundle.
//
// The issuer keys, policy overlays, tenant modes and AI Gateway ID differ per deployment, so they
// are not in cloudflare.config.ts, whose `vars` every deploy would overwrite. They are Worker secrets
// instead, which a deploy never deletes. Each one set in this process's environment is uploaded
// with the version (`--secrets-file`, applied additively); one left unset keeps its current value.
//
//   node scripts/deploy-worker.mjs [--domain <hostname>] [--dry-run]
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

const SECRETS = ["HM_DIGEST_KEY", "HM_TRUSTED_ISSUERS", "HM_POLICY_OVERLAYS", "HM_TENANT_MODES", "HM_AI_GATEWAY_ID", "HM_DECISION_PACK", "HM_GOVERNANCE", "HM_GOVERNANCE_ACCOUNT_ID", "HM_GOVERNANCE_WORKER_NAME", "HM_TELEMETRY_ENABLED", "HM_TELEMETRY_TENANTS", "HM_TELEMETRY_V2_ENABLED", "HM_TELEMETRY_V2_TENANTS", "HM_TELEMETRY_V2_RETENTION", "HM_TELEMETRY_OUTBOX_MAX_ROWS", "HM_TELEMETRY_OUTBOX_MAX_BYTES", "HM_TELEMETRY_RETRY_HORIZON_SECONDS"];

const { values } = parseArgs({ options: { domain: { type: "string", multiple: true }, "dry-run": { type: "boolean" } } });

const secrets = Object.fromEntries(SECRETS.flatMap((name) => (process.env[name] ? [[name, process.env[name]]] : [])));
const digestKey = secrets.HM_DIGEST_KEY;
if (digestKey !== undefined && digestKey.length < 32) throw new Error("HM_DIGEST_KEY must be at least 32 characters");
for (const name of ["HM_TRUSTED_ISSUERS", "HM_POLICY_OVERLAYS", "HM_TENANT_MODES", "HM_DECISION_PACK", "HM_GOVERNANCE", "HM_TELEMETRY_TENANTS", "HM_TELEMETRY_V2_TENANTS", "HM_TELEMETRY_V2_RETENTION"]) {
  if (secrets[name] === undefined) continue;
  try {
    JSON.parse(secrets[name]);
  } catch {
    throw new Error(`${name} is not valid JSON`);
  }
}
console.log(`uploading secrets: ${Object.keys(secrets).join(", ") || "none (existing values kept)"}`);

const worker = resolve(import.meta.dirname, "..", "apps", "worker");
const dir = mkdtempSync(join(tmpdir(), "hm-deploy-"));
const secretsFile = join(dir, "secrets.json");
writeFileSync(secretsFile, JSON.stringify(secrets), { mode: 0o600 });
try {
  const args = ["exec", "cf", "deploy", "--secrets-file", secretsFile];
  if (values["dry-run"]) args.push("--dry-run");
  const env = { ...process.env };
  if (values.domain?.length) env.HALL_MONITOR_DEPLOY_DOMAINS = JSON.stringify(values.domain);
  execFileSync("pnpm", args, { cwd: worker, stdio: "inherit", env });
} finally {
  rmSync(dir, { recursive: true, force: true });
}
