import { requireAdmin } from "@/lib/auth";
import { all, run } from "@/lib/db";
import { handleError, json, readJson } from "@/lib/http";
import { logActivity } from "@/lib/activity";
import { validateInventory, type InvRow } from "@/lib/inventory";

export async function GET() {
  try {
    await requireAdmin();
    const items = all<InvRow>("SELECT * FROM inventory ORDER BY category ASC, name ASC");
    return json({ items });
  } catch (err) {
    return handleError(err);
  }
}

export async function POST(req: Request) {
  try {
    await requireAdmin();
    const body = await readJson(req);
    const data = validateInventory(body, false);
    const now = new Date().toISOString();
    const res = run(
      "INSERT INTO inventory (name, category, total_qty, available_qty, damaged_qty, status, notes, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      data.name, data.category, data.total_qty, data.available_qty, data.damaged_qty, data.status, data.notes ?? null, now
    );
    logActivity({ type: "inventory_added", message: `Inventory item added: ${data.name} (${data.total_qty} units)` });
    return json({ ok: true, id: res.lastId, message: `${data.name} added to inventory.` }, 201);
  } catch (err) {
    return handleError(err);
  }
}
