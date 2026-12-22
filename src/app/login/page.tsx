import { redirect } from "next/navigation";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { AuthShell } from "@/components/AuthShell";
import { LoginForm } from "./LoginForm";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const user = await getCurrentUser();
  if (user) redirect(user.role === "admin" ? "/admin" : "/dashboard");
  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in to open your dashboard. Staff go to the admin console, customers go to the singing studio."
      footer={
        <p>
          New here?{" "}
          <Link href="/register" className="font-semibold text-violet-300 underline-offset-4 hover:underline">
            Create a customer account
          </Link>
        </p>
      }
    >
      <LoginForm />
    </AuthShell>
  );
}
