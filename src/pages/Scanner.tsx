import { PageHeading } from '../components/ui';
import { CapturePanel } from '../features/scanner/CapturePanel';

export function Scanner() {
  return (
    <>
      <PageHeading title="Food Scanner">
        Scan a packaged food label with your camera or upload photos. Include a readable barcode when available.
      </PageHeading>
      <CapturePanel />
    </>
  );
}
