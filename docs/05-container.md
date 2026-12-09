# 5. Container

[← Chia sẻ trạng thái](04-chia-se-trang-thai.md) · [Mục lục](README.md) · [Tiếp: Kubernetes →](06-kubernetes.md)

**Ý chính:** mỗi zone một image, build từ Dockerfile **trong thư mục của chính zone đó** (`apps/shell/Dockerfile`,
`apps/blog/Dockerfile`), nên đội sở hữu zone cũng sở hữu cách build. Cấu hình đọc lúc chạy, nên **một image chạy được
ở mọi môi trường**.

## Dockerfile của một zone: 3 tầng

Mọi image đều build từ **thư mục gốc repo** (để thấy các workspace package), ví dụ
`docker build -f apps/blog/Dockerfile -t mfe-lite-k8s/blog:local .`

```mermaid
flowchart TB
  CTX["Build context = cả repo"]:::src

  subgraph S0["base — node:24.23.0-alpine3.25 (pin theo digest)"]
    B0["corepack enable → pnpm đúng phiên bản trong package.json"]
  end

  subgraph S1["① prune"]
    P1["turbo prune @mfe-lite/blog --docker<br/>chỉ giữ blog + package nó dùng"]
    P2["out/json: package.json + lockfile rút gọn"]
    P3["out/full: mã nguồn"]
    P1 --> P2
    P1 --> P3
  end

  subgraph S2["② build"]
    I1["COPY out/json → pnpm install --frozen-lockfile<br/>(cache mount; layer dùng lại tới khi dependency đổi)"]
    I2["COPY out/full"]
    I3["NEXT_OUTPUT=standalone<br/>turbo run build --filter=@mfe-lite/blog<br/>(blog: rsbuild build → next build)"]
    I1 --> I2 --> I3
  end

  subgraph S3["③ runtime — cùng base, KHÔNG có công cụ build"]
    R1["xoá npm, npx, corepack, yarn"]
    R2["COPY .next/standalone (server tự đủ)<br/>COPY .next/static<br/>COPY public/ (chỉ blog: CSS mảnh + remote MF)"]
    R3["ENV APP_VERSION (cuối cùng, để /healthz báo)<br/>USER node · CMD node apps/blog/server.js"]
    R1 --> R2 --> R3
  end

  CTX --> S1
  S0 -.-> S1
  S0 -.-> S2
  P2 --> I1
  P3 --> I2
  I3 -->|"chỉ kết quả build"| R2

  classDef src fill:#f1f5f9,stroke:#475569,color:#0f172a
  style S0 fill:#f8fafc,stroke:#94a3b8,color:#0f172a
  style S1 fill:#eff6ff,stroke:#2563eb,color:#0f172a
  style S2 fill:#fffbeb,stroke:#d97706,color:#0f172a
  style S3 fill:#f0fdf4,stroke:#16a34a,stroke-width:2px,color:#0f172a
```

Vì sao tách `out/json` và `out/full`? Docker cache theo từng layer. Bước cài dependency chỉ thấy các `package.json` và
lockfile, nên sửa code mà không đổi dependency thì layer cài đặt được **dùng lại**. Đã đo: rebuild sau khi sửa docs,
cả hai bước install đều `CACHED`, tổng khoảng 13 giây.

Image của **gateway** (`packages/routing/Dockerfile`) đơn giản hơn: base Node + đúng 4 file (`package.json`,
`routes.json`, `match.ts`, `dev-gateway.ts`). Node 24 chạy thẳng TypeScript, không cần build.

| Image | Dung lượng (nén) | Thêm so với base | Bên trong |
|---|---|---|---|
| `mfe-lite-k8s/shell` | 75 MB | 13 MB | Server standalone, `.next/static` |
| `mfe-lite-k8s/blog` | 75 MB | 13 MB | Như trên, thêm `public/` có `_remotes/blog` và CSS của mảnh |
| `mfe-lite-k8s/gateway` | 62 MB | 28 KB | 4 file kể trên |

## Một zone đổi, image zone kia không đổi

Mỗi image chỉ chứa zone của nó (nhờ `turbo prune`). Đã kiểm: thêm một dòng vào `apps/blog/lib-posts.ts`, các layer
của blog đổi, còn layer và thời điểm tạo của image shell và gateway giữ nguyên hoàn toàn.

## Docker Compose: cả site trên máy

