/**
 * The walk over a seller snapshot that every offer reader starts from, and the
 * one call into the SDK's billing code that every quote is worked out by.
 * Pure. What counts as an offer is left to the readers (`offers.ts` for the
 * editor, `generationOffers.ts` for the Image and Video pages).
 */
import { CONNECTION_CAPABILITY_WEBRTC_V1, captureUnitBillingContext, estimateUnitRequestCost, type RequestInput, type SellerSummary } from '@antseed/web-sdk'

export type Capabilities = NonNullable<SellerSummary['providerServiceCapabilities']>[string]['services'][string]
export type UnitModel = Parameters<typeof estimateUnitRequestCost>[0]
export type VideoOptions = NonNullable<Capabilities['video']>

/** One service of one seller, with everything the seller says about it. */
export interface Listing {
  seller: SellerSummary
  provider: string
  service: string
  capabilities: Capabilities
  /** The API protocols the seller serves it over. */
  protocols: readonly string[]
  /** Its unit prices, by protocol. A protocol with none is refused by the buyer. */
  unitModels: Record<string, UnitModel | undefined>
  /** A browser can open a connection: the seller has a public address and speaks WebRTC. */
  reachable: boolean
  /** The seller's own word on the service's health, if it gives one. */
  healthStatus: string | undefined
}

/** The seller reports the service as not working. */
export function isFailing(status: string | undefined): boolean {
  return status === 'failing' || status === 'unavailable' || status === 'unhealthy'
}

/** Every service of every seller in the snapshot. */
export function* listings(sellers: readonly SellerSummary[]): Generator<Listing> {
  for (const seller of sellers) {
    const reachable = Boolean(seller.publicAddress) && Boolean(seller.capabilities?.includes(CONNECTION_CAPABILITY_WEBRTC_V1))
    for (const [provider, entry] of Object.entries(seller.providerServiceCapabilities ?? {})) {
      for (const [service, capabilities] of Object.entries(entry.services)) {
        yield {
          seller,
          provider,
          service,
          capabilities,
          protocols: seller.providerServiceApiProtocols?.[provider]?.services[service] ?? [],
          unitModels: (seller.providerServiceUnitBillingModels?.[provider]?.services[service] ?? {}) as Record<string, UnitModel | undefined>,
          reachable,
          healthStatus: seller.providerServiceHealth?.[provider]?.services[service]?.status,
        }
      }
    }
  }
}

type BillingArgs = Parameters<typeof captureUnitBillingContext>[0]

export interface BillableOffer {
  peerId: string
  provider: string
  service: string
  protocol: BillingArgs['serviceApiProtocol']
  videoOptions?: VideoOptions | undefined
}

/**
 * What the buyer's billing reads from one request: the attributes a price is
 * matched by and the usage it is counted by. Throws, as the SDK does, for a
 * request it cannot price.
 */
export function billingOf(offer: BillableOffer, request: RequestInput) {
  const body = typeof request.body === 'string' ? new TextEncoder().encode(request.body) : (request.body ?? new Uint8Array(0))
  return captureUnitBillingContext({
    sellerPeerId: offer.peerId,
    provider: offer.provider,
    service: offer.service,
    serviceApiProtocol: offer.protocol,
    request: {
      requestId: 'quote',
      method: 'POST',
      path: request.path,
      headers: { ...request.headers, 'x-antseed-provider': offer.provider },
      body,
    },
    ...(offer.videoOptions ? { videoOptions: offer.videoOptions } : {}),
  })
}
