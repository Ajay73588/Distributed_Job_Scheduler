"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { LoadingSpinner } from "@/components/ui";
import { useAuth } from "@/lib/auth-context";

export default function HomePage(): JSX.Element {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    router.replace(user ? "/organizations" : "/login");
  }, [loading, user, router]);

  return <LoadingSpinner />;
}
