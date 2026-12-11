/**
 * The reason Instagram gives for a failed Graph API request, for the function logs.
 * A status alone does not tell an expired token from one that Meta invalidated
 * (for example after a password change) or from a malformed request.
 */
interface GraphErrorBody {
  error?: {
    message?: string;
    type?: string;
    code?: number;
    error_subcode?: number;
  };
}

export async function graphErrorReason(response: Response): Promise<string> {
  try {
    const { error } = await response.json() as GraphErrorBody;
    if (error?.message) {
      const codes = [error.type, error.code, error.error_subcode].filter(part => part !== undefined).join(' ');
      return codes ? `${error.message} (${codes})` : error.message;
    }
  } catch {
    // Not JSON: fall through
  }
  return 'no reason given';
}
