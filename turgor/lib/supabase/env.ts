// Supabase settings (PLAN.md section 11). Missing values mean "not configured", never a crash at import.
export const supabaseUrl = () => process.env.NEXT_PUBLIC_SUPABASE_URL || '';
// Supabase's dashboard labels this key "anon" (older) or "publishable" (newer); accept any of the names.
export const supabaseAnonKey = () =>
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY ||
  '';
export const isSupabaseConfigured = () => !!(supabaseUrl() && supabaseAnonKey());
