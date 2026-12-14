import { paraglideVitePlugin } from "@inlang/paraglide-js";
import { reactRouter } from "@react-router/dev/vite";
import tailwindcss from "@tailwindcss/vite";
import { redact } from "@tanstack/redact/vite";
import { defineConfig, loadEnv, searchForWorkspaceRoot } from "vite";
import tsconfigPaths from "vite-tsconfig-paths";

export default defineConfig(({ mode }) => {
	const env = loadEnv(mode, process.cwd(), "");
	const port = Number(env.FRONTEND_REACT_ROUTER_PORT || env.PORT) || 3002;

	return {
		server: {
			port,
			strictPort: true,
			fs: {
				allow: [searchForWorkspaceRoot(process.cwd())],
			},
		},
		plugins: [
			paraglideVitePlugin({
				project: "./project.inlang",
				outdir: "./app/paraglide",
			}),
			tailwindcss(),
			reactRouter(),
			tsconfigPaths(),
			redact(),
		],
	};
});
