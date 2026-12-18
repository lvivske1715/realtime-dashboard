import { Suspense } from "react";
import { Dashboard } from "@/components/Dashboard";

export default function DashboardPage() {
  return (
    <main>
      <Suspense fallback={null}>
        <Dashboard />
      </Suspense>
    </main>
  );
}
