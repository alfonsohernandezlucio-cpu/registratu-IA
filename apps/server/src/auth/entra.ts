import { ConfidentialClientApplication, CryptoProvider, type AuthenticationResult } from '@azure/msal-node';
import type { AppConfig } from '../config/env';
import { isInstitutionalEmail } from '@sumimsa/shared';

/**
 * Proveedor Microsoft Entra ID (OIDC, Authorization Code Flow + PKCE) — PRODUCCIÓN.
 *
 * IMPORTANTE: este módulo está implementado pero NO se ha probado contra un tenant real de SUMIMSA.
 * Requiere el registro de la aplicación en Entra ID (ver docs/DESPLIEGUE.md §Entra ID).
 *
 * Controles:
 *  - Autoridad de tenant único (login.microsoftonline.com/<TENANT_ID>): no acepta cuentas de otros tenants ni MSA personales.
 *  - Se vuelve a verificar el claim `tid` y el dominio del UPN/correo.
 *  - state de un solo uso + nonce + PKCE (S256).
 *  - Rol de administrador desde App Roles (claim `roles`), no desde datos capturados por el usuario.
 */
export interface EntraIdentity {
  email: string;
  displayName: string | null;
  oid: string;
  isAdmin: boolean;
}

export class EntraAuth {
  private readonly cca: ConfidentialClientApplication;
  private readonly crypto = new CryptoProvider();
  private readonly scopes = ['openid', 'profile', 'email'];

  constructor(private readonly cfg: AppConfig) {
    this.cca = new ConfidentialClientApplication({
      auth: {
        clientId: cfg.ENTRA_CLIENT_ID,
        authority: `https://login.microsoftonline.com/${cfg.ENTRA_TENANT_ID}`,
        clientSecret: cfg.ENTRA_CLIENT_SECRET,
      },
    });
  }

  async buildLoginUrl(): Promise<{ url: string; state: string; nonce: string; verifier: string }> {
    const { verifier, challenge } = await this.crypto.generatePkceCodes();
    const state = this.crypto.createNewGuid();
    const nonce = this.crypto.createNewGuid();
    const url = await this.cca.getAuthCodeUrl({
      scopes: this.scopes,
      redirectUri: this.cfg.ENTRA_REDIRECT_URI,
      codeChallenge: challenge,
      codeChallengeMethod: 'S256',
      state,
      nonce,
      responseMode: 'query',
      prompt: 'select_account',
    });
    return { url, state, nonce, verifier };
  }

  async redeemCode(code: string, verifier: string, nonce: string): Promise<EntraIdentity> {
    const result: AuthenticationResult = await this.cca.acquireTokenByCode({
      code,
      scopes: this.scopes,
      redirectUri: this.cfg.ENTRA_REDIRECT_URI,
      codeVerifier: verifier,
    });
    const claims = (result.idTokenClaims ?? {}) as Record<string, unknown>;
    if (claims.tid !== this.cfg.ENTRA_TENANT_ID) throw new Error('ENTRA_TENANT_MISMATCH');
    if (claims.nonce !== nonce) throw new Error('ENTRA_NONCE_MISMATCH');
    const email = String(claims.email ?? claims.preferred_username ?? '').toLowerCase();
    if (!isInstitutionalEmail(email, this.cfg.ALLOWED_EMAIL_DOMAIN)) throw new Error('ENTRA_DOMAIN_NOT_ALLOWED');
    const roles = Array.isArray(claims.roles) ? (claims.roles as string[]) : [];
    return {
      email,
      displayName: typeof claims.name === 'string' ? claims.name : null,
      oid: String(claims.oid ?? ''),
      isAdmin: roles.includes(this.cfg.ENTRA_ADMIN_ROLE),
    };
  }

  logoutUrl(postLogout: string): string {
    return `https://login.microsoftonline.com/${this.cfg.ENTRA_TENANT_ID}/oauth2/v2.0/logout?post_logout_redirect_uri=${encodeURIComponent(postLogout)}`;
  }
}
