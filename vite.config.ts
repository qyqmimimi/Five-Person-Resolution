import path from 'path';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { handleGenerateRequest } from './server/generate.mjs';

function dashscopeApiPlugin(): Plugin {
  return {
    name: 'dashscope-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const urlPath = (req.url || '').split('?')[0];
        if (urlPath !== '/api/generate') {
          next();
          return;
        }
        await handleGenerateRequest(req, res);
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  // Load env into process.env for the server-side Vite middleware only.
  // Do not inline secrets into the browser bundle.
  const env = loadEnv(mode, '.', '');
  if (env.DASHSCOPE_API_KEY && !process.env.DASHSCOPE_API_KEY) {
    process.env.DASHSCOPE_API_KEY = env.DASHSCOPE_API_KEY;
  }

  return {
    server: {
      port: 3847,
      host: '127.0.0.1',
    },
    plugins: [react(), tailwindcss(), dashscopeApiPlugin()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
  };
});
