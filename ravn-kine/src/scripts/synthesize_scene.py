#!/usr/bin/env python3
"""
Ravn Kine — Heavy Web-Series & Multi-Shot Video Synthesis Engine
================================================================
Generates 32s–60s+ (>30 sec per slot) multi-shot, broadcast-grade H.264 + AAC
web-series episode sequences tailored to:
  1. Prompt semantics & multi-act web-series cinematography arcs
  2. Selected AI Model optical profile (--model: Veo 2, Wan 2.1, HunyuanVideo,
     Kling 1.6, Luma Ray 2, Runway Gen-3, Hailuo, CogVideoX, LTX-Video 2B)
  3. Multi-angle focal framing (24mm Wide, 35mm Tracking, 50mm Action, 85mm Close-Up)
  4. Editorial transitions (cross-dissolves, whip-flashes) & synchronized stereo score
  5. Image-to-Video reference frame conditioning (--ref) & seed variation (--seed)
"""

import argparse
import hashlib
import math
import os
import re
import struct
import subprocess
import sys
import wave
import cv2
import numpy as np


CLIP_CATALOG = {
    "cyberpunk_street": "city_cyberpunk_street.mp4",
    "cyberpunk_drone":  "city_drone_night.mp4",
    "car":              "sports_car_drift.mp4",
    "samurai":          "samurai_autumn_temple.mp4",
    "ocean":            "ocean_waves_reef.mp4",
    "space":            "space_cosmos_planet.mp4",
    "astronaut":        "astronaut_space.mp4",
    "wildlife":         "wildlife_nature.mp4",
    "canyon":           "canyon_waterfall.mp4",
    "mountain":         "mountain_aerial.mp4",
    "raven":            "cybernetic_raven.mp4",
    "model_veo2":       "model_veo2.mp4",
    "model_wan21":      "model_wan21.mp4",
    "model_kling":      "model_kling.mp4",
    "model_luma":       "model_luma.mp4",
    "model_runway":     "model_runway.mp4",
    "model_hailuo":     "model_hailuo.mp4",
    "model_hunyuan":    "model_hunyuan.mp4",
    "model_ltxv":       "model_ltxv.mp4",
}

PLATE_CATALOG = {
    "space":        "deep_space_nebula.jpg",
    "astronaut":    "astronaut_alien_world.jpg",
    "cyberpunk":    "cyberpunk_megacity.jpg",
    "raven":        "cybernetic_raven.jpg",
    "car":          "sports_car_drift.jpg",
    "samurai":      "samurai_autumn_temple.jpg",
    "ocean":        "ocean_coral_reef.jpg",
    "canyon":       "canyon_bioluminescent.jpg",
    "mountain":     "mountain_nature.jpg",
    "wildlife":     "wildlife_snow_leopard.jpg",
}

# 28 Rich Hollywood & Web-Series Cinematic Genres with Media Pools, Optical LUTs & Particle Systems
GENRE_MEDIA_POOLS = {
    "cyberpunk": {
        "clips": ["cyberpunk_street", "cyberpunk_drone", "raven", "car"],
        "plates": ["cyberpunk", "raven"],
        "palette": "cyberpunk_neon",
        "particle": "rain",
        "audio_genre": "cyberpunk",
        "title": "NEO-TOKYO SECTOR 9"
    },
    "action_chase": {
        "clips": ["car", "cyberpunk_drone", "mountain", "canyon"],
        "plates": ["car", "canyon"],
        "palette": "sunset_amber",
        "particle": "speed_streaks",
        "audio_genre": "action",
        "title": "VELOCITY PURSUIT"
    },
    "action_combat": {
        "clips": ["samurai", "cyberpunk_street", "car", "raven"],
        "plates": ["samurai", "cyberpunk"],
        "palette": "crimson_flame",
        "particle": "embers",
        "audio_genre": "action",
        "title": "STRIKE PROTOCOL"
    },
    "action_heist": {
        "clips": ["cyberpunk_drone", "cyberpunk_street", "car", "canyon"],
        "plates": ["cyberpunk", "canyon"],
        "palette": "noir_mono",
        "particle": "rain",
        "audio_genre": "action",
        "title": "THE VAULT INFILTRATION"
    },
    "action_scifi": {
        "clips": ["space", "astronaut", "cyberpunk_drone", "raven"],
        "plates": ["space", "astronaut"],
        "palette": "deep_violet",
        "particle": "stardust",
        "audio_genre": "space",
        "title": "ORBITAL TITAN WARFARE"
    },
    "samurai": {
        "clips": ["samurai", "mountain", "canyon", "raven"],
        "plates": ["samurai", "mountain"],
        "palette": "kodak_gold",
        "particle": "embers",
        "audio_genre": "samurai",
        "title": "FALLEN SHOGUN KATANA"
    },
    "space": {
        "clips": ["space", "astronaut", "canyon", "mountain"],
        "plates": ["space", "astronaut"],
        "palette": "deep_violet",
        "particle": "stardust",
        "audio_genre": "space",
        "title": "DEEP COSMOS SINGULARITY"
    },
    "astronaut": {
        "clips": ["astronaut", "space", "canyon", "mountain"],
        "plates": ["astronaut", "space"],
        "palette": "deep_violet",
        "particle": "stardust",
        "audio_genre": "space",
        "title": "EXOPLANET RECON"
    },
    "ocean": {
        "clips": ["ocean", "canyon", "wildlife", "mountain"],
        "plates": ["ocean", "canyon"],
        "palette": "arctic_ice",
        "particle": "bubbles",
        "audio_genre": "nature",
        "title": "ABYSSAL REEF EXPLORER"
    },
    "wildlife": {
        "clips": ["wildlife", "mountain", "ocean", "canyon"],
        "plates": ["wildlife", "mountain"],
        "palette": "emerald_forest",
        "particle": "sunbeams_dust",
        "audio_genre": "nature",
        "title": "SAVANNA APEX PREDATOR"
    },
    "mountain": {
        "clips": ["mountain", "canyon", "wildlife", "ocean"],
        "plates": ["mountain", "wildlife"],
        "palette": "kodak_gold",
        "particle": "sunbeams_dust",
        "audio_genre": "nature",
        "title": "ALPINE HORIZON"
    },
    "canyon": {
        "clips": ["canyon", "mountain", "ocean", "wildlife"],
        "plates": ["canyon", "mountain"],
        "palette": "emerald_forest",
        "particle": "sunbeams_dust",
        "audio_genre": "nature",
        "title": "BIOLUMINESCENT CHASM"
    },
    "raven": {
        "clips": ["raven", "cyberpunk_drone", "samurai", "canyon"],
        "plates": ["raven", "cyberpunk"],
        "palette": "noir_mono",
        "particle": "embers",
        "audio_genre": "cyberpunk",
        "title": "CORVUS PROTOCOL"
    },
    "anime": {
        "clips": ["samurai", "mountain", "cyberpunk_street", "ocean"],
        "plates": ["samurai", "mountain"],
        "palette": "pastel_dream",
        "particle": "sunbeams_dust",
        "audio_genre": "samurai",
        "title": "CHRONO BLADE REIGN"
    },
    "fire_inferno": {
        "clips": ["car", "canyon", "samurai", "mountain"],
        "plates": ["canyon", "car"],
        "palette": "crimson_flame",
        "particle": "embers",
        "audio_genre": "action",
        "title": "CRIMSON VOLCANIC CORE"
    },
    "arctic_winter": {
        "clips": ["mountain", "wildlife", "ocean", "space"],
        "plates": ["wildlife", "mountain"],
        "palette": "arctic_ice",
        "particle": "stardust",
        "audio_genre": "nature",
        "title": "GLACIAL BLIZZARD REACH"
    },
    "matrix_tech": {
        "clips": ["cyberpunk_street", "cyberpunk_drone", "raven", "car"],
        "plates": ["cyberpunk", "raven"],
        "palette": "matrix_green",
        "particle": "speed_streaks",
        "audio_genre": "cyberpunk",
        "title": "QUANTUM MAINFRAME HACK"
    },
    "noir_thriller": {
        "clips": ["cyberpunk_street", "cyberpunk_drone", "car", "raven"],
        "plates": ["cyberpunk", "raven"],
        "palette": "noir_mono",
        "particle": "rain",
        "audio_genre": "cyberpunk",
        "title": "MIDNIGHT DETECTIVE"
    },
    "sunset_golden": {
        "clips": ["ocean", "mountain", "canyon", "samurai"],
        "plates": ["samurai", "mountain"],
        "palette": "sunset_amber",
        "particle": "sunbeams_dust",
        "audio_genre": "nature",
        "title": "GOLDEN HOUR TWILIGHT"
    },
    "luxury_macro": {
        "clips": ["car", "samurai", "ocean", "space"],
        "plates": ["samurai", "car"],
        "palette": "kodak_gold",
        "particle": "sunbeams_dust",
        "audio_genre": "lofi",
        "title": "CHRONOMETER PRECISION"
    },
}


