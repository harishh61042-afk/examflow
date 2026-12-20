import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(async ({ mode, command }) => {
  const { EXAMFLOW_DEV_API_PORT: port } = loadEnv(mode, process.cwd(), 'EXAMFLOW_DEV_')
  let target = 'http://127.0.0.1:8000'
  // An alternate local worker may only be running for this development session.
  if (command === 'serve' && port && /^\d{1,5}$/.test(port)) {
    const alternate = 'http://127.0.0.1:' + port
    const health = await fetch(alternate + '/api/health', { signal: AbortSignal.timeout(1500) })
      .then(response => response.json())
      .catch(() => null)
    if (health?.ok && health.solver === 'OR-Tools CP-SAT') target = alternate
  }
  return {
    plugins: [react(), tailwindcss()],
    server: {
      proxy: { '/api': target },
    },
  }
})
