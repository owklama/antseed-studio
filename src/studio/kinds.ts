import {
  Camera,
  FastForward,
  MapPin,
  Rotate3d,
  Sparkles,
  Sun,
  UserRound,
  Wand2,
  type LucideIcon,
} from 'lucide-react'
import type { EditKind } from './types'

export interface KindLook {
  icon: LucideIcon
  /**
   * Stand-in for the edit's result until real renders exist: a CSS filter laid
   * on the original footage, in the viewer and on the strip's frames, so before
   * and after differ on screen.
   */
  placeholderFilter: string
}

export const KIND_LOOK: Record<EditKind, KindLook> = {
  prompt: { icon: Wand2, placeholderFilter: 'saturate(1.35) contrast(1.08)' },
  'swap-person': { icon: UserRound, placeholderFilter: 'hue-rotate(-28deg) saturate(1.2)' },
  location: { icon: MapPin, placeholderFilter: 'hue-rotate(140deg) saturate(0.9)' },
  relight: { icon: Sun, placeholderFilter: 'sepia(0.45) brightness(1.12) saturate(1.2)' },
  camera: { icon: Camera, placeholderFilter: 'contrast(1.15) brightness(0.95)' },
  angle: { icon: Rotate3d, placeholderFilter: 'hue-rotate(40deg) contrast(1.05)' },
  upscale: { icon: Sparkles, placeholderFilter: 'contrast(1.12) saturate(1.1)' },
  extend: { icon: FastForward, placeholderFilter: 'brightness(1.08) saturate(1.15)' },
}
