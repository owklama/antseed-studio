/** Which speaker to draw: crossed out, one wave or two. */
export type VolumeIcon = 'off' | 'low' | 'high'

/** The level that is actually heard, 0 to 1: muted sound shows as zero without forgetting the stored volume. */
export function audibleLevel(volume: number, muted: boolean): number {
  if (muted || !(volume > 0)) return 0
  return Math.min(1, volume)
}

export function volumeIcon(level: number): VolumeIcon {
  if (level <= 0) return 'off'
  return level < 0.5 ? 'low' : 'high'
}

/** 0.42 -> "42%". Anything above silence reads as at least 1%, so the words never say zero while sound plays. */
export function volumePercent(level: number): string {
  if (level <= 0) return '0%'
  return `${Math.max(1, Math.round(Math.min(1, level) * 100))}%`
}

/** The button toggles mute, so it is named for what the next press does. */
export function muteLabel(level: number): 'Mute' | 'Unmute' {
  return level <= 0 ? 'Unmute' : 'Mute'
}
