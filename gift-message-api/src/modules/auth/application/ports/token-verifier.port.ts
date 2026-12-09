export interface TokenVerifier {
  // Takes the ID token and returns its uid.
  verify(token: string): Promise<string>;
}
