// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CategoryPublic, PostPublic } from '~/client'
import { PostForm } from './post-form'

const category: CategoryPublic = {
  id: 'category-1',
  name: 'News',
  slug: 'news',
  description: null,
  created_at: new Date().toISOString(),
}
afterEach(cleanup)

describe('admin post form', () => {
  it('submits editor content and exactly one category value from the edit form', async () => {
    const submitted = vi.fn()
    const post: PostPublic = {
      id: 'post-1',
      title: 'Existing post',
      content: 'Existing content',
      excerpt: 'Existing content',
      reading_time: 1,
      status: 'draft',
      category_id: category.id,
      author_id: 'user-1',
      author: { id: 'user-1', name: 'Test User' },
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      published_at: null,
    }
    const router = createMemoryRouter(
      [
        {
          path: '/admin/posts/:id',
          element: <PostForm post={post} categories={[category]} />,
          action: async ({ request }) => {
            const data = await request.formData()
            submitted(Object.fromEntries(data), data.getAll('categoryId'))
            return null
          },
        },
      ],
      { initialEntries: ['/admin/posts/post-1'] },
    )
    render(<RouterProvider router={router} />)
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: 'Post content' }).textContent).toBe(
        'Existing content',
      ),
    )
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Updated post' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save post' }))
    await waitFor(() => expect(submitted).toHaveBeenCalledOnce())
    const [data, categories] = submitted.mock.calls[0]
    expect(data.title).toBe('Updated post')
    expect(categories).toEqual([category.id])
    expect(JSON.parse(data.content).root.children[0].children[0].text).toBe('Existing content')
  })

  it('allows creating posts even when no categories exist', () => {
    const router = createMemoryRouter([{ path: '/', element: <PostForm categories={[]} /> }])
    render(<RouterProvider router={router} />)
    expect(screen.getByRole('button', { name: 'Save post' }).hasAttribute('disabled')).toBe(false)
  })
})
