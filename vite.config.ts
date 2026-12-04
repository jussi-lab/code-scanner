import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { defineConfig, loadEnv } from 'vite'

const require = createRequire(import.meta.url)
const base = '/code-scanner/'
const worker = dirname(require.resolve('tesseract.js/package.json'))
const core = dirname(require.resolve('tesseract.js-core/package.json'))
const lang = dirname(require.resolve('@tesseract.js-data/eng/package.json'))
const ocr = {
  'worker.min.js': join(worker, 'dist/worker.min.js'),
  'worker.min.js.LICENSE.txt': join(worker, 'dist/worker.min.js.LICENSE.txt'),
  'tesseract-core-lstm.wasm.js': join(core, 'tesseract-core-lstm.wasm.js'),
  'tesseract-core-lstm.wasm': join(core, 'tesseract-core-lstm.wasm'),
  'eng.traineddata.gz': join(lang, '4.0.0_best_int/eng.traineddata.gz'),
  'tesseract-license.txt': join(core, 'LICENSE'),
}

export default defineConfig(({ mode, command, isPreview }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  let endpoint: URL | undefined
  try {
    const candidate = new URL(env.VITE_SUPABASE_URL ?? '')
    if (candidate.protocol === 'https:' && candidate.href === candidate.origin + '/') endpoint = candidate
  } catch { /* Missing configuration is allowed during local UI development. */ }

  if (command === 'build' && !isPreview && mode === 'production') {
    if (!endpoint || !env.VITE_SUPABASE_PUBLISHABLE_KEY?.startsWith('sb_publishable_')) {
      throw new Error('Code Scanner: set VITE_SUPABASE_URL (HTTPS) and VITE_SUPABASE_PUBLISHABLE_KEY (sb_publishable_) before production build.')
    }
  }

  return {
    base,
    build: { license: { fileName: 'third-party-licenses.txt' } },
    plugins: [{
      name: 'code-scanner-pwa',
      transformIndexHtml(html) {
        if (command !== 'build' || !endpoint) return html
        const conn = endpoint.origin + ' wss://' + endpoint.host
        const policy = [
          "default-src 'self'", "script-src 'self' 'wasm-unsafe-eval'", "worker-src 'self'",
          "object-src 'none'", "base-uri 'none'", "form-action 'self'", "img-src 'self' data: blob:",
          "media-src 'self' blob:", "connect-src 'self' " + conn,
        ].join('; ')
        return html.replace('<title>', '<meta http-equiv="Content-Security-Policy" content="' + policy + '"><title>')
      },
      configureServer(server) {
        server.middlewares.use((request, response, next) => {
          const key = request.url?.split('?')[0].split('/ocr/')[1]
          if (!key || !Object.hasOwn(ocr, key)) return next()
          response.setHeader('Content-Type', key.endsWith('.js') ? 'text/javascript' :
            key.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream')
          response.end(readFileSync(ocr[key as keyof typeof ocr]))
        })
      },
      generateBundle(_options, bundle) {
        const hash = createHash('sha256')
        const shell = Object.keys(bundle).filter(file => /\.(js|css|html)$/.test(file))
        for (const file of shell) {
          const item = bundle[file]
          hash.update(item.type === 'asset' ? item.source : item.code)
        }
        const publicFiles = readdirSync('public').filter(file => /\.(png|webmanifest)$/.test(file))
        for (const file of publicFiles) hash.update(readFileSync(join('public', file)))
        for (const [file, path] of Object.entries(ocr)) {
          const source = readFileSync(path)
          hash.update(source)
          this.emitFile({ type: 'asset', fileName: 'ocr/' + file, source })
        }
        const template = readFileSync('scripts/sw.template', 'utf8')
        hash.update(template)
        this.emitFile({
          type: 'asset', fileName: 'sw.js',
          source: template.replace('__VERSION__', hash.digest('hex').slice(0, 16))
            .replace('__SHELL__', JSON.stringify([...new Set(['index.html', ...shell, ...publicFiles])])),
        })
      },
    }],
  }
})
