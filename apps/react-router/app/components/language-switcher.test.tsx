// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as runtime from '~/paraglide/runtime'
import { LanguageSwitcher } from './language-switcher'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('LanguageSwitcher', () => {
  it('renders current language name in the trigger', () => {
    vi.spyOn(runtime, 'getLocale').mockReturnValue('en')

    render(<LanguageSwitcher />)

    const trigger = screen.getByRole('combobox', { name: /select language/i })
    expect(trigger).toBeDefined()
    expect(trigger.textContent).toContain('English')
  })

  it('renders Bahasa Indonesia when current locale is id', () => {
    vi.spyOn(runtime, 'getLocale').mockReturnValue('id')

    render(<LanguageSwitcher />)

    const trigger = screen.getByRole('combobox', { name: /select language/i })
    expect(trigger).toBeDefined()
    expect(trigger.textContent).toContain('Bahasa Indonesia')
  })
})
