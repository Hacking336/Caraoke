import { requireAdmin } from "@/lib/auth";
import { handleError, json } from "@/lib/http";
import { getRevenue } from "@/lib/reports";

export async function GET(req: Request) {
  try {
    await requireAdmin();
    const url = new URL(req.url);
    return json(await getRevenue(url.searchParams.get("period"), url.searchParams.get("from"), url.searchParams.get("to")));
  } catch (err) {
    return handleError(err);
  }
}
