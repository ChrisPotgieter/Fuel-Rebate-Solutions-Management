import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react-swc';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';
import fs from 'fs';

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const isDev = mode === 'development';
  const functionsBase =
    'https://europe-west1-ftsm-web-platform.cloudfunctions.net';
  return {
    plugins: [react(), tailwindcss()],
    server: isDev
      ? {
         /* https: {
            key: fs.readFileSync(
              path.resolve(__dirname, '.cert/localhost.key'),
            ),
            cert: fs.readFileSync(
              path.resolve(__dirname, '.cert/localhost.crt'),
            ),
          },*/
          proxy: {
            '/getCaptcha': {
              target: `${functionsBase}/getCaptcha`,
              changeOrigin: true,
            },
            '/verifyCaptcha': {
              target: `${functionsBase}/getCaptcha`,
              changeOrigin: true,
            },
            '/registerUser': {
              target: `${functionsBase}/registerUser`,
              changeOrigin: true,
            },
            '/requestPasswordReset': {
              target: `${functionsBase}/requestPasswordReset`,
              changeOrigin: true,
            },
          },
        }
      : undefined,
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
  };
});
