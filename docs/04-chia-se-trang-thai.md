# 4. Chia sẻ trạng thái giữa hai zone

[← Một trang, hai ứng dụng](03-mot-trang-hai-ung-dung.md) · [Mục lục](README.md) · [Tiếp: Container →](05-container.md)

**Ý chính:** số đếm ♥ Like đi theo hai đường. **Trong một trang**, hai app dùng chung một React context (nhờ shared
module). **Giữa các trang**, nó được lưu trong `localStorage`, vì chuyển zone là tải trang mới và bộ nhớ bị xoá sạch.

## Trước hết: giá trị dùng chung nên sống ở đâu?

| Nơi lưu | Sống bao lâu | Ai đọc được | Hợp với |
|---|---|---|---|
| Bộ nhớ (React state, context) | Tới khi tải trang mới | Code trên trang đó | UI đang tương tác trên một trang |
| URL (path, query) | Theo link | Server và client của mọi zone | Bộ lọc, mục đang chọn, deep link |
| `localStorage` | Lâu dài, trong một trình duyệt | Chỉ code phía client, mọi zone (cùng origin) | Tuỳ chọn, bản nháp, demo này |
| Cookie trên tên miền chung | Lâu dài, gửi kèm mọi request | Server của mọi zone | Phiên đăng nhập, ngôn ngữ, theme |
| Server (API + DB) | Mãi mãi | Mọi zone, mọi thiết bị, mọi người | Nguồn sự thật thực sự |

Demo này dùng **bộ nhớ** (trong một trang) và **`localStorage`** (giữa các trang). Đếm chung cho mọi người dùng thì
cần một API phía server mà blog sở hữu, demo không làm phần đó.

## Các mảnh code

```mermaid
flowchart LR
  subgraph PKG["packages/ui/src/likes"]
    direction TB
    CTX["context.tsx<br/>LikesContext, LikesProvider,<br/>useLikesStore, DISCONNECTED"]
    ST["store.ts<br/>loadLikes, saveLikes,<br/>watchOtherTabs<br/>key: mfe-lite:likes"]
    CL["client.tsx<br/>LikesBadge (header),<br/>LikesMeter (bảng đếm)"]
  end
  CTX -->|"mount: đọc, Like: ghi"| ST
  CL -->|useLikesStore| CTX
  SL["apps/shell/app/layout.tsx<br/>&lt;LikesProvider owner='shell'&gt;"]:::shell --> CTX
  BLL["apps/blog/app/layout.tsx<br/>&lt;LikesProvider owner='blog'&gt;"]:::blog --> CTX
  BTN["apps/blog/ui/reactions.tsx<br/>nút Like"]:::blog -->|useLikesStore| CTX
  classDef shell fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#0f172a
  classDef blog fill:#fef3c7,stroke:#d97706,stroke-width:2px,stroke-dasharray:6 4,color:#0f172a
```

`LikesStore` có ba trường: `count` (số đếm), `like()` (tăng 1, hoặc `null` khi không có provider), `owner` (zone giữ
state: `"shell"`, `"blog"`, hoặc `null`).

## Trường hợp 1: cùng một trang `/horizontal`

```mermaid
flowchart TB
  subgraph PAGE["/horizontal — một lần tải trang, một cây React"]
    direction TB
    PROV["LikesProvider của shell<br/>giữ count trong useState"]:::shell
    subgraph KIDS["Con của provider"]
      direction LR
      BADGE["Header: LikesBadge ♥ N"]:::shell
      METER["Bảng: LikesMeter"]:::shell
      BTN["Nút Like của blog<br/>(module federation)"]:::blog
    end
    UNUSED["LikesProvider của blog<br/>KHÔNG có mặt trên trang này"]:::off
  end
  BTN -->|"① like()"| PROV
  PROV -->|"② count mới"| BADGE
  PROV -->|"② count mới"| METER
  PROV -->|"② count mới"| BTN
  PROV -->|"③ saveLikes(count)"| LS[("localStorage<br/>mfe-lite:likes")]:::store

  style PAGE fill:#f8fafc,stroke:#64748b,color:#0f172a
  style KIDS fill:none,stroke:none
  classDef shell fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#0f172a
  classDef blog fill:#fef3c7,stroke:#d97706,stroke-width:2px,stroke-dasharray:6 4,color:#0f172a
  classDef off fill:#ffffff,stroke:#cbd5e1,stroke-dasharray:3 3,color:#94a3b8
  classDef store fill:#dcfce7,stroke:#16a34a,stroke-width:2px,color:#0f172a
```

