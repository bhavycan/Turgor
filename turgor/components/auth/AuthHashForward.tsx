'use client';
// Safety net: if Supabase sends a sign-in link to the Site URL (or any page) instead of
// /auth/callback, the session arrives in the URL fragment. Forward it to the finish page.
import { useEffect } from 'react';

export function AuthHashForward() {
  useEffect(() => {
    const h = window.location.hash;
    if (window.location.pathname !== '/auth/finish' && /(^#|&)(access_token|error_code)=/.test(h)) {
      window.location.replace(`/auth/finish${h}`);
    }
  }, []);
  return null;
}
