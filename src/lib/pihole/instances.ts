import type { Instance, Settings } from '@/lib/settings/schema'
import { apiBaseUrl } from '@/lib/settings/url'

import { sha256Hex } from './hash'

/** Encodes UTF-8 `username:password` into an RFC 7617 HTTP Basic Authorization header value. */
export function encodeBasicAuthHeader(username: string, password: string): string {
  const bytes = new TextEncoder().encode(`${username}:${password}`)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return `Basic ${btoa(binary)}`
}

/** Everything the API layer needs to talk to one Pi-hole. */
export interface InstanceContext {
  id: string
  name: string
  url: string
  apiBase: string
  password: string
  passwordHash: string
  basicAuthHeader: string | null
  timeoutMs: number
}

export async function toContext(instance: Instance, timeoutMs: number): Promise<InstanceContext> {
  const basicAuthHeader =
    instance.basicAuth?.enabled && instance.basicAuth.username !== ''
      ? encodeBasicAuthHeader(instance.basicAuth.username, instance.basicAuth.password)
      : null
  const authMaterial = basicAuthHeader ? `${instance.password}\0${basicAuthHeader}` : instance.password

  return {
    id: instance.id,
    name: instance.name,
    url: instance.url,
    apiBase: apiBaseUrl(instance.url),
    password: instance.password,
    passwordHash: await sha256Hex(authMaterial),
    basicAuthHeader,
    timeoutMs
  }
}

export function resolveContexts(settings: Settings): Promise<InstanceContext[]> {
  return Promise.all(settings.instances.map((instance) => toContext(instance, settings.requestTimeoutMs)))
}
