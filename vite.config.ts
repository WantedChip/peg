import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const geojsonPlugin: Plugin = {
  name: 'geojson-loader',
  transform(code, id) {
    if (id.endsWith('.geojson')) {
      return {
        code: `export default ${code.trim()};`,
        map: null,
      };
    }
  },
};

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), geojsonPlugin],
  base: '/',
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:8787',
        changeOrigin: true,
      },
    },
  },
});
