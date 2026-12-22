import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { DashboardShell } from "@/components/DashboardShell";

export const dynamic = "force-dynamic";

export default async function CustomerLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "customer") redirect("/admin");
  return (
    <DashboardShell variant="customer" user={{ id: user.id, name: user.name, email: user.email, role: user.role }}>
      {children}
    </DashboardShell>
  );
}
