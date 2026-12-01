import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { supabase } from "./db";

interface AuthCtx { isStaff: boolean; ready: boolean; signIn(id: string, secret: string): Promise<string | null>; signOut(): Promise<void>; demo: boolean; }
const Ctx = createContext<AuthCtx>(null!);
export const useAuth = () => useContext(Ctx);

const DEMO_CODE = (import.meta.env.VITE_DEMO_ADMIN_PASSCODE as string) || "ehuduma-demo";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [isStaff, setStaff] = useState(false);
  const [ready, setReady] = useState(false);

  async function checkRole() {
    if (!supabase) { setStaff(sessionStorage.getItem("ehd-staff") === "1"); setReady(true); return; }
    const { data } = await supabase.auth.getUser();
    if (!data.user) { setStaff(false); setReady(true); return; }
    const { data: p } = await supabase.from("profiles").select("role").eq("id", data.user.id).maybeSingle();
    setStaff(p?.role === "admin" || p?.role === "staff");
    setReady(true);
  }
  useEffect(() => { checkRole(); supabase?.auth.onAuthStateChange(() => { checkRole(); }); }, []);

  async function signIn(id: string, secret: string) {
    if (!supabase) {
      if (secret !== DEMO_CODE) return "That passcode is not correct.";
      sessionStorage.setItem("ehd-staff", "1"); setStaff(true); return null;
    }
    const { error } = await supabase.auth.signInWithPassword({ email: id, password: secret });
    if (error) return error.message;
    await checkRole(); return null;
  }
  async function signOut() { sessionStorage.removeItem("ehd-staff"); await supabase?.auth.signOut(); setStaff(false); }

  return <Ctx.Provider value={{ isStaff, ready, signIn, signOut, demo: !supabase }}>{children}</Ctx.Provider>;
}
