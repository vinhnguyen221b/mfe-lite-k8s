#!/usr/bin/env bash
# The whole site on a local Kubernetes cluster, deployed by Argo CD from this repository's main branch:
#   deploy/kind/up.sh   then open http://localhost:8081
# Needs Docker, kind, kubectl and helm. Safe to run again: every step updates what is already there.
# This script installs what the cluster needs before anything can be deployed (the gateway controller, metrics,
# Argo CD) and hands over: from then on Argo CD applies deploy/platform and one Helm release per zone, using the
# images CI built and named in deploy/envs/kind. deploy/kind/down.sh deletes the cluster.
set -euo pipefail
cd "$(dirname "$0")/../.."

CLUSTER=mfe-lite
ENVOY_GATEWAY_VERSION=v1.10.0   # Gateway API CRDs and the Envoy Gateway controller
METRICS_SERVER_VERSION=3.14.0   # CPU metrics for the autoscalers
ARGO_CD_CHART_VERSION=10.20.6   # Argo CD 3.6

if ! grep -qx "$CLUSTER" <<< "$(kind get clusters 2>/dev/null)"; then
  kind create cluster --config deploy/kind/cluster.yaml
fi
kubectl config use-context "kind-$CLUSTER" >/dev/null

echo "== cluster add-ons: Envoy Gateway, metrics-server, Argo CD"
helm upgrade --install eg oci://docker.io/envoyproxy/gateway-helm --version "$ENVOY_GATEWAY_VERSION" \
  --namespace envoy-gateway-system --create-namespace --wait
# kind's kubelets serve self-signed certificates; a real cluster does not need this flag.
helm upgrade --install metrics-server metrics-server --repo https://kubernetes-sigs.github.io/metrics-server/ \
  --version "$METRICS_SERVER_VERSION" --namespace kube-system --set 'args={--kubelet-insecure-tls}' --wait
helm upgrade --install argocd argo-cd --repo https://argoproj.github.io/argo-helm \
  --version "$ARGO_CD_CHART_VERSION" --namespace argocd --create-namespace \
  --values deploy/kind/argocd-values.yaml --wait

echo "== hand over to Argo CD: the root app creates the platform app, then the zones, then the routes"
kubectl apply -f deploy/argocd/root.yaml
for app in platform blog shell routes; do
  until kubectl get application "$app" --namespace argocd >/dev/null 2>&1; do sleep 2; done
  kubectl wait application "$app" --namespace argocd --timeout=300s \
    --for=jsonpath='{.status.health.status}'=Healthy
  # A multi-source app (platform) reports .revisions, the others .revision.
  status='{.status.sync.status}, {.status.health.status}, revision {.status.sync.revision}{.status.sync.revisions[0]}'
  echo "$app: $(kubectl get application "$app" --namespace argocd -o jsonpath="$status")"
done

kubectl wait --namespace mfe-gateway --for=condition=Programmed gateway/mfe-lite --timeout=120s
kubectl wait --namespace envoy-gateway-system --for=condition=Available deployment \
  --selector gateway.envoyproxy.io/owning-gateway-name=mfe-lite --timeout=120s
echo "ready: http://localhost:8081"
echo "Argo CD UI: kubectl port-forward --namespace argocd service/argocd-server 8082:80, then http://localhost:8082"
echo "  user admin, password: kubectl get secret argocd-initial-admin-secret --namespace argocd \\"
echo "    -o jsonpath='{.data.password}' | base64 --decode"
