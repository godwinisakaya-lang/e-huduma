// POST { email, full_name, display_name, role, department_ids[], employee_code?, county?, sub_county? }
// Invites a staff member by email (they set their own password and enrol MFA). Admin only.
// After the invite, role and agent records are written WITH THE ADMIN'S OWN CLIENT so database permission
// checks and audit logging apply to the person who did it.
import { adminClient, callerClient, env, fail, json, preflight } from "../_shared/http.ts";

Deno.serve(async (req) => {
  const pre = preflight(req); if (pre) return pre;
  if (req.method !== "POST") return json(req, { error: "METHOD_NOT_ALLOWED" }, 405);
  try {
    const caller = callerClient(req);
    const { data: me } = await caller.rpc("my_access");
    const perms: string[] = me?.permissions ?? [];
    if (!me || me.mfa_required || !perms.includes("agents.manage") || !perms.includes("users.manage_roles")) {
      return json(req, { error: "FORBIDDEN" }, 403);
    }
    const b = await req.json();
    const email = String(b.email ?? "").trim().toLowerCase();
    const role = String(b.role ?? "agent");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json(req, { error: "INVALID_EMAIL" }, 400);
    if (!["agent", "supervisor", "finance", "admin"].includes(role)) return json(req, { error: "INVALID_ROLE" }, 400);
    const displayName = String(b.display_name ?? b.full_name ?? "").trim().slice(0, 60);
    if (displayName.length < 2) return json(req, { error: "INVALID_NAME" }, 400);

    const admin = adminClient();
    const inv = await admin.auth.admin.inviteUserByEmail(email, {
      data: { full_name: String(b.full_name ?? displayName).slice(0, 120) }, redirectTo: `${env("SITE_URL")}/agent`,
    });
    if (inv.error || !inv.data.user) return json(req, { error: "INVITE_FAILED", message: inv.error?.message }, 400);
    const uid = inv.data.user.id;

    const r1 = await caller.rpc("set_user_role", { p_user: uid, p_role: role });
    if (r1.error) return fail(req, r1.error);
    // Referral code: initials + 4 random digits (e.g. KK4821); retried if it happens to be taken.
    const initials = String(b.full_name ?? displayName).split(/\s+/).map((w: string) => w[0] ?? "").join("").replace(/[^A-Za-z]/g, "").toUpperCase().slice(0, 4) || "EHD";
    let r2: { error: unknown } = { error: null };
    for (let i = 0; i < 3; i++) {
      const referral = initials + String(crypto.getRandomValues(new Uint16Array(1))[0] % 10000).padStart(4, "0");
      r2 = await caller.from("agents").upsert({
        profile_id: uid, display_name: displayName, employee_code: b.employee_code || null, referral_code: referral,
        county: b.county || null, sub_county: b.sub_county || null, verification_status: "verified", active: true,
      });
      if (!r2.error || !/referral_code/.test(String((r2.error as { message?: string }).message))) break;
    }
    if (r2.error) return fail(req, r2.error);
    const depts: string[] = Array.isArray(b.department_ids) ? b.department_ids.filter((d: unknown) => typeof d === "string") : [];
    if (depts.length) {
      const r3 = await caller.from("agent_departments").upsert(depts.map((d) => ({ agent_id: uid, department_id: d })));
      if (r3.error) return fail(req, r3.error);
    }
    return json(req, { ok: true, user_id: uid });
  } catch (e) { return fail(req, e); }
});
