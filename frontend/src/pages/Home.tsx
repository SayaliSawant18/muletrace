import { useQuery } from "@tanstack/react-query";
import { Activity, ShieldAlert } from "lucide-react";
import { apiGet } from "@/lib/api";

// Mirrors HealthResponse in backend/models.py
interface HealthResponse {
  status: string;
  service: string;
  time: string;
}

export default function Home() {
  const { data, isError, isLoading } = useQuery({
    queryKey: ["health"],
    queryFn: () => apiGet<HealthResponse>("/health"),
    refetchInterval: 1500,
    retry: false,
  });

  const ok = !isError && data?.status === "ok";
  const label = isLoading ? "checking…" : ok ? "online" : "offline";

  return (
    <div className="min-h-svh bg-[#0b0d10] text-zinc-100 px-8 py-12 md:px-16">
      <div className="flex items-center gap-3 text-emerald-400">
        <ShieldAlert className="size-6" />
        <span className="text-xs uppercase tracking-[0.3em]">Phase 0 · Setup</span>
      </div>
      <h1 data-testid="app-title" className="mt-4 text-4xl font-semibold md:text-5xl">
        MuleTrace: Investigator Workbench
      </h1>
      <p className="mt-3 max-w-xl text-zinc-400">
        We follow the money, not just the transaction, so mule networks are caught in minutes instead of after the
        money is gone.
      </p>

      <div
        data-testid="health-card"
        className="mt-10 inline-flex items-center gap-4 rounded-xl border border-zinc-800 bg-zinc-900/60 px-5 py-4"
      >
        <span className={`size-2.5 rounded-full ${ok ? "bg-emerald-400" : isLoading ? "bg-amber-400" : "bg-rose-500"}`} />
        <Activity className="size-4 text-zinc-500" />
        <span className="text-sm text-zinc-400">Backend</span>
        <span data-testid="health-status" className="font-mono text-sm">
          {label}
        </span>
        {ok && data && (
          <span data-testid="health-time" className="font-mono text-xs text-zinc-500">
            {data.service} · {data.time}
          </span>
        )}
      </div>
    </div>
  );
}