```mermaid
flowchart LR
  U(["Trình duyệt<br/>localhost:8080"]):::user

  subgraph NET["Mạng nội bộ của Compose — chỉ gateway mở cổng ra ngoài"]
    GW["gateway<br/>container :3024<br/>ZONE_SHELL_URL=http://shell:3000<br/>ZONE_BLOG_URL=http://blog:3001"]:::infra
    SH["shell<br/>:3000<br/>BLOG_INTERNAL_URL=http://blog:3001"]:::shell
    BL["blog<br/>:3001"]:::blog
  end

  U -->|"8080 → 3024"| GW
  GW -->|"path của shell"| SH
  GW -->|"path của blog"| BL
  SH -->|"fetch mảnh HTML<br/>(gọi thẳng, không qua gateway)"| BL

  classDef user fill:#fae8ff,stroke:#a21caf,color:#1e1b4b
  classDef infra fill:#f1f5f9,stroke:#475569,stroke-width:2px,color:#0f172a
  classDef shell fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#0f172a
  classDef blog fill:#fef3c7,stroke:#d97706,stroke-width:2px,stroke-dasharray:6 4,color:#0f172a
  style NET fill:#f8fafc,stroke:#94a3b8,color:#0f172a
```

Thứ tự khởi động và kiểm tra sức khoẻ:

```mermaid
sequenceDiagram
  participant DC as docker compose up --wait
  participant SH as shell
  participant BL as blog
  participant GW as gateway
  DC->>SH: khởi động
  DC->>BL: khởi động
  loop mỗi 1 s trong lúc khởi động, sau đó mỗi 10 s
    DC->>SH: healthcheck: fetch 127.0.0.1:3000/healthz
    DC->>BL: healthcheck: fetch 127.0.0.1:3001/healthz
  end
  Note over SH,BL: cả hai healthy (depends_on: service_healthy)
  DC->>GW: khởi động
  DC->>GW: healthcheck: chỉ kiểm tra cổng 3024 có nhận kết nối
  Note over DC: --wait trả về khi cả 3 healthy
```

- **`/healthz` không gọi zone khác.** Zone này sập không làm healthcheck của zone kia đỏ theo.
- **Healthcheck của gateway không hỏi các zone:** zone sập là chuyện sức khoẻ của zone, không phải của gateway. Tắt
  blog sau khi chạy, gateway vẫn sống và trả 502 cho path của blog.

## Bảo mật container

```mermaid
flowchart LR
  subgraph C["Mỗi container"]
    direction TB
    A["user node (uid 1000),<br/>không phải root"]
    B["filesystem gốc chỉ đọc<br/>(read_only)"]
    D["bỏ mọi Linux capability<br/>(cap_drop: ALL)"]
    E["no-new-privileges"]
    F["tmpfs trong RAM cho<br/>.next/cache và /tmp"]
    G["không npm, npx, corepack, yarn<br/>trong image chạy"]
  end
  style C fill:#f0fdf4,stroke:#16a34a,color:#0f172a
```

Trên Kubernetes, security context của Helm chart yêu cầu y hệt ([trang 6](06-kubernetes.md)). Quét bằng Grype: không
có lỗ hổng mức critical; xoá npm loại bỏ 28 lỗ hổng trong các dependency đóng kèm của nó.

## Cấu hình đọc lúc chạy

| Biến | Ai đọc | Giá trị ví dụ |
|---|---|---|
| `PORT` | Mỗi zone, gateway | `3000`, `3001`, `3024` |
| `BLOG_INTERNAL_URL` | Server của shell (lấy mảnh HTML) | `http://blog:3001` (Compose), `http://blog.mfe-blog.svc.cluster.local` (kind), `http://blog` (preview) |
| `ZONE_<TÊN>_URL` | Gateway | `ZONE_BLOG_URL=http://blog:3001` |
| `APP_VERSION` | `/healthz` (build arg, ghi vào image) | SHA của commit |

**Dừng an toàn:** server Next.js thoát ngay khi nhận `SIGTERM`; gateway ngừng nhận kết nối mới và đợi request đang
chạy xong. Trên Kubernetes có thêm 5 giây `preStop` để gateway gỡ pod ra trước ([trang 6](06-kubernetes.md)).

[← Chia sẻ trạng thái](04-chia-se-trang-thai.md) · [Mục lục](README.md) · [Tiếp: Kubernetes →](06-kubernetes.md)
