# 9. Hỏi đáp và sự cố

[← File tĩnh và preview](08-static-files-va-preview.md) · [Mục lục](README.md) · [Tiếp: Chạy trên máy →](10-chay-local.md)

Những câu hỏi hay gặp, và những cái bẫy đã thực sự gặp khi làm dự án (chi tiết đo đạc trong
[../EVIDENCE.md](../EVIDENCE.md)).

## Chẩn đoán nhanh: trang không hiện như mong đợi

```mermaid
flowchart TD
  A["Trang lỗi hoặc thiếu phần"] --> B{"curl -sI URL<br/>có header x-mfe-zone?"}
  B -->|"không có, mã 502"| C["Gateway không gọi được zone.<br/>dev: zone đã chạy chưa (pnpm dev)?<br/>Compose: docker compose ps"]
  B -->|"không có, mã 404<br/>(trên kind)"| D["App routes chưa sync?<br/>kubectl get httproute -A<br/>xem Argo CD app routes"]
  B -->|"không có, mã 503<br/>(trên kind)"| E["Zone không còn pod ready.<br/>kubectl get pods -n mfe-blog"]
  B -->|"có, nhưng SAI zone"| F["Kiểm tra routes.json,<br/>chạy pnpm routes:k8s,<br/>pnpm test"]
  B -->|"có, đúng zone"| G{"Thiếu ô nào trên /horizontal?"}
  G -->|"Latest posts unavailable"| H["Shell không lấy được mảnh HTML.<br/>Kiểm tra BLOG_INTERNAL_URL,<br/>NetworkPolicy, blog có sống không"]
  G -->|"Reactions unavailable"| I["Trình duyệt không tải được remote.<br/>DevTools: /_remotes/blog/mf-manifest.json<br/>và các file static/js"]
  G -->|"Nút Like bị tắt"| J["Remote không dùng chung likes-context.<br/>Có build với MF_SHARE_LIKES=0 không?"]
  style A fill:#fee2e2,stroke:#dc2626,color:#0f172a
```

Lệnh hữu ích:

```bash
pnpm smoke http://localhost:8081      # 20 phép kiểm định tuyến và trang (đổi URL cho dev/Compose)
```

```bash
kubectl get applications -n argocd    # trạng thái các app Argo CD
```

```bash
kubectl get pods -A -l app.kubernetes.io/part-of=mfe-lite
```

## Câu hỏi về kiến trúc

**Vì sao bấm từ trang chủ sang Blog lại tải lại cả trang?**
Vì hai trang thuộc hai app khác nhau. `ZoneLink` cố ý dùng `<a>` thường khi qua zone khác; `next/link` sẽ hỏi nhầm app.
Đây là cái giá của chia dọc ([trang 2](02-dinh-tuyen.md)).

**Vì sao không dùng Module Federation cho mọi thứ?**
Vì nó chỉ render ở trình duyệt (không có trong HTML đầu tiên), tốn thêm khoảng 34 KB, và biến danh sách shared module
thành hợp đồng giữa hai lần deploy. Quy tắc: dùng package chung trước, rồi chia dọc, và chỉ chia ngang khi một mảnh phải
cập nhật mà không deploy lại trang chứa nó.

**Thêm một zone thứ ba thì làm gì?**

```mermaid
flowchart LR
  A["Tạo apps/shop<br/>(Next.js, assetPrefix /_zones/shop,<br/>proxy.ts, /healthz, Dockerfile)"] --> B["routes.json:<br/>thêm zone shop với<br/>pathPrefixes và staticPrefixes"]
  B --> C["pnpm routes:k8s<br/>pnpm test"]
  C --> D["Matcher trong proxy.ts của shell:<br/>loại trừ prefix mới"]
  D --> E["deploy/platform/namespaces.yaml:<br/>ns mfe-shop"]
  E --> F["deploy/envs/kind/shop.yaml<br/>deploy/envs/preview/shop.yaml"]
  F --> G["deploy/argocd/apps/shop.yaml (wave 1)<br/>+ thêm 'shop' vào list của previews.yaml"]
```

Đây là danh sách suy ra từ cấu trúc repo, chưa có zone thứ ba nào được làm thật.

**Đếm Like cho mọi người dùng thì sao?**
Cần một API phía server (blog sở hữu) và database. `localStorage` chỉ là của một trình duyệt.

## Những cái bẫy đã gặp

| Triệu chứng | Nguyên nhân | Cách xử lý trong repo |
|---|---|---|
| `up.sh` hết giờ, app `platform` mãi `Degraded` | HTTPRoute trỏ tới Service chưa có bị Argo CD coi là `Degraded`; route ở wave 0 chờ zone ở wave 1 | Tách route thành app `routes` ở wave 2 |
| `up.sh` lần đầu với P4 hết giờ sau gần 7 phút | `BackendTrafficPolicy` ở trạng thái `Progressing` cho tới khi route nó nhắm tới tồn tại | Chuyển policy sang `route-policies.yaml`, sync cùng app `routes` |
| File tĩnh từ kho không được nén | Envoy Gateway 1.10 nhận trường `compressor` nhưng không áp dụng | Dùng trường cũ `compression` (sẽ bị bỏ ở v1.11) |
| App zone `Degraded` khoảng 1 phút sau mỗi rollout | HPA chưa có số liệu CPU cho pod mới (`cpu: <unknown>`) | Không cần làm gì: tự `Healthy` lại, site vẫn trả lời bình thường |
| Build lại image cùng tag mà pod không đổi | Kubernetes không thấy spec thay đổi | CI gắn tag bằng SHA commit, mỗi bản một tag |
| Path của blog vẫn 200 vài giây sau khi scale về 0 | Envoy vẫn dùng pod đang dừng khi không còn pod ready (trong 5 s `preStop`) | Là hành vi mong muốn khi rollout; khi scale về 0 thì sau đó 503 |
| Ngay sau rollback, `/horizontal` vẫn hiện bài mới một lần | Kết nối keep-alive của shell còn gắn với pod blog cũ trong 5 s `preStop` | Tự hết sau vài giây |
| Lần chạy CI đầu tiên sau khi thêm pipeline không build gì | File ngoài package (workflow, scripts) không ảnh hưởng zone nào | Chạy workflow bằng tay với `zones=shell,blog` |
| Argo CD phát hiện commit chậm hơn 60 s (đã đo 22 s, 118 s, 146 s) | Cụm local không nhận được webhook, chỉ poll mỗi 60 s cộng jitter | Trên cụm thật: webhook từ GitHub |
| Lệnh prune có thể xoá file mới ghi | `rclone --files-from` bỏ qua mọi bộ lọc khác, kể cả `--min-age` | Prune dùng `--filter-from` với luật neo đầu, ký tự đặc biệt được escape |
| Gọi thư mục như `/_next/static/` trả 200 rỗng | SeaweedFS trả "thư mục" dạng `application/x-directory`, pod thì trả 404 | Không ảnh hưởng: không link nào trỏ tới đó |

## Kiểm tra trước khi commit

```bash
pnpm typecheck
```

```bash
pnpm test
```

```bash
pnpm build
```

Đổi `routes.json` thì chạy thêm `pnpm routes:k8s` và commit cả các file được sinh ra.

[← File tĩnh và preview](08-static-files-va-preview.md) · [Mục lục](README.md) · [Tiếp: Chạy trên máy →](10-chay-local.md)
