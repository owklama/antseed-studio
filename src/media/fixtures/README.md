Tiny test videos for src/live tests, made with ffmpeg from its built-in test pattern (160×90).
The tests read them with probe.ts to check what the studio accepts as the source of an edit.

    SRC="-f lavfi -i testsrc=size=160x90:rate=24"
    X="-c:v libx264 -preset veryfast -pix_fmt yuv420p -bf 0 -crf 30 -movflags +faststart"
    ffmpeg $SRC -t 2 $X good-2s.mp4                      # what an encode must look like: H.264, 48 frames, 24 fps, no sound
    ffmpeg $SRC -f lavfi -i sine=frequency=440:sample_rate=44100 -t 2 $X -c:a aac -b:a 32k with-sound.mp4
    ffmpeg $SRC -frames:v 47 $X one-frame-short.mp4
    ffmpeg $SRC -t 2 -vf "select='not(eq(n\,10))'" -fps_mode vfr $X uneven-frames.mp4
    ffmpeg $SRC -t 2 -c:v mpeg4 -q:v 10 -movflags +faststart not-h264.mp4
    ffmpeg $SRC -t 2 -c:v libx264 -preset veryfast -pix_fmt yuv420p -bf 0 -crf 30 not-mp4.mkv
    ffmpeg -f lavfi -i testsrc=size=160x90:rate=30000/1001 -t 3 -c:v libx264 -preset veryfast -pix_fmt yuv420p -crf 30 -movflags +faststart original-2997.mp4
