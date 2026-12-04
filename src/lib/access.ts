import { createRemoteJWKSet, jwtVerify } from "jose";

export async function hasAdminAccess(request: Request, env: Env) {
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token || !env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) return false;
  try {
    const issuer = `https://${env.ACCESS_TEAM_DOMAIN}`;
    const keys = createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`));
    await jwtVerify(token, keys, { issuer, audience: env.ACCESS_AUD });
    return true;
  } catch {
    return false;
  }
}
