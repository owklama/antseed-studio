/**
 * Signed payment state, kept in a file. The buyer signs a running total for
 * each payment channel; a seller holds the latest signature. If the buyer
 * forgot its own total it could not carry a channel on after a restart, so
 * every change is on disk before the call that made it returns, and so before
 * the signature it belongs to is sent.
 */
import { MemoryChannelStore } from '@antseed/web-sdk'
import { readJson, writeWhole } from './home.ts'

type Channel = Parameters<MemoryChannelStore['upsertChannel']>[0]
type Services = NonNullable<Parameters<MemoryChannelStore['replaceMetadataServiceTotals']>[1]>

interface Saved {
  channels: [string, Channel][]
  serviceTotals: [string, Services[number][]][]
}

const BIG = '$bigint'
const freeze = (_key: string, value: unknown) => (typeof value === 'bigint' ? { [BIG]: value.toString() } : value)
const thaw = (_key: string, value: unknown) => {
  if (value && typeof value === 'object' && BIG in value && Object.keys(value).length === 1) return BigInt((value as Record<string, string>)[BIG])
  return value
}

export class FileChannelStore extends MemoryChannelStore {
  readonly #path: string

  constructor(path: string) {
    super()
    this.#path = path
    const saved = readJson<Saved>(path, { channels: [], serviceTotals: [] }, thaw)
    this.channels = new Map(saved.channels)
    this.serviceTotals = new Map(saved.serviceTotals)
  }

  /**
   * The running total already signed for each channel, by its id in lower
   * case. Read when the server starts: a later signature for one of these
   * channels adds only what it signs above this.
   */
  signedTotals(): Map<string, bigint> {
    return new Map([...this.channels].map(([id, channel]) => [id.toLowerCase(), BigInt(channel.authMax || '0')]))
  }

  #save(): void {
    const saved: Saved = { channels: [...this.channels], serviceTotals: [...this.serviceTotals] }
    writeWhole(this.#path, `${JSON.stringify(saved, freeze)}\n`)
  }

  override upsertChannel(channel: Channel): void {
    super.upsertChannel(channel)
    this.#save()
  }

  override updateChannelStatus(...args: Parameters<MemoryChannelStore['updateChannelStatus']>): void {
    super.updateChannelStatus(...args)
    this.#save()
  }

  override replaceMetadataServiceTotals(...args: Parameters<MemoryChannelStore['replaceMetadataServiceTotals']>): void {
    super.replaceMetadataServiceTotals(...args)
    this.#save()
  }
}
