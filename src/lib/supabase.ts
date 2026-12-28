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

/** Returns a Map of lowercase student id / roll_number -> real Postgres students.id. */
export async function resolveDbStudentMap(): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (!isSupabaseConfigured) return map;
  const { data } = await supabase.from('students').select('id, roll_number');
  for (const s of data || []) {
    if (s.id) map.set(String(s.id).toLowerCase(), s.id);
    if (s.roll_number) map.set(String(s.roll_number).toLowerCase(), s.id);
  }
  return map;
}

/** Returns a real Postgres teachers.id if one exists. */
export async function resolveDbTeacherId(): Promise<string | null> {
  if (!isSupabaseConfigured) return null;
  const { data } = await supabase.from('teachers').select('id').limit(1).maybeSingle();
  return data?.id || null;
}
