export interface PartyInfo {
  id: string
  token: string
}

export interface LedgerConfig {
  packageId: string
  ledgerId: string
  listingCid: string
  parties: Record<string, PartyInfo>
}

// A JSON API active contract (the bits we use).
export interface Contract<T = any> {
  contractId: string
  payload: T
  signatories: string[]
  observers: string[]
}
