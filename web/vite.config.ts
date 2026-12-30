import { gzipSync } from "node:zlib";
import { defineConfig, type Plugin, type ProxyOptions } from "vite";

const FIRST_LOAD_BUDGET = 60 * 1024;

/** Fails the build when the JS and CSS of the first load weigh more than the budget, gzipped. */
function firstLoadBudget(limit: number): Plugin {
	return {
		name: "first-load-budget",
		apply: "build",
		enforce: "post",
		generateBundle(_options, bundle) {
			const firstLoad = new Set<string>();
			const follow = (fileName: string): void => {
				const file = bundle[fileName];
				if (file?.type !== "chunk" || firstLoad.has(fileName)) return;
				firstLoad.add(fileName);
				file.imports.forEach(follow);
			};
			for (const file of Object.values(bundle)) {
				if (file.type === "chunk" && file.isEntry)
					follow(file.fileName);
				if (file.fileName.endsWith(".css"))
					firstLoad.add(file.fileName);
			}

			let total = 0;
			for (const fileName of firstLoad) {
				const file = bundle[fileName]!;
				const body = file.type === "chunk" ? file.code : file.source;
				total += gzipSync(body).length;
			}

			const report = `first load ${(total / 1024).toFixed(1)} KB gzipped, budget ${(limit / 1024).toFixed(0)} KB`;
			if (total > limit) this.error(`Over budget: ${report}`);
			this.info(report);
		},
	};
}

function apiProxy(): Record<string, ProxyOptions> {
	const target = process.env.VITE_API_TARGET ?? "http://127.0.0.1:3000";
	const member = process.env.VITE_DEV_MEMBER;
	const headers =
		member === undefined || member.length === 0
			? undefined
			: {
					"x-housing-ops-member": member,
					"x-housing-ops-role": process.env.VITE_DEV_ROLE ?? "member",
				};
	const proxy: Record<string, ProxyOptions> = {};
	for (const path of ["/auth", "/me", "/admin", "/health", "/version"])
		proxy[path] = headers === undefined ? { target } : { target, headers };
	return proxy;
}

export default defineConfig({
	base: "./",
	oxc: { jsx: { runtime: "automatic", importSource: "preact" } },
	server: {
		host: "127.0.0.1",
		proxy: apiProxy(),
	},
	preview: { host: "127.0.0.1", proxy: apiProxy() },
	plugins: [firstLoadBudget(FIRST_LOAD_BUDGET)],
});
