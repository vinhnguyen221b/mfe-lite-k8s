# 2. Định tuyến theo path (chia dọc)

[← Tổng quan](01-tong-quan.md) · [Mục lục](README.md) · [Tiếp: Một trang, hai ứng dụng →](03-mot-trang-hai-ung-dung.md)

**Ý chính:** có đúng **một bảng** nói path nào thuộc zone nào. Gateway, link trong trang, route Kubernetes và test
đều đọc cùng bảng đó, nên không bao giờ lệch nhau.

## Bảng định tuyến: `packages/routing/routes.json`

```json
{
  "defaultZone": "shell",
  "zones": {
    "shell": { "local": 3000, "staticPrefixes": ["/_next/static"] },
    "blog": {
      "local": 3001,
      "pathPrefixes": ["/blog", "/docs", "/fragments", "/_zones/blog", "/_remotes/blog"],
      "staticPrefixes": ["/_zones/blog/_next/static", "/_remotes/blog/static"]
    }
  }
}
```

| Trường | Ý nghĩa |
|---|---|
| `defaultZone` | Zone nhận mọi path không ai nhận. Không được khai báo `pathPrefixes` |
| `local` | Cổng `next dev` của zone, dev gateway dùng khi chạy local |
| `pathPrefixes` | Các prefix zone này sở hữu |
| `staticPrefixes` | Thư mục chỉ chứa file có hash trong tên (không bao giờ đổi). Trên cụm, gateway gửi chúng tới object storage ([trang 8](08-static-files-va-preview.md)) |

### Ai đọc bảng này?

```mermaid
flowchart LR
  RJ[("routes.json")]:::table

  RJ --> M["match.ts<br/>createRouter, validateRoutes"]:::pkg
  M --> DG["dev-gateway.ts<br/>pnpm dev, Compose"]:::infra
  M --> ZL["ZoneLink<br/>link trong header"]:::pkg
  RJ --> GEN["pnpm routes:k8s<br/>(gateway-api.ts)"]:::pkg
  GEN --> RY["deploy/platform/routes.yaml<br/>HTTPRoute cho Envoy"]:::infra
  GEN --> PY["deploy/charts/preview/<br/>templates/routes.yaml"]:::infra
  RJ --> T["routing.test.ts<br/>fail nếu file sinh ra lệch bảng"]:::test
  RJ --> CI["affected-zones.mts<br/>danh sách zone cho CI"]:::git

  classDef table fill:#fef9c3,stroke:#ca8a04,stroke-width:2px,color:#0f172a
  classDef pkg fill:#ffffff,stroke:#64748b,color:#0f172a
  classDef infra fill:#f1f5f9,stroke:#475569,color:#0f172a
  classDef test fill:#fee2e2,stroke:#dc2626,color:#0f172a
  classDef git fill:#ede9fe,stroke:#7c3aed,color:#0f172a
```

Muốn thêm một prefix cho blog: sửa `routes.json`, chạy `pnpm routes:k8s`, commit cả hai file. Quên chạy lệnh thì
`pnpm test` báo lỗi.

## Luật so khớp: theo từng đoạn path

Một prefix khớp khi path **bằng** nó hoặc **bắt đầu bằng nó cộng dấu `/`**. Giống hệt `PathPrefix` trong Kubernetes
Gateway API.

```mermaid
flowchart TD
  IN["Path đến, ví dụ /blog/hello-world"] --> Q1{"Có prefix p nào mà<br/>path == p<br/>hoặc path bắt đầu bằng p + '/' ?"}
  Q1 -->|"có: /blog"| Z1["zone sở hữu p<br/>→ blog"]:::blog
  Q1 -->|"không"| Z2["defaultZone<br/>→ shell"]:::shell

  classDef shell fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#0f172a
  classDef blog fill:#fef3c7,stroke:#d97706,stroke-width:2px,stroke-dasharray:6 4,color:#0f172a
```

