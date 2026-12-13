import { paraglideVitePlugin } from "@inlang/paraglide-js"
import adapter from "@sveltejs/adapter-node"
import { sveltekit } from "@sveltejs/kit/vite"
import tailwindcss from "@tailwindcss/vite"
import { defineConfig, loadEnv } from "vite"

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "")
  const port = Number(env.FULLSTACK_SVELTEKIT_PORT || env.PORT) || 3002

  return {
    server: {
      port,
      strictPort: true,
    },
    plugins: [
      tailwindcss(),
      paraglideVitePlugin({
        project: "./project.inlang",
        outdir: "./src/lib/paraglide",
        strategy: ["cookie", "localStorage", "baseLocale"],
      }),
      sveltekit({
        adapter: adapter(),
      }),
    ],
  }
})
