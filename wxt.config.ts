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
    description:
      '纯本地网页长图插件：从已渲染 HTML 直出完整长图，按 AI 清晰度自动切片，支持右键一键粘贴多图或导出高清多页 PDF',
    permissions: ['activeTab', 'scripting', 'tabs', 'storage', 'contextMenus'],
    host_permissions: ['<all_urls>'],
    commands: {
      'capture-full-page': {
        suggested_key: {
          default: 'Alt+Shift+S',
          mac: 'Alt+Shift+S',
        },
        description: '基于当前已渲染 HTML 生成长图并打开工作台',
      },
    },
  },
});
