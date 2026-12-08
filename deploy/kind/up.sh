#!/usr/bin/env bash
# The whole site on a local Kubernetes cluster:  deploy/kind/up.sh   then open http://localhost:8081
# Needs Docker, kind, kubectl and helm. Safe to run again: every step updates what is already there. Images keep
# the tag "local", so pods pick up a rebuilt image only after: kubectl rollout restart deployment/<zone> -n mfe-<zone>
# deploy/kind/down.sh deletes the cluster.
set -euo pipefail
cd "$(dirname "$0")/../.."

CLUSTER=mfe-lite
ENVOY_GATEWAY_VERSION=v1.10.0   # Gateway API CRDs and the Envoy Gateway controller
METRICS_SERVER_VERSION=3.14.0   # CPU metrics for the autoscalers

if ! kind get clusters | grep -qx "$CLUSTER"; then
  kind create cluster --config deploy/kind/cluster.yaml
fi
kubectl config use-context "kind-$CLUSTER" >/dev/null

echo "== platform: Envoy Gateway, metrics-server"
helm upgrade --install eg oci://docker.io/envoyproxy/gateway-helm --version "$ENVOY_GATEWAY_VERSION" \
  --namespace envoy-gateway-system --create-namespace --wait
# kind's kubelets serve self-signed certificates; a real cluster does not need this flag.
helm upgrade --install metrics-server metrics-server --repo https://kubernetes-sigs.github.io/metrics-server/ \
  --version "$METRICS_SERVER_VERSION" --namespace kube-system --set 'args={--kubelet-insecure-tls}' --wait

echo "== images: build with Compose, copy into the cluster's nodes"
docker compose build shell blog
for zone in shell blog; do
  kind load docker-image "mfe-lite-k8s/$zone:local" --name "$CLUSTER"
done

echo "== namespaces, the Gateway, the routes generated from routes.json"
kubectl apply -f deploy/platform/namespaces.yaml
kubectl apply -f deploy/platform/gateway.yaml -f deploy/envs/kind/envoy-proxy.yaml
kubectl apply -f deploy/platform/routes.yaml

echo "== zones: one Helm release each, same chart"
for zone in blog shell; do
  helm upgrade --install "$zone" deploy/charts/mfe-app --namespace "mfe-$zone" \
    --values "deploy/envs/kind/$zone.yaml" --wait
done

kubectl wait --namespace mfe-gateway --for=condition=Programmed gateway/mfe-lite --timeout=120s
kubectl wait --namespace envoy-gateway-system --for=condition=Available deployment \
  --selector gateway.envoyproxy.io/owning-gateway-name=mfe-lite --timeout=120s
echo "ready: http://localhost:8081"
