# Tài liệu MFE Lite (bản tiếng Việt)

Bộ tài liệu này giải thích **MFE Lite without Vercel** từ con số 0: dự án là gì, một request đi qua những đâu, hai
ứng dụng ghép lại thành một trang ra sao, và code đi từ máy bạn tới cụm Kubernetes như thế nào. Mỗi trang có sơ đồ;
đọc sơ đồ trước, chữ sau.

> README tiếng Anh ở thư mục gốc ([../README.md](../README.md)) là bản tóm tắt kỹ thuật. Số liệu đo thật nằm trong
> [../EVIDENCE.md](../EVIDENCE.md). Bộ tài liệu này không thay chúng, mà giải thích lại cho dễ hiểu.

## Bức tranh trong một sơ đồ

```mermaid
flowchart LR
  U(["Trình duyệt"]):::user
  G{{"Gateway<br/>đọc routes.json:<br/>path này của zone nào?"}}:::infra

  subgraph SHELL["shell (zone mặc định)"]
    S1["/ (trang chủ)"]
    S2["/horizontal"]
    S3["mọi path<br/>không ai nhận"]
  end

  subgraph BLOG["blog (zone con)"]
    B1["/blog, /docs"]
    B2["/fragments/latest-posts<br/>(mảnh HTML)"]
    B3["/_remotes/blog/...<br/>(Module Federation)"]
  end

  U -->|"mọi request"| G
  G -->|"/blog, /docs, /fragments,<br/>/_zones/blog, /_remotes/blog"| B1
  G -->|"còn lại"| S1
  S2 -.->|"① server của shell<br/>lấy mảnh HTML"| B2
  U -.->|"② trình duyệt tải<br/>component tương tác"| B3

  classDef user fill:#fae8ff,stroke:#a21caf,color:#1e1b4b
  classDef infra fill:#f1f5f9,stroke:#475569,stroke-width:2px,color:#0f172a
  style SHELL fill:#eff6ff,stroke:#2563eb,stroke-width:2px,color:#0f172a
  style BLOG fill:#fffbeb,stroke:#d97706,stroke-width:2px,stroke-dasharray:6 4,color:#0f172a
```

- **Chia dọc (vertical):** gateway chọn *một* app cho mỗi request theo path. `/blog` thuộc blog, `/` thuộc shell.
- **Chia ngang (horizontal):** trang `/horizontal` của shell chứa hai ô do blog cung cấp: ① một mảnh HTML lấy ở server,
  ② một component React tải trong trình duyệt.

Quy ước màu trong mọi sơ đồ: **xanh dương, nét liền = shell**, **cam, nét đứt = blog**, xám = hạ tầng, xanh lá = kho
file tĩnh, tím = Git/CI.

## Đọc theo thứ tự

| # | Trang | Bạn sẽ hiểu |
|---|---|---|
| 1 | [Tổng quan](01-tong-quan.md) | Dự án gồm những gì, chạy theo 3 cách nào, đã thay gì của Vercel |
| 2 | [Định tuyến theo path](02-dinh-tuyen.md) | `routes.json`, luật khớp prefix, gateway, `ZoneLink`, asset prefix |
| 3 | [Một trang, hai ứng dụng](03-mot-trang-hai-ung-dung.md) | Mảnh HTML + shadow DOM, Module Federation, khi blog sập thì sao |
| 4 | [Chia sẻ trạng thái](04-chia-se-trang-thai.md) | Nút Like của blog cập nhật header của shell bằng cách nào |
| 5 | [Container](05-container.md) | Dockerfile 3 tầng, Compose, bảo mật container |
| 6 | [Kubernetes](06-kubernetes.md) | Namespace, Gateway, HTTPRoute, Helm chart, NetworkPolicy, rollout |
| 7 | [CI/CD và GitOps](07-ci-cd-gitops.md) | Chỉ build zone bị đổi, Argo CD triển khai từ Git, rollback bằng revert |
| 8 | [File tĩnh và preview](08-static-files-va-preview.md) | Vì sao deploy làm hỏng trang đang mở, cách object storage sửa, preview cho mỗi PR |
| 9 | [Hỏi đáp và sự cố](09-hoi-dap-su-co.md) | Các câu hỏi hay gặp, những cái bẫy đã gặp khi làm |
| 10 | [Chạy trên máy, từng bước](10-chay-local.md) | Cài gì, chạy bằng `pnpm dev`, Compose hay kind, kết quả mong đợi, sửa code lúc đang chạy, sự cố hay gặp |

Đọc nhanh trong 10 phút: trang 1, 2 và 3. Muốn chạy thử ngay: trang 10. Muốn vận hành cụm: trang 6, 7, 8.

## Thuật ngữ

| Thuật ngữ | Nghĩa trong dự án này |
|---|---|
| **Microfrontend (MFE)** | Chia một website cho nhiều đội, mỗi đội build và deploy phần của mình độc lập, người dùng vẫn thấy một site |
| **Zone** | Một ứng dụng Next.js sở hữu một nhóm path. Ở đây có 2 zone: `shell` và `blog` |
| **Zone mặc định (default zone)** | Zone nhận mọi path mà không zone nào khác nhận: `shell` |
| **Zone con (child zone)** | Zone chỉ nhận các prefix được khai báo: `blog` |
| **Gateway** | Reverse proxy đứng trước mọi zone, chọn zone theo path. Lúc dev là `dev-gateway.ts`, trên cụm là Envoy Gateway |
| **Prefix** | Đầu path, ví dụ `/blog`. Khớp theo từng đoạn (`/blog/abc` khớp, `/blogroll` không) |
| **Asset prefix** | Thư mục riêng cho JS/CSS của một zone (`/_zones/blog/_next/...`) để không đụng `/_next/...` của shell |
| **Mảnh HTML (HTML fragment)** | Một mẩu HTML mà zone khác trả qua HTTP; server của trang chủ nhà nhúng nó vào |
| **Shadow DOM** | Vùng DOM tách biệt CSS; mảnh HTML nằm trong đó nên CSS hai bên không lẫn |
| **Module Federation (MF)** | Cơ chế cho trình duyệt tải code của app khác lúc chạy và render trong cây React của app chủ |
| **Host / Remote** | Host là app tải module (shell); remote là app cung cấp module (blog) |
| **Shared module** | Module mà host và remote dùng chung *một bản*: `react`, `react/jsx-runtime`, `@mfe-lite/ui/likes-context` |
| **kind** | "Kubernetes in Docker": một cụm Kubernetes chạy trong Docker trên máy bạn |
| **Gateway API, HTTPRoute** | API chuẩn của Kubernetes để khai báo "path nào đi tới Service nào" |
| **Helm chart, values** | Mẫu manifest Kubernetes; mỗi zone điền mẫu bằng file values của mình |
| **GitOps, Argo CD** | Git là nguồn sự thật; Argo CD liên tục kéo cụm về đúng trạng thái trong Git |
| **Sync wave** | Thứ tự Argo CD áp dụng các app: wave 0 trước, wave 1 sau... |
| **PreSync hook** | Việc Argo CD chạy *trước* khi đổi tài nguyên chính, ở đây là Job upload file tĩnh |
| **Version skew** | Trang mở từ bản cũ xin file của bản cũ sau khi server đã lên bản mới |
| **Preview** | Một bản chạy riêng của một pull request, ở `http://pr-<số>.localhost:8081` |
