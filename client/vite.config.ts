import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // API_PORT lets the end-to-end tests point the client at a server using the test database.
  server: { proxy: { '/api': `http://localhost:${process.env.API_PORT ?? 4000}` } },
});
