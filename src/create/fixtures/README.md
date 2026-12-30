Tiny sound files for the tests of `media.ts`, made with ffmpeg from its built-in tone.

    ffmpeg -f lavfi -i sine=frequency=440:sample_rate=8000 -t 3.2 -ac 1 -c:a pcm_u8 voice-3s.wav
    ffmpeg -f lavfi -i sine=frequency=440:sample_rate=16000 -t 2.5 -ac 1 -c:a libmp3lame -b:a 16k voice-2s.mp3
