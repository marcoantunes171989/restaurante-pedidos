import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  // dist-vpn: artefato de build do gateway VPN DEV (vite.vpn.config.js).
  globalIgnores(['dist', 'dist-vpn']),
  {
    files: ['**/*.{js,jsx}'],
    extends: [
      js.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      // __APP_VERSION__: injetado em build time (vite.config.js `define`),
      // lido em src/components/PwaUpdateBanner.jsx.
      globals: { ...globals.browser, __APP_VERSION__: "readonly" },
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    // `const { campo, ...resto } = obj` é a forma usual de tirar um campo do objeto.
    rules: { 'no-unused-vars': ['error', { ignoreRestSiblings: true }] },
  },
  // main.jsx é o ponto de entrada: declara os componentes carregados sob demanda e não exporta nada,
  // então não há recarga a quente a preservar.
  { files: ['src/main.jsx'], rules: { 'react-refresh/only-export-components': 'off' } },
  {
    files: [
      'api/**/*.js',
      'scripts/**/*.js',
      'tests/**/*.js',
      'docs/*.js',
      'server/**/*.js',
      'vite.config.js',
      'vite.vpn.config.js',
    ],
    languageOptions: {
      globals: globals.node,
    },
  },
])
