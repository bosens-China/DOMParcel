import babel from '@rolldown/plugin-babel';
import tailwindcss from '@tailwindcss/vite';
import { reactCompilerPreset } from '@vitejs/plugin-react';
import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  outDir: 'dist',
  modules: ['@wxt-dev/module-react'],
  vite: () => ({
    plugins: [
      tailwindcss(),
      babel({
        presets: [reactCompilerPreset()],
      }),
    ],
  }),
  manifest: {
    name: 'DOMParcel',
    description: '基于已渲染 HTML 直接生成完整长截图，按 AI 清晰度自动切片并导出单文件高清多页 PDF',
    permissions: ['activeTab', 'scripting', 'tabs', 'downloads', 'storage'],
    host_permissions: ['<all_urls>'],
    commands: {
      'capture-full-page': {
        suggested_key: {
          default: 'Alt+Shift+S',
          mac: 'Alt+Shift+S',
        },
        description: '基于当前已渲染 HTML 生成长截图并打开工作台',
      },
    },
  },
});
