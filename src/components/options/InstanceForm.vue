<template>
  <section
    :aria-label="heading"
    class="bg-card border-border-strong grid rounded-sm border md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]"
  >
    <form class="border-border flex flex-col gap-3 px-[18px] py-4 md:border-r" novalidate @submit.prevent="save">
      <PanelHeading>{{ heading }}</PanelHeading>

      <FormField :label="t('options.instances.name')" for-id="instance-name" :error="errorText(errors.name)">
        <BaseInput
          id="instance-name"
          v-model="form.name"
          :maxlength="NAME_MAX_LENGTH"
          autocomplete="off"
          :aria-invalid="errors.name ? 'true' : undefined"
          :aria-describedby="errors.name ? 'instance-name-error' : undefined"
        />
      </FormField>

      <FormField
        :label="t('options.instances.address')"
        for-id="instance-url"
        :hint="t('options.instances.addressHint')"
        :error="errorText(errors.url)"
      >
        <BaseInput
          id="instance-url"
          v-model="form.url"
          mono
          type="text"
          inputmode="url"
          autocomplete="off"
          spellcheck="false"
          placeholder="http://pi.hole"
          :aria-invalid="errors.url ? 'true' : undefined"
          :aria-describedby="errors.url ? 'instance-url-error' : 'instance-url-hint'"
        />
      </FormField>

      <FormField
        :label="t('options.instances.password')"
        for-id="instance-password"
        :hint="t('options.instances.passwordHint')"
      >
        <!-- The reveal button overlays the field on purpose; shadcn's input-group is not vendored here. -->
        <div class="relative">
          <BaseInput
            id="instance-password"
            v-model="form.password"
            mono
            :type="showPassword ? 'text' : 'password'"
            autocomplete="off"
            class="pr-9"
            aria-describedby="instance-password-hint"
          />
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            class="absolute top-0.5 right-0.5"
            :aria-label="showPassword ? t('options.instances.hidePassword') : t('options.instances.showPassword')"
            :aria-pressed="showPassword"
            @click="showPassword = !showPassword"
          >
            <EyeOffIcon v-if="showPassword" />
            <EyeIcon v-else />
          </Button>
        </div>
      </FormField>

      <div class="flex flex-col gap-2.5 pt-0.5">
        <label class="text-ink-2 flex cursor-pointer items-center gap-2 text-xs font-medium select-none">
          <input
            id="instance-basic-auth-enabled"
            v-model="basicAuthEnabled"
            type="checkbox"
            class="border-border-strong bg-background accent-primary focus-visible:ring-ring focus-visible:ring-offset-background size-3.5 rounded-[3px] border focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:outline-none"
          />
          <span>{{ t('options.instances.basicAuthToggle') }}</span>
        </label>

        <div v-if="basicAuthEnabled" class="border-border flex flex-col gap-3 border-l-2 pl-3">
          <FormField
            :label="t('options.instances.basicAuthUsername')"
            for-id="instance-basic-auth-username"
            :error="errorText(errors.basicAuthUsername)"
          >
            <BaseInput
              id="instance-basic-auth-username"
              v-model="basicAuthUsername"
              mono
              autocomplete="off"
              spellcheck="false"
              :aria-invalid="errors.basicAuthUsername ? 'true' : undefined"
              :aria-describedby="errors.basicAuthUsername ? 'instance-basic-auth-username-error' : undefined"
            />
          </FormField>

          <FormField
            :label="t('options.instances.basicAuthPassword')"
            for-id="instance-basic-auth-password"
            :hint="t('options.instances.basicAuthPasswordHint')"
          >
            <div class="relative">
              <BaseInput
                id="instance-basic-auth-password"
                v-model="basicAuthPassword"
                mono
                :type="showBasicAuthPassword ? 'text' : 'password'"
                autocomplete="off"
                class="pr-9"
                aria-describedby="instance-basic-auth-password-hint"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                class="absolute top-0.5 right-0.5"
                :aria-label="
                  showBasicAuthPassword
                    ? t('options.instances.hideBasicAuthPassword')
                    : t('options.instances.showBasicAuthPassword')
                "
                :aria-pressed="showBasicAuthPassword"
                @click="showBasicAuthPassword = !showBasicAuthPassword"
              >
                <EyeOffIcon v-if="showBasicAuthPassword" />
                <EyeIcon v-else />
              </Button>
            </div>
          </FormField>
        </div>
      </div>

      <div class="mt-1 flex gap-1.5">
        <Button type="submit" variant="default" size="sm" :disabled="busy">{{ t('common.save') }}</Button>
        <Button type="button" variant="secondary" size="sm" :disabled="busy" @click="emit('cancel')">
          {{ t('common.cancel') }}
        </Button>
      </div>
    </form>

    <ConnectionPanel
      :phase="phase"
      :outcome="outcome"
      :status="instance ? status : null"
      :access="access"
      :host="host"
      @test="test"
    />
  </section>
</template>

<script setup lang="ts">
import { EyeIcon, EyeOffIcon } from '@lucide/vue'
import { watchDebounced } from '@vueuse/core'
import { computed, reactive, ref } from 'vue'

