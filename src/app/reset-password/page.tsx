import Link from "next/link";
import { AuthShell } from "@/components/AuthShell";
import { ResetForm } from "./ResetForm";

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return (
    <AuthShell
      title="Choose a new password"
      subtitle="Your new password must have at least 8 characters, including letters and numbers."
      footer={
        <p>
          <Link href="/login" className="font-semibold text-violet-300 underline-offset-4 hover:underline">
            Back to sign in
          </Link>
        </p>
      }
    >
      <ResetForm token={token ?? ""} />
    </AuthShell>
  );
}
