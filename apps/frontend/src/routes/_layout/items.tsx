import { queryOptions, useSuspenseQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { Search } from "lucide-react"
import { Suspense } from "react"

import { DataTable } from "@/components/Common/DataTable"
import AddItem from "@/components/Items/AddItem"
import { columns } from "@/components/Items/columns"
import PendingItems from "@/components/Pending/PendingItems"
import { m } from "@/paraglide/messages"
import { getItemsFn } from "@/server/functions/items.functions"

function getItemsQueryOptions() {
  return queryOptions({
    queryFn: () => getItemsFn({ data: { skip: 0, limit: 100 } }),
    queryKey: ["items"],
  })
}

export const Route = createFileRoute("/_layout/items")({
  component: Items,
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(getItemsQueryOptions()),
  head: () => ({
    meta: [
      {
        title: m.items_page_title(),
      },
    ],
  }),
})

function ItemsTableContent() {
  const { data: items } = useSuspenseQuery(getItemsQueryOptions())

  if (items.data.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center text-center py-12">
        <div className="rounded-full bg-muted p-4 mb-4">
          <Search className="h-8 w-8 text-muted-foreground" />
        </div>
        <h3 className="text-lg font-semibold">{m.items_empty_title()}</h3>
        <p className="text-muted-foreground">{m.items_empty_description()}</p>
      </div>
    )
  }

  return <DataTable columns={columns} data={items.data} />
}

function ItemsTable() {
  return (
    <Suspense fallback={<PendingItems />}>
      <ItemsTableContent />
    </Suspense>
  )
}

function Items() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {m.items_heading()}
          </h1>
          <p className="text-muted-foreground">{m.items_subheading()}</p>
        </div>
        <AddItem />
      </div>
      <ItemsTable />
    </div>
  )
}
