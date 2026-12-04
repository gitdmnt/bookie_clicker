// 既存の書誌 (books_master) に日本十進分類法 (NDC) の分類記号をさかのぼって入れる UPDATE 文を作る。
// DB には書き込まない。出力した SQL は別に `wrangler d1 execute bookie --remote --file <出力>` で流す。
//
// 使い方 (apps/backend-web で):
//   wrangler d1 execute bookie --remote --json --command "SELECT isbn FROM books_master WHERE ndc IS NULL" > /tmp/isbns.json
//   bun ../../scripts/ndc-backfill.ts /tmp/isbns.json /tmp/ndc-backfill.sql
//
// 取り方はアプリ (packages/core の国立国会図書館の取得) と同じ。NDC 10 版、無ければ 9 版。
// ISDN (先頭 278, 279) と手入力の本 (13 桁でない内部 ID) は国立国会図書館を引かず空のままにする。

const [input, output] = process.argv.slice(2);
if (!input || !output) {
  console.error("usage: bun scripts/ndc-backfill.ts <wrangler の --json 出力> <出力 SQL>");
  process.exit(2);
}

const rows: { isbn: number }[] = JSON.parse(await Bun.file(input).text())[0].results;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** 国立国会図書館の応答 (dcndl) から NDC を取り出す。10 版を優先し、無ければ 9 版 */
const parseNdc = (xml: string): string | null =>
  xml.match(/"http:\/\/id\.ndl\.go\.jp\/class\/ndc10\/([0-9.]+)"/)?.[1] ??
  xml.match(/"http:\/\/id\.ndl\.go\.jp\/class\/ndc9\/([0-9.]+)"/)?.[1] ??
  null;

/** 応答本文を返す。429 (混雑) と通信エラーは間を空けて引き直す */
const fetchNdl = async (isbn: string): Promise<string> => {
  const url = `https://ndlsearch.ndl.go.jp/api/sru?operation=searchRetrieve&recordSchema=dcndl&recordPacking=xml&query=isbn%3d${isbn}`;
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url);
      if (res.ok) return await res.text();
      if (res.status !== 429 || attempt >= 5) throw new Error(`HTTP ${res.status}`);
    } catch (e) {
      if (attempt >= 5) throw e;
    }
    await sleep(5000 * attempt);
  }
};

const updates: string[] = [];
const empty: { isbn: string; reason: string }[] = [];

for (const { isbn: n } of rows) {
  const isbn = String(n);
  if (isbn.length !== 13) {
    empty.push({ isbn, reason: "手入力の本" });
    continue;
  }
  if (isbn.startsWith("278") || isbn.startsWith("279")) {
    empty.push({ isbn, reason: "ISDN" });
    continue;
  }
  try {
    const xml = await fetchNdl(isbn);
    const ndc = parseNdc(xml);
    if (ndc) {
      updates.push(`UPDATE books_master SET ndc = '${ndc}' WHERE isbn = ${isbn} AND ndc IS NULL;`);
      console.error(`${isbn} ${ndc}`);
    } else {
      const found = /<numberOfRecords>0</.test(xml) ? "国立国会図書館に該当なし" : "番号なし";
      empty.push({ isbn, reason: found });
    }
  } catch (e) {
    empty.push({ isbn, reason: `取得失敗 (${e})` });
  }
  await sleep(1000);
}

await Bun.write(output, updates.map((s) => s + "\n").join(""));
for (const { isbn, reason } of empty) console.error(`${isbn} 空: ${reason}`);
console.error(`全 ${rows.length} 冊: 番号あり ${updates.length} 冊、空 ${empty.length} 冊`);
