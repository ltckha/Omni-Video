// Omni Video - 1 cú bấm / 1 video trên dự án Google Flow (anh Kha chọn 15/10/2026):
// dán 1 lần mọi ảnh trong thư mục SP (1 = ảnh SP chính, 2 = người mẫu, 3.. = ảnh SP còn lại, tối đa 7) -> kịch bản .txt
// -> bấm Tạo -> Phê duyệt (Omni 1.2: 30 credit / 10 giây, 60 credit / 15 giây) -> chờ video xong -> Tải 720p (background đặt tên <itemId>.mp4) -> Xong.
// Mỗi lần chỉ 1 sản phẩm do anh Kha chọn; không chạy lô. Bước nào quá hạn thì dừng, báo để anh làm tay.

(function () {
  const CHIP_LABEL = "Thành phần";

  function promptBox() {
    const boxes = [...document.querySelectorAll('[role=textbox][contenteditable=true]')].filter((b) => b.offsetParent !== null);
    return boxes[boxes.length - 1] || null;
  }

  // Khung soạn lệnh = tổ tiên gần nhất của ô câu lệnh có nút "Bắt đầu tạo". 16/11: Flow hiện lại ảnh tham chiếu của các lần tạo
  // trước (ô "Thành phần" ở lưới / thông tin video) → đếm cả trang thấy 14 ô, báo "Ô câu lệnh đang có nội dung" dù ô trống.
  function composer() {
    let e = promptBox();
    for (let i = 0; i < 10 && e; i++, e = e.parentElement) if (e.querySelector('[aria-label="Bắt đầu tạo"]')) return e;
    return null;
  }

  function chips() {
    return [...(composer() || document).querySelectorAll("button")].filter(
      (b) => b.getAttribute("aria-label") === CHIP_LABEL || b.textContent.trim().startsWith(CHIP_LABEL)
    );
  }

  function chipCount() {
    return chips().length;
  }

  // Ảnh đã tải lên xong thật chưa (30/10: đủ ô ảnh nhưng ảnh còn đang tải → Tạo hỏng). Không chỉ đếm ô:
  // - không có vòng xoay / thanh tiến độ / aria-busy / lớp mờ trong ô ảnh và khung chứa các ô;
  // - ảnh trong ô (nếu ô có <img>) đã nạp: src blob:/https:/data:, complete, naturalWidth > 0.
  const BUSY = '[role=progressbar],[aria-busy="true"],circle[stroke-dasharray],[class*="progress" i],[class*="spinner" i],[class*="loading" i],[class*="uploading" i]';
  function uploadState(expected) {
    const list = chips();
    const scopes = [...new Set(list.map((c) => c.parentElement).filter(Boolean))];
    const busy = scopes.some((el) => [...el.querySelectorAll(BUSY)].some((x) => x.offsetParent !== null || x.tagName === "circle"));
    const anyImg = list.some((c) => c.querySelector("img"));
    const loaded = list.filter((c) => {
      if (parseFloat(getComputedStyle(c).opacity) < 0.95) return false;
      const img = c.querySelector("img");
      if (!img) return !anyImg;
      return /^(blob:|https:|data:)/.test(img.src || "") && img.complete && img.naturalWidth > 0
        && parseFloat(getComputedStyle(img).opacity) >= 0.95;
    }).length;
    return { ready: list.length >= expected && loaded >= expected && !busy, loaded, total: list.length, busy };
  }

  // Chờ ảnh tải xong và giữ ổn định stableMs liền; quá hạn → trả trạng thái để báo lỗi (không bấm Tạo)
  async function waitUploaded(expected, timeoutMs = 120000, stableMs = 4000) {
    const start = Date.now();
    let since = 0;
    let st = uploadState(expected);
    while (Date.now() - start < timeoutMs) {
      st = uploadState(expected);
      if (st.ready) {
        since = since || Date.now();
        if (Date.now() - since >= stableMs) return { ok: true, ...st };
      } else {
        since = 0;
      }
      await new Promise((r) => setTimeout(r, 500));
    }
    console.warn("[Omni] ảnh chưa tải xong", st, chips().map((c) => c.outerHTML.slice(0, 400)));
    return { ok: false, ...st };
  }

  const notUploadedMsg = (st, expected) =>
    `ảnh chưa tải xong ${Math.min(st.loaded, expected)}/${expected}${st.busy ? " (Flow còn đang tải)" : ""} sau 120 giây — chưa bấm Tạo, không tốn credit. Anh xoá ảnh trong ô câu lệnh rồi bấm lại.`;

  function b64ToBytes(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  function paste(box, dataTransfer) {
    box.focus();
    box.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dataTransfer, bubbles: true, cancelable: true }));
  }

  async function waitFor(check, timeoutMs) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (check()) return true;
      await new Promise((r) => setTimeout(r, 300));
    }
    return false;
  }

  // Dán cả 2 ảnh trong 1 lần (như anh Kha kéo thả 2 ảnh cùng lúc); thứ tự: ảnh SP (1) rồi người mẫu (2)
  async function pasteImages(box, files) {
    const before = chipCount();
    const dt = new DataTransfer();
    for (const file of files) dt.items.add(new File([b64ToBytes(file.b64)], file.name, { type: file.mime }));
    paste(box, dt);
    // 7 ảnh (6 giày + người mẫu) tải lên lâu hơn 2–3 ảnh → chờ tới 90 giây (30/10: 3J658N kẹt sau khi dán ảnh)
    return waitFor(() => chipCount() >= before + files.length, 90000);
  }

  function showToast(msg, isError) {
    const div = document.createElement("div");
    div.textContent = msg;
    div.style.cssText = `position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:2147483647;
      background:${isError ? "#d32f2f" : "#2e7d32"};color:#fff;padding:10px 16px;border-radius:6px;
      font:13px -apple-system,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.4);max-width:80%;`;
    document.body.appendChild(div);
    setTimeout(() => div.remove(), 7000);
  }

  async function fill(message) {
    const box = promptBox();
    if (!box) return { status: "error", message: "Không thấy ô câu lệnh — anh mở một dự án Flow (vd Omni-Video)." };
    if (box.innerText.trim() || chipCount() > 0) {
      return { status: "error", message: "Ô câu lệnh đang có nội dung — anh xoá trống rồi bấm lại." };
    }
    const byslot = Object.fromEntries(message.files.map((f) => [f.slot, f]));
    const images = message.files.filter((f) => f.slot !== "script");  // đã xếp: SP chính, người mẫu, SP còn lại
    if (!(await pasteImages(box, images))) {
      return { status: "error", message: `Flow chưa nhận đủ ${images.length} ảnh (đang có ${chipCount()}) — anh tải lại trang Flow rồi thử lại.` };
    }
    const up = await waitUploaded(images.length);
    if (!up.ok) return { status: "error", message: notUploadedMsg(up, images.length) };
    // Flow vẽ lại ô câu lệnh khi gắn ảnh (và có thể khoá ô khi ảnh còn đang tải lên) -> tìm lại ô mới rồi dán
    // kịch bản, thử lại tới ~60 giây
    const scriptText = new TextDecoder().decode(b64ToBytes(byslot.script.b64));
    const hasScript = () => { const b = promptBox(); return b && b.innerText.trim().length > 50; };
    for (let attempt = 0; attempt < 15 && !hasScript(); attempt++) {
      await new Promise((r) => setTimeout(r, attempt < 3 ? 1000 : 3000));
      const current = promptBox();
      if (!current) continue;
      const dt = new DataTransfer();
      dt.setData("text/plain", scriptText);
      paste(current, dt);
      await waitFor(hasScript, 3000);
    }
    if (!hasScript()) {
      const b = promptBox();
      console.warn("[Omni] chưa dán được kịch bản", { chips: chipCount(), box: !!b, text: b ? b.innerText.length : -1 });
      return { status: "error", message: `Đã gắn ${chipCount()}/${images.length} ảnh nhưng chưa dán được kịch bản (ô câu lệnh ${b ? "có" : "không thấy"}) — anh mở Product_Assets/${message.itemId}/${message.itemId}.txt dán tay rồi bấm Tạo.` };
    }
    return { status: "success" };
  }

  // ===== Tự chạy các bước sau khi điền =====
  const visible = (el) => el && el.offsetParent !== null;
  // cả <button> lẫn <div role=button> (31/10: nút "Mở video trong trình chỉnh sửa" của khung chat là div role=button)
  const byLabel = (label) => [...document.querySelectorAll(`button[aria-label="${label}"], [role=button][aria-label="${label}"]`)].filter(visible);
  // 12/12: Flow đổi hộp hỏi "Tạo 1 video với chi phí là 30 tín dụng?" từ ô radio sang 3 nút thường (snapshot loi_SP622V 14:35:
  // <button> chữ "checkPhê duyệt" / "checkLuôn phê duyệt trong dự án" / "Từ chối") → nhận cả hai kiểu; nút "Luôn…" không bao giờ bấm.
  const approveRadios = () => [...document.querySelectorAll("[role=radio], button, [role=button]")].filter((r) =>
    !r.closest("#" + PANEL_ID) && visible(r) && /Phê duyệt$/.test(r.textContent.trim()) && !/Luôn/i.test(r.textContent));
  // 31/10: giao diện tác nhân — ảnh / video của Flow nằm ở https://flow.google.com/asb/<id> (file chụp 13:29: thẻ
  // <video src=…/asb/…> 720 px trong lưới "Tất cả nội dung", ảnh nhỏ cùng <id> trong ô có biểu tượng play_circle; khung
  // chat có nút "Mở video trong trình chỉnh sửa"). Phân biệt video mới bằng <id> (Flow vẽ lại phần tử cũ).
  const MEDIA_SRC = /flow\.google\.com\/asb\/|flow-content\.google|usercontent\.goog|googleusercontent\.com|storage\.googleapis\.com/;
  const mediaKey = (m) => (m.currentSrc || m.src || m.poster || "").split("?")[0];
  const videoCards = () => {
    const out = [];
    for (const m of document.querySelectorAll("video, img")) {
      const src = m.currentSrc || m.src || "";
      if (m.closest("#" + PANEL_ID) || !MEDIA_SRC.test(src)) continue;
      const box = m.closest("button, [role=button], a, div.video-container, .clickable");
      // ảnh tĩnh (ảnh giày vừa dán) không phải video: chỉ nhận thẻ <video>, hoặc ảnh nhỏ trong ô có biểu tượng ▶
      const isVideo = m.tagName === "VIDEO" || (box && (box.matches("div.video-container") || /play_circle|play_arrow|▶/.test(box.textContent)));
      if (isVideo) out.push({ key: mediaKey(m), el: box || m, url: m.tagName === "VIDEO" ? src : null });
    }
    return out;
  };
  // 31/10 (chạy thật MT2187N): lưới "Tất cả nội dung" là danh sách ảo, trang không có thẻ <video> nào. Video của lượt này
  // = nút "Mở video trong trình chỉnh sửa" nằm SAU nút "Phê duyệt" cuối cùng trong khung chat.
  // Không lọc "đang hiện": khung chat thu gọn / cuộn đi thì nút vẫn nằm trong trang (31/10 G2506N: báo nhầm "chưa có").
  const OPEN_VIDEO = "Mở video trong trình chỉnh sửa";
  const latestTurnVideo = () => {
    const lastApprove = approveRadios().pop();
    const opens = [...document.querySelectorAll(`[aria-label="${OPEN_VIDEO}"]`)];
    // 12/12: hộp nút Phê duyệt biến mất sau khi duyệt → không còn mốc; turnVideo() vẫn chặn video cũ bằng chatKey + openCount
    return lastApprove ? opens.filter((b) => after(b, lastApprove)).pop() : opens.pop();
  };
  // <id> tài nguyên Flow: …/asb/<id>=s512-rw → …/asb/<id>
  const assetKey = (img) => ((img && (img.currentSrc || img.src)) || "").split("?")[0].split("=")[0];
  // Lưới "Tất cả nội dung": ô video = nút có biểu tượng play_circle + ảnh; ô MỚI NHẤT đứng đầu lưới (anh Kha 31/10).
  // Nút play_circle chỉ là chú thích chân ô (class footer-left, file chụp 14:40) — ảnh nằm chỗ khác trong ô: leo lên tới
  // khung chứa ảnh /asb/ (khung ô = nơi rê chuột và có nút ⋮).
  const gridVideos = () => {
    const out = [];
    for (const b of document.querySelectorAll("button, [role=button]")) {
      if (b.closest("#" + PANEL_ID) || b.getAttribute("aria-label") === OPEN_VIDEO || !/play_circle/.test(b.textContent)) continue;
      let box = b;
      for (let i = 0; i < 6 && box && !box.querySelector('img[src*="/asb/"]'); i++) box = box.parentElement;
      const img = box && box.querySelector('img[src*="/asb/"]');
      if (img && !out.some((v) => v.el === box)) out.push({ el: box, caption: b, key: assetKey(img) });
    }
    return out;
  };
  const openButtons = () => [...document.querySelectorAll(`[aria-label="${OPEN_VIDEO}"]`)];
  // 9/11 (Omni 1.2): ảnh nhỏ trong khung chat nay là storage.googleapis.com/ai-sandbox-videofx/image/<uuid>, không còn
  // cùng <id> /asb/ với ô lưới → lấy ảnh bất kỳ của nút làm khoá (không có thì "").
  const chatKey = (btn) => (btn ? assetKey(btn.querySelector("img.video-thumbnail, img")) : "");
  // 12/12: Flow bỏ nút "Mở video trong trình chỉnh sửa" khỏi khung chat (chat chỉ còn "Quá trình tạo video đã bắt đầu…") →
  // ghi thêm <id> mọi ô video trong lưới lúc bấm Tạo; video mới = ô có <id> chưa có trong danh sách đó.
  const turnSnapshot = () => ({ chatKey: chatKey(openButtons().pop()), openCount: openButtons().length, gridKeys: gridVideos().map((v) => v.key) });
  // Video của lượt này — CHỐNG NHẦM (31/10: v1.8.0 tải nhầm video G2506N thành CT2637D_1). Phải đủ:
  //  1. nút "Mở video trong trình chỉnh sửa" nằm sau "Phê duyệt" cuối khung chat, <id> ảnh khác nút cuối lúc bấm Tạo
  //     (before.chatKey) và số nút tăng so với lúc bấm Tạo (before.openCount, khi còn biết);
  //  2. ≥ 60 giây sau Phê duyệt (vòng chờ trong autoRun). Thiếu 1 điều → null, không tải.
  // Ô lưới cùng <id> (tile) chỉ còn là đường tải nhanh khi tìm được; 9/11 Omni 1.2: ảnh chat khác <id> ô lưới → tile null,
  // tải bằng chính nút chat của lượt này (đường B), nên vẫn đúng video.
  const turnVideo = (before) => {
    if (!before || typeof before.chatKey !== "string") return null;
    if (Array.isArray(before.gridKeys)) {
      // ô đang tạo có thanh tiến độ "23%" → chưa xong, bỏ qua
      // chỉ xét ô ĐẦU lưới (mới nhất đứng đầu): lưới là danh sách ảo, ô cũ cuộn tới có thể chưa nằm trong gridKeys
      const tile = gridVideos()[0];
      if (tile && tile.key && !before.gridKeys.includes(tile.key) && !/\d+\s*%/.test(tile.el.textContent)) return { chat: null, key: tile.key, tile };
    }
    const chat = latestTurnVideo();
    const key = chatKey(chat);
    if (!key || key === before.chatKey) return null;
    if (typeof before.openCount === "number" && openButtons().length <= before.openCount) return null;
    return { chat, key, tile: gridVideos().find((v) => v.key === key) || null };
  };
  // ô video đầu lưới đang tạo: chữ "15%" trong <flow-video-tile>, chưa có ảnh /asb/ (snapshot tay BN114V 12/12)
  const tileBusy = () => /\d+\s*%/.test((document.querySelector("flow-video-tile") || {}).innerText || "");
  const QUEUED_TEXT = /hàng chờ xử lý|lượng yêu cầu cao|đang chờ xử lý/i;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function step(name, check, timeoutMs) {
    const el = await new Promise(async (resolve) => {
      const start = Date.now();
      while (Date.now() - start < timeoutMs) {
        const found = check();
        if (found) return resolve(found);
        await sleep(1000);
      }
      resolve(null);
    });
    if (!el) throw new Error(`quá hạn ở bước "${name}" — anh làm tay tiếp giúp em`);
    return el;
  }

  // Chỉ nhận nút Phê duyệt / video XUẤT HIỆN SAU khi bấm Tạo: chụp danh sách phần tử cũ ngay trước khi bấm,
  // phần tử mới phải không nằm trong danh sách cũ và đứng sau tin nhắn cũ cuối cùng (khung trò chuyện có đồ của phiên trước).
  const isNew = (el, oldSet) => !oldSet.has(el);
  const after = (el, ref) => !ref || (ref.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);

    // Bấm như người: Flow nhiều chỗ chỉ nghe pointerdown / mousedown, .click() trơn có khi không ăn
  // (31/10 anh Kha: "phải nhấn 2-3 lần vô mới tải về").
  function realClick(el) {
    el.scrollIntoView({ block: "center" });
    const r = el.getBoundingClientRect();
    const opt = { bubbles: true, cancelable: true, view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0 };
    el.dispatchEvent(new PointerEvent("pointerdown", { ...opt, pointerType: "mouse", isPrimary: true }));
    el.dispatchEvent(new MouseEvent("mousedown", opt));
    el.dispatchEvent(new PointerEvent("pointerup", { ...opt, pointerType: "mouse", isPrimary: true }));
    el.dispatchEvent(new MouseEvent("mouseup", opt));
    el.dispatchEvent(new MouseEvent("click", opt));
  }

  // 13/12: bấm THẬT (background dùng chrome.debugger) — mũi tên gửi của Flow bỏ qua cú bấm giả; lỗi thì lùi về realClick
  async function trustedClick(el) {
    el.scrollIntoView({ block: "center" });
    await sleep(300);
    const r = el.getBoundingClientRect();
    const resp = await new Promise((res) => chrome.runtime.sendMessage(
      { action: "TRUSTED_CLICK", x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) },
      (x) => res(chrome.runtime.lastError ? null : x)));
    if (!resp || resp.status !== "success") realClick(el);
  }

  // Bấm rồi chờ kết quả; chưa có thì bấm lại (tối đa `tries` lần). Trả kết quả hoặc null.
  async function clickUntil(getEl, check, tries, waitMs) {
    for (let i = 0; i < tries; i++) {
      const el = getEl();
      if (!el) return null;
      realClick(el);
      const start = Date.now();
      while (Date.now() - start < waitMs) {
        const got = await check();
        if (got) return got;
        await sleep(500);
      }
    }
    return null;
  }

  // background ghi flowDownloadStartedAt mỗi khi Chrome bắt đầu 1 lượt tải (chrome.downloads.onCreated)
  const downloadStartedSince = (t) => new Promise((r) => chrome.storage.local.get(["flowDownloadStartedAt"], (st) => r((st.flowDownloadStartedAt || 0) > t)));
  const menu720 = () => [...document.querySelectorAll("[role=menuitem], [role=menuitemradio], [role=option], li, button")]
    .filter(visible).find((m) => /720p/.test(m.textContent) && m.textContent.length < 80);

  function hover(el) {
    const r = el.getBoundingClientRect();
    const opt = { bubbles: true, cancelable: true, view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    for (const t of ["pointerover", "pointerenter", "mouseover", "mouseenter", "pointermove", "mousemove"])
      el.dispatchEvent(t.startsWith("pointer") ? new PointerEvent(t, { ...opt, pointerType: "mouse", isPrimary: true }) : new MouseEvent(t, opt));
  }
  const menuItem = (re) => [...document.querySelectorAll("[role=menuitem], [role=menuitemradio]")].filter(visible).find((m) => re.test(m.textContent));
  const closeMenus = () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));

  // Đường (A), anh Kha 31/10: ô video đầu lưới → rê chuột → ⋮ "Tuỳ chọn khác" → "Tải xuống ▸" → "720p Kích thước gốc".
  // Trả true khi Chrome thật sự bắt đầu tải.
  async function gridDownload(tile) {
    let box = tile.el;  // khung ô chứa ảnh; nút ⋮ có thể nằm ở khung ngoài hơn
    for (let i = 0; i < 4 && box && !box.querySelector('[aria-label="Tuỳ chọn khác"]'); i++) box = box.parentElement;
    if (!box) return false;
    // khung phải là ĐÚNG 1 ô: 1 nút ⋮ và chỉ ảnh của video này — không thì có thể bấm ⋮ của ô khác
    const keys = new Set([...box.querySelectorAll('img[src*="/asb/"]')].map(assetKey));
    const mores = box.querySelectorAll('[aria-label="Tuỳ chọn khác"]');
    if (mores.length !== 1 || keys.size !== 1 || !keys.has(tile.key)) return false;
    const more = mores[0];
    box.scrollIntoView({ block: "center" });
    hover(box); hover(tile.el); hover(tile.caption);
    await sleep(600);
    const t0 = Date.now();
    const started = () => downloadStartedSince(t0);
    const dlItem = await clickUntil(() => more, () => menuItem(/Tải xuống/), 2, 4000);
    if (!dlItem) { closeMenus(); return false; }
    hover(dlItem);
    realClick(dlItem);
    const q720 = await step("menu 720p", menu720, 5000).catch(() => null);
    // 14/12 (46795N): Flow giờ hiện "Đang tải video của bạn xuống…" rồi mới đưa file cho Chrome (lâu hơn 12 giây) →
    // tiện ích báo lỗi, xoá tên đặt sẵn → file về tên Flow tự đặt. Thấy dòng đó thì chờ tới 3 phút, không bấm lại.
    const preparing = () => /Đang tải video của bạn xuống/i.test(document.body.innerText);
    let ok = q720 && await clickUntil(menu720, async () => (await started()) || preparing(), 2, 6000);
    if (ok && !(await started())) {
      const t1 = Date.now();
      ok = false;
      while (Date.now() - t1 < 180000 && !(ok = await started())) await sleep(1000);
    }
    if (!ok) closeMenus();
    return !!ok;
  }

  // Tải video của lượt cuối: mở trình chỉnh sửa (/edit/…) → "Tải nội dung nghe nhìn xuống" → 720p (nếu có menu) →
  // background đặt tên <output> (onDeterminingFilename theo flowActiveItem) → "Xong" quay về dự án. Mỗi bước tự bấm lại
  // tới 3 lần nếu Flow chưa phản hồi. Lượt cuối chưa có video (Flow còn tạo / xếp hàng) → báo chưa có, không lấy video cũ.
  async function downloadNew(itemId, output, before) {
    if (!before || typeof before.chatKey !== "string")
      throw new Error(`không chắc video nào là của mã ${itemId} (thiếu mốc lúc bấm Tạo) — anh tải tay, em ghi đã tải`);
    const turn = turnVideo(before);
    if (!turn) throw new Error(`chưa có video mới của mã ${itemId} (Flow còn đang tạo / xếp hàng) — video hiện ra thì bấm lại "⬇ Tải lại video"`);
    if (turn.tile && await gridDownload(turn.tile)) {
      showToast(`✅ Mã ${itemId}: đang tải video về Downloads/${output} (Chrome hỏi Save thì anh bấm Save).`);
      return;
    }
    if (!turn.chat) throw new Error(`đã thấy video mới của mã ${itemId} nhưng bấm ⋮ → Tải xuống không được — anh bấm tay Tải xuống trên ô video đầu lưới (tên file vẫn tự đặt ${output})`);
    // Dự phòng (B): mở trình chỉnh sửa từ đúng nút của lượt này trong khung chat
    const dlBtn = () => byLabel("Tải nội dung nghe nhìn xuống")[0];
    const dl = await clickUntil(() => turn.chat, dlBtn, 3, 10000);
    if (!dl) throw new Error(`bấm "Mở video" 3 lần mà Flow chưa mở trình chỉnh sửa — anh mở video rồi bấm "⬇ Tải lại video"`);
    await sleep(1000);
    const t0 = Date.now();
    const started = () => downloadStartedSince(t0);
    let ok = false;
    for (let i = 0; i < 3 && !ok; i++) {
      const item = await clickUntil(dlBtn, async () => menu720() || (await started() && "started"), 1, 5000);
      if (!item && i === 0) saveSnapshot(`sau_tai_${itemId}`);  // chụp ngay lúc bấm Tải xuống mà chưa thấy menu / tải
      if (item && item !== "started") {
        ok = !!(await clickUntil(() => menu720(), started, 2, 6000));
      } else ok = item === "started" || await started();
    }
    if (!ok) throw new Error(`đã bấm "Tải xuống" 3 lần mà Chrome chưa tải — anh bấm tay Tải xuống (tên file vẫn tự đặt ${output})`);
    showToast(`✅ Mã ${itemId}: đang tải video về Downloads/${output} (Chrome hỏi Save thì anh bấm Save).`);
    await sleep(4000);
    const done = byLabel("Đã chỉnh sửa xong cảnh")[0];
    if (done) realClick(done);
  }

  // Mã này còn là mã đang làm? Bấm Tạo mã khác (flowActiveItem + flowLastItem đổi) hoặc video mã này đã tải và ghi sổ
  // (cả 2 bị xoá) → vòng chờ cũ dừng lặng lẽ: không báo lỗi, không tải. 5/11: vòng chờ cũ quá hạn báo lỗi đã xoá
  // flowActiveItem của mã đang làm → video MT2187D tải về không được đổi tên.
  function stillMine(itemId) {
    return new Promise((resolve) => chrome.storage.local.get(["flowActiveItem", "flowLastItem"], (st) =>
      resolve([st.flowActiveItem, st.flowLastItem].some((x) => x && x.itemId === itemId))));
  }

  async function autoRun(itemId, output, nImages) {
    try {
      // kiểm lại ngay trước khi bấm Tạo: ảnh vẫn tải xong + ổn định, nút Tạo không bị khoá
      const up = await waitUploaded(nImages);
      if (!up.ok) throw new Error(notUploadedMsg(up, nImages));
      // 12/12: dự án Flow mới mặc định TẮT công tắc "Tác nhân Flow" (chế độ ảnh Nano Banana) → bấm Tạo không có hỏi Phê duyệt,
      // báo "không phản hồi sau 90 giây" (SP622V). Công tắc: aria-pressed="false" = tắt → bật trước khi bấm Tạo.
      const agentSwitch = byLabel("Tác nhân Flow").find((b) => b.getAttribute("aria-pressed") === "false");
      if (agentSwitch) {
        realClick(agentSwitch);
        await step("bật Tác nhân Flow", () => byLabel("Tác nhân Flow").some((b) => b.getAttribute("aria-pressed") === "true") || null, 8000)
          .catch(() => { throw new Error("không bật được công tắc Tác nhân Flow — anh bật tay (nút ✨ cạnh nút gửi) rồi bấm lại"); });
        await sleep(1000);
      }
      const submit = await step("bấm Tạo", () => byLabel("Bắt đầu tạo").filter((b) => !b.disabled && b.getAttribute("aria-disabled") !== "true").pop(), 60000);
      await sleep(3000);
      const oldRadios = new Set(approveRadios());
      const before = turnSnapshot();  // nút mở video cuối khung chat lúc bấm Tạo; lưu cho nút "Tải lại" (kể cả sau tải lại trang)
      chrome.storage.local.get(["flowLastItem"], (st) => {
        if (st.flowLastItem && st.flowLastItem.itemId === itemId) chrome.storage.local.set({ flowLastItem: { ...st.flowLastItem, beforeChatKey: before.chatKey, beforeGridKeys: before.gridKeys } });
      });
      // 12/12 (chạy thật BN114V): submit.click() trơn không gửi (câu lệnh nằm nguyên trong ô) → bấm như người, kiểm đã gửi, tối đa 3 lần
      // 13/12 anh Kha: v2.1.0 vẫn không gửi — kiểm "đã gửi" cũ sai: không thấy ô aria-label "Bạn muốn tạo những gì?" là tưởng đã gửi,
      // ô đầu lưới đang tạo video CŨ cũng tưởng đã gửi → không bấm lại. Giờ: đã gửi = ô câu lệnh (ô dán kịch bản) còn < 5 chữ,
      // hoặc có nút Phê duyệt mới, hoặc ô đầu lưới chuyển sang đang tạo (trước đó không). Mỗi lần: bấm mũi tên, chưa ăn thì Enter.
      const busyBefore = tileBusy();
      const textLeft = () => { const b = promptBox(); return b ? b.innerText.trim().length : 999; };
      const sent = () => textLeft() < 5 || approveRadios().some((r) => isNew(r, oldRadios)) || (!busyBefore && tileBusy());
      const pressEnter = () => {
        const b = promptBox(); if (!b) return;
        b.focus();
        for (const type of ["keydown", "keypress", "keyup"])
          b.dispatchEvent(new KeyboardEvent(type, { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true }));
      };
      let gone = false;
      for (let i = 0; i < 3 && !gone; i++) {
        const btn = byLabel("Bắt đầu tạo").filter((b) => !b.disabled && b.getAttribute("aria-disabled") !== "true").pop() || submit;
        await trustedClick(btn);
        gone = !!(await step("gửi câu lệnh", () => sent() || null, 6000).catch(() => null));
        if (!gone && !sent()) { pressEnter(); gone = !!(await step("gửi câu lệnh (Enter)", () => sent() || null, 6000).catch(() => null)); }
      }
      if (!gone) throw new Error("đã bấm nút gửi (mũi tên) 3 lần mà Flow chưa nhận câu lệnh — anh bấm tay mũi tên");
      chrome.runtime.sendMessage({ action: "FLOW_RESULT", ok: true, message: `⏳ Mã ${itemId}: đã bấm Tạo trên Flow.` });
      showToast(`⏳ Mã ${itemId}: đã bấm Tạo, chờ Flow hỏi phê duyệt…`);

      // 30/10: dự án cũ "Test Omni" bị kẹt phiên tác nhân — gửi đi mà không có phản hồi → báo rõ sau 90 giây
      // 12/12: Flow có lúc KHÔNG hỏi Phê duyệt mà tạo luôn (ô đầu lưới hiện "5%") → thấy ô đang tạo thì đi tiếp, không chờ nút
      const newApprove = () => approveRadios().filter((r) => isNew(r, oldRadios) && r.getAttribute("aria-checked") !== "true").pop();
      const started = await step("Phê duyệt", () => newApprove() || (tileBusy() && "busy"), 90000)
        .catch(() => { throw new Error("dự án Flow không phản hồi sau 90 giây (không hỏi Phê duyệt, không thấy video đang tạo) — anh thử tạo dự án Flow mới rồi bấm lại"); });
      if (started !== "busy") {
        await sleep(1000);
        await trustedClick(started);
      }
      const approvedAt = Date.now();
      showToast(`⏳ Mã ${itemId}: đã Phê duyệt, đang tạo video (vài phút) — để tab này mở…`);

      // Video mới: địa chỉ ảnh / video chưa có trước khi bấm Tạo, ít nhất 60 giây sau khi phê duyệt.
      // Chờ 15 phút; Flow báo "hàng chờ xử lý" (nhiều người dùng) thì chờ tới 30 phút (31/10).
      // Mỗi 30 giây ghi tiến độ lên khung nổi (biết tự chạy còn sống); 5 phút chưa thấy video thì tự chụp trang 1 lần
      // (data/logs/flow_snapshot_*_cho_<mã>.json) để sửa khi Flow đổi giao diện (31/10: bản 98d8edf vẫn không tải).
      let queued = false, lastBeat = 0, snapped = false;
      while (true) {
        const waited = Date.now() - approvedAt;
        if (waited - lastBeat >= 30000) {
          lastBeat = waited;
          chrome.runtime.sendMessage({ action: "FLOW_RESULT", ok: true,
            message: `⏳ Mã ${itemId}: chờ video ${Math.round(waited / 60000)} phút${queued ? " (Flow đang xếp hàng)" : ""}` });
        }
        if (!snapped && waited > 5 * 60000) { snapped = true; saveSnapshot(`cho_${itemId}`); }
        if (!queued && QUEUED_TEXT.test(document.body.innerText.slice(-6000))) {
          queued = true;
          showToast(`⏳ Mã ${itemId}: Flow đang xếp hàng (nhiều yêu cầu) — em chờ tới 30 phút, để tab này mở…`);
        }
        if (lastBeat === waited && !(await stillMine(itemId))) return;  // 30 giây kiểm 1 lần
        if (waited > 60000 && turnVideo(before)) break;
        if (waited > (queued ? 30 : 15) * 60000) throw new Error(`quá hạn ở bước "chờ video xong" — video xong thì anh bấm "⬇ Tải lại video" trong khung Omni`);
        await sleep(2000);
      }
      await sleep(3000);
      if (!(await stillMine(itemId))) return;
      await downloadNew(itemId, output, before);
    } catch (e) {
      if (!(await stillMine(itemId))) return;  // lỗi của mã đã xong / đã thay bằng mã khác: không báo, không đụng mã đang làm
      showToast(`⚠️ Mã ${itemId}: ${e.message}`, true);
      chrome.runtime.sendMessage({ action: "FLOW_RESULT", ok: false, itemId, message: `⚠️ Mã ${itemId}: ${e.message}` });
      saveSnapshot(`loi_${itemId}`);
    }
  }

  // ===== Ghi cấu trúc trang (chỉ đọc, không bấm) → data/logs/flow_snapshot_*.json qua native host (30/10: Flow đổi
  // sang giao diện "Tác nhân", extension kẹt ở "Phê duyệt"). Tự ghi khi tự chạy bị lỗi; nút 📋 trong khung để ghi tay.
  function snapshot() {
    const vis = (el) => el.offsetParent !== null;
    const short = (t, n = 80) => (t || "").replace(/\s+/g, " ").trim().slice(0, n);
    const pick = (sel, n = 150) => [...document.querySelectorAll(sel)].filter(vis).slice(-n);
    return {
      url: location.href, at: new Date().toISOString(),
      buttons: pick("button,[role=button]", 250).filter((b) => !b.closest("#" + PANEL_ID)).map((b) => ({
        aria: b.getAttribute("aria-label"), text: short(b.textContent, 60), disabled: !!b.disabled || b.getAttribute("aria-disabled") === "true",
        pressed: b.getAttribute("aria-pressed"), cls: short(b.className && b.className.baseVal !== undefined ? "" : b.className, 80) })),
      roles: pick("[role=radio],[role=dialog],[role=alertdialog],[role=menuitem],[role=option],[role=checkbox],[role=switch],[role=tab],[role=status],[role=alert],[role=log]")
        .map((el) => ({ role: el.getAttribute("role"), aria: el.getAttribute("aria-label"), checked: el.getAttribute("aria-checked"), text: short(el.textContent, 120) })),
      textboxes: pick("[contenteditable=true],textarea").map((el) => ({ aria: el.getAttribute("aria-label"), len: (el.innerText || el.value || "").length })),
      // 9/11: lượt 15 giây đứng ở bước dán ảnh — ghi trạng thái từng ô ảnh + khung ô câu lệnh để biết Flow nhận ảnh tới đâu
      chipState: (() => { try { return uploadState(0); } catch (e) { return String(e); } })(),
      chipHtml: chips().slice(0, 8).map((c) => short(c.outerHTML, 300)),
      promptArea: (() => { const b = promptBox(); let e = b; for (let i = 0; i < 3 && e && e.parentElement; i++) e = e.parentElement; return e ? short(e.outerHTML, 1500) : null; })(),
      focus: document.hasFocus(), hidden: document.hidden,
      chips: chipCount(), videoCards: videoCards().map((c) => c.key.slice(-60)), turnVideo: !!latestTurnVideo(), gridTop: gridVideos().slice(0, 3).map((v) => v.key.slice(-30)), chatLast: chatKey(openButtons().pop()).slice(-30), openCount: openButtons().length, version: chrome.runtime.getManifest().version,
      overlay: short((document.querySelector(".cdk-overlay-container") || {}).innerText, 400),
      media: pick("video,img", 60).map((m) => ({ tag: m.tagName, src: (m.currentSrc || m.src || "").slice(0, 90), w: m.naturalWidth || m.videoWidth || 0 })),
      tail: short(document.body.innerText.slice(-4000), 4000),
    };
  }

  function saveSnapshot(label) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage({ action: "FLOW_SNAPSHOT", label, snapshot: snapshot() }, (r) => resolve(r));
      } catch (e) { resolve({ status: "error", message: e.message }); }
    });
  }

  // ===== Khung nổi hàng chờ trên trang dự án Flow (30/10): giống popup — mã · tên file · kiểu · bối cảnh, nút Tạo video,
  // dòng trạng thái flowLastResult. Để làm được cả khi không mở được popup (vd Claude in Chrome). id cố định để tìm:
  // #omni-flow-panel, nút button[data-item-id="<mã>"], trạng thái #omni-flow-status, danh sách #omni-flow-list.
  const PANEL_ID = "omni-flow-panel";
  const isProjectPage = () => /^\/project\//.test(location.pathname) && !/\/tool\//.test(location.pathname);

  function panelStatus() {
    const el = document.getElementById("omni-flow-status");
    if (!el) return;
    chrome.storage.local.get(["flowActiveItem", "flowLastResult"], (st) => {
      const lines = [];
      if (st.flowLastResult && st.flowLastResult.message) lines.push(st.flowLastResult.message);
      if (st.flowActiveItem && st.flowActiveItem.itemId) lines.push(`Đang làm mã ${st.flowActiveItem.itemId} (${st.flowActiveItem.output || ""})…`);
      el.textContent = lines.join("\n") || "Chọn mã cần làm video.";
      el.style.color = st.flowLastResult && st.flowLastResult.ok === false ? "#ff8a80" : "#e0e0e0";
    });
    chrome.storage.local.get(["flowLastItem", "flowActiveItem"], (st) => {
      const btn = document.getElementById("omni-flow-redownload");
      if (!btn) return;
      const last = st.flowLastItem || st.flowActiveItem;
      btn.style.display = last && last.itemId ? "inline-block" : "none";
      if (last) btn.textContent = `⬇ Tải lại video ${last.itemId}`;
    });
  }

  // 31/10: video đã xong trên Flow mà extension lỡ không tải (Flow xếp hàng lâu, đổi giao diện) → tải bù cho mã vừa làm.
  // Anh mở sẵn video thì bấm Tải xuống luôn; không thì tìm video mới so với lúc bấm Tạo (nếu tab chưa tải lại).
  async function redownload() {
    const status = document.getElementById("omni-flow-status");
    const item = await new Promise((r) => chrome.runtime.sendMessage({ action: "FLOW_REARM" }, r));
    if (!item || item.status !== "success") {
      status.textContent = `⚠️ ${item ? item.message : "Không gọi được extension"}`;
      return;
    }
    status.textContent = `⏳ Đang tải lại video mã ${item.itemId} (${item.output})…`;
    try {
      await downloadNew(item.itemId, item.output, typeof item.beforeChatKey === "string" ? { chatKey: item.beforeChatKey, gridKeys: item.beforeGridKeys } : null);
    } catch (e) {
      chrome.runtime.sendMessage({ action: "FLOW_RESULT", ok: false, itemId: item.itemId, message: `⚠️ Mã ${item.itemId}: ${e.message}` });
      showToast(`⚠️ Mã ${item.itemId}: ${e.message}`, true);
    }
  }

  function panelList() {
    const list = document.getElementById("omni-flow-list");
    if (!list) return;
    chrome.runtime.sendMessage({ action: "FLOW_LIST" }, (resp) => {
      list.textContent = "";
      if (!resp || resp.status !== "success") {
        list.textContent = `⚠️ ${resp ? resp.message : "Không kết nối được Native Host"}`;
        return;
      }
      if (!resp.items.length) list.textContent = "Không có mã nào đang chờ video.";
      else if (!window.__omniPanelExpanded) {  // có mã thì bung danh sách (1 lần mỗi lần tải trang)
        window.__omniPanelExpanded = true;
        const panel = document.getElementById(PANEL_ID);
        if (panel && panel.expand) panel.expand();
      }
      resp.items.forEach((item) => {
        const row = document.createElement("div");
        row.style.cssText = "display:flex;gap:6px;align-items:center;margin:4px 0;";
        const label = document.createElement("span");
        label.textContent = `${item.itemId} ${item.title || ""}`;
        label.title = label.textContent;
        label.style.cssText = "flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;";
        const btn = document.createElement("button");
        btn.textContent = "Tạo video";
        btn.dataset.itemId = item.itemId;
        btn.style.cssText = "background:#1a73e8;color:#fff;border:0;border-radius:4px;padding:3px 8px;cursor:pointer;font:12px sans-serif;";
        btn.addEventListener("click", () => {
          btn.disabled = true;
          document.getElementById("omni-flow-status").textContent = `Đang làm mã ${item.itemId}…`;
          chrome.runtime.sendMessage({ action: "FLOW_FILL", itemId: item.itemId }, () => {
            btn.disabled = false;
            panelStatus();
          });
        });
        row.appendChild(label);
        row.appendChild(btn);
        list.appendChild(row);
      });
    });
  }

  function ensurePanel() {
    const existing = document.getElementById(PANEL_ID);
    if (!isProjectPage()) {
      if (existing) existing.remove();
      return;
    }
    if (existing) return;
    const panel = document.createElement("div");
    panel.id = PANEL_ID;
    // góc TRÁI dưới: khung chat tác nhân của Flow chiếm bên phải và che danh sách (30/10)
    panel.style.cssText = `position:fixed;left:12px;bottom:12px;z-index:2147483647;width:360px;max-width:calc(100vw - 24px);
      max-height:45vh;display:flex;flex-direction:column;
      background:#202124;color:#e0e0e0;border:1px solid #5f6368;border-radius:8px;padding:8px 10px;
      font:12px -apple-system,sans-serif;box-shadow:0 2px 10px rgba(0,0,0,.5);`;
    const head = document.createElement("div");
    head.style.cssText = "display:flex;justify-content:space-between;align-items:center;font-weight:600;flex:0 0 auto;";
    head.textContent = `🎬 Omni · hàng chờ · v${chrome.runtime.getManifest().version}`;
    const tools = document.createElement("span");
    const refresh = document.createElement("button");
    refresh.id = "omni-flow-refresh";
    refresh.textContent = "↻";
    const toggle = document.createElement("button");
    toggle.id = "omni-flow-toggle";
    toggle.textContent = "–";
    const snap = document.createElement("button");
    snap.id = "omni-flow-snapshot";
    snap.textContent = "📋";
    snap.title = "Ghi cấu trúc trang Flow lúc này (chỉ đọc, không bấm gì) để sửa extension";
    snap.addEventListener("click", async () => {
      const r = await saveSnapshot("tay");
      document.getElementById("omni-flow-status").textContent = r && r.status === "success" ? `📋 Đã ghi ${r.path.split("/").pop()}` : `⚠️ Chưa ghi được: ${r ? r.message : ""}`;
    });
    for (const b of [snap, refresh, toggle]) {
      b.style.cssText = "background:none;color:#e0e0e0;border:1px solid #5f6368;border-radius:4px;margin-left:4px;cursor:pointer;";
      tools.appendChild(b);
    }
    head.appendChild(tools);
    const body = document.createElement("div");
    body.id = "omni-flow-body";
    body.style.cssText = "overflow-y:auto;min-height:0;flex:1 1 auto;";
    const status = document.createElement("div");
    status.id = "omni-flow-status";
    status.style.cssText = "white-space:pre-line;margin:6px 0;";
    const redl = document.createElement("button");
    redl.id = "omni-flow-redownload";
    redl.title = "Video đã xong trên Flow mà chưa về Downloads → tải bù (đặt đúng tên file)";
    redl.style.cssText = "display:none;background:#188038;color:#fff;border:0;border-radius:4px;padding:3px 8px;margin:0 0 6px;cursor:pointer;font:12px sans-serif;";
    redl.addEventListener("click", async () => { redl.disabled = true; await redownload(); redl.disabled = false; });
    const list = document.createElement("div");
    list.id = "omni-flow-list";
    body.appendChild(status);
    body.appendChild(redl);
    body.appendChild(list);
    panel.appendChild(head);
    panel.appendChild(body);
    document.body.appendChild(panel);
    let collapsed = false;
    try { collapsed = localStorage.getItem("omniFlowPanelCollapsed") === "1"; } catch (e) {}
    const applyCollapsed = () => { body.style.display = collapsed ? "none" : "block"; toggle.textContent = collapsed ? "+" : "–"; };
    panel.expand = () => { collapsed = false; applyCollapsed(); };
    applyCollapsed();
    toggle.addEventListener("click", () => {
      collapsed = !collapsed;
      try { localStorage.setItem("omniFlowPanelCollapsed", collapsed ? "1" : "0"); } catch (e) {}
      applyCollapsed();
    });
    refresh.addEventListener("click", () => { panelStatus(); panelList(); });
    panelStatus();
    panelList();
  }

  chrome.storage.onChanged.addListener((changes) => {
    if (changes.flowLastResult || changes.flowActiveItem || changes.flowLastItem) panelStatus();
    if (changes.flowLastResult && changes.flowLastResult.newValue && /Đã lưu video/.test(changes.flowLastResult.newValue.message || "")) panelList();
  });
  ensurePanel();
  setInterval(ensurePanel, 2000);  // Flow đổi trang không tải lại (SPA)

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action !== "FLOW_FILL") return false;
    fill(message).then((resp) => {
      if (resp.status !== "success") saveSnapshot(`dan_${message.itemId}`);  // dán ảnh / kịch bản hỏng → chụp trang để sửa
      showToast(resp.status === "success"
        ? `✅ Đã điền mã ${message.itemId}: ${message.files.length - 1} ảnh + kịch bản. Đang tự bấm Tạo…`
        : `⚠️ ${resp.message}`, resp.status !== "success");
      sendResponse(resp);
      if (resp.status === "success" && message.autoRun) autoRun(message.itemId, message.output || `${message.itemId}.mp4`,
        message.files.filter((f) => f.slot !== "script").length);
    });
    return true;
  });
})();
