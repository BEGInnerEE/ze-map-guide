# COCO'S SERVER

CS2 Zombie Escape (ZE) サーバー「COCO'S SERVER」のサイト (旧 ZE GUIDE)。

- マップ一覧 (難易度・カテゴリで絞り込み)、マップ詳細 (ステージ / アイテム / Tips / BGM)
- Steam でログイン → マイページ (遊んだ時間・勝ち数・称号・クレジット)、称号の付け替え
- 難易度別・カテゴリ別の勝率ランキング、プレイヤーのページを URL で共有

データは Supabase (読み取りは公開キー、書き込みは Edge Function `zeguide` だけ)。
戦績は ZE Kit (ZeHud) のサーバーから送られます。
