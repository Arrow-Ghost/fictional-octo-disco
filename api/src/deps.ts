import type { Config } from "./config.js";
import type { Repo } from "./repo/types.js";
import type { TokenVerifier } from "./security/jwt.js";
import type { MfaLookup } from "./security/mfa.js";
import type { ServiceClient } from "./serviceClient.js";

export interface Deps {
  config: Config;
  repo: Repo;
  verify: TokenVerifier;
  services: ServiceClient;
  jwtAlgorithms: string[];
  /** When set, password-only tokens are refused for users who have two-factor enrolled. */
  mfaLookup?: MfaLookup;
}
