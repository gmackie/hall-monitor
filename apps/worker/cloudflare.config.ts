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
				// Stage secrets supply optional policy, governance and telemetry settings.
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
