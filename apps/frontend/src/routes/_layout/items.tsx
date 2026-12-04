import { useSuspenseQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { Search } from "lucide-react"
import { Suspense } from "react"

import { DataTable } from "@/components/Common/DataTable"
import AddItem from "@/features/items/components/AddItem"
import { columns } from "@/features/items/components/columns"
import PendingItems from "@/features/items/components/PendingItems"
import { itemsQueryOptions } from "@/features/items/queries"
import { m } from "@/paraglide/messages"

export const Route = createFileRoute("/_layout/items")({
  component: Items,
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(itemsQueryOptions()),
  head: () => ({
    meta: [
      {
        title: m.items_page_title(),
      },
    ],
  }),
})

function ItemsTableContent() {
  const { data: items } = useSuspenseQuery(itemsQueryOptions())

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
