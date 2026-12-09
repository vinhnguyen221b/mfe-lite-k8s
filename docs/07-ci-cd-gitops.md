# 7. CI/CD và GitOps

[← Kubernetes](06-kubernetes.md) · [Mục lục](README.md) · [Tiếp: File tĩnh và preview →](08-static-files-va-preview.md)

**Ý chính:** GitHub Actions **chỉ build zone mà commit thay đổi**, đẩy image lên registry, rồi **ghi tag mới vào Git**.
Argo CD thấy Git đổi thì triển khai đúng zone đó. Git là bản ghi của mọi lần release, nên **rollback = revert commit**.

## Toàn cảnh: từ `git push` tới pod mới

```mermaid
flowchart LR
  DEV(["Dev push<br/>lên main"]):::user
  subgraph GH["GitHub"]
    direction TB
    CI["GitHub Actions<br/>.github/workflows/ci.yaml"]:::git
    REG[("ghcr.io<br/>image mỗi zone,<br/>tag = SHA commit")]:::git
    REPO[("repo, nhánh main<br/>deploy/envs/kind/blog.yaml<br/>tag: SHA mới")]:::git
  end
  subgraph CL["Cụm kind"]
    direction TB
    ARGO["Argo CD<br/>poll Git mỗi ~60 s"]:::git
    POD["Pods blog mới"]:::blog
  end
  DEV --> CI
  CI -->|"① build + push image"| REG
  CI -->|"② commit tag mới<br/>deploy(kind): blog at abc1234"| REPO
  ARGO -->|"③ thấy commit mới"| REPO
  ARGO -->|"④ helm template + apply"| POD
  POD -->|"⑤ kéo image"| REG

  classDef user fill:#fae8ff,stroke:#a21caf,color:#1e1b4b
  classDef git fill:#ede9fe,stroke:#7c3aed,color:#0f172a
  classDef blog fill:#fef3c7,stroke:#d97706,stroke-width:2px,stroke-dasharray:6 4,color:#0f172a
  style GH fill:#faf5ff,stroke:#7c3aed,color:#0f172a
  style CL fill:#f8fafc,stroke:#475569,color:#0f172a
```

Thời gian đo được: khoảng **2 phút trong CI**, cộng **tối đa ~2 phút** chờ Argo CD poll. Một cụm mà GitHub gọi tới
được sẽ dùng webhook thay vì poll; laptop thì GitHub không gọi tới được.

## Các job của CI

```mermaid
flowchart LR
  EV{"Sự kiện"}
  EV -->|"push main<br/>(bỏ qua deploy/envs/**, *.md)"| C
  EV -->|"pull_request"| C
  EV -->|"chạy tay<br/>zones=shell,blog"| C

  C["check<br/>typecheck, test,<br/>helm lint + template,<br/>affected-zones"]
  I["image (ma trận)<br/>zone × amd64/arm64<br/>runner native,<br/>push theo digest"]
  P["publish<br/>gộp 2 kiến trúc<br/>thành 1 tag = SHA"]
  D["deploy<br/>set-image.mts,<br/>commit + push lên main"]
  V["preview<br/>gắn nhãn 'preview'<br/>cho PR"]

  C -->|"zones ≠ []"| I
  I --> P
  C -->|"PR: zone không đổi chỉ cần tag"| P
  P -->|"push main"| D
  P -->|"pull_request"| V

  style C fill:#f1f5f9,stroke:#475569,color:#0f172a
  style I fill:#fffbeb,stroke:#d97706,color:#0f172a
  style P fill:#ede9fe,stroke:#7c3aed,color:#0f172a
  style D fill:#dcfce7,stroke:#16a34a,color:#0f172a
  style V fill:#dbeafe,stroke:#2563eb,color:#0f172a
```

| Job | Chạy khi | Làm gì |
|---|---|---|
| `check` | Luôn luôn | `pnpm typecheck`, `pnpm test`, lint và render chart cho mọi zone (cả bản preview), tính zone bị ảnh hưởng |
| `image` | Có zone bị ảnh hưởng | Build mỗi zone trên runner amd64 và arm64 thật (không giả lập), push theo digest, có cache |
| `publish` | Có zone cần tag | `docker buildx imagetools create`: một tag (SHA) trỏ tới cả hai kiến trúc. PR: zone không đổi được tag lại từ image `main` đang chạy |
| `deploy` | Chỉ trên `main` | Ghi tag mới vào `deploy/envs/kind/<zone>.yaml`, commit `deploy(kind): ...`, push |
| `preview` | Chỉ pull request | Gắn nhãn `preview` khi mọi zone đã có image cho commit đầu của PR |