Vì sao nút của blog tìm thấy provider của shell? Vì `useLikesStore()` gọi `useContext(LikesContext)`, và
`LikesContext` mà remote import **chính là object của shell** (shared module, `import: false`). React so sánh context
bằng object, nên cùng object thì tìm thấy nhau.

Nếu không chia sẻ (`MF_SHARE_LIKES=0`), remote tạo một `LikesContext` khác, không provider nào cung cấp nó, nút nhận
giá trị mặc định `DISCONNECTED` và bị vô hiệu:

```mermaid
flowchart LR
  subgraph OK["Có shared (mặc định)"]
    direction TB
    A1["Nút blog: useContext(LikesContext A)"] --> A2["Provider shell cung cấp LikesContext A"]
    A2 --> A3["owner = shell, like() hoạt động"]:::ok
  end
  subgraph BAD["MF_SHARE_LIKES=0"]
    direction TB
    B1["Nút blog: useContext(LikesContext B)<br/>(bản sao riêng của remote)"] --> B2["Không provider nào cho B"]
    B2 --> B3["DISCONNECTED: count 0, like = null<br/>nút bị disabled"]:::bad
  end
  classDef ok fill:#dcfce7,stroke:#16a34a,color:#0f172a
  classDef bad fill:#fee2e2,stroke:#dc2626,color:#0f172a
```

## Trường hợp 2: đi từ trang này sang trang khác

```mermaid
sequenceDiagram
  autonumber
  actor U as Người dùng
  participant SP as Trang shell /horizontal<br/>(Provider shell)
  participant LS as localStorage<br/>mfe-lite:likes
  participant BP as Trang blog /blog<br/>(Provider blog)

  Note over SP: Server render count = 0 (server không đọc được localStorage)
  SP->>LS: mount: loadLikes()
  LS-->>SP: 2
  U->>SP: bấm Like
  SP->>SP: setCount(3)
  SP->>LS: saveLikes(3)
  U->>BP: bấm link Blog (khác zone → tải trang mới)
  Note over SP,BP: Bộ nhớ của trang cũ bị xoá hết
  Note over BP: Server render count = 0
  BP->>LS: mount: loadLikes()
  LS-->>BP: 3
  Note over BP: Header hiện ♥ 3
```

Hai zone dùng chung `localStorage` được vì cùng một **origin** (cùng gateway, cùng cổng). Đây là lợi ích trực tiếp của
việc gom mọi zone dưới một tên miền.

## Trường hợp 3: nhiều tab

`watchOtherTabs` nghe sự kiện `storage`. Khi tab khác ghi `mfe-lite:likes` (hoặc xoá storage), tab này đọc lại và cập
nhật ngay, không cần tải lại.

```mermaid
sequenceDiagram
  participant T1 as Tab 1
  participant LS as localStorage
  participant T2 as Tab 2
  T1->>LS: saveLikes(4)
  LS-->>T2: sự kiện storage (key = mfe-lite:likes)
  T2->>LS: loadLikes()
  LS-->>T2: 4
  Note over T2: setCount(4), header cập nhật
```

## Ba điều nên tránh (ở hệ thật)

- Dùng `localStorage` làm kênh chính giữa các app: server không đọc được, và không ai rõ ai sở hữu key nào.
- Một store toàn cục mà mọi app cùng đọc ghi: lại trói các lần release vào nhau.
- Zone này đọc thẳng database của đội khác: API của đội sở hữu mới là ranh giới.

Nguyên tắc: **quyết định sự thật sống ở đâu trước, rồi mới tính mỗi trang lấy bản sao bằng cách nào.**

[← Một trang, hai ứng dụng](03-mot-trang-hai-ung-dung.md) · [Mục lục](README.md) · [Tiếp: Container →](05-container.md)
