'use client';
// Browser client: signed-in user's session, RLS applies.
import { createBrowserClient } from '@supabase/ssr';
import { supabaseAnonKey, supabaseUrl } from './env';

export function createClient() {
  return createBrowserClient(supabaseUrl(), supabaseAnonKey());
}
