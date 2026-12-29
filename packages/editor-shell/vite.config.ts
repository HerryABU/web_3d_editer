import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

export default defineConfig({
  base: './',
  plugins: [react()],
  resolve: {
    alias: {
      // Babylon 可选 S3 加载器含裸模块导入，离线 file:// 桌面包需本地空实现替代
      '@aws-sdk/client-s3': resolve(import.meta.dirname, 'src/shims/aws-sdk-client-s3.ts'),
    },
  },
  server: { host: '127.0.0.1', port: 5173 },
  build: { outDir: 'dist', emptyOutDir: false, target: 'es2022' },
});
