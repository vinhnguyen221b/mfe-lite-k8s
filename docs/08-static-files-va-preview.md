# 8. File tĩnh và preview

[← CI/CD và GitOps](07-ci-cd-gitops.md) · [Mục lục](README.md) · [Tiếp: Hỏi đáp và sự cố →](09-hoi-dap-su-co.md)

**Ý chính:** (1) Mỗi lần deploy, file JS/CSS của bản mới được **thêm** vào object storage, file của bản cũ **vẫn ở đó**,
nên trang đang mở không bao giờ hỏng. (2) Mỗi pull request có nhãn `preview` được chạy thành một bản riêng ở
`http://pr-<số>.localhost:8081`.

## Phần 1: Vấn đề "version skew"

Next.js đặt **hash nội dung** vào tên file JS/CSS (`chunk-a1b2c3.js`). Bản A và bản B có tên file khác nhau. Nếu file
chỉ nằm trong pod, thì sau khi rollout, pod chỉ còn file của B:

```mermaid
sequenceDiagram
  autonumber
  participant BR as Trình duyệt<br/>(trang mở từ bản A)
  participant E as Envoy
  participant P as Pods blog

  Note over P: Đang chạy bản A
  BR->>E: GET /blog
  E->>P: 
  P-->>BR: HTML bản A, trỏ tới chunk-A.js
  rect rgb(254, 226, 226)
    Note over P: Rollout: giờ mọi pod là bản B
    BR->>E: người dùng bấm vào thứ cần tải thêm<br/>GET /_zones/blog/_next/static/chunks/chunk-A.js
    E->>P: 
    P-->>BR: 404 — pod bản B không có file của bản A
    Note over BR: Lỗi JavaScript, trang hỏng một phần
  end
```

Đã đo trước khi sửa, rollout blog dưới ~1.900 req/s: khoảng **190 request file tĩnh bị 404 mỗi lần rollout**, và sau
đó 3 trong 22 file mà trang của bản trước dùng đã biến mất.

## Cách sửa: kho file chung, chỉ thêm, không xoá ngay

```mermaid
flowchart LR
  BR(["Trình duyệt"]):::user --> E{{"Envoy<br/>prefix dài nhất thắng"}}:::infra
  E -->|"/_next/static/...<br/>/_zones/blog/_next/static/...<br/>/_remotes/blog/static/..."| O[("Object store<br/>bucket static<br/>file của bản A, B, C...")]:::store
  E -->|"mọi thứ khác<br/>(HTML, API, mf-manifest.json)"| Z["Pods của zone<br/>(chỉ bản mới nhất)"]:::blog
  J["Job upload<br/>chạy TRƯỚC khi pods đổi"]:::store -->|"thêm file của image mới"| O
  CJ["CronJob prune<br/>mỗi ngày 03:17"]:::store -->|"xoá file không bản nào<br/>gần đây còn dùng"| O

  classDef user fill:#fae8ff,stroke:#a21caf,color:#1e1b4b
  classDef infra fill:#f1f5f9,stroke:#475569,stroke-width:2px,color:#0f172a
  classDef store fill:#dcfce7,stroke:#16a34a,stroke-width:2px,color:#0f172a
  classDef blog fill:#fef3c7,stroke:#d97706,stroke-width:2px,stroke-dasharray:6 4,color:#0f172a
```

- Mỗi zone khai báo `staticPrefixes` trong `routes.json`. `pnpm routes:k8s` sinh HTTPRoute `static-files` gửi các
  prefix đó tới Service `object-store`, đổi đường dẫn thành `/static<prefix>` (bucket `static`).
- File được gửi với `Cache-Control: public, max-age=31536000, immutable`: trình duyệt và CDN giữ mãi, vì tên đã có hash.
- Object store gửi file nguyên bản (không nén); **Envoy nén** Brotli hoặc gzip trên đường ra
  (`deploy/platform/route-policies.yaml`). 22 file của bản B: 1,46 MB không nén, 0,58 MB gzip, 0,53 MB Brotli.
- `mf-manifest.json` **không** có hash, nên ở lại với zone; các entry mà manifest cũ trỏ tới vẫn có trong kho.
- Trên kind, kho là SeaweedFS chạy trong cụm (API S3). Trên cloud sẽ là S3 hoặc Azure Blob Storage.

Sau khi sửa: cùng phép rollout đó dưới ~2.200 req/s, **172.798 request file tĩnh đều 200**, và mọi file của bản trước
vẫn trả lời.

### Thứ tự trong một lần deploy

