#!/usr/bin/env bash
# Build, push and roll out Grille-O-Matic to https://grille.oglimmer.com/ (Helm chart: helm/grille-o-matic).
#   ./oglimmer.sh build   build the game and the arm64 image, push it, restart the deployment
#   ./oglimmer.sh helm    helm upgrade --install the chart (first install and after chart changes)
set -euo pipefail
cd "$(dirname "$0")"

IMAGE="registry.oglimmer.com/grille-o-matic"
RELEASE="grille-o-matic"
NAMESPACE="${NAMESPACE:-default}"
# Own docker-container builder, not Kiri's kiri-build: its docker.io mirror can give amd64 base
# images, and the cluster is all arm64 Raspberry Pis.
BUILDER="grille-o-matic-builder"

ctx() { kubectl config current-context; }

case "${1:-}" in
  build)
    npm run build
    docker buildx inspect "$BUILDER" >/dev/null 2>&1 || docker buildx create --name "$BUILDER" --driver docker-container
    docker buildx build --pull --builder "$BUILDER" --platform linux/arm64 \
      -t "$IMAGE:latest" -t "$IMAGE:$(git rev-parse --short HEAD)" --push .
    if kubectl get deployment "$RELEASE" -n "$NAMESPACE" >/dev/null 2>&1; then
      echo "Restarting $RELEASE in $(ctx)/$NAMESPACE"
      kubectl rollout restart "deployment/$RELEASE" -n "$NAMESPACE"
      kubectl rollout status "deployment/$RELEASE" -n "$NAMESPACE" --timeout=300s
    else
      echo "No deployment yet: run ./oglimmer.sh helm"
    fi
    ;;
  helm)
    echo "helm upgrade --install $RELEASE in $(ctx)/$NAMESPACE"
    helm upgrade --install "$RELEASE" helm/grille-o-matic -n "$NAMESPACE" --wait --timeout 5m
    echo "Done: https://grille.oglimmer.com/"
    ;;
  *) sed -n '2,4p' "$0"; exit 1 ;;
esac
