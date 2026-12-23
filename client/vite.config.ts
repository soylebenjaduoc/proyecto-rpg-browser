import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    port: 3000,
    strictPort: true,
    proxy: {
      '/socket.io': {
        target: 'http://127.0.0.1:4000',
        ws: true
      },
      '/health': {
        target: 'http://127.0.0.1:4000'
      }
    }
  },
  build: {
    target: 'esnext'
  }
});
