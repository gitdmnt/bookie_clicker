import { generateCodeChallenge, generateCodeVerifier } from "@/utils/pkce";

/// PKCE の合言葉を sessionStorage に置き、Google のログイン画面へ移る。
/// アプリのログイン画面と LP の「Google ではじめる」が同じものを使う。
export const startGoogleLogin = async (): Promise<void> => {
  const codeVerifier = generateCodeVerifier();
  const codeChallenge = await generateCodeChallenge(codeVerifier);
  sessionStorage.setItem("pkce_code_verifier", codeVerifier);

  const redirectUri = `${window.location.origin}/auth/callback`;
  window.location.href =
    `https://accounts.google.com/o/oauth2/v2/auth?` +
    `client_id=${import.meta.env.VITE_GOOGLE_CLIENT_ID}&` +
    `redirect_uri=${encodeURIComponent(redirectUri)}&` +
    `response_type=code&` +
    `scope=openid%20email%20profile&` +
    `code_challenge=${codeChallenge}&` +
    `code_challenge_method=S256`;
};
