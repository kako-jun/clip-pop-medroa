# DESIGN.md

clip-pop-medroa — Design System

## 兄弟アプリ共通の規則（設定画面）

clip-pop-medroa と keyboardrum は兄弟アプリで、**設定画面の骨格を揃える**。この節は両リポの `DESIGN.md` で**同じ節構成・同じ内容**にする（正本はこの節。変えるときは相手リポ <https://github.com/kako-jun/keyboardrum> の同節も同じ変更を入れる）。違ってよいのは配色・雰囲気だけ（medroa=dark/light/custom テーマ、keyboardrum=夜のライブハウス風ダーク固定）。

### 画面構成
- 見出し（アプリ名）＋閉じるボタン → 本文。本文の先頭に状態警告（あれば常時表示）、続いて**タブ**（設定グループの切替）、その下に選択中のグループの行の並び。全グループを縦に積まない（縦積みは縦長になりすぎるため廃止）。
- タブの体裁はセグメントに準じる: 角丸 8px・1px の `rgba(255,255,255,0.4)` 枠にグループ名を均等に並べ、選択中は `rgba(255,255,255,0.22)` 地＋600。タブの文字は 0.8rem（グループ名が1行に収まる大きさ）。キーボードは矢印キーで移動できること。
- プレビューは設定グループではない（操作の即時フィードバック）ためタブに入れず、本文の末尾に常時表示する。
- 1行 = 左にラベル、右に部品（最小高 40px）。ラベルは 0.95rem / 600、セクション見出し（プレビュー等、タブ外の小見出し）は 0.85rem / 600 / 字間 0.04em / 不透明度 0.7。
- タブバーは設定行ではなくコントロール帯であり、上記「1行」の最小高 40px の対象外である。
- ※この画面構成の変更は medroa 側で先行したもの。keyboardrum の同節にも同じ変更を入れて揃えること。

### 部品
| 部品 | 形 |
| --- | --- |
| スイッチ（オンオフ） | 40×24px・角丸 12px の軌道＋18px の白い丸。オン=アクセント色 `#0a84ff`、オフ=`rgba(255,255,255,0.2)`。120ms |
| スライダー | 幅 140px・アクセント色 `#0a84ff`、右に現在値（単位付き・右寄せ） |
| セレクト | 角丸 8px・1px の `rgba(255,255,255,0.4)` 枠・パディング `6px 12px` |
| セグメント（2〜3択） | 角丸 8px の枠に択を並べ、選択中は `rgba(255,255,255,0.22)` |
| ボタン | 角丸 8px・同じ枠・パディング `6px 12px` |

フォーカスは `2px solid #fff` のアウトライン（キーボード操作で見えること）。

### 余白・角丸グリッド
4px 基準。行内ギャップ 16px、本文の要素間（警告・タブ・パネル・プレビュー間）16px、パネル内側 24px。角丸は 8px（部品）/ 10px（案内）/ 18px（パネル）。

### 挙動
- **即反映**: 操作したら保存・反映する（OK/適用ボタンなし・再起動不要）。保存は 400ms デバウンス。
- **タブの保持**: 設定を閉じて開き直しても、同一セッション内では最後に選んだタブが保持される（アプリ再起動時は先頭のタブに戻る）。保持はテストで実ボタンのクリック経路まで検証している（`setFormFromConfig` 内部については、主要なタブ操作トークンを含まないことを静的ガードで確認している）。
- **タブのキーボード操作**: ArrowLeft / ArrowRight で移動、Home / End で先頭・末尾へ。ArrowUp / ArrowDown は対象外。
- 他のキーを暗黙に変えない（キーは直交）。無効な部品は disabled にして理由が分かる位置に置く。

### 案内メッセージ
- 状態に関する警告は**設定画面の先頭に常時表示**（`rgba(255,59,48,0.18)` 地・赤枠・角丸 10px・0.9rem）。暗黙にしない。例: 通知がすべてオフのとき。
- 補足は各セクション末尾の 0.85rem・不透明度 0.7 の注記。

## medroa の配色・通知色

