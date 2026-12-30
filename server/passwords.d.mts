type Credentials = { salt: string; hash: string };
export function newCredentials(password: string): Promise<Credentials>;
export function matches(password: string, credentials: Credentials): Promise<boolean>;