PR từ fork vẫn được build và test, nhưng không push image (token của fork không có quyền ghi package).

## Zone nào bị ảnh hưởng?

`scripts/affected-zones.mts` hỏi Turborepo (`turbo ls --affected`) những package nào khác so với commit trước lần push.
Zone bị ảnh hưởng khi package của nó nằm trong danh sách.

```mermaid
flowchart TD
  F["File thay đổi"] --> Q{"Nằm ở đâu?"}
  Q -->|"apps/blog/**"| B["blog"]:::blog
  Q -->|"apps/shell/**"| S["shell"]:::shell
  Q -->|"packages/ui/**<br/>packages/routing/** (gồm routes.json)"| BOTH["shell + blog<br/>(cả hai đều import)"]:::both
  Q -->|"pnpm-lock.yaml,<br/>package.json gốc"| BOTH
  Q -->|"docs/, *.md, deploy/,<br/>scripts/, .github/"| NONE["không zone nào<br/>(không build gì)"]:::none

  classDef shell fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#0f172a
  classDef blog fill:#fef3c7,stroke:#d97706,stroke-width:2px,stroke-dasharray:6 4,color:#0f172a
  classDef both fill:#e0e7ff,stroke:#4f46e5,stroke-width:2px,color:#0f172a
  classDef none fill:#f8fafc,stroke:#94a3b8,stroke-dasharray:4 4,color:#475569
```

Trường hợp đặc biệt: push đầu tiên (SHA toàn số 0) hoặc force push (commit lạ) thì coi **mọi zone** bị ảnh hưởng.
Muốn build lại dù không đổi: chạy workflow bằng tay với `zones=shell,blog`.

## Argo CD: "app của các app"

`deploy/argocd/root.yaml` là Application **duy nhất** được apply bằng tay. Nó đọc thư mục `deploy/argocd/apps`, nên
mọi app khác đều nằm trong Git: thêm một file vào đó là Argo CD tạo app mới.

```mermaid
flowchart TB
  ROOT["Application root<br/>đọc deploy/argocd/apps"]:::git

  subgraph W0["wave 0"]
    PL["platform<br/>deploy/platform (trừ routes)<br/>+ envs/kind: envoy-proxy, object-store<br/>→ namespace, Gateway, store, prune job"]:::infra
  end
  subgraph W1["wave 1"]
    direction LR
    SH["shell<br/>chart mfe-app<br/>+ envs/kind/shell.yaml"]:::shell
    BL["blog<br/>chart mfe-app<br/>+ envs/kind/blog.yaml"]:::blog
  end
  subgraph W2["wave 2"]
    RT["routes<br/>routes.yaml + route-policies.yaml"]:::infra
  end
  subgraph W3["wave 3"]
    PV["previews (ApplicationSet)<br/>pr-N-base, pr-N-shell, pr-N-blog"]:::git
  end

  ROOT --> PL
  PL -->|"Healthy rồi mới tới"| SH & BL
  SH & BL -->|"Healthy rồi mới tới"| RT
  RT --> PV

  classDef git fill:#ede9fe,stroke:#7c3aed,color:#0f172a
  classDef infra fill:#f1f5f9,stroke:#475569,color:#0f172a
  classDef shell fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#0f172a
  classDef blog fill:#fef3c7,stroke:#d97706,stroke-width:2px,stroke-dasharray:6 4,color:#0f172a
```

**Vì sao route ở wave cuối?** Argo CD đánh dấu một HTTPRoute là `Degraded` khi Service nó trỏ tới chưa tồn tại. Nếu
route nằm chung app `platform` (wave 0), nó chờ Service của zone (wave 1), còn wave 1 lại chờ wave 0 Healthy: kẹt mãi.
Lần đầu chạy đã gặp đúng chuyện này (`up.sh` hết giờ sau 300 s); sửa bằng cách tách `routes` thành app riêng ở wave 2.
Cho tới khi `routes` sync, gateway trả 404 thay vì gửi traffic tới zone rỗng.