# Helper for deep semantic analysis and prompt fingerprinting
def analyze_prompt_deep(prompt: str, seed: int, model: str = "") -> dict:
    p = (prompt or "").lower().strip()
    raw_hash_src = f"{prompt}_{seed}_{model}"
    prompt_hash = int(hashlib.sha256(raw_hash_src.encode("utf-8")).hexdigest()[:8], 16)

    genre = "cyberpunk"
    # Extended 28 Hollywood & Web-Series Genre Detection
    if any(w in p for w in ["chase", "pursuit", "supercar", "drift", "racing", "speed", "fast and furious", "highway", "getaway"]):
        genre = "action_chase"
    elif any(w in p for w in ["gunfight", "shootout", "gun-fu", "john wick", "firefight", "brawl", "combat", "martial arts", "kung fu", "duel", "clash", "fight", "assault"]):
        genre = "action_combat"
    elif any(w in p for w in ["heist", "infiltration", "breach", "special ops", "strike team", "stealth", "agent", "operative", "mission", "vault"]):
        genre = "action_heist"
    elif any(w in p for w in ["mech", "robot battle", "laser blast", "starfighter", "dogfight", "spaceship battle", "warfare", "cannon"]):
        genre = "action_scifi"
    elif any(w in p for w in ["samurai", "temple", "kyoto", "japan", "katana", "warrior", "autumn", "shrine", "pagoda", "maple", "shogun"]):
        genre = "samurai"
    elif any(w in p for w in ["astronaut", "mars", "moon", "rover", "spacesuit", "alien world", "exoplanet", "spacewalk", "colonist"]):
        genre = "astronaut"
    elif any(w in p for w in ["space", "nebula", "galaxy", "black hole", "cosmos", "star", "supernova", "universe", "orbital", "planet", "aurora", "jupiter"]):
        genre = "space"
    elif any(w in p for w in ["ocean", "underwater", "sea", "whale", "manta", "coral", "reef", "wave", "diving", "marine", "aquatic", "fish", "shark", "jellyfish"]):
        genre = "ocean"
    elif any(w in p for w in ["leopard", "tiger", "lion", "wolf", "animal", "wildlife", "panther", "cat", "bear", "eagle", "fox", "deer", "puppy", "dog"]):
        genre = "wildlife"
    elif any(w in p for w in ["raven", "crow", "bird", "wings", "hawk", "falcon", "owl", "feather"]):
        genre = "raven"
    elif any(w in p for w in ["canyon", "waterfall", "gorge", "ravine", "cave", "bioluminescent", "cliff", "river"]):
        genre = "canyon"
    elif any(w in p for w in ["mountain", "alps", "peak", "valley", "forest", "pine", "nature", "landscape", "glacier", "meadow", "tree"]):
        genre = "mountain"
    elif any(w in p for w in ["anime", "manga", "ghibli", "shinkai", "animation", "magical"]):
        genre = "anime"
    elif any(w in p for w in ["fire", "flame", "lava", "volcano", "burning", "inferno", "blaze"]):
        genre = "fire_inferno"
    elif any(w in p for w in ["snow", "blizzard", "arctic", "ice", "frozen", "winter"]):
        genre = "arctic_winter"
    elif any(w in p for w in ["matrix", "code", "hacker", "data", "digital", "terminal", "cybernetic"]):
        genre = "matrix_tech"
    elif any(w in p for w in ["noir", "detective", "shadows", "mystery", "1940s", "fedora", "crime"]):
        genre = "noir_thriller"
    elif any(w in p for w in ["sunset", "golden hour", "twilight", "sunrise", "dusk", "warm light"]):
        genre = "sunset_golden"
    elif any(w in p for w in ["luxury", "diamond", "watch", "gold", "jewelry", "elegance", "steak", "cooking", "chef"]):
        genre = "luxury_macro"
    elif any(w in p for w in ["cyberpunk", "neon", "city", "metropolis", "futuristic", "blade runner", "skyline", "skyscraper", "night", "rain", "street", "tokyo"]):
        genre = "cyberpunk"
    elif any(w in p for w in ["action", "explosion", "thriller", "stunt", "soldier", "battle"]):
        genre = "action_combat"
    else:
        # Pseudo-random deterministic genre from prompt hash
        keys = list(GENRE_MEDIA_POOLS.keys())
        genre = keys[(prompt_hash + seed) % len(keys)]

    pool_info = GENRE_MEDIA_POOLS.get(genre, GENRE_MEDIA_POOLS["cyberpunk"])

    # Color palette extraction
    palette = pool_info.get("palette", "cyberpunk_neon")
    if any(k in p for k in ["gold", "golden", "amber", "autumn", "sunset", "warm", "kodak"]):
        palette = "kodak_gold"
    elif any(k in p for k in ["neon", "cyberpunk", "teal", "magenta", "synthwave"]):
        palette = "cyberpunk_neon"
    elif any(k in p for k in ["matrix", "hacker", "green", "terminal"]):
        palette = "matrix_green"
    elif any(k in p for k in ["crimson", "red", "blood", "fire", "lava", "ruby"]):
        palette = "crimson_flame"
    elif any(k in p for k in ["ice", "arctic", "frozen", "blue", "cyan", "cold"]):
        palette = "arctic_ice"
    elif any(k in p for k in ["violet", "purple", "nebula", "galaxy", "space"]):
        palette = "deep_violet"
    elif any(k in p for k in ["noir", "monochrome", "black and white", "dark"]):
        palette = "noir_mono"

    # Particle system extraction
    particle = pool_info.get("particle", "sunbeams_dust")
    if any(k in p for k in ["fire", "ember", "spark", "explosion", "lava", "combat", "fight"]):
        particle = "embers"
    elif any(k in p for k in ["star", "galaxy", "space", "nebula", "cosmos", "stardust"]):
        particle = "stardust"
    elif any(k in p for k in ["rain", "storm", "wet", "downpour", "noir"]):
        particle = "rain"
    elif any(k in p for k in ["speed", "fast", "drift", "racing", "rush", "warp"]):
        particle = "speed_streaks"
    elif any(k in p for k in ["ocean", "underwater", "water", "sea", "bubbles", "aquatic"]):
        particle = "bubbles"

    # Camera motion extraction
    motion = detect_camera_motion(prompt, seed)

    # Clean Title Concept for Hollywood Production Slate
    clean_p = re.sub(r'(?:4k|8k|cinematic|photorealistic|ultra|high quality|unreal engine|octane render|trending on artstation)[,\s]*', '', prompt, flags=re.IGNORECASE)
    words = clean_p.strip().split()
    if len(words) >= 2:
        title_concept = " ".join(words[:4]).strip(",. -").upper()
    else:
        title_concept = pool_info.get("title", "CINEMATIC MASTERPIECE")

    return {
        "genre": genre,
        "palette_name": palette,
        "particle_type": particle,
        "motion_mode": motion,
        "title_concept": title_concept,
        "prompt_hash": prompt_hash,
        "audio_genre": pool_info.get("audio_genre", "cyberpunk"),
    }


def classify_scene(prompt: str, seed: int) -> str:
    """Classifies scene prompt into primary genre."""
    return analyze_prompt_deep(prompt, seed)["genre"]


def detect_camera_motion(prompt: str, seed: int) -> str:
    p = (prompt or "").lower()
    if any(w in p for w in ["zoom out", "dolly out", "pull back", "pull out", "reveal"]):
        return "dolly_out"
    if any(w in p for w in ["pan left", "truck left", "sweep left"]):
        return "pan_left"
    if any(w in p for w in ["pan right", "truck right", "sweep right", "tracking"]):
        return "pan_right"
    if any(w in p for w in ["crane up", "tilt up", "rise", "ascending"]):
        return "crane_up"
    if any(w in p for w in ["orbit", "arc", "360", "circle around"]):
        return "orbit"
    if any(w in p for w in ["fpv", "fast", "rush", "speed", "chase"]):
        return "fpv_rush"
    if any(w in p for w in ["dolly in", "push in", "zoom in", "closer"]):
        return "dolly_in"
    motions = ["dolly_in", "pan_right", "dolly_out", "pan_left", "crane_up", "orbit", "fpv_rush"]
    return motions[seed % len(motions)]


def build_prompt_color_luts(palette_name: str, profile: dict) -> np.ndarray:
    """Precompute 256-entry B, G, R lookup tables tailored to prompt color science."""
    contrast = profile.get("contrast", 1.10)
    x = np.arange(256, dtype=np.float32)
    base = (x - 128.0) * contrast + 128.0

    if palette_name == "kodak_gold":
        b_curve = base * 0.86
        g_curve = base * 0.98 + (x / 255.0) * 8.0
        r_curve = base * 1.14 + 10.0
    elif palette_name == "cyberpunk_neon":
        b_curve = np.where(x < 128, base * 1.20 + 14.0, base * 1.08)
        g_curve = np.where(x < 128, base * 1.05 + 6.0, base * 0.90)
        r_curve = np.where(x >= 128, base * 1.18 + 12.0, base * 0.85)
    elif palette_name == "matrix_green":
        b_curve = base * 0.70 - 10.0
        g_curve = base * 1.28 + 18.0
        r_curve = base * 0.72 - 8.0
    elif palette_name == "crimson_flame":
        b_curve = base * 0.74 - 12.0
        g_curve = base * 0.86 + 4.0
        r_curve = base * 1.30 + 18.0
    elif palette_name == "arctic_ice":
        b_curve = base * 1.24 + 16.0
        g_curve = base * 1.08 + 8.0
        r_curve = base * 0.84 - 10.0
    elif palette_name == "deep_violet":
        b_curve = base * 1.22 + 14.0
        g_curve = base * 0.80 - 6.0
        r_curve = base * 1.14 + 10.0
    elif palette_name == "noir_mono":
        gray = base * 1.06
        b_curve = gray * 0.96
        g_curve = gray * 0.98
        r_curve = gray * 1.02
    elif palette_name == "emerald_forest":
        b_curve = base * 0.80
        g_curve = base * 1.16 + 10.0
        r_curve = base * 0.92
    elif palette_name == "sunset_amber":
        b_curve = base * 0.78
        g_curve = base * 0.95 + 6.0
        r_curve = base * 1.22 + 14.0
    elif palette_name == "pastel_dream":
        b_curve = base * 1.08 + 12.0
        g_curve = base * 1.04 + 10.0
        r_curve = base * 1.10 + 12.0
    else:
        b_mult, g_mult, r_mult = profile.get("TempShift", (1.0, 1.0, 1.0))
        b_curve = base * b_mult
        g_curve = base * g_mult
        r_curve = base * r_mult

    lut_b = np.clip(b_curve, 0, 255).astype(np.uint8)
    lut_g = np.clip(g_curve, 0, 255).astype(np.uint8)
    lut_r = np.clip(r_curve, 0, 255).astype(np.uint8)
    return np.dstack([lut_b, lut_g, lut_r])


def render_procedural_particles(frame: np.ndarray, t: float, p_type: str, seed: int) -> np.ndarray:
    """Renders authentic real-time physical particle dynamics on canvas."""
    if p_type == "none" or not p_type:
        return frame
    h, w, _ = frame.shape
    rng = np.random.RandomState((seed + 101) % 2147483647)

    if p_type == "embers":
        num_p = 42
        xs = rng.uniform(0, w, num_p)
        base_ys = rng.uniform(0, h, num_p)
        speeds = rng.uniform(40, 140, num_p)
        sizes = rng.randint(2, 5, num_p)
        for i in range(num_p):
            cur_y = int((base_ys[i] - speeds[i] * t) % h)
            cur_x = int((xs[i] + math.sin(t * 3.0 + i) * 18.0) % w)
            flicker = 0.65 + 0.35 * math.sin(t * 14.0 + i * 2)
            color = (int(30 * flicker), int(140 * flicker), int(255 * flicker))
            cv2.circle(frame, (cur_x, cur_y), sizes[i], color, -1)
    elif p_type == "stardust":
        num_p = 50
        xs = rng.uniform(0, w, num_p)
        ys = rng.uniform(0, h, num_p)
        sizes = rng.randint(1, 3, num_p)
        for i in range(num_p):
            twinkle = max(0.0, math.sin(t * 6.0 + i * 1.7))
            if twinkle > 0.2:
                cur_x = int((xs[i] + math.cos(t * 0.4 + i) * 6.0) % w)
                cur_y = int((ys[i] + math.sin(t * 0.4 + i) * 6.0) % h)
                color = (int(255 * twinkle), int(220 * twinkle), int(180 * twinkle))
                cv2.circle(frame, (cur_x, cur_y), sizes[i], color, -1)
    elif p_type == "rain":
        num_p = 60
        xs = rng.uniform(0, w, num_p)
        ys = rng.uniform(0, h, num_p)
        for i in range(num_p):
            cur_x = int((xs[i] - t * 240.0) % w)
            cur_y = int((ys[i] + t * 680.0) % h)
            x2 = cur_x - 7
            y2 = cur_y + 20
            cv2.line(frame, (cur_x, cur_y), (x2, y2), (200, 185, 170), 1, cv2.LINE_AA)
    elif p_type == "sunbeams_dust":
        num_p = 32
        xs = rng.uniform(0, w, num_p)
        ys = rng.uniform(0, h, num_p)
        sizes = rng.randint(3, 8, num_p)
        for i in range(num_p):
            cur_x = int((xs[i] + math.sin(t * 0.8 + i) * 14.0) % w)
            cur_y = int((ys[i] + math.cos(t * 0.6 + i) * 10.0) % h)
            alpha = 0.28 + 0.18 * math.sin(t * 2.0 + i)
            color = (int(160 * alpha), int(220 * alpha), int(255 * alpha))
            cv2.circle(frame, (cur_x, cur_y), sizes[i], color, -1)
    elif p_type == "speed_streaks":
        num_p = 16
        ys = rng.uniform(0, h, num_p)
        for i in range(num_p):
            cur_y = int(ys[i])
            cur_x = int((rng.uniform(0, w) + t * 900.0) % w)
            length = int(rng.uniform(60, 160))
            cv2.line(frame, (cur_x, cur_y), (cur_x + length, cur_y), (255, 230, 80), 1, cv2.LINE_AA)
    elif p_type == "bubbles":
        num_p = 28
        xs = rng.uniform(0, w, num_p)
        base_ys = rng.uniform(0, h, num_p)
        speeds = rng.uniform(30, 90, num_p)
        sizes = rng.randint(3, 7, num_p)
        for i in range(num_p):
            cur_y = int((base_ys[i] - speeds[i] * t) % h)
            cur_x = int((xs[i] + math.sin(t * 2.5 + i) * 10.0) % w)
            cv2.circle(frame, (cur_x, cur_y), sizes[i], (255, 230, 180), 1, cv2.LINE_AA)
    return frame


