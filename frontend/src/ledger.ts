import type { LedgerConfig, PartyInfo, Contract } from './types'

let config: LedgerConfig | null = null

export async function loadConfig(): Promise<LedgerConfig> {
  if (config) return config
  const res = await fetch('/ledger-config.json', { cache: 'no-store' })
  if (!res.ok) {
    throw new Error(
      'ledger-config.json not found — start the backend, then run scripts/gen-config.sh',
    )
  }
  config = (await res.json()) as LedgerConfig
  return config
}

export function getConfig(): LedgerConfig {
  if (!config) throw new Error('config not loaded')
  return config
}

// Fully-qualified template id, e.g. tid('Marketplace:Bid')
export function tid(suffix: string): string {
  return `${getConfig().packageId}:${suffix}`
}

async function call(path: string, party: PartyInfo, body: unknown): Promise<any> {
  const res = await fetch('/v1' + path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + party.token,
    },
    body: JSON.stringify(body),
  })
  const json = await res.json()
  if (json.status && json.status >= 400) {
    throw new Error(Array.isArray(json.errors) ? json.errors.join('; ') : 'request failed')
  }
  return json
}

export async function query<T = any>(
  party: PartyInfo,
  templateSuffix: string,
): Promise<Contract<T>[]> {
  const json = await call('/query', party, { templateIds: [tid(templateSuffix)] })
  return (json.result ?? []) as Contract<T>[]
}

export async function create(
  party: PartyInfo,
  templateSuffix: string,
  payload: unknown,
): Promise<any> {
  const json = await call('/create', party, { templateId: tid(templateSuffix), payload })
  return json.result
}

export async function exercise(
  party: PartyInfo,
  templateSuffix: string,
  contractId: string,
  choice: string,
  argument: unknown = {},
): Promise<any> {
  const json = await call('/exercise', party, {
    templateId: tid(templateSuffix),
    contractId,
    choice,
    argument,
  })
  return json.result
}
