/**
 * Avatar URLs that failed to load this session. Module-level so every row
 * showing the same broken URL falls back to initials without retrying it.
 */
const broken = new Set<string>()

export function isAvatarBroken(url: string): boolean {
  return broken.has(url)
}

export function markAvatarBroken(url: string): void {
  broken.add(url)
}

/** Forget every failure (tests). */
export function resetBrokenAvatars(): void {
  broken.clear()
}
