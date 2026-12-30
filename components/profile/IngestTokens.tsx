"use client";
import { type FormEvent, useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { type IngestTokenSummary, createToken, listTokens, revokeToken } from "@/lib/activity/tokenApi";

/** Create, list and revoke the personal tokens the Apple Health Shortcut uses to send activity. */
export function IngestTokens() {
  const [tokens, setTokens] = useState<IngestTokenSummary[]>([]);
  const [name, setName] = useState("");
  const [newToken, setNewToken] = useState<string | null>(null);
  const [creating, setCreating] = useState(false); // so a double tap can't create two tokens
  const [failed, setFailed] = useState(false);

  function show(listed: IngestTokenSummary[] | null) {
    setFailed(listed === null);
    if (listed) setTokens(listed);
  }

  async function reload() {
    show(await listTokens());
  }

  useEffect(() => {
    listTokens().then(show);
  }, []);

  async function create(e: FormEvent) {
    e.preventDefault();
    setCreating(true);
    const token = await createToken(name.trim());
    setCreating(false);
    if (!token) return setFailed(true);
    setNewToken(token);
    setName("");
    await reload();
  }

  async function revoke(token: IngestTokenSummary) {
    if (!window.confirm(`Revoke "${token.name}"? Anything using it stops sending activity.`)) return;
    if (!(await revokeToken(token._id))) return setFailed(true);
    setNewToken(null); // it may be the one just revoked
    await reload();
  }

  return (
    <Card className="mt-8">
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Activity tokens</CardTitle>
        <CardDescription>For the Apple Health Shortcut that sends your steps and workouts.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form onSubmit={create} className="flex gap-2">
          <Input aria-label="Token name" placeholder="e.g. iPhone Shortcut" value={name} onChange={(e) => setName(e.target.value)} />
          <Button type="submit" disabled={creating || !name.trim()} className="bg-emerald-600 hover:bg-emerald-700 text-white">
            Create token
          </Button>
        </form>

        {newToken && (
          <div className="rounded-md border border-amber-300 bg-amber-50 dark:bg-amber-900/20 p-3 space-y-2">
            <p className="text-sm font-medium">Copy this token now. It won&apos;t be shown again.</p>
            <code className="block break-all text-xs">{newToken}</code>
            <Button type="button" variant="outline" size="sm" onClick={() => navigator.clipboard.writeText(newToken).catch(() => setFailed(true))}>
              Copy
            </Button>
          </div>
        )}

        {tokens.length > 0 && (
          <ul className="divide-y divide-slate-200 dark:divide-slate-700">
            {tokens.map((token) => (
              <li key={token._id} className="flex items-center justify-between py-2">
                <span className="text-sm">
                  {token.name}
                  <span className="ml-2 text-xs text-slate-500">created {new Date(token.createdAt).toLocaleDateString()}</span>
                </span>
                <Button type="button" variant="outline" size="sm" onClick={() => revoke(token)}>
                  Revoke
                </Button>
              </li>
            ))}
          </ul>
        )}

        {failed && (
          <p role="alert" className="text-sm text-red-600 dark:text-red-400">
            Something went wrong. Please try again.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