| Path | Zone | Vì sao |
|---|---|---|
| `/` | shell | Không prefix nào khớp |
| `/horizontal` | shell | Không prefix nào khớp |
| `/blog` | blog | Bằng đúng `/blog` |
| `/blog/hello-world` | blog | Bắt đầu bằng `/blog/` |
| `/blogroll` | **shell** | `/blogroll` không bắt đầu bằng `/blog/`: khớp theo đoạn, không theo chữ |
| `/docs/routing` | blog | Bắt đầu bằng `/docs/` |
| `/fragments/latest-posts.css` | blog | Bắt đầu bằng `/fragments/` |
| `/_next/static/chunks/a.js` | shell | JS/CSS của shell (trên cụm: object store) |
| `/_zones/blog/_next/static/chunks/a.js` | blog | JS/CSS của blog (trên cụm: object store) |
| `/_remotes/blog/mf-manifest.json` | blog | Manifest của Module Federation |
| `/healthz` | shell | Qua gateway thì `/healthz` là của shell; probe gọi thẳng cổng từng container |

Khi nạp bảng, `validateRoutes` từ chối ngay những bảng mơ hồ:

- `defaultZone` không có trong `zones`, hoặc zone mặc định lại khai báo prefix.
- Prefix sai dạng: phải bắt đầu bằng `/`, không có `/` ở cuối, không có ký tự đại diện.
- Hai prefix chồng nhau, ví dụ `/blog` và `/blog/admin` thuộc hai zone khác nhau.
- Một `staticPrefix` nằm ngoài các path của chính zone đó.

## Đường đi của một request (lúc dev)

```mermaid
sequenceDiagram
  autonumber
  participant B as Trình duyệt
  participant G as dev gateway :3024
  participant S as shell :3000
  participant BL as blog :3001

  B->>G: GET /docs/routing
  Note over G: zoneFor("/docs/routing") = "blog"<br/>upstream = ZONE_BLOG_URL<br/>hoặc http://127.0.0.1:3001
  G->>BL: GET /docs/routing<br/>+ x-forwarded-host, -proto, -for
  Note over BL: proxy.ts gắn x-mfe-zone: blog
  BL-->>G: 200 HTML
  G-->>B: 200 HTML (x-mfe-zone: blog)

  B->>G: GET /horizontal
  Note over G: không prefix nào khớp → shell
  G->>S: GET /horizontal
  S-->>G: 200 HTML (x-mfe-zone: shell)
  G-->>B: 200 HTML

  B->>G: GET /blog (lúc blog đã tắt)
  G-xBL: kết nối thất bại
  G-->>B: 502 "The blog zone is not reachable at ..."
```

Dev gateway (`packages/routing/scripts/dev-gateway.ts`) chỉ khoảng 80 dòng Node, không thư viện ngoài:

- Chuyển cả WebSocket (hot reload của `next dev`) tới đúng zone theo path.
- Nhận `SIGTERM` thì ngừng nhận kết nối mới, chờ request đang chạy xong rồi thoát (tối đa 8 giây), hợp với container.
- `ZONE_<TÊN>_URL` ghi đè địa chỉ zone, ví dụ Compose dùng `ZONE_BLOG_URL=http://blog:3001`.

## Hai zone cùng là Next.js: tránh đụng `/_next`

Mỗi app Next.js mặc định phục vụ JS/CSS ở `/_next/...`. Nếu cả hai cùng dùng, gateway không biết gửi file đi đâu.
Cách giải: blog đặt `assetPrefix: "/_zones/blog"` trong `next.config.ts`, và `routes.json` giao `/_zones/blog` cho blog.

```mermaid
flowchart LR
  subgraph PS["Trang /horizontal (shell)"]
    A1["&lt;script src=/_next/static/chunks/main.js&gt;"]
  end
  subgraph PB["Trang /blog (blog)"]
    A2["&lt;script src=/_zones/blog/_next/static/chunks/main.js&gt;"]
  end
  A1 -->|"/_next → shell"| S["shell"]:::shell
  A2 -->|"/_zones/blog → blog"| BL["blog"]:::blog
  style PS fill:#eff6ff,stroke:#2563eb,color:#0f172a
  style PB fill:#fffbeb,stroke:#d97706,stroke-dasharray:6 4,color:#0f172a
  classDef shell fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#0f172a
  classDef blog fill:#fef3c7,stroke:#d97706,stroke-width:2px,stroke-dasharray:6 4,color:#0f172a
```

Blog **không** dùng `basePath`: các trang vẫn ở `/blog`, `/docs`, chỉ file framework đổi chỗ.

## `proxy.ts` của mỗi zone chỉ làm một việc

