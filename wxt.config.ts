import babel from '@rolldown/plugin-babel';
import tailwindcss from '@tailwindcss/vite';
import { reactCompilerPreset } from '@vitejs/plugin-react';
import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  outDir: 'dist',
  modules: ['@wxt-dev/module-react'],
  dev: {
    server: {
      host: '127.0.0.1',
      origin: 'http://127.0.0.1',
    },
  },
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
      '纯本地网页长图扩展：一键生成完整长图，按 AI 清晰度自动切片，支持右键或快捷键粘贴多张切片与高清多页 PDF',
    permissions: ['activeTab', 'scripting', 'tabs', 'storage', 'contextMenus'],
    host_permissions: ['<all_urls>'],
    commands: {
      'capture-full-page': {
        suggested_key: {
          default: 'Alt+Shift+S',
          mac: 'Alt+Shift+S',
        },
        description: '生成当前网页长图并打开工作台',
      },
      'paste-latest-slices': {
        suggested_key: {
          default: 'Alt+Shift+V',
          mac: 'Alt+Shift+V',
        },
        description: '一键粘贴最近长图的全部高清切片到当前页输入框',
      },
      'paste-latest-pdf': {
        suggested_key: {
          default: 'Alt+Shift+P',
          mac: 'Alt+Shift+P',
        },
        description: '一键粘贴最近长图的高清多页 PDF 到当前页输入框',
      },
    },
  },
});
