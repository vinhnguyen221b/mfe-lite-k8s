# 6. Kubernetes

[← Container](05-container.md) · [Mục lục](README.md) · [Tiếp: CI/CD và GitOps →](07-ci-cd-gitops.md)

**Ý chính:** trên cụm, **Envoy Gateway** thay dev gateway. Mỗi zone sống trong **namespace riêng**, được dựng từ **một
Helm chart chung** với file values riêng. Route sinh từ `routes.json`. Chỉ gateway (và những ai được liệt kê) mới gọi
được pod của zone.

Cụm local dùng [kind](https://kind.sigs.k8s.io): một node Kubernetes chạy trong Docker. Cổng NodePort 30080 của node
được mở ra `localhost:8081`.

## Bản đồ cụm

Nhìn cụm theo hai lớp: **traffic đi qua đâu** (lớp dữ liệu), và **ai cấu hình ai** (lớp điều khiển).

### Lớp dữ liệu: traffic đi qua đâu

```mermaid
flowchart LR
  U(["Trình duyệt<br/>localhost:8081"]):::user --> NP["node kind<br/>NodePort 30080"]:::infra

  subgraph EGS["ns envoy-gateway-system"]
    ENV["Pods Envoy"]:::infra
  end

  subgraph MSH["ns mfe-shell"]
    SS["Service shell :80"]:::shell --> PS["Pods shell :3000<br/>2–4 pod (HPA)"]:::shell
  end

  subgraph MBL["ns mfe-blog"]
    SB["Service blog :80"]:::blog --> PB["Pods blog :3001<br/>2–4 pod (HPA)"]:::blog
  end

  subgraph MST["ns mfe-static"]
    OS[("object-store<br/>SeaweedFS, API S3")]:::store
  end

  NP --> ENV
  ENV -->|"HTTPRoute shell<br/>PathPrefix /"| SS
  ENV -->|"HTTPRoute blog<br/>/blog /docs /fragments<br/>/_zones/blog /_remotes/blog"| SB
  ENV -->|"HTTPRoute static-files<br/>3 static prefix"| OS
  PS -->|"fetch mảnh HTML<br/>blog.mfe-blog.svc"| SB

  classDef user fill:#fae8ff,stroke:#a21caf,color:#1e1b4b
  classDef infra fill:#f1f5f9,stroke:#475569,stroke-width:2px,color:#0f172a
  classDef shell fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#0f172a
  classDef blog fill:#fef3c7,stroke:#d97706,stroke-width:2px,stroke-dasharray:6 4,color:#0f172a
  classDef store fill:#dcfce7,stroke:#16a34a,stroke-width:2px,color:#0f172a
  style MSH fill:#eff6ff,stroke:#2563eb,color:#0f172a
  style MBL fill:#fffbeb,stroke:#d97706,stroke-dasharray:6 4,color:#0f172a
  style MST fill:#f0fdf4,stroke:#16a34a,color:#0f172a
  style EGS fill:#f8fafc,stroke:#475569,color:#0f172a
```

### Lớp điều khiển: ai cấu hình ai

```mermaid
flowchart TB
  GIT[("GitHub, nhánh main<br/>deploy/platform, deploy/charts,<br/>deploy/envs, deploy/argocd")]:::git
  ARGO["Argo CD<br/>(ns argocd)"]:::git

  subgraph RES["Tài nguyên Argo CD tạo ra"]
    direction LR
    GW["Gateway mfe-lite<br/>+ EnvoyProxy 'proxy'<br/>(ns mfe-gateway)"]:::infra
    HR["HTTPRoute shell, blog,<br/>static-files"]:::infra
    ZN["Mỗi zone: Deployment, Service,<br/>HPA, PDB, NetworkPolicy"]:::infra
    ST["Object store, Job upload,<br/>CronJob prune (ns mfe-static)"]:::store
  end

  CTRL["Envoy Gateway controller<br/>(ns envoy-gateway-system)"]:::infra
  ENV["Pods Envoy"]:::infra

  GIT -->|"poll mỗi ~60 s"| ARGO
  ARGO -->|"apply"| RES
  HR -->|"parentRefs: gắn vào"| GW
  GW -->|"được đọc bởi"| CTRL
  HR -->|"được đọc bởi"| CTRL
  CTRL -->|"sinh cấu hình định tuyến"| ENV

  classDef git fill:#ede9fe,stroke:#7c3aed,color:#0f172a
  classDef infra fill:#f1f5f9,stroke:#475569,color:#0f172a
  classDef store fill:#dcfce7,stroke:#16a34a,stroke-width:2px,color:#0f172a
  style RES fill:#ffffff,stroke:#94a3b8,color:#0f172a
```

| Namespace | Chứa gì | Ai tạo |
|---|---|---|
| `envoy-gateway-system` | Controller và pods Envoy | `up.sh` (Helm) |
| `mfe-gateway` | `Gateway mfe-lite`, `EnvoyProxy proxy` | Argo CD app `platform` |
| `mfe-shell`, `mfe-blog` | Mỗi zone: Deployment, Service, HPA, PDB, NetworkPolicy, HTTPRoute | Argo CD app `shell`, `blog`, `routes` |
| `mfe-static` | Object store, route file tĩnh, Job upload, CronJob prune, key truy cập | Argo CD app `platform`, `routes`; key do `up.sh` tạo |
| `argocd` | Argo CD | `up.sh` (Helm) |
| `pr-<số>` | Một bản preview của pull request | ApplicationSet `previews` ([trang 8](08-static-files-va-preview.md)) |

## Một request đi qua cụm

```mermaid
sequenceDiagram
  autonumber
  participant B as Trình duyệt
  participant N as Node kind<br/>(NodePort 30080)
  participant E as Envoy pod
  participant SV as Service blog<br/>(ns mfe-blog)
  participant P as Pod blog :3001

  B->>N: GET http://localhost:8081/docs/routing
  N->>E: chuyển vào Service của Envoy
  Note over E: So khớp mọi HTTPRoute gắn vào Gateway mfe-lite.<br/>Prefix khớp dài nhất: /docs (route blog)
  E->>SV: tới backend blog:80
  SV->>P: một pod blog đang ready (cổng http 3001)
  Note over P: NetworkPolicy: cho phép vì nguồn là<br/>ns envoy-gateway-system
  P-->>E: 200 HTML, x-mfe-zone: blog
  E-->>B: 200 HTML
```

**Ràng buộc gắn route:** listener của Gateway chỉ nhận HTTPRoute từ namespace có nhãn `mfe-lite/routes: "true"`. Đã
thử tạo route `/blog` từ namespace `default` (không có nhãn): route bị từ chối (`NotAllowedByListeners`), `/blog` vẫn
tới blog. Một đội không thể "cướp" path của đội khác bằng cách tạo route ở chỗ lạ.

## Một Helm chart cho mọi zone

`deploy/charts/mfe-app` là mẫu chung. Mỗi zone chỉ khác nhau ở file values, ví dụ `deploy/envs/kind/blog.yaml`.

```mermaid
flowchart LR
  subgraph IN["Đầu vào"]
    direction TB
    CH["chart mfe-app<br/>values.yaml (mặc định)"]
    V["envs/kind/blog.yaml<br/>zone: blog<br/>image: ghcr.io/.../blog:SHA<br/>containerPort: 3001<br/>allowFromNamespaces: mfe-shell<br/>staticFiles.upload: true"]:::blog
  end
  H{{"helm template<br/>(Argo CD chạy)"}}:::infra
  subgraph OUT["Tài nguyên được tạo (ns mfe-blog, riêng Job ở mfe-static)"]
    direction TB
    D["Deployment blog<br/>rolling: surge 1, unavailable 0<br/>probe /healthz, preStop 5 s"]
    S["Service blog :80 → http"]
    A["HorizontalPodAutoscaler<br/>2–4 pods, CPU 70%"]
    PDB["PodDisruptionBudget<br/>tối đa 1 pod vắng"]
    NPOL["NetworkPolicy<br/>ai được gọi vào"]
    J["Job static-files-blog<br/>(hook trước khi cài/nâng cấp,<br/>chạy ở ns mfe-static)"]:::store
  end
  CH --> H
  V --> H
  H --> D & S & A & PDB & NPOL & J

  classDef blog fill:#fef3c7,stroke:#d97706,stroke-width:2px,stroke-dasharray:6 4,color:#0f172a
  classDef infra fill:#f1f5f9,stroke:#475569,color:#0f172a
  classDef store fill:#dcfce7,stroke:#16a34a,stroke-width:2px,color:#0f172a
  style OUT fill:#fffbeb,stroke:#d97706,stroke-dasharray:6 4,color:#0f172a
```

| Giá trị quan trọng | Mặc định | Vì sao |
|---|---|---|
| `strategy.rollingUpdate` | `maxSurge: 1`, `maxUnavailable: 0` | Thêm pod mới trước, bớt pod cũ sau: năng lực phục vụ không bao giờ giảm |
| `startupProbe` | `/healthz` mỗi 1 s, tối đa 30 lần | Cho app tối đa 30 s để khởi động |
| `readinessProbe` | `/healthz` mỗi 5 s, 2 lần lỗi | Lỗi thì rút pod khỏi Service, không giết |
| `livenessProbe` | `/healthz` mỗi 10 s, 3 lần lỗi | Treo thật sự thì khởi động lại |
| `preStopSleepSeconds` | 5 | Pod vẫn phục vụ 5 s sau khi bị yêu cầu dừng, để Envoy gỡ nó trước |
| `resources` | request 100m CPU, 128 Mi; limit 384 Mi | HPA tính % CPU dựa trên request |
| `autoscaling` | 2–4 pod, mục tiêu 70% CPU | Tự co giãn theo tải |
| Security context | non-root, uid 1000, seccomp, chỉ đọc, bỏ mọi capability | Đạt chuẩn Pod Security `restricted` |

## Ai được gọi ai: NetworkPolicy

```mermaid
flowchart LR
  ENV["Envoy<br/>(ns envoy-gateway-system)"]:::infra
  SH["Pods shell<br/>(ns mfe-shell)"]:::shell
  BL["Pods blog<br/>(ns mfe-blog)"]:::blog
  X["Pod bất kỳ khác<br/>(vd ns default)"]:::bad

  ENV -->|"✔ được"| SH
  ENV -->|"✔ được"| BL
  SH -->|"✔ được: blog liệt kê<br/>allowFromNamespaces: mfe-shell"| BL
  BL -.->|"✘ chặn"| SH
  X -.->|"✘ chặn"| SH
  X -.->|"✘ chặn"| BL

  classDef infra fill:#f1f5f9,stroke:#475569,color:#0f172a
  classDef shell fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#0f172a
  classDef blog fill:#fef3c7,stroke:#d97706,stroke-width:2px,stroke-dasharray:6 4,color:#0f172a
  classDef bad fill:#fee2e2,stroke:#dc2626,color:#0f172a
```

Kết quả đo thật (từ trong cụm, gọi thẳng Service):

| Người gọi | Service blog | Service shell |
|---|---|---|
| Pod shell (`mfe-shell`) | 200 | timeout |
| Pod blog (`mfe-blog`) | timeout | timeout |
| Pod mới trong `default` | timeout | timeout |

Ngay cả pod của một zone cũng không gọi được Service của chính zone đó: không ai cần, nên không mở.
Thêm nữa, namespace của zone **bắt buộc** chuẩn `restricted`: một `kubectl run` trần trong `mfe-blog` bị từ chối.

## Rollout không rớt request

```mermaid
sequenceDiagram
  autonumber
  participant D as Deployment
  participant NEW as Pod mới (v2)
  participant OLD as Pod cũ (v1)
  participant E as Envoy

  D->>NEW: tạo thêm 1 pod (maxSurge 1)
  loop startupProbe mỗi 1 s
    NEW->>NEW: GET /healthz
  end
  NEW-->>E: readiness OK → vào danh sách phục vụ
  Note over D: maxUnavailable 0: chỉ giờ mới được bớt pod cũ
  D->>OLD: yêu cầu dừng
  Note over OLD: preStop: ngủ 5 s, VẪN phục vụ
  E->>E: gỡ OLD khỏi danh sách
  D->>OLD: SIGTERM
  OLD->>OLD: Next.js thoát ngay
  Note over D,E: Lặp lại tới khi mọi pod là v2
```

Đã đo dưới khoảng **1.000 request/giây**: đổi image cả hai zone, **không có lỗi 5xx**, `/horizontal` không lần nào
phải dùng ô thay thế. Dưới tải đó, HPA đưa cả hai zone từ 2 lên 4 pod trong khoảng 16 giây.

## `deploy/kind/up.sh`: dựng cụm từ đầu

```mermaid
flowchart TD
  A["kind create cluster<br/>(nếu chưa có)"] --> B["Helm: Envoy Gateway v1.10.0<br/>(CRD Gateway API + controller)"]
  B --> C["Helm: metrics-server<br/>(số liệu CPU cho HPA)"]
  C --> D["Helm: Argo CD 3.6<br/>poll Git mỗi 60 s"]
  D --> E["Tạo key cho object store<br/>(Secret, không bao giờ nằm trong Git)"]
  E --> F["kubectl apply deploy/argocd/root.yaml<br/>(app duy nhất apply bằng tay)"]
  F --> G["Đợi lần lượt platform → blog → shell → routes<br/>đều Healthy"]
  G --> H["Đợi Gateway Programmed,<br/>Envoy Available"]
  H --> I(["ready: http://localhost:8081"])
  style F fill:#ede9fe,stroke:#7c3aed,color:#0f172a
  style I fill:#dcfce7,stroke:#16a34a,color:#0f172a
```

Từ bước F trở đi, mọi thứ trong cụm do **Argo CD** áp dụng từ nhánh `main` trên GitHub, không phải từ thư mục bạn
đang sửa ([trang 7](07-ci-cd-gitops.md)). Chạy lại `up.sh` trên cụm đang chạy là an toàn: mỗi bước chỉ cập nhật.
Xoá cụm: `deploy/kind/down.sh`.

Mở giao diện Argo CD:

```bash
kubectl port-forward --namespace argocd service/argocd-server 8082:80
```

rồi vào http://localhost:8082, user `admin`, mật khẩu lấy bằng:

```bash
kubectl get secret argocd-initial-admin-secret --namespace argocd -o jsonpath='{.data.password}' | base64 --decode
```

## Đã kiểm chứng trên kind

| Thử nghiệm | Kết quả |
|---|---|
| `pnpm smoke http://localhost:8081` | 20/20 phép kiểm qua |
| Đổi image cả hai zone, ~1.000 req/s | Không 5xx, không ô thay thế |
| Xoá cưỡng bức mọi pod blog | `/` và `/horizontal` luôn 200; path của blog 503 trong khoảng 0,5 s |
| Scale blog về 0 rồi lên 2 | `/horizontal` luôn 200 (334 lần dùng ô thay thế); path của blog 503 tới khi pod về |
| Tải cao | HPA đưa cả hai zone từ 2 lên 4 pod |

[← Container](05-container.md) · [Mục lục](README.md) · [Tiếp: CI/CD và GitOps →](07-ci-cd-gitops.md)
