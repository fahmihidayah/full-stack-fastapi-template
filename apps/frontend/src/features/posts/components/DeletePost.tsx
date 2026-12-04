import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { Trash2 } from "lucide-react"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { LoadingButton } from "@/components/ui/loading-button"
import { categoryKeys, postKeys } from "@/features/posts/queries"
import { deletePostFn } from "@/features/posts/server/posts.functions"
import useCustomToast from "@/hooks/useCustomToast"
import { m } from "@/paraglide/messages"
import { handleError } from "@/utils"

export function DeletePost({ id, title }: { id: string; title: string }) {
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { showSuccessToast, showErrorToast } = useCustomToast()

  const mutation = useMutation({
    mutationFn: () => deletePostFn({ data: { id } }),
    onSuccess: () => {
      showSuccessToast(m.posts_deleted_success())
      setOpen(false)
      queryClient.removeQueries({ queryKey: postKeys.detail(id) })
      navigate({ to: "/admin/posts" })
    },
    onError: handleError.bind(showErrorToast),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: postKeys.all })
      queryClient.invalidateQueries({ queryKey: categoryKeys.all })
    },
  })

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="text-destructive">
          <Trash2 className="mr-1.5 h-4 w-4" />
          {m.common_delete()}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{m.posts_delete_title()}</DialogTitle>
          <DialogDescription>
            {m.posts_delete_description({ title })}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => setOpen(false)}
            disabled={mutation.isPending}
          >
            {m.common_cancel()}
          </Button>
          <LoadingButton
            type="button"
            variant="destructive"
            loading={mutation.isPending}
            onClick={() => mutation.mutate()}
          >
            {m.common_delete()}
          </LoadingButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
