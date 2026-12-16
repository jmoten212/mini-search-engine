import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const API_TARGET = `http://localhost:${process.env.PORT ?? 3000}`;

// In development the browser calls same-origin /answer and /search, and Vite forwards them to
// the Express server (npm start). In production, set VITE_API_URL to the deployed API instead.
// On GitHub Pages the site lives under /<repo>/, so the deploy workflow sets VITE_BASE_PATH.
export default defineConfig({
  base: process.env.VITE_BASE_PATH ?? '/',
  plugins: [react()],
  server: {
    proxy: {
      '/answer': API_TARGET,
      '/search': API_TARGET,
    },
  },
});
