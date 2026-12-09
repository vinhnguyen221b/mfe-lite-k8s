# 3. Một trang, hai ứng dụng (chia ngang)

[← Định tuyến](02-dinh-tuyen.md) · [Mục lục](README.md) · [Tiếp: Chia sẻ trạng thái →](04-chia-se-trang-thai.md)

**Ý chính:** trang `/horizontal` do **shell** render, nhưng có hai ô do **blog** làm và deploy riêng. Blog deploy bản
mới thì lần tải trang sau đã thấy, shell không cần build lại. Hai ô dùng hai kỹ thuật khác nhau, vì mỗi kỹ thuật có
điểm mạnh riêng.

## Trang trông như thế nào

```mermaid
flowchart TB
  subgraph PAGE["/horizontal — một trang HTML, shell render"]
    direction TB
    HD["① Header của shell: menu, badge zone, ♥ đếm Like"]:::shell
    subgraph SLOT1["② Ô Latest posts — MẢNH HTML từ blog"]
      F["Danh sách bài viết, nằm trong shadow root, CSS riêng"]:::blog
    end
    subgraph SLOT2["③ Ô Reactions — MODULE FEDERATION từ blog"]
      R["Nút ♥ Like<br/>code của blog, chạy trong React của shell"]:::blog
    end
    P["④ Bảng 'Shared like count' của shell<br/>(nằm cạnh ô ③ trên trang)"]:::shell
    HD ~~~ F
    F ~~~ R
    R <-. "cùng một React context" .-> P
  end

  style PAGE fill:#eff6ff,stroke:#2563eb,stroke-width:2px,color:#0f172a
  style SLOT1 fill:#fffbeb,stroke:#d97706,stroke-dasharray:6 4,color:#0f172a
  style SLOT2 fill:#fffbeb,stroke:#d97706,stroke-dasharray:6 4,color:#0f172a
  classDef shell fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#0f172a
  classDef blog fill:#fef3c7,stroke:#d97706,stroke-width:2px,stroke-dasharray:6 4,color:#0f172a
```

## Hai kỹ thuật, so sánh nhanh

| | Ô 1: Mảnh HTML | Ô 2: Module Federation |
|---|---|---|
| Ai lấy nội dung | **Server** của shell, lúc render trang | **Trình duyệt**, sau khi trang tải xong |
| Có trong HTML đầu tiên? | Có, hiện ngay cả khi chưa có JS | Không, ban đầu là chữ "Loading Reactions…" |
| Tương tác được? | Không (chỉ HTML và link) | Có (nút bấm, state) |
| Dùng chung runtime? | Không | Có: cùng một React, cùng `likes-context` |
| CSS | Cách ly trong shadow DOM | Dùng stylesheet chung của shell |
| Blog sập thì | Server hiện thông báo thay thế | Error boundary hiện thông báo thay thế |
| Hợp với | Nội dung tĩnh: danh sách, banner | Widget tương tác: nút, giỏ hàng |

## Toàn bộ quá trình tải trang

```mermaid
sequenceDiagram
  autonumber
  actor U as Người dùng
  participant BR as Trình duyệt
  participant G as Gateway
  participant S as shell (server)
  participant BL as blog (server)

  U->>BR: mở /horizontal
  BR->>G: GET /horizontal
  G->>S: không prefix nào khớp → shell
  rect rgb(239, 246, 255)
    Note over S,BL: Ô 1 — mảnh HTML, phía server
    S->>BL: GET /fragments/latest-posts<br/>(BLOG_INTERNAL_URL, no-store, timeout 1,5 s)
    BL-->>S: HTML + link tới latest-posts.css
  end
  S-->>BR: HTML trang. Ô 1 bọc trong template shadowrootmode="open".<br/>Ô 2 chỉ là "Loading Reactions…"
  Note over BR: Bộ phân tích HTML tự dựng shadow root:<br/>danh sách bài viết hiện ngay, chưa cần JS
  BR->>G: GET /fragments/latest-posts.css
  G->>BL: (path /fragments → blog)
  BR->>BR: tải JS của shell, hydrate React
  rect rgb(255, 251, 235)
    Note over BR,BL: Ô 2 — Module Federation, phía trình duyệt
    BR->>G: GET /_remotes/blog/mf-manifest.json
    G->>BL: (path /_remotes/blog → blog)
    BL-->>BR: manifest: entry, module "./Reactions", shared
    BR->>G: GET /_remotes/blog/static/js/blog.[hash].js (entry)<br/>và .../async/__federation_expose_Reactions.[hash].js
    G->>BL: (trên cụm: object store, xem trang 8)
    BR->>BR: render blog/Reactions trong cây React của shell,<br/>dùng React và likes-context của shell
  end
  BR-->>U: trang đầy đủ, nút Like bấm được
```

