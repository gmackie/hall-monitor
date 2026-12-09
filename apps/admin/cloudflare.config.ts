import { bindings, defineConfig } from "cf/config";

export default defineConfig({
	worker: {
		name: "hall-monitor-admin",
		domains: ["hall-monitor-admin.gmac.io"],
		compatibilityDate: "2026-11-17",
		compatibilityFlags: [
			"nodejs_compat",
		],
		entrypoint: "src/index.ts",
		observability: {
			enabled: true,
		},
		assets: {
			notFoundHandling: "single-page-application",
			runWorkerFirst: [
				"/admin/v1/*",
			],
		},
		env: {
			HM_ADMIN_ACCESS_TEAM_DOMAIN: bindings.text("gmacko.cloudflareaccess.com"),
			HM_ADMIN_ACCESS_AUD: bindings.text("e7fe8258883b50a84ce3c2e645daf2d71ea5a8d9f8e2265893cb0e23baf68808"),
			HM_ADMIN_BOOTSTRAP_EMAILS: bindings.secret(),
			HM_ADMIN_TENANTS: bindings.text("[\"playtrek\",\"playtrek-beta\"]"),
			DB: bindings.d1({
				name: "hm-control",
				id: "1196e4d8-1461-4a98-aa66-74d442321d6d",
			}),
			CONFIG_POINTER: bindings.kv({
				id: "63a4bbe7192c447b9aaa22f0f6d6885b",
			}),
			CONFIG_RELEASES: bindings.r2({
				name: "hm-config-releases",
			}),
			EVALUATOR: bindings.worker({
				worker: "hall-monitor",
				exportName: "AdminRpc",
			}),
			ASSETS: bindings.assets(),
		},
	},
});
