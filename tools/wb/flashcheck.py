#!/usr/bin/env python3
"""tools/wb/flashcheck.py out.mp4: flashes (more than 3 a second in a screen ninth) and single glitch frames, from
the video-render-check skill (after raea's check). Needs ffmpeg."""
import subprocess, sys, json

def frames(path, w, h):
    probe = json.loads(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=avg_frame_rate", "-of", "json", path], capture_output=True, text=True, check=True).stdout)
    num, den = probe["streams"][0]["avg_frame_rate"].split("/")
    fps = float(num) / float(den or 1)
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-vf", f"scale={w}:{h}:flags=area,format=gray", "-f", "rawvideo", "-"], capture_output=True, check=True).stdout
    size = w * h
    return fps, [raw[i:i + size] for i in range(0, len(raw) - size + 1, size)]

def transitions(cells, fps):
    found = []
    for c in range(9):
        vals = [f[c] / 255 for f in cells]
        last_dir, events = 0, []
        lo = hi = vals[0] if vals else 0
        for i, v in enumerate(vals):
            lo, hi = min(lo, v), max(hi, v)
            if v - lo >= 0.10 and lo < 0.80 and last_dir != 1: events.append(i / fps); last_dir = 1; lo = hi = v
            elif hi - v >= 0.10 and v < 0.80 and last_dir != -1: events.append(i / fps); last_dir = -1; lo = hi = v
        found.append(events)
    return found

def main(path):
    fps, small = frames(path, 3, 3)
    worst, at, cell = 0, 0.0, 0
    for c, times in enumerate(transitions(small, fps)):
        for i, t in enumerate(times):
            n = sum(1 for u in times[i:] if u - t < 1.0) // 2
            if n > worst: worst, at, cell = n, t, c
    problems = []
    if worst > 3: problems.append(f"flashing: {worst} flashes within 1 s from {at:.2f} s (grid cell {cell // 3 + 1},{cell % 3 + 1})")
    _, thumbs = frames(path, 32, 18)
    diff = lambda a, b: sum(abs(x - y) for x, y in zip(a, b)) / len(a)
    for i in range(1, len(thumbs) - 1):
        before, after, across = diff(thumbs[i - 1], thumbs[i]), diff(thumbs[i], thumbs[i + 1]), diff(thumbs[i - 1], thumbs[i + 1])
        if before > 25 and after > 25 and across < 6: problems.append(f"glitch frame: frame {i} at {i / fps:.2f} s matches neither neighbour")
    print("\n".join(problems) if problems else f"ok: {len(small)} frames, worst {worst} flashes in a second, no glitch frames")
    return 1 if problems else 0

if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
