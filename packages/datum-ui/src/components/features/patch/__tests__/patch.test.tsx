import type { PatchNode } from '@datum-cloud/datum-ui-assistant-core'
import { PATCH_POSE_EXPORTS, patchHelpful } from '@datum-cloud/datum-ui-assistant-core'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as patch from '../index'
import { PatchHelpful, PatchSleeping } from '../index'

function countPaths(nodes: readonly PatchNode[]): number {
  return nodes.reduce(
    (n, node) => n + (node.type === 'path' ? 1 : 0) + countPaths(node.children ?? []),
    0,
  )
}

const pascal = (name: string) => name.charAt(0).toUpperCase() + name.slice(1)

describe('patch poses', () => {
  it('renders the art viewBox and paths', () => {
    const { container } = render(<PatchHelpful />)
    const svg = container.querySelector('svg')!
    expect(svg.getAttribute('viewBox')).toBe('0 0 255 307')
    expect(container.querySelectorAll('svg path')).toHaveLength(countPaths(patchHelpful.nodes))
  })

  it('is decorative by default', () => {
    const { container } = render(<PatchHelpful />)
    const svg = container.querySelector('svg')!
    expect(svg.getAttribute('aria-hidden')).toBe('true')
    expect(svg.hasAttribute('role')).toBe(false)
  })

  it('title makes it an image', () => {
    const { container } = render(<PatchHelpful title="Patch" />)
    const svg = container.querySelector('svg')!
    expect(svg.getAttribute('role')).toBe('img')
    expect(svg.hasAttribute('aria-hidden')).toBe(false)
    expect(screen.getByRole('img', { name: 'Patch' })).toBeTruthy()
    const titleEl = svg.querySelector('title')!
    expect(titleEl.textContent).toBe('Patch')
    expect(svg.getAttribute('aria-labelledby')).toBe(titleEl.getAttribute('id'))
  })

  it('mask ids are unique per instance', () => {
    const { container } = render(
      <>
        <PatchSleeping />
        <PatchSleeping />
      </>,
    )
    const masks = [...container.querySelectorAll('mask')]
    expect(masks).toHaveLength(2)
    const ids = masks.map(m => m.getAttribute('id')!)
    expect(ids[0]).not.toBe(ids[1])
    for (const svg of container.querySelectorAll('svg')) {
      const own = svg.querySelector('mask')!.getAttribute('id')!
      const refs = [...svg.querySelectorAll('[mask]')].map(e => e.getAttribute('mask'))
      expect(refs.length).toBeGreaterThan(0)
      expect(refs.every(r => r === `url(#${own})`)).toBe(true)
    }
  })

  it('does not emit part ids as DOM ids', () => {
    const { container } = render(<PatchSleeping />)
    const ids = [...container.querySelectorAll('[id]')].map(e => e.tagName.toLowerCase())
    expect(ids.every(t => t === 'mask')).toBe(true)
  })

  it('exports a component for every pose', () => {
    for (const name of PATCH_POSE_EXPORTS) {
      expect(typeof (patch as Record<string, unknown>)[`Patch${pascal(name.replace(/^patch/, ''))}`]).toBe('function')
    }
    expect(patch).not.toHaveProperty('PatchCuriousLite')
    expect(Object.keys(patch).filter(name => /lite$/i.test(name))).toEqual([])
  })

  it('applies className', () => {
    const { container } = render(<PatchHelpful className="h-16 w-auto" />)
    expect(container.querySelector('svg')!.getAttribute('class')).toContain('h-16 w-auto')
  })
})
