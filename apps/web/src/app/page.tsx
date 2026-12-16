import { parseFilters } from "@/lib/filters";
import { ConnectionStatus } from "@/components/ConnectionStatus";

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const panel = "min-h-0 rounded-lg border border-border bg-panel";

export default async function DashboardPage({ searchParams }: PageProps) {
  const filters = parseFilters(await searchParams);

  return (
    <main className="grid h-dvh grid-rows-[auto_auto_minmax(220px,32vh)_1fr] gap-3 p-4">
      <header className="flex items-center justify-between">
        <h1 className="text-lg font-semibold">Market dashboard</h1>
        <ConnectionStatus />
      </header>
      <section
        className="flex min-h-9 items-center gap-3 rounded-lg border border-border px-3 text-[13px] text-muted"
        aria-label="Filters"
      >
        <span data-testid="active-sort">
          {filters.sort} {filters.dir}
        </span>
        {filters.q && <span data-testid="active-query">{filters.q}</span>}
      </section>
      <section className={panel} aria-label="Price chart" />
      <section className={panel} aria-label="Quotes table" />
    </main>
  );
}
