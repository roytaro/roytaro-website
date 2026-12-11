# Living Archive / Website Health — 運用手順

## 作品の登録
1. 画像を既存の assets/images と assets/thumbnails に追加。作品のオリジナル、縮小版、縦横寸法を登録する。
2. data/works.json に固有 id と slug、日英のタイトル・素材・年・画像パス・alt を追加する。作品解説がある場合だけ原文を記入し、本人執筆確認済みなら description_author_verified_ja / _en を true にする。
3. data/works-zh-hant.json に同じ id のレコードを追加し、title_zh、medium_zh、各画像の alt_zh、必要に応じて context_zh / description_zh を記入する。確認済み日本語原文の忠実な翻訳のみ description_translation_from_verified_ja=true にする。
4. 展覧会は data/exhibitions.json と data/exhibitions-zh-hant.json に同じ id を登録。has_page=true の場合に個別ページを生成する。日英の元データを正本とし、繁体字側は翻訳を保持する。
5. data/site.json の featured_work_ids / featured_exhibition_ids でトップの掲載対象を選ぶ。
6. 画像・データを一つのコミット（または PR）で main へ反映する。Actions の Living Archive が更新し、Pages の再ビルドを要求する。手動実行も可能。

生成対象：新規・変更作品の個別ページ、作品一覧、Atlas の静的一覧と共有データ、展覧会一覧・通常の個別ページ、トップの抜粋、CV の新規展示、言語切替対象、sitemap。既存の特別な展覧会（広野の音声等、共同テキスト）や既存CVの文章、詩、Worldingの内容は勝手に変更しない。作品や展覧会の削除・特殊ページの更新は手動確認が必要。既存展示のCV記載修正は手動で確認する。

翻訳や説明文を自動創作する仕組みではない。AI に翻訳・画像整形を依頼し、確認した原文・翻訳を登録してから生成する。翻訳漏れや作者未確認の文章は生成を停止する。画像加工は素材の追加時に行う（既存画像を自動再圧縮しない）。

## 自動健康診断
毎日 06:23 JST 頃、手動実行時にも検査。内部リンク・画像・日英繁体字のページ対応・作者承認・sitemap・AIアクセス方針・Worlding英語詩条件・JS構文・容量・公開URL応答・外部リンクの明確な404/410を検査する。外部リンクの403などアクセス制限は故障と断定しない。表示速度は通信時間の概測で、Lighthouseや実機の描画性能ではない。レポートは Actions の artifact として14日間保持する。問題時はGitHub Issueを作成または更新する。

## 保守通知（メール送信なし）
直接メール送信は廃止。GitHub Issues にチェック種別ごとの未解決問題を作成し、同一内容は重複登録せず、正常復帰時に閉じる。Actions の実行履歴と健康診断レポートは引き続き確認可能。個人アカウントの Actions メール通知は https://github.com/settings/notifications の System → Actions で Email を解除する。Issue のメール通知も必要に応じて個人設定で調整する。保守スクリプトは SMTP シークレットを参照しない。

GitHub Pages の現行公開方式を維持する。Actions による push は自動 Pages ビルドを起動しないため、Pages API への明示的なビルド要求を行う。公開設定が GitHub Actions 方式の場合や API が拒否された場合はワークフローが失敗として報告する。権限や通知設定は実行履歴で確認する。

## Projects の更新
芸術祭（festival）、パブリックアート（public-art）、滞在制作（residency）、アートプロジェクト（project）は既存の data/exhibitions.json と繁体字データを正本として Projects に自動分類する。個展・二人展・グループ展・アートフェアは Exhibitions に残す。関連作品の画像を代表写真として使用し、既存の展示詳細 URL は維持する。同一プロジェクトの複数レコードをまとめる場合は同じ project_group を正本に登録する。年度ごとの記録は実際の資料がある場合にのみ追加する。
