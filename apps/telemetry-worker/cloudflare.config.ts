import { bindings, defineConfig, exports } from "cf/config";

export default defineConfig({
	worker: {
		name: "hall-monitor-telemetry",
		compatibilityDate: "2026-11-17",
		entrypoint: "src/index.ts",
		workersDev: false,
		previewUrls: false,
		observability: {
			enabled: false,
		},
		env: {
			AGGREGATES: bindings.durableObject({
				worker: "hall-monitor-telemetry",
				exportName: "TelemetryAggregateStore",
			}),
		},
		exports: {
			TelemetryAggregateStore: exports.durableObject({
				storage: "sqlite",
			}),
		},
	},
});
