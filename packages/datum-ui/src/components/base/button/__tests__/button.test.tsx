/// <reference types="@testing-library/jest-dom/vitest" />
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Button } from '../button'

describe('button', () => {
  it('renders children', () => {
    render(<Button>Click me</Button>)
    expect(screen.getByRole('button', { name: 'Click me' })).toBeInTheDocument()
  })

  it('defaults to type="button" (htmlType prop maps to native type)', () => {
    render(<Button>Default</Button>)
    expect(screen.getByRole('button')).toHaveAttribute('type', 'button')
  })

  it('sets htmlType to submit when specified', () => {
    render(<Button htmlType="submit">Submit</Button>)
    expect(screen.getByRole('button')).toHaveAttribute('type', 'submit')
  })

  it('calls onClick handler when clicked', async () => {
    const user = userEvent.setup()
    const handleClick = vi.fn()
    render(<Button onClick={handleClick}>Click</Button>)

    await user.click(screen.getByRole('button'))
    expect(handleClick).toHaveBeenCalledTimes(1)
  })

  it('does not call onClick when disabled', async () => {
    const user = userEvent.setup()
    const handleClick = vi.fn()
    render(
      <Button disabled onClick={handleClick}>
        Disabled
      </Button>,
    )

    await user.click(screen.getByRole('button'))
    expect(handleClick).not.toHaveBeenCalled()
  })

  it('is disabled when loading', () => {
    render(<Button loading>Loading</Button>)
    expect(screen.getByRole('button')).toBeDisabled()
  })

  it('renders spinner when loading', () => {
    render(<Button loading>Loading</Button>)
    const button = screen.getByRole('button')
    const spinner = button.querySelector('[aria-hidden="true"]')
    expect(spinner).toBeInTheDocument()
  })

  it('renders icon on the left by default', () => {
    const icon = <span data-testid="icon">I</span>
    render(<Button icon={icon}>Text</Button>)

    const button = screen.getByRole('button')
    const html = button.innerHTML
    const iconPos = html.indexOf('data-testid="icon"')
    const textPos = html.indexOf('Text')
    expect(iconPos).toBeLessThan(textPos)
  })

  it('renders icon on the right when iconPosition is right', () => {
    const icon = <span data-testid="icon">I</span>
    render(
      <Button icon={icon} iconPosition="right">
        Text
      </Button>,
    )

    const button = screen.getByRole('button')
    const html = button.innerHTML
    const iconPos = html.indexOf('data-testid="icon"')
    const textPos = html.indexOf('Text')
    expect(iconPos).toBeGreaterThan(textPos)
  })

  it('icon-only button (icon set, no children) gets px-0 class', () => {
    const icon = <span data-testid="icon">I</span>
    render(<Button icon={icon} />)
    const button = screen.getByRole('button')
    expect(button.className).toContain('px-0')
  })

  it('xs icon-only button is squared to w-7 (matches h-7)', () => {
    const icon = <span data-testid="icon">I</span>
    render(<Button size="xs" icon={icon} />)
    const button = screen.getByRole('button')
    expect(button.className).toContain('w-7')
    expect(button.className).toContain('px-0')
  })

  it('small icon-only button is squared to w-9 (matches h-9)', () => {
    const icon = <span data-testid="icon">I</span>
    render(<Button size="small" icon={icon} />)
    const button = screen.getByRole('button')
    expect(button.className).toMatch(/\bh-9\b/)
    expect(button.className).toMatch(/\bw-9\b/)
  })

  it('tightens padding on the start side for a left icon', () => {
    const icon = <span data-testid="icon">I</span>
    render(<Button icon={icon}>Text</Button>)
    const button = screen.getByRole('button')
    expect(button.className).toMatch(/\bps-3\b/)
    expect(button.className).not.toMatch(/\bpe-3\b/)
  })

  it('tightens padding on the end side for a right icon', () => {
    const icon = <span data-testid="icon">I</span>
    render(<Button size="large" icon={icon} iconPosition="right">Text</Button>)
    const button = screen.getByRole('button')
    expect(button.className).toMatch(/\bpe-6\b/)
    expect(button.className).not.toMatch(/\bps-6\b/)
  })

  it('tightens the start side while loading, where the spinner renders', () => {
    const icon = <span data-testid="icon">I</span>
    render(<Button loading icon={icon} iconPosition="right">Text</Button>)
    const button = screen.getByRole('button')
    expect(button.className).toMatch(/\bps-3\b/)
    expect(button.className).not.toMatch(/\bpe-3\b/)
  })

  it('leaves padding alone without an icon, and lets className override it', () => {
    const icon = <span data-testid="icon">I</span>
    const { rerender } = render(<Button>Text</Button>)
    expect(screen.getByRole('button').className).not.toMatch(/\bp[se]-/)
    rerender(<Button icon={icon} className="px-6">Text</Button>)
    expect(screen.getByRole('button').className).not.toMatch(/\bp[se]-/)
  })

  it('link-size icon-only button is not forced to a fixed width', () => {
    const icon = <span data-testid="icon">I</span>
    render(<Button theme="link" size="link" icon={icon} />)
    const button = screen.getByRole('button')
    expect(button.className).not.toMatch(/\bw-9\b/)
  })

  it('merges custom className', () => {
    render(<Button className="my-custom">Styled</Button>)
    expect(screen.getByRole('button')).toHaveClass('my-custom')
  })

  describe('type x theme variant combinations', () => {
    const types = [
      'primary',
      'secondary',
      'tertiary',
      'quaternary',
      'warning',
      'danger',
      'success',
    ] as const
    const themes = ['solid', 'light', 'outline', 'borderless'] as const

    it.each(
      types.flatMap(type => themes.map(theme => ({ type, theme }))),
    )('renders type=$type theme=$theme without error', ({ type, theme }) => {
      render(
        <Button type={type} theme={theme}>
          {type}
          -
          {theme}
        </Button>,
      )
      expect(screen.getByRole('button')).toBeInTheDocument()
    })
  })

  it('renders block variant with w-full class', () => {
    render(<Button block>Block</Button>)
    expect(screen.getByRole('button')).toHaveClass('w-full')
  })

  it('accepts a callback ref as well as a ref object', () => {
    const callbackRef = vi.fn()
    const objectRef = { current: null as HTMLButtonElement | null }
    render(
      <>
        <Button ref={callbackRef}>Callback</Button>
        <Button ref={objectRef}>Object</Button>
      </>,
    )
    expect(callbackRef).toHaveBeenCalledWith(screen.getByRole('button', { name: 'Callback' }))
    expect(objectRef.current).toBe(screen.getByRole('button', { name: 'Object' }))
  })
})
