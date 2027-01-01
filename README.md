# Clip Pop Medroa

<p>
  <a href="https://nostalgic.llll-ll.com"><img src="https://api.nostalgic.llll-ll.com/visit?action=increment&id=github-32013fd3&format=image&theme=github" alt="Visitors" align="middle"></a>
  <a href="https://nostalgic.llll-ll.com/yokoso"><img src="https://api.nostalgic.llll-ll.com/yokoso?action=get&id=github-32013fd3&format=image" alt="Welcome" align="middle"></a>
</p>

<p>
  <a href="https://idle-agent-hub.llll-ll.com/"><img src="https://idle-agent-hub.llll-ll.com/badge/navy.webp" width="160" alt="Spare tokens? (idle-agent-hub)"></a>
</p>

Clip Pop Medroaは[Tauri](https://tauri.app/)で構築された軽量な常時最前面クリップボードオーバーレイです。クリップボードの更新を監視し、コピー/クリアのバナーを表示します。YAMLファイルによる設定が可能です。

## 機能

- **Tauriオーバーレイウィンドウ** - フレームレス、透明、常に最前面でトーストが他のアプリの後ろに隠れません
- **コピー/クリアバナー** - ローカライズされた「コピーしました」/「クリアしました」の文字列とフォントアイコン付きのダーク/ライトの半透明バー
- **カスタムPNG/WebPサポート** - テーマを`custom`に切り替えてイベントごとのアートワーク（アニメーション透過WebPを含む）を指定可能
- **気づかせ方3段階** - ①隅のトースト（色分けの主役で、トースト自体が赤=コピー、青=クリアに色付く）、②画面の右辺に縦長の半透明の帯が一瞬フラッシュ（トーストと同じ色の補助）、③画面全体が一瞬フラッシュ（既定オフ・トーストと同じ色の補助）。3つは独立して個別にオンオフでき、「入ったとき」「空になったとき」のどちらで通知するかも選べます
- **コピー文字列のプレビュー** - トーストにコピーした文字列の先頭を出せます（既定オフ。パスワード等が画面に出るのを避けるため）
- **ホバー対応フェードアウト** - 設定した秒数後にポップアップがフェードアウトし、ホバー中は一時停止してインラインメニューが使用可能
- **︙メニュー** - 設定画面（保存すると即反映・再起動不要）を開くか、常駐プロセスを終了。トーストをオフにしても、隅に小さな︙だけは残ります
- **OSネイティブ設定ファイル** - 起動時にプラットフォーム推奨のパスから`config.yaml`を読み込み:
  - Linux/BSD: `$XDG_CONFIG_HOME/ClipPopMedroa/config.yaml`（`~/.config/...`にフォールバック）
  - macOS: `~/Library/Application Support/ClipPopMedroa/config.yaml`
  - Windows: `%APPDATA%\ClipPopMedroa\config.yaml`
- **YAML設定** - テーマ（`dark`、`light`、`custom`）、ポップアップ表示時間、表示位置、カスタム画像パスを設定可能
- **ロケール辞書** - YAML辞書は`config/locales`（ユーザー提供）または同梱の`locales`フォルダに配置。不足キーは英語にフォールバック

## リポジトリ構成

```
config.example.yaml    # 設定値のサンプル
scripts/build-date.mjs # 公開サイト用のビルド日(JST)を frontend/build-date.json に生成
frontend/              # トースト+設定用のフロントエンド、overlay.* は帯/全画面フラッシュ窓のページ
src-tauri/
  ├─ src/main.rs       # Tauriブートストラップ+コマンド（設定、ロケール、クリップボードポーリング）
  ├─ resources/locales # バイナリに同梱されるen/ja辞書
  └─ tauri.conf.json   # ウィンドウ+バンドラー設定
```

## アプリの実行

1. Rust（stable）とプラットフォーム用のTauriシステム依存関係をインストール
2. Tauriシェルをビルド:
   ```bash
   cd src-tauri
   cargo tauri dev
   ```
   フロントエンドはプレーンHTML/CSS/JS（バンドラーなし）のため、devサーバーは単に`../frontend`を読み込みます
3. デフォルトを上書きしたい場合は、OS固有のディレクトリに`config.yaml`を配置。同梱の`config.example.yaml`が参考になります

## 開発の自動化

- **Rust専用Gitフック** - `./scripts/install-hooks.sh`を一度実行して`core.hooksPath`を`.githooks`に向けます。pre-commitフックは`cargo fmt -- --check`と`cargo clippy --all-targets --all-features -- -D warnings`を実行し、Node.jsベースのHuskyなしでコミットをクリーンに保ちます
- **CIリント** - `.github/workflows/ci.yml`は`main`/`master`へのプッシュとプルリクエストで同じ`cargo fmt` + `cargo clippy`チェックを実行
- **タグ付きリリース** - `v*`にマッチするタグをプッシュ（または`workflow_dispatch`を使用）すると`.github/workflows/release.yml`がトリガーされ、TauriバンドルをGitHubリリースページに添付

## 設定リファレンス

```yaml
theme: dark           # dark / light / custom
display_time: 3       # トーストの表示秒数（1-60）
corner: bottom_right  # top_left / top_right / bottom_left / bottom_right
custom_images:
  copy: ""            # 絶対ファイルパス（PNG/WebP）。空 -> 何も表示されない
  clear: ""
toast: true           # 気づかせ方1: 隅のトースト
edge_band: true       # 気づかせ方2: 右辺の帯フラッシュ
screen_flash: false   # 気づかせ方3: 全画面フラッシュ
notify_on_copy: true  # 入ったとき（赤）に通知
notify_on_clear: true # 空になったとき（青）に通知
show_preview: false   # トーストにコピー文字列を出す
preview_chars: 40     # プレビューの先頭文字数（1-200）
flash_ms: 400         # 帯・全画面フラッシュの長さ ms（150-1500）
edge_band_width: 48   # 帯の幅 論理px（8-400）
edge_band_opacity: 0.35      # 帯の不透明度（0.05-0.8）
screen_flash_opacity: 0.25   # 全画面フラッシュの不透明度（0.05-0.5）
```

キーが無い古い `config.yaml` でも既定値で動きます。範囲外の値は範囲内に丸められます。帯・全画面フラッシュはトースト窓と同じ表示先モニタに出ます（規則は docs/platforms.md 参照・複数モニタの選択は未対応）。帯の濃さ・全画面フラッシュの濃さは設定画面のスライダーでも変えられます。

## ロケール辞書

ロケールYAMLファイルはフラットなキー/値ペアを含みます:

```yaml
copied: クリップボードにコピーしました！
cleared: クリップボードをクリアしました。
settings: 設定
...
```

ユーザー辞書は設定ディレクトリの`locales/<lang>.yaml`に配置できます。アプリは`navigator.language`を試し、英語にフォールバックし、UIにメッセージを表示します。

## スクリーンショット / プレビュー

設定パネルには、現在選択されているコーナー、テーマ、タイミングを表示するライブプレビューが含まれており、実際のクリップボードイベントを待たずに見た目を微調整できます。

## ドキュメント

- [概要](docs/overview.md)
- [ユーザーガイド](docs/user-guide.md)
- [機能](docs/features.md)
- [対応プラットフォーム](docs/platforms.md)
- [ロードマップ](docs/roadmap.md)
- [移行ガイド](docs/MIGRATION.md)

## コントリビューション

Issue とプルリクエストを歓迎します。コントリビューションは MIT License の下で提供されます。

## 作者

kako-jun

- https://llll-ll.com
- https://github.com/kako-jun

## ライセンス

[MIT](LICENSE)

第三者の素材（コード・フォント・画像・データ）には、それぞれのライセンスが適用されます。
