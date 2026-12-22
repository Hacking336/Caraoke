import { ApiError, num, str } from "./http";

export type InvRow = {
  id: number;
  name: string;
  category: string;
  total_qty: number;
  available_qty: number;
  damaged_qty: number;
  status: string;
  last_maintenance_at: string | null;
  notes: string | null;
  updated_at: string;
};

export function validateInventory(body: Record<string, unknown>, partial = false): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!partial || body.name !== undefined) {
    const name = str(body.name, 100);
    if (!name) throw new ApiError(400, "Item name is required.");
    out.name = name;
  }
  if (!partial || body.category !== undefined) {
    const category = str(body.category, 60);
    if (!category) throw new ApiError(400, "Category is required.");
    out.category = category;
  }
  if (!partial || body.total_qty !== undefined) {
    const total = Math.round(num(body.total_qty, -1));
    if (total < 0) throw new ApiError(400, "Total quantity must be zero or more.");
    out.total_qty = total;
  }
  if (!partial || body.available_qty !== undefined) {
    const available = Math.round(num(body.available_qty, -1));
    if (available < 0) throw new ApiError(400, "Available quantity must be zero or more.");
    out.available_qty = available;
  }
  if (!partial || body.damaged_qty !== undefined) {
    const damaged = Math.round(num(body.damaged_qty, -1));
    if (damaged < 0) throw new ApiError(400, "Damaged quantity must be zero or more.");
    out.damaged_qty = damaged;
  }
  if (!partial || body.status !== undefined) {
    const status = str(body.status, 20) || "active";
    if (!["active", "maintenance", "retired"].includes(status)) throw new ApiError(400, "Invalid item status.");
    out.status = status;
  }
  if (body.notes !== undefined) out.notes = str(body.notes, 300) || null;
  const total = out.total_qty as number | undefined;
  const available = out.available_qty as number | undefined;
  const damaged = out.damaged_qty as number | undefined;
  if (total !== undefined && available !== undefined && damaged !== undefined && available + damaged > total) {
    throw new ApiError(400, "Available plus damaged units cannot be more than the total quantity.");
  }
  return out;
}
