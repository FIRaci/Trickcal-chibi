# Trickcal Chibi Go! · Spine 4.1 Hub & Interactive Playground 🧁

Hệ thống trích xuất Spine 2D Models, quản lý nhân vật và sân chơi tương tác vật lý sống động cho toàn bộ **131+ nhân vật Trickcal: Chibi Go! (Trickcal RE:VIVE)** từ [Loot & Waifus](https://lootandwaifus.com/trickcal-chibi-go-characters/).

Dự án được xây dựng dựa trên kiến trúc module hóa từ **Test2 (Arknights)**, nâng cấp lên **Spine 4.1 runtime** và trang bị cơ chế **Hold Left-Click Drag & Throw Physics** độc đáo.

---

## 🌟 Tính Năng Nổi Bật

### 1. 🕷️ Python Crawler & Asset Manager (`trickcal_crawler.py`)
- **Quét tự động 131+ nhân vật**: Cào toàn bộ danh sách, avatar `.webp`, metadata hệ nguyên tố/tính cách (*Composed, Gloomy, Vivacious, Mad, Pure, Cool, Jolly*), độ hiếm (*SSR, SR, R*), phân lớp, vị trí và sát thương.
- **Trích xuất Spine 4.1 đa luồng**: Thu thập tất cả các bộ trang phục/skin (`.skel.asset`, `.atlas.asset`, texture `.png`).
- **Lưu trữ Offline & Tự động tạo `meta.json`**: Cho phép tải trọn gói 131+ nhân vật về thư mục `downloads/` để chạy hoàn toàn offline không cần internet.

### 2. ⚡ Local Web Server & CORS Proxy (`server.py`)
- Web server HTTP đa luồng phục vụ giao diện tại `http://localhost:8080`.
- Built-in **CORS Reverse Proxy** (`/proxy?url=...`): Cho phép xem trực tiếp toàn bộ 131+ nhân vật online ngay lập tức mà không gặp lỗi CORS hay giới hạn texture WebGL.
- **On-Demand Downloader API** (`/api/download?char=...`): Nhấp chuột tải nhân vật trực tiếp từ giao diện Web.

### 3. 🔍 Single Model Inspector (Spine 4.1 Viewer)
- Hỗ trợ đổi Skin mượt mà cho mọi nhân vật (Base, Skin 1, Skin 2, Skin 3...).
- Bộ chọn Animation đầy đủ (`Idle_1`, `Touch_Idle`, `Tickle_Idle`, `Pat_Idle`, `Smash`, v.v.).
- Điều chỉnh tốc độ chuyển động (0.2x - 2.0x), Play/Pause, căn chỉnh camera tự động.
- Nút **Export Snapshot PNG** chất lượng cao và nút **Download Offline**.

### 4. 🎮 Interactive Mouse-Drag Physics Playground (Sân Chơi Tương Tác)
- **Hold Left-Click to Grab & Drag**:
  - Nhấn giữ chuột trái vào bất kỳ Chibi nào để nhấc bổng lên.
  - Chibi chuyển ngay sang biểu cảm bị nhấc / cù (`Touch_Idle` / `Tickle_Idle` / `Pat_Idle`) và đung đưa nghiêng theo gia tốc kéo chuột.
- **Throw & Physics Release**:
  - Khi thả chuột, Chibi nhận lực quán tính văng theo hướng vẩy tay của người dùng.
  - Rơi tự do theo trọng lực thực tế, nảy đàn hồi (bounce) khi va chạm tường và sàn nhà.
  - Tiếp đất (landing): Hiệu ứng đàn hồi squishy và tự động chuyển về `Idle_1`.
- **Click / Poke**: Nhấp chuột nhanh để chọc má/bẹo má với biểu cảm giật mình cùng tim bay, sao bay và câu thoại vui nhộn.
- **Multi-Chibi Sandbox**: Summon nhiều Chibi cùng lúc vào phòng, sắp xếp đội hình, tung hứng hoặc đổi bối cảnh (Tiệm bánh ngọt, Rừng tiên, Bầu trời sao, Phòng nghỉ ngơi).

---

## 🚀 Hướng Dẫn Sử Dụng

### Cách 1: Khởi động 1-Click (Khuyên dùng)
Chạy file **`run.bat`** trên Windows. Trình duyệt sẽ tự động mở trang web tại `http://localhost:8080`.

### Cách 2: Sử dụng dòng lệnh Python
```bash
# Cài đặt thư viện phụ thuộc (nếu chưa có)
pip install requests beautifulsoup4

# Khởi chạy máy chủ
python server.py
```

### Các Lệnh CLI Cào Dữ Liệu
```bash
# Quét lại danh sách và tạo characters_index.json mới nhất
python trickcal_crawler.py --scan

# Tải trọn bộ 131+ nhân vật về thư mục downloads/ để chơi offline
python trickcal_crawler.py --download-all --threads 8

# Tải riêng 1 nhân vật cụ thể (ví dụ: Butter, Erpin, Chloe)
python trickcal_crawler.py --download-char "Butter"
python trickcal_crawler.py --download-char "Erpin"
```

---

## 📁 Cấu Trúc Dự Án

```
d:\Moretests\Test3\
├── trickcal_crawler.py       # Crawler & Asset Manager cho 131+ nhân vật Trickcal
├── server.py                 # Backend HTTP server + CORS proxy + API tải asset
├── run.bat                   # Script khởi chạy nhanh trên Windows
├── characters_index.json     # Dữ liệu index JSON của toàn bộ nhân vật & skins
├── README.md                 # Hướng dẫn chi tiết dự án
├── downloads/                # Thư mục chứa các model Spine đã tải về máy
│   ├── Butter/
│   │   ├── Butter.skel, Butter.atlas, Butter.png
│   │   ├── ButterSkin1..., ButterSkin2...
│   │   └── meta.json
│   └── ...
└── web/
    ├── index.html            # Giao diện chính (Roster, Viewer, Playground)
    ├── assets/               # Placeholder & static icons
    ├── css/
    │   ├── spine-player.css  # CSS Spine 4.1 runtime
    │   ├── style.css         # Design system, theme pastel, glassmorphism
    │   └── playground.css    # Style cho sân chơi và physics playground
    └── js/
        ├── spine-player.js   # Bộ thư viện Spine 4.1 Player runtime offline
        ├── characters_data.js# Database cache 131 nhân vật
        ├── viewer.js         # Single Character Model Inspector
        ├── playground.js     # Physics Engine & Drag & Drop Interactivity
        └── app.js            # Điều phối App, Tabs, Bộ lọc & Tải asset
```

---

## 🛠️ Công Nghệ Sử Dụng
- **Spine 2D 4.1 Runtime**: Render chính xác skeleton binary `.skel.asset` và atlas `.atlas.asset`.
- **Vanilla JavaScript ES6+**: Hiệu năng 60 FPS mượt mà, không phụ thuộc framework nặng nề.
- **Python 3 `http.server` & `requests`**: Xử lý tải dữ liệu đa luồng và CORS proxy tin cậy.
- **Lucide Icons**: Bộ icon hiện đại, sắc nét.
