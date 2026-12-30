import { useCallback, useEffect, useRef, type RefObject } from 'react'
import { useStudio } from '../../studio/store'

/*
  The store decides whether the video plays and where the playhead is; the
  <video> follows. The one thing that flows the other way is time passing
  during playback, which a frame loop copies into the store.

  The two directions cannot chase each other: the loop writes the video's own
  time, so the store then agrees with the video and nothing seeks. Only a
  playhead that someone else moved (a click on the timeline, a scrub, an arrow
  key) differs enough to seek.
*/

/** While playing, a store playhead this far from the video means the user jumped. */
const JUMP_TOLERANCE_SECONDS = 0.25
/** While paused the picture should match the playhead closely, for scrubbing. */
const SCRUB_TOLERANCE_SECONDS = 0.03
/** How far the second video, the original shown beside the result, may drift before it is pulled back. */
const FOLLOWER_TOLERANCE_SECONDS = 0.08

type VideoRef = RefObject<HTMLVideoElement | null>

export function usePlaybackSync(mainRef: VideoRef, followerRef: VideoRef) {
  const playing = useStudio((s) => s.playing)
  // The moment the video was last sent to. Some browsers land a frame away from
  // what was asked; asking for the same moment again would seek forever.
  const askedFor = useRef<number | null>(null)

  /** Make the second video match the main one: same moment, same play state. */
  const syncFollower = useCallback(
    (tolerance: number = SCRUB_TOLERANCE_SECONDS) => {
      const main = mainRef.current
      const follower = followerRef.current
      if (!main || !follower) return
      // During playback a new seek on top of an unfinished one would keep the follower from ever showing a frame.
      const catchingUp = !main.paused && follower.seeking
      if (!catchingUp && Math.abs(follower.currentTime - main.currentTime) > tolerance) {
        follower.currentTime = main.currentTime
      }
      if (main.paused && !follower.paused) follower.pause()
      // The follower is muted, so it is always allowed to play; a rejection here is only a pause that overtook it.
      if (!main.paused && follower.paused) follower.play().catch(() => {})
    },
    [mainRef, followerRef],
  )

  /** Seek the video to the store's playhead when they disagree. */
  const followStore = useCallback(() => {
    const video = mainRef.current
    if (!video) return
    const { playhead, playing: isPlaying } = useStudio.getState()
    // The video cannot go past its own end, so asking it to would never settle.
    const target = Number.isFinite(video.duration) ? Math.min(playhead, video.duration) : playhead
    const tolerance = isPlaying ? JUMP_TOLERANCE_SECONDS : SCRUB_TOLERANCE_SECONDS
    // Let a seek under way finish first, or fast scrubbing never shows a frame.
    // `seeked` calls this again and picks up wherever the playhead is by then.
    if (!video.seeking && target !== askedFor.current && Math.abs(video.currentTime - target) > tolerance) {
      askedFor.current = target
      video.currentTime = target
    }
    // This also runs for every frame the loop below writes, so it keeps the loop's looser tolerance while playing.
    syncFollower(isPlaying ? FOLLOWER_TOLERANCE_SECONDS : SCRUB_TOLERANCE_SECONDS)
  }, [mainRef, syncFollower])

  // Subscribed outside React: the playhead changes every frame and must not re-render the picture.
  useEffect(() => {
    followStore()
    return useStudio.subscribe((state, previous) => {
      if (state.playhead !== previous.playhead) followStore()
    })
  }, [followStore])

  useEffect(() => {
    const video = mainRef.current
    if (!video) return
    if (!playing) {
      video.pause()
      syncFollower()
      return
    }
    // A seek still on its way to where the playhead was (the end, say, when play starts over from there)
    // would land after playback began: at the end it stops the video the moment it starts. Send the video
    // to where the playhead is now instead.
    const { playhead } = useStudio.getState()
    const target = Number.isFinite(video.duration) ? Math.min(playhead, video.duration) : playhead
    if (video.seeking && target !== askedFor.current) {
      askedFor.current = target
      video.currentTime = target
    }
    // A play() that a later pause interrupts also rejects; that one must not stop the next play.
    let superseded = false
    video.play().catch(() => {
      if (!superseded) useStudio.getState().setPlaying(false)
    })
    syncFollower()
    return () => {
      superseded = true
    }
  }, [playing, mainRef, syncFollower])

  useEffect(() => {
    if (!playing) return
    let frame = requestAnimationFrame(function tick() {
      const video = mainRef.current
      // Mid-seek the video is on its way to the store's playhead; writing now would undo the jump.
      if (video && !video.seeking) {
        // Time has moved on by itself, so going back to the last asked-for moment is a real seek again.
        askedFor.current = null
        useStudio.getState().setPlayhead(video.currentTime)
      }
      syncFollower(FOLLOWER_TOLERANCE_SECONDS)
      frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [playing, mainRef, syncFollower])

  // The store outlives the picture. When the picture goes (another page is shown), nothing is playing any
  // more, and the store has to say so: left at "playing", the video would start by itself, with its sound,
  // the moment the room is shown again.
  useEffect(() => () => useStudio.getState().setPlaying(false), [])

  // Sound is set in the transport and kept in the store. Only the main video
  // is heard; the follower is the same footage and stays muted.
  const volume = useStudio((s) => s.volume)
  const muted = useStudio((s) => s.muted)
  useEffect(() => {
    const video = mainRef.current
    if (!video) return
    video.volume = volume
    video.muted = muted
  }, [volume, muted, mainRef])

  const onEnded = useCallback(() => {
    const video = mainRef.current
    const { setPlayhead, setPlaying } = useStudio.getState()
    // Park the playhead on the true end so the next play starts over.
    if (video) setPlayhead(video.currentTime)
    setPlaying(false)
  }, [mainRef])

  // The browser can pause or resume the video without asking (media keys,
  // headphones unplugged). Checking the video's state as well as the store's
  // tells those apart from the echo of our own play() and pause().
  const onPause = useCallback(() => {
    const video = mainRef.current
    if (video?.paused && useStudio.getState().playing) useStudio.getState().setPlaying(false)
  }, [mainRef])

  const onPlay = useCallback(() => {
    const video = mainRef.current
    if (video && !video.paused && !useStudio.getState().playing) useStudio.getState().setPlaying(true)
  }, [mainRef])

  return {
    /** Spread onto the main video. */
    mainEvents: { onEnded, onPause, onPlay, onSeeked: followStore, onLoadedMetadata: followStore },
    syncFollower,
  }
}
