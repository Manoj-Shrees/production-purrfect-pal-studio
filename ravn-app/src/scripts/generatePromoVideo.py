#!/usr/bin/env python3
"""
RAVN Commercial Video Ad & Hero Promo Studio (v2026.12.14)
Renders broadcast-grade 16:9 (1920x1080) and 9:16 (1080x1920) MP4 ads with
vectorized stereo electronic soundtracks for:
  1. RAVN All-Products Flagship Reel (+ Hero ravn-promo.mp4)
  2. RAVN Player Pro (8K HDR10+ & 10-Band EQ)
  3. RAVN Download Manager Turbo (48-Stream & Multi-NIC Bonding)
  4. RAVN Remote Play + Pro+ 5G Global Relay (PS5 Pro, Xbox Series X, PC, Cloud)
"""

import os
import sys
import math
import wave
import shutil
import tempfile
import subprocess
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageEnhance

FPS = 30
SAMPLE_RATE = 48000

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, '..', '..', '..'))
ASSETS_DIR = os.path.join(REPO_ROOT, 'ravn-app', 'public', 'assets')
VIDEO_DIR = os.path.join(ASSETS_DIR, 'video')
ADS_DIR = os.path.join(VIDEO_DIR, 'ads')
HERO_OUTPUT = os.path.join(VIDEO_DIR, 'ravn-promo.mp4')

os.makedirs(VIDEO_DIR, exist_ok=True)
os.makedirs(ADS_DIR, exist_ok=True)

SF_SANS = '/System/Library/Fonts/SFNS.ttf'
SF_MONO = '/System/Library/Fonts/SFNSMono.ttf'
FALLBACK_BOLD = '/System/Library/Fonts/HelveticaNeue.ttc'


def load_font(size: int, weight: int = 500, mono: bool = False):
    path = SF_MONO if mono else SF_SANS
    try:
        font = ImageFont.truetype(path, size)
        if mono:
            font.set_variation_by_axes([400, max(294, min(900, weight))])
        else:
            opsz = max(17, min(96, size))
            font.set_variation_by_axes([100, opsz, 400, max(100, min(950, weight))])
        return font
    except Exception:
        try:
            idx = 1 if weight >= 650 else 0
            return ImageFont.truetype(FALLBACK_BOLD, size, index=idx)
        except Exception:
            return ImageFont.load_default()


def ease_out_expo(x: float) -> float:
    x = max(0.0, min(1.0, x))
    return 1.0 if x >= 1.0 else 1.0 - math.pow(2.0, -10.0 * x)


def ease_out_cubic(x: float) -> float:
    x = max(0.0, min(1.0, x))
    return 1.0 - math.pow(1.0 - x, 3.0)


def ease_in_out(x: float) -> float:
    x = max(0.0, min(1.0, x))
    return 3 * x * x - 2 * x * x * x


