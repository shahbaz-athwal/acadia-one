import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, getRouteApi, Link } from "@tanstack/react-router";

import { Button } from "@/components/ui/button";
import { filterOptionsQuery } from "@/features/catalog/api/catalog";
import { sharedScheduleQuery } from "@/features/schedule/api/schedules";
import { EntryList } from "@/features/schedule/components/entry-list";
import { WeekGrid } from "@/features/schedule/components/week-grid";
import { formatTerm } from "@/lib/format";

const route = getRouteApi("/_app/s/$token");

const SharedSchedulePage = () => {
  const { token } = route.useParams();
  const { data } = useSuspenseQuery(sharedScheduleQuery(token));
  const { data: options } = useSuspenseQuery(filterOptionsQuery());
  const term = options.terms.find(({ code }) => code === data.termCode);

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-semibold text-xl">{data.name}</h1>
          <p className="text-muted-foreground text-sm">
            {formatTerm(term?.name ?? data.termCode)}, shared with you
          </p>
        </div>
        <Button
          render={<Link search={{ term: data.termCode }} to="/schedule" />}
          variant="outline"
        >
          Go to my schedule
        </Button>
      </header>
      <div className="grid gap-6 lg:grid-cols-[1fr_19rem]">
        <WeekGrid entries={data.entries} />
        <aside>
          <h2 className="font-semibold">Classes</h2>
          <EntryList entries={data.entries} />
        </aside>
      </div>
    </div>
  );
};

export const Route = createFileRoute("/_app/s/$token")({
  component: SharedSchedulePage,
  head: () => ({
    meta: [
      { title: "Shared schedule · Acadia One" },
      { content: "noindex", name: "robots" },
    ],
  }),
  loader: async ({ context: { queryClient }, params }) => {
    await queryClient.query({
      ...sharedScheduleQuery(params.token),
      staleTime: "static",
    });
  },
});
