-- books_master に日本十進分類法 (NDC) の分類記号を追加する。
-- 国立国会図書館の NDC 10 版、無ければ 9 版の記号 ("913.6" など) を文字列で持つ。不明は NULL。
ALTER TABLE books_master ADD COLUMN ndc TEXT;
