/**
 * A configurable network endpoint (the Sui gRPC and GraphQL URLs). Only https is accepted, credentials in the
 * "user:password@host" form are refused (a provider key belongs in the path or query part), and anything else
 * falls back to the default, so a typo can never send traffic to an unexpected place.
 */
export interface Endpoint {
  url: string
  host: string
  /** true when no valid override was given and the Sui Foundation public endpoint is used */
  isDefault: boolean
}

export function parseHttpsEndpoint(raw: unknown, fallback: string): Endpoint {
  const v = String(raw ?? '').trim()
  const fb = (): Endpoint => ({ url: fallback, host: new URL(fallback).host, isDefault: true })
  if (!v) return fb()
  try {
    const u = new URL(v)
    if (u.protocol !== 'https:' || !u.hostname || u.username || u.password) return fb()
    return { url: v, host: u.host, isDefault: false }
  } catch {
    return fb()
  }
}
