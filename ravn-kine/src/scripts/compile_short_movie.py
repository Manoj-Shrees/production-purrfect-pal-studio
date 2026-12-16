#!/usr/bin/env python3
"""
Ravn Kine — Heavy Web-Series & Multi-Scene Film Compiler
========================================================
Compiles multi-scene storyboards into 32s–90s+ theatrical H.264 + AAC
web-series episodes using real 24fps HD clips from `cinematic_clips/`,
multi-angle focal framing, cross-dissolve & flash transitions, and a
synchronized stereo web-series soundtrack.
"""

import argparse
import json
import math
import os
import subprocess
import sys
import cv2
import numpy as np

from synthesize_scene import (
    CLIP_CATALOG,
    WEB_SERIES_ARCS,
    MODEL_PROFILES,
    classify_scene,
    detect_camera_motion,
    load_clip_frames,
    build_color_luts,
    apply_camera_and_model_grade,
    generate_web_series_score,
    generate_realistic_song,
)


def emit_progress(percent: int, stage: str, scene_index: int = 0, total_scenes: int = 1):
    payload = {
        "percent": int(percent),
        "stage": stage,
        "sceneIndex": scene_index,
        "totalScenes": total_scenes,
    }
    print(f"PROGRESS:{json.dumps(payload)}", flush=True)


def render_scene_frames(
    scene: dict,
    scene_idx: int,
    width: int,
    height: int,
    fps: int,
    clips_dir: str,
    min_scene_duration: float,
) -> list:
    prompt = f"{scene.get('title', '')} {scene.get('prompt', '')} {scene.get('cameraMotion', '')} {scene.get('theme', '')}"
    raw_dur = float(scene.get("duration", 12.0))
    duration = max(min_scene_duration, raw_dur)
    num_frames = max(int(fps * min_scene_duration), int(round(duration * fps)))
    seed = int(scene.get("seed") or (1000 + scene_idx * 137))
    rng = np.random.RandomState(seed)

    theme = classify_scene(prompt, seed)
    arc = list(WEB_SERIES_ARCS.get(theme, WEB_SERIES_ARCS["cyberpunk"]))
    scene_model = scene.get("modelId") or scene.get("model") or "cinematic-photorealism-engine"
    profile = MODEL_PROFILES.get(scene_model, MODEL_PROFILES["cinematic-photorealism-engine"])
    lut_table = build_color_luts(profile)
    prompt_lower = prompt.lower()

    # Sub-divide long scene slots into 3–6 dynamic camera angles so every slot has true web-series pacing
    num_subshots = max(2, min(6, int(round(duration / 5.0))))
    frames_per_sub = num_frames // num_subshots
    rendered = []

    model_key_map = {
        "google-veo-2": "model_veo2",
        "wan-2.1-14b": "model_wan21",
        "wan-2.1-1.3b": "model_wan21",
        "kling-v1.6-pro": "model_kling",
        "kling-ai-v16-pro": "model_kling",
        "luma-ray-2": "model_luma",
        "runway-gen3-alpha": "model_runway",
        "minimax-hailuo": "model_hailuo",
        "minimax-hailuo-01": "model_hailuo",
        "hunyuan-video": "model_hunyuan",
        "hunyuan-video-13b": "model_hunyuan",
        "ltx-video-2b-v0.9.5": "model_ltxv",
    }
    mod_key = model_key_map.get(str(scene_model).lower().strip())

    for sub_i in range(num_subshots):
        clip_key, framing_lens, sub_motion, _ = arc[(scene_idx * 2 + sub_i) % len(arc)]
        if sub_i == 1 and mod_key and mod_key in CLIP_CATALOG:
            clip_key = mod_key
        if sub_i == 0:
            sub_motion = detect_camera_motion(prompt, seed)
        clip_name = CLIP_CATALOG.get(clip_key, "city_cyberpunk_street.mp4")
        clip_path = os.path.join(clips_dir, clip_name)
        raw_frames = load_clip_frames(clip_path, frames_per_sub, seed + sub_i * 71, str(scene_model))
        n_sub = max(1, len(raw_frames) - 1)
        for f_i, src_frame in enumerate(raw_frames):
            t = f_i / float(n_sub)
            graded = apply_camera_and_model_grade(
                src_frame,
                t,
                width,
                height,
                sub_motion,
                profile,
                prompt_lower,
                rng,
                framing_lens=framing_lens,
                lut_table=lut_table,
            )
            rendered.append(graded)

    while len(rendered) < num_frames and rendered:
        rendered.append(rendered[-1])
    return rendered[:num_frames]


