import { paraglideVitePlugin } from '@inlang/paraglide-js'
import { reactRouter } from '@react-router/dev/vite'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, loadEnv } from 'vite'
import tsconfigPaths from 'vite-tsconfig-paths'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const port = Number(env.REACT_ROUTER_PORT || env.PORT) || 3001

  return {
    server: {
      port,
      strictPort: true,
    },
    plugins: [
      paraglideVitePlugin({ project: './project.inlang', outdir: './app/paraglide' }),
      tailwindcss(),
      reactRouter(),
      tsconfigPaths(),
    ],
  }
})
