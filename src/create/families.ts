/**
 * Offers grouped the way the top bar's menus name models: by family. The
 * grouping and the order are the chrome's own (`collapseFamilies`), fed with
 * the offers a browser can use, so both places always agree on what a family
 * is. A model no rule knows comes after the families under its own id, marked
 * as not `named`: the menu keeps those in a closed "More models" group.
 */
import { collapseFamilies, familyOf, type ModelKind, type NetworkModel } from '../network/modelFamilies'
import type { GenerationOffer } from '../network/generationOffers'
import { isAdultModel } from './adultModels'

export interface OfferFamily<O extends GenerationOffer> {
  /** "Seedance 2.0", or the model's id when no family rule knows it. */
  name: string
  /** One or two letters shown when we hold no mark for the maker. */
  monogram: string
  /** True for a family a rule names; false for a model listed under its raw id. */
  named: boolean
  /** Marked as adult content by its id or name (see `adultModels.ts`). */
  adult: boolean
  offers: O[]
}

function inputsOf(offer: GenerationOffer): string[] {
  if (offer.kind === 'image') return ['text']
  return [...(offer.firstFrame ? ['first_frame'] : []), ...(offer.lastFrameField ? ['last_frame'] : [])]
}

export function groupFamilies<O extends GenerationOffer>(kind: ModelKind, offers: readonly O[]): OfferFamily<O>[] {
  const byService = new Map<string, O[]>()
  for (const offer of offers) byService.set(offer.service, [...(byService.get(offer.service) ?? []), offer])

  const catalog: NetworkModel[] = [...byService.entries()].map(([id, sold]) => ({
    kind,
    id,
    sellers: sold.length,
    inputs: [...new Set(sold.flatMap(inputsOf))],
    resolutions: sold.flatMap((offer) => (offer.kind === 'video' ? offer.resolutions : [])),
    maxSeconds: null,
  }))

  const families: OfferFamily<O>[] = collapseFamilies(catalog).map((family) => ({ name: family.name, monogram: family.monogram, named: true, adult: false, offers: [] }))
  const named = new Map(families.map((family) => [family.name, family]))
  const loose: OfferFamily<O>[] = []
  for (const [service, sold] of byService) {
    const rule = familyOf({ kind, id: service })
    const family = rule ? named.get(rule.name) : undefined
    if (family) family.offers.push(...sold)
    else {
      // The text and the picture mode of one model are one entry, so adding a frame can move between them. Its other modes carry the same name on their own tabs.
      const name = service.replace(/[-_/](text|image|reference|video)-to-video$/i, '')
      const known = loose.find((candidate) => candidate.name === name)
      if (known) known.offers.push(...sold)
      else loose.push({ name, monogram: name.replace(/[^a-z0-9]/gi, '').slice(0, 2).toUpperCase() || '?', named: false, adult: false, offers: [...sold] })
    }
  }
  const all = [...families, ...loose.sort((a, b) => a.name.localeCompare(b.name))]
  for (const family of all) family.adult = isAdultModel(family.name) || family.offers.some((offer) => isAdultModel(offer.service))
  return all
}

/** The families the menu may show: all of them, or all but the adult ones. */
export function visibleFamilies<F extends { adult: boolean }>(families: readonly F[], showAdult: boolean): F[] {
  return showAdult ? [...families] : families.filter((family) => !family.adult)
}
