# TaskFlow: CI/CD + Docker + Kubernetes + AWS

A full-stack task manager deployed to a single-node K3s Kubernetes cluster on AWS EC2. GitHub Actions builds and tests the Django backend, builds frontend/backend Docker images, pushes them to Amazon ECR, then deploys the new image versions to Kubernetes over SSH.

## Architecture

Developer -> GitHub -> GitHub Actions -> Docker build/test -> Amazon ECR -> SSH deploy -> EC2/K3s -> Traefik Ingress -> React/Nginx -> Django REST API -> PostgreSQL PVC.

## Local run (Windows 11)

Prerequisites: Git, Docker Desktop with Linux containers, and (optional) Python 3.12 / Node.js 22 for local development.

```powershell
git clone YOUR_REPOSITORY_URL
cd devops-task-manager
docker compose up --build
```

Open http://localhost:8080. Stop with `Ctrl+C`, then `docker compose down`. To also delete local database data, use `docker compose down -v` (destructive).

## AWS deployment outline

1. Create two private ECR repositories named `task-manager-backend` and `task-manager-frontend`.
2. Launch Ubuntu 24.04 EC2. For a learning cluster, use at least 2 vCPU / 4 GB RAM if possible. Attach an EC2 instance role with `AmazonEC2ContainerRegistryReadOnly` and `AmazonSSMManagedInstanceCore`; install AWS CLI v2. Ensure the instance appears as Online in Systems Manager -> Fleet Manager / Managed nodes.
3. Security group inbound: HTTP 80 from the internet. Add HTTPS 443 only when TLS is configured. SSH 22 can remain restricted to your own public IP for manual administration; the CI/CD workflow deploys through AWS Systems Manager and does not need public SSH access. Never expose PostgreSQL 5432 publicly.
4. Install K3s on EC2: `curl -sfL https://get.k3s.io | sh -`. Check `sudo kubectl get nodes`. Configure the `ubuntu` user to run kubectl, or use `sudo kubectl` consistently.
5. Install AWS CLI and kubectl; attach the EC2 role and verify `aws sts get-caller-identity` and `aws ecr describe-repositories --region YOUR_REGION`.
6. Clone this repository on EC2. Replace the two placeholder passwords in `k8s/postgres.yaml` and `k8s/backend.yaml` with the same strong random database password and a separate Django secret. Do not commit real secrets to Git.
7. Apply manifests in order: `kubectl apply -f k8s/namespace.yaml`; `kubectl apply -f k8s/postgres.yaml`; `kubectl apply -f k8s/backend.yaml`; `kubectl apply -f k8s/frontend.yaml`.
8. Create the ECR pull secret on EC2 after the namespace exists:

```bash
AWS_REGION=ap-south-1
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
REGISTRY="$ACCOUNT_ID.dkr.ecr.$AWS_REGION.amazonaws.com"
aws ecr get-login-password --region "$AWS_REGION" | kubectl create secret docker-registry ecr-registry \
  --docker-server="$REGISTRY" --docker-username=AWS --docker-password-stdin -n taskapp
```


9. In GitHub repository Settings -> Secrets and variables -> Actions, add secrets `AWS_ROLE_ARN` and `EC2_INSTANCE_ID`. Add repository variables `AWS_REGION` (for example `ap-south-1`), `ECR_BACKEND` (`task-manager-backend`), and `ECR_FRONTEND` (`task-manager-frontend`).
10. Configure GitHub OIDC in AWS IAM. Create an identity provider for `token.actions.githubusercontent.com`, audience `sts.amazonaws.com`. Create an IAM role whose trust policy restricts `sub` to `repo:YOUR_GITHUB_OWNER/YOUR_REPOSITORY:ref:refs/heads/main`. Attach a least-privilege policy allowing ECR authorization and push actions to only the two repositories. Put the role ARN in GitHub secret `AWS_ROLE_ARN`.
11. Give the GitHub OIDC role permission to call `ssm:SendCommand` and `ssm:GetCommandInvocation` for the target EC2 instance and `AWS-RunShellScript` document. The EC2 role must include `AmazonSSMManagedInstanceCore` and ECR read access. Confirm the instance is Online in Systems Manager. The workflow runs `scripts/deploy.sh` through SSM. Push to `main` to trigger the workflow.
12. Visit `http://EC2_PUBLIC_IP`. K3s includes Traefik and the Ingress routes HTTP traffic to the frontend service.

