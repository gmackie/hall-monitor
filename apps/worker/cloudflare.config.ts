import { bindings, defineConfig, exports } from "cf/config";

export default defineConfig(({ mode }) => {
	const name = mode === "beta" ? "hall-monitor-beta" : "hall-monitor";
	const requestedDomains = process.env.HALL_MONITOR_DEPLOY_DOMAINS;
	const domains: string[] = requestedDomains ? JSON.parse(requestedDomains) : [`${name}.gmac.io`];
	return {
		worker: {
			name,
			domains,
			compatibilityDate: "2026-11-17",
			entrypoint: "src/index.ts",
			observability: {
				enabled: true,
			},
			env: {
				HM_DIGEST_KEY: bindings.secret(),
				HM_TRUSTED_ISSUERS: bindings.secret(),
				HM_POLICY_OVERLAYS: bindings.secret(),
				HM_TENANT_MODES: bindings.secret(),
				HM_AI_GATEWAY_ID: bindings.secret(),
				HM_DECISION_PACK: bindings.secret(),
				HM_GOVERNANCE: bindings.secret(),
				HM_GOVERNANCE_ACCOUNT_ID: bindings.secret(),
				HM_GOVERNANCE_WORKER_NAME: bindings.secret(),
				HM_TELEMETRY_ENABLED: bindings.secret(),
				HM_TELEMETRY_TENANTS: bindings.secret(),
				HM_TELEMETRY_V2_ENABLED: bindings.secret(),
				HM_TELEMETRY_V2_TENANTS: bindings.secret(),
				HM_TELEMETRY_V2_RETENTION: bindings.secret(),
				HM_TELEMETRY_OUTBOX_MAX_ROWS: bindings.secret(),
				HM_TELEMETRY_OUTBOX_MAX_BYTES: bindings.secret(),
				HM_TELEMETRY_RETRY_HORIZON_SECONDS: bindings.secret(),
				HM_AUDIENCE: bindings.text("hall-monitor"),
				CONFIG_POINTER: bindings.kv({
					id: "63a4bbe7192c447b9aaa22f0f6d6885b",
				}),
				CONFIG_RELEASES: bindings.r2({
					name: "hm-config-releases",
				}),
				IDEMPOTENCY_STORE: bindings.durableObject({
					worker: name,
					exportName: "IdempotencyStore",
				}),
				TOKEN_REPLAY_GUARD: bindings.durableObject({
					worker: name,
					exportName: "TokenReplayGuard",
				}),
				AI: bindings.ai({}),
				TENANT_RATE_LIMITER: bindings.rateLimit({
					namespace: "1001",
					simple: {
						limit: 600,
						period: 60,
					},
				}),
			},
			exports: {
				IdempotencyStore: exports.durableObject({
					storage: "sqlite",
				}),
				TokenReplayGuard: exports.durableObject({
					storage: "sqlite",
				}),
			},
		},
	};
});
