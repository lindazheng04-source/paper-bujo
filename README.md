# 紙上收件匣（Paper Bujo Inbox）

極簡的離線子彈筆記收件匣與輕量 RPG 每日任務板。
零後端、零聯網、零追蹤、零推播通知，資料完全保存在瀏覽器本機 `localStorage`，目標是每天花三分鐘整理後就關掉螢幕，回歸實體拍紙本與專注時光。

## 檔案架構

- `index.html`：語意化單頁版面與離線圖示
- `manifest.json`：支援手機瀏覽器「加入主畫面」
- `css/tokens.css`：米白紙張色盤（`#F7F4EF`）、系統字體與留白變數
- `css/style.css`：雙欄手帳排版與響應式樣式
- `js/storage.js`：`localStorage` 讀寫、向下相容資料驗證、JSON 匯出與匯入
- `js/store.js`：未來誌排序、本週待辦池、多日打卡暫存區與批次轉移、抄到紙上與 EXP 經驗值邏輯
- `js/render.js`：各核心區塊的純 UI 渲染
- `js/app.js`：表單、一鍵複製與事件控制層
- `sw.js`：離線快取 Service Worker（目前快取版本：`paper-bujo-v2`）

## 使用方式

1. 直接用瀏覽器開啟 `index.html` 即可離線使用。
2. 亦可直接推送到 GitHub Pages，在手機瀏覽器中「加入主畫面」當作離線手帳使用。
3. 透過頁尾角落的「匯出 JSON 備份」與「匯入 JSON」即可在電腦與手機之間同步資料。