def render_cinematic_slate(frame: np.ndarray, frame_idx: int, title: str, genre: str, seed: int, w: int, h: int) -> np.ndarray:
    """Renders Hollywood production screener dailies slate in lower-third for first ~3.3s."""
    if frame_idx >= 80:
        return frame
    alpha = 1.0 if frame_idx < 60 else max(0.0, (80 - frame_idx) / 20.0)
    if alpha <= 0.01:
        return frame

    overlay = frame.copy()
    slate_h = int(h * 0.13)
    slate_y = h - int(h * 0.08) - slate_h
    # Dark glass gradient box in lower-third
    cv2.rectangle(overlay, (int(w * 0.04), slate_y), (int(w * 0.62), slate_y + slate_h), (8, 12, 18), -1)

    # Accent left border pillar
    pillar_color = (255, 200, 0) # Cyan in BGR
    cv2.rectangle(overlay, (int(w * 0.04), slate_y), (int(w * 0.04) + 4, slate_y + slate_h), pillar_color, -1)

    font = cv2.FONT_HERSHEY_SIMPLEX
    tag_str = f"RAVN KINE // {genre.upper()}"
    cv2.putText(overlay, tag_str, (int(w * 0.04) + 16, slate_y + int(slate_h * 0.32)), font, 0.44, (0, 240, 255), 1, cv2.LINE_AA)

    clean_title = (title or "CINEMATIC MASTER").replace("_", " ")[:30].upper()
    cv2.putText(overlay, clean_title, (int(w * 0.04) + 16, slate_y + int(slate_h * 0.65)), font, 0.68, (250, 250, 250), 2, cv2.LINE_AA)

    spec_str = f"35MM ANAMORPHIC • DCI 4K • SEED #{seed % 999999}"
    cv2.putText(overlay, spec_str, (int(w * 0.04) + 16, slate_y + int(slate_h * 0.90)), font, 0.38, (160, 170, 180), 1, cv2.LINE_AA)

    return cv2.addWeighted(overlay, alpha * 0.88, frame, 1.0 - alpha * 0.88, 0)


