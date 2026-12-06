# CLAUDE.md

このファイルはClaude Codeがこのリポジトリで作業する際のガイダンスを提供します。

## プロジェクト概要

Clip Pop MedroaはTauri v2で構築された軽量なクリップボード通知オーバーレイです。クリップボードイベントを監視し、コピー/クリアアクションに対してトースト通知を表示します。

## アーキテクチャ

- **バックエンド**: Rust + Tauri v2 (`src-tauri/`)
  - `src/main.rs` - コアロジック: クリップボードポーリング、設定管理、ロケール読み込み
  - `arboard`でクロスプラットフォームのクリップボードアクセス
  - `serde_yaml`によるYAMLベースの設定
- **フロントエンド**: プレーンHTML/CSS/JS (`frontend/`) - バンドラー不要
  - `index.html` - オーバーレイUIの構造
  - `styles.css` - テーマ用スタイル (dark/light/custom)
  - `main.js` - Tauri IPC、クリップボードポーリング、UIロジック、設定画面
  - `overlay.html` / `overlay.css` / `overlay.js` - 帯・全画面フラッシュ窓のページ（Rust が `eval` で `__flash` を呼ぶ）

## よく使うコマンド

```bash
# 開発
npm run tauri:dev          # ホットリロード付き開発モードで実行
npm run tauri:build        # 本番用バイナリをビルド

# コード品質
npm run fmt                # Rustコードをフォーマット
npm run lint               # Rustフォーマットをチェック
cargo test                 # Rustテストを実行 (src-tauri/から)
cargo clippy               # Rustコードをリント (src-tauri/から)
```

## 設定

設定ファイルの場所はOSによって異なる:
- Linux: `~/.config/ClipPopMedroa/config.yaml`
- macOS: `~/Library/Application Support/ClipPopMedroa/config.yaml`
- Windows: `%APPDATA%\ClipPopMedroa\config.yaml`

テスト時は`CLIP_POP_MEDROA_CONFIG_DIR`環境変数で上書き可能。

## 設計上の決定事項

- **JSビルドツールチェーンなし** - シンプルさのためバニラJSを使用
- **Tauri v2** - v1から最近移行; `tauri::Manager`と更新されたAPIを使用
- **ポーリングベースのクリップボード** - クロスプラットフォーム互換性のためネイティブフックではなくインターバルポーリングを使用
- **気づかせ方3段階は独立キー** - `toast` / `edge_band` / `screen_flash`、`notify_on_copy` / `notify_on_clear`、`show_preview` は互いに暗黙の結合を持たない。新しい設定を足すときも直交に保つ
- **フラッシュ窓は事前作成＋表示切替** - 起動時／設定で有効化した時に非表示で作り、フラッシュごとに表示先モニタ（規則は docs/platforms.md 参照）へ移動して表示し、`flash_ms` 後に隠す。オンデマンド作成だと初回のWebView起動が遅くフラッシュが遅れ、Windows では同期コマンド内の窓作成がデッドロックしうるため。位置・サイズは毎回表示先モニタから再計算。窓へは capability 不要の `eval` で指示（JS 側に Tauri API を持たせない）
- **設定は保存で即反映** - `save_config` が実行中の設定（`ConfigState`）を差し替える。`toast` オフ時も︙メニューに届くよう小さなハンドルを残す
- **常に最前面の透明ウィンドウ** - 常に表示されるフレームレスオーバーレイ

## 公開サイト（medroa.llll-ll.com）

- Cloudflare Pages が `frontend/` を配信する。出力ディレクトリ `frontend`、ビルドコマンド `npm run build:web`（`scripts/build-date.mjs` が JST のビルド日を `frontend/build-date.json` に生成。gitignore 済み・同日は同表記。あわせて `scripts/build-locales.mjs` が正本 `src-tauri/resources/locales/*.yaml` から `frontend/locales/*.json` を生成する。gitignore 済み。辞書の正本は YAML のみで、Web 版はこの JSON を読む）
- 言語は自動認識（`navigator.language`）がデフォルト。設定ヘッダのセレクトで手動切替でき、選択は localStorage `medroa.locale` に保存されて次回以降も使われる。Tauri 版は Rust の `load_locale`、Web 版は生成 JSON の fetch と、読み込み経路だけが異なる
- 新しいロケールを足すときは、`src-tauri/resources/locales/` への YAML 追加だけでは足りず、`frontend/main.js` の `SUPPORTED_LOCALES` と `frontend/index.html` の言語セレクトの `<option>` にも追加が要る
- `frontend/index.html` は Tauri のメイン窓と共有。最下部の `#footer-meta`（左 `N views` / 右 `vYYYY-MM-DD`）は `frontend/footer-meta.js` が **`window.__TAURI__` が無いときだけ**表示する。Tauri 窓では何も表示せず、API も呼ばない（CSP の connect-src を足す必要もない）。同じく Tauri 外では `main.js` の `hydrateWeb()` が**トップビューを初期表示**し、設定ビューとは常時見える入口で往復する（トップはランディングページ構成で、設定への入口はヒーロー／比較表の下／フッタの `data-open-settings` リンク群／設定先頭の「トップへ戻る」。`#settings` ハッシュで設定ビューに直行でき、ブラウザの戻るでも辿れる。保存・クリップボード監視はしない。設定の閉じるボタンは Web では隠す）。ページ地はデスクトップ壁紙風の濃色グラデーション（`.lp-wallpaper`、両ビュー共通）。設定パネルの窓枠は Web でも付けたまま（#29 で統一）
- 訪問カウンタ: Nostalgic Counter ID `medroa-e0d973b0`。読込ごとに `https://api.nostalgic.llll-ll.com/visit?action=increment&id=medroa-e0d973b0&format=text` を `cache: no-store` で呼ぶ。失敗・非数字・build-date.json 欠落時は該当部分を表示しない
- `overlay.html` には触れない（Rust が eval で操作する窓）

## CI/CD

- **CI**: `.github/workflows/ci.yml` — push/PR to main triggers `cargo fmt --check` / `cargo clippy` / `cargo check` + `prettier --check`
- **Release**: `.github/workflows/release.yml` — manual dispatch or tag `v*`, 3-OS matrix (macOS/Linux/Windows), tauri-action
- **Pre-commit**: Husky + lint-staged (`prettier` for JS/HTML/CSS/JSON) + `cargo fmt`

## テストに関する注意

- Rustユニットテストは`tempfile`を使用して設定テストを分離
- テストは環境変数で設定ディレクトリを上書き
- GUIテストにはディスプレイ環境（X11/Wayland）が必要


## デザインシステム

UIの生成・修正時は `DESIGN.md` に定義されたデザインシステムに従うこと。定義外の色・フォント・スペーシングを勝手に使わない。

## アプリアイコン

原画は `src-tauri/icons/icon-source.svg`。`uv run --with cairosvg --with pillow python3 scripts/gen_app_icon.py` で `src-tauri/icons/` の icon.png / icon.ico / icon.icns / 32x32.png / 128x128.png / 128x128@2x.png を再生成する（生成物は直接編集しない）。