- 通知の色の意味: **赤 `rgb(255,59,48)` = クリップボードに入った（copy）、青 `rgb(10,132,255)` = 空になった（clear）**。
- **色の主役は右下のトースト**。トーストの面自体がイベント色で色付く（dark/light はガラス面にイベント色を重ね、custom はユーザー画像を面とするためイベント色のリングで囲む。下記 §2・§4 参照）。設定プレビューも同じ経路で色付く。
- 帯・全画面フラッシュは「トーストだけだと分かりにくい」ための**視認性の補助**であり、色の主役ではない。トーストと同じ色を共有する（帯・全画面の色は `frontend/overlay.js` の `COLORS` が正本）。
- 帯: 表示先モニタ（規則は docs/platforms.md 参照）の右辺・幅 48px（8〜400）・縦は画面全高・不透明度 0.35（上限 0.8）。全画面: 不透明度 0.25（上限 0.5）。
- 動き: 約 400ms（150〜1500）で 0 → ピーク（30%地点）→ 0 の 1 回だけ。連続点滅・強い白フラッシュは使わない（光過敏への配慮）。
- トーストをオフにしたとき、︙メニューへの入口として `rgba(0,0,0,0.35)` の小さなハンドルを隅に残す。ハンドルは通知ではないので**無色（中立）**のままにする（handle-only に入るとき kind クラスを外して保証する）。
- kind クラス（`copy` / `clear`）は表示中のみ意味を持ち、表示のたびに `configureVisual` が付け替える（描画されない経路では付けない）。handle-only では kind クラスが外れることに加え、CSS 側でも handle-only の規則が kind 規則より優先されるため、ハンドルにイベント色は漏れない。

## 1. Visual Theme & Atmosphere

Floating glassmorphism notification. A frameless, transparent Tauri window that appears briefly over other apps — a clipboard toast that's nearly invisible until it matters. Semi-transparent dark surfaces with backdrop blur create a glass panel effect. The UI exists at the periphery of attention.

Dark/light/custom themes. Custom mode allows user-selected background images.

## 2. Color Palette & Roles

No CSS variables — inline styles and raw values.

### Dark Theme (Default)

| Color                        | Usage                    |
| ---------------------------- | ------------------------ |
| `rgba(0,0,0,0.5)`           | Notification surface bg  |
| `rgba(255,59,48,0.45)` over `rgba(0,0,0,0.5)` | Notification surface bg (copy tint) |
| `rgba(10,132,255,0.45)` over `rgba(0,0,0,0.5)` | Notification surface bg (clear tint) |
| `rgba(15,15,15,0.9)`        | Menu bg                  |
| `rgba(18,18,24,0.88)`       | Settings panel bg        |
| `#fff`                       | Primary text             |
| `rgba(255,255,255,0.7)`     | Secondary text           |
| `rgba(255,255,255,0.4)`     | Button borders           |
| `rgba(255,255,255,0.12)`    | Hover bg                 |
| `rgba(255,255,255,0.1)`     | Subtle borders           |
| `rgba(255,255,255,0.08)`    | Button fill              |

### Light Theme

| Color                        | Usage                    |
| ---------------------------- | ------------------------ |
| `rgba(255,255,255,0.75)`    | Notification surface bg  |
| `rgba(255,59,48,0.35)` over `rgba(255,255,255,0.75)` | Notification surface bg (copy tint) |
| `rgba(10,132,255,0.35)` over `rgba(255,255,255,0.75)` | Notification surface bg (clear tint) |
| `rgba(255,255,255,0.95)`    | Menu bg                  |
| `#111`                       | Primary text             |