```mermaid
sequenceDiagram
  autonumber
  participant A as Argo CD
  participant J as Job static-files-blog<br/>(ns mfe-static)
  participant I as initContainer "files"<br/>(chính image blog MỚI)
  participant U as container "upload"<br/>(rclone)
  participant S as Object store
  participant D as Deployment blog

  A->>J: hook PreSync (Helm pre-install/pre-upgrade)
  J->>I: chạy
  I->>I: copy /app/apps/blog/.next/static → /files/_zones/blog/_next/static<br/>copy public/_remotes/blog/static → /files/_remotes/blog/static
  I-->>U: chia sẻ thư mục /files (emptyDir)
  U->>S: rclone copy → bucket static (thêm, không xoá)
  U->>S: ghi danh sách file → static-releases/blog/[giờ UTC]-[tag].txt
  J-->>A: Job thành công
  A->>D: sync: đổi image → rolling update
  Note over A,D: Job thất bại → sync dừng tại đó,<br/>pods đang chạy giữ nguyên
```

Job chạy trong `mfe-static`, nơi giữ thông tin truy cập kho; namespace của zone **không chứa** credential nào. Trên
cloud, Job sẽ nhận quyền qua workload identity thay vì key.

### Dọn file cũ: CronJob prune

Upload chỉ thêm, nên mỗi ngày (03:17) một CronJob xoá những file không còn ai cần:

```mermaid
flowchart TD
  A["Liệt kê mọi danh sách release<br/>static-releases/&lt;zone&gt;/&lt;giờ&gt;-&lt;tag&gt;.txt"] --> B["Giữ: 3 danh sách mới nhất của MỖI zone"]
  A --> C["Giữ: mọi danh sách trẻ hơn 7 ngày"]
  B --> D["Hợp các danh sách được giữ<br/>→ tập file cần giữ"]
  C --> D
  E["Liệt kê file trong bucket static<br/>cũ hơn 24 giờ"] --> F["File cũ − file cần giữ<br/>= file không dùng"]
  D --> F
  F --> G["Xoá, kiểm tra tuổi lại lúc xoá<br/>(file vừa được ghi lại thì giữ)"]:::del
  A --> H["Xoá các danh sách không được giữ"]:::del
  classDef del fill:#fee2e2,stroke:#dc2626,color:#0f172a
```

Khoảng ân hạn 24 giờ cũng bảo vệ một lần upload đang chạy cùng lúc: upload ghi lại **mọi** file của nó trước khi ghi
danh sách.

### Trang mở từ bản cũ, bấm link sau khi đã lên bản mới

Khi chuyển trang phía client mà server trả lời từ một **bản build khác**, Next.js tự tải trang mới **đầy đủ** thay vì
trộn hai bản. Trong lúc đó, mọi file trang cũ còn xin đều có trong kho. Đã kiểm trong trình duyệt: không request nào
lỗi, không lỗi console.

```mermaid
stateDiagram-v2
  direction LR
  [*] --> MoBanA: mở /blog lúc bản A đang chạy
  MoBanA --> MoBanA: chuyển trang trong bản A (phía client)
  MoBanA --> TaiDayDu: bấm link sau khi đã rollout bản B
  TaiDayDu --> MoBanB: Next.js thấy build khác, tải lại trang đầy đủ
  MoBanB --> MoBanB: chuyển trang trong bản B (phía client)
```

(`MoBanA` = trang của bản A, `TaiDayDu` = tải trang đầy đủ, `MoBanB` = trang của bản B.)

## Phần 2: Preview cho mỗi pull request

```mermaid
flowchart LR
  PR(["Mở PR #1<br/>(nhánh trong repo)"]):::user --> CI["CI: build zone PR đổi,<br/>tag lại zone không đổi từ main,<br/>mọi zone có tag = SHA đầu PR"]:::git
  CI --> LB["CI gắn nhãn preview"]:::git
  LB --> AS["ApplicationSet previews<br/>hỏi GitHub mỗi 2 phút:<br/>PR nào mở và có nhãn preview?"]:::git
  AS --> A1["pr-1-base<br/>chart preview:<br/>namespace pr-1 +<br/>route cho pr-1.localhost"]:::infra
  AS --> A2["pr-1-shell<br/>chart mfe-app"]:::shell
  AS --> A3["pr-1-blog<br/>chart mfe-app"]:::blog
  A1 & A2 & A3 --> URL(["http://pr-1.localhost:8081"]):::user

  classDef user fill:#fae8ff,stroke:#a21caf,color:#1e1b4b
  classDef git fill:#ede9fe,stroke:#7c3aed,color:#0f172a
  classDef infra fill:#f1f5f9,stroke:#475569,color:#0f172a
  classDef shell fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#0f172a
  classDef blog fill:#fef3c7,stroke:#d97706,stroke-width:2px,stroke-dasharray:6 4,color:#0f172a
```

