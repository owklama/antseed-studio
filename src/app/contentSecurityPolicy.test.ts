import { describe, expect, it } from 'vitest'
import { RELAY_URL } from '../network/config.ts'
import { DEFAULT_RELAY_URL, contentSecurityPolicy, relaySources } from './contentSecurityPolicy.ts'

const directive = (policy: string, name: string): string[] =>
  policy
    .split('; ')
    .find((part) => part.startsWith(`${name} `))!
    .split(' ')
    .slice(1)

describe('the content security policy', () => {
  const policy = contentSecurityPolicy(DEFAULT_RELAY_URL)

  it('runs only the script files served with the page', () => {
    expect(directive(policy, 'script-src')).toEqual(["'self'", "'wasm-unsafe-eval'"])
    expect(policy).not.toContain("'unsafe-eval'")
    expect(directive(policy, 'script-src')).not.toContain("'unsafe-inline'")
    expect(directive(policy, 'default-src')).toEqual(["'none'"])
    expect(directive(policy, 'object-src')).toEqual(["'none'"])
    expect(directive(policy, 'base-uri')).toEqual(["'none'"])
    expect(directive(policy, 'form-action')).toEqual(["'none'"])
  })

  it('lets the page reach the relay, the wallets and a seller’s link', () => {
    const connect = directive(policy, 'connect-src')
    expect(connect).toEqual(expect.arrayContaining(["'self'", 'https:', 'wss:', 'blob:', 'http://127.0.0.1:8917', 'ws://127.0.0.1:8917']))
    // Never plain http or ws to anywhere but the relay.
    expect(connect).not.toContain('http:')
    expect(connect).not.toContain('ws:')
    expect(connect).not.toContain('*')
  })

  it('names the same default relay as the network code', () => {
    expect(RELAY_URL).toBe(DEFAULT_RELAY_URL)
  })

  it('adds nothing for a relay served over https', () => {
    expect(relaySources('https://relay.example.com')).toEqual([])
    expect(relaySources('http://relay.example.com:9000/path')).toEqual(['http://relay.example.com:9000', 'ws://relay.example.com:9000'])
    expect(relaySources('not an address')).toEqual([])
  })

  it('plays and shows the user’s own files', () => {
    expect(directive(policy, 'media-src')).toContain('blob:')
    expect(directive(policy, 'img-src')).toEqual(expect.arrayContaining(['blob:', 'data:']))
  })
})
