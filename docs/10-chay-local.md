# 10. Chạy trên máy, từng bước

[← Hỏi đáp và sự cố](09-hoi-dap-su-co.md) · [Mục lục](README.md)

Trang này hướng dẫn chạy dự án trên máy bạn, từ lúc chưa cài gì tới lúc mọi phép kiểm đều qua. Có ba cách chạy, đánh
số như ở [trang 1](01-tong-quan.md#ba-cách-chạy-cùng-một-kiến-trúc), cộng một biến thể của cách ① dùng bản build
production. Cách nào cũng chỉ mở **một cổng** cho trình duyệt (gateway), nhưng thứ đứng sau cổng đó thì khác nhau.

Các lệnh và kết quả mẫu ở đây là kết quả chạy thật trên macOS (Apple silicon) với Node 24.18 và pnpm 10.33. Riêng
thời gian của Compose và kind lấy từ [../EVIDENCE.md](../EVIDENCE.md).

## Chọn cách chạy

```mermaid
flowchart TD
  Q{"Bạn muốn làm gì?"}:::user
  Q -->|"viết code,<br/>thấy thay đổi ngay"| A["① pnpm dev<br/>localhost:3024"]:::infra
  Q -->|"thử bản build production,<br/>không cần Docker"| B["① biến thể: next start<br/>sau dev gateway<br/>localhost:3024"]:::infra
  Q -->|"thử image<br/>trước khi commit"| C["② Docker Compose<br/>localhost:8080"]:::infra
  Q -->|"thử deploy, rollback,<br/>preview"| D["③ kind + Argo CD<br/>localhost:8081"]:::infra

  classDef user fill:#fae8ff,stroke:#a21caf,color:#1e1b4b
  classDef infra fill:#f1f5f9,stroke:#475569,stroke-width:2px,color:#0f172a
```

| | ① `pnpm dev` | ① biến thể: bản build production | ② Docker Compose | ③ kind + Argo CD |
|---|---|---|---|---|
| Cần cài | Node, pnpm | Node, pnpm | Docker | Docker, kind, kubectl, Helm, openssl |
| Mở | http://localhost:3024 | http://localhost:3024 | http://localhost:8080 | http://localhost:8081 |
| Chạy code nào | Code đang sửa, tự cập nhật | Code đang sửa, phải build lại | Code đang sửa, phải build lại image | Image CI đã build từ `main` trên GitHub |
| Bao lâu thì mở được | Vài giây | Vài giây cho `pnpm build`, vài giây nữa để khởi động | Khoảng 26 s để build 3 image (khi đã có image nền) | Khoảng 4 phút với cụm mới tinh (đo được 234 s) |

Cách ① và biến thể của nó cùng dùng cổng 3024, nên mỗi lúc chỉ chạy được một trong hai. Cách ② (8080) và ③ (8081)
chạy song song với nhau và với ① được.

## Cần cài gì

| Công cụ | Phiên bản | Cần cho | Kiểm tra |
|---|---|---|---|
| Node.js | 24 trở lên (`engines` trong `package.json`) | ① và biến thể của nó, `pnpm smoke` cho mọi cách | `node -v` |
| pnpm | 10.33.0 (`packageManager` trong `package.json`) | ① và biến thể của nó, `pnpm smoke` | `pnpm -v` |
| Docker | Đã thử Docker Desktop 28.3.2, Compose 2.38.2 | ②, ③ | `docker info` |
| kind | Đã thử 0.33.0 | ③ | `kind version` |
| kubectl | | ③ | `kubectl version --client` |
| Helm | Đã thử 4.3.3 | ③ | `helm version` |
| openssl | Có sẵn trên macOS và hầu hết bản Linux | ③: `up.sh` dùng nó để tạo key cho object store | `openssl version` |

Vì sao phải là Node 24? Gateway và các script trong `scripts/` là file TypeScript mà Node chạy thẳng, không qua bước
build, và dự án chỉ được thử với Node 24.

Trên macOS có Homebrew, cài bộ công cụ cho cách ③ bằng:

```bash
brew install kind kubectl helm
```

## Bước 0: lấy code và cài dependency

```bash
git clone https://github.com/vinhnguyen221b/mfe-lite-k8s.git
```

```bash
cd mfe-lite-k8s
```

Bật Corepack (đi kèm Node 24) để dùng đúng bản pnpm mà dự án ghi trong `packageManager`:

```bash
corepack enable
```

```bash
pnpm install
```

`pnpm install` cài đúng các phiên bản trong `pnpm-lock.yaml`. Khi thêm hoặc nâng cấp dependency, pnpm sẽ từ chối các
gói mới phát hành chưa được 3 ngày (`minimumReleaseAge` trong `pnpm-workspace.yaml`, trừ `next` và `turbo`). Đây là
hàng rào chống tấn công chuỗi cung ứng, không phải lỗi.

Cách ② và ③ chỉ cần clone repo, không cần `corepack` và `pnpm install`, trừ khi bạn muốn chạy `pnpm smoke`.

## Cách ①: `pnpm dev`, để viết code

`pnpm dev` gọi `turbo dev`, và turbo chạy script `dev` của từng package cùng lúc:

```mermaid
flowchart LR
  T["pnpm dev<br/>(turbo dev)"]:::infra
  T --> GW["packages/routing<br/>dev-gateway.ts :3024"]:::infra
  T --> SH["apps/shell<br/>next dev :3000"]:::shell
  T --> RB["apps/blog<br/>rsbuild build (một lần)"]:::blog
  RB --> BL["apps/blog<br/>next dev :3001"]:::blog
  U(["Trình duyệt<br/>localhost:3024"]):::user --> GW
  GW -->|"path của shell"| SH
  GW -->|"path của blog"| BL
  SH -.->|"server lấy mảnh HTML<br/>127.0.0.1:3001"| BL

  classDef user fill:#fae8ff,stroke:#a21caf,color:#1e1b4b
  classDef infra fill:#f1f5f9,stroke:#475569,stroke-width:2px,color:#0f172a
  classDef shell fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#0f172a
  classDef blog fill:#fef3c7,stroke:#d97706,stroke-width:2px,stroke-dasharray:6 4,color:#0f172a
```

### 1. Khởi động

```bash
pnpm dev
```

Khi thấy những dòng như sau là đã sẵn sàng (trích từ log thật, đã lược bớt):

```text
@mfe-lite/routing:dev: dev gateway on http://localhost:3024 (shell -> http://127.0.0.1:3000, blog -> http://127.0.0.1:3001)
@mfe-lite/blog:dev: ready   built in 0.15s
@mfe-lite/shell:dev: ✓ Ready in 306ms
@mfe-lite/blog:dev: ✓ Ready in 153ms
```

Dòng `ready built in` là Rsbuild build xong module federation của blog vào `apps/blog/public/_remotes/blog/`. Trang đầu
tiên bạn mở sẽ chậm hơn một chút, vì Next.js chỉ biên dịch một trang khi có request tới trang đó.

### 2. Mở đúng cổng

Mở **http://localhost:3024**. Next.js có in ra `localhost:3000` và `localhost:3001`, nhưng đừng mở hai cổng đó: chỉ
gateway mới biết gửi `/blog`, `/docs`, `/_zones/blog` và `/_remotes/blog` sang blog. Mở thẳng cổng 3000 thì `/blog` báo
404 và ô Reactions trên `/horizontal` không tải được.

| Mở | Bạn sẽ thấy |
|---|---|
| http://localhost:3024/ | Trang chủ, badge ở header ghi `served by: shell` |
| http://localhost:3024/blog và `/docs` | Badge ghi `served by: blog`. Bấm từ trang chủ sang đây thì cả trang tải lại, vì đây là app khác ([trang 2](02-dinh-tuyen.md)) |
| http://localhost:3024/horizontal | Trang của shell có hai ô của blog: **Latest posts** (mảnh HTML) và **Reactions** (component tải trong trình duyệt). Bấm Like thì số ♥ trên header tăng theo ([trang 4](04-chia-se-trang-thai.md)) |
| http://localhost:3024/blogroll | 404 của shell: `/blog` chỉ khớp nguyên đoạn, không khớp `/blogroll` |

### 3. Kiểm tra bằng lệnh

Mỗi response có header `x-mfe-zone` cho biết zone nào đã trả lời:

```bash
curl -sI localhost:3024/ | grep x-mfe-zone
```

```bash
curl -sI localhost:3024/docs | grep x-mfe-zone
```

Lệnh đầu in `x-mfe-zone: shell`, lệnh sau in `x-mfe-zone: blog`. Sau đó chạy 20 phép kiểm định tuyến và trang (mở một
terminal khác, để `pnpm dev` vẫn chạy):

```bash
pnpm smoke http://localhost:3024
```

Dòng cuối phải là `20/20 checks passed against http://localhost:3024`. Nếu có dòng nào bắt đầu bằng `FAIL`, xem
[phần sự cố](#sự-cố-hay-gặp) ở cuối trang.

### 4. Sửa code trong lúc chạy

| Bạn sửa | Cập nhật thế nào |
|---|---|
| Trang và component trong `apps/shell/app`, `apps/blog/app` | Tự cập nhật. Gateway chuyển tiếp cả WebSocket, nên hot reload vẫn chạy qua cổng 3024 |
| `packages/ui` (header, `ZoneLink`, Like...) | Cả hai zone tự cập nhật, không cần khởi động lại (đã thử) |
| `apps/blog/public/fragments/latest-posts.css` | Tải lại trang |
| `apps/blog/remote/` (component Reactions) | **Không** tự cập nhật: Rsbuild chỉ build một lần khi `pnpm dev` khởi động. Chạy lệnh dưới đây rồi tải lại `/horizontal` |
| `packages/routing/routes.json` | Gateway chỉ đọc bảng này lúc khởi động: dừng `pnpm dev` rồi chạy lại. Sau đó chạy `pnpm routes:k8s` và `pnpm test` ([trang 9](09-hoi-dap-su-co.md#kiểm-tra-trước-khi-commit)) |

Build lại component Reactions mà không phải dừng `pnpm dev`:

```bash
pnpm --filter @mfe-lite/blog build:remote
```

### 5. Chạy từng phần riêng, để thử tắt một zone

`pnpm dev` gộp cả ba tiến trình vào một terminal, nên muốn tắt riêng blog thì mở ba terminal, mỗi terminal một lệnh:

```bash
pnpm --filter @mfe-lite/shell dev
```

```bash
pnpm --filter @mfe-lite/blog dev
```

```bash
pnpm gateway
```

Giờ bấm Ctrl+C ở terminal của blog:

- `/blog` và `/docs` trả 502, kèm dòng `The blog zone is not reachable at http://127.0.0.1:3001`.
- `/horizontal` vẫn trả 200. Ô Latest posts hiện `Latest posts is unavailable right now`, ô Reactions báo không tải
  được, còn lại của trang vẫn bình thường ([trang 3](03-mot-trang-hai-ung-dung.md)).

Chạy lại lệnh của blog thì mọi thứ trở lại như cũ.

### 6. Dừng

Bấm Ctrl+C ở terminal đang chạy `pnpm dev`. Muốn chắc chắn không còn tiến trình nào giữ cổng gateway thì chạy lệnh dưới
đây. Không in gì nghĩa là cổng đã trống:

```bash
lsof -nP -iTCP:3024 -sTCP:LISTEN
```

## Biến thể của ①: bản build production, không cần Docker

Dùng khi muốn thấy hành vi như production (code đã tối ưu, không hot reload) mà chưa cần container, chẳng hạn để bắt
lỗi chỉ xuất hiện sau `next build`. Hãy dừng `pnpm dev` trước, vì cách này cũng dùng cổng 3024. Hai zone chạy ở cổng
3100 và 3101 để không đụng cổng dev.

```bash
pnpm build
```

Rồi mở ba terminal, mỗi terminal một lệnh, theo đúng thứ tự:

```bash
pnpm --dir apps/blog exec next start -p 3101
```

```bash
BLOG_INTERNAL_URL=http://127.0.0.1:3101 pnpm --dir apps/shell exec next start -p 3100
```

```bash
ZONE_SHELL_URL=http://127.0.0.1:3100 ZONE_BLOG_URL=http://127.0.0.1:3101 pnpm gateway
```

Gateway phải in ra `dev gateway on http://localhost:3024 (shell -> http://127.0.0.1:3100, blog -> http://127.0.0.1:3101)`.
Kiểm tra bằng đúng lệnh smoke của cách ①:

```bash
pnpm smoke http://localhost:3024
```

Quên `BLOG_INTERNAL_URL` ở lệnh thứ hai thì shell sẽ đi lấy mảnh HTML ở cổng mặc định 3001, nơi không có gì chạy. Khi
đó `/horizontal` hiện `Latest posts is unavailable right now`, và smoke báo `FAIL` ở các phép kiểm của `/horizontal`.

Sửa code thì chạy lại `pnpm build` và khởi động lại hai lệnh `next start`. Dừng: bấm Ctrl+C ở cả ba terminal.

### Các biến môi trường

| Biến | Ai đọc | Mặc định | Dùng để |
|---|---|---|---|
| `PORT` | Gateway | `3024` | Đổi cổng của gateway, ví dụ `PORT=4024 pnpm gateway` |
| `ZONE_<TÊN>_URL` | Gateway | `http://127.0.0.1:<local>`, với cổng `local` lấy từ `routes.json` | Chỉ cho gateway biết zone đang chạy ở đâu |
| `BLOG_INTERNAL_URL` | Server của shell | `http://127.0.0.1:3001` | Nơi shell gọi thẳng để lấy mảnh HTML, không đi qua gateway |
| `APP_VERSION` | `/healthz` của mỗi zone | `dev` | Phiên bản mà `/healthz` báo |
| `MF_SHARE_LIKES` | Lệnh build module federation của blog | Dùng chung | Đặt `0` để thử bản remote *không* dùng chung likes-context: nút Like trên `/horizontal` bị tắt ([trang 4](04-chia-se-trang-thai.md)) |
| `NEXT_OUTPUT` | `next build` | Không đặt | Dockerfile đặt `standalone` khi build image. Đừng đặt khi chạy `next start` |

## Cách ②: Docker Compose, để thử container

Cách này chỉ cần Docker đang chạy: Node và pnpm nằm sẵn trong image. Kiến trúc và thứ tự khởi động có ở
[trang 5](05-container.md#docker-compose-cả-site-trên-máy).

### 1. Build và khởi động

```bash
docker compose up --build --wait
```

Lệnh này build ba image (`mfe-lite-k8s/shell:local`, `mfe-lite-k8s/blog:local`, `mfe-lite-k8s/gateway:local`), khởi
động shell và blog, đợi cả hai qua healthcheck `/healthz`, rồi mới khởi động gateway. Lệnh chỉ kết thúc khi cả ba
container đều `healthy`. Lần đầu sẽ lâu hơn, vì Docker phải tải image nền Node. Khi đã có image nền, build cả ba mất
khoảng 26 s.

Muốn xem log ngay trên terminal thì bỏ `--wait` (và bấm Ctrl+C để dừng):

```bash
docker compose up --build
```

### 2. Kiểm tra

```bash
docker compose ps
```

Cả ba service phải ở trạng thái `healthy`. Mở http://localhost:8080 rồi chạy smoke (cần Node và pnpm trên máy):

```bash
pnpm smoke http://localhost:8080
```

Xem log của một zone:

```bash
docker compose logs -f blog
```

### 3. Sửa code

Chạy lại `docker compose up --build --wait`. Chỉ những image có code thay đổi mới bị build lại, và bước cài dependency
được lấy từ cache nếu bạn không đổi dependency: sửa docs rồi build lại chỉ mất khoảng 13 s.

### 4. Thử tắt blog

```bash
docker compose stop blog
```

Gateway vẫn sống và trả 502 cho path của blog, còn `/horizontal` vẫn trả 200 với ô thay thế. Bật lại:

```bash
docker compose start blog
```

### 5. Đổi cổng và dừng

Cổng 8080 đã có chương trình khác dùng thì đổi cổng của gateway:

```bash
GATEWAY_PORT=9090 docker compose up --build --wait
```

Dừng và xoá container (image vẫn được giữ lại cho lần sau):

```bash
docker compose down
```

Container chạy bằng user không phải root, trên filesystem chỉ đọc. Đó là chủ ý, không phải lỗi
([trang 5](05-container.md#bảo-mật-container)).

## Cách ③: Kubernetes trên kind, để thử deploy

Trước khi bắt đầu, hãy nắm ba điều:

- **Cụm chạy image mà CI đã build từ nhánh `main`**, kéo về từ `ghcr.io`, chứ không chạy code trong thư mục của bạn.
  Một thay đổi chỉ tới được cụm khi đã được commit lên `main` ([trang 7](07-ci-cd-gitops.md)). Muốn thử code chưa commit
  trong container thì dùng cách ②.
- **Cần mạng**: `up.sh` kéo image node của kind, chart Helm của Envoy Gateway, metrics-server và Argo CD, rồi Argo CD đọc
  repo trên GitHub.
- Nếu bạn chạy từ một **fork**, hãy sửa `repoURL` trong `deploy/argocd` để trỏ về fork của bạn.

### 1. Dựng cụm

Mở Docker Desktop trước, rồi chạy:

```bash
deploy/kind/up.sh
```

Script tạo cụm `mfe-lite`, cài Envoy Gateway, metrics-server và Argo CD, tạo key cho object store, rồi giao việc còn
lại cho Argo CD ([trang 6](06-kubernetes.md#deploykindupsh-dựng-cụm-từ-đầu) có sơ đồ từng bước). Với cụm mới tinh,
lần đo gần nhất mất 234 s, phần lớn là thời gian tải image. Chạy lại `up.sh` trên cụm đang chạy là an toàn và nhanh hơn
nhiều. Khi xong, script in ra:

```text
ready: http://localhost:8081
```

### 2. Kiểm tra

```bash
pnpm smoke http://localhost:8081
```

```bash
kubectl get applications -n argocd
```

Mọi app (`platform`, `blog`, `shell`, `routes`) phải là `Synced` và `Healthy`. Ngay sau một lần rollout, một app zone
có thể báo `Degraded` trong khoảng một phút rồi tự trở lại `Healthy` ([trang 9](09-hoi-dap-su-co.md#những-cái-bẫy-đã-gặp)).

Giao diện Argo CD (user `admin`):

```bash
kubectl port-forward --namespace argocd service/argocd-server 8082:80
```

Lệnh trên giữ terminal để chuyển tiếp cổng. Mở http://localhost:8082, rồi lấy mật khẩu ở một terminal khác:

```bash
kubectl get secret argocd-initial-admin-secret --namespace argocd -o jsonpath='{.data.password}' | base64 --decode
```

Trong lúc cụm chạy, mỗi pull request mở có nhãn `preview` cũng chạy ở `http://pr-<số>.localhost:8081`
([trang 8](08-static-files-va-preview.md)).

### 3. Dừng

Lệnh dưới đây xoá toàn bộ cụm và mọi thứ trong đó. Lần sau chạy `up.sh` sẽ dựng lại từ đầu:

```bash
deploy/kind/down.sh
```

## Sự cố hay gặp

| Triệu chứng | Nguyên nhân | Cách xử lý |
|---|---|---|
| `Error: listen EADDRINUSE: address already in use :::3024` | Một gateway khác (hoặc lần `pnpm dev` trước) vẫn đang giữ cổng | `lsof -nP -iTCP:3024 -sTCP:LISTEN` để tìm PID rồi dừng tiến trình đó. Hoặc chạy gateway riêng với `PORT=4024 pnpm gateway` |
| Cổng 3000 hoặc 3001 đang bận | Shell và blog dùng cổng cố định: cổng `local` trong `routes.json` và cờ `--port` trong `package.json` của mỗi app | Giải phóng cổng (dùng `lsof` như trên). Đổi cổng thì phải sửa ở cả hai chỗ |
| Mở `localhost:3000`: `/blog` báo 404, Reactions không tải được | Bạn đang mở thẳng app shell, bỏ qua gateway | Mở http://localhost:3024 |
| 502 kèm dòng `The blog zone is not reachable at ...` | Gateway không gọi được zone đó | Zone chưa chạy hoặc đã dừng. Với ①, xem terminal của blog. Với ②, chạy `docker compose ps` |
| `/horizontal` hiện `Latest posts is unavailable right now` | Server của shell không lấy được mảnh HTML từ blog | Blog đã tắt, hoặc `BLOG_INTERNAL_URL` trỏ sai chỗ (hay gặp ở bản build production) |
| Sửa component Reactions mà không thấy thay đổi | Rsbuild chỉ build module federation một lần lúc khởi động | `pnpm --filter @mfe-lite/blog build:remote` rồi tải lại trang |
| Sửa `routes.json` mà gateway vẫn định tuyến như cũ | Gateway chỉ đọc bảng lúc khởi động | Dừng rồi chạy lại `pnpm dev` (hoặc `pnpm gateway`) |
| `Cannot connect to the Docker daemon` | Docker chưa chạy | Mở Docker Desktop, đợi nó báo đang chạy, rồi chạy lại lệnh |
| `up.sh` dừng vì `kubectl wait` hết giờ | Một app Argo CD chưa `Healthy` | `kubectl get applications -n argocd` để xem app nào, rồi đối chiếu [những cái bẫy đã gặp](09-hoi-dap-su-co.md#những-cái-bẫy-đã-gặp) |
| Gateway hoặc `pnpm smoke` lỗi ngay khi khởi động, không nhận file `.ts` hoặc `.mts` | Node quá cũ để chạy thẳng TypeScript | Chạy `node -v`, rồi chuyển sang Node 24 |

Trang lỗi mà không nằm trong bảng này thì dùng sơ đồ chẩn đoán ở [trang 9](09-hoi-dap-su-co.md#chẩn-đoán-nhanh-trang-không-hiện-như-mong-đợi).
Trước khi commit, chạy các lệnh kiểm tra ở [trang 9](09-hoi-dap-su-co.md#kiểm-tra-trước-khi-commit).

[← Hỏi đáp và sự cố](09-hoi-dap-su-co.md) · [Mục lục](README.md)
