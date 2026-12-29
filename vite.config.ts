import { readFileSync } from 'node:fs'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  base: './', // GitHub Pages 部署在子路径下
  plugins: [react(), tailwindcss()],
  // 固定地址：token 存在 localStorage，换端口就读不到了
  server: { host: '127.0.0.1', port: 8780, strictPort: true },
  // licenses.md 列出打包进网页的所有软件许可，署名是它们的使用条件
  build: { chunkSizeWarningLimit: 2500, license: { fileName: 'licenses.md' } },
  worker: {
    format: 'es',
    // 只在后台线程里用到的 pbf 不会进 licenses.md，把许可写在线程文件开头
    rolldownOptions: { output: { postBanner: `/*! pbf\n${readFileSync('node_modules/pbf/LICENSE', 'utf8')}*/` } },
  },
})
