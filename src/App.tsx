import { useEffect, useState } from 'react';
import { ErpWorkspace } from './components/ErpWorkspace';
import { SplashLoginScreen } from './components/SplashLoginScreen';
import { getBundledPublicKeyPem, verifyEcdsaOfflineTokenAsync } from './core/licensing';
import { loadErpState, saveErpState } from './core/storage';
import type { ErpState, Language, User } from './core/types';

export default function App() {
  const [erpState, setErpState] = useState<ErpState>(() => loadErpState());
  const [lang, setLang] = useState<Language>('ar');
  const [currentUser, setCurrentUser] = useState<User | null>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') {
        const loaded = loadErpState();
        if (
          loaded.license?.status === 'Active' &&
          loaded.license.payload.deviceFingerprint === loaded.deviceFingerprint
        ) {
          return loaded.users[0] || null;
        }
      }
    }
    return null;
  });

  useEffect(() => {
    saveErpState(erpState);
  }, [erpState]);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);

  // Offline cryptographic verification of cached license (detects tampering or copied device files)
  useEffect(() => {
    const lic = erpState.license;
    const pubKey = getBundledPublicKeyPem() || erpState.trustedPublicKeyPem;
    if (!lic) return;

    if (lic.payload.deviceFingerprint !== erpState.deviceFingerprint) {
      setErpState((prev) => ({ ...prev, license: null }));
      setCurrentUser(null);
      return;
    }

    if (!pubKey || !lic.rawToken.startsWith('AX1.')) return;
    let cancelled = false;
    void verifyEcdsaOfflineTokenAsync(lic.rawToken, pubKey, erpState.deviceFingerprint).then((res) => {
      if (cancelled || res.valid) return;
      // Cryptographic tampering / wrong device detected -> lock app while preserving customer ERP records
      setErpState((prev) => ({ ...prev, license: null }));
      setCurrentUser(null);
    });
    return () => {
      cancelled = true;
    };
  }, [erpState.license, erpState.trustedPublicKeyPem, erpState.deviceFingerprint]);

  const hasValidLicense =
    erpState.license?.status === 'Active' &&
    erpState.license.payload.deviceFingerprint === erpState.deviceFingerprint &&
    erpState.license.payload.perpetual === true &&
    erpState.license.payload.maxDevices === 1;

  if (!currentUser || !hasValidLicense) {
    return (
      <SplashLoginScreen
        state={erpState}
        lang={lang}
        onChangeLang={setLang}
        onLoginSuccess={(user) => setCurrentUser(user)}
        onUpdateState={setErpState}
      />
    );
  }

  return (
    <ErpWorkspace
      state={erpState}
      lang={lang}
      currentUser={currentUser}
      onChangeLang={setLang}
      onUpdateState={setErpState}
      onLogout={() => setCurrentUser(null)}
    />
  );
}
