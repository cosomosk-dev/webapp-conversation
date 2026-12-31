# 買う画面(%おトク)と友達紹介の動作テスト(53項目)
本番に出す前に必ず通す。にせのデータベースとにせの採点を使うので、本物には触らない。
1. このフォルダで `node fake.js > fake.log 2>&1 &`
2. リポジトリの一番上で、次の環境変数を付けて `npx next build` → `npx next start -p 3111`
   NEXT_PUBLIC_APP_ID=a NEXT_PUBLIC_APP_KEY=k NEXT_PUBLIC_API_URL=http://localhost:4002 KV_REST_API_URL=http://localhost:4001 KV_REST_API_TOKEN=t
3. このフォルダで `python3 t.py`(Playwright)。最後が「53 OK / 0 NG」ならよい。やり直す時は fake.js を立て直す
