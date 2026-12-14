import { Button } from '~/components/ui/button'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'
import { Textarea } from '~/components/ui/textarea'

interface NewCategoryFormProps {
  errors?: Record<string, string[] | undefined>
}

export function NewCategoryForm({ errors }: NewCategoryFormProps) {
  const nameError = errors?.name?.[0]

  return (
    <form method="post" className="space-y-4">
      <div className="flex flex-row justify-end">
        <Button type="submit">Save</Button>
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="name" className={nameError ? 'text-destructive' : ''}>
          Name
        </Label>
        <Input
          id="name"
          name="name"
          placeholder="Category name"
          aria-invalid={!!nameError}
          className={nameError ? 'border-destructive' : ''}
          required
        />
        {nameError && <p className="text-sm text-destructive">{nameError}</p>}
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="slug">Slug (optional)</Label>
        <Input id="slug" name="slug" placeholder="auto-generated-from-name" />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="description">Description (optional)</Label>
        <Textarea id="description" name="description" placeholder="Short description" rows={3} />
      </div>
    </form>
  )
}
