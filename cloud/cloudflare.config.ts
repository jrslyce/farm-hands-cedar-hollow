import { bindings, defineConfig } from 'cf/config'
export default defineConfig({
  worker: {
    name: 'cedar-hollow',
    compatibilityDate: '2026-12-08',
    entrypoint: './worker.js',
    assets: { runWorkerFirst: ['/api/*'] },
    env: {
      ASSETS: bindings.assets(),
      FARM: bindings.r2({ name: 'cedar-hollow-saves' }),
      BACKUP_TOKEN: bindings.secret(),
    },
  },
})
