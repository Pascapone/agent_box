const SECRET_PATTERNS = [/token\s*=\s*[^\s]+/gi, /password\s*=\s*[^\s]+/gi, /secret\s*=\s*[^\s]+/gi]

export function redactSensitive(value: string): string {
  return SECRET_PATTERNS.reduce((current, pattern) => {
    return current.replace(pattern, (match) => {
      const [key] = match.split('=')
      return `${key}=***REDACTED***`
    })
  }, value)
}
