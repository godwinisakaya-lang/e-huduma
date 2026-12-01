import { useEffect } from "react";
import { isConfigured, supabase } from "./db";

/**
 * Live updates for one ticket via Supabase Realtime. Row Level Security applies, so customers only
 * receive events for their own tickets. Callers keep a slower polling fallback for guests.
 */
export function useTicketRealtime(ticketId: string | undefined, onChange: () => void, staff = false) {
  useEffect(() => {
    if (!isConfigured || !ticketId) return;
    let timer: number | undefined;
    const bump = () => { window.clearTimeout(timer); timer = window.setTimeout(onChange, 300); };   // coalesce bursts
    const ch = supabase.channel(`ticket-${ticketId}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "tickets", filter: `id=eq.${ticketId}` }, bump)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "ticket_messages", filter: `ticket_id=eq.${ticketId}` }, bump);
    if (staff) ch.on("postgres_changes", { event: "INSERT", schema: "public", table: "ticket_status_history", filter: `ticket_id=eq.${ticketId}` }, bump);
    ch.subscribe();
    return () => { window.clearTimeout(timer); supabase.removeChannel(ch); };
  }, [ticketId, staff]);
}