Mọi app đều bật `automated: prune, selfHeal`: ai sửa tay trong cụm, Argo CD kéo về đúng như Git.

## Chỉ zone đổi mới được triển khai

```mermaid
sequenceDiagram
  autonumber
  participant Dev
  participant GH as GitHub Actions
  participant Git as main
  participant Argo as Argo CD
  participant B as Deployment blog
  participant S as Deployment shell

  Dev->>Git: push 0478c00 (thêm một bài blog)
  Git->>GH: chạy CI
  GH->>GH: affected-zones → ["blog"]
  GH->>GH: build blog amd64 + arm64, publish tag 0478c00
  GH->>Git: commit "deploy(kind): blog at 0478c00"<br/>(chỉ sửa deploy/envs/kind/blog.yaml)
  Argo->>Git: poll, thấy commit mới
  Argo->>B: sync app blog → image mới → rolling update
  Note over S: App shell không đổi gì trong Git:<br/>không rollout, vẫn ReplicaSet cũ
```

Đã đo: đúng như trên. Chỉ blog được build cho cả hai kiến trúc, chỉ `blog.yaml` được commit, shell giữ nguyên pod và
ReplicaSet, `/horizontal` hiện bài mới.

## Rollback là revert

Lịch sử `main` (rút gọn) của lần thử rollback thật:

```mermaid
%%{init: {'gitGraph': {'rotateCommitLabel': false}}}%%
gitGraph TB:
  commit id: "60c6f6d code"
  commit id: "d2be69a deploy shell+blog"
  commit id: "8fa7e09 up.sh"
  commit id: "0478c00 bai blog moi"
  commit id: "8272da5 deploy blog 0478c00" type: HIGHLIGHT
  commit id: "8783b2c revert deploy" type: REVERSE
  commit id: "e2db01a revert cua revert" type: HIGHLIGHT
```

- Commit deploy và revert của nó **chỉ đụng `deploy/envs`**, thư mục CI bỏ qua. Vậy revert **không kích hoạt build**:
  Argo CD đưa zone về image cũ vẫn còn trong registry.
- Kubernetes còn tái sử dụng **ReplicaSet cũ** (revision 1 thành 3), nên rollback rất nhanh.
- Đã đo dưới ~1.700 req/s trong lúc revert: không request nào lỗi, không có lần chạy CI nào.

```bash
git revert <sha-commit-deploy>   # ví dụ 8272da5
git push origin main
```

## Chống đua (race) giữa các lần chạy

```mermaid
flowchart TD
  A["Hai lần push liên tiếp lên main:<br/>run 1 build blog, run 2 build shell"] --> B{"Run trên main<br/>có bị huỷ không?"}
  B -->|"Không bao giờ:<br/>mỗi run một concurrency group"| C["Mọi thay đổi đều được build"]
  C --> D["Hai job deploy cùng push?"]
  D --> E["Mỗi lần thử: fetch main mới nhất,<br/>set-image, commit, push.<br/>Push lỗi thì đợi rồi thử lại (tối đa 5 lần)"]
  E --> F{"set-image.mts: tag hiện tại là<br/>commit MỚI HƠN tag sắp ghi?"}
  F -->|"có (git merge-base --is-ancestor)"| G["Giữ nguyên, không lùi về bản cũ"]:::ok
  F -->|"không"| H["Ghi tag mới"]:::ok
  classDef ok fill:#dcfce7,stroke:#16a34a,color:#0f172a
```

Ngược lại, với pull request, lần push mới **huỷ** lần chạy cũ của cùng PR (chỉ commit mới nhất là quan trọng).

## Lưu ý quan trọng

- **Cụm chạy cái `main` nói, không phải code trên máy bạn.** Muốn chạy code chưa commit trong container: dùng Compose.
- **Fork repo:** sửa `repoURL` trong `deploy/argocd/*` cho trỏ về fork của bạn.
- **Một lần chạy thất bại thì thay đổi của nó chưa được build:** chạy lại job lỗi, hoặc chạy workflow bằng tay với các
  zone đó.
- **Image công khai:** package publish từ repo công khai là public, cụm kéo image không cần pull secret.

[← Kubernetes](06-kubernetes.md) · [Mục lục](README.md) · [Tiếp: File tĩnh và preview →](08-static-files-va-preview.md)
