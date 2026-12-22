// ZE GUIDE の設定 (公開して大丈夫な値だけ)
window.ZG_CONFIG = {
  supabaseUrl: 'https://tjjrsjmhncoxiygwoane.supabase.co',
  supabaseKey: 'sb_publishable_Adp-623rYwlmSIyQDa9hUg_KQzCKwUr',   // 読み取り専用 (書き込みは Edge Function だけ)
  // サーバーに入るための住所 (例 '203.0.113.5:27015')。空のときは「サーバーに入る」ボタンを出さない
  serverAddress: '',
  rankMinRounds: 5                                               // ランキングに載る最低ラウンド数
};
