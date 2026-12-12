export interface LogoutButtonProps {
  pending: boolean;
  errorMessage: string | null;
  onLogout: () => void;
}

export function LogoutButton({ pending, errorMessage, onLogout }: LogoutButtonProps) {
  return (
    <div>
      {/* aria-disabled keeps focus on the button; the click is ignored here and in the hook. */}
      <button
        type="button"
        aria-disabled={pending ? 'true' : undefined}
        onClick={() => {
          if (!pending) onLogout();
        }}
      >
        Sign out
      </button>
      <div role="status" className="status">
        {pending ? 'Signing out…' : ''}
      </div>
      <div role="alert" className="error">
        {errorMessage}
      </div>
    </div>
  );
}
