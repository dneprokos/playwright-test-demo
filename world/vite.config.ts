import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: { port: 3210, open: true },
  build: {
    chunkSizeWarningLimit: 2000,
  },
});