import { i18n } from '#i18n'
import BaseInput from '@/components/base/BaseInput.vue'
import FormField from '@/components/base/FormField.vue'
import PanelHeading from '@/components/base/PanelHeading.vue'
import { Button } from '@/components/ui/button'
import { errorDataFrom } from '@/lib/error-messages'
import { sendMessage } from '@/lib/messaging'
import { hasHostPermission, requestHostPermission } from '@/lib/permissions'
import type { InstanceTestResult } from '@/lib/pihole/actions'
import {
  type InstanceFormErrorCode,
  type InstanceFormErrors,
  type InstanceFormInput,
  NAME_MAX_LENGTH,
  upsertInstance,
  validateInstanceForm
} from '@/lib/settings/instance-form'
import { type Instance, newInstanceId } from '@/lib/settings/schema'
import { normalizeInstanceUrl } from '@/lib/settings/url'
import type { InstanceStatus } from '@/lib/state'

import ConnectionPanel, { type AccessState, type EditorPhase, type TestOutcome } from './ConnectionPanel.vue'

const props = defineProps<{
  /** The instance being edited, `null` for a new one. */
  instance: Instance | null
  /** Every configured instance, in order; the saved list is derived from it. */
  instances: Instance[]
  status: InstanceStatus | null
}>()
const emit = defineEmits<{ saved: [instance: Instance]; cancel: [] }>()

const t = i18n.t

const form = reactive<InstanceFormInput>({
  name: props.instance?.name ?? '',
  url: props.instance?.url ?? '',
  password: props.instance?.password ?? ''
})
const errors = ref<InstanceFormErrors>({})
const showPassword = ref(false)
const basicAuthEnabled = ref(props.instance?.basicAuth?.enabled ?? false)
const basicAuthUsername = ref(props.instance?.basicAuth?.username ?? '')
const basicAuthPassword = ref(props.instance?.basicAuth?.password ?? '')
const showBasicAuthPassword = ref(false)
const phase = ref<EditorPhase>('idle')
const outcome = ref<TestOutcome>({ kind: 'none' })
const access = ref<AccessState>('unknown')

const busy = computed(() => phase.value !== 'idle')
const others = computed(() => props.instances.filter((entry) => entry.id !== props.instance?.id))
const heading = computed(() =>
  props.instance ? t('options.instances.editing', [props.instance.name]) : t('options.instances.new')
)

const normalizedUrl = computed(() => {
  try {
    return normalizeInstanceUrl(form.url)
  } catch {
    return null
  }
})
const host = computed(() => (normalizedUrl.value ? new URL(normalizedUrl.value).host : ''))

watchDebounced(
  normalizedUrl,
  async (url, _previous, onCleanup) => {
    if (!url) {
      access.value = 'unknown'
      return
    }
    let stale = false
    onCleanup(() => (stale = true))
    const granted = await hasHostPermission(url)
    if (!stale) access.value = granted ? 'granted' : 'pending'
  },
  { debounce: 250, immediate: true }
)

function errorText(code: InstanceFormErrorCode | undefined): string | null {
  return code ? t(`errors.${code}`) : null
}

function prepare(): InstanceFormInput | null {
  const checked = validateInstanceForm(
    {
      ...form,
      basicAuth: {
        enabled: basicAuthEnabled.value,
        username: basicAuthUsername.value,
        password: basicAuthPassword.value
      }
    },
    others.value
  )
  if (!checked.ok) {
    errors.value = checked.errors
    return null
  }
  errors.value = {}
  return checked.value
}

/**
 * Asks the browser for the origin and the background for a test login. Runs synchronously up to
 * the permission request so the click or submit still counts as a user gesture.
 */
async function connect(value: InstanceFormInput): Promise<InstanceTestResult | null> {
  phase.value = 'testing'
  outcome.value = { kind: 'none' }
  try {
    const granted = await requestHostPermission(value.url)
    access.value = granted ? 'granted' : 'denied'
    if (!granted) {
      outcome.value = { kind: 'error', error: { kind: 'permission', message: 'not granted' } }
      return null
    }
    const result = await sendMessage('testInstance', {
      url: value.url,
      password: value.password,
      ...(value.basicAuth !== undefined && { basicAuth: value.basicAuth })
    })
    if (!result.ok) {
      outcome.value = { kind: 'error', error: result.error ?? { kind: 'unknown', message: '' } }
      return null
    }
    outcome.value = { kind: 'ok', result }
    return result
  } catch (error) {
    outcome.value = { kind: 'error', error: errorDataFrom(error) }
    return null
  } finally {
    if (phase.value === 'testing') phase.value = 'idle'
  }
}

async function test(): Promise<void> {
  const value = prepare()
  if (value) await connect(value)
}

async function save(): Promise<void> {
  const value = prepare()
  if (!value) return
  const result = await connect(value)
  if (!result) return
  phase.value = 'saving'
  const instance: Instance = { id: props.instance?.id ?? newInstanceId(), ...value }
  try {
    await sendMessage('saveSettings', { instances: upsertInstance(props.instances, instance) })
    emit('saved', instance)
  } catch (error) {
    outcome.value = { kind: 'error', error: errorDataFrom(error) }
  } finally {
    phase.value = 'idle'
  }
}
</script>
