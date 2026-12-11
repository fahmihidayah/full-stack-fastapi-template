import { m } from "@/paraglide/messages"
import DeleteConfirmation from "./DeleteConfirmation"

const DeleteAccount = () => {
  return (
    <div className="max-w-md mt-4 rounded-lg border border-destructive/50 p-4">
      <h3 className="font-semibold text-destructive">
        {m.settings_delete_account_heading()}
      </h3>
      <p className="mt-1 text-sm text-muted-foreground">
        {m.settings_delete_account_description()}
      </p>
      <DeleteConfirmation />
    </div>
  )
}

export default DeleteAccount
