# Ravn Suite Kubernetes Deployment Guide ☸️

This directory contains full production-grade Kubernetes manifests for deploying the entire **RAVN Multi-Product Ecosystem**:
- **Ravn Multi-Product Web Portal & Licensing Engine** (`ravn-app`)
- **Ravn Player Streaming Server** (`ravn-player-server` with FFmpeg transcoding)
- **Redis 7 In-Memory Acceleration & Pub/Sub** (`ravn-redis`)
- **Ingress with TLS & WebSocket support** (`ingress.yaml`)

---

## 🚀 One-Command Deployment

```bash
# 1. Create Namespace
kubectl apply -f k8s/namespace.yaml

# 2. Apply Storage, Configs & Secrets
kubectl apply -f k8s/configmap-secrets.yaml
kubectl apply -f k8s/pvc.yaml

# 3. Deploy Redis Cluster / Service
kubectl apply -f k8s/redis-deployment.yaml

# 4. Deploy Player Streaming Server & Web Portal
kubectl apply -f k8s/ravn-player-server-deployment.yaml
kubectl apply -f k8s/ravn-app-deployment.yaml

# 5. Apply Ingress Routing with SSL
kubectl apply -f k8s/ingress.yaml
```

---

## 🔍 Verification & Healthchecks

```bash
# Check all running pods
kubectl get pods -n ravn-system -o wide

# Check services & endpoints
kubectl get svc -n ravn-system

# Stream Player Server transcode logs
kubectl logs -n ravn-system -l app=ravn-player-server -f
```

