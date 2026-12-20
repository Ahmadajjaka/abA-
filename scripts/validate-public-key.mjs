import crypto from 'node:crypto';

const raw = (process.env.AXION_PUBLIC_KEY_PEM || '').trim();

if (!raw) {
  console.log('No AXION_PUBLIC_KEY_PEM secret set; AXION ERP will use manual public key import.');
  process.exit(0);
}

if (/PRIVATE\s+KEY/i.test(raw)) {
  console.error('SECURITY ERROR: AXION_PUBLIC_KEY_PEM contains a PRIVATE KEY. Build aborted.');
  process.exit(1);
}

if (!raw.includes('-----BEGIN PUBLIC KEY-----') || !raw.includes('-----END PUBLIC KEY-----')) {
  console.error('ERROR: AXION_PUBLIC_KEY_PEM must be a PEM-encoded SPKI PUBLIC KEY.');
  process.exit(1);
}

try {
  const keyObj = crypto.createPublicKey(raw);
  const details = keyObj.asymmetricKeyDetails;
  if (keyObj.asymmetricKeyType !== 'ec' || details?.namedCurve !== 'prime256v1') {
    console.error(
      `ERROR: AXION_PUBLIC_KEY_PEM must be an ECDSA P-256 (prime256v1) key (got ${keyObj.asymmetricKeyType}/${details?.namedCurve}).`
    );
    process.exit(1);
  }
  const spkiDer = keyObj.export({ type: 'spki', format: 'der' });
  const fp = crypto.createHash('sha256').update(spkiDer).digest('hex').toUpperCase();
  console.log(`Verified optional ECDSA P-256 public key (SHA-256: ${fp.slice(0, 16)}...)`);
} catch (err) {
  console.error('ERROR: Failed to parse AXION_PUBLIC_KEY_PEM:', err instanceof Error ? err.message : err);
  process.exit(1);
}
