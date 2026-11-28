# Bookie Clicker

読書の計測・記録・可視化を行う Web アプリ（React + Cloudflare Workers）。
本棚から本を選び、タイマーで読書セッションを計測し、ラップメモを残してログ・統計を確認できます。

## 主な機能

- 本棚管理（検索/フィルタ）
- ISBN 検索（NDL API）による書誌取得
- ラップタイマー & メモ（ラップごとのページ/メモ）
- 読書ログの保存・一覧
- 統計ダッシュボード（読書時間、セッション頻度、連続日数など）
- データエクスポート（JSON / CSV）
- 個人用 API トークンと REST API（`/api/v1`）、MCP サーバ（`/mcp`）による外部からの記録と取得

## 画面構成

- **Lapnote**: タイマー計測・ラップ記録・メモ入力
- **Bookshelf**: 本の検索/追加（ISBN、バーコード）
- **Logbook**: セッション履歴、ペース/頻度/ランキングなど
- **Stats**: 全体統計・ヒートマップ・累積グラフ
- **Settings**: API トークンの発行、一覧、失効
- **Debug**: デバッグ用ページ

## 技術スタック

- **フロントエンド**: React 18, TypeScript, Vite, Tailwind CSS, Framer Motion
- **バックエンド**: Rust（Cloudflare Workers、`apps/backend-web`）
- **DB**: Cloudflare D1
- **外部API**: NDL Search API

## アーキテクチャ概要

- フロントエンドは `frontend/src/utils/api-web.ts` 経由で Web バックエンドの HTTP API を呼び出します（API は `docs/API_WEB.md` を参照）。
- 外部ツール向けに、API トークン認証の REST API（`docs/API_V1.md`）と MCP サーバ（`docs/MCP.md`）があります。どちらも同じサービス層（`apps/backend-web/src/service`）を呼びます。
- タイマーはブラウザの LocalStorage で経過時間を計算し、セッションはバックエンドに保存します。
- 書誌情報は NDL API から取得し、ISBN・著者・出版社・ページ数などを保持します。

## データモデル（概要）

- **Book**: ISBN, タイトル, 著者, 出版社, 年, ページ数, 画像URL
- **ReadingLog**: 読書セッション（開始/終了ページ、時間、評価）
- **Lap**: セッション内ラップ（経過時間、メモ、参照ページ）

## 開発セットアップ

### 必要要件

- Node.js（または互換ランタイム）
- Bun
- Rust（バックエンド開発用）

### 開発起動

```bash
cd frontend
bun install
bun run dev
```

### テスト

```bash
cd frontend
bun run test
```

## 主要ディレクトリ

- `frontend/src/`: React UI
- `frontend/src/pages/`: 画面ロジック
- `frontend/src/hooks/`: 画面状態管理
- `frontend/src/utils/api.ts`: バックエンド API 呼び出しのファサード
- `apps/backend-web/`: Rust バックエンド（Cloudflare Workers）
- `packages/core/`: ドメインモデルとポート（backend-web が利用）

## ライセンス

未記載