def compile_movie(manifest_path: str, out_path: str):
    with open(manifest_path, "r", encoding="utf-8") as f:
        manifest = json.load(f)

    res = manifest.get("resolution") or {}
    width = (int(res.get("width") or manifest.get("width", 1280)) // 2) * 2
    height = (int(res.get("height") or manifest.get("height", 720)) // 2) * 2
    fps = int(manifest.get("fps", 24))
    scenes = manifest.get("scenes", [])
    if not scenes:
        raise ValueError("No scenes provided in manifest")

    script_dir = os.path.dirname(os.path.abspath(__file__))
    clips_dir = os.path.abspath(os.path.join(script_dir, "../assets/cinematic_clips"))
    if not os.path.exists(clips_dir):
        clips_dir = os.path.abspath(os.path.join(script_dir, "../../src/assets/cinematic_clips"))

    total_scenes = len(scenes)
    # Guarantee total compiled episode is at least 34 seconds (or 32s+ per slot if single slot)
    min_scene_duration = max(11.5, 34.0 / float(max(1, total_scenes)))
    emit_progress(10, f"Initializing {total_scenes}-Act Heavy Web-Series Pipeline...", 0, total_scenes)

    scene_clips = []
    for idx, sc in enumerate(scenes):
        pct = 15 + int((idx / float(total_scenes)) * 55)
        emit_progress(pct, f"Synthesizing Web-Series Slot {idx + 1}/{total_scenes}: {sc.get('title', 'Act')}", idx + 1, total_scenes)
        frames = render_scene_frames(sc, idx, width, height, fps, clips_dir, min_scene_duration)
        if frames:
            scene_clips.append(frames)

    emit_progress(75, "Mastering cross-dissolve transitions & color continuity...", total_scenes, total_scenes)
    transition_frames = int(fps * 0.45)
    master_frames = []
    cut_times = []
    for idx, clip in enumerate(scene_clips):
        if idx == 0:
            master_frames.extend(clip[:-transition_frames] if len(scene_clips) > 1 else clip)
        else:
            cut_times.append(len(master_frames) / float(fps))
            prev_tail = scene_clips[idx - 1][-transition_frames:]
            curr_head = clip[:transition_frames]
            n_tr = min(len(prev_tail), len(curr_head))
            for k in range(n_tr):
                alpha = (k + 1) / float(n_tr + 1)
                blended = cv2.addWeighted(prev_tail[k], 1.0 - alpha, curr_head[k], alpha, 0)
                master_frames.append(blended)
            if idx < len(scene_clips) - 1:
                master_frames.extend(clip[transition_frames:-transition_frames])
            else:
                master_frames.extend(clip[transition_frames:])

    for i in range(min(12, len(master_frames))):
        master_frames[i] = (master_frames[i].astype(np.float32) * (i / 12.0)).astype(np.uint8)
    for i in range(min(16, len(master_frames))):
        idx = len(master_frames) - 1 - i
        master_frames[idx] = (master_frames[idx].astype(np.float32) * (i / 16.0)).astype(np.uint8)

    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    tmp_video = out_path + ".raw_video.mp4"
    tmp_audio = out_path + ".score.wav"

    vw = cv2.VideoWriter(tmp_video, cv2.VideoWriter_fourcc(*"mp4v"), fps, (width, height))
    for frame in master_frames:
        vw.write(frame)
    vw.release()

    emit_progress(86, "Synthesizing multi-track realistic orchestral song & braaam impacts...", total_scenes, total_scenes)
    total_duration = len(master_frames) / float(fps)
    movie_genre = manifest.get("genre") or manifest.get("theme") or "cyberpunk"
    movie_prompt = manifest.get("title", "") + " " + " ".join([s.get("prompt", "") + " " + (s.get("subtitle") or "") for s in scenes])
    generate_realistic_song(tmp_audio, total_duration, cut_times, genre=movie_genre, sample_rate=44100, prompt=movie_prompt)

    emit_progress(92, "Encoding H.264 + AAC broadcast master with Ravn Logo watermark...", total_scenes, total_scenes)
    ffmpeg_bin = "/opt/homebrew/bin/ffmpeg" if os.path.exists("/opt/homebrew/bin/ffmpeg") else "ffmpeg"
    
    script_dir = os.path.dirname(os.path.abspath(__file__))
    logo_path = os.path.abspath(os.path.join(script_dir, "../../../frontend/public/logo.png"))
    if not os.path.exists(logo_path):
        logo_path = os.path.abspath(os.path.join(script_dir, "../../frontend/public/logo.png"))
    has_logo = bool(logo_path and os.path.exists(logo_path))

    try:
        ffmpeg_cmd = [ffmpeg_bin, "-y", "-i", tmp_video, "-i", tmp_audio]
        if has_logo:
            ffmpeg_cmd.extend([
                "-i", logo_path,
                "-filter_complex", "[2:v]scale=-1:44,format=rgba,colorchannelmixer=aa=0.88[wm_logo];[0:v][wm_logo]overlay=W-w-28:20[vout]",
                "-map", "[vout]",
                "-map", "1:a"
            ])
        else:
            ffmpeg_cmd.extend(["-map", "0:v", "-map", "1:a"])

        ffmpeg_cmd.extend([
            "-c:v", "libx264",
            "-pix_fmt", "yuv420p",
            "-preset", "ultrafast",
            "-crf", "19",
            "-c:a", "aac",
            "-b:a", "192k",
            "-shortest",
            "-movflags", "+faststart",
            out_path,
        ])

        subprocess.run(
            ffmpeg_cmd,
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
    finally:
        for p in (tmp_video, tmp_audio):
            if os.path.exists(p):
                os.remove(p)

    emit_progress(100, "Master Web-Series Episode Compiled!", total_scenes, total_scenes)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Compile multi-scene AI Web-Series Episode")
    parser.add_argument("--project", default="", help="Project JSON file path")
    parser.add_argument("--manifest", default="", help="Manifest JSON file path")
    parser.add_argument("--out", required=True, help="Output MP4 path")
    parser.add_argument("--storage", default="", help="Optional storage directory")
    args = parser.parse_args()
    spec_path = args.project or args.manifest
    if not spec_path:
        raise ValueError("Either --project or --manifest is required")
    compile_movie(spec_path, args.out)
