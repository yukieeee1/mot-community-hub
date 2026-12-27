import {defineConfig, loadEnv} from 'vite'
import react from '@vitejs/plugin-react'

// Fail before Vite writes browser assets. In particular, never embed an sb_secret
// key or a legacy service_role JWT by accidentally pasting it into the example.
function publicKey(value: string) {
  if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(value)) return true
  const segments = value.split('.')
  try {
    return segments.length === 3 && JSON.parse(Buffer.from(segments[1], 'base64url').toString()).role === 'anon'
  } catch { return false }
}

export default defineConfig(({mode,command})=>{
  const env=loadEnv(mode,process.cwd())
  const url=env.VITE_SUPABASE_URL
  const key=env.VITE_SUPABASE_PUBLISHABLE_KEY
  if (url || key || process.env.MOT_REQUIRE_CONFIG==='1') {
    if (!/^https:\/\/[\w.-]+\/?$/.test(url||'') && !/^http:\/\/(localhost|127\.0\.0\.1):\d+\/?$/.test(url||'')) {
      throw new Error('Set VITE_SUPABASE_URL to the public HTTPS project URL.')
    }
    if (!key || !publicKey(key)) throw new Error('Use a Supabase publishable key or legacy anon key only.')
  }
  return {
    base: './',
    plugins: [react(), {
      name:'mot-csp',
      transformIndexHtml(html) {
        if(command!=='build') return html
        const policy=[
          "default-src 'self'", "base-uri 'none'", "object-src 'none'", "form-action 'none'",
          "img-src 'self' data:", "style-src 'self' 'unsafe-inline'", "connect-src 'self' " + (url||''),
        ].join('; ')
        return html.replace('<head>','<head>\n    <meta http-equiv="Content-Security-Policy" content="'+policy+'" />')
      },
    }],
    server:{port:3000,strictPort:true},
  }
})
