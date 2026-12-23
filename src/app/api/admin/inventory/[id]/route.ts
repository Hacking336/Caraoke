import { requireAdmin } from "@/lib/auth";
import { get, run } from "@/lib/db";
import { ApiError, handleError, json, readJson } from "@/lib/http";
import { logActivity } from "@/lib/activity";
import { validateInventory, type InvRow } from "@/lib/inventory";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, ctx: Ctx) {
  try {
    await requireAdmin();
    const { id } = await ctx.params;
    const itemId = Number(id);
    const item = await get<InvRow>("SELECT * FROM inventory WHERE id = ?", itemId);
    if (!item) throw new ApiError(404, "Inventory item not found.");
    const body = await readJson(req);
    const now = new Date().toISOString();

    if (body.action === "maintenance_start") {
      await run("UPDATE inventory SET status = 'maintenance', updated_at = ? WHERE id = ?", now, itemId);
      await logActivity({ type: "maintenance", message: `Maintenance started for ${item.name}` });
      return json({ ok: true, message: `${item.name} marked for maintenance.` });
    }
    if (body.action === "maintenance_done") {
      await run("UPDATE inventory SET status = 'active', last_maintenance_at = ?, updated_at = ? WHERE id = ?", now, now, itemId);
      await logActivity({ type: "maintenance", message: `Maintenance completed for ${item.name}` });
      return json({ ok: true, message: `${item.name} returned to service.` });
    }

    const data = validateInventory(body, true);
    const total = (data.total_qty as number | undefined) ?? item.total_qty;
    const available = (data.available_qty as number | undefined) ?? item.available_qty;
    const damaged = (data.damaged_qty as number | undefined) ?? item.damaged_qty;
    if (available + damaged > total) {
      throw new ApiError(400, "Available plus damaged units cannot be more than the total quantity.");
    }
    const fields: string[] = ["updated_at = ?"];
    const params: unknown[] = [now];
    for (const [key, value] of Object.entries(data)) {
      fields.push(`${key} = ?`);
      params.push(value);
    }
    params.push(itemId);
    await run(`UPDATE inventory SET ${fields.join(", ")} WHERE id = ?`, ...params);
    await logActivity({ type: "inventory_updated", message: `Inventory updated: ${(data.name as string) || item.name}` });
    return json({ ok: true, message: "Inventory item updated." });
  } catch (err) {
    return handleError(err);
  }
}

export async function DELETE(_req: Request, ctx: Ctx) {
  try {
    await requireAdmin();
    const { id } = await ctx.params;
    const itemId = Number(id);
    const item = await get<InvRow>("SELECT * FROM inventory WHERE id = ?", itemId);
    if (!item) throw new ApiError(404, "Inventory item not found.");
    await run("DELETE FROM inventory WHERE id = ?", itemId);
    await logActivity({ type: "inventory_deleted", message: `Inventory item removed: ${item.name}` });
    return json({ ok: true, message: `${item.name} removed from inventory.` });
  } catch (err) {
    return handleError(err);
  }
}
