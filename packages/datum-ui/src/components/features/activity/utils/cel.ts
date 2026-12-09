/**
 * A CEL single-quoted string literal. Escapes backslash and quote, the
 * common control characters (\n, \r, \t), and any other control character
 * as \uXXXX, so user input can never break out of the literal.
 */
export function celString(value: string): string {
  // eslint-disable-next-line no-control-regex
  const escaped = value.replace(/[\\'\u0000-\u001F\u007F]/g, (ch) => {
    switch (ch) {
      case '\\':
        return '\\\\'
      case '\'':
        return '\\\''
      case '\n':
        return '\\n'
      case '\r':
        return '\\r'
      case '\t':
        return '\\t'
      default:
        return `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`
    }
  })
  return `'${escaped}'`
}
