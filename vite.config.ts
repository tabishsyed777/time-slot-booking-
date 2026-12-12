import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const host = { host: '0.0.0.0', allowedHosts: ['.e2b.app'] }
const browserVars = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_PUBLISHABLE_KEY']

export default defineConfig(({ mode }) => {
  // Refuse a misplaced privileged key before Vite can inline it in a bundle.
  const { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key } = loadEnv(mode, '.', browserVars)
  if (url && (!URL.canParse(url) || !/^https?:\/\//.test(url))) {
    throw new Error('Set VITE_SUPABASE_URL to your Supabase project URL.')
  }
  if (key && !key.startsWith('sb_publishable_')) {
    throw new Error('Use only a Supabase publishable key (sb_publishable_…) in the web app.')
  }
  return {
    envPrefix: browserVars,
    plugins: [react(), tailwindcss()],
    server: host,
    preview: host,
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: url && key
            ? { groups: [{ name: 'supabase', test: /node_modules[\\/]@supabase[\\/]/ }] }
            : true,
        },
      },
    },
  }
})
