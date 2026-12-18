import { getSettings } from "@/lib/settings.ts";
import TeamName from "@/components/TeamName";

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  const { error, next } = await searchParams;
  const config = await getSettings();
  return (
    <main className="wrap">
      <form className="card pad form login" method="post" action="/api/admin/login">
        <h1>管理画面ログイン</h1>
        <p className="muted small"><TeamName name={config.teamName} /></p>
        <label>
          パスワード
          <input type="password" name="password" required autoFocus autoComplete="current-password" />
        </label>
        {next && <input type="hidden" name="next" value={next} />}
        {next?.startsWith("/api/auth/google") && <p className="small muted">ログインすると、そのままGoogleの連携画面に進みます。</p>}
        {error && <p className="err">パスワードが違います</p>}
        <button className="btn">ログイン</button>
      </form>
    </main>
  );
}
