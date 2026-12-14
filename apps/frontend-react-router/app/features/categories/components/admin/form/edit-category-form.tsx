import type { CategoryPublic } from '~/client'
import { Button } from '~/components/ui/button'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'
import { Textarea } from '~/components/ui/textarea'

interface EditCategoryFormProps {
  category: CategoryPublic
  errors?: Record<string, string[] | undefined>
}

export function EditCategoryForm({ category, errors }: EditCategoryFormProps) {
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
          defaultValue={category.name || ''}
          aria-invalid={!!nameError}
          className={nameError ? 'border-destructive' : ''}
          required
        />
        {nameError && <p className="text-sm text-destructive">{nameError}</p>}
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="slug">Slug</Label>
        <Input id="slug" name="slug" defaultValue={category.slug || ''} />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="description">Description (optional)</Label>
        <Textarea
          id="description"
          name="description"
          defaultValue={category.description || ''}
          rows={3}
        />
      </div>
    </form>
  )
}
