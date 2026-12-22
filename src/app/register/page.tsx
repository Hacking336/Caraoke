import { redirect } from "next/navigation";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { AuthShell } from "@/components/AuthShell";
import { RegisterForm } from "./RegisterForm";

export const dynamic = "force-dynamic";

export default async function RegisterPage() {
  const user = await getCurrentUser();
  if (user) redirect(user.role === "admin" ? "/admin" : "/dashboard");
  return (
    <AuthShell
      title="Create your account"
      subtitle="Register as a customer to reserve rooms, request songs and sing with synchronized lyrics."
      footer={
        <p>
          Already have an account?{" "}
          <Link href="/login" className="font-semibold text-violet-300 underline-offset-4 hover:underline">
            Sign in instead
          </Link>
        </p>
      }
    >
      <RegisterForm />
    </AuthShell>
  );
}
