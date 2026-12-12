import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface QrCodeBoxProps {
  url: string;
  size?: number;
}

export function QrCodeBox({ url, size = 184 }: QrCodeBoxProps) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(url, {
      width: size,
      margin: 2,
      color: {
        dark: '#111118',
        light: '#ffffff',
      },
    })
      .then((src) => {
        if (active) setDataUrl(src);
      })
      .catch(() => {
        if (active) setDataUrl(null);
      });
    return () => {
      active = false;
    };
  }, [url, size]);

  if (!dataUrl) {
    return (
      <div
        style={{
          width: size + 20,
          height: size + 20,
          borderRadius: 18,
          border: '3px solid var(--ink)',
          background: '#f3f4f6',
          display: 'grid',
          placeItems: 'center',
          fontSize: '0.82rem',
          fontWeight: 700,
          color: 'var(--ink-muted)',
        }}
      >
        Generating QR…
      </div>
    );
  }

  return (
    <div
      style={{
        background: '#ffffff',
        padding: 10,
        borderRadius: 20,
        border: '3px solid var(--ink)',
        boxShadow: '0 6px 0 var(--ink)',
        display: 'inline-block',
      }}
    >
      <img
        src={dataUrl}
        alt={`Join at ${url}`}
        width={size}
        height={size}
        style={{ display: 'block', borderRadius: 10 }}
      />
    </div>
  );
}