### Preview khác bản chính ở đâu?

```mermaid
flowchart TB
  BR(["Trình duyệt"]):::user --> E{{"Envoy: xét hostname trước"}}:::infra
  E -->|"Host: localhost"| MAIN
  E -->|"Host: pr-1.localhost"| PREV

  subgraph MAIN["Bản chính"]
    direction LR
    MS["ns mfe-shell<br/>2–4 pods"]:::shell
    MB["ns mfe-blog<br/>2–4 pods"]:::blog
    MO[("object store")]:::store
  end

  subgraph PREV["Preview pr-1 — mọi thứ trong MỘT namespace"]
    direction LR
    PS["shell<br/>1 pod"]:::shell
    PB["blog<br/>1 pod"]:::blog
    PS -->|"BLOG_INTERNAL_URL=http://blog"| PB
  end

  classDef user fill:#fae8ff,stroke:#a21caf,color:#1e1b4b
  classDef infra fill:#f1f5f9,stroke:#475569,stroke-width:2px,color:#0f172a
  classDef shell fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#0f172a
  classDef blog fill:#fef3c7,stroke:#d97706,stroke-width:2px,stroke-dasharray:6 4,color:#0f172a
  classDef store fill:#dcfce7,stroke:#16a34a,stroke-width:2px,color:#0f172a
  style PREV fill:#f8fafc,stroke:#64748b,stroke-dasharray:4 4,color:#0f172a
```

| | Bản chính | Preview `pr-<số>` |
|---|---|---|
| Namespace | Mỗi zone một namespace | Mọi zone chung `pr-<số>` |
| Hostname | Mọi hostname còn lại | Chỉ `pr-<số>.localhost` |
| Số pod | HPA 2–4, có PDB | 1 pod, không HPA, không PDB |
| File tĩnh | Từ object store | Zone tự phục vụ, **không upload** (không làm bẩn kho của bản chính) |
| Image | Tag mà `deploy/envs/kind` ghi | Tag = SHA commit đầu của PR |
| Values | `envs/kind/<zone>.yaml` | `envs/kind/<zone>.yaml` + `envs/preview/zones.yaml` + `envs/preview/<zone>.yaml` |
| NetworkPolicy | Blog cho phép ns `mfe-shell` | Cho phép pod trong cùng namespace |

`*.localhost` luôn trỏ về máy bạn (cả trình duyệt, curl và `fetch` của Node), nên không cần sửa DNS hay `/etc/hosts`.

### Vòng đời của một preview

```mermaid
stateDiagram-v2
  [*] --> DangBuild: mở PR hoặc push commit mới
  DangBuild --> CoNhan: CI xong, gắn nhãn preview
  CoNhan --> DangChay: ApplicationSet thấy PR (tối đa 2 phút), tạo 3 app
  DangChay --> DangBuild: push commit mới (preview chuyển sang commit đó)
  DangChay --> DaXoa: merge hoặc đóng PR
  DaXoa --> [*]: xoá 3 app, xoá namespace pr-N cùng mọi thứ bên trong
```

(`DangBuild` = CI đang build, `CoNhan` = đã có nhãn, `DangChay` = preview đang chạy, `DaXoa` = đã xoá.)

Đã đo với PR #1 (thêm một bài docs): preview chạy **80 giây** sau khi CI gắn nhãn; bài mới trả 200 trên
`pr-1.localhost` và 404 trên `localhost`. Merge PR thì namespace `pr-1` biến mất, blog được deploy trong khoảng 3 phút,
dưới 5 phút tải ~2.200 req/s: 584.595 request file tĩnh, không lỗi nào.

### Giới hạn cần biết

- Chỉ PR từ **nhánh trong repo** mới có preview. PR từ fork không có image, và tự gắn nhãn tay cho nó sẽ chạy chart
  của người lạ trong cụm của bạn, nên đừng làm.
- ApplicationSet hỏi GitHub **không dùng token**: GitHub cho 60 request/giờ mỗi địa chỉ IP, hỏi mỗi 2 phút dùng 30.

[← CI/CD và GitOps](07-ci-cd-gitops.md) · [Mục lục](README.md) · [Tiếp: Hỏi đáp và sự cố →](09-hoi-dap-su-co.md)
