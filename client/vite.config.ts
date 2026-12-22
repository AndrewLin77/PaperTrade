import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // API_PORT lets the end-to-end tests point the client at a server using the test database.
  // changeOrigin stays false so the API sees the browser's own Host, which its CSRF check compares
  // against the Origin header (the string shorthand would set it to true and every POST would be refused).
  server: { proxy: { '/api': { target: `http://localhost:${process.env.API_PORT ?? 4000}`, changeOrigin: false } } },
});
