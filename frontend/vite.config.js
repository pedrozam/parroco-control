import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

// mode "app": compilación para la app de Android (npm run app:build). Las pantallas van dentro del APK y sólo cambian con
// un APK nuevo, así que no lleva service worker.
export default defineConfig(({ mode }) => ({
  plugins: [
    vue(),
    tailwindcss(),
    VitePWA({
      disable: mode === 'app',
      registerType: 'autoUpdate',
      manifest: {
        name: 'Párroco Control',
        short_name: 'Párroco',
        description: 'Gestión sacramental, pastoral y administrativa de parroquias',
        lang: 'es',
        theme_color: '#0b0e10',
        background_color: '#0b0e10',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: '/icono-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icono-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icono-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // La fuente de íconos y las fotos son pesadas y se sirven con caché normal del navegador.
        globPatterns: ['**/*.{js,css,html}'],
        navigateFallbackDenylist: [/^\/api\//],
      },
    }),
  ],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // Se pueden cambiar para correr junto a otros proyectos que ocupan los mismos puertos.
  server: {
    port: Number(process.env.VITE_PORT ?? 5173),
    proxy: { '/api': process.env.VITE_API_PROXY ?? 'http://localhost:5000' },
  },
}));
