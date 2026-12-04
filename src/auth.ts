import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
export const api = url && key?.startsWith('sb_publishable_') ? createClient(url, key, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'code-scanner-auth' },
}) : null
export const appUrl = new URL(import.meta.env.BASE_URL, location.origin).href
