import type { DatabaseSync, SQLInputValue } from "node:sqlite";
import { hashPassword } from "./password";
import { DEFAULT_SETTINGS } from "./settings-defaults";


type SqlParam = SQLInputValue;

const CUSTOMERS = [
  { email: "maria@caraoke.ph", name: "Maria Clara Reyes", phone: "+63 917 555 0101", tier: "Gold" },
  { email: "juan@caraoke.ph", name: "Juan Miguel Dela Cruz", phone: "+63 917 555 0102", tier: "Silver" },
  { email: "ana@caraoke.ph", name: "Ana Liza Ramos", phone: "+63 917 555 0103", tier: "Gold" },
  { email: "mark@caraoke.ph", name: "Mark Anthony Villanueva", phone: "+63 917 555 0104", tier: "Regular" },
  { email: "kim@caraoke.ph", name: "Kimberly Tan", phone: "+63 917 555 0105", tier: "Silver" },
  { email: "luis@caraoke.ph", name: "Luis Gabriel Mendoza", phone: "+63 917 555 0106", tier: "Regular" },
  { email: "sofia@caraoke.ph", name: "Sofia Isabel Garcia", phone: "+63 917 555 0107", tier: "Silver" },
  { email: "paolo@caraoke.ph", name: "Paolo Miguel Torres", phone: "+63 917 555 0108", tier: "Regular" },
  { email: "bea@caraoke.ph", name: "Beatrice Alonzo", phone: "+63 917 555 0109", tier: "Regular" },
  { email: "ryan@caraoke.ph", name: "Ryan Christopher Lim", phone: "+63 917 555 0110", tier: "Gold" },
];

const INVENTORY = [
  { name: "Wireless Microphone (Pro)", category: "Microphone", total_qty: 24, available_qty: 18, damaged_qty: 3, status: "active", notes: "3 units need capsule replacement" },
  { name: "Wired Microphone", category: "Microphone", total_qty: 12, available_qty: 9, damaged_qty: 1, status: "active", notes: "Spares in stock" },
  { name: "Audio Mixer 12-Channel", category: "Mixer", total_qty: 6, available_qty: 5, damaged_qty: 0, status: "active", notes: "" },
  { name: "Powered Speaker Pair", category: "Speaker", total_qty: 12, available_qty: 10, damaged_qty: 1, status: "active", notes: "" },
  { name: "Karaoke Touchscreen Kiosk", category: "Kiosk", total_qty: 12, available_qty: 11, damaged_qty: 0, status: "active", notes: "One unit under repair" },
  { name: "HDMI Cable 5m", category: "Cable", total_qty: 20, available_qty: 17, damaged_qty: 2, status: "active", notes: "" },
  { name: "LED Stage Light Bar", category: "Lighting", total_qty: 16, available_qty: 15, damaged_qty: 0, status: "active", notes: "" },
  { name: "Mic Sanitizer Station", category: "Hygiene", total_qty: 8, available_qty: 8, damaged_qty: 0, status: "active", notes: "Refill every closing" },
  { name: "Remote Control", category: "Accessory", total_qty: 14, available_qty: 12, damaged_qty: 1, status: "active", notes: "" },
  { name: "Spare XLR Cables (set)", category: "Cable", total_qty: 10, available_qty: 6, damaged_qty: 1, status: "maintenance", notes: "3 sets under inspection" },
];

function iso(d: Date): string {
  return d.toISOString();
}

export function seedDatabase(db: DatabaseSync): void {
  const existing = db.prepare("SELECT COUNT(*) AS c FROM users").get() as { c: number };
  if (existing.c > 0) return;


  const now = new Date();

  const run = (sql: string, ...params: SqlParam[]) => db.prepare(sql).run(...params);
  const lastId = () => Number((db.prepare("SELECT last_insert_rowid() AS id").get() as { id: number }).id);

  db.exec("BEGIN");
  try {
    // ---------- Settings ----------
    for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
      run("INSERT INTO settings (key, value) VALUES (?, ?)", key, value);
    }

    // ---------- Users ----------
    const userIds: Record<string, number> = {};
    const adminHash = hashPassword("Admin123!");
    run("INSERT INTO users (email, password_hash, name, role, status, created_at) VALUES (?, ?, ?, 'admin', 'active', ?)", "admin@caraoke.ph", adminHash, "Maricel Santos", iso(new Date(now.getTime() - 200 * 86400000)));
    userIds["admin"] = lastId();

    const custHash = hashPassword("Customer123!");
    for (let i = 0; i < CUSTOMERS.length; i++) {
      const c = CUSTOMERS[i];
      const created = new Date(now.getTime() - (180 - i * 12) * 86400000);
      run("INSERT INTO users (email, password_hash, name, role, status, created_at) VALUES (?, ?, ?, 'customer', ?, ?)", c.email, custHash, c.name, c.email === "bea@caraoke.ph" ? "inactive" : "active", iso(created));
      const id = lastId();
      userIds[c.email] = id;
      run("INSERT INTO customer_profiles (user_id, phone, tier, joined_at) VALUES (?, ?, ?, ?)", id, c.phone, c.tier, iso(created));
    }

    // ---------- Inventory ----------
    for (let i = 0; i < INVENTORY.length; i++) {
      const it = INVENTORY[i];
      const updated = iso(new Date(now.getTime() - (i + 1) * 86400000));
      run("INSERT INTO inventory (name, category, total_qty, available_qty, damaged_qty, status, last_maintenance_at, notes, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", it.name, it.category, it.total_qty, it.available_qty, it.damaged_qty, it.status, i % 3 === 0 ? updated : null, it.notes, updated);
    }

    // ---------- Subscriptions ----------
    const plans = ["basic", "premium", "basic", "free", "premium"];
    const subs = ["maria@caraoke.ph", "juan@caraoke.ph", "ana@caraoke.ph", "mark@caraoke.ph", "kim@caraoke.ph"];
    subs.forEach((email, i) => {
      const started = new Date(now.getTime() - (30 - i * 5) * 86400000);
      const expires = new Date(started.getTime() + 365 * 86400000);
      run("INSERT INTO subscriptions (user_id, plan, status, started_at, expires_at, amount, created_at) VALUES (?, ?, 'active', ?, ?, ?, ?)", userIds[email], plans[i], iso(started), iso(expires), plans[i] === "premium" ? 4999 : 1999, iso(started));
    });

    // ---------- Activity logs ----------
    run("INSERT INTO activity_logs (type, message, user_id, is_demo, created_at) VALUES (?, ?, ?, 0, ?)", "system", "Database initialized with empty song library", userIds["admin"], iso(now));

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}
