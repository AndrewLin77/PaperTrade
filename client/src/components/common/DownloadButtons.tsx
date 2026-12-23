// DownloadButtons — "Download CSV" and "JSON". The server writes the file to storage and answers with
// a short-lived link; following it downloads the file (the link says "attachment"), so the page stays.
import { useState } from 'react';
import { EXPORT_FORMATS, type ExportFormat, type ExportLink } from '@papertrade/shared';
import { ApiError } from '../../api/ApiClient';
import { useToast } from '../../state/ToastContext';

interface Props {
  /** What is being downloaded, for screen readers: "this list", "your trades". */
  what: string;
  fetchLink(format: ExportFormat): Promise<ExportLink>;
}

const LABEL: Record<ExportFormat, string> = { csv: 'Download CSV', json: 'JSON' };

export default function DownloadButtons({ what, fetchLink }: Props) {
  const { notify } = useToast();
  const [busy, setBusy] = useState<ExportFormat | null>(null);

  const download = async (format: ExportFormat) => {
    setBusy(format);
    try {
      const link = await fetchLink(format);
      window.location.assign(link.url);
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'The download could not be prepared. Please try again.', 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <span className="download-buttons">
      {EXPORT_FORMATS.map((format) => (
        <button
          key={format}
          type="button"
          className="link-button"
          onClick={() => download(format)}
          disabled={busy !== null}
          aria-label={`Download ${what} as ${format.toUpperCase()}`}
        >
          {busy === format ? 'Preparing…' : LABEL[format]}
        </button>
      ))}
    </span>
  );
}
