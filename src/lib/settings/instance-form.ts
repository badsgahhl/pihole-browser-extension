import type { BasicAuth, Instance } from './schema'
import { InvalidUrlError, normalizeInstanceUrl } from './url'

export const NAME_MAX_LENGTH = 40

export type InstanceFormErrorCode =
  | 'name_required'
  | 'url_empty'
  | 'url_scheme'
  | 'url_invalid'
  | 'duplicate_instance'
  | 'basic_auth_username_required'

export interface InstanceFormInput {
  name: string
  url: string
  password: string
  basicAuth?: BasicAuth
}

export interface InstanceFormErrors {
  name?: InstanceFormErrorCode
  url?: InstanceFormErrorCode
  basicAuthUsername?: InstanceFormErrorCode
}

export type InstanceFormResult = { ok: true; value: InstanceFormInput } | { ok: false; errors: InstanceFormErrors }

/** Checks what was typed into the instance form against the other configured instances. */
export function validateInstanceForm(input: InstanceFormInput, others: readonly Instance[]): InstanceFormResult {
  const errors: InstanceFormErrors = {}

  const name = input.name.trim().slice(0, NAME_MAX_LENGTH)
  if (!name) errors.name = 'name_required'

  let url = ''
  try {
    url = normalizeInstanceUrl(input.url)
  } catch (error) {
    errors.url = error instanceof InvalidUrlError ? `url_${error.reason}` : 'url_invalid'
  }
  if (url && others.some((other) => other.url.toLowerCase() === url.toLowerCase())) {
    errors.url = 'duplicate_instance'
  }

  let basicAuth: BasicAuth | undefined
  if (input.basicAuth) {
    const username = input.basicAuth.username.trim()
    const authPassword = input.basicAuth.password
    if (input.basicAuth.enabled && !username) {
      errors.basicAuthUsername = 'basic_auth_username_required'
    } else if (input.basicAuth.enabled || username !== '' || authPassword !== '') {
      basicAuth = { enabled: input.basicAuth.enabled, username, password: authPassword }
    }
  }

  if (errors.name || errors.url || errors.basicAuthUsername) return { ok: false, errors }
  return {
    ok: true,
    value: { name, url, password: input.password, ...(basicAuth !== undefined && { basicAuth }) }
  }
}

/** Replaces the instance with the same id, or appends it, keeping the configured order. */
export function upsertInstance(instances: readonly Instance[], instance: Instance): Instance[] {
  if (!instances.some((entry) => entry.id === instance.id)) return [...instances, instance]
  return instances.map((entry) => (entry.id === instance.id ? instance : entry))
}