Custom theme: the surface stays transparent (the user's image is the surface); the event colour appears as a 2px ring — `box-shadow: 0 0 0 2px rgba(255,59,48,0.9)` (copy) / `rgba(10,132,255,0.9)` (clear), plus the usual drop shadow.

## 3. Typography Rules

### Font Families

| Context | Family                                                           |
| ------- | ---------------------------------------------------------------- |
| UI      | `"Inter", "Noto Sans JP", system-ui, -apple-system, sans-serif` |
| Icons   | `"DejaVu Sans", "Noto Sans Symbols 2", "Segoe UI Symbol", sans-serif` |

### Type Scale

| Element        | Size     | Weight | Notes           |
| -------------- | -------- | ------ | --------------- |
| Settings title | `1.3rem` | 700    |                 |
| Message        | `1rem`   | 600    |                 |
| Field label    | `0.95rem`| 600    |                 |
| Menu item      | `0.95rem`| normal |                 |
| Icon           | `1.35rem`| —      | Line-height 1   |
| Note/path      | `0.85rem`| —      | Opacity 0.7-0.8 |
| Range value    | `0.9rem` | —      | Opacity 0.9     |

### Icons

Unicode symbols: `⧉` (copy), `⌦` (clear), `⚙` (settings), `⏻` (power).

## 4. Component Stylings

### Notification Surface

- Background: `rgba(0,0,0,0.5)` (dark) / `rgba(255,255,255,0.75)` (light), tinted with the event colour (dark: event colour at 0.45 over the base; light: 0.35 over the base). Custom: transparent surface with a 2px event-colour ring (`box-shadow`)
- Border radius: `12px`
- Padding: `12px`
- Backdrop filter: `blur(6px)`
- Shadow: `0 10px 32px rgba(0,0,0,0.35)`
- Layout: flex row, `gap: 12px`
- Width: 280-360px

### Menu

- Background: `rgba(15,15,15,0.9)`
- Border radius: `10px`
- Shadow: `0 12px 32px rgba(0,0,0,0.5)`
- Items: `8px 16px` padding, hover `rgba(255,255,255,0.12)`

### Settings Panel

- Background: `rgba(18,18,24,0.88)`
- Backdrop filter: `blur(16px)`
- Border radius: `18px`
- Padding: `24px`
- Shadow: `0 20px 50px rgba(0,0,0,0.5)`
- Position: absolute, `inset: 32px`

### Image Picker Button

- Border: `1px solid rgba(255,255,255,0.4)`
- Background: `rgba(255,255,255,0.08)`
- Border radius: `8px`
- Padding: `6px 12px`

## 5. Layout Principles

### Window

- Collapsed: `420 × 260px`
- Settings expanded: `460 × 640px`
- Frameless, transparent, always-on-top, skip-taskbar

### Notification Positioning

Corner classes: bottom-right/left, top-right/left. Offset `32px` from edges.

### Spacing (4px base)

| Value | Usage |
| ----- | ----- |
| 4px   | Menu vertical padding |
| 8px   | Gaps, icon spacing |
| 12px  | Surface padding, button padding |
| 16px  | Menu item horizontal padding, header margin, settings body gap |
| 24px  | Settings panel padding |
| 32px  | Window edge margins |

## 6. Depth & Elevation

### Shadows

| Context      | Shadow                                   |
| ------------ | ---------------------------------------- |
| Notification | `0 10px 32px rgba(0,0,0,0.35)`          |
| Menu         | `0 12px 32px rgba(0,0,0,0.5)`           |
| Settings     | `0 20px 50px rgba(0,0,0,0.5)`           |

### Backdrop Blur

- Notification: `blur(6px)`
- Settings: `blur(16px)`

### Border Radius

| Component    | Radius |
| ------------ | ------ |
| Buttons      | `8px`  |
| Menu         | `10px` |
| Notification | `12px` (surface), `14px` (container) |
| Settings     | `18px` |

### Z-Index

- Notification: `10`

## 7. Do's and Don'ts

### Do

- Use `backdrop-filter: blur()` on all surface components
- Keep notification width between 280-360px
- Use `rgba` colors for all backgrounds — transparency is the identity
- Apply `0.08s ease` transitions on show/hide (snappy)
- Use Unicode symbols for icons (no icon library)
- Support dark/light/custom image themes

### Don't

- Add solid opaque backgrounds — everything must be translucent
- Use border-radius above `18px`
- Add scroll to the notification (it must fit in view)
- Import external icon libraries — Unicode symbols match the minimal aesthetic

### Transitions

| Context           | Duration | Timing |
| ----------------- | -------- | ------ |
| Show notification | 360ms    | ease   |
| Hide notification | 360ms    | ease   |
| Hover states      | instant  | —      |

## 8. Responsive Behavior

Desktop-only Tauri app. Fixed window sizes (420×260 / 460×640 with settings). No breakpoints.

Public web page (no Tauri): the page has two views — a top view and the settings view — connected both ways by always-visible entries: the "Settings" links on the top view and "Back to top" at the head of the settings view (the window's close button is hidden on the web); the URL hash mirrors the settings view (`#settings`), so browser Back retraces the switch. Nothing is saved from the web page.

The top view is a landing page (Issue #32). Its canvas is not an app surface but the scene the app lives in: a dark, desktop-wallpaper-like gradient (deep dusk base with a soft red/blue glow echoing the two event colours) behind both web views, with the app's glass surfaces on top of it. The hero pairs the one-line value proposition with the primary CTA — downloading the desktop edition from GitHub Releases — and a live demo scene: the toast is the real one (same parts, same recipe), the copy toast fires once on load, and the band / full-screen flashes are replayed on page-level layers with overlay.js's recipe, since the web page has no overlay window. Below the hero: the colour-coding section (sample toasts built from the real toast parts), features written as benefits (never a list of settings), three steps, a Web-vs-desktop comparison table that states plainly that the web edition cannot watch the clipboard, an FAQ, a closing CTA, and a minimal footer. The counter/version footer-meta sits below everything as before, in light text on the dark canvas.

The settings panel keeps its window frame on the web too — it keeps its 32px inset and the framed panel styling in §4 applies in both apps and both modes (Issue #29; the frameless web variant from #22 was reverted).

## 9. Agent Prompt Guide

### When generating UI for this project

- Glassmorphism: translucent `rgba` backgrounds + `backdrop-filter: blur()`
- Frameless Tauri window, always-on-top, skip-taskbar
- Unicode icons only: ⧉ ⌦ ⚙ ⏻
- Inter + Noto Sans JP font stack
- Three themes: dark (default), light, custom image
- 360ms show/hide animation with `translateY(10px)` slide
- Corner positioning with `32px` offset
- Settings panel expands window from 260px to 640px height
- No CSS framework — raw CSS with inline styles
- Monochromatic transparency palette — white or black at varying opacity
