import path from 'path'
import type { UserConfig } from 'vite'
import { defineConfig } from '@lark-apaas/coding-preset-vite-react'

const githubRepositoryName = process.env.GITHUB_REPOSITORY?.split('/').pop()
const webBase = process.env.CT16_WEB_BASE ||
  (process.env.GITHUB_ACTIONS === 'true' && githubRepositoryName ? `/${githubRepositoryName}/` : '/')

const config: UserConfig = defineConfig({
  base: webBase,
  resolve: {
    alias: {
      '@lark-apaas/client-toolkit-lite': path.resolve(__dirname, 'src/lib/mockAppContainer.tsx'),
      '@': path.resolve(__dirname, 'src'),
      '@shared': path.resolve(__dirname, 'shared'),
    },
  },
})

// 静态演示使用本地上下文，移除平台代理、运行时占位符与外部遥测。
const platformPlugins = new Set(['miaoda-slardar', 'miaoda-view-context', 'miaoda-og-meta', 'nestjs-vite-react-dev-proxy'])
config.plugins = config.plugins?.filter((plugin) =>
    !plugin || Array.isArray(plugin) || typeof plugin !== 'object' || !('name' in plugin) || !platformPlugins.has(plugin.name))
export default config