## Useful Kubernetes commands

```bash
kubectl get nodes
kubectl get pods -n taskapp
kubectl get svc,ingress -n taskapp
kubectl logs deployment/backend -n taskapp
kubectl describe pod POD_NAME -n taskapp
kubectl rollout history deployment/backend -n taskapp
kubectl rollout undo deployment/backend -n taskapp
```

## Notes before production

- This is a learning/demo architecture: one EC2 node and one PostgreSQL replica are not highly available.
- Add HTTPS/TLS, backups, resource requests/limits, non-root containers, image scanning, database migration jobs, monitoring, and a managed database before production use.
- The GitHub workflow uses OIDC for AWS access and Systems Manager for deployment, so the CI/CD path does not require opening SSH to GitHub-hosted runner IPs. Restrict the IAM role to your repository, ECR repositories and target EC2 instance.
- EC2, EBS, public IPv4, data transfer and other AWS resources may incur charges. Stop/terminate resources and delete ECR images when finished. EKS is not used in this cost-conscious learning version.

### Give the Ubuntu user kubectl access (K3s)

Run on EC2:

```bash
sudo install -d -m 0755 /home/ubuntu/.kube
sudo cp /etc/rancher/k3s/k3s.yaml /home/ubuntu/.kube/config
sudo chown -R ubuntu:ubuntu /home/ubuntu/.kube
chmod 600 /home/ubuntu/.kube/config
kubectl get nodes
```

### Install AWS CLI v2 on Ubuntu EC2

```bash
sudo apt-get update
sudo apt-get install -y curl unzip
curl "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip" -o "awscliv2.zip"
unzip awscliv2.zip
sudo ./aws/install
aws --version
```

### Example GitHub OIDC trust policy

Replace the account, owner and repository placeholders. Restrict `sub` to the exact repository and main branch.

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Principal": {"Federated": "arn:aws:iam::YOUR_ACCOUNT_ID:oidc-provider/token.actions.githubusercontent.com"},
    "Action": "sts:AssumeRoleWithWebIdentity",
    "Condition": {
      "StringEquals": {
        "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
        "token.actions.githubusercontent.com:sub": "repo:YOUR_GITHUB_OWNER/YOUR_REPOSITORY:ref:refs/heads/main"
      }
    }
  }]
}
```

Attach a least-privilege ECR push policy to that role. The minimum actions normally include `ecr:GetAuthorizationToken` on `*`, and `ecr:BatchCheckLayerAvailability`, `ecr:CompleteLayerUpload`, `ecr:InitiateLayerUpload`, `ecr:PutImage`, and `ecr:UploadLayerPart` on the two repository ARNs. Use the AWS IAM policy editor to scope repository actions to your exact ECR repositories.

### GitHub Actions IAM permissions for deployment

In addition to the ECR push permissions, the GitHub OIDC role needs permission to invoke Systems Manager on the target instance and read the result. For a first learning deployment, you can add `ssm:SendCommand` and `ssm:GetCommandInvocation`; for a hardened setup, scope `ssm:SendCommand` to the target EC2 instance ARN and the `AWS-RunShellScript` document ARN, and scope command-result access as tightly as AWS supports. The EC2 instance profile needs `AmazonSSMManagedInstanceCore` so Systems Manager can manage the instance.

The deployment script is `scripts/deploy.sh`. It refreshes the ECR pull secret, updates both Kubernetes Deployments to the new commit-tagged images, waits for rollout, and prints pod status.
