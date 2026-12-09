#!/usr/bin/env bash
set -euo pipefail

: "${AWS_REGION:?AWS_REGION is required}"
: "${REGISTRY:?REGISTRY is required}"
: "${ECR_BACKEND:?ECR_BACKEND is required}"
: "${ECR_FRONTEND:?ECR_FRONTEND is required}"
: "${IMAGE_TAG:?IMAGE_TAG is required}"

kubectl create secret docker-registry ecr-registry \
  --docker-server="$REGISTRY" \
  --docker-username=AWS \
  --docker-password="$(aws ecr get-login-password --region "$AWS_REGION")" \
  --namespace taskapp --dry-run=client -o yaml | kubectl apply -f -

kubectl set image deployment/backend backend="$REGISTRY/$ECR_BACKEND:$IMAGE_TAG" -n taskapp
kubectl set image deployment/frontend frontend="$REGISTRY/$ECR_FRONTEND:$IMAGE_TAG" -n taskapp
kubectl rollout status deployment/backend -n taskapp --timeout=180s
kubectl rollout status deployment/frontend -n taskapp --timeout=180s
kubectl get pods -n taskapp