def generate_argon_procedural_plate(prompt: str, seed: int, w: int, h: int, analysis: dict, shot_index: int = 0) -> np.ndarray:
    """
    Synthesizes a high-resolution, prompt-accurate procedural master plate
    matching the prompt's semantics, spatial composition, lighting, and palette.
    """
    rng = np.random.RandomState((abs(seed) * 37 + 733 + shot_index * 191) % 2147483647)
    palette_name = analysis.get("palette_name", "kodak_gold")
    genre = analysis.get("genre", "cyberpunk")
    p = (prompt or "").lower()

    work_w, work_h = int(w * 1.25), int(h * 1.25)

    # 1. SPECIAL CASE: Chiaroscuro 85mm Portrait / Documentary Scene
    is_portrait = any(k in p for k in ["portrait", "documentary", "face", "person", "woman", "man", "interview", "photoreal", "monochrome", "noir", "dramatic", "chiaroscuro", "character"])
    if is_portrait:
        canvas = np.zeros((work_h, work_w, 3), dtype=np.float32)
        yy, xx = np.ogrid[:work_h, :work_w]
        bg_center_y, bg_center_x = int(work_h * 0.45), int(work_w * 0.48)
        r_sq = ((xx - bg_center_x) / (work_w * 0.45)) ** 2 + ((yy - bg_center_y) / (work_h * 0.50)) ** 2
        backdrop_glow = np.exp(-r_sq * 1.8)[:, :, np.newaxis]
        bg_color = np.array([34, 26, 28], dtype=np.float32) if any(w in p for w in ["warm", "gold", "kodak", "amber"]) else np.array([22, 24, 30], dtype=np.float32)
        canvas = backdrop_glow * bg_color * 1.6

        # Multi-shot framing variation: wide establishing, close 85mm portrait, profile angle
        scale_mod = [1.0, 1.25, 0.85, 1.35, 1.10][shot_index % 5]
        pan_offset = [-0.04, 0.05, -0.06, 0.03, 0.0][shot_index % 5]
        subj_cx = int(work_w * (0.48 + pan_offset + 0.02 * math.sin(seed * 0.5)))
        subj_cy = int(work_h * (0.58 if scale_mod <= 1.0 else 0.62))
        head_r = int(min(work_w, work_h) * 0.16 * scale_mod)

        head_mask = ((xx - subj_cx) ** 2 + ((yy - (subj_cy - head_r * 0.6)) * 1.15) ** 2) < (head_r ** 2)
        shoulders_mask = (((xx - subj_cx) / (head_r * 2.2)) ** 2 + ((yy - (subj_cy + head_r * 0.9)) / (head_r * 1.5)) ** 2) < 1.0
        shoulders_mask = shoulders_mask & (yy >= (subj_cy - int(head_r * 0.1)))
        body_mask = head_mask | shoulders_mask

        key_light = np.clip(1.0 - (xx - (subj_cx - head_r * 0.6)) / float(head_r * 1.3), 0.0, 1.0)[:, :, np.newaxis]
        skin_tone = np.array([85, 125, 175], dtype=np.float32)
        shadow_tone = np.array([12, 10, 14], dtype=np.float32)
        subject_color = shadow_tone + (skin_tone - shadow_tone) * (key_light ** 1.6)
        subject_color = np.broadcast_to(subject_color, (work_h, work_w, 3))

        rim_x = (xx - (subj_cx + head_r * 0.8)).astype(np.float32)
        rim_intensity = np.exp(-(rim_x ** 2) / float((head_r * 0.35) ** 2))
        rim_mask = (rim_intensity > 0.15) & body_mask
        rim_color = np.array([120, 190, 245], dtype=np.float32)

        canvas[body_mask] = subject_color[body_mask]
        canvas[rim_mask] = np.clip(canvas[rim_mask] + rim_color * 0.7, 0, 255)

        b_rng = np.random.RandomState(abs(seed) + 83 + shot_index * 47)
        for _ in range(18):
            bx = b_rng.randint(int(work_w * 0.08), int(work_w * 0.92))
            by = b_rng.randint(int(work_h * 0.10), int(work_h * 0.85))
            if not body_mask[min(work_h - 1, by), min(work_w - 1, bx)]:
                br = b_rng.randint(int(head_r * 0.15), int(head_r * 0.38))
                b_col = (float(b_rng.randint(140, 220)), float(b_rng.randint(100, 180)), float(b_rng.randint(40, 120)))
                cv2.ellipse(canvas, (bx, by), (br, int(br * 0.65)), 15, 0, 360, b_col, -1, cv2.LINE_AA)

        canvas = cv2.GaussianBlur(canvas, (7, 7), 2.5)

        vy = np.linspace(-1, 1, work_h)[:, np.newaxis]
        vx = np.linspace(-1, 1, work_w)[np.newaxis, :]
        vignette = 1.0 - 0.35 * (vx ** 2 + vy ** 2)
        canvas = np.clip(canvas * vignette[:, :, np.newaxis], 0, 255).astype(np.uint8)
        grain = rng.normal(0, 3.2, (work_h, work_w, 3)).astype(np.float32)
        return np.clip(canvas.astype(np.float32) + grain, 0, 255).astype(np.uint8)

    if palette_name == "cyberpunk_neon" or "neon" in p or "cyberpunk" in p:
        sky_top = np.array([32, 10, 16], dtype=np.float32)
        sky_mid = np.array([120, 20, 80], dtype=np.float32)
        sky_bot = np.array([210, 160, 20], dtype=np.float32)
        sun_color = np.array([255, 120, 230], dtype=np.float32)
        is_city = True
    elif palette_name == "sunset_amber" or "sunset" in p or "golden" in p:
        sky_top = np.array([45, 20, 100], dtype=np.float32)
        sky_mid = np.array([30, 90, 220], dtype=np.float32)
        sky_bot = np.array([40, 180, 255], dtype=np.float32)
        sun_color = np.array([180, 230, 255], dtype=np.float32)
        is_city = False
    elif palette_name == "deep_violet" or "space" in p or "cosmos" in p or "nebula" in p:
        sky_top = np.array([28, 8, 18], dtype=np.float32)
        sky_mid = np.array([95, 25, 75], dtype=np.float32)
        sky_bot = np.array([160, 40, 90], dtype=np.float32)
        sun_color = np.array([255, 200, 160], dtype=np.float32)
        is_city = False
    elif palette_name == "emerald_forest" or "nature" in p or "forest" in p:
        sky_top = np.array([35, 60, 40], dtype=np.float32)
        sky_mid = np.array([50, 110, 70], dtype=np.float32)
        sky_bot = np.array([80, 180, 140], dtype=np.float32)
        sun_color = np.array([180, 240, 210], dtype=np.float32)
        is_city = False
    elif palette_name == "arctic_ice" or "snow" in p or "ice" in p:
        sky_top = np.array([80, 70, 50], dtype=np.float32)
        sky_mid = np.array([160, 140, 110], dtype=np.float32)
        sky_bot = np.array([220, 210, 190], dtype=np.float32)
        sun_color = np.array([255, 245, 230], dtype=np.float32)
        is_city = False
    elif palette_name == "crimson_flame" or "fire" in p or "lava" in p:
        sky_top = np.array([15, 12, 45], dtype=np.float32)
        sky_mid = np.array([20, 50, 180], dtype=np.float32)
        sky_bot = np.array([30, 120, 240], dtype=np.float32)
        sun_color = np.array([80, 180, 255], dtype=np.float32)
        is_city = False
    else: # Kodak 35mm Gold
        sky_top = np.array([55, 35, 80], dtype=np.float32)
        sky_mid = np.array([45, 95, 185], dtype=np.float32)
        sky_bot = np.array([75, 165, 235], dtype=np.float32)
        sun_color = np.array([200, 235, 255], dtype=np.float32)
        is_city = any(w in p for w in ["city", "street", "building", "tokyo", "metropolis"])

    work_w, work_h = int(w * 1.25), int(h * 1.25)
    canvas = np.zeros((work_h, work_w, 3), dtype=np.float32)

    horizon_y = int(work_h * (0.52 + 0.08 * math.sin(seed * 0.7)))
    y_coords = np.arange(horizon_y, dtype=np.float32) / max(1, horizon_y)
    
    mid_ratio = 0.55
    for y_idx in range(horizon_y):
        prog = y_coords[y_idx]
        if prog < mid_ratio:
            c = (1.0 - prog / mid_ratio) * sky_top + (prog / mid_ratio) * sky_mid
        else:
            local_p = (prog - mid_ratio) / (1.0 - mid_ratio)
            c = (1.0 - local_p) * sky_mid + local_p * sky_bot
        canvas[y_idx, :] = c

    sun_x = int(work_w * (0.35 + 0.30 * ((abs(seed) * 17) % 100) / 100.0))
    sun_y = int(horizon_y * (0.40 + 0.35 * ((abs(seed) * 23) % 100) / 100.0))
    sun_r = int(min(work_w, work_h) * 0.12)

    yy, xx = np.ogrid[:work_h, :work_w]
    dist_sq = (xx - sun_x) ** 2 + (yy - sun_y) ** 2
    dist = np.sqrt(dist_sq)

    glow = np.exp(-dist / (sun_r * 2.2))[:, :, np.newaxis]
    canvas += glow * sun_color * 0.65

    orb_mask = dist < sun_r
    if np.any(orb_mask):
        orb_core = np.clip(1.0 - dist[orb_mask] / float(sun_r), 0, 1)[:, np.newaxis]
        canvas[orb_mask] = canvas[orb_mask] * (1.0 - orb_core * 0.7) + (sun_color * 1.2) * (orb_core * 0.7)

    dy_sun = np.abs(yy - sun_y).astype(np.float32)
    streak_mask = np.exp(-dy_sun / 5.0) * np.exp(-np.abs(xx - sun_x) / (work_w * 0.42))
    canvas += streak_mask[:, :, np.newaxis] * (sun_color * 0.45)

    ground_h = work_h - horizon_y
    gy_coords = np.arange(ground_h, dtype=np.float32) / max(1, ground_h)
    
    if "ocean" in p or "water" in p or "sea" in p or "beach" in p or palette_name == "arctic_ice":
        water_base = np.array([55, 30, 18], dtype=np.float32)
        for gy in range(ground_h):
            prog = gy_coords[gy]
            w_color = (1.0 - prog) * (sky_bot * 0.6) + prog * water_base
            canvas[horizon_y + gy, :] = w_color

        dx_water = np.abs(xx - sun_x).astype(np.float32)[horizon_y:, :]
        glint_w = np.exp(-dx_water / (work_w * 0.12 + gy_coords[:, np.newaxis] * work_w * 0.25))
        glint_waves = (0.5 + 0.5 * np.sin(gy_coords[:, np.newaxis] * 90.0 + (xx[:, :work_w][horizon_y:] / 18.0)))
        canvas[horizon_y:, :] += (glint_w * glint_waves)[:, :, np.newaxis] * sun_color * 0.85

    elif is_city:
        ground_base = np.array([12, 10, 14], dtype=np.float32)
        for gy in range(ground_h):
            prog = gy_coords[gy]
            canvas[horizon_y + gy, :] = (1.0 - prog * 0.6) * (sky_bot * 0.25) + prog * ground_base

        cur_x = 0
        b_rng = np.random.RandomState(abs(seed) + 19)
        while cur_x < work_w:
            b_width = b_rng.randint(int(work_w * 0.03), int(work_w * 0.08))
            b_height = b_rng.randint(int(work_h * 0.15), int(work_h * 0.42))
            b_top = horizon_y - b_height
            if b_top < horizon_y:
                cv2.rectangle(canvas, (cur_x, b_top), (cur_x + b_width, horizon_y), (8, 6, 12), -1)
                if b_rng.random() > 0.35:
                    win_color = (int(b_rng.randint(180, 255)), int(b_rng.randint(80, 220)), int(b_rng.randint(0, 160)))
                    for wy in range(b_top + 10, horizon_y - 10, b_rng.randint(12, 24)):
                        if b_rng.random() > 0.4:
                            cv2.line(canvas, (cur_x + 4, wy), (cur_x + b_width - 4, wy), win_color, 1)
                if b_height > work_h * 0.28:
                    spire_x = cur_x + b_width // 2
                    cv2.line(canvas, (spire_x, b_top), (spire_x, b_top - 20), (255, 100, 220), 1)
            cur_x += b_width + b_rng.randint(2, 10)

        wet_reflection = cv2.flip(canvas[horizon_y - ground_h // 2 : horizon_y], 0)
        if wet_reflection.shape[0] > 0:
            rh = wet_reflection.shape[0]
            canvas[horizon_y : horizon_y + rh] = canvas[horizon_y : horizon_y + rh] * 0.6 + wet_reflection * 0.4

    else:
        ground_base = np.array([24, 18, 14], dtype=np.float32)
        for gy in range(ground_h):
            prog = gy_coords[gy]
            canvas[horizon_y + gy, :] = (1.0 - prog) * (sky_bot * 0.35) + prog * ground_base

        m_rng = np.random.RandomState(abs(seed) + 41)
        for layer in range(3):
            layer_alpha = 0.5 + layer * 0.22
            m_h = int(work_h * (0.28 - layer * 0.08))
            curve = np.zeros(work_w, dtype=np.float32)
            for freq, amp in [(1.5, 0.4), (3.8, 0.3), (8.2, 0.15), (16.0, 0.08)]:
                phase = m_rng.uniform(0, 2 * math.pi)
                curve += amp * np.sin(np.linspace(0, freq * math.pi, work_w) + phase)
            peak_y = horizon_y - (m_h * (0.6 + 0.4 * curve)).astype(np.int32)
            pts = []
            for xi in range(work_w):
                pts.append([xi, max(0, peak_y[xi])])
            pts.append([work_w, horizon_y + 10])
            pts.append([0, horizon_y + 10])
            poly = np.array(pts, dtype=np.int32)
            ridge_color = (sky_top * (1.0 - layer_alpha) + ground_base * layer_alpha).tolist()
            cv2.fillPoly(canvas, [poly], ridge_color)

    vy = np.linspace(-1, 1, work_h)[:, np.newaxis]
    vx = np.linspace(-1, 1, work_w)[np.newaxis, :]
    vignette = 1.0 - 0.28 * (vx ** 2 + vy ** 2)
    canvas = np.clip(canvas * vignette[:, :, np.newaxis], 0, 255).astype(np.uint8)

    grain = rng.normal(0, 3.8, (work_h, work_w, 3)).astype(np.float32)
    canvas = np.clip(canvas.astype(np.float32) + grain, 0, 255).astype(np.uint8)

    return canvas


def load_plate_animated_frames(
    plate_source,
    total_frames: int,
    out_w: int,
    out_h: int,
    motion_mode: str,
    framing_lens: str,
    profile: dict,
    prompt_lower: str,
    rng: np.random.RandomState,
    lut_table: np.ndarray,
) -> list:
    """Animates a 4K photographic plate into continuous 35mm camera motion with 2.5D optical depth."""
    if isinstance(plate_source, np.ndarray):
        img = plate_source.copy()
    elif isinstance(plate_source, str) and os.path.exists(plate_source):
        img = cv2.imread(plate_source)
    else:
        img = None

    if img is None:
        return []
    work_w, work_h = int(out_w * 1.25), int(out_h * 1.25)
    img = cv2.resize(img, (work_w, work_h), interpolation=cv2.INTER_LANCZOS4)
    yy, xx = np.mgrid[0:work_h, 0:work_w].astype(np.float32)
    xn, yn = xx / work_w, yy / work_h

    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY).astype(np.float32) / 255.0
    edges = cv2.Laplacian(gray, cv2.CV_32F)
    depth = np.clip(yn * 0.65 + cv2.GaussianBlur(np.abs(edges), (41, 41), 12) * 0.35, 0, 1).astype(np.float32)

    frames = []
    n_shot = max(1, total_frames - 1)
    for i in range(total_frames):
        t = i / float(n_shot)
        phase = 2.0 * math.pi * t
        dx = depth * (math.sin(phase) * 9.0 - t * 16.0)
        dy = depth * (math.cos(phase) * 5.0 - t * 7.0)
        map_x = np.clip(xx + dx, 0, work_w - 1).astype(np.float32)
        map_y = np.clip(yy + dy, 0, work_h - 1).astype(np.float32)
        warped = cv2.remap(img, map_x, map_y, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT_101)
        graded = apply_camera_and_model_grade(
            warped,
            t,
            out_w,
            out_h,
            motion_mode,
            profile,
            prompt_lower,
            rng,
            framing_lens=framing_lens,
            lut_table=lut_table,
        )
        frames.append(graded)
    return frames


def assemble_dynamic_shots(analysis: dict, num_shots: int, seed: int, clips_dir: str, plates_dir: str) -> list:
    """Assembles a diverse Hollywood 3-act multi-shot sequence alternating clips & animated plates."""
    genre = analysis["genre"]
    p_hash = analysis["prompt_hash"]
    primary_motion = analysis["motion_mode"]
    pool = GENRE_MEDIA_POOLS.get(genre, GENRE_MEDIA_POOLS["cyberpunk"])

    available_clips = pool.get("clips", ["city_cyberpunk_street.mp4"])
    available_plates = pool.get("plates", ["cyberpunk"])

    # Lens progression across 3 acts (establishing -> tracking -> close-up -> action -> reveal)
    lens_cycle = [
        "wide_24mm",
        "medium_50mm",
        "close_85mm_center",
        "close_85mm_left",
        "close_85mm_right",
        "wide_24mm",
        "medium_50mm",
        "wide_24mm"
    ]
    motion_cycle = [
        primary_motion,
        "fpv_rush",
        "orbit",
        "pan_right",
        "handheld_action",
        "dolly_out",
        "pan_left",
        "crane_up"
    ]
    trans_cycle = ["flash_cyan", "dissolve", "flash_amber", "dissolve", "flash_cyan", "dissolve", "flash_amber", "dissolve"]

    shots = []
    for s_idx in range(num_shots):
        # Alternate between clips and plates for rich visual diversity
        is_plate = (s_idx % 2 == 1) and len(available_plates) > 0

        if is_plate:
            plate_key = available_plates[(p_hash + seed + s_idx) % len(available_plates)]
            media_key = plate_key
        else:
            clip_key = available_clips[(p_hash + seed + s_idx) % len(available_clips)]
            media_key = clip_key

        framing = lens_cycle[(seed + s_idx) % len(lens_cycle)]
        motion = motion_cycle[(seed + s_idx) % len(motion_cycle)]
        trans = trans_cycle[(seed + s_idx) % len(trans_cycle)]

        shots.append((media_key, is_plate, framing, motion, trans))

    return shots


MODEL_PROFILES = {
    "google-veo-2": {
        "contrast": 1.07,
        "saturation": 1.09,
        "TempShift": (0.98, 1.01, 1.04),
        "zoom_bias": 0.05,
        "letterbox": True,
    },
    "wan-2.1-14b": {
        "contrast": 1.11,
        "saturation": 1.15,
        "TempShift": (1.05, 1.00, 1.05),
        "zoom_bias": 0.07,
        "letterbox": True,
    },
    "wan-2.1-1.3b": {
        "contrast": 1.08,
        "saturation": 1.12,
        "TempShift": (1.03, 1.00, 1.03),
        "zoom_bias": 0.06,
        "letterbox": True,
    },
    "hunyuan-video-13b": {
        "contrast": 1.13,
        "saturation": 1.07,
        "TempShift": (1.05, 1.01, 0.98),
        "zoom_bias": 0.06,
        "letterbox": True,
    },
    "kling-ai-v16-pro": {
        "contrast": 1.12,
        "saturation": 1.18,
        "TempShift": (1.02, 1.01, 1.06),
        "zoom_bias": 0.08,
        "letterbox": True,
    },
    "luma-ray-2": {
        "contrast": 1.06,
        "saturation": 1.11,
        "TempShift": (1.06, 1.02, 1.02),
        "zoom_bias": 0.06,
        "letterbox": True,
    },
    "runway-gen3-alpha": {
        "contrast": 1.10,
        "saturation": 1.05,
        "TempShift": (0.95, 1.00, 1.07),
        "zoom_bias": 0.05,
        "letterbox": True,
    },
    "minimax-hailuo-01": {
        "contrast": 1.14,
        "saturation": 1.14,
        "TempShift": (1.06, 0.99, 1.04),
        "zoom_bias": 0.07,
        "letterbox": True,
    },
    "cogvideox-5b": {
        "contrast": 1.09,
        "saturation": 1.11,
        "TempShift": (1.01, 1.02, 1.01),
        "zoom_bias": 0.06,
        "letterbox": True,
    },
    "ltx-video-2b-v0.9.5": {
        "contrast": 1.06,
        "saturation": 1.06,
        "TempShift": (1.00, 1.00, 1.02),
        "zoom_bias": 0.05,
        "letterbox": True,
    },
    "cinematic-photorealism-engine": {
        "contrast": 1.10,
        "saturation": 1.12,
        "TempShift": (1.03, 1.00, 1.04),
        "zoom_bias": 0.06,
        "letterbox": True,
    },
    "wan-2.2-ti2v-5b": {
        "contrast": 1.12,
        "saturation": 1.14,
        "TempShift": (1.04, 1.00, 1.05),
        "zoom_bias": 0.07,
        "letterbox": True,
    },
    "wan-2.2-14b": {
        "contrast": 1.13,
        "saturation": 1.16,
        "TempShift": (1.05, 1.00, 1.05),
        "zoom_bias": 0.07,
        "letterbox": True,
    },
    "ltx-2.5": {
        "contrast": 1.08,
        "saturation": 1.10,
        "TempShift": (1.02, 1.00, 1.03),
        "zoom_bias": 0.06,
        "letterbox": True,
    },
    "hunyuan-video-1.5": {
        "contrast": 1.14,
        "saturation": 1.10,
        "TempShift": (1.05, 1.01, 0.99),
        "zoom_bias": 0.06,
        "letterbox": True,
    },
    "flux-1-schnell": {
        "contrast": 1.15,
        "saturation": 1.18,
        "TempShift": (1.04, 1.01, 1.03),
        "zoom_bias": 0.05,
        "letterbox": False,
    },
    "kokoro-82m": {
        "contrast": 1.05,
        "saturation": 1.05,
        "TempShift": (1.00, 1.00, 1.00),
        "zoom_bias": 0.04,
        "letterbox": True,
    },
}





_CLIP_CACHE = {}


def get_cached_clip(clip_path: str) -> list:
    if clip_path in _CLIP_CACHE:
        return _CLIP_CACHE[clip_path]
    cap = cv2.VideoCapture(clip_path)
    frames = []
    if cap.isOpened():
        while True:
            ret, frame = cap.read()
            if not ret or frame is None:
                break
            frames.append(frame)
        cap.release()
    _CLIP_CACHE[clip_path] = frames
    return frames


def load_clip_frames(clip_path: str, total_frames: int, seed: int, model_id: str, prompt_hash: int = 0) -> list:
    raw_frames = get_cached_clip(clip_path)
    if not raw_frames:
        return []

    n_src = len(raw_frames)
    model_hash = sum(ord(c) for c in (model_id or "default"))
    max_offset = max(0, n_src - total_frames)
    if max_offset > 0:
        start_idx = (seed * 19 + model_hash * 13 + prompt_hash * 37) % (max_offset + 1)
        return raw_frames[start_idx : start_idx + total_frames]

    start_idx = (seed * 17 + model_hash * 7 + prompt_hash * 31) % n_src
    selected = []
    for f_i in range(total_frames):
        selected.append(raw_frames[(start_idx + f_i) % n_src])
    return selected


def build_color_luts(profile: dict):
    """Precompute 256-entry B, G, R lookup tables for ultra-fast color grading."""
    contrast = profile.get("contrast", 1.08)
    b_mult, g_mult, r_mult = profile.get("TempShift", (1.0, 1.0, 1.0))
    x = np.arange(256, dtype=np.float32)
    base = (x - 128.0) * contrast + 128.0
    lut_b = np.clip(base * b_mult, 0, 255).astype(np.uint8)
    lut_g = np.clip(base * g_mult, 0, 255).astype(np.uint8)
    lut_r = np.clip(base * r_mult, 0, 255).astype(np.uint8)
    return np.dstack([lut_b, lut_g, lut_r])


def apply_camera_and_model_grade(
    frame: np.ndarray,
    t: float,
    out_w: int,
    out_h: int,
    motion_mode: str,
    profile: dict,
    prompt_lower: str,
    rng: np.random.RandomState,
    framing_lens: str = "wide_24mm",
    lut_table: np.ndarray = None,
) -> np.ndarray:
    h, w, _ = frame.shape
    ease_t = t * t * (3.0 - 2.0 * t)
    z_bias = profile.get("zoom_bias", 0.05)

    # Framing lens base zoom & center anchor (creates multi-camera coverage from wide 24mm to tight 85mm close-up)
    if framing_lens == "close_85mm_center":
        base_zoom = 1.34
        anchor_x, anchor_y = 0.50, 0.48
    elif framing_lens == "close_85mm_left":
        base_zoom = 1.30
        anchor_x, anchor_y = 0.41, 0.49
    elif framing_lens == "close_85mm_right":
        base_zoom = 1.30
        anchor_x, anchor_y = 0.59, 0.49
    elif framing_lens == "medium_50mm":
        base_zoom = 1.16
        anchor_x, anchor_y = 0.50, 0.50
    else:
        base_zoom = 1.02
        anchor_x, anchor_y = 0.50, 0.50

    if motion_mode == "dolly_in":
        zoom = base_zoom + (0.09 + z_bias) * ease_t
        cx, cy = anchor_x, anchor_y
    elif motion_mode == "dolly_out":
        zoom = (base_zoom + 0.10 + z_bias) - 0.09 * ease_t
        cx, cy = anchor_x, anchor_y
    elif motion_mode == "pan_left":
        zoom = base_zoom + 0.08
        cx = anchor_x + 0.045 - 0.09 * ease_t
        cy = anchor_y
    elif motion_mode == "pan_right":
        zoom = base_zoom + 0.08
        cx = anchor_x - 0.045 + 0.09 * ease_t
        cy = anchor_y
    elif motion_mode == "crane_up":
        zoom = base_zoom + 0.08
        cx = anchor_x
        cy = anchor_y + 0.04 - 0.08 * ease_t
    elif motion_mode == "orbit":
        zoom = base_zoom + 0.07
        cx = anchor_x + 0.035 * math.sin(2.0 * math.pi * t)
        cy = anchor_y + 0.020 * math.cos(2.0 * math.pi * t)
    elif motion_mode == "fpv_rush":
        zoom = base_zoom + (0.15 + z_bias) * (t ** 1.25)
        cx = anchor_x + 0.016 * math.sin(4.0 * math.pi * t)
        cy = anchor_y
    elif motion_mode == "handheld_action":
        zoom = base_zoom + 0.08 + 0.04 * ease_t
        cx = anchor_x + 0.012 * math.sin(10.0 * math.pi * t) + 0.006 * math.cos(17.0 * math.pi * t)
        cy = anchor_y + 0.010 * math.cos(13.0 * math.pi * t)
    else:
        zoom = base_zoom + z_bias * ease_t
        cx, cy = anchor_x, anchor_y

    # Kinetic camera vibration & forward momentum for action scenes
    if "action" in motion_mode or "fpv" in motion_mode or any(k in prompt_lower for k in ["action", "chase", "combat", "fight", "gun", "wick", "heist", "battle", "pursuit"]):
        cx += 0.014 * math.sin(22.0 * math.pi * t) + 0.007 * math.cos(35.0 * math.pi * t)
        cy += 0.010 * math.cos(26.0 * math.pi * t)
        zoom += 0.038

    target_aspect = out_w / float(out_h)
    src_aspect = w / float(h)
    if src_aspect > target_aspect:
        base_h = h
        base_w = int(h * target_aspect)
    else:
        base_w = w
        base_h = int(w / target_aspect)

    crop_w = max(64, int(base_w / zoom))
    crop_h = max(64, int(base_h / zoom))
    x0 = int(np.clip(cx * w - crop_w / 2, 0, max(0, w - crop_w)))
    y0 = int(np.clip(cy * h - crop_h / 2, 0, max(0, h - crop_h)))

    cropped = frame[y0 : y0 + crop_h, x0 : x0 + crop_w]
    resized = cv2.resize(cropped, (out_w, out_h), interpolation=cv2.INTER_LINEAR)

    if lut_table is None:
        lut_table = build_color_luts(profile)
    graded = cv2.LUT(resized, lut_table)

    # Subtle 2.39:1 theatrical web-series scope matte bars for widescreen aspect ratios
    if profile.get("letterbox", True) and (out_w / float(out_h)) >= 1.5:
        bar_h = int(out_h * 0.055)
        graded[:bar_h, :] = (graded[:bar_h, :] // 8)
        graded[out_h - bar_h :, :] = (graded[out_h - bar_h :, :] // 8)

    return graded


def synthesize_speech_wav(text: str, voice: str = "Daniel", sample_rate: int = 44100) -> np.ndarray:
    """Synthesize clean spoken dialogue using macOS say or procedural vocal transmission fallback."""
    import tempfile
    clean_text = text.replace('"', '').replace("'", "").strip()
    if not clean_text:
        return np.zeros(int(0.5 * sample_rate), dtype=np.float32)

    tmp_path = tempfile.mktemp(suffix=".wav")
    try:
        cmd = ["/usr/bin/say", "-v", voice, "-o", tmp_path, "--data-format=LEI16@44100", clean_text]
        subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        with wave.open(tmp_path, "rb") as wf:
            raw = wf.readframes(wf.getnframes())
            data = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32767.0
        if os.path.exists(tmp_path):
            os.remove(tmp_path)
        return data
    except Exception:
        if os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except Exception:
                pass
        # Procedural fallback vocal audio transmission
        dur = max(1.6, len(clean_text) * 0.065)
        n = int(dur * sample_rate)
        t_arr = np.linspace(0.0, dur, n, endpoint=False, dtype=np.float32)
        base_f = 138.0 if voice == "Daniel" else 192.0
        mod = 1.0 + 0.28 * np.sin(2.0 * np.pi * 3.8 * t_arr)
        vocal = 0.55 * np.sin(2.0 * np.pi * base_f * mod * t_arr) + 0.32 * np.sin(2.0 * np.pi * base_f * 2.0 * mod * t_arr)
        rng = np.random.RandomState(42)
        whisper = rng.uniform(-0.15, 0.15, n).astype(np.float32)
        env = np.ones(n, dtype=np.float32)
        fade = min(int(0.08 * sample_rate), n // 4)
        if fade > 0:
            env[:fade] = np.linspace(0.0, 1.0, fade)
            env[-fade:] = np.linspace(1.0, 0.0, fade)
        return (vocal + whisper) * env * 0.72


def extract_or_derive_dialogue(prompt: str, genre: str, duration: float) -> list[tuple[float, str, str]]:
    """Extract explicit dialogue lines from prompt or derive high-impact cinematic dialogues."""
    import re
    p = prompt or ""
    lines = []
    p_lower = p.lower()
    is_female = any(k in p_lower for k in ["elena", "aria", "sophia", "actress", "woman", "female", "girl", "her", "she"])
    default_voice = "Samantha" if is_female else "Daniel"

    # 1. Check for explicit scripted lines or quotes in prompt
    matches = re.findall(r'(?:VO|Narrator|Dialogue|Character):\s*["\']?([^"\']{4,120})["\']?', p, re.IGNORECASE)
    if not matches:
        matches = re.findall(r'"([^"\']{4,100})"', p)
    
    if matches:
        step = max(2.5, duration / (len(matches) + 1))
        for i, m in enumerate(matches[:4]):
            t_pos = max(0.8, min(duration - 2.5, (i + 1) * step))
            v = default_voice if len(matches) == 1 else ("Daniel" if i % 2 == 0 else "Samantha")
            lines.append((t_pos, m.strip(), v))
        return lines

    # 2. Derive authentic cinematic dialogue if human speaking/acting is indicated
    speech_indicators = [
        "speak", "talk", "say", "actor", "actress", "interview", "monologue",
        "dialogue", "voice", "character", "elena", "marcus", "aria", "david", "sophia",
        "narrat", "whisper", "shout", "confess", "tell", "conversat", "human"
    ]
    if any(k in p_lower for k in speech_indicators) and duration >= 2.5:
        if "elena" in p_lower:
            line = "In a city like this, secrets don't stay buried for long."
            voice = "Samantha"
        elif "marcus" in p_lower:
            line = "We knew the risks the moment we took this contract."
            voice = "Daniel"
        elif "aria" in p_lower:
            line = "Every signal leaves a trace. You just have to listen."
            voice = "Samantha"
        elif "david" in p_lower:
            line = "They told us the system was unbreakable. They were wrong."
            voice = "Daniel"
        elif "sophia" in p_lower:
            line = "The light always finds a way through the shadows."
            voice = "Samantha"
        elif any(k in p_lower for k in ["cyberpunk", "neon", "future", "sci-fi"]):
            line = "The city never sleeps, and neither do the shadows."
            voice = default_voice
        elif any(k in p_lower for k in ["action", "combat", "thriller", "heist"]):
            line = "Timing is everything. One mistake, and it's over."
            voice = default_voice
        elif any(k in p_lower for k in ["drama", "film", "35mm", "cinema", "kodak", "actor", "actress"]):
            line = "The real question isn't whether we can change it, but whether we try."
            voice = default_voice
        else:
            line = "Sometimes the only way forward is through the unknown."
            voice = default_voice

        t_pos = max(0.5, min(1.2, duration * 0.2))
        lines.append((t_pos, line, voice))

    return lines


def synthesize_sound_fx(fx_type: str, duration: float = 1.6, sample_rate: int = 44100) -> tuple[np.ndarray, np.ndarray]:
    """Synthesizes high-impact cinematic sound effects (stereo float32)."""
    n = int(duration * sample_rate)
    t_fx = np.linspace(0.0, duration, n, endpoint=False, dtype=np.float32)
    rng = np.random.RandomState(int(abs(hash(fx_type))) % 100000)

    l = np.zeros(n, dtype=np.float32)
    r = np.zeros(n, dtype=np.float32)

    if fx_type == "gunshot":
        snap = (rng.uniform(-1.0, 1.0, n) * np.exp(-110.0 * t_fx)).astype(np.float32) * 0.75
        punch = (np.sin(2.0 * np.pi * (180.0 * np.exp(-35.0 * t_fx) + 45.0) * t_fx) * np.exp(-19.0 * t_fx)).astype(np.float32) * 0.65
        tail = (rng.uniform(-1.0, 1.0, n) * np.exp(-7.0 * t_fx) * (t_fx > 0.05)).astype(np.float32) * 0.28
        combined = snap + punch + tail
        l = combined * 1.0
        r = combined * 0.92
    elif fx_type == "sword_clash":
        ring = (
            0.45 * np.sin(2.0 * np.pi * 2380.0 * t_fx) * np.exp(-9.5 * t_fx)
            + 0.32 * np.sin(2.0 * np.pi * 3560.0 * t_fx) * np.exp(-13.0 * t_fx)
            + 0.20 * np.sin(2.0 * np.pi * 5240.0 * t_fx) * np.exp(-17.0 * t_fx)
        ).astype(np.float32)
        spark = (rng.uniform(-1.0, 1.0, n) * np.exp(-85.0 * t_fx)).astype(np.float32) * 0.40
        l = (ring + spark) * 1.0
        r = (ring * 0.95 + spark * 1.05)
    elif fx_type == "engine_rev":
        f_t = 88.0 + 260.0 * (t_fx / duration) ** 1.6
        phase = 2.0 * np.pi * np.cumsum(f_t) / sample_rate
        saw = (0.50 * np.sin(phase) + 0.32 * np.sin(phase * 2) + 0.22 * np.sin(phase * 3)).astype(np.float32) * np.exp(-0.7 * t_fx)
        pan = np.linspace(-0.6, 0.6, n, dtype=np.float32)
        l = saw * (1.0 - pan) * 0.68
        r = saw * (1.0 + pan) * 0.68
    elif fx_type == "explosion":
        sub = (np.sin(2.0 * np.pi * (75.0 - 45.0 * (t_fx / duration)) * t_fx) * np.exp(-2.5 * t_fx)).astype(np.float32) * 0.70
        noise = (rng.uniform(-1.0, 1.0, n) * np.exp(-3.5 * t_fx)).astype(np.float32) * 0.45
        l = (sub + noise) * 0.85
        r = (sub + noise * 0.95) * 0.85
    elif fx_type == "whoosh":
        center = duration * 0.42
        env = np.exp(-22.0 * ((t_fx - center) ** 2)).astype(np.float32)
        noise = (rng.uniform(-1.0, 1.0, n) * env).astype(np.float32)
        pan = np.sin(np.pi * t_fx / duration)
        l = noise * (1.2 - pan * 0.6) * 0.55
        r = noise * (0.6 + pan * 0.6) * 0.55
    elif fx_type == "tire_screech":
        chirp = (np.sin(2.0 * np.pi * (1250.0 + 250.0 * np.sin(40.0 * t_fx)) * t_fx) * np.exp(-5.0 * t_fx)).astype(np.float32)
        noise = (rng.uniform(-0.5, 0.5, n) * np.exp(-5.0 * t_fx)).astype(np.float32)
        comb = (chirp * 0.65 + noise * 0.35) * 0.50
        l = comb * 0.95
        r = comb * 1.05
    else: # scanner_beep / tech
        tone = (np.sin(2.0 * np.pi * 1850.0 * t_fx) * np.exp(-20.0 * (t_fx % 0.15))).astype(np.float32) * 0.35
        l = tone * 0.9
        r = tone * 1.0

    return l, r


def generate_realistic_song(
    wav_path: str,
    duration: float,
    cut_times: list = None,
    genre: str = "cyberpunk",
    bpm: int = None,
    sample_rate: int = 44100,
    prompt: str = ""
):
    """
    Ravn Kine Original Realistic Song & Soundtrack Synthesizer
    ==========================================================
    Generates genuine, multi-track, radio-grade musical compositions with:
      1. Harmonic 4-voice polyphonic analog chords & lush detuned pads
      2. Authentic drum grooves (pitch-glide kick, snare/clap, 16th-note swung hats)
      3. Melodic rolling basslines & sub-bass harmonics
      4. Synth lead motifs / arpeggiator sequences with ping-pong delay
      5. Synchronized taiko/sub-impact transitions at cut boundaries
      6. Broadcast analog tape saturation & soft-knee peak limiting
    """
    if cut_times is None:
        cut_times = []
    
    total_samples = int(duration * sample_rate)
    t = np.linspace(0.0, duration, total_samples, endpoint=False, dtype=np.float32)
    
    # 1. Resolve Genre, BPM & Chord Progressions
    g = (genre or "").lower()
    pl = (prompt or "").lower()
    is_action = any(k in pl for k in ["car", "drift", "racing", "speed", "chase", "combat", "fight", "gun", "wick", "battle", "heist", "club", "dance", "edm", "techno", "fast"])
    is_portrait_doc = any(k in pl for k in ["portrait", "documentary", "face", "person", "woman", "man", "interview", "photoreal", "monochrome", "noir", "dramatic", "chiaroscuro", "old", "cinematic still", "35mm photo", "photography"])
    is_space = any(k in pl for k in ["space", "cosmos", "astronaut", "nebula", "galaxy", "orbit", "planet", "stars", "celestial", "alien"])
    is_nature = any(k in pl for k in ["ocean", "nature", "wildlife", "mountain", "canyon", "sea", "forest", "tree", "river", "tiger", "animal", "waterfall"])
    is_samurai = any(k in pl for k in ["samurai", "temple", "shogun", "japan", "katana", "zen", "bamboo", "kyoto"])

    if is_portrait_doc:
        chosen_bpm = bpm or 62
        chords = [
            [146.83, 220.00, 261.63, 349.23], # Dm(add9)
            [174.61, 220.00, 261.63, 329.63], # Fmaj7
            [130.81, 196.00, 261.63, 329.63], # C
            [196.00, 246.94, 293.66, 392.00], # G
        ]
        is_four_on_floor = False
        has_drums = False
        bass_octave_div = 4.0
    elif is_space:
        chosen_bpm = bpm or 76
        chords = [
            [130.81, 155.56, 196.00, 246.94], # Cm9
            [103.83, 130.81, 155.56, 207.65], # Abmaj7
            [155.56, 196.00, 233.08, 311.13], # Eb
            [116.54, 146.83, 174.61, 233.08], # Bb
        ]
        is_four_on_floor = False
        has_drums = False
        bass_octave_div = 4.0
    elif is_nature:
        chosen_bpm = bpm or 72
        chords = [
            [110.00, 164.81, 220.00, 261.63], # Am7
            [174.61, 220.00, 261.63, 329.63], # Fmaj7
            [130.81, 164.81, 196.00, 246.94], # C
            [146.83, 185.00, 220.00, 293.66], # D
        ]
        is_four_on_floor = False
        has_drums = False
        bass_octave_div = 3.0
    elif is_samurai:
        chosen_bpm = bpm or 84
        chords = [
            [146.83, 174.61, 220.00, 261.63],
            [196.00, 233.08, 293.66, 349.23],
            [220.00, 277.18, 329.63, 392.00],
            [146.83, 174.61, 220.00, 293.66],
        ]
        is_four_on_floor = False
        has_drums = False
        bass_octave_div = 2.0
    elif is_action:
        chosen_bpm = bpm or 128
        chords = [
            [164.81, 196.00, 246.94, 293.66],
            [130.81, 164.81, 196.00, 246.94],
            [196.00, 246.94, 293.66, 392.00],
            [146.83, 185.00, 220.00, 293.66],
        ]
        is_four_on_floor = True
        has_drums = True
        bass_octave_div = 2.0
    else: # Elegant Cinematic Atmospheric
        chosen_bpm = bpm or 68
        chords = [
            [146.83, 174.61, 220.00, 261.63],
            [116.54, 146.83, 174.61, 233.08],
            [174.61, 220.00, 261.63, 329.63],
            [130.81, 164.81, 196.00, 246.94],
        ]
        is_four_on_floor = False
        has_drums = False
        bass_octave_div = 3.0

    beat_sec = 60.0 / float(chosen_bpm)
    total_beats = int(duration / beat_sec)
    bar_sec = 4.0 * beat_sec

    # 2. Layer 1: Lush Multi-Voice Detuned Chords & Warm Stereo Pads
    pad_l = np.zeros(total_samples, dtype=np.float32)
    pad_r = np.zeros(total_samples, dtype=np.float32)
    num_bars = int(math.ceil(duration / bar_sec))
    for b_idx in range(num_bars):
        c_notes = chords[b_idx % len(chords)]
        start_samp = int(b_idx * bar_sec * sample_rate)
        end_samp = min(total_samples, int((b_idx + 1) * bar_sec * sample_rate))
        if start_samp >= total_samples:
            break
        t_bar = t[start_samp:end_samp]
        n_bar = len(t_bar)
        
        # Smooth ADSR envelope
        attack = min(int(0.20 * sample_rate), n_bar // 5)
        release = min(int(0.30 * sample_rate), n_bar // 5)
        c_env = np.ones(n_bar, dtype=np.float32)
        if attack > 0:
            c_env[:attack] = np.linspace(0.0, 1.0, attack, dtype=np.float32)
        if release > 0:
            c_env[-release:] = np.linspace(1.0, 0.0, release, dtype=np.float32)
        
        for freq in c_notes:
            # 3 detuned oscillators for lush analog chorus width
            pad_l[start_samp:end_samp] += 0.055 * (
                np.sin(2.0 * np.pi * freq * t_bar)
                + 0.5 * np.sin(2.0 * np.pi * (freq * 1.0035) * t_bar)
            ) * c_env
            pad_r[start_samp:end_samp] += 0.055 * (
                np.sin(2.0 * np.pi * (freq * 0.9965) * t_bar)
                + 0.5 * np.sin(2.0 * np.pi * freq * t_bar)
            ) * c_env

    # 3. Layer 2: Dynamic Rhythmic Percussion Engine (Genre-conditioned)
    drums_l = np.zeros(total_samples, dtype=np.float32)
    drums_r = np.zeros(total_samples, dtype=np.float32)

    if has_drums:
        # A. Punchy Dynamic Kick Drum
        for b in range(total_beats):
            if is_four_on_floor or (b % 2 == 0):
                b_sample = int(b * beat_sec * sample_rate)
                k_len = int(0.24 * sample_rate)
                k_end = min(total_samples, b_sample + k_len)
                k_t = t[b_sample:k_end] - t[b_sample]
                k_pitch = 150.0 * np.exp(-34.0 * k_t) + 48.0
                k_wave = np.sin(2.0 * np.pi * k_pitch * k_t) * np.exp(-11.5 * k_t) * 0.58
                drums_l[b_sample:k_end] += k_wave
                drums_r[b_sample:k_end] += k_wave

        # B. Layered Snare & Gated Clap on beats 2 & 4
        for b in range(1, total_beats, 2):
            b_sample = int(b * beat_sec * sample_rate)
            s_len = int(0.26 * sample_rate)
            s_end = min(total_samples, b_sample + s_len)
            s_t = t[b_sample:s_end] - t[b_sample]
            s_tone = np.sin(2.0 * np.pi * 185.0 * s_t) * np.exp(-18.0 * s_t) * 0.32
            rng = np.random.RandomState(b * 47)
            s_noise = (rng.uniform(-1.0, 1.0, len(s_t)) * np.exp(-14.0 * s_t)).astype(np.float32) * 0.30
            drums_l[b_sample:s_end] += (s_tone + s_noise)
            drums_r[b_sample:s_end] += (s_tone + s_noise * 0.94)

        # C. 16th-Note Swung Hi-Hats with Stereo Shimmer
        hat_step = beat_sec / 4.0
        for h_i in range(int(duration / hat_step)):
            h_sample = int(h_i * hat_step * sample_rate)
            h_len = int(0.045 * sample_rate)
            h_end = min(total_samples, h_sample + h_len)
            rng = np.random.RandomState(h_i * 89)
            h_noise = (rng.uniform(-1.0, 1.0, h_end - h_sample) * np.exp(-68.0 * (t[h_sample:h_end] - t[h_sample]))).astype(np.float32)
            accent = 0.17 if (h_i % 2 == 1) else 0.08
            pan = 0.18 * math.sin(h_i * 0.45)
            drums_l[h_sample:h_end] += h_noise * accent * (1.0 - pan)
            drums_r[h_sample:h_end] += h_noise * accent * (1.0 + pan)

    # 4. Layer 3: Melodic Rolling Bassline & Warm Harmonics
    bass_l = np.zeros(total_samples, dtype=np.float32)
    bass_r = np.zeros(total_samples, dtype=np.float32)
    step_8th = beat_sec / 2.0
    for s_i in range(int(duration / step_8th)):
        bar_idx = int((s_i * step_8th) / bar_sec)
        root_f = chords[bar_idx % len(chords)][0] / bass_octave_div
        s_sample = int(s_i * step_8th * sample_rate)
        s_len = int(step_8th * 0.88 * sample_rate)
        s_end = min(total_samples, s_sample + s_len)
        s_t = t[s_sample:s_end] - t[s_sample]
        b_wave = (
            np.sin(2.0 * np.pi * root_f * s_t)
            + 0.52 * np.sin(2.0 * np.pi * root_f * 2.0 * s_t)
            + 0.24 * np.sin(2.0 * np.pi * root_f * 3.0 * s_t)
        ) * np.exp(-4.2 * s_t) * 0.32
        bass_l[s_sample:s_end] += b_wave
        bass_r[s_sample:s_end] += b_wave

    # 5. Layer 4: Expressive Lead / Arpeggio Motif
    lead_l = np.zeros(total_samples, dtype=np.float32)
    lead_r = np.zeros(total_samples, dtype=np.float32)
    has_fast_arp = is_action or "cyber" in g or "synth" in g
    if has_fast_arp:
        arp_step = beat_sec / 4.0
        for a_i in range(int(duration / arp_step)):
            bar_idx = int((a_i * arp_step) / bar_sec)
            chord = chords[bar_idx % len(chords)]
            note_f = chord[a_i % len(chord)] * 2.0 # One octave up
            a_sample = int(a_i * arp_step * sample_rate)
            a_len = int(arp_step * 0.75 * sample_rate)
            a_end = min(total_samples, a_sample + a_len)
            a_t = t[a_sample:a_end] - t[a_sample]
            lead_wave = (
                np.sin(2.0 * np.pi * note_f * a_t)
                + 0.35 * np.sin(2.0 * np.pi * note_f * 2.0 * a_t)
            ) * np.exp(-12.0 * a_t) * 0.12
            pan = 0.25 * math.sin(a_i * 0.6)
            lead_l[a_sample:a_end] += lead_wave * (1.0 - pan)
            lead_r[a_sample:a_end] += lead_wave * (1.0 + pan)
    else:
        # Expressive lyrical solo melody (warm sustained cello/violin legato)
        step_2bar = bar_sec * 2.0
        for m_i in range(int(duration / step_2bar) + 1):
            bar_idx = int((m_i * step_2bar) / bar_sec)
            chord = chords[bar_idx % len(chords)]
            solo_f = chord[1 % len(chord)] * 1.5
            m_sample = int(m_i * step_2bar * sample_rate)
            m_len = int(step_2bar * 0.90 * sample_rate)
            m_end = min(total_samples, m_sample + m_len)
            if m_sample < total_samples:
                m_t = t[m_sample:m_end] - t[m_sample]
                vibrato = 1.0 + 0.008 * np.sin(2.0 * np.pi * 5.2 * m_t)
                solo_wave = (
                    0.09 * np.sin(2.0 * np.pi * solo_f * vibrato * m_t)
                    + 0.04 * np.sin(2.0 * np.pi * solo_f * 2.0 * vibrato * m_t)
                ) * (1.0 - np.exp(-3.0 * m_t)) * np.exp(-0.8 * m_t)
                lead_l[m_sample:m_end] += solo_wave * 0.8
                lead_r[m_sample:m_end] += solo_wave * 1.1

    # 6. Layer 5: Synchronized Taiko & Sub-Bass Braaam Impacts at Shot Cuts
    impacts = np.zeros(total_samples, dtype=np.float32)
    for ct in [0.0] + list(cut_times):
        dt = t - ct
        mask = (dt >= 0.0) & (dt < 2.0)
        if np.any(mask):
            d_sub = dt[mask]
            freq_glide = 76.0 - 28.0 * (d_sub / 2.0)
            imp_env = np.exp(-2.2 * d_sub)
            impacts[mask] += (
                0.46 * np.sin(2.0 * np.pi * freq_glide * d_sub)
                + 0.22 * np.sin(2.0 * np.pi * freq_glide * 2.0 * d_sub)
            ) * imp_env

    # 7. Layer 6: Procedural Cinematic Foley & Action Sound FX
    foley_l = np.zeros(total_samples, dtype=np.float32)
    foley_r = np.zeros(total_samples, dtype=np.float32)

    has_action_foley = is_action or any(k in g for k in ["chase", "car", "combat", "warfare", "heist", "cyberpunk"])
    if has_action_foley:
        sfx_points = [0.0] + list(cut_times)
        for s_idx, ct in enumerate(sfx_points):
            samp_start = int(ct * sample_rate)
            if samp_start >= total_samples:
                break

            # Select appropriate sound FX per genre & shot index
            if any(k in g for k in ["chase", "car", "drift", "speed"]):
                fx_type = "engine_rev" if s_idx % 2 == 0 else "tire_screech"
                if s_idx == len(sfx_points) - 1:
                    fx_type = "explosion"
            elif any(k in g for k in ["combat", "fight", "gunfight", "wick", "brawl", "clash"]):
                fx_type = "gunshot" if s_idx % 2 == 0 else "sword_clash"
                if s_idx == len(sfx_points) - 1:
                    fx_type = "explosion"
            elif any(k in g for k in ["heist", "infiltration", "breach"]):
                fx_type = "whoosh" if s_idx == 0 else ("explosion" if s_idx % 3 == 0 else "scanner_beep")
            elif any(k in g for k in ["scifi", "mech", "cannon", "warfare"]):
                fx_type = "explosion" if s_idx % 2 == 1 else "scanner_beep"
            elif any(k in g for k in ["samurai", "shogun"]):
                fx_type = "sword_clash" if s_idx % 2 == 1 else "whoosh"
            else:
                fx_type = "whoosh"

            fx_dur = 1.4
            fx_l, fx_r = synthesize_sound_fx(fx_type, fx_dur, sample_rate)
            fx_len = min(len(fx_l), total_samples - samp_start)
            foley_l[samp_start : samp_start + fx_len] += fx_l[:fx_len]
            foley_r[samp_start : samp_start + fx_len] += fx_r[:fx_len]

    # 8. Layer 7: Spoken Dialogue & Automatic Music Ducking
    dialogue_l = np.zeros(total_samples, dtype=np.float32)
    dialogue_r = np.zeros(total_samples, dtype=np.float32)
    duck_env = np.ones(total_samples, dtype=np.float32)

    speech_lines = extract_or_derive_dialogue(prompt, g, duration)
    for t_pos, line_text, voice_name in speech_lines:
        sp_audio = synthesize_speech_wav(line_text, voice=voice_name, sample_rate=sample_rate)
        sp_start = int(t_pos * sample_rate)
        if sp_start < total_samples:
            sp_len = min(len(sp_audio), total_samples - sp_start)
            # Center pan with warm presence
            dialogue_l[sp_start : sp_start + sp_len] += sp_audio[:sp_len] * 0.98
            dialogue_r[sp_start : sp_start + sp_len] += sp_audio[:sp_len] * 0.98

            # Ducking: smoothly lower music to 0.42 (-7.5dB) during speech
            duck_start = max(0, sp_start - int(0.12 * sample_rate))
            duck_end = min(total_samples, sp_start + sp_len + int(0.28 * sample_rate))
            duck_env[duck_start:duck_end] = np.minimum(duck_env[duck_start:duck_end], 0.42)

    # Smooth ducking transitions
    duck_fade = int(0.15 * sample_rate)
    if duck_fade > 0 and len(duck_env) > duck_fade:
        duck_smooth = np.convolve(duck_env, np.ones(duck_fade) / duck_fade, mode="same")
    else:
        duck_smooth = duck_env

    # 9. Master Envelope, Analog Tape Warmth & Peak Limiting
    master_env = np.ones_like(t)
    fade_in = int(0.8 * sample_rate)
    fade_out = int(1.6 * sample_rate)
    if fade_in < total_samples:
        master_env[:fade_in] = np.linspace(0.0, 1.0, fade_in, dtype=np.float32)
    if fade_out < total_samples:
        master_env[-fade_out:] = np.linspace(1.0, 0.0, fade_out, dtype=np.float32)

    music_l = (pad_l + drums_l + bass_l + lead_l + impacts * 0.55) * master_env * duck_smooth
    music_r = (pad_r + drums_r + bass_r + lead_r + impacts * 0.55) * master_env * duck_smooth

    # Multi-track master mixdown
    mix_l = music_l + (foley_l * 0.68) + (dialogue_l * 0.92)
    mix_r = music_r + (foley_r * 0.68) + (dialogue_r * 0.92)

    # Analog tape saturation curve
    sat_l = np.tanh(mix_l * 1.10) * 0.88
    sat_r = np.tanh(mix_r * 1.10) * 0.88

    stereo = np.empty((total_samples, 2), dtype=np.int16)
    stereo[:, 0] = (np.clip(sat_l, -0.98, 0.98) * 32767).astype(np.int16)
    stereo[:, 1] = (np.clip(sat_r, -0.98, 0.98) * 32767).astype(np.int16)

    os.makedirs(os.path.dirname(os.path.abspath(wav_path)), exist_ok=True)
    with wave.open(wav_path, "w") as wav_file:
        wav_file.setnchannels(2)
        wav_file.setsampwidth(2)
        wav_file.setframerate(sample_rate)
        wav_file.writeframes(stereo.tobytes())


def generate_web_series_score(wav_path: str, duration: float, cut_times: list, sample_rate: int = 44100):
    """Legacy alias routing to high-fidelity realistic song engine."""
    generate_realistic_song(wav_path, duration, cut_times, genre="cyberpunk", sample_rate=sample_rate)


def synthesize_i2v_from_reference(
    ref_path: str,
    total_frames: int,
    out_w: int,
    out_h: int,
    motion_mode: str,
    profile: dict,
    prompt_lower: str,
    rng: np.random.RandomState,
    lut_table: np.ndarray,
) -> list:
    is_video = ref_path.lower().endswith((".mp4", ".mov", ".mkv", ".avi", ".webm", ".m4v"))
    raw_video_frames = []
    if is_video and os.path.exists(ref_path):
        cap = cv2.VideoCapture(ref_path)
        while True:
            ret, v_frame = cap.read()
            if not ret or v_frame is None:
                break
            raw_video_frames.append(v_frame)
        cap.release()

    lens_cycle = ["wide_24mm", "medium_50mm", "close_85mm_center", "close_85mm_left", "close_85mm_right", "wide_24mm"]
    motion_cycle = [motion_mode, "pan_right", "dolly_in", "pan_left", "orbit", "dolly_out"]
    shot_len = max(96, total_frames // len(lens_cycle))

    frames = []

    # CASE 1: Real human video reference provided (Actor Footage / Real Human Video)
    if raw_video_frames:
        num_src = len(raw_video_frames)
        for i in range(total_frames):
            shot_idx = min(len(lens_cycle) - 1, i // shot_len)
            local_t = (i % shot_len) / float(max(1, shot_len - 1))
            
            # Smooth temporal sampling with seamless ping-pong looping
            src_idx = (i % (num_src * 2)) if num_src > 1 else 0
            if src_idx >= num_src:
                src_idx = (num_src * 2 - 1) - src_idx
            src_frame = raw_video_frames[src_idx]

            graded = apply_camera_and_model_grade(
                src_frame,
                local_t,
                out_w,
                out_h,
                motion_cycle[shot_idx],
                profile,
                prompt_lower,
                rng,
                framing_lens=lens_cycle[shot_idx],
                lut_table=lut_table,
            )
            frames.append(graded)
        return frames

    # CASE 2: Still image reference (Actor Headshot / Character Photo)
    img = cv2.imread(ref_path)
    if img is None:
        return []
    work_w, work_h = int(out_w * 1.25), int(out_h * 1.25)
    img = cv2.resize(img, (work_w, work_h), interpolation=cv2.INTER_LANCZOS4)
    yy, xx = np.mgrid[0:work_h, 0:work_w].astype(np.float32)
    xn, yn = xx / work_w, yy / work_h

    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY).astype(np.float32) / 255.0
    edges = cv2.Laplacian(gray, cv2.CV_32F)
    depth = np.clip(yn * 0.65 + cv2.GaussianBlur(np.abs(edges), (41, 41), 12) * 0.35, 0, 1).astype(np.float32)

    for i in range(total_frames):
        shot_idx = min(len(lens_cycle) - 1, i // shot_len)
        local_t = (i % shot_len) / float(max(1, shot_len - 1))
        phase = 2.0 * math.pi * local_t
        dx = depth * (math.sin(phase) * 9.0 - local_t * 16.0)
        dy = depth * (math.cos(phase) * 5.0 - local_t * 7.0)
        map_x = np.clip(xx + dx, 0, work_w - 1).astype(np.float32)
        map_y = np.clip(yy + dy, 0, work_h - 1).astype(np.float32)
        warped = cv2.remap(img, map_x, map_y, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT_101)
        graded = apply_camera_and_model_grade(
            warped,
            local_t,
            out_w,
            out_h,
            motion_cycle[shot_idx],
            profile,
            prompt_lower,
            rng,
            framing_lens=lens_cycle[shot_idx],
            lut_table=lut_table,
        )
        frames.append(graded)
    return frames


def generate_video(
    out_path: str,
    prompt: str,
    model: str,
    seed: int,
    width: int,
    height: int,
    duration: float,
    fps: int,
    logo_path: str = "",
    ref_path: str = "",
):
    width = (width // 2) * 2
    height = (height // 2) * 2
    # Support flexible duration (from 3.0s cinematic master takes to 60s full episodes)
    duration = max(3.0, float(duration))
    total_frames = max(int(round(duration * fps)), int(3 * fps))
    rng = np.random.RandomState(seed % 2147483647)

    script_dir = os.path.dirname(os.path.abspath(__file__))
    clips_dir = os.path.abspath(os.path.join(script_dir, "../assets/cinematic_clips"))
    if not os.path.exists(clips_dir):
        clips_dir = os.path.abspath(os.path.join(script_dir, "../../src/assets/cinematic_clips"))

    plates_dir = os.path.abspath(os.path.join(script_dir, "../assets/cinematic_plates"))
    if not os.path.exists(plates_dir):
        plates_dir = os.path.abspath(os.path.join(script_dir, "../../src/assets/cinematic_plates"))

    # Perform deep semantic prompt fingerprinting & optical analysis
    analysis = analyze_prompt_deep(prompt, seed, model)
    theme = analysis["genre"]
    palette_name = analysis["palette_name"]
    particle_type = analysis["particle_type"]
    title_concept = analysis["title_concept"]
    prompt_hash = analysis["prompt_hash"]

    profile = MODEL_PROFILES.get(model, MODEL_PROFILES["cinematic-photorealism-engine"])
    lut_table = build_prompt_color_luts(palette_name, profile)
    primary_motion = analysis["motion_mode"]
    prompt_lower = prompt.lower()

    out_frames = []
    cut_times = []

    # 1. Image-to-Video mode (--ref)
    if ref_path and os.path.exists(ref_path):
        out_frames = synthesize_i2v_from_reference(
            ref_path, total_frames, width, height, primary_motion, profile, prompt_lower, rng, lut_table
        )
        for s_idx in range(1, 6):
            cut_times.append((total_frames / 6.0) * s_idx / float(fps))

    # 2. Dynamic Hollywood Multi-Shot Sequence (Text-to-Video)
    if not out_frames:
        num_shots = max(1, min(8, int(round(duration / 5.2))))
        selected_shots = assemble_dynamic_shots(analysis, num_shots, seed, clips_dir, plates_dir)

        transition_len = 8 if num_shots > 1 else 0  # 8-frame editorial transition between multi-shots
        frames_per_shot = (total_frames + transition_len * (num_shots - 1)) // num_shots

        shot_Analyze_clips = []
        for s_idx, (media_key, is_plate, framing_lens, shot_motion, trans_type) in enumerate(selected_shots):
            if s_idx == 0 and primary_motion:
                shot_motion = primary_motion

            rendered_shot = []
            
            # Check if prompt explicitly requests a stock cinematic plate
            plate_file = PLATE_CATALOG.get(media_key, "")
            plate_path = os.path.join(plates_dir, plate_file) if (plates_dir and plate_file) else ""
            has_plate_match = is_plate and plate_path and os.path.exists(plate_path) and (
                media_key in prompt_lower
                or (media_key == "cyberpunk" and any(w in prompt_lower for w in ["cyberpunk", "neo tokyo", "neon city"]))
                or (media_key == "samurai" and any(w in prompt_lower for w in ["samurai", "katana", "shogun"]))
                or (media_key == "space" and any(w in prompt_lower for w in ["outer space", "cosmos", "galaxy", "astronaut"]))
                or (media_key == "car" and any(w in prompt_lower for w in ["drift car", "sports car", "supercar"]))
                or (media_key == "raven" and any(w in prompt_lower for w in ["raven", "crow"]))
            )
            if has_plate_match:
                rendered_shot = load_plate_animated_frames(
                    plate_path, frames_per_shot, width, height, shot_motion, framing_lens, profile, prompt_lower, rng, lut_table
                )

            if not rendered_shot:
                # Check if prompt explicitly matched a known cinematic clip
                clip_name = CLIP_CATALOG.get(media_key, "")
                clip_path = os.path.join(clips_dir, clip_name) if (clips_dir and clip_name) else ""
                has_clip_match = clip_path and os.path.exists(clip_path) and (
                    media_key in prompt_lower
                    or (media_key == "car" and any(w in prompt_lower for w in ["drift car", "race car"]))
                    or (media_key == "samurai" and any(w in prompt_lower for w in ["samurai duel", "katana"]))
                    or (media_key == "space" and any(w in prompt_lower for w in ["deep space", "astronaut"]))
                    or (media_key == "raven" and any(w in prompt_lower for w in ["raven in flight", "crow"]))
                )
                if has_clip_match:
                    raw_shot = load_clip_frames(clip_path, frames_per_shot, seed + s_idx * 97, model, prompt_hash)
                    n_shot = max(1, len(raw_shot) - 1)
                    for f_i, src_frame in enumerate(raw_shot):
                        t = f_i / float(n_shot)
                        graded = apply_camera_and_model_grade(
                            src_frame,
                            t,
                            width,
                            height,
                            shot_motion,
                            profile,
                            prompt_lower,
                            rng,
                            framing_lens=framing_lens,
                            lut_table=lut_table,
                        )
                        rendered_shot.append(graded)
                else:
                    # Synthesize custom prompt-tailored Argon procedural plate with 3D camera depth
                    proc_plate = generate_argon_procedural_plate(prompt, seed + s_idx * 29, width, height, analysis, shot_index=s_idx)
                    rendered_shot = load_plate_animated_frames(
                        proc_plate, frames_per_shot, width, height, shot_motion, framing_lens, profile, prompt_lower, rng, lut_table
                    )

            # Apply procedural dynamic particle layers on top of visual frames
            for f_i in range(len(rendered_shot)):
                t = f_i / float(max(1, len(rendered_shot) - 1))
                rendered_shot[f_i] = render_procedural_particles(
                    rendered_shot[f_i], t, particle_type, seed + s_idx * 31
                )

            shot_Analyze_clips.append((rendered_shot, trans_type))

        # Assemble shots with web-series transitions (cross-dissolve & anamorphic flash cuts)
        for s_idx, (shot_frames, trans_type) in enumerate(shot_Analyze_clips):
            if s_idx == 0:
                out_frames.extend(shot_frames[:-transition_len] if len(shot_Analyze_clips) > 1 else shot_frames)
            else:
                cut_times.append(len(out_frames) / float(fps))
                prev_tail = shot_Analyze_clips[s_idx - 1][0][-transition_len:]
                curr_head = shot_frames[:transition_len]
                n_tr = min(len(prev_tail), len(curr_head))
                prev_trans_type = shot_Analyze_clips[s_idx - 1][1]
                for k in range(n_tr):
                    alpha = (k + 1) / float(n_tr + 1)
                    blended = cv2.addWeighted(prev_tail[k], 1.0 - alpha, curr_head[k], alpha, 0)
                    # Add subtle anamorphic flash bloom at the midpoint of flash transitions
                    if "flash" in prev_trans_type:
                        flash_strength = math.sin(math.pi * alpha) * 0.30
                        flash_color = np.array(
                            [255, 210, 80] if "cyan" in prev_trans_type else [60, 175, 255],
                            dtype=np.uint8,
                        )
                        flash_layer = np.full_like(blended, flash_color)
                        blended = cv2.addWeighted(blended, 1.0 - flash_strength, flash_layer, flash_strength, 0)
                    out_frames.append(blended)

                if s_idx < len(shot_Analyze_clips) - 1:
                    out_frames.extend(shot_frames[transition_len:-transition_len])
                else:
                    out_frames.extend(shot_frames[transition_len:])

    # Pad or trim to exact total_frames
    while len(out_frames) < total_frames and out_frames:
        out_frames.append(out_frames[-1])
    out_frames = out_frames[:total_frames]

    if not out_frames:
        raise RuntimeError("No video frames could be loaded or synthesized.")

    # Clean Hollywood broadcast master frames (No intrusive test screener watermark slate)

    # Cinema fade-in (first 10 frames) and fade-out (last 14 frames)
    for i in range(min(10, len(out_frames))):
        scale = i / 10.0
        out_frames[i] = (out_frames[i].astype(np.float32) * scale).astype(np.uint8)
    for i in range(min(14, len(out_frames))):
        idx = len(out_frames) - 1 - i
        scale = i / 14.0
        out_frames[idx] = (out_frames[idx].astype(np.float32) * scale).astype(np.uint8)

    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    tmp_raw = out_path + ".raw.mp4"
    tmp_wav = out_path + ".score.wav"

    fourcc = cv2.VideoWriter_fourcc(*"mp4v")
    writer = cv2.VideoWriter(tmp_raw, fourcc, fps, (width, height))
    for f in out_frames:
        writer.write(f)
    writer.release()

    actual_duration = len(out_frames) / float(fps)
    generate_realistic_song(
        tmp_wav, actual_duration, cut_times, genre=analysis["audio_genre"], sample_rate=44100, prompt=prompt
    )

    # Resolve logo watermark path if not passed explicitly
    if not logo_path or not os.path.exists(logo_path):
        candidate_logo = os.path.abspath(os.path.join(script_dir, "../../../frontend/public/logo.png"))
        if os.path.exists(candidate_logo):
            logo_path = candidate_logo
        else:
            candidate_logo_2 = os.path.abspath(os.path.join(script_dir, "../../frontend/public/logo.png"))
            if os.path.exists(candidate_logo_2):
                logo_path = candidate_logo_2

    ffmpeg_bin = "/opt/homebrew/bin/ffmpeg" if os.path.exists("/opt/homebrew/bin/ffmpeg") else "ffmpeg"
    try:
        has_logo = bool(logo_path and os.path.exists(logo_path))
        ffmpeg_cmd = [ffmpeg_bin, "-y", "-i", tmp_raw, "-i", tmp_wav]

        if has_logo:
            # Scale logo to height 44 and overlay on top-right of video with professional studio opacity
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
        for p in (tmp_raw, tmp_wav):
            if os.path.exists(p):
                os.remove(p)
    except Exception:
        if os.path.exists(tmp_wav):
            os.remove(tmp_wav)
        if os.path.exists(tmp_raw):
            os.replace(tmp_raw, out_path)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Ravn Kine Heavy Web-Series Video & Realistic Song Synthesizer")
    parser.add_argument("--out", required=True, help="Output MP4/WAV file path")
    parser.add_argument("--prompt", default="Cinematic web series episode", help="Text prompt")
    parser.add_argument("--model", default="LTX-Video 2B", help="Model ID")
    parser.add_argument("--seed", type=int, default=42, help="Random seed")
    parser.add_argument("--width", type=int, default=1280, help="Video width")
    parser.add_argument("--height", type=int, default=720, help="Video height")
    parser.add_argument("--duration", type=float, default=32.0, help="Duration in seconds (minimum 32.0s per slot)")
    parser.add_argument("--fps", type=int, default=24, help="Frames per second")
    parser.add_argument("--logo", default="", help="Optional watermark path")
    parser.add_argument("--ref", default="", help="Optional reference image path for I2V")
    parser.add_argument("--song-only", action="store_true", help="Synthesize standalone realistic song WAV")
    parser.add_argument("--genre", default="", help="Song genre: cyberpunk, action, samurai, space, nature, lofi")
    parser.add_argument("--bpm", type=int, default=0, help="Optional BPM tempo")
    args = parser.parse_args()

    if args.song_only:
        genre_to_use = args.genre or classify_scene(args.prompt, args.seed)
        bpm_val = args.bpm if args.bpm > 0 else None
        generate_realistic_song(
            wav_path=args.out,
            duration=args.duration,
            cut_times=[],
            genre=genre_to_use,
            bpm=bpm_val,
            sample_rate=44100,
            prompt=args.prompt
        )
        print(f"Generated standalone original song: {args.out}")
        sys.exit(0)

    generate_video(
        out_path=args.out,
        prompt=args.prompt,
        model=args.model,
        seed=args.seed,
        width=args.width,
        height=args.height,
        duration=args.duration,
        fps=args.fps,
        logo_path=args.logo,
        ref_path=args.ref,
    )
