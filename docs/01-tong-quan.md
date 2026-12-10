# 1. Tổng quan

[← Mục lục](README.md) · [Tiếp: Định tuyến →](02-dinh-tuyen.md)

## Dự án này làm gì?

Hai đội làm chung một website `localhost` nhưng **build và deploy riêng**:

- Đội **shell** làm trang chủ `/` và trang `/horizontal`.
- Đội **blog** làm `/blog` và `/docs`, và còn cung cấp hai "miếng ghép" để shell nhúng vào trang của mình.

Người dùng không biết có hai ứng dụng: chỉ một tên miền, một header, một số đếm ♥ dùng chung.

Dự án là bản chuyển từ [MFE Lite](https://github.com/vinhnguyen221b/mfe-lite) (chạy trên Vercel Microfrontends) sang
dạng **không phụ thuộc nền tảng**: chỉ có Next.js thuần, một gateway, container và Kubernetes. Nhờ vậy chạy được trên
AWS, Azure hay bất kỳ đâu.

## Các mảnh ghép trong repo

```mermaid
flowchart TB
  subgraph APPS["apps/ — hai ứng dụng Next.js 16, mỗi cái một Dockerfile, deploy riêng"]
    SH["apps/shell<br/>@mfe-lite/shell<br/>cổng 3000"]:::shell
    BL["apps/blog<br/>@mfe-lite/blog<br/>cổng 3001"]:::blog
  end

  subgraph PKGS["packages/ — code dùng chung, gộp vào lúc build"]
    UI["packages/ui<br/>Header, ZoneLink, badge,<br/>LikesProvider"]:::pkg
    RT["packages/routing<br/>routes.json, bộ so khớp,<br/>dev gateway, sinh HTTPRoute"]:::pkg
  end

  SH -->|import| UI
  SH -->|import| RT
  BL -->|import| UI
  BL -->|import| RT
  UI -->|import| RT

  classDef shell fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#0f172a
  classDef blog fill:#fef3c7,stroke:#d97706,stroke-width:2px,stroke-dasharray:6 4,color:#0f172a
  classDef pkg fill:#ffffff,stroke:#64748b,stroke-width:1px,color:#0f172a
  style APPS fill:#f8fafc,stroke:#94a3b8,color:#0f172a
  style PKGS fill:#f8fafc,stroke:#94a3b8,color:#0f172a
```

Mũi tên `import` nghĩa là "dùng code của". Vì cả hai app đều import `packages/ui` và `packages/routing`, một thay đổi
trong hai package này buộc **cả hai zone** phải build lại (xem [trang 7](07-ci-cd-gitops.md)).

| Thư mục | Vai trò ngắn gọn |
|---|---|
| `apps/shell` | Zone mặc định: `/`, `/horizontal`, `/healthz` và mọi path không zone nào nhận |
| `apps/blog` | Zone con: `/blog`, `/docs`, `/fragments/...`, file JS/CSS ở `/_zones/blog/...`, module federation ở `/_remotes/blog/...` |
| `packages/routing` | **Bảng định tuyến duy nhất** `routes.json` và mọi thứ đọc từ nó |
| `packages/ui` | Header, thanh menu, `ZoneLink`, badge "served by", bộ đếm Like |
| `deploy/` | Một Helm chart cho mọi zone, Gateway, route sinh tự động, giá trị theo môi trường, app Argo CD, cụm kind |
| `scripts/` | `smoke.mts` (20 phép kiểm), `load.mts` (tạo tải), `skew.mts` (file của bản cũ còn sống không?), hai script CI |

## Ba cách chạy, cùng một kiến trúc

Ở cả ba cách, trình duyệt chỉ nói chuyện với **một cổng duy nhất** (gateway). Chỉ có thứ đứng sau cổng là khác nhau.

```mermaid
flowchart LR
  subgraph DEV["① pnpm dev — tiến trình Node"]
    direction TB
    D0(["localhost:3024"]):::user --> DG["dev-gateway.ts"]:::infra
    DG --> DS["next dev :3000<br/>shell"]:::shell
    DG --> DB["next dev :3001<br/>blog"]:::blog
  end

  subgraph COMPOSE["② docker compose — container"]
    direction TB
    C0(["localhost:8080"]):::user --> CG["container gateway<br/>(cùng dev-gateway.ts)"]:::infra
    CG --> CS["container shell"]:::shell
    CG --> CB["container blog"]:::blog
  end

  subgraph KIND["③ kind — Kubernetes"]
    direction TB
    K0(["localhost:8081"]):::user --> KE["Envoy Gateway<br/>(HTTPRoute sinh từ routes.json)"]:::infra
    KE --> KS["pods shell ×2–4"]:::shell
    KE --> KB["pods blog ×2–4"]:::blog
    KE --> KO[("object store<br/>file tĩnh")]:::store
  end

  DEV ~~~ COMPOSE ~~~ KIND

  classDef user fill:#fae8ff,stroke:#a21caf,color:#1e1b4b
  classDef infra fill:#f1f5f9,stroke:#475569,stroke-width:2px,color:#0f172a
  classDef shell fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#0f172a
  classDef blog fill:#fef3c7,stroke:#d97706,stroke-width:2px,stroke-dasharray:6 4,color:#0f172a
  classDef store fill:#dcfce7,stroke:#16a34a,stroke-width:2px,color:#0f172a
```

| | ① `pnpm dev` | ② Docker Compose | ③ kind + Argo CD |
|---|---|---|---|
| Lệnh | `pnpm install && pnpm dev` | `docker compose up --build --wait` | `deploy/kind/up.sh` |
| Mở | http://localhost:3024 | http://localhost:8080 | http://localhost:8081 |
| Chạy code nào | Code đang sửa, có hot reload | Code đang sửa, đóng image | Image CI đã build từ `main` |
| Gateway | `dev-gateway.ts` (Node thuần) | Cùng file đó, trong container | Envoy Gateway |
| Dùng khi | Viết code | Thử container trước khi commit | Thử deploy, rollback, preview |

Hướng dẫn từng bước cho cả ba cách, kèm kết quả mong đợi và cách xử lý sự cố: [trang 10](10-chay-local.md).

Kiểm tra zone nào trả lời: mọi trang đều có header `x-mfe-zone` và badge ở góc header.

```bash
curl -sI localhost:3024/      | grep x-mfe-zone   # shell
curl -sI localhost:3024/docs  | grep x-mfe-zone   # blog
```

## Đã thay gì của Vercel?

```mermaid
flowchart LR
  subgraph V["Trên Vercel"]
    direction TB
    V1["microfrontends.json +<br/>lớp routing của Vercel"]
    V2["withMicrofrontends<br/>asset prefix /vc-ap-hash"]
    V3["remote-components"]
    V4["Vercel build + chạy"]
    V5["Skew protection"]
    V6["Preview mỗi nhánh"]
  end
  subgraph H["Ở đây"]
    direction TB
    H1["routes.json → dev gateway<br/>và HTTPRoute cho Envoy"]
    H2["assetPrefix: /_zones/blog<br/>(mẫu multi-zones của Next.js)"]
    H3["Mảnh HTML + Module Federation 2"]
    H4["Image mỗi zone, CI chỉ build<br/>zone đổi, Argo CD deploy từ Git"]
    H5["File tĩnh mọi bản trong<br/>object storage"]
    H6["Preview mỗi PR có nhãn<br/>pr-N.localhost:8081"]
  end
  V1 --> H1
  V2 --> H2
  V3 --> H3
  V4 --> H4
  V5 --> H5
  V6 --> H6
  style V fill:#f8fafc,stroke:#94a3b8,color:#0f172a
  style H fill:#f0fdf4,stroke:#16a34a,color:#0f172a
```

| Trên Vercel | Ở đây | Đọc thêm |
|---|---|---|
| `Link` của `@vercel/microfrontends` | `ZoneLink`: `next/link` trong cùng zone, `<a>` thường khi sang zone khác | [Trang 2](02-dinh-tuyen.md) |
| Proxy local cổng 3024 | Dev gateway cổng 3024, Node thuần, không thư viện | [Trang 2](02-dinh-tuyen.md) |
| `VERCEL_PROJECT_PRODUCTION_URL`... | Biến của mình: `BLOG_INTERNAL_URL`, `ZONE_<TÊN>_URL` | [Trang 5](05-container.md) |
| Rollback tức thì | Revert commit deploy | [Trang 7](07-ci-cd-gitops.md) |

## Lộ trình

```mermaid
flowchart LR
  P0["P0 ✔<br/>Spike local:<br/>bảng route, gateway,<br/>fragment, MF"]:::done
  P1["P1 ✔<br/>Docker:<br/>image mỗi zone,<br/>Compose"]:::done
  P2["P2 ✔<br/>Kubernetes kind:<br/>Helm, Envoy,<br/>NetworkPolicy"]:::done
  P3["P3 ✔<br/>CI/CD + GitOps:<br/>build zone đổi,<br/>Argo CD"]:::done
  P4["P4 ✔<br/>File tĩnh trong<br/>object storage,<br/>preview mỗi PR"]:::done
  P5["P5<br/>AWS EKS, Azure AKS<br/>bằng OpenTofu"]:::todo
  P6["P6<br/>Observability"]:::todo
  P0 --> P1 --> P2 --> P3 --> P4 --> P5 --> P6
  classDef done fill:#dcfce7,stroke:#16a34a,color:#0f172a
  classDef todo fill:#f8fafc,stroke:#94a3b8,stroke-dasharray:4 4,color:#475569
```

Phần chưa chuyển: remote ở một tên miền khác (bản Vercel có).

[← Mục lục](README.md) · [Tiếp: Định tuyến →](02-dinh-tuyen.md)
