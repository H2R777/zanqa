import { useEffect, useState } from 'react';
import { Check, Copy, LogIn, LogOut, User as UserIcon, X } from 'lucide-react';
import { PlayerGender, sanitizeDisplayName } from '../shared/account';
import type { PlayerAccount } from '../hooks/usePartyAccount';

interface AccountModalProps {
  open: boolean;
  account: PlayerAccount;
  busy: boolean;
  notice: string | null;
  error: string | null;
  onSignIn: () => Promise<boolean>;
  onSignOut: () => Promise<void>;
  onSaveProfile: (updates: {
    displayName: string;
    gender: PlayerGender;
    markOnboarded?: boolean;
  }) => Promise<void>;
  onClose: () => void;
}

export function AccountModal({
  open,
  account,
  busy,
  notice,
  error,
  onSignIn,
  onSignOut,
  onSaveProfile,
  onClose,
}: AccountModalProps) {
  const [name, setName] = useState(account.displayName);
  const [gender, setGender] = useState<PlayerGender>(account.gender);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (open) {
      setName(account.displayName);
      setGender(account.gender);
      setCopied(false);
    }
  }, [open, account.displayName, account.gender]);

  if (!open) return null;

  const isOnboarding = account.needsOnboarding;

  const handleCopyId = async () => {
    try {
      await navigator.clipboard.writeText(account.accountId);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSave = async () => {
    await onSaveProfile({
      displayName: sanitizeDisplayName(name, account.displayName),
      gender,
      markOnboarded: true,
    });
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Player account"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 @container"
    >
      <div className="w-[min(94%,560px)] max-h-[92%] overflow-y-auto rounded-2xl bg-[#10182b] border border-white/15 p-3.5 shadow-2xl space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center text-[#fb923c]">
              <UserIcon className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display text-xl font-black text-white leading-tight">
                {isOnboarding ? 'CHOOSE CHARACTER' : 'ACCOUNT'}
              </h2>
              <p className="text-[11px] text-white/60">
                {account.signedIn
                  ? account.email || 'Signed in with Google'
                  : 'Sign in with Gmail for squad invites'}
              </p>
            </div>
          </div>
          {!isOnboarding && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close account"
              className="w-8 h-8 rounded-lg hover:bg-white/10 flex items-center justify-center text-white/75"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Account ID Display */}
        <div className="rounded-xl bg-black/35 border border-white/10 px-3.5 py-2.5 flex items-center justify-between gap-2">
          <div>
            <span className="block text-[10px] uppercase tracking-[0.14em] text-white/50">
              Account ID
            </span>
            <span
              data-testid="account-id-value"
              className="font-mono-tabular text-base font-black text-[#38bdf8] tracking-wider"
            >
              {account.accountId}
            </span>
          </div>
          <button
            type="button"
            onClick={handleCopyId}
            className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-bold text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>

        <div className="grid gap-3 @lg:grid-cols-2 items-start">
        {/* Display Name */}
        <div className="space-y-1.5">
          <label className="text-[11px] font-bold uppercase tracking-[0.12em] text-white/60">
            Display Name
          </label>
          <input
            type="text"
            value={name}
            maxLength={24}
            onChange={(e) => setName(e.target.value)}
            placeholder="Your name"
            className="w-full rounded-xl bg-black/40 border border-white/15 px-3.5 py-2.5 text-sm font-semibold text-white placeholder:text-white/35 focus:outline-none focus:border-[#38bdf8]"
          />
        </div>

        {/* Gender Selector (drives 3D lobby character!) */}
        <div className="space-y-2">
          <label className="text-[11px] font-bold uppercase tracking-[0.12em] text-white/60">
            Lobby Character (Gender)
          </label>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              data-testid="gender-option-male"
              onClick={() => setGender('male')}
              className={`py-2 rounded-xl border text-center transition-colors ${
                gender === 'male'
                  ? 'bg-[#38bdf8]/20 border-[#38bdf8] text-white'
                  : 'bg-black/30 border-white/10 text-white/65 hover:border-white/25'
              }`}
            >
              <span className="block font-display text-lg font-black tracking-wide">MALE</span>
              <span className="block text-[10px] opacity-75">Runner Avatar</span>
            </button>
            <button
              type="button"
              data-testid="gender-option-female"
              onClick={() => setGender('female')}
              className={`py-2 rounded-xl border text-center transition-colors ${
                gender === 'female'
                  ? 'bg-[#f43f5e]/20 border-[#fb7185] text-white'
                  : 'bg-black/30 border-white/10 text-white/65 hover:border-white/25'
              }`}
            >
              <span className="block font-display text-lg font-black tracking-wide">FEMALE</span>
              <span className="block text-[10px] opacity-75">Runner Avatar</span>
            </button>
          </div>
        </div>
        </div>

        {(error || notice) && (
          <p className={`text-xs font-semibold ${error ? 'text-rose-400' : 'text-emerald-400'}`}>
            {error || notice}
          </p>
        )}

        <div className="flex flex-col @lg:flex-row gap-2 pt-1">
          <button
            type="button"
            data-testid="save-account-btn"
            disabled={busy}
            onClick={handleSave}
            className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-[#f97316] to-[#dc2626] text-white font-display text-base font-black tracking-wide hover:brightness-110 transition-all disabled:opacity-50"
          >
            {isOnboarding ? 'Confirm & Enter' : 'Save Changes'}
          </button>

          {account.signedIn ? (
            <button
              type="button"
              disabled={busy}
              onClick={onSignOut}
              className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white/85 inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={onSignIn}
              className="px-4 py-2.5 rounded-xl bg-white/12 hover:bg-white/20 text-xs font-bold text-white inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <LogIn className="w-3.5 h-3.5" />
              Sign In (Gmail)
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