# ─────────────────────────────────────────────────────────────────────────────
# 1. VECTORIZED STEREO ELECTRONIC KEYNOTE SOUNDTRACK ENGINE
# ─────────────────────────────────────────────────────────────────────────────
def synthesize_soundtrack(total_seconds: float, output_wav: str, mode: str = 'flagship', transitions=None):
    n = int(total_seconds * SAMPLE_RATE)
    t = np.linspace(0.0, total_seconds, n, endpoint=False, dtype=np.float32)

    if mode == 'player':
        chords = [
            [146.83, 220.00, 261.63, 329.63],  # Dm7
            [174.61, 220.00, 261.63, 349.23],  # Fmaj
            [130.81, 196.00, 246.94, 329.63],  # Cmaj7
            [196.00, 246.94, 293.66, 392.00],  # G
        ]
        roots = [73.42, 87.31, 65.41, 98.00]
        arp = [523.25, 587.33, 659.25, 783.99, 659.25, 587.33, 523.25, 440.00]
        bpm = 112.0
    elif mode == 'dm':
        chords = [
            [164.81, 246.94, 293.66, 329.63],  # Em7
            [130.81, 196.00, 246.94, 293.66],  # Cmaj9
            [196.00, 246.94, 293.66, 392.00],  # G
            [146.83, 220.00, 293.66, 369.99],  # D
        ]
        roots = [82.41, 65.41, 98.00, 73.42]
        arp = [659.25, 783.99, 987.77, 783.99, 659.25, 587.33, 493.88, 587.33]
        bpm = 126.0
    elif mode == 'remote':
        chords = [
            [138.59, 207.65, 246.94, 311.13],  # C#m7
            [110.00, 164.81, 207.65, 246.94],  # Amaj7
            [164.81, 207.65, 246.94, 329.63],  # E
            [123.47, 185.00, 246.94, 311.13],  # B
        ]
        roots = [69.30, 55.00, 82.41, 61.74]
        arp = [554.37, 659.25, 830.61, 987.77, 830.61, 659.25, 493.88, 622.25]
        bpm = 122.0
    else:
        chords = [
            [174.61, 207.65, 261.63, 349.23],  # Fm
            [207.65, 261.63, 311.13, 415.30],  # Ab
            [155.56, 196.00, 233.08, 311.13],  # Eb
            [138.59, 174.61, 207.65, 277.18],  # Db
        ]
        roots = [87.31, 103.83, 77.78, 69.30]
        arp = [523.25, 622.25, 698.46, 783.99, 622.25, 523.25, 415.30, 466.16]
        bpm = 118.0

    beat_dur = 60.0 / bpm
    measure_dur = beat_dur * 4.0
    measure_idx = (t / measure_dur).astype(np.int32) % 4

    left = np.zeros(n, dtype=np.float32)
    right = np.zeros(n, dtype=np.float32)

    # Lush stereo synth pad + warm sub bass (vectorized per chord slice)
    for m_i in range(4):
        mask = (measure_idx == m_i)
        tm = t[mask]
        if tm.size == 0:
            continue
        lp = np.zeros(tm.size, dtype=np.float32)
        rp = np.zeros(tm.size, dtype=np.float32)
        for f in chords[m_i]:
            lp += 0.065 * np.sin(2.0 * np.pi * (f - 0.35) * tm) + 0.022 * np.sin(4.0 * np.pi * f * tm)
            rp += 0.065 * np.sin(2.0 * np.pi * (f + 0.35) * tm) + 0.022 * np.sin(4.0 * np.pi * f * tm)
        # Sidechain pulse pump on beat
        beat_phase = (tm % beat_dur) / beat_dur
        duck = 0.62 + 0.38 * np.clip(beat_phase * 2.4, 0.0, 1.0)
        sub = (0.30 * np.sin(2.0 * np.pi * roots[m_i] * tm) + 0.08 * np.sin(4.0 * np.pi * roots[m_i] * tm)) * duck
        left[mask] += lp * duck + sub
        right[mask] += rp * duck + sub

    # Tight modern electronic kick on beats
    num_beats = int(total_seconds / beat_dur)
    kick_len = int(0.24 * SAMPLE_RATE)
    kt = np.linspace(0.0, 0.24, kick_len, dtype=np.float32)
    k_freq = 44.0 + 118.0 * np.exp(-kt * 24.0)
    k_phase = 2.0 * np.pi * np.cumsum(k_freq) / SAMPLE_RATE
    kick_wave = (0.46 * np.sin(k_phase) * np.exp(-kt * 11.0)).astype(np.float32)
    for b in range(num_beats):
        s = int(b * beat_dur * SAMPLE_RATE)
        e = min(s + kick_len, n)
        if e > s:
            left[s:e] += kick_wave[:e - s]
            right[s:e] += kick_wave[:e - s]

    # Crisp glass hi-hat pulses (8th notes)
    rng = np.random.default_rng(42)
    hat_len = int(0.048 * SAMPLE_RATE)
    hat_env = (np.linspace(1.0, 0.0, hat_len, dtype=np.float32) ** 3.2)
    for h in range(int(total_seconds / (beat_dur / 2.0))):
        s = int(h * (beat_dur / 2.0) * SAMPLE_RATE)
        e = min(s + hat_len, n)
        ln = e - s
        if ln > 0:
            noise = rng.uniform(-1.0, 1.0, ln).astype(np.float32)
            # Simple high-pass via first difference
            noise[1:] = noise[1:] - 0.88 * noise[:-1]
            gain = 0.13 if (h % 2 == 1) else 0.065
            pan = 0.28 if (h % 2 == 1) else -0.28
            sig = noise * hat_env[:ln] * gain
            left[s:e] += sig * (1.0 - pan)
            right[s:e] += sig * (1.0 + pan)

    # Glass bell arpeggio plucks (16th notes)
    step_dur = beat_dur / 4.0
    arp_len = int(min(0.14, step_dur * 1.1) * SAMPLE_RATE)
    at = np.linspace(0.0, arp_len / SAMPLE_RATE, arp_len, dtype=np.float32)
    arp_env = np.exp(-at * 20.0)
    for step in range(int(total_seconds / step_dur)):
        if step % 2 == 1 and step % 4 != 3:
            continue
        s = int(step * step_dur * SAMPLE_RATE)
        e = min(s + arp_len, n)
        ln = e - s
        if ln > 0:
            freq = arp[step % len(arp)]
            wave_a = (0.105 * (np.sin(2.0 * np.pi * freq * at[:ln]) + 0.28 * np.sin(4.0 * np.pi * freq * at[:ln])) * arp_env[:ln]).astype(np.float32)
            pan = 0.36 * math.sin(step * 0.65)
            left[s:e] += wave_a * (1.0 - pan)
            right[s:e] += wave_a * (1.0 + pan)

    # Clean keynote transition swells
    for tr in (transitions or [0.0]):
        s_t = max(0.0, tr - 0.55)
        s = int(s_t * SAMPLE_RATE)
        e = min(int((tr + 0.18) * SAMPLE_RATE), n)
        ln = e - s
        if ln > 16:
            wt = np.linspace(0.0, 1.0, ln, dtype=np.float32)
            sweep = np.sin(2.0 * np.pi * (180.0 + 1100.0 * (wt ** 2.2)) * wt)
            noise = rng.uniform(-1.0, 1.0, ln).astype(np.float32)
            env = np.maximum(0.0, np.sin(np.pi * wt)) ** 1.4
            riser = (0.16 * (0.65 * sweep + 0.35 * noise) * env).astype(np.float32)
            left[s:e] += riser
            right[s:e] += riser

    # Smooth Fade In / Out & Soft Limiter
    fi = min(int(0.35 * SAMPLE_RATE), n // 4)
    fo = min(int(1.2 * SAMPLE_RATE), n // 3)
    left[:fi] *= np.linspace(0.0, 1.0, fi, dtype=np.float32)
    right[:fi] *= np.linspace(0.0, 1.0, fi, dtype=np.float32)
    left[-fo:] *= np.linspace(1.0, 0.0, fo, dtype=np.float32)
    right[-fo:] *= np.linspace(1.0, 0.0, fo, dtype=np.float32)

    left = np.tanh(np.nan_to_num(left, nan=0.0, posinf=1.0, neginf=-1.0) * 0.92)
    right = np.tanh(np.nan_to_num(right, nan=0.0, posinf=1.0, neginf=-1.0) * 0.92)

    interleaved = np.empty(n * 2, dtype=np.int16)
    interleaved[0::2] = (left * 32767).astype(np.int16)
    interleaved[1::2] = (right * 32767).astype(np.int16)

    with wave.open(output_wav, 'w') as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SAMPLE_RATE)
        wf.writeframes(interleaved.tobytes())


# ─────────────────────────────────────────────────────────────────────────────
# 2. CACHED ASSETS & STUDIO BACKDROP COMPOSITOR
# ─────────────────────────────────────────────────────────────────────────────
_ASSET_CACHE = {}


def load_rgba(rel_path: str) -> Image.Image:
    if rel_path not in _ASSET_CACHE:
        full = os.path.join(ASSETS_DIR, rel_path)
        _ASSET_CACHE[rel_path] = Image.open(full).convert('RGBA')
    return _ASSET_CACHE[rel_path]


def make_rounded_icon(rel_path: str, size: int, radius_ratio: float = 0.22) -> Image.Image:
    key = (rel_path, size, radius_ratio)
    if key in _ASSET_CACHE:
        return _ASSET_CACHE[key]
    src = load_rgba(rel_path).resize((size, size), Image.Resampling.LANCZOS)
    mask = Image.new('L', (size, size), 0)
    md = ImageDraw.Draw(mask)
    md.rounded_rectangle([0, 0, size - 1, size - 1], radius=int(size * radius_ratio), fill=255)
    out = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    out.paste(src, (0, 0), mask)
    _ASSET_CACHE[key] = out
    return out


def make_studio_bg(W: int, H: int, glow1_rgb, glow2_rgb, glow1_pos=(0.35, 0.25), glow2_pos=(0.72, 0.72)) -> Image.Image:
    key = ('bg', W, H, glow1_rgb, glow2_rgb, glow1_pos, glow2_pos)
    if key in _ASSET_CACHE:
        return _ASSET_CACHE[key].copy()

    # Compute at 1/4 resolution for silky fast smooth volumetric gradients
    sw, sh = W // 4, H // 4
    yy, xx = np.mgrid[0:sh, 0:sw].astype(np.float32)
    xn = xx / sw
    yn = yy / sh

    d1 = np.sqrt(((xn - glow1_pos[0]) * 1.15) ** 2 + ((yn - glow1_pos[1]) * 1.3) ** 2)
    d2 = np.sqrt(((xn - glow2_pos[0]) * 1.15) ** 2 + ((yn - glow2_pos[1]) * 1.3) ** 2)
    w1 = np.exp(-(d1 ** 2) / 0.16)
    w2 = np.exp(-(d2 ** 2) / 0.20)

    r = np.clip(4.0 + glow1_rgb[0] * 0.26 * w1 + glow2_rgb[0] * 0.18 * w2, 0, 255).astype(np.uint8)
    g = np.clip(5.0 + glow1_rgb[1] * 0.26 * w1 + glow2_rgb[1] * 0.18 * w2, 0, 255).astype(np.uint8)
    b = np.clip(8.0 + glow1_rgb[2] * 0.26 * w1 + glow2_rgb[2] * 0.18 * w2, 0, 255).astype(np.uint8)

    small = Image.fromarray(np.dstack([r, g, b]), 'RGB')
    full = small.resize((W, H), Image.Resampling.BICUBIC).convert('RGBA')
    _ASSET_CACHE[key] = full
    return full.copy()


def draw_centered_text(draw: ImageDraw.ImageDraw, cx: int, y: int, text: str, font, fill):
    bbox = draw.textbbox((0, 0), text, font=font)
    tw = bbox[2] - bbox[0]
    draw.text((cx - tw // 2, y), text, font=font, fill=fill)
    return tw, bbox[3] - bbox[1]


def draw_pill(overlay: Image.Image, cx: int, y: int, text: str, font, accent_rgb, pad_x=24, pad_y=10, align='center'):
    d = ImageDraw.Draw(overlay)
    bbox = d.textbbox((0, 0), text, font=font)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    w, h = tw + pad_x * 2, th + pad_y * 2
    if align == 'center':
        x = cx - w // 2
    elif align == 'right':
        x = cx - w
    else:
        x = cx
    d.rounded_rectangle(
        [x, y, x + w, y + h],
        radius=h // 2,
        fill=(accent_rgb[0], accent_rgb[1], accent_rgb[2], 34),
        outline=(accent_rgb[0], accent_rgb[1], accent_rgb[2], 145),
        width=2,
    )
    d.text((x + pad_x, y + pad_y - 2), text, font=font, fill=(
        min(255, accent_rgb[0] + 55),
        min(255, accent_rgb[1] + 55),
        min(255, accent_rgb[2] + 55),
        255,
    ))
    return w, h


def draw_glass_panel(overlay: Image.Image, box, radius=24, accent_rgb=(255, 255, 255), fill_alpha=185, border_alpha=72):
    d = ImageDraw.Draw(overlay)
    x0, y0, x1, y1 = box
    d.rounded_rectangle(
        [x0, y0, x1, y1],
        radius=radius,
        fill=(12, 13, 18, fill_alpha),
        outline=(accent_rgb[0], accent_rgb[1], accent_rgb[2], border_alpha),
        width=2,
    )
    # Specular top hairline highlight
    d.line([(x0 + radius, y0 + 2), (x1 - radius, y0 + 2)], fill=(255, 255, 255, 45), width=1)


def fit_cover_zoom(img: Image.Image, tw: int, th: int, zoom: float = 1.0, pan_x: float = 0.5, pan_y: float = 0.5) -> Image.Image:
    iw, ih = img.size
    target_ar = tw / th
    img_ar = iw / ih
    if img_ar > target_ar:
        ch = ih / zoom
        cw = ch * target_ar
    else:
        cw = iw / zoom
        ch = cw / target_ar
    cx = (iw - cw) * pan_x
    cy = (ih - ch) * pan_y
    return img.crop((int(cx), int(cy), int(cx + cw), int(cy + ch))).resize((tw, th), Image.Resampling.LANCZOS)


# ─────────────────────────────────────────────────────────────────────────────
# 3. MODULAR SCENE RENDERERS (NATIVE 16:9 AND 9:16 RESPONSIVE)
# ─────────────────────────────────────────────────────────────────────────────
def scene_brand_intro(W: int, H: int, t: float, headline: str, eyebrow: str, subtitle: str, accent=(56, 160, 255), icon_path='logo.png'):
    vert = H > W
    bg = make_studio_bg(W, H, accent, (191, 90, 242), (0.5, 0.32), (0.65, 0.72))
    ov = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)

    # Subtle Apple studio grid lines
    step = 96 if not vert else 76
    for gx in range(0, W, step):
        d.line([(gx, 0), (gx, H)], fill=(255, 255, 255, 7), width=1)
    for gy in range(0, H, step):
        d.line([(0, gy), (W, gy)], fill=(255, 255, 255, 7), width=1)

    ent = ease_out_expo(min(1.0, t * 2.2))
    y_shift = int((1.0 - ent) * 42)
    cx = W // 2

    # Crisp glass tile around app icon
    icon_sz = 148 if not vert else 184
    tile_sz = icon_sz + 32
    tile_y = (int(H * 0.16) if not vert else int(H * 0.20)) + y_shift
    is_brand = (icon_path == 'logo.png')
    if is_brand:
        d.rounded_rectangle(
            [cx - tile_sz // 2, tile_y, cx + tile_sz // 2, tile_y + tile_sz],
            radius=38,
            fill=(248, 250, 252, 245),
            outline=(255, 255, 255, 190),
            width=3,
        )
        ico = load_rgba(icon_path).resize((icon_sz - 12, icon_sz - 12), Image.Resampling.LANCZOS)
        ov.paste(ico, (cx - (icon_sz - 12) // 2, tile_y + (tile_sz - (icon_sz - 12)) // 2), ico)
    else:
        ico = make_rounded_icon(icon_path, icon_sz, 0.24)
        d.rounded_rectangle(
            [cx - icon_sz // 2 - 4, tile_y - 4, cx + icon_sz // 2 + 4, tile_y + icon_sz + 4],
            radius=int(icon_sz * 0.25),
            fill=(255, 255, 255, 18),
            outline=(accent[0], accent[1], accent[2], 140),
            width=2,
        )
        ov.paste(ico, (cx - icon_sz // 2, tile_y), ico)
        tile_sz = icon_sz

    # Eyebrow pill
    f_eyebrow = load_font(22 if not vert else 24, 700, mono=True)
    pill_y = tile_y + tile_sz + (38 if not vert else 50)
    draw_pill(ov, cx, pill_y, eyebrow, f_eyebrow, accent, pad_x=24, pad_y=10)

    # Monumental Display Headline
    f_title = load_font(104 if not vert else 90, 760)
    f_sub = load_font(34 if not vert else 34, 480)
    title_y = pill_y + 74
    for idx, line in enumerate(headline.split('\n')):
        draw_centered_text(d, cx, title_y + idx * (112 if not vert else 102), line, f_title, (248, 249, 252, 255))

    lines_n = len(headline.split('\n'))
    sub_y = title_y + lines_n * (112 if not vert else 102) + 18
    for idx, sline in enumerate(subtitle.split('\n')):
        draw_centered_text(d, cx, sub_y + idx * 46, sline, f_sub, (168, 174, 188, 255))

    # Three product pills at bottom for flagship intro
    if is_brand:
        pills = [
            ('RAVN PLAYER PRO', (56, 160, 255)),
            ('RAVN DM TURBO', (48, 209, 88)),
            ('RAVN REMOTE PLAY', (191, 90, 242)),
        ]
        f_p = load_font(22 if not vert else 24, 680, mono=True)
        if not vert:
            py = H - 150
            xs = [cx - 420, cx, cx + 420]
            for (lbl, col), px in zip(pills, xs):
                draw_pill(ov, px, py, lbl, f_p, col, pad_x=26, pad_y=12)
        else:
            py = H - 390
            for i, (lbl, col) in enumerate(pills):
                draw_pill(ov, cx, py + i * 74, lbl, f_p, col, pad_x=32, pad_y=14)

    return Image.alpha_composite(bg, ov).convert('RGB')


def scene_player_pro(W: int, H: int, t: float, show_price: bool = False):
    vert = H > W
    accent = (56, 160, 255)
    bg = make_studio_bg(W, H, accent, (191, 90, 242), (0.28, 0.25), (0.76, 0.72))
    ov = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)

    ent = ease_out_expo(min(1.0, t * 2.5))
    f_eye = load_font(21 if not vert else 23, 700, mono=True)
    f_h = load_font(68 if not vert else 66, 760)
    f_sub = load_font(28 if not vert else 29, 460)
    f_mono = load_font(19 if not vert else 21, 700, mono=True)
    f_sm = load_font(18 if not vert else 20, 500)

    if not vert:
        pad = 96
        ico = make_rounded_icon('icons/ravn-player-icon.png', 74, 0.23)
        ov.paste(ico, (pad, 64), ico)
        draw_pill(ov, pad + 92, 74, 'RAVN PLAYER PRO  •  APPLE SILICON NATIVE', f_eye, accent, pad_x=20, pad_y=9, align='left')
        d.text((pad, 158), '8K 120FPS Cinema. Zero Compromises.', font=f_h, fill=(248, 249, 252, 255))
        d.text((pad, 242), 'ProRes 4444 XQ  •  Rec.2020 HDR10+  •  Dolby Atmos 7.1  •  VisionOS 3D SBS', font=f_sub, fill=(168, 174, 188, 255))

        # Left Machined Cinema Viewport Card
        vx0, vy0, vx1, vy1 = pad, 314, 1170, 886
        draw_glass_panel(ov, (vx0, vy0, vx1, vy1), radius=28, accent_rgb=accent, fill_alpha=215, border_alpha=120)
        # Inner cinema screen with live aurora HDR wave
        sx0, sy0, sx1, sy1 = vx0 + 26, vy0 + 26, vx1 - 26, vy1 - 126
        d.rounded_rectangle([sx0, sy0, sx1, sy1], radius=18, fill=(5, 9, 20, 255), outline=(255, 255, 255, 36), width=1)

        # Animated Rec.2020 HDR luminance waveform ribbons
        pts_b, pts_p, pts_c = [], [], []
        steps = 48
        for i in range(steps + 1):
            frac = i / steps
            px = sx0 + 24 + frac * (sx1 - sx0 - 48)
            cy = (sy0 + sy1) * 0.52
            w_b = math.sin(frac * 6.5 + t * 5.2) * 58 + math.cos(frac * 11.0 - t * 3.0) * 24
            w_p = math.sin(frac * 5.2 - t * 4.4 + 1.1) * 52 + math.sin(frac * 9.0 + t * 2.5) * 20
            w_c = math.cos(frac * 7.8 + t * 6.0 + 0.5) * 38
            pts_b.append((px, cy + w_b))
            pts_p.append((px, cy + w_p))
            pts_c.append((px, cy + w_c))
        d.line(pts_p, fill=(191, 90, 242, 185), width=5)
        d.line(pts_b, fill=(56, 160, 255, 235), width=6)
        d.line(pts_c, fill=(100, 210, 255, 200), width=3)

        draw_pill(ov, sx0 + 20, sy0 + 20, 'REC.2020 HDR10+  •  1600 NITS XDR', f_mono, (100, 210, 255), pad_x=16, pad_y=7, align='left')
        draw_pill(ov, sx1 - 310, sy0 + 20, 'GPU 4.8%  •  0 DROPPED', f_mono, (48, 209, 88), pad_x=16, pad_y=7, align='left')

        # Animated cinema scrub bar
        bar_y = vy1 - 66
        d.rounded_rectangle([vx0 + 36, bar_y, vx1 - 36, bar_y + 10], radius=5, fill=(255, 255, 255, 36))
        fill_x = int(vx0 + 36 + (vx1 - vx0 - 72) * (0.28 + 0.55 * t))
        d.rounded_rectangle([vx0 + 36, bar_y, fill_x, bar_y + 10], radius=5, fill=(56, 160, 255, 255))
        d.ellipse([fill_x - 10, bar_y - 5, fill_x + 10, bar_y + 15], fill=(255, 255, 255, 255))
        d.text((vx0 + 36, bar_y - 34), 'NeoTokyo_8K_Master_ProRes4444XQ.mov  •  Apple VideoToolbox Metal 3', font=f_mono, fill=(215, 222, 236, 255))

        # Right Interactive 10-Band Audio Mastering EQ Console
        ex0, ey0, ex1, ey1 = 1202, 314, W - pad, 886
        draw_glass_panel(ov, (ex0, ey0, ex1, ey1), radius=28, accent_rgb=(100, 210, 255), fill_alpha=215, border_alpha=110)
        d.text((ex0 + 28, ey0 + 26), '10-BAND MASTERING EQ', font=f_mono, fill=(100, 210, 255, 255))
        d.text((ex0 + 28, ey0 + 58), '32-Bit CoreAudio DSP  •  Dolby Atmos 7.1.4', font=f_sm, fill=(160, 168, 182, 255))

        freqs = ['32', '64', '125', '250', '500', '1k', '2k', '4k', '8k', '16k']
        base_h = [0.68, 0.78, 0.58, 0.45, 0.52, 0.64, 0.72, 0.80, 0.86, 0.74]
        bw = (ex1 - ex0 - 76) / 10
        eq_top, eq_bot = ey0 + 118, ey1 - 156
        eq_h = eq_bot - eq_top
        for i, fq in enumerate(freqs):
            bx = int(ex0 + 38 + i * bw)
            val = max(0.18, min(0.95, base_h[i] + 0.16 * math.sin(t * 7.5 + i * 0.75)))
            bar_top = int(eq_bot - eq_h * val)
            d.rounded_rectangle([bx + 8, eq_top, bx + int(bw) - 10, eq_bot], radius=8, fill=(255, 255, 255, 22))
            col = (56, 160, 255, 240) if i < 5 else (191, 90, 242, 240)
            d.rounded_rectangle([bx + 8, bar_top, bx + int(bw) - 10, eq_bot], radius=8, fill=col)
            d.rounded_rectangle([bx + 4, bar_top - 6, bx + int(bw) - 6, bar_top + 6], radius=4, fill=(255, 255, 255, 245))
            d.text((bx + 6, eq_bot + 14), fq, font=load_font(15, 650, mono=True), fill=(155, 162, 178, 255))

        # Bottom right badge / price card
        if show_price:
            draw_pill(ov, (ex0 + ex1) // 2, ey1 - 92, 'FROM $2.99/MO  •  $19.99/YR (7-DAY TRIAL)', f_mono, (48, 209, 88), pad_x=22, pad_y=12)
        else:
            draw_pill(ov, (ex0 + ex1) // 2, ey1 - 92, 'VISIONOS 3D SBS  •  AIRPLAY 2 DIRECT', f_mono, (191, 90, 242), pad_x=22, pad_y=12)

        # Bottom Telemetry Footer Strip
        specs = [('CODEC', 'ProRes 4444 XQ / AV1'), ('FRAME RATE', '8K 120 FPS METAL'), ('AUDIO', 'Dolby Atmos 7.1 + EQ'), ('LICENSE', 'Ed25519 Offline Verified')]
        sw = (W - pad * 2 - 48) // 4
        for idx, (k, v) in enumerate(specs):
            cx0 = pad + idx * (sw + 16)
            draw_glass_panel(ov, (cx0, 916, cx0 + sw, 1018), radius=18, accent_rgb=accent, fill_alpha=185, border_alpha=70)
            d.text((cx0 + 22, 932), k, font=load_font(15, 700, mono=True), fill=(134, 140, 156, 255))
            d.text((cx0 + 22, 960), v, font=load_font(22, 700), fill=(248, 249, 252, 255))
    else:
        # 9:16 Vertical Native Mobile Layout
        cx = W // 2
        ico = make_rounded_icon('icons/ravn-player-icon.png', 124, 0.24)
        ov.paste(ico, (cx - 62, 110), ico)
        draw_pill(ov, cx, 260, 'RAVN PLAYER PRO', f_eye, accent, pad_x=26, pad_y=10)
        draw_centered_text(d, cx, 336, '8K 120FPS Cinema.', f_h, (248, 249, 252, 255))
        draw_centered_text(d, cx, 418, 'Zero Compromises.', f_h, (124, 192, 255, 255))
        draw_centered_text(d, cx, 512, 'ProRes 4444 XQ  •  HDR10+  •  VisionOS 3D', f_sub, (168, 174, 188, 255))

        # Cinema HDR Scope Card
        vx0, vy0, vx1, vy1 = 64, 590, W - 64, 1080
        draw_glass_panel(ov, (vx0, vy0, vx1, vy1), radius=30, accent_rgb=accent, fill_alpha=215, border_alpha=125)
        sx0, sy0, sx1, sy1 = vx0 + 24, vy0 + 24, vx1 - 24, vy1 - 92
        d.rounded_rectangle([sx0, sy0, sx1, sy1], radius=20, fill=(5, 9, 20, 255), outline=(255, 255, 255, 36), width=1)
        pts_b, pts_p = [], []
        for i in range(41):
            frac = i / 40
            px = sx0 + 20 + frac * (sx1 - sx0 - 40)
            cy = (sy0 + sy1) * 0.54
            pts_b.append((px, cy + math.sin(frac * 6.5 + t * 5.2) * 62))
            pts_p.append((px, cy + math.cos(frac * 5.2 - t * 4.4) * 52))
        d.line(pts_p, fill=(191, 90, 242, 190), width=5)
        d.line(pts_b, fill=(56, 160, 255, 245), width=6)
        draw_pill(ov, sx0 + 20, sy0 + 20, 'REC.2020 HDR10+  •  1600 NITS', f_mono, (100, 210, 255), pad_x=18, pad_y=8, align='left')
        bar_y = vy1 - 44
        d.rounded_rectangle([vx0 + 34, bar_y, vx1 - 34, bar_y + 10], radius=5, fill=(255, 255, 255, 36))
        fx = int(vx0 + 34 + (vx1 - vx0 - 68) * (0.25 + 0.6 * t))
        d.rounded_rectangle([vx0 + 34, bar_y, fx, bar_y + 10], radius=5, fill=(56, 160, 255, 255))

        # 10-Band EQ Card
        ex0, ey0, ex1, ey1 = 64, 1116, W - 64, 1590
        draw_glass_panel(ov, (ex0, ey0, ex1, ey1), radius=30, accent_rgb=(100, 210, 255), fill_alpha=215, border_alpha=115)
        d.text((ex0 + 30, ey0 + 26), '10-BAND STUDIO MASTERING EQ  •  DOLBY ATMOS 7.1', font=f_mono, fill=(100, 210, 255, 255))
        freqs = ['32', '64', '125', '250', '500', '1k', '2k', '4k', '8k', '16k']
        base_h = [0.68, 0.78, 0.58, 0.45, 0.52, 0.64, 0.72, 0.80, 0.86, 0.74]
        bw = (ex1 - ex0 - 64) / 10
        eq_top, eq_bot = ey0 + 82, ey1 - 74
        for i, fq in enumerate(freqs):
            bx = int(ex0 + 32 + i * bw)
            val = max(0.18, min(0.95, base_h[i] + 0.16 * math.sin(t * 7.5 + i * 0.75)))
            bt = int(eq_bot - (eq_bot - eq_top) * val)
            d.rounded_rectangle([bx + 8, eq_top, bx + int(bw) - 10, eq_bot], radius=8, fill=(255, 255, 255, 22))
            col = (56, 160, 255, 240) if i < 5 else (191, 90, 242, 240)
            d.rounded_rectangle([bx + 8, bt, bx + int(bw) - 10, eq_bot], radius=8, fill=col)
            d.text((bx + 12, eq_bot + 16), fq, font=load_font(18, 700, mono=True), fill=(165, 172, 188, 255))

        # CTA Bottom Strip
        draw_pill(ov, cx, 1656, 'FROM $2.99/MO  •  $19.99/YR  •  7-DAY FREE TRIAL', load_font(24, 720, mono=True), (48, 209, 88), pad_x=28, pad_y=16)
        draw_centered_text(d, cx, 1748, 'ravn.purrfectpal.studio', load_font(28, 600, mono=True), (168, 174, 188, 255))

    return Image.alpha_composite(bg, ov).convert('RGB')


def scene_dm_turbo(W: int, H: int, t: float, show_price: bool = False):
    vert = H > W
    accent = (48, 209, 88)
    bg = make_studio_bg(W, H, accent, (56, 160, 255), (0.26, 0.28), (0.76, 0.68))
    ov = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)

    f_eye = load_font(21 if not vert else 23, 700, mono=True)
    f_h = load_font(66 if not vert else 62, 760)
    f_sub = load_font(27 if not vert else 28, 460)
    f_mono = load_font(19 if not vert else 21, 700, mono=True)

    speed_mbs = 542.0 + 26.0 * math.sin(t * 9.0) + 14.0 * t
    gbps = (speed_mbs * 8.0) / 1000.0
    pct = min(99.6, 18.0 + 78.0 * ease_out_cubic(t))

    if not vert:
        pad = 96
        ico = make_rounded_icon('icons/ravn-dm-icon.png', 74, 0.23)
        ov.paste(ico, (pad, 64), ico)
        draw_pill(ov, pad + 92, 74, 'RAVN DOWNLOAD MANAGER TURBO  •  48-STREAM CORE', f_eye, accent, pad_x=20, pad_y=9, align='left')
        d.text((pad, 158), 'Speed That Saturates Fiber.', font=f_h, fill=(248, 249, 252, 255))
        d.text((pad, 240), '48 Parallel Streams  •  Multi-NIC Channel Bonding  •  AirLink LAN  •  Whisper AI', font=f_sub, fill=(168, 174, 188, 255))

        # Main Accelerator Window
        wx0, wy0, wx1, wy1 = pad, 306, W - pad, 892
        draw_glass_panel(ov, (wx0, wy0, wx1, wy1), radius=28, accent_rgb=accent, fill_alpha=215, border_alpha=125)

        # Top telemetry row
        metrics = [
            ('BONDED THROUGHPUT', f'{speed_mbs:.1f} MB/s', (48, 209, 88)),
            ('AGGREGATE LINE RATE', f'{gbps:.2f} Gbps  •  48 Threads', (100, 210, 255)),
            ('ACTIVE PAYLOAD', f'Xcode_16.3.xip  •  {pct:.1f}%', (248, 249, 252)),
        ]
        mw = (wx1 - wx0 - 96) // 3
        for idx, (k, v, col) in enumerate(metrics):
            mx = wx0 + 32 + idx * (mw + 16)
            draw_glass_panel(ov, (mx, wy0 + 26, mx + mw, wy0 + 126), radius=18, accent_rgb=col, fill_alpha=170, border_alpha=85)
            d.text((mx + 22, wy0 + 42), k, font=load_font(15, 700, mono=True), fill=(140, 148, 165, 255))
            d.text((mx + 22, wy0 + 70), v, font=load_font(28, 760, mono=True), fill=(*col, 255))

        # Live Throughput Sparkline Chart
        gx0, gy0, gx1, gy1 = wx0 + 32, wy0 + 148, wx1 - 32, wy0 + 296
        d.rounded_rectangle([gx0, gy0, gx1, gy1], radius=18, fill=(5, 8, 13, 245), outline=(255, 255, 255, 28), width=1)
        pts = []
        for i in range(44):
            fr = i / 43
            px = gx0 + 18 + fr * (gx1 - gx0 - 36)
            val = 0.62 + 0.22 * math.sin(fr * 8.0 - t * 6.5) + 0.09 * math.cos(fr * 15.0 + t * 4.0)
            py = gy1 - 20 - (gy1 - gy0 - 44) * max(0.15, min(0.95, val))
            pts.append((px, py))
        poly = pts + [(gx1 - 18, gy1 - 8), (gx0 + 18, gy1 - 8)]
        d.polygon(poly, fill=(48, 209, 88, 42))
        d.line(pts, fill=(48, 209, 88, 245), width=4)
        d.text((gx0 + 20, gy0 + 14), 'REAL-TIME MULTI-NIC THROUGHPUT GRAPH  •  ZERO PACKET LOSS', font=load_font(15, 700, mono=True), fill=(48, 209, 88, 230))

        # 48-Stream Parallel Chunk Matrix (12x4)
        mx0, my0, mx1, my1 = wx0 + 32, wy0 + 318, wx1 - 32, wy0 + 454
        d.rounded_rectangle([mx0, my0, mx1, my1], radius=16, fill=(5, 8, 13, 245), outline=(255, 255, 255, 28), width=1)
        cols, rows = 12, 4
        cw = (mx1 - mx0 - 36 - (cols - 1) * 8) / cols
        ch = (my1 - my0 - 32 - (rows - 1) * 8) / rows
        for idx in range(48):
            r_i, c_i = divmod(idx, cols)
            bx = int(mx0 + 18 + c_i * (cw + 8))
            by = int(my0 + 16 + r_i * (ch + 8))
            col = (48, 209, 88, 235) if idx < 24 else ((56, 160, 255, 235) if idx < 40 else (191, 90, 242, 235))
            prog = min(1.0, max(0.12, 0.22 + 0.78 * t + 0.14 * math.sin(idx * 1.3 + t * 5.0)))
            d.rounded_rectangle([bx, by, int(bx + cw), int(by + ch)], radius=6, fill=(255, 255, 255, 18))
            d.rounded_rectangle([bx, by, int(bx + cw * prog), int(by + ch)], radius=6, fill=col)

        # Multi-NIC Bonding Cards
        nics = [
            ('2.5G FIBER ETHERNET', '285 MB/s  •  24 Streams  •  BONDED', (48, 209, 88)),
            ('WI-FI 7 (6 GHZ MLO)', '198 MB/s  •  16 Streams  •  BONDED', (56, 160, 255)),
            ('5G CELLULAR TETHER', '74 MB/s  •  8 Streams  •  BONDED', (191, 90, 242)),
        ]
        nw = (wx1 - wx0 - 96) // 3
        for idx, (title, sub, col) in enumerate(nics):
            nx = wx0 + 32 + idx * (nw + 16)
            draw_glass_panel(ov, (nx, wy0 + 474, nx + nw, wy1 - 24), radius=16, accent_rgb=col, fill_alpha=185, border_alpha=130)
            d.text((nx + 20, wy0 + 492), title, font=load_font(18, 740), fill=(255, 255, 255, 255))
            d.text((nx + 20, wy0 + 522), sub, font=load_font(16, 650, mono=True), fill=(*col, 255))

        # Bottom Callout
        footer_txt = 'FROM $4.99/MO  •  $39.99/YR  •  $79.99 LIFETIME (2 MACS)' if show_price else 'CHROME • FIREFOX • EDGE • BRAVE • SAFARI  •  AIRLINK ZERO-LOSS LAN'
        draw_pill(ov, W // 2, 932, footer_txt, load_font(22, 720, mono=True), accent, pad_x=30, pad_y=14)
    else:
        cx = W // 2
        ico = make_rounded_icon('icons/ravn-dm-icon.png', 124, 0.24)
        ov.paste(ico, (cx - 62, 110), ico)
        draw_pill(ov, cx, 260, 'RAVN DM TURBO', f_eye, accent, pad_x=26, pad_y=10)
        draw_centered_text(d, cx, 336, '48 Parallel Streams.', f_h, (248, 249, 252, 255))
        draw_centered_text(d, cx, 414, 'Saturate Fiber.', f_h, (48, 209, 88, 255))
        draw_centered_text(d, cx, 504, 'Multi-NIC Bonding  •  AirLink  •  Whisper AI', f_sub, (168, 174, 188, 255))

        # Speed Hero Stat Card
        draw_glass_panel(ov, (64, 578, W - 64, 792), radius=28, accent_rgb=accent, fill_alpha=215, border_alpha=135)
        draw_centered_text(d, cx, 606, 'AGGREGATE CHANNEL-BONDED SPEED', load_font(20, 700, mono=True), (150, 158, 174, 255))
        draw_centered_text(d, cx, 648, f'{speed_mbs:.1f} MB/s', load_font(78, 800, mono=True), (48, 209, 88, 255))
        draw_centered_text(d, cx, 738, f'{gbps:.2f} Gbps  •  48 Active Sockets  •  {pct:.1f}%', load_font(22, 650, mono=True), (100, 210, 255, 255))

        # 48-Stream Matrix (8x6)
        mx0, my0, mx1, my1 = 64, 824, W - 64, 1168
        draw_glass_panel(ov, (mx0, my0, mx1, my1), radius=26, accent_rgb=accent, fill_alpha=210, border_alpha=100)
        cols, rows = 8, 6
        cw = (mx1 - mx0 - 52 - (cols - 1) * 10) / cols
        ch = (my1 - my0 - 52 - (rows - 1) * 10) / rows
        for idx in range(48):
            r_i, c_i = divmod(idx, cols)
            bx = int(mx0 + 26 + c_i * (cw + 10))
            by = int(my0 + 26 + r_i * (ch + 10))
            col = (48, 209, 88, 240) if idx < 24 else ((56, 160, 255, 240) if idx < 40 else (191, 90, 242, 240))
            prog = min(1.0, max(0.14, 0.22 + 0.78 * t + 0.14 * math.sin(idx * 1.3 + t * 5.0)))
            d.rounded_rectangle([bx, by, int(bx + cw), int(by + ch)], radius=8, fill=(255, 255, 255, 20))
            d.rounded_rectangle([bx, by, int(bx + cw * prog), int(by + ch)], radius=8, fill=col)

        # 3 Bonded NICs stacked
        nics = [
            ('2.5G Fiber Ethernet', '285 MB/s  •  24 Streams', (48, 209, 88)),
            ('Wi-Fi 7 (6 GHz MLO)', '198 MB/s  •  16 Streams', (56, 160, 255)),
            ('5G Cellular Tether', '74 MB/s  •  8 Streams', (191, 90, 242)),
        ]
        for idx, (title, sub, col) in enumerate(nics):
            ny = 1204 + idx * 124
            draw_glass_panel(ov, (64, ny, W - 64, ny + 104), radius=22, accent_rgb=col, fill_alpha=200, border_alpha=125)
            d.text((98, ny + 22), title, font=load_font(28, 720), fill=(255, 255, 255, 255))
            d.text((98, ny + 60), sub, font=load_font(21, 680, mono=True), fill=(*col, 255))
            draw_pill(ov, W - 246, ny + 28, 'BONDED', load_font(19, 750, mono=True), col, pad_x=22, pad_y=10, align='left')

        draw_pill(ov, cx, 1630, 'FROM $4.99/MO  •  $39.99/YR  •  $79.99 LIFETIME', load_font(23, 720, mono=True), accent, pad_x=26, pad_y=15)
        draw_centered_text(d, cx, 1730, 'ravn.purrfectpal.studio', load_font(28, 600, mono=True), (168, 174, 188, 255))

    return Image.alpha_composite(bg, ov).convert('RGB')


CONSOLES = [
    ('PS5 PRO', '4K HDR10  •  MetalFX  •  DualSense Haptics', 'demos/console-ps5-pro.jpg', (56, 160, 255)),
    ('XBOX SERIES X', '1440p 120Hz VRR  •  Console + xCloud', 'demos/console-xbox-series-x.jpg', (48, 209, 88)),
    ('MOONLIGHT PC', 'RTX 4090 AV1 10-Bit  •  4K 120Hz  •  1.4ms', 'demos/console-moonlight-pc.jpg', (100, 210, 255)),
    ('CLOUD HUB', 'GeForce NOW  •  Xbox Cloud  •  Luna', 'demos/console-cloud-hub.jpg', (191, 90, 242)),
]


def scene_remote_play(W: int, H: int, t: float, console_idx: int = -1, show_price: bool = False):
    vert = H > W
    if console_idx < 0:
        slot = min(3, int(t * 4.0))
        local_t = (t * 4.0) - slot
    else:
        slot = console_idx % 4
        local_t = t

    cname, cspec, cpath, accent = CONSOLES[slot]
    raw_console = load_rgba(cpath).convert('RGB')

    # Smooth Ken Burns studio zoom on photorealistic console hardware photograph
    zoom = 1.03 + 0.06 * ease_in_out(local_t)
    if not vert:
        bg = fit_cover_zoom(raw_console, W, H, zoom=zoom, pan_x=0.5, pan_y=0.48).convert('RGBA')
    else:
        # On 9:16 vertical mobile, stage the full console cleanly in the center band with feathered studio floor
        bg = make_studio_bg(W, H, accent, (30, 35, 55), (0.5, 0.48), (0.5, 0.85))
        band_w, band_h = W, 860
        staged = fit_cover_zoom(raw_console, band_w, band_h, zoom=zoom, pan_x=0.5, pan_y=0.5).convert('RGBA')
        # Soft vertical alpha feather on top & bottom edges for seamless obsidian merge
        alpha_arr = np.full((band_h, band_w), 255, dtype=np.uint8)
        f_top, f_bot = 110, 120
        alpha_arr[:f_top, :] = np.linspace(0, 255, f_top, dtype=np.uint8)[:, None]
        alpha_arr[band_h - f_bot:, :] = np.linspace(255, 0, f_bot, dtype=np.uint8)[:, None]
        staged.putalpha(Image.fromarray(alpha_arr, 'L'))
        bg.paste(staged, (0, 505), staged)

    # Cinematic studio vignette so typography pops effortlessly
    ov = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)
    if not vert:
        top_h = int(H * 0.34)
        bot_h = int(H * 0.34)
        for y in range(top_h):
            a = int(225 * math.pow(1.0 - y / top_h, 1.35))
            d.line([(0, y), (W, y)], fill=(4, 5, 9, a))
        for y in range(H - bot_h, H):
            frac = (y - (H - bot_h)) / bot_h
            a = int(242 * math.pow(frac, 1.25))
            d.line([(0, y), (W, y)], fill=(4, 5, 9, a))

    f_eye = load_font(21 if not vert else 23, 700, mono=True)
    f_h = load_font(68 if not vert else 62, 760)
    f_sub = load_font(28 if not vert else 28, 480)
    f_mono = load_font(20 if not vert else 22, 720, mono=True)

    if not vert:
        pad = 92
        ico = make_rounded_icon('icons/ravn-remote-play-icon.png', 74, 0.23)
        ov.paste(ico, (pad, 56), ico)
        draw_pill(ov, pad + 92, 66, f'RAVN REMOTE PLAY  •  {cname}', f_eye, accent, pad_x=20, pad_y=9, align='left')
        d.text((pad, 148), 'Every Console. Every Apple Screen.', font=f_h, fill=(248, 249, 252, 255))
        d.text((pad, 230), cspec, font=f_sub, fill=(195, 205, 224, 255))

        # Top-right Apple Devices pill (flush right)
        draw_pill(ov, W - pad, 66, 'IPHONE • IPAD • MAC • APPLE TV • VISION PRO', load_font(17, 700, mono=True), (191, 90, 242), pad_x=18, pad_y=10, align='right')

        # Bottom Liquid-Glass Console + Pro+ 5G Relay Command Dock
        dx0, dy0, dx1, dy1 = pad, H - 238, W - pad, H - 64
        draw_glass_panel(ov, (dx0, dy0, dx1, dy1), radius=26, accent_rgb=accent, fill_alpha=215, border_alpha=135)

        # Left specs
        d.text((dx0 + 34, dy0 + 26), 'PRO+ ZERO-CONFIG 5G GLOBAL RELAY  •  NO PORT FORWARDING', font=load_font(17, 720, mono=True), fill=(126, 226, 255, 255))
        d.text((dx0 + 34, dy0 + 58), '143 Animated Skins  •  18 Pro Layouts  •  Go Live RTMP  •  60s Replay', font=load_font(26, 680), fill=(248, 249, 252, 255))

        # 5 Edge Relay Node Pills
        nodes = ['IAD  US East', 'PDX  US West', 'FRA  Europe', 'SYD  Sydney', 'NRT  Tokyo']
        nx = dx0 + 34
        for idx, nd in enumerate(nodes):
            active_n = (idx == slot)
            col = (48, 209, 88) if active_n else (100, 210, 255)
            pw, _ = draw_pill(ov, nx, dy0 + 108, nd, load_font(16, 700, mono=True), col, pad_x=16, pad_y=8, align='left')
            nx += pw + 12

        # Right Pricing / CTA pill (flush right inside dock)
        right_label = '$14.99/YR • $34.99 LIFE • PRO+ 5G $29.99/YR' if show_price else '4K HDR10 METALFX  •  1.8 MS DECODE'
        draw_pill(ov, dx1 - 34, dy0 + 104, right_label, load_font(17, 750, mono=True), (48, 209, 88) if show_price else accent, pad_x=18, pad_y=10, align='right')
    else:
        cx = W // 2
        ico = make_rounded_icon('icons/ravn-remote-play-icon.png', 118, 0.24)
        ov.paste(ico, (cx - 59, 92), ico)
        draw_pill(ov, cx, 232, f'RAVN REMOTE PLAY  •  {cname}', f_eye, accent, pad_x=24, pad_y=10)
        draw_centered_text(d, cx, 304, 'Every Console.', f_h, (248, 249, 252, 255))
        draw_centered_text(d, cx, 380, 'Every Apple Screen.', f_h, (min(255, accent[0] + 60), min(255, accent[1] + 60), min(255, accent[2] + 60), 255))
        draw_centered_text(d, cx, 466, cspec, f_sub, (205, 214, 230, 255))

        # Bottom Liquid-Glass Command Card
        dx0, dy0, dx1, dy1 = 56, H - 510, W - 56, H - 150
        draw_glass_panel(ov, (dx0, dy0, dx1, dy1), radius=30, accent_rgb=accent, fill_alpha=215, border_alpha=145)
        draw_centered_text(d, cx, dy0 + 30, '143 ANIMATED SKINS  •  18 PRO LAYOUTS', load_font(22, 740, mono=True), (216, 150, 255, 255))
        draw_centered_text(d, cx, dy0 + 74, 'iPhone • iPad • Mac • Apple TV • Vision Pro', load_font(28, 650), (248, 249, 252, 255))
        draw_centered_text(d, cx, dy0 + 128, 'Pro+ Zero-Config 5G Global Relay (IAD • PDX • FRA • SYD • NRT)', load_font(20, 650, mono=True), (126, 226, 255, 255))
        draw_pill(ov, cx, dy0 + 184, 'FROM $2.99/MO  •  $14.99/YR  •  $34.99 LIFETIME', load_font(22, 740, mono=True), (48, 209, 88), pad_x=24, pad_y=14)
        draw_pill(ov, cx, dy0 + 266, 'PRO+ 5G RELAY: $4.99/MO OR $29.99/YR', load_font(21, 720, mono=True), (100, 210, 255), pad_x=24, pad_y=12)
        draw_centered_text(d, cx, H - 96, 'ravn.purrfectpal.studio', load_font(28, 600, mono=True), (175, 182, 198, 255))

    return Image.alpha_composite(bg, ov).convert('RGB')


def scene_cta_outro(W: int, H: int, t: float, product_name: str, price_line: str, sub_line: str, accent=(56, 160, 255), icon_path='logo.png'):
    vert = H > W
    bg = make_studio_bg(W, H, accent, (48, 209, 88), (0.5, 0.35), (0.5, 0.78))
    ov = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)

    ent = ease_out_expo(min(1.0, t * 2.4))
    cx = W // 2
    y_off = int((1.0 - ent) * 32)

    if icon_path == 'logo.png':
        # Show all 3 standalone product icons side-by-side!
        ico_sz = 128 if not vert else 148
        gap = 44 if not vert else 36
        icons = ['icons/ravn-player-icon.png', 'icons/ravn-dm-icon.png', 'icons/ravn-remote-play-icon.png']
        total_w = ico_sz * 3 + gap * 2
        sx = cx - total_w // 2
        iy = (176 if not vert else 320) + y_off
        for i, p in enumerate(icons):
            im = make_rounded_icon(p, ico_sz, 0.24)
            ov.paste(im, (sx + i * (ico_sz + gap), iy), im)
        next_y = iy + ico_sz + 48
    else:
        ico_sz = 152 if not vert else 184
        iy = (160 if not vert else 310) + y_off
        im = make_rounded_icon(icon_path, ico_sz, 0.24)
        ov.paste(im, (cx - ico_sz // 2, iy), im)
        next_y = iy + ico_sz + 48

    draw_centered_text(d, cx, next_y, product_name, load_font(84 if not vert else 74, 780), (248, 249, 252, 255))
    draw_centered_text(d, cx, next_y + (104 if not vert else 96), sub_line, load_font(32 if not vert else 31, 480), (174, 180, 196, 255))

    # Price highlight pill (adaptive size for long multi-product lines on 9:16 vertical)
    p_size = 26 if not vert else (18 if len(price_line) > 48 else 22)
    draw_pill(ov, cx, next_y + (176 if not vert else 178), price_line, load_font(p_size, 740, mono=True), (48, 209, 88), pad_x=26 if not vert else 22, pad_y=15)

    # Glowing Apple-Blue CTA Button
    btn_w = 560 if not vert else 680
    btn_h = 78 if not vert else 88
    by = next_y + (278 if not vert else 296)
    d.rounded_rectangle(
        [cx - btn_w // 2, by, cx + btn_w // 2, by + btn_h],
        radius=btn_h // 2,
        fill=(0, 113, 227, 255),
        outline=(135, 200, 255, 230),
        width=2,
    )
    draw_centered_text(d, cx, by + (20 if not vert else 24), 'START 7-DAY FREE TRIAL', load_font(30 if not vert else 32, 760), (255, 255, 255, 255))

    draw_centered_text(d, cx, by + btn_h + 36, 'ravn.purrfectpal.studio  •  Purrfect Pal Studio', load_font(25 if not vert else 27, 600, mono=True), (168, 174, 188, 255))
    draw_centered_text(d, cx, by + btn_h + 76, 'Ed25519 Offline Verified  •  Instant Seat Transfer', load_font(20 if not vert else 22, 500), (126, 132, 148, 255))

    return Image.alpha_composite(bg, ov).convert('RGB')


# ─────────────────────────────────────────────────────────────────────────────
# 4. PIPED FFMPEG RENDERER WITH SMOOTH CROSSFADE DISSOLVES
# ─────────────────────────────────────────────────────────────────────────────
def render_ad_video(output_mp4: str, W: int, H: int, segments, audio_mode: str):
    """
    segments: list of (duration_sec, render_fn) where render_fn(W, H, t_0_to_1) -> RGB PIL.Image
    Applies crisp 0.35s cross-dissolves between adjacent scenes directly while streaming to FFmpeg!
    """
    xfade_frames = 10  # 0.33s dissolve
    seg_frames = [int(round(dur * FPS)) for dur, _ in segments]
    total_frames = sum(seg_frames)
    total_sec = total_frames / FPS

    transitions = []
    acc = 0.0
    for dur, _ in segments[:-1]:
        acc += dur
        transitions.append(acc)

    with tempfile.TemporaryDirectory(prefix='ravn_ad_') as tmpdir:
        wav_path = os.path.join(tmpdir, 'audio.wav')
        synthesize_soundtrack(total_sec, wav_path, mode=audio_mode, transitions=transitions)

        cmd = [
            'ffmpeg', '-y', '-loglevel', 'error',
            '-f', 'rawvideo', '-vcodec', 'rawvideo',
            '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS),
            '-i', '-',
            '-i', wav_path,
            '-c:v', 'libx264', '-preset', 'medium', '-crf', '19',
            '-pix_fmt', 'yuv420p',
            '-c:a', 'aac', '-b:a', '224k',
            '-shortest', '-movflags', '+faststart',
            output_mp4,
        ]
        proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)

        try:
            for s_idx, (n_f, (_, fn)) in enumerate(zip(seg_frames, segments)):
                next_fn = segments[s_idx + 1][1] if s_idx + 1 < len(segments) else None
                for f in range(n_f):
                    t_local = f / max(1, n_f - 1)
                    img = fn(W, H, t_local)

                    # Fade in very first 10 frames from pure black
                    if s_idx == 0 and f < 10:
                        alpha = f / 10.0
                        img = ImageEnhance.Brightness(img).enhance(alpha)

                    # Cross-dissolve into next scene over final xfade_frames
                    if next_fn is not None and f >= n_f - xfade_frames:
                        blend = (f - (n_f - xfade_frames)) / xfade_frames
                        img_next = next_fn(W, H, 0.0)
                        img = Image.blend(img, img_next, ease_in_out(blend))

                    # Fade out final 14 frames to obsidian
                    if s_idx == len(segments) - 1 and f >= n_f - 14:
                        alpha = max(0.0, (n_f - 1 - f) / 14.0)
                        img = ImageEnhance.Brightness(img).enhance(alpha)

                    proc.stdin.write(img.tobytes())
        finally:
            if proc.stdin:
                proc.stdin.close()
            ret = proc.wait()
            if ret != 0:
                raise RuntimeError(f'FFmpeg failed ({ret}) for {output_mp4}')

    mb = os.path.getsize(output_mp4) / (1024 * 1024)
    print(f'  [OK] {os.path.relpath(output_mp4, REPO_ROOT)} ({W}x{H}, {total_sec:.1f}s, {mb:.2f} MB)')


# ─────────────────────────────────────────────────────────────────────────────
# 5. AD CAMPAIGN DEFINITIONS (ALL 3 PRODUCTS + MASTER FLAGSHIP)
# ─────────────────────────────────────────────────────────────────────────────
def build_all_ads():
    print('=== RAVN COMMERCIAL AD STUDIO (16:9 + 9:16) ===')

    # 1. All-Products Master Flagship (22.0s — also becomes hero ravn-promo.mp4!)
    flagship_segments = [
        (3.5, lambda W, H, t: scene_brand_intro(
            W, H, t,
            headline='RAVN',
            eyebrow='PURRFECT PAL STUDIO  •  APPLE SILICON NATIVE',
            subtitle='Pro 8K Cinema, 48-Stream Fiber Acceleration & 4K Console Remote Play',
            accent=(56, 160, 255),
            icon_path='logo.png',
        )),
        (5.0, lambda W, H, t: scene_player_pro(W, H, t, show_price=False)),
        (5.0, lambda W, H, t: scene_dm_turbo(W, H, t, show_price=False)),
        (5.0, lambda W, H, t: scene_remote_play(W, H, t, console_idx=-1, show_price=False)),
        (3.5, lambda W, H, t: scene_cta_outro(
            W, H, t,
            product_name='Choose Your RAVN App',
            price_line='PLAYER PRO $19.99/YR  •  DM TURBO $39.99/YR  •  REMOTE PLAY $14.99/YR',
            sub_line='Standalone Commercial Licensing  •  Instant 7-Day Free Trial',
            accent=(56, 160, 255),
            icon_path='logo.png',
        )),
    ]

    # 2. RAVN Player Pro Commercial Ad (15.0s)
    player_segments = [
        (3.0, lambda W, H, t: scene_brand_intro(
            W, H, t,
            headline='RAVN Player Pro',
            eyebrow='8K 120FPS PRO CINEMA FOR APPLE SILICON',
            subtitle='ProRes 4444 XQ  •  Rec.2020 HDR10+  •  Dolby Atmos 7.1',
            accent=(56, 160, 255),
            icon_path='icons/ravn-player-icon.png',
        )),
        (8.5, lambda W, H, t: scene_player_pro(W, H, t, show_price=True)),
        (3.5, lambda W, H, t: scene_cta_outro(
            W, H, t,
            product_name='RAVN Player Pro',
            price_line='$2.99/MO  •  $19.99/YR (SAVE 44%)  •  7-DAY FREE TRIAL',
            sub_line='8K HDR10+  •  10-Band Mastering EQ  •  VisionOS 3D SBS',
            accent=(56, 160, 255),
            icon_path='icons/ravn-player-icon.png',
        )),
    ]

    # 3. RAVN Download Manager Turbo Commercial Ad (15.0s)
    dm_segments = [
        (3.0, lambda W, H, t: scene_brand_intro(
            W, H, t,
            headline='RAVN DM Turbo',
            eyebrow='48-STREAM GIGABIT ACCELERATOR FOR MACOS',
            subtitle='Multi-NIC Channel Bonding  •  AirLink LAN  •  Whisper AI',
            accent=(48, 209, 88),
            icon_path='icons/ravn-dm-icon.png',
        )),
        (8.5, lambda W, H, t: scene_dm_turbo(W, H, t, show_price=True)),
        (3.5, lambda W, H, t: scene_cta_outro(
            W, H, t,
            product_name='RAVN DM Turbo',
            price_line='$4.99/MO  •  $39.99/YR  •  $79.99 LIFETIME (2 MACS)',
            sub_line='48 Parallel Streams  •  Fiber + Wi-Fi 7 + 5G Bonding',
            accent=(48, 209, 88),
            icon_path='icons/ravn-dm-icon.png',
        )),
    ]

    # 4. RAVN Remote Play + Pro+ 5G Global Relay Commercial Ad (16.5s)
    remote_segments = [
        (2.5, lambda W, H, t: scene_brand_intro(
            W, H, t,
            headline='RAVN Remote Play',
            eyebrow='4K HDR10 METALFX  •  PRO+ 5G GLOBAL RELAY',
            subtitle='Stream PS5 Pro, Xbox Series X, PC & Cloud to Any Apple Device',
            accent=(191, 90, 242),
            icon_path='icons/ravn-remote-play-icon.png',
        )),
        (2.7, lambda W, H, t: scene_remote_play(W, H, t, console_idx=0, show_price=False)),
        (2.6, lambda W, H, t: scene_remote_play(W, H, t, console_idx=1, show_price=False)),
        (2.6, lambda W, H, t: scene_remote_play(W, H, t, console_idx=2, show_price=False)),
        (2.6, lambda W, H, t: scene_remote_play(W, H, t, console_idx=3, show_price=True)),
        (3.5, lambda W, H, t: scene_cta_outro(
            W, H, t,
            product_name='RAVN Remote Play',
            price_line='$14.99/YR (SAVE 58%)  •  $34.99 LIFETIME  •  PRO+ 5G $29.99/YR',
            sub_line='143 Animated Skins  •  Zero-Config 5G Relay (IAD • PDX • FRA • SYD • NRT)',
            accent=(191, 90, 242),
            icon_path='icons/ravn-remote-play-icon.png',
        )),
    ]

    jobs = [
        ('ravn-all-products-ad', flagship_segments, 'flagship'),
        ('ravn-player-pro-ad', player_segments, 'player'),
        ('ravn-dm-turbo-ad', dm_segments, 'dm'),
        ('ravn-remote-play-ad', remote_segments, 'remote'),
    ]

    targets = sys.argv[1:] if len(sys.argv) > 1 else [j[0] for j in jobs]

    for slug, segs, audio_mode in jobs:
        if slug not in targets:
            continue
        out_16x9 = os.path.join(ADS_DIR, f'{slug}-16x9.mp4')
        out_9x16 = os.path.join(ADS_DIR, f'{slug}-9x16.mp4')
        print(f'\n▶ Rendering {slug} (16:9 Landscape + 9:16 Vertical Social)...')
        render_ad_video(out_16x9, 1920, 1080, segs, audio_mode)
        render_ad_video(out_9x16, 1080, 1920, segs, audio_mode)
        if slug == 'ravn-all-products-ad':
            shutil.copy2(out_16x9, HERO_OUTPUT)
            print(f'  [OK] Updated Hero Website Video -> {os.path.relpath(HERO_OUTPUT, REPO_ROOT)}')

    print('\n=== ALL RAVN AD VIDEOS GENERATED SUCCESSFULLY ===')


if __name__ == '__main__':
    build_all_ads()