## Ô 1: Mảnh HTML (HTML fragment)

**Phía blog** — `apps/blog/app/fragments/latest-posts/route.ts` trả về HTML thuần:

```html
<link rel="stylesheet" href="/fragments/latest-posts.css">
<section class="remote" data-remote="latest-posts">
  <div class="remote-head"><h2>Latest posts</h2> ...badge "served by: blog"...</div>
  <ul class="posts"><li><a href="/blog/hello-world">Hello, world</a>...</li></ul>
  <a href="/blog">All posts →</a>
</section>
```

Hợp đồng giữa hai đội chỉ gồm: **URL, cấu trúc HTML, và các biến CSS** (màu, font) của trang. Không cần chung
framework, không cần chung phiên bản React.

**Phía shell** — `FragmentSlot` (server component) lấy HTML rồi đưa cho `ShadowFragment`:

```mermaid
flowchart TD
  A["FragmentSlot chạy trên server"] --> B["fetch BLOG_INTERNAL_URL + /fragments/latest-posts<br/>cache: no-store, AbortSignal.timeout(1500)"]
  B --> C{"Kết quả?"}
  C -->|"200 OK"| D["ShadowFragment: render<br/>&lt;div&gt;&lt;template shadowrootmode=open&gt;HTML&lt;/template&gt;&lt;/div&gt;"]:::ok
  C -->|"lỗi, chậm hơn 1,5 s,<br/>hoặc status khác 2xx"| E["Thông báo: Latest posts is unavailable<br/>right now. Phần còn lại không ảnh hưởng."]:::fail
  D --> F["Trình duyệt: parser dựng shadow root<br/>→ CSS của mảnh và CSS trang tách nhau"]
  D --> G["Sau khi chuyển trang phía client:<br/>React không dựng được shadow root từ innerHTML<br/>→ useLayoutEffect tự attachShadow và điền HTML"]
  classDef ok fill:#dcfce7,stroke:#16a34a,color:#0f172a
  classDef fail fill:#fee2e2,stroke:#dc2626,color:#0f172a
```

- `BLOG_INTERNAL_URL` là địa chỉ **nội bộ** của blog: `http://blog:3001` trong Compose,
  `http://blog.mfe-blog.svc.cluster.local` trên cụm. Request không đi ra ngoài, không cần CORS.
- Biến được đọc **lúc chạy**, không đóng cứng vào bản build, nên một image chạy được ở mọi môi trường.
- Trang `/horizontal` có `dynamic = "force-dynamic"`: render lại mỗi request, nên bài mới của blog hiện ngay ở lần
  tải sau. Ô 1 nằm trong `<Suspense>`, phần còn lại của trang không phải chờ blog.
- Link trong mảnh là `<a>` thường: bấm vào là tải trang mới, gateway đưa tới blog.

## Ô 2: Module Federation

Blog build **hai thứ** từ cùng mã nguồn: trang web bằng Next.js, và một "remote" bằng Rsbuild (`rsbuild.config.mts`)
ghi vào `public/_remotes/blog/`. Shell không dùng plugin bundler nào cho federation; nó chỉ chạy **runtime** của
Module Federation trong trình duyệt (`apps/shell/app/horizontal/federation.ts`).

```mermaid
flowchart TB
  subgraph BUILD["Lúc build blog: pnpm build = rsbuild build → next build"]
    SRC["remote/reactions-card.tsx"] --> RS["Rsbuild + plugin MF<br/>name: blog, exposes ./Reactions"]
    RS --> OUT["public/_remotes/blog/<br/>mf-manifest.json<br/>static/js/blog.[hash].js (entry)<br/>static/js/async/__federation_expose_Reactions.[hash].js"]
  end
  subgraph RUN["Lúc chạy, trong trình duyệt (shell)"]
    FS["FederatedSlot<br/>next/dynamic, ssr: false"] --> LR["loadRemoteComponent('blog/Reactions')"]
    LR --> CI["createInstance<br/>remotes: blog → /_remotes/blog/mf-manifest.json<br/>shared: react, react/jsx-runtime, likes-context"]
    CI --> LD["loadRemote → module.default"]
    LD --> SB["SlotBoundary (error boundary)<br/>lỗi → thông báo thay thế"]
  end
  OUT -. "blog phục vụ qua gateway" .-> CI
  style BUILD fill:#fffbeb,stroke:#d97706,stroke-dasharray:6 4,color:#0f172a
  style RUN fill:#eff6ff,stroke:#2563eb,color:#0f172a
```

