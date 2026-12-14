import { defineConfig } from 'vite-plus'

export default defineConfig({
  fmt: {
    semi: false,
    singleQuote: true,
    // Liquid Glass 组件按原样从上游复制，不参与格式化
    ignorePatterns: ['**/components/liquid-glass/**'],
  },
  lint: {
    jsPlugins: [{ name: 'vite-plus', specifier: 'vite-plus/oxlint-plugin' }],
    rules: { 'vite-plus/prefer-vite-plus-imports': 'error' },
    // 必须显式排除，否则 vp lint 会扫描 node_modules
    ignorePatterns: ['**/node_modules/**', '**/dist/**', '**/components/liquid-glass/**'],
    options: { typeAware: true, typeCheck: true },
  },
})
