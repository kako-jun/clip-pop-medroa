# 使い方

## インストール

### ビルド済みバイナリを使う場合

GitHubリリースページから、お使いのOSに対応したインストーラをダウンロードしてください。

- Windows: `.msi` または `.exe`
- macOS: `.dmg`
- Linux: `.AppImage` または `.deb`

### ソースからビルドする場合

以下が必要です。

- Rust（stable）
- OS固有のTauriシステム依存関係（[Tauri公式ドキュメント](https://tauri.app/start/prerequisites/)を参照）

```bash
git clone <リポジトリURL>
cd clip-pop-medroa
npm run tauri:build
```

## 起動と常駐

アプリを起動すると、タスクトレイ（通知領域）には表示されません。
クリップボードの監視はバックグラウンドで常に動作しています。
終了するには、バナーが表示されている間に「︙」メニューから「終了」を選びます。

## 設定の変更

1. クリップボードをコピーして、バナーが表示されるのを待ちます
2. バナーにマウスカーソルを乗せると、自動消去が一時停止します
3. 右端の「︙」ボタンをクリックしてメニューを開きます
4. 「設定」を選ぶと設定パネルが開きます

設定パネルでは、気づかせ方（トースト／帯／全画面）、通知するとき（コピー／クリア）、文字列プレビュー、表示時間、フラッシュの長さ・帯の幅、テーマ、表示位置、カスタム画像を変更できます。
設定項目は「気づかせ方」「通知するとき」「トースト」「フラッシュ」の4つのタブに分かれているので、変更したいグループのタブを選んでください。
トーストをオフにした場合も、隅に小さな「︙」が残るので、そこから設定を開けます。
トーストはイベントで色が変わります: コピーしたときは赤系、空になったときは青系に色付きます（カスタムテーマでは画像の周りの枠がその色になります）。小さな「︙」だけが残っている状態では色は付きません。
変更内容はパネル内のプレビューにリアルタイムで反映され、設定ファイルにも自動保存されます。

## 設定ファイルを直接編集する

設定はYAMLファイルで管理されています。テキストエディタで直接編集することもできます。

| OS | パス |
|---|---|
| Windows | `%APPDATA%\ClipPopMedroa\config.yaml` |
| macOS | `~/Library/Application Support/ClipPopMedroa/config.yaml` |
| Linux | `~/.config/ClipPopMedroa/config.yaml` |

```yaml
theme: dark           # dark / light / custom
display_time: 3       # 秒（1〜10を推奨）
corner: bottom_right  # top_left / top_right / bottom_left / bottom_right
custom_images:
  copy: ""            # カスタムテーマ時に表示する画像の絶対パス
  clear: ""
toast: true           # 隅のトースト
edge_band: true       # 右辺の帯フラッシュ（赤=コピー、青=クリア）
screen_flash: false   # 全画面フラッシュ
notify_on_copy: true  # 入ったとき（赤）に通知
notify_on_clear: true # 空になったとき（青）に通知
show_preview: false   # トーストにコピー文字列を出す
preview_chars: 40
flash_ms: 400
edge_band_width: 48
edge_band_opacity: 0.35
screen_flash_opacity: 0.25
```

トーストと帯・全画面フラッシュは同じ表示先モニタに出ます（決め方は docs/platforms.md 参照）。帯の濃さ・全画面フラッシュの濃さは設定パネルのスライダー（%）でも変えられます。

全項目の範囲は `config.example.yaml` を参照してください。設定パネルでの変更は即反映されます。ファイルを直接編集した場合は、アプリを再起動して反映させてください。

## カスタム画像の設定

1. 設定パネルでテーマを「カスタム」に切り替えます
2. 「コピー画像」「クリア画像」のボタンをそれぞれクリックして、画像ファイルを選択します
3. 対応形式はPNG、WebP、GIFです。アニメーション透過WebPも使用できます

## 独自ロケールの追加

設定ディレクトリの `locales/` フォルダに `<言語コード>.yaml` を置くと、アプリが自動的に読み込みます。

```yaml
# 例: ~/.config/ClipPopMedroa/locales/fr.yaml
copied: Copié dans le presse-papier !
cleared: Presse-papier vidé.
settings: Paramètres
quit: Quitter
```