### Shared modules: vì sao chỉ có một React

Nếu remote mang theo React riêng, trang sẽ có **hai React**: hook hỏng, context không thông nhau. Vì vậy remote khai
báo ba module là `shared` với `import: false`: "không đóng gói bản sao, luôn lấy của host".

```mermaid
flowchart LR
  subgraph HOST["Bundle của shell (Turbopack)"]
    direction TB
    R["react 19.3"]:::shell
    J["react/jsx-runtime"]:::shell
    L["@mfe-lite/ui/likes-context<br/>(LikesContext)"]:::shell
  end
  subgraph REMOTE["Remote của blog (Rsbuild)"]
    direction TB
    C["blog/Reactions"]:::blog
    X["shared: react, jsx-runtime, likes-context<br/>singleton: true, import: false<br/>→ không có bản sao nào"]:::note
  end
  C -->|"import React"| R
  C -->|"import jsx"| J
  C -->|"useLikesStore()"| L
  style HOST fill:#eff6ff,stroke:#2563eb,color:#0f172a
  style REMOTE fill:#fffbeb,stroke:#d97706,stroke-dasharray:6 4,color:#0f172a
  classDef shell fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#0f172a
  classDef blog fill:#fef3c7,stroke:#d97706,stroke-width:2px,stroke-dasharray:6 4,color:#0f172a
  classDef note fill:#ffffff,stroke:#94a3b8,stroke-dasharray:3 3,color:#334155
```

Danh sách shared modules là **một hợp đồng giữa hai lần deploy**: đổi nó ở một bên mà quên bên kia là hỏng trang.
Thiếu bản của host thì remote không tải được, và ô hiện thông báo thay thế, thay vì chạy với hai React.

Thử nghiệm đối chứng: build remote với `MF_SHARE_LIKES=0`, remote sẽ mang bản `likes-context` riêng, không có
provider nào cho nó, và nút Like bị tắt (`data-store="none"`). Đúng như dự đoán.

## Khi blog sập thì sao?

```mermaid
flowchart TD
  X["Blog không trả lời<br/>(tắt, scale về 0, pod bị xoá)"]:::fail --> A["GET /horizontal → shell<br/>vẫn 200"]:::ok
  A --> B["Ô 1: fetch lỗi hoặc quá 1,5 s<br/>→ server render thông báo thay thế"]
  A --> C["Ô 2: tải manifest lỗi → import bị reject<br/>→ SlotBoundary hiện thông báo thay thế"]
  A --> D["Header, bảng đếm, phần còn lại của trang<br/>hoạt động bình thường"]:::ok
  X --> E["GET /blog, /docs → không có ai phục vụ<br/>502 (dev gateway) hoặc 503 (Envoy)"]:::fail
  classDef ok fill:#dcfce7,stroke:#16a34a,color:#0f172a
  classDef fail fill:#fee2e2,stroke:#dc2626,color:#0f172a
```

Đã kiểm chứng trên kind: xoá mọi pod blog, hoặc scale blog về 0, `/horizontal` vẫn luôn 200 với các ô thay thế;
chỉ các path của blog trả 503 cho tới khi pod blog quay lại.

## Cái giá so với `remote-components` của Vercel

- Component federation **chỉ render ở trình duyệt**; HTML đầu tiên có chữ "Loading" ở chỗ của nó.
- Entry của remote (mang theo runtime federation riêng) khoảng **34 KB gzip**; bản thân nút bấm dưới 1 KB.
- Thẻ federation nằm trong DOM của shell và dùng CSS của shell. Chỉ mảnh HTML là được cách ly trong shadow root.
- Sau khi chuyển trang phía client, React chèn mảnh bằng `innerHTML`, thứ không dựng được shadow root khai báo;
  `ShadowFragment` phải tự dựng trong effect.

[← Định tuyến](02-dinh-tuyen.md) · [Mục lục](README.md) · [Tiếp: Chia sẻ trạng thái →](04-chia-se-trang-thai.md)