Gateway quyết định zone **trước khi** code app nào chạy. `proxy.ts` (middleware của Next.js 16) của mỗi zone chỉ gắn
header `x-mfe-zone`. Matcher của shell loại trừ mọi prefix của blog, để kể cả khi chạy shell không qua gateway, nó
cũng không tự nhận path của blog. Test kiểm tra matcher này khớp với `routes.json`.

## `ZoneLink`: link biết bảng định tuyến

Trong một zone, `next/link` chuyển trang phía client (không tải lại). Nhưng nếu shell dùng `next/link` tới `/blog`,
shell sẽ đi hỏi **chính nó** dữ liệu trang `/blog`, trang mà nó không có. `ZoneLink` (`packages/ui/src/zone-link.tsx`)
chọn đúng loại link:

```mermaid
flowchart TD
  L["&lt;ZoneLink href zone='shell'&gt;"] --> Q1{"href là path nội bộ?<br/>(bắt đầu bằng '/' nhưng không '//')"}
  Q1 -->|không, link ngoài| A["&lt;a href&gt; thường"]
  Q1 -->|có| Q2{"zoneFor(path) ==<br/>zone đang render?"}
  Q2 -->|"có (vd /horizontal)"| N["next/link<br/>chuyển trang phía client,<br/>giữ state React"]:::same
  Q2 -->|"không (vd /blog)"| A2["&lt;a href&gt; thường<br/>tải trang mới, gateway<br/>gửi tới zone blog"]:::cross
  classDef same fill:#dcfce7,stroke:#16a34a,color:#0f172a
  classDef cross fill:#fef3c7,stroke:#d97706,color:#0f172a
```

Hệ quả: đi giữa các trang trong cùng zone thì nhanh và mượt; **qua ranh giới zone luôn là tải trang đầy đủ**. Đây là
cái giá của chia dọc, và là lý do bộ đếm Like phải lưu vào `localStorage` ([trang 4](04-chia-se-trang-thai.md)).

## Trên Kubernetes: bảng biến thành HTTPRoute

`pnpm routes:k8s` sinh `deploy/platform/routes.yaml`: mỗi zone một HTTPRoute trong namespace của zone, cộng một
HTTPRoute cho file tĩnh. Zone mặc định nhận prefix `/`. Gateway API chọn **prefix dài nhất** khớp, nên `/` chỉ bắt được
những gì không ai nhận, đúng luật của `match.ts`.

```mermaid
flowchart LR
  subgraph RJ["routes.json"]
    direction TB
    R1["shell: mặc định<br/>static /_next/static"]
    R2["blog: /blog /docs /fragments<br/>/_zones/blog /_remotes/blog<br/>static /_zones/blog/_next/static,<br/>/_remotes/blog/static"]
  end

  subgraph YAML["deploy/platform/routes.yaml"]
    direction TB
    H1["HTTPRoute shell (ns mfe-shell)<br/>PathPrefix / → Service shell:80"]:::shell
    H2["HTTPRoute blog (ns mfe-blog)<br/>5 PathPrefix → Service blog:80"]:::blog
    H3["HTTPRoute static-files (ns mfe-static)<br/>3 PathPrefix, rewrite thành /static&lt;prefix&gt;<br/>→ Service object-store:80"]:::store
  end

  R1 --> H1
  R2 --> H2
  R1 --> H3
  R2 --> H3

  classDef shell fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#0f172a
  classDef blog fill:#fef3c7,stroke:#d97706,stroke-width:2px,stroke-dasharray:6 4,color:#0f172a
  classDef store fill:#dcfce7,stroke:#16a34a,stroke-width:2px,color:#0f172a
```

Ví dụ "prefix dài nhất thắng" với path `/_zones/blog/_next/static/chunks/a.js`:

| Route có prefix khớp | Độ dài prefix | Kết quả |
|---|---|---|
| shell: `/` | 1 | thua |
| blog: `/_zones/blog` | 12 | thua |
| static-files: `/_zones/blog/_next/static` | 25 | **thắng** → object store, đường dẫn thành `/static/_zones/blog/_next/static/chunks/a.js` |

Các path khác dưới `/_zones/blog` (ngoài `/_zones/blog/_next/static`) vẫn tới blog.

[← Tổng quan](01-tong-quan.md) · [Mục lục](README.md) · [Tiếp: Một trang, hai ứng dụng →](03-mot-trang-hai-ung-dung.md)
