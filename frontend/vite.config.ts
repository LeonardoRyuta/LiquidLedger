import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// The HTTP JSON API runs in WSL bound to 0.0.0.0:7575. Because WSL2 localhost
// forwarding is unreliable here, the proxy target is the WSL IP, written to
// frontend/.env.local by scripts/gen-config.sh. Falls back to localhost.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const target = env.VITE_JSON_API_TARGET || 'http://127.0.0.1:7575'
  return {
    plugins: [react()],
    server: {
      port: 5173,
      proxy: {
        '/v1': { target, changeOrigin: true },
      },
    },
  }
})
