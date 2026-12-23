import { requireAdmin } from "@/lib/auth";
import { get, run } from "@/lib/db";
import { ApiError, handleError, json, readJson, str } from "@/lib/http";
import { logActivity, countActiveAdmins } from "@/lib/activity";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, ctx: Ctx) {
  try {
    const admin = await requireAdmin();
    const { id } = await ctx.params;
    const userId = Number(id);
    const target = await get<{ id: number; name: string; email: string; role: string; status: string }>(
      "SELECT id, name, email, role, status FROM users WHERE id = ?",
      userId
    );
    if (!target) throw new ApiError(404, "User not found.");
    const body = await readJson(req);

    const updates: string[] = [];
    const params: unknown[] = [];

    if (body.role !== undefined) {
      const role = str(body.role, 20);
      if (!["admin", "customer"].includes(role)) throw new ApiError(400, "Role must be admin or customer.");
      if (userId === admin.id && role !== "admin") throw new ApiError(400, "You cannot remove your own admin role.");
      if (target.role === "admin" && role === "customer" && (await countActiveAdmins()) <= 1) {
        throw new ApiError(409, "At least one active admin account is required.");
      }
      updates.push("role = ?");
      params.push(role);
      if (role === "customer") {
        await run(
          "INSERT INTO customer_profiles (user_id, tier, joined_at) VALUES (?, 'Regular', ?) ON CONFLICT (user_id) DO NOTHING",
          userId,
          new Date().toISOString()
        );
      }
    }

    if (body.status !== undefined) {
      const status = str(body.status, 20);
      if (!["active", "inactive"].includes(status)) throw new ApiError(400, "Status must be active or inactive.");
      if (userId === admin.id && status === "inactive") throw new ApiError(400, "You cannot deactivate your own account.");
      if (target.role === "admin" && status === "inactive" && (await countActiveAdmins()) <= 1) {
        throw new ApiError(409, "At least one active admin account is required.");
      }
      updates.push("status = ?");
      params.push(status);
    }

    if (updates.length === 0) throw new ApiError(400, "Nothing to update.");

    params.push(userId);
    await run(`UPDATE users SET ${updates.join(", ")} WHERE id = ?`, ...params);
    if (body.status === "inactive") await run("DELETE FROM auth_sessions WHERE user_id = ?", userId);

    await logActivity({
      type: "user_updated",
      message: `Account updated: ${target.name}${body.role ? ` · role ${body.role}` : ""}${body.status ? ` · ${body.status}` : ""}`,
      userId,
    });
    return json({ ok: true, message: `${target.name} updated.` });
  } catch (err) {
    return handleError(err);
  }
}
