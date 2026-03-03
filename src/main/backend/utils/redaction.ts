const SECRET_PATTERNS = [
  /token\s*=\s*[^\s]+/gi,
  /token:\s*[^\s]+/gi,
  /password\s*=\s*[^\s]+/gi,
  /secret\s*=\s*[^\s]+/gi,
  /x-access-token:[^\s]+/gi,
  /bearer\s+[a-z0-9_\-\.]+/gi,
  /authorization:\s*bearer\s+[^\s]+/gi,
  /authorization:\s*token\s+[^\s]+/gi,
  /-----begin [^-]+ private key-----[\s\S]*?-----end [^-]+ private key-----/gi
]

export function redactSensitive(value: string): string {
  return SECRET_PATTERNS.reduce((current, pattern) => {
    return current.replace(pattern, (match) => {
      const eqIndex = match.indexOf('=')
      if (eqIndex >= 0) {
        return `${match.slice(0, eqIndex)}=***REDACTED***`
      }
      const colonIndex = match.indexOf(':')
      if (colonIndex >= 0) {
        return `${match.slice(0, colonIndex)}: ***REDACTED***`
      }
      return '***REDACTED***'
    })
  }, value)
}
