import { parseFilters } from "@/lib/filters";
import { Dashboard } from "@/components/Dashboard";

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function DashboardPage({ searchParams }: PageProps) {
  const filters = parseFilters(await searchParams);

  return (
    <main>
      <Dashboard
        filtersSlot={
          <section
            className="flex min-h-10 items-center gap-3 rounded-xl border border-border bg-panel px-4 text-[13px] text-muted"
            aria-label="Filters"
          >
            <span data-testid="active-sort">
              {filters.sort} {filters.dir}
            </span>
            {filters.q && <span data-testid="active-query">{filters.q}</span>}
          </section>
        }
      />
    </main>
  );
}
