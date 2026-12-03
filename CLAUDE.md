# CLAUDE.md

このファイルはClaude Codeがこのリポジトリで作業する際のガイダンスを提供します。

## プロジェクト概要

Clip Pop MedroaはTauri v2で構築された軽量なクリップボード通知オーバーレイです。クリップボードイベントを監視し、コピー/クリアアクションに対してトースト通知を表示します。

## アーキテクチャ

- **バックエンド**: Rust + Tauri v2 (`src-tauri/`)
  - `src/main.rs` - コアロジック: クリップボードポーリング、設定管理、ロケール読み込み
  - `arboard`でクロスプラットフォームのクリップボードアクセス
  - `serde_yaml`によるYAMLベースの設定
- **フロントエンド**: プレーンHTML/CSS/JS (`src/`) - バンドラー不要
  - `index.html` - オーバーレイUIの構造
  - `styles.css` - テーマ用スタイル (dark/light/custom)
  - `main.js` - Tauri IPC、クリップボードポーリング、UIロジック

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
- **常に最前面の透明ウィンドウ** - 常に表示されるフレームレスオーバーレイ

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
