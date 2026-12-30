/*
  Where the light is in the custom relight: two angles around the subject, and
  everything worked out from them. Words for people, a sentence for the model,
  and a point on the sphere the light is dragged around.
*/

/**
 * Degrees. Azimuth runs around the subject: 0 is in front (where the camera
 * is), 90 to its right as the viewer sees it, -90 to its left, 180 behind.
 * Elevation runs from -90 (straight below) to 90 (straight above).
 */
export interface Light {
  azimuth: number
  elevation: number
}

/** Where the light starts: up and to the right, in front. A flattering default. */
export const DEFAULT_LIGHT: Light = { azimuth: 45, elevation: 35 }

/** How far one press of an arrow key moves the light. */
export const LIGHT_STEP_DEGREES = 15

export type FixedLightId = 'top' | 'front' | 'right' | 'left' | 'back' | 'bottom'

/** The six positions the quick-select chips put the light on, in the order the chips are laid out. */
export const FIXED_LIGHTS: readonly { id: FixedLightId; label: string; light: Light }[] = [
  { id: 'top', label: 'Top', light: { azimuth: 0, elevation: 90 } },
  { id: 'front', label: 'Front', light: { azimuth: 0, elevation: 0 } },
  { id: 'right', label: 'Right', light: { azimuth: 90, elevation: 0 } },
  { id: 'left', label: 'Left', light: { azimuth: -90, elevation: 0 } },
  { id: 'back', label: 'Back', light: { azimuth: 180, elevation: 0 } },
  { id: 'bottom', label: 'Bottom', light: { azimuth: 0, elevation: -90 } },
]

const RADIANS = Math.PI / 180

/** Bring any angle around to the range above -180 and up to 180. */
export function wrapAzimuth(degrees: number): number {
  const wrapped = ((((degrees + 180) % 360) + 360) % 360) - 180
  return wrapped === -180 ? 180 : wrapped
}

/** Move the light by some degrees. Going around wraps; going up or down stops at the poles. */
export function nudgeLight(light: Light, azimuthBy: number, elevationBy: number): Light {
  return {
    azimuth: wrapAzimuth(light.azimuth + azimuthBy),
    elevation: Math.min(90, Math.max(-90, light.elevation + elevationBy)),
  }
}

/** The fixed position the light is on, if it is on one. Straight above and below, the azimuth does not matter. */
export function fixedLightAt(light: Light): FixedLightId | null {
  if (light.elevation >= 89.5) return 'top'
  if (light.elevation <= -89.5) return 'bottom'
  const azimuth = wrapAzimuth(light.azimuth)
  const match = FIXED_LIGHTS.find(
    (fixed) =>
      Math.abs(fixed.light.elevation) < 90 &&
      Math.abs(fixed.light.elevation - light.elevation) < 0.5 &&
      Math.abs(wrapAzimuth(fixed.light.azimuth - azimuth)) < 0.5,
  )
  return match ? match.id : null
}

interface Bearing {
  /** Straight above or below: nothing else is worth saying. */
  pole: 'top' | 'bottom' | null
  vertical: 'top' | 'bottom' | null
  side: 'left' | 'right' | null
  /** Null when the light is level with the subject's side, neither in front nor behind. */
  depth: 'front' | 'back' | null
}

/** Sort the two angles into the eighths of a turn people have words for. */
function bearing(light: Light): Bearing {
  if (light.elevation >= 67.5) return { pole: 'top', vertical: null, side: null, depth: null }
  if (light.elevation <= -67.5) return { pole: 'bottom', vertical: null, side: null, depth: null }
  const azimuth = wrapAzimuth(light.azimuth)
  const around = Math.abs(azimuth)
  return {
    pole: null,
    vertical: light.elevation >= 22.5 ? 'top' : light.elevation <= -22.5 ? 'bottom' : null,
    side: around >= 22.5 && around <= 157.5 ? (azimuth > 0 ? 'right' : 'left') : null,
    depth: around < 67.5 ? 'front' : around > 112.5 ? 'back' : null,
  }
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** The light's position in a few words, for reading out and showing: "Top right, in front". */
export function lightWords(light: Light): string {
  const { pole, vertical, side, depth } = bearing(light)
  if (pole) return capitalise(pole)
  const where = [vertical, side].filter(Boolean).join(' ')
  if (where === '') return depth === 'back' ? 'Back' : 'Front'
  if (depth === 'front') return `${capitalise(where)}, in front`
  if (depth === 'back') return `${capitalise(where)}, behind`
  return capitalise(where)
}

/** A short name for the edit, kept with it as its preset: "Light from the top right". */
export function lightLabel(light: Light): string {
  const { pole, vertical, side, depth } = bearing(light)
  if (pole) return pole === 'top' ? 'Light from above' : 'Light from below'
  const where = [vertical, side].filter(Boolean).join(' ')
  if (where === '') return depth === 'back' ? 'Light from behind' : 'Light from the front'
  return depth === 'back' ? `Light from behind, ${where}` : `Light from the ${where}`
}

/** The direction as a sentence for the model. */
export function lightPrompt(light: Light): string {
  const { pole, vertical, side, depth } = bearing(light)
  const lead = 'Relight the scene with the main light'
  if (pole) return `${lead} directly ${pole === 'top' ? 'above' : 'below'} the subject.`
  const where = [vertical ? (vertical === 'top' ? 'above' : 'below') : null, side ? `to the ${side}` : null]
    .filter(Boolean)
    .join(' and ')
  if (where === '') {
    return depth === 'back' ? `${lead} behind the subject, at eye level.` : `${lead} in front of the subject, at eye level.`
  }
  if (depth === 'front') return `${lead} ${where}, in front of the subject.`
  if (depth === 'back') return `${lead} ${where}, behind the subject.`
  return `${lead} ${where} of the subject.`
}

/**
 * The light as seen from the camera, on a sphere of radius 1 around the
 * subject: x to the right, y down (as the screen counts), and whether it is
 * on the near half.
 */
export function lightPoint(light: Light): { x: number; y: number; front: boolean } {
  const azimuth = light.azimuth * RADIANS
  const elevation = light.elevation * RADIANS
  const level = Math.cos(elevation)
  return {
    x: Math.sin(azimuth) * level,
    y: -Math.sin(elevation),
    // A light exactly at the side counts as in front, so it is drawn at full strength.
    front: Math.cos(azimuth) * level >= -1e-9,
  }
}

/**
 * The light for a point picked on the sphere as the camera sees it, in whole
 * degrees. A flat picture cannot say which half of the sphere was meant, so
 * the caller does: dragging keeps the light on the half it is already on.
 * Points outside the sphere land on its rim.
 */
export function lightFromPoint(x: number, y: number, behind: boolean): Light {
  const distance = Math.hypot(x, y)
  const scale = distance > 1 ? 1 / distance : 1
  const px = x * scale
  const py = y * scale
  const elevation = Math.asin(Math.min(1, Math.max(-1, -py))) / RADIANS
  const level = Math.cos(elevation * RADIANS)
  const frontAzimuth = level < 1e-6 ? 0 : Math.asin(Math.min(1, Math.max(-1, px / level))) / RADIANS
  const azimuth = behind ? (frontAzimuth >= 0 ? 180 - frontAzimuth : -180 - frontAzimuth) : frontAzimuth
  // Adding zero turns a rounded -0 into 0, which reads the same but does not compare the same.
  return { azimuth: wrapAzimuth(Math.round(azimuth)) + 0, elevation: Math.round(elevation) + 0 }
}
