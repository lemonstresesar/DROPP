import React, { useState } from 'react';
import { RotateCcw, Shield, ShoppingBag, Store, Truck, UserCheck, X } from 'lucide-react';
import type { DroppDictionary } from '../i18n/translations';
import type { LanguageCode } from '../types/dropp';
import { getFirebaseServices } from '../lib/firebase';
import { DEMO_MODE } from '../demo/config';
import { DEMO_ACCOUNTS } from '../demo/seed';
import { demoSignInCredentials, demoSignInQuick } from '../demo/api';
import { DroppLogo } from './DroppLogo';
import { DemoModeBadge } from './DemoModeBadge';

interface AuthModalProps {
  t: DroppDictionary;
  lang?: LanguageCode;
  onResetDemo?: () => void;
  onClose: () => void;
}

const DEMO_ACCOUNT_HINTS: Record<string, { fr: string; en: string; roleTagFr: string; roleTagEn: string }> = {
  client: {
    roleTagFr: 'Acheteur',
    roleTagEn: 'Buyer',
    fr: 'Catalogue, panier, séquestre, RFQ · Portefeuille 100 000 FCFA',
    en: 'Catalog, cart, escrow, RFQ · 100,000 FCFA wallet',
  },
  vendeur1: {
    roleTagFr: 'Vendeur certifié',
    roleTagEn: 'Verified vendor',
    fr: 'Publication directe, commandes, promos · 45 000 / 50 500 FCFA',
    en: 'Direct publishing, orders, promos · 45,000 / 50,500 FCFA',
  },
  vendeur2: {
    roleTagFr: 'Vendeur standard',
    roleTagEn: 'Standard vendor',
    fr: 'Publications soumises à modération admin · 18 000 / 40 500 FCFA',
    en: 'Posts require admin moderation · 18,000 / 40,500 FCFA',
  },
  vendeur3: {
    roleTagFr: 'Vendeur en attente',
    roleTagEn: 'Pending KYC vendor',
    fr: 'Dossier CNI soumis, en attente de validation admin',
    en: 'ID verification dossier pending admin review',
  },
  admin: {
    roleTagFr: 'Super Admin',
    roleTagEn: 'Super Admin',
    fr: 'Console de gestion : KYC, litiges, retraits, modération',
    en: 'Management console: KYC, disputes, withdrawals, moderation',
  },
  livreur: {
    roleTagFr: 'Livreur',
    roleTagEn: 'Courier',
    fr: 'Courses disponibles, remise par code PIN, gains · 12 500 FCFA',
    en: 'Available runs, buyer PIN handoff, payouts · 12,500 FCFA',
  },
};

