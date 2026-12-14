// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CategoryPublic, PostPublic } from '~/client'
import { PostComposer } from './PostComposer'

const category: CategoryPublic = {
  id: 'category-1',
  name: 'News',
  slug: 'news',
  description: null,
  created_at: new Date().toISOString(),
}

const lexicalContent = JSON.stringify({
  root: {
    children: [
      {
        children: [
          {
            detail: 0,
            format: 0,
            mode: 'normal',
            style: '',
            text: 'Existing content',
            type: 'text',
            version: 1,
          },
        ],
        direction: 'ltr',
        format: '',
        indent: 0,
        type: 'paragraph',
        version: 1,
      },
    ],
    direction: 'ltr',
    format: '',
    indent: 0,
    type: 'root',
    version: 1,
  },
})

afterEach(cleanup)

describe('PostComposer', () => {
  it('submits editor content, status, and category when publishing an existing post', async () => {
    const submitted = vi.fn()
    const post: PostPublic = {
      id: 'post-1',
      title: 'Existing post',
      content: lexicalContent,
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
          path: '/admin/posts',
          element: <div>Posts List</div>,
        },
        {
          path: '/admin/posts/:id',
          element: <PostComposer post={post} categories={[category]} />,
          action: async ({ request }) => {
            const data = await request.formData()
            submitted(Object.fromEntries(data))
            return {
              success: true,
              post: {
                ...post,
                title: String(data.get('title')),
                status: String(data.get('status')) as 'draft' | 'published',
              },
            }
          },
        },
      ],
      { initialEntries: ['/admin/posts/post-1'] },
    )

    render(<RouterProvider router={router} />)

    await waitFor(() =>
      expect(screen.getByTestId('post-editor').textContent).toBe('Existing content'),
    )

    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Updated post' } })
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }))

    await waitFor(() => expect(submitted).toHaveBeenCalledOnce())
    const [payload] = submitted.mock.calls[0]
    expect(payload.title).toBe('Updated post')
    expect(payload.status).toBe('published')
    expect(payload.category_id).toBe(category.id)
    expect(JSON.parse(payload.content).root.children[0].children[0].text).toBe('Existing content')

    await waitFor(() => expect(screen.getByText('Posts List')).toBeTruthy())
  })

  it('saves a draft for a new post and redirects to its edit route', async () => {
    const submitted = vi.fn()
    const createdPost: PostPublic = {
      id: 'new-post-1',
      title: 'Draft title',
      content: lexicalContent,
      excerpt: '',
      reading_time: 1,
      status: 'draft',
      category_id: null,
      author_id: 'user-1',
      author: { id: 'user-1', name: 'Test User' },
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      published_at: null,
    }

    const router = createMemoryRouter(
      [
        {
          path: '/admin/posts/new',
          element: <PostComposer categories={[]} isSuperuser />,
          action: async ({ request }) => {
            const data = await request.formData()
            submitted(Object.fromEntries(data))
            return { success: true, post: createdPost }
          },
        },
        {
          path: '/admin/posts/:id',
          element: <div>Edit Draft Page</div>,
        },
      ],
      { initialEntries: ['/admin/posts/new'] },
    )

    render(<RouterProvider router={router} />)

    expect(screen.getByText(/No categories available yet/i)).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Draft title' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }))

    await waitFor(() => expect(submitted).toHaveBeenCalledOnce())
    expect(submitted.mock.calls[0][0].status).toBe('draft')
    await waitFor(() => expect(screen.getByText('Edit Draft Page')).toBeTruthy())
  })

  it('inserts an uploaded image into the rich text editor', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          id: 'media-1',
          url: 'http://localhost:8000/api/v1/media/media-1/file',
          alt: 'sample',
          width: 400,
          height: 300,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )

    try {
      const router = createMemoryRouter(
        [{ path: '/admin/posts/new', element: <PostComposer categories={[]} /> }],
        { initialEntries: ['/admin/posts/new'] },
      )
      const { container } = render(<RouterProvider router={router} />)

      const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement
      const file = new File(['fake-image'], 'sample.png', { type: 'image/png' })
      fireEvent.change(fileInput, { target: { files: [file] } })

      await waitFor(() => {
        const img = container.querySelector('img')
        expect(img).toBeTruthy()
        expect(img?.getAttribute('src')).toBe('http://localhost:8000/api/v1/media/media-1/file')
        expect(img?.getAttribute('alt')).toBe('sample')
        expect(img?.className).toContain('mr-auto')
      })

      const img = container.querySelector('img') as HTMLImageElement
      fireEvent.click(img)
      fireEvent.click(screen.getByRole('button', { name: 'Align center' }))
      await waitFor(() => {
        expect(container.querySelector('img')?.className).toContain('mx-auto')
      })

      fireEvent.click(screen.getByRole('button', { name: 'Align right' }))
      await waitFor(() => {
        expect(container.querySelector('img')?.className).toContain('ml-auto')
      })
    } finally {
      fetchSpy.mockRestore()
    }
  })
})
