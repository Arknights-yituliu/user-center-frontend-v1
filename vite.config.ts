import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueDevTools from 'vite-plugin-vue-devtools'

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  define: {
    __FRONTEND_BUILD_TIME__: JSON.stringify(command === 'build' ? new Date().toISOString() : null),
  },
  plugins: [vue(), vueDevTools()],
  server: {
    host: '0.0.0.0',
    port: 4000,
    allowedHosts: ['zrw.asia', 'qtjpt.zrw.asia'],
  },
}))
