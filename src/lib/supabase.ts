import { createBrowserClient } from '@supabase/ssr';

const envUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const envKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const supabaseUrl =
  envUrl && !envUrl.includes('your-project') && !envUrl.includes('example.com')
    ? envUrl
    : '';

export const supabaseAnonKey =
  envKey && !envKey.includes('your-publishable-anon-key') && envKey.length > 20
    ? envKey
    : '';

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

// Global Supabase Client
export const supabase = createBrowserClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabaseAnonKey || 'placeholder-key'
);