export const AuthModal: React.FC<AuthModalProps> = ({
  t,
  lang = 'fr',
  onResetDemo,
  onClose,
}) => {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [city, setCity] = useState('Douala');
  const [referralCodeInput, setReferralCodeInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [confirmDemoReset, setConfirmDemoReset] = useState(false);

  const handleDemoQuickLogin = (uid: string) => {
    setErrorMsg('');
    const sess = demoSignInQuick(uid);
    if (!sess) {
      setErrorMsg(
        lang === 'en'
          ? 'Invalid demo credentials'
          : 'Identifiants de démonstration incorrects'
      );
      return;
    }
    onClose();
  };

  const handleDemoCredentialsSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const result = demoSignInCredentials(email, password);
    if (!result.ok) {
      setErrorMsg(
        lang === 'en'
          ? 'Invalid demo credentials'
          : 'Identifiants de démonstration incorrects'
      );
      return;
    }
    onClose();
  };

  if (DEMO_MODE) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
        onClick={onClose}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t.auth.loginTitle}
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-md max-h-[92vh] overflow-y-auto bg-[var(--dropp-elevated)] border-t sm:border border-[var(--dropp-border)] rounded-t-3xl sm:rounded-2xl p-6 shadow-2xl space-y-4"
        >
          <div className="flex items-center justify-between">
            <DroppLogo />
            <button
              type="button"
              onClick={onClose}
              aria-label={t.actions.close}
              className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-full text-[var(--dropp-muted)] hover:text-[var(--dropp-text)] hover:bg-[var(--dropp-surface-alt)]"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>

          <div className="space-y-2">
            <DemoModeBadge lang={lang} />
            <h2 className="text-xl font-bold text-[var(--dropp-text)]">
              {t.auth.loginTitle}
            </h2>
            <p className="text-xs text-[var(--dropp-muted)]">
              {lang === 'en'
                ? 'Choose a demo profile in one tap or sign in with password demo1234.'
                : 'Choisissez un profil de démonstration en un toucher ou connectez-vous (mot de passe : demo1234).'}
            </p>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-[#E5484D]/12 border border-[#E5484D]/40 text-xs text-[#B42328] dark:text-[#FCA5A5] leading-relaxed"
            >
              {errorMsg}
            </div>
          )}

          <div className="space-y-2">
            {DEMO_ACCOUNTS.map((account) => {
              const hint = DEMO_ACCOUNT_HINTS[account.uid];
              const Icon =
                account.uid === 'admin'
                  ? Shield
                  : account.uid === 'client'
                    ? ShoppingBag
                    : account.uid === 'livreur'
                      ? Truck
                      : account.uid === 'vendeur3'
                        ? UserCheck
                        : Store;
              return (
                <button
                  key={account.uid}
                  type="button"
                  data-testid={`demo-login-${account.uid}`}
                  onClick={() => handleDemoQuickLogin(account.uid)}
                  className="w-full p-3 rounded-xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] hover:border-[var(--dropp-accent)] text-left transition-colors flex items-start gap-3"
                >
                  <span className="w-9 h-9 rounded-lg bg-[var(--dropp-accent-soft)] text-[var(--dropp-accent)] flex items-center justify-center shrink-0 mt-0.5">
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[var(--dropp-text)] truncate">
                        {lang === 'en' ? 'Sign in as' : 'Se connecter en tant que'} {account.displayName}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-[var(--dropp-surface-alt)] text-[10px] font-semibold text-[var(--dropp-accent)] shrink-0">
                        {lang === 'en' ? hint?.roleTagEn : hint?.roleTagFr}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[var(--dropp-muted)] leading-snug">
                      {lang === 'en' ? hint?.en : hint?.fr}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-3 text-xs text-[var(--dropp-muted)]">
            <span className="flex-1 h-px bg-[var(--dropp-border)]" />
            <span>{t.auth.orDivider}</span>
            <span className="flex-1 h-px bg-[var(--dropp-border)]" />
          </div>

          <form onSubmit={handleDemoCredentialsSubmit} className="space-y-3">
            <div>
              <label htmlFor="demo-auth-email" className="block text-xs font-medium text-[var(--dropp-muted)] mb-1">
                {t.auth.emailLabel}
              </label>
              <input
                id="demo-auth-email"
                type="email"
                required
                placeholder="client@dropp.test"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-sm text-[var(--dropp-text)] focus:outline-none focus:border-[var(--dropp-accent)]"
              />
            </div>

            <div>
              <label htmlFor="demo-auth-password" className="block text-xs font-medium text-[var(--dropp-muted)] mb-1">
                {t.auth.passwordLabel}
              </label>
              <input
                id="demo-auth-password"
                type="password"
                required
                placeholder="demo1234"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-sm text-[var(--dropp-text)] focus:outline-none focus:border-[var(--dropp-accent)]"
              />
            </div>

            <button
              type="submit"
              className="w-full min-h-[46px] rounded-xl bg-[var(--dropp-cta-bg)] hover:bg-[var(--dropp-cta-hover)] text-[var(--dropp-cta-text)] font-bold text-sm transition-colors"
            >
              {t.auth.loginSubmit}
            </button>
          </form>

          {onResetDemo && (
            <div className="pt-2 border-t border-[var(--dropp-border)]">
              {!confirmDemoReset ? (
                <button
                  type="button"
                  onClick={() => setConfirmDemoReset(true)}
                  className="w-full min-h-[40px] rounded-xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] text-xs font-semibold text-[var(--dropp-muted)] hover:text-[var(--dropp-text)] flex items-center justify-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{lang === 'en' ? 'Reset demo' : 'Réinitialiser la démo'}</span>
                </button>
              ) : (
                <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/40 space-y-2 text-xs">
                  <p className="text-[var(--dropp-text)] font-medium">
                    {lang === 'en'
                      ? 'Restore initial catalog, balances, and orders?'
                      : 'Restaurer les données, soldes et commandes d’origine ?'}
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onResetDemo();
                        setConfirmDemoReset(false);
                        onClose();
                      }}
                      className="flex-1 min-h-[36px] rounded-lg bg-[var(--dropp-cta-bg)] hover:bg-[var(--dropp-cta-hover)] text-[var(--dropp-cta-text)] font-bold"
                    >
                      {lang === 'en' ? 'Confirm' : 'Confirmer'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDemoReset(false)}
                      className="flex-1 min-h-[36px] rounded-lg bg-[var(--dropp-surface)] border border-[var(--dropp-border)] text-[var(--dropp-text)] font-semibold"
                    >
                      {t.actions.cancel}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    setLoading(true);
    try {
      const [
        { auth, db },
        {
          signInWithEmailAndPassword,
          createUserWithEmailAndPassword,
          updateProfile,
          sendEmailVerification,
        },
        { doc, setDoc, serverTimestamp },
      ] = await Promise.all([
        getFirebaseServices(),
        import('firebase/auth'),
        import('firebase/firestore'),
      ]);

      if (mode === 'login') {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      } else {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (displayName.trim()) {
          await updateProfile(cred.user, { displayName: displayName.trim() });
        }
        const suffix =
          cred.user.uid.slice(0, 6).toUpperCase().replace(/[^A-Z0-9]/g, 'X') || 'USER01';
        const cleanReferredBy = referralCodeInput.trim().toUpperCase();
        const userDoc: Record<string, unknown> = {
          uid: cred.user.uid,
          displayName: displayName.trim() || 'Client DROPP',
          role: 'client',
          vendorStatus: 'none',
          isCertified: false,
          city,
          neighborhood: city === 'Yaoundé' ? 'Bastos' : 'Akwa',
          referralCode: `DROPP-${suffix}`,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (cleanReferredBy.startsWith('DROPP-') && cleanReferredBy.length >= 7) {
          userDoc.referredByCode = cleanReferredBy;
        }
        await setDoc(doc(db, 'users', cred.user.uid), userDoc);

        await setDoc(doc(db, 'users', cred.user.uid, 'private', 'info'), {
          uid: cred.user.uid,
          email: email.trim().toLowerCase(),
          updatedAt: serverTimestamp(),
        });

        await sendEmailVerification(cred.user).catch(() => undefined);
      }
      onClose();
    } catch (err) {
      const code = (err as { code?: string; message?: string })?.code || '';
      const msg = (err as { message?: string })?.message || '';
      if (
        code.includes('operation-not-allowed') ||
        msg.includes('PASSWORD_LOGIN_DISABLED') ||
        msg.includes('OPERATION_NOT_ALLOWED')
      ) {
        setErrorMsg(t.auth.emailPasswordDisabledNotice);
      } else if (
        code.includes('invalid-credential') ||
        code.includes('wrong-password') ||
        code.includes('user-not-found')
      ) {
        setErrorMsg(t.auth.invalidCredentials);
      } else {
        setErrorMsg(t.auth.genericAuthError);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    setErrorMsg('');
    setInfoMsg('');
    const targetEmail = email.trim();
    if (!targetEmail || !targetEmail.includes('@')) {
      setErrorMsg(t.auth.resetEmailRequired);
      return;
    }
    setLoading(true);
    try {
      const [{ auth }, { sendPasswordResetEmail }] = await Promise.all([
        getFirebaseServices(),
        import('firebase/auth'),
      ]);
      await sendPasswordResetEmail(auth, targetEmail);
      setInfoMsg(t.auth.resetSentNotice);
    } catch {
      setErrorMsg(t.auth.genericAuthError);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg('');
    setInfoMsg('');
    setLoading(true);
    try {
      const [{ auth }, { GoogleAuthProvider, signInWithPopup }] = await Promise.all([
        getFirebaseServices(),
        import('firebase/auth'),
      ]);
      const provider = new GoogleAuthProvider();
      await signInWithPopup(auth, provider);
      onClose();
    } catch {
      setErrorMsg(t.auth.genericAuthError);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={mode === 'login' ? t.auth.loginTitle : t.auth.signupTitle}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md max-h-[92vh] overflow-y-auto bg-[var(--dropp-elevated)] border-t sm:border border-[var(--dropp-border)] rounded-t-3xl sm:rounded-2xl p-6 shadow-2xl"
      >
        <div className="flex items-center justify-between mb-5">
          <DroppLogo />
          <button
            type="button"
            onClick={onClose}
            aria-label={t.actions.close}
            className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-full text-[var(--dropp-muted)] hover:text-[var(--dropp-text)] hover:bg-[var(--dropp-surface-alt)]"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <h2 className="text-xl font-bold text-[var(--dropp-text)]">
          {mode === 'login' ? t.auth.loginTitle : t.auth.signupTitle}
        </h2>

        {errorMsg && (
          <div
            role="alert"
            className="mt-4 p-3 rounded-xl bg-[#E5484D]/12 border border-[#E5484D]/40 text-xs text-[#B42328] dark:text-[#FCA5A5] leading-relaxed"
          >
            {errorMsg}
          </div>
        )}

        {infoMsg && (
          <div
            role="status"
            className="mt-4 p-3 rounded-xl bg-[#16A34A]/15 border border-[#16A34A]/40 text-xs text-[#15803D] dark:text-[#86EFAC] leading-relaxed"
          >
            {infoMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          {mode === 'signup' && (
            <>
              <div>
                <label htmlFor="auth-name" className="block text-xs font-medium text-[var(--dropp-muted)] mb-1">
                  {t.auth.nameLabel}
                </label>
                <input
                  id="auth-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-sm text-[var(--dropp-text)] focus:outline-none focus:border-[var(--dropp-accent)]"
                />
              </div>
              <div>
                <label htmlFor="auth-city" className="block text-xs font-medium text-[var(--dropp-muted)] mb-1">
                  {t.auth.cityLabel}
                </label>
                <select
                  id="auth-city"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-sm text-[var(--dropp-text)] focus:outline-none focus:border-[var(--dropp-accent)]"
                >
                  <option value="Douala">Douala</option>
                  <option value="Yaoundé">Yaoundé</option>
                  <option value="Bafoussam">Bafoussam</option>
                  <option value="Garoua">Garoua</option>
                </select>
              </div>
              <div>
                <label htmlFor="auth-referral" className="block text-xs font-medium text-[var(--dropp-muted)] mb-1">
                  {t.auth.referralOptionalLabel}
                </label>
                <input
                  id="auth-referral"
                  type="text"
                  maxLength={24}
                  placeholder="DROPP-AKWA01"
                  value={referralCodeInput}
                  onChange={(e) => setReferralCodeInput(e.target.value.toUpperCase())}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-sm text-[var(--dropp-text)] focus:outline-none focus:border-[var(--dropp-accent)]"
                />
              </div>
            </>
          )}

          <div>
            <label htmlFor="auth-email" className="block text-xs font-medium text-[var(--dropp-muted)] mb-1">
              {t.auth.emailLabel}
            </label>
            <input
              id="auth-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-sm text-[var(--dropp-text)] focus:outline-none focus:border-[var(--dropp-accent)]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="auth-password" className="block text-xs font-medium text-[var(--dropp-muted)]">
                {t.auth.passwordLabel}
              </label>
              {mode === 'login' && (
                <button
                  type="button"
                  onClick={handleForgotPassword}
                  className="text-xs font-semibold text-[var(--dropp-accent)] hover:underline"
                >
                  {t.auth.forgotPasswordBtn}
                </button>
              )}
            </div>
            <input
              id="auth-password"
              type="password"
              required
              minLength={6}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-sm text-[var(--dropp-text)] focus:outline-none focus:border-[var(--dropp-accent)]"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[48px] rounded-xl bg-[var(--dropp-cta-bg)] hover:bg-[var(--dropp-cta-hover)] text-[var(--dropp-cta-text)] font-bold text-sm transition-colors disabled:opacity-50"
          >
            {mode === 'login' ? t.auth.loginSubmit : t.auth.signupSubmit}
          </button>
        </form>

        <div className="my-4 flex items-center gap-3 text-xs text-[var(--dropp-muted)]">
          <span className="flex-1 h-px bg-[var(--dropp-border)]" />
          <span>{t.auth.orDivider}</span>
          <span className="flex-1 h-px bg-[var(--dropp-border)]" />
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={handleGoogleSignIn}
          className="w-full min-h-[44px] rounded-xl bg-[var(--dropp-surface)] border border-[var(--dropp-border-strong)] text-[var(--dropp-text)] text-sm font-semibold hover:bg-[var(--dropp-surface-alt)] transition-colors"
        >
          {t.auth.googleSignIn}
        </button>

        <button
          type="button"
          onClick={() => {
            setErrorMsg('');
            setInfoMsg('');
            setMode((m) => (m === 'login' ? 'signup' : 'login'));
          }}
          className="mt-4 w-full min-h-[44px] text-xs font-medium text-[var(--dropp-muted)] hover:text-[var(--dropp-text)]"
        >
          {mode === 'login' ? t.auth.switchToSignup : t.auth.switchToLogin}
        </button>
      </div>
    </div>
  );
};
