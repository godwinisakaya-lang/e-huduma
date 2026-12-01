import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { isConfigured, rpc, supabase } from "./db";
import type { Access } from "./types";

interface AuthCtx {
  ready: boolean;
  session: Session | null;
  access: Access | null;
  isStaff: boolean;
  /** Staff whose session is not yet multi-factor (aal2). */
  needsMfa: boolean;
  can(permission: string): boolean;
  refresh(): Promise<void>;
  signIn(email: string, password: string): Promise<string | null>;
  signUp(email: string, password: string, fullName: string): Promise<string | null>;
  signOut(): Promise<void>;
  resetPassword(email: string): Promise<string | null>;
}
const Ctx = createContext<AuthCtx>(null!);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [access, setAccess] = useState<Access | null>(null);

  const load = useCallback(async (s: Session | null) => {
    setSession(s);
    if (!s) { setAccess(null); setReady(true); return; }
    try { setAccess(await rpc<Access>("my_access")); } catch { setAccess(null); }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!isConfigured) { setReady(true); return; }
    supabase.auth.getSession().then(({ data }) => load(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => { load(s); });
    return () => data.subscription.unsubscribe();
  }, [load]);

  const value: AuthCtx = {
    ready, session, access,
    isStaff: Boolean(access?.is_staff),
    needsMfa: Boolean(access?.is_staff && access.mfa_required),
    can: (p) => Boolean(access && !access.mfa_required && access.permissions.includes(p)),
    refresh: async () => { const { data } = await supabase.auth.refreshSession(); await load(data.session); },
    async signIn(email, password) {
      if (!isConfigured) return "Sign-in is not available yet.";
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      return error ? (error.status === 429 ? "Too many attempts. Please wait and try again." : "Email or password is not correct.") : null;
    },
    async signUp(email, password, fullName) {
      if (!isConfigured) return "Registration is not available yet.";
      if (password.length < 10) return "Use at least 10 characters for your password.";
      const { error } = await supabase.auth.signUp({
        email: email.trim(), password,
        options: { data: { full_name: fullName.trim() }, emailRedirectTo: `${window.location.origin}/account` },
      });
      return error ? error.message : null;
    },
    async signOut() { await supabase.auth.signOut(); setAccess(null); setSession(null); },
    async resetPassword(email) {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/account/reset` });
      return error ? "We could not send the reset email. Try again later." : null;
    },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
