import { useCallback, useEffect, useState } from "react";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import {
  apiErrorMessage,
  createApiToken,
  listApiTokens,
  revokeApiToken,
  type ApiTokenInfo,
  type IssuedApiToken,
  type TokenScope,
} from "@/utils/api";

const SCOPE_LABELS: Record<TokenScope, string> = {
  read: "読み取り (本、記録、統計)",
  write: "書き込み (追加、更新、削除)",
  export: "エクスポート (全データ)",
};

const EXPIRY_OPTIONS: { label: string; days?: number }[] = [
  { label: "30日", days: 30 },
  { label: "90日", days: 90 },
  { label: "1年", days: 365 },
  { label: "無期限" },
];

const formatDate = (iso: string): string =>
  new Date(iso).toLocaleDateString("ja-JP");

export const Settings = () => {
  const [tokens, setTokens] = useState<ApiTokenInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<TokenScope[]>(["read", "write"]);
  const [expiryIndex, setExpiryIndex] = useState(1);
  const [issued, setIssued] = useState<IssuedApiToken | null>(null);
  const [copied, setCopied] = useState(false);

  const reload = useCallback(async () => {
    try {
      setTokens(await listApiTokens());
    } catch (e) {
      setError(apiErrorMessage(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const toggleScope = (scope: TokenScope) =>
    setScopes((current) =>
      current.includes(scope)
        ? current.filter((s) => s !== scope)
        : [...current, scope],
    );

  const canCreate = name.trim().length > 0 && scopes.length > 0;

  const handleCreate = async () => {
    setError(null);
    try {
      const result = await createApiToken({
        name: name.trim(),
        scopes,
        expiresInDays: EXPIRY_OPTIONS[expiryIndex].days,
      });
      setIssued(result);
      setCopied(false);
      setName("");
      await reload();
    } catch (e) {
      setError(apiErrorMessage(e));
    }
  };

  const handleRevoke = async (token: ApiTokenInfo) => {
    if (!window.confirm(`トークン「${token.name}」を失効しますか?`)) return;
    setError(null);
    try {
      await revokeApiToken(token.id);
      if (issued?.id === token.id) setIssued(null);
      await reload();
    } catch (e) {
      setError(apiErrorMessage(e));
    }
  };

  const handleCopy = async () => {
    if (!issued) return;
    await navigator.clipboard.writeText(issued.token);
    setCopied(true);
  };

  return (
    <div className="p-4 max-w-2xl mx-auto w-full flex flex-col gap-4">
      <h1 className="text-2xl font-bold text-ink">設定</h1>

      <Card>
        <h2 className="text-lg font-bold mb-1">API トークン</h2>
        <p className="text-sm text-ink-soft mb-4">
          外部のツールや MCP クライアントから読書記録を読み書きするためのトークンです。
          MCP の接続先は <code>{window.location.origin}/mcp</code> です。
        </p>

        <div className="flex flex-col gap-3">
          <Input
            label="名前"
            aria-label="名前"
            placeholder="例: Claude Code"
            maxLength={64}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <fieldset className="flex flex-col gap-1">
            <legend className="text-xs font-medium text-ink-soft mb-2">
              権限
            </legend>
            {(Object.keys(SCOPE_LABELS) as TokenScope[]).map((scope) => (
              <label key={scope} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-green"
                  checked={scopes.includes(scope)}
                  onChange={() => toggleScope(scope)}
                />
                {SCOPE_LABELS[scope]}
              </label>
            ))}
          </fieldset>
          <fieldset className="flex flex-wrap items-center gap-2">
            <legend className="text-xs font-medium text-ink-soft mb-2">
              有効期間
            </legend>
            {EXPIRY_OPTIONS.map((option, index) => (
              <label
                key={option.label}
                className={`state-layer flex h-9 cursor-pointer items-center rounded-full px-3 text-sm font-bold first-of-type:-ml-3 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-green ${
                  index === expiryIndex ? "bg-green-tint text-green" : "text-ink-soft"
                }`}
              >
                <input
                  type="radio"
                  name="expiry"
                  className="sr-only"
                  checked={index === expiryIndex}
                  onChange={() => setExpiryIndex(index)}
                />
                {option.label}
              </label>
            ))}
          </fieldset>
          <div>
            <Button onClick={handleCreate} disabled={!canCreate}>
              トークンを発行
            </Button>
          </div>
        </div>

        {error && (
          <p role="alert" className="mt-3 text-sm font-bold text-ink">
            {error}
          </p>
        )}
      </Card>

      {issued && (
        <Card variant="highlight">
          <h2 className="text-lg font-bold mb-1">
            「{issued.name}」を発行しました
          </h2>
          <p className="text-sm mb-2">
            このトークンは今だけ表示されます。閉じると二度と見られないので、今コピーしてください。
          </p>
          <code
            data-testid="issued-token"
            className="block break-all rounded-2xl border border-ink bg-paper px-4 py-3 text-sm"
          >
            {issued.token}
          </code>
          <div className="flex gap-2 mt-3">
            <Button size="sm" onClick={handleCopy}>
              {copied ? "コピーしました" : "コピー"}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setIssued(null)}>
              閉じる
            </Button>
          </div>
        </Card>
      )}

      <Card>
        <h2 className="text-lg font-bold mb-3">発行済みのトークン</h2>
        {loading ? (
          <p className="text-sm text-ink-soft">読み込み中...</p>
        ) : tokens.length === 0 ? (
          <p className="text-sm text-ink-soft">トークンはありません</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {tokens.map((token) => (
              <li
                key={token.id}
                className="flex items-center justify-between gap-3 rounded-3xl border border-rule-strong bg-paper px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="font-bold truncate">{token.name}</p>
                  <p className="text-xs text-ink-soft">
                    <code>{token.prefix}…</code> / {token.scopes.join(", ")}
                  </p>
                  <p className="text-xs text-ink-soft">
                    作成 {formatDate(token.createdAt)} / 最終利用{" "}
                    {token.lastUsedAt ? formatDate(token.lastUsedAt) : "未使用"}{" "}
                    / 期限{" "}
                    {token.expiresAt ? formatDate(token.expiresAt) : "なし"}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="danger"
                  className="shrink-0"
                  onClick={() => handleRevoke(token)}
                >
                  失効
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
};
