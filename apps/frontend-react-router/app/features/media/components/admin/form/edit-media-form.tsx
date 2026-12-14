import type { MediaPublic } from '~/client'
import { MediaForm } from './media-form'
import { MediaFormFields } from './media-form-fields'

type EditMediaFormProps = {
  media: MediaPublic
  errors?: Record<string, string[] | undefined>
}

export function EditMediaForm({ media, errors }: EditMediaFormProps) {
  return (
    <MediaForm error={errors?.form?.[0]} submitLabel="Save changes">
      <MediaFormFields alt={media.alt_text} currentUrl={media.url ?? undefined} errors={errors} />
    </MediaForm>
  )
}
