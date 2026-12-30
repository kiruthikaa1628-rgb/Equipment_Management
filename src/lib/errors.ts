interface SupabaseLikeError {
  code?: string;
  message?: string;
  details?: string;
}

export const DUPLICATE_CODE_MESSAGE = 'This equipment code is already in use.';
export const INVALID_CREDENTIALS_MESSAGE = 'Email or password is incorrect.';
export const EMAIL_NOT_CONFIRMED_MESSAGE =
  'Your email address has not been confirmed yet. Please check your inbox and click the confirmation link before logging in.';

export function isEmailNotConfirmedError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const msg = String((error as SupabaseLikeError).message ?? '').toLowerCase();
  return msg.includes('email not confirmed');
}

export function getFriendlyErrorMessage(
  error: unknown,
  fallback = 'Something went wrong. Please try again.'
): string {
  if (!error) return fallback;

  if (typeof error === 'string') {
    return mapErrorText(error, fallback);
  }

  if (typeof error === 'object') {
    const err = error as SupabaseLikeError;
    const code = err.code ?? '';
    const message = err.message ?? '';

    if (code === '23505' || message.toLowerCase().includes('duplicate key')) {
      if (message.toLowerCase().includes('equipment_code') || message.toLowerCase().includes('code')) {
        return DUPLICATE_CODE_MESSAGE;
      }
      return 'That record already exists. Please use a unique value.';
    }

    if (code === '23514') {
      if (message.includes('purpose')) {
        return 'Purpose must be between 3 and 300 characters.';
      }
      if (message.includes('rejection_reason')) {
        return 'Please provide a rejection reason of at least 5 characters.';
      }
      if (message.includes('code_uppercase')) {
        return 'Equipment code must be uppercase and not empty.';
      }
    }

    if (code === '42501') {
      return 'You do not have permission to perform this action.';
    }

    if (message) {
      return mapErrorText(message, fallback);
    }
  }

  return fallback;
}

function mapErrorText(message: string, fallback: string): string {
  const lower = message.toLowerCase();

  // Preserve exact database capacity, fine, and inventory reduction messages verbatim
  if (lower.includes('only ') && lower.includes('unit(s) are free from')) {
    return message;
  }

  if (lower.includes('cannot reduce to ') && lower.includes('already committed')) {
    return message;
  }

  if (lower.includes('unpaid fines')) {
    return message;
  }

  if (lower.includes('equipment code is already in use')) {
    return DUPLICATE_CODE_MESSAGE;
  }

  if (lower.includes('email not confirmed')) {
    return EMAIL_NOT_CONFIRMED_MESSAGE;
  }

  if (lower.includes('invalid login credentials')) {
    return INVALID_CREDENTIALS_MESSAGE;
  }

  if (lower.includes('user already registered') || lower.includes('already been registered')) {
    return 'An account with this email already exists. Try logging in instead.';
  }

  if (lower.includes('password should be at least')) {
    return 'Password must be at least 8 characters long.';
  }

  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Too many attempts. Please wait a minute and try again.';
  }

  if (lower.includes('equipment_code_key') || (lower.includes('duplicate') && lower.includes('code'))) {
    return DUPLICATE_CODE_MESSAGE;
  }

  if (lower.includes('failed to fetch') || lower.includes('networkerror')) {
    return 'Unable to reach the server. Please check your internet connection and try again.';
  }

  if (lower.includes('jwt expired') || lower.includes('refresh_token_not_found')) {
    return 'Your session has expired. Please log in again.';
  }

  // Known plain-English messages raised directly by Postgres trigger / RPC functions
  if (
    lower.includes('please enter') ||
    lower.includes('please select') ||
    lower.includes('please provide') ||
    lower.includes('student or staff') ||
    lower.includes('students must choose') ||
    lower.includes('start date') ||
    lower.includes('number of days') ||
    lower.includes('quantity') ||
    lower.includes('purpose must be') ||
    lower.includes('rejection reason') ||
    lower.includes('only department admins') ||
    lower.includes('own department') ||
    lower.includes('departments cannot request') ||
    lower.includes('only pending') ||
    lower.includes('only approved') ||
    lower.includes('only issued') ||
    lower.includes('only unpaid') ||
    lower.includes('only your own') ||
    lower.includes('cannot be issued before') ||
    lower.includes('cannot be requested') ||
    lower.includes('currently inactive') ||
    lower.includes('not enough units') ||
    lower.includes('not found') ||
    lower.includes('does not exist') ||
    lower.includes('must be logged in') ||
    lower.includes('fine amounts') ||
    lower.includes('valid category') ||
    lower.includes('valid return condition') ||
    lower.includes('receipt or reference') ||
    lower.includes('waive reason')
  ) {
    return message;
  }

  return message || fallback;
}
