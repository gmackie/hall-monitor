# AI usage: the `AI` binding and the Babbit migration

Hall Monitor makes model calls only for the Clef classifier and the Clairic evaluator. Both go
through one `AI` binding on the evaluation Worker (`apps/worker`). This page lists every call, the
Workers that have the binding, and why the binding is **not yet** Babbit.

## Status

`env.AI` is still Cloudflare's Workers AI binding (`"ai": { "binding": "AI" }` in
[apps/worker/wrangler.jsonc](../../apps/worker/wrangler.jsonc)). Moving it to
[Babbit](https://git.forgegraf.com/gmackie/babbit) (the `babbit` Worker, entrypoint `AiBinding`)
is blocked by the three issues under [Blockers](#blockers). Until they are resolved, do not swap the
binding. Once it is Babbit, logs and dashboards for every call are at <https://babbit.gmac.io>.

## Workers and callers

| Worker | Deployed by | Has `AI` | Babbit `caller` (when migrated) |
|---|---|---|---|
| `hall-monitor` (production) | ForgeGraph stage `production`, `pnpm exec wrangler deploy --domain hall-monitor.gmac.io` in `apps/worker` | yes | `hall-monitor` |
| `hall-monitor-beta` | ForgeGraph stage `beta`, `pnpm exec wrangler deploy --name hall-monitor-beta --domain hall-monitor-beta.gmac.io` in `apps/worker` | yes, same `wrangler.jsonc` | `hall-monitor-beta` |
| `hall-monitor-admin` (`apps/admin`) | ForgeGraph stage `production`, target `admin-worker` | no | none |
| `hall-monitor-telemetry` (`apps/telemetry-worker`) | not in `.forgegraph.yaml` | no | none |

Beta and production deploy the same `wrangler.jsonc`; beta only overrides the name with `--name`.
A service binding's `props` cannot be overridden on the command line, so one `services` entry
would log both Workers under one caller. Giving beta its own caller needs a `"env": { "beta": … }`
block in `wrangler.jsonc` (which must repeat every binding, since bindings are not inherited) and a
beta `deployCommand` of `--env beta` in `.forgegraph.yaml`.

## Call sites

There is one `run` call. Everything else reaches the model through it.

| Where | What |
|---|---|
| [packages/clef/src/transport.ts:84](../../packages/clef/src/transport.ts) | `ai.run(model, input, options)`. The only model call. Not streamed. `options` is `{ signal }`, plus `gateway: { id, metadata }` and `extraHeaders` when `HM_AI_GATEWAY_ID` is set. |
| [packages/clef/src/transport.ts:77](../../packages/clef/src/transport.ts) | Builds `options` with an `AbortSignal` on every call. |
| [packages/clef/src/transport.ts:88](../../packages/clef/src/transport.ts) | Reads `ai.aiGatewayLogId` after the call and records it on the attempt as `gatewayLogId`. |
| [packages/clef/src/classifier.ts:267](../../packages/clef/src/classifier.ts) | Clef: `@cf/cloudflare/clef-flash` first, escalating to `@cf/cloudflare/clef`. Timeout 2500 ms for text, 6000 ms for images. |
| [packages/clairic/src/evaluator.ts:229](../../packages/clairic/src/evaluator.ts) | Clairic: `@cf/cloudflare/clairic-flash` first, escalating to `@cf/cloudflare/clairic`. Timeout 4000 ms. Runs only where a profile's routing enables it. |
| [apps/worker/src/app.ts:487](../../apps/worker/src/app.ts) | `classifierFor`: builds the transport from `env.AI` (line 499) and the Clef and Clairic evaluators (lines 501, 512) for each evaluation. |
| [apps/worker/src/app.ts:198](../../apps/worker/src/app.ts) | `/v1/ready`: checks that `env.AI.run` is a function. Never calls the model. |
| [apps/worker/src/app.ts:209](../../apps/worker/src/app.ts) | `/v1/capabilities`: reports the classifier as enabled when `env.AI` is bound. |
| [apps/worker/src/env.ts:21](../../apps/worker/src/env.ts) | `AI?: WorkersAiBinding`, the repo's own structural subset of `Ai` (`run` and `aiGatewayLogId`). |

Gateway options, when `HM_AI_GATEWAY_ID` (a Worker secret) is set:

- `gateway.id`: `HM_AI_GATEWAY_ID`.
- `gateway.metadata`: `{ tenant, product, kind }`. No content.
- `extraHeaders`: `cf-aig-collect-log-payload: false` always. For a tenant enrolled in governance,
  also `cf-aig-collect-log: false` and `cf-aig-skip-cache: true`.

All four model ids are `@cf/` models. Under Babbit they would still run on Workers AI, through
Babbit's own `WORKERS_AI` binding.

`packages/shadow-report` calls AI Gateway over HTTP (`gatewayFetchTransport`,
`gateway.ai.cloudflare.com`) with an API token. It does not use `env.AI` and is not part of this
migration.

## Durable Objects

None. `IdempotencyStore` ([store.ts](../../apps/worker/src/store.ts)) and `TokenReplayGuard`
([replay.ts](../../apps/worker/src/replay.ts)) do not read `this.env.AI`. Model calls run in the
Worker's fetch handler.

## Blockers

These were checked against Babbit's README parity table and with a local two-Worker
`wrangler dev` (wrangler 4.164.0, workerd 1.20261117.1, compatibility date 2026-11-17), using a
service binding to a `WorkerEntrypoint` named `AiBinding` with `props.caller`.

1. **`signal` cannot cross the service binding.** The transport passes `{ signal }` in the run
   options on every call (transport.ts:77). Over a service binding the call rejects with
   `DataCloneError: AbortSignal serialization is not enabled.` before it reaches Babbit. AbortSignal
   over RPC is still experimental in workerd. The transport maps that error to `unavailable`, so
   every Clef and Clairic call would fail and every profile would fall back to its failure mode
   (`fail_closed` profiles hold everything). Babbit's parity table does not list `signal`. The
   timeouts in classifier.ts and evaluator.ts already race the call, so the transport could stop
   forwarding `signal` to a service binding. That is a code change for the owner to decide.
2. **The governance preflight requires a native `ai` binding.** `cloudflarePrivacyInspector`
   ([packages/governance/src/preflight.ts:97](../../packages/governance/src/preflight.ts)) marks
   `aiBinding` `matched` only for a binding named `AI` of type `ai`. A service binding is
   `mismatched`, and `observationsAllow`
   ([packages/governance/src/policy.ts:108](../../packages/governance/src/policy.ts)) then denies
   model transfers for every governed tenant. That check backs the privacy position in
   [zero-data-retention.md](../privacy/zero-data-retention.md) and
   [preflight-evidence.md](../privacy/preflight-evidence.md): a direct Workers AI binding with no
   separate gateway logging surface. Babbit adds one (D1 log rows with metadata, and the `babbit`
   Worker's own observability). Changing that needs the privacy owner's review and new evidence, not
   a config edit.
3. **`aiGatewayLogId` is lost.** Reading a property on a service binding returns an RPC stub, not
   the log id. `OpaqueId` rejects it, so attempts would carry no `gatewayLogId`. Babbit's
   `asAi(env.AI)` wrapper restores it, but only for `run` calls that go through the wrapper.

Babbit supports everything else the code uses: `run` with `@cf/` models, `gateway.id` and
`gateway.metadata`, and the `cf-aig-collect-log`, `cf-aig-skip-cache` and
`cf-aig-collect-log-payload` headers via `extraHeaders`. Babbit does not store request or response
bodies. Errors come back as `Error` with a message; `bindingFailureKind` falls back to matching
`429` or `rate limit` in the message when there is no `status`.

## The binding once unblocked

Replace the `"ai"` block in `apps/worker/wrangler.jsonc` with:

```jsonc
"services": [
  { "binding": "AI", "service": "babbit", "entrypoint": "AiBinding", "props": { "caller": "hall-monitor" } }
]
```

and give beta `"caller": "hall-monitor-beta"` as described under
[Workers and callers](#workers-and-callers). Wrangler 4.164.0 (the catalog version) accepts `props`
on service bindings. Keep `env.AI` typed as `WorkersAiBinding` in `env.ts`. The repo does not use
`wrangler types`, so no generated type changes.

## Adding a new AI call

1. Use the `ClefTransport` from `classifierFor` (app.ts:499). Do not call `env.AI` directly, so
   every call gets the gateway metadata, the payload-logging header and governance authorization.
2. Authorize the model with `authorizeModel(modelId)` before each call. Governed tenants are denied
   any model their enrollment does not list.
3. Add the model and its prices to the current price book in `packages/costing`, so receipts are
   priced. A call without reported usage is recorded with unknown cost.
4. Wrap the call in a timeout, as `runWithTimeout` in classifier.ts does, and map failures to
   `ClefTransportError` kinds.
5. Send no raw content in metadata, logs or receipts. Gateway metadata stays at tenant, product and
   kind.
6. Do not stream. The transport and receipts expect one parsed result per call.
7. Add the call site to the table above.
