# Ravn Player Server 🎬⚡

**Universal Video & Audio Streaming Engine with On-the-Fly HLS Transcoding, Redis Caching, WebSocket Multi-Device Sync, and FairPlay/AES-128 DRM.**

Engineered specifically as the companion media backend for **Ravn Player** on macOS, iOS, iPadOS, and Apple Vision Pro.

---

## 🚀 Key Architectural Capabilities

- **⚡ Universal Hardware-Accelerated Transcoding**: Real-time HLS conversion with FFmpeg, dynamically optimizing bitrates, resolution ladder (4K, 1080p, 720p, 480p), and codecs (HEVC, AV1, H.264, VP9, ProRes).
- **🥽 3D Spatial & VR Streaming**: Native support for stereoscopic SBS (Half/Full), Over-Under, VR 180°, VR 360°, and Apple Vision Pro MV-HEVC Spatial video streams.
- **🔄 WebSocket Multi-Device Sync Engine**: Real-time room sync for synchronized family/friend watch parties, remote control playback, volume, scrub jog wheel, and Apple AirPlay handoff.
- **🏎️ Redis 7 In-Memory Acceleration**: High-speed track metadata caching, playback token verification, and active stream rate throttling.
- **🛡️ Multi-DRM & Content Protection**: Apple FairPlay Streaming (FPS) ASK support, AES-128 encrypted HLS transport, and cryptographically signed JWT sessions.
- **📂 Automatic Media Library Scanner**: Recursively indexes directories, extracts video/audio/subtitle tracks, duration, bitrate, and automatically generates high-resolution scrubber thumbnails.

---

## 🐳 Quick Start with Docker

### Option 1: Standalone Docker Compose (Recommended for Self-Hosters)

```bash
cd ravn-player-server
docker compose up -d --build
```

Access the streaming API at `http://localhost:4000/api/v1/health`.

### Option 2: Integrated Production Stack

The server is integrated directly into the root repository `docker-compose.yml`:

```bash
docker compose up -d ravn-player-server ravn-redis
```

---

## 📡 API Endpoints Summary

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/health` | Healthcheck and active streaming status |
| `POST` | `/api/v1/auth/login` | Authenticate user and issue JWT |
| `GET` | `/api/v1/libraries` | List indexed media libraries |
| `GET` | `/api/v1/media` | Browse all video & audio items |
| `GET` | `/api/v1/stream/:id/master.m3u8` | Dynamic multi-bitrate HLS playlist |
| `GET` | `/api/v1/stream/:id/direct` | Zero-copy direct media stream |
| `POST` | `/api/v1/sync/room/create` | Create a WebSocket Watch Party room |
| `GET` | `/api/v1/drm/certificate` | FairPlay streaming application certificate |

---

## ☸️ Kubernetes (K8s) Deployment

Production Kubernetes manifests are available in `k8s/`:

```bash
kubectl apply -f k8s/namespace.yaml
kubectl apply -f k8s/configmap.yaml
kubectl apply -f k8s/secrets.yaml
kubectl apply -f k8s/pvc.yaml
kubectl apply -f k8s/redis-deployment.yaml
kubectl apply -f k8s/ravn-player-server-deployment.yaml
kubectl apply -f k8s/ingress.yaml
```

