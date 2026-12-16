import { useLanguage } from '../i18n/LanguageProvider';
import { useEffect, useState } from 'react';
import { Panel } from '../../components/ui';
import { useComparison } from '../comparison/ComparisonProvider';
import { productIdentity } from '../comparison/compare';
import type { ComparisonProduct, SuccessfulScan } from '../comparison/store';
import { ruleVersion } from './rules';
import { assessClaims, categoryNames, outcomes } from './verify';
import type { Assessment } from './verify';
import { ResultCollapsible } from '../scanner/ResultCollapsible';

export function ClaimVerification({ scan, files }: { scan: SuccessfulScan; files: File[] }) {
  const {t:uiText}=useLanguage();
  const { products } = useComparison();
  if (scan.source === 'manual') {
    return <ResultCollapsible title="Marketing Claim Verification" summary={uiText('No claims entered')}>
      <p>{uiText('No claims entered')}</p>
    </ResultCollapsible>;
  }
  const claims = assessClaims(scan, products.filter(({ result }) => result.source !== 'manual'));
  const verifiable = claims.filter(({ claim }) => claim.category !== 'promotional' && claim.category !== 'disclaimer');
  const promotional = claims.filter(({ claim }) => claim.category === 'promotional');
  const disclaimers = claims.filter(({ claim }) => claim.category === 'disclaimer');
  const supported = verifiable.filter(({status})=>status==='supported').length;
  const discrepancies = verifiable.filter(({status})=>status==='discrepancy').length;
  const summary = claims.length
    ? (claims.length === 1 ? uiText('{count} notice on the pack', { count: claims.length }) : uiText('{count} notices on the pack', { count: claims.length }))
    : (scan.issues.length > 0 ? uiText('Some parts of the pack could not be read') : uiText('No claims found in the readable text'));
  return <ResultCollapsible
    title="Marketing Claim Verification"
    summary={summary}
    badge={discrepancies > 0 ? <span className="claim-status" data-status="discrepancy">{uiText('Needs attention')}</span> : undefined}
  >
      <p className="muted mt-1">See what the package evidence supports under the Indian rules FoodLens has reviewed. These assessments are independent of FSSAI.</p>
      {!claims.length ? <p className="muted mt-3">{scan.issues.length > 0
        ? 'Some parts of the package couldn’t be read clearly, so claims may be present but weren’t readable in these photos.'
        : 'No nutrition or health claims were identified in the readable package text.'}</p> : <>
        {verifiable.length > 0 && <>
          <dl className="claim-overview">
            <div><dt>Nutritional &amp; health claims</dt><dd>{verifiable.length}</dd></div>
            <div><dt>Supported</dt><dd>{supported}</dd></div>
            <div><dt>Potential discrepancies</dt><dd>{discrepancies}</dd></div>
            <div><dt>Unresolved</dt><dd>{verifiable.length-supported-discrepancies}</dd></div>
          </dl>
          <div className="claim-cards">{verifiable.map((claim)=><ClaimCard key={claim.claim.wording} assessment={claim} files={files} />)}</div>
        </>}
        {promotional.length > 0 && <details className="comparison-original mt-3" open={!verifiable.length && !disclaimers.length || undefined}>
          <summary>General promotional statements ({promotional.length})</summary>
          <p className="muted mt-1">Ordinary slogans and craft statements are separated from quantitative nutritional or clinical claims.</p>
          <div className="claim-cards mt-2">{promotional.map((claim)=><ClaimCard key={claim.claim.wording} assessment={claim} files={files} />)}</div>
        </details>}
        {disclaimers.length > 0 && <details className="comparison-original mt-3" open={!verifiable.length && !promotional.length || undefined}>
          <summary>{uiText('Package disclaimers & other notices')} ({disclaimers.length})</summary>
          <p className="muted mt-1">Brand-name and package disclaimers are separated from nutrition, health and promotional claims.</p>
          <div className="claim-cards mt-2">{disclaimers.map((claim)=><ClaimCard key={claim.claim.wording} assessment={claim} files={files} />)}</div>
        </details>}
      </>}
  </ResultCollapsible>;
}

export function ClaimComparison({ products }: { products: ComparisonProduct[] }) {
  const {t:uiText}=useLanguage();
  const entries = products.map((product)=>({product, assessments: product.source ? [] : assessClaims(product.result,products)}));
  if (!entries.some(({assessments})=>assessments.length)) return null;
  return <Panel className="comparison-panel claim-verification">
    <details className="claim-comparison">
      <summary><strong>{uiText("Marketing claims")}</strong></summary>
      <p className="muted mt-2">Claims and label evidence are shown separately from your Match Scores.</p>
      <div className="comparison-grid mt-3">
        {entries.map(({product,assessments})=><div key={product.id} className="claim-cards">
          <h3>{productIdentity(product.result).name}</h3>
          {assessments.length ? assessments.map((assessment)=><ClaimCard key={assessment.claim.wording} assessment={assessment} />)
            : <p className="muted">{product.source ? 'Scan the actual package to assess catalogue product claims.' : 'No printed marketing claims were identified.'}</p>}
        </div>)}
      </div>
    </details>
  </Panel>;
}

function ClaimCard({ assessment, files }: { assessment: Assessment; files?: File[] }) {
  const {t:uiText}=useLanguage();
  const {claim,status,verdict,rule,checks,evidence,reference,context} = assessment;
  const evidenceItems = [...new Map([...claim.sources,...evidence,...checks.flatMap((check)=>check.evidence)]
    .map((item)=>[`${item.photo}:${item.evidence}`,item])).values()];
  return <article className="claim-card">
    <div className="claim-card-heading">
      <div><p className="muted text-sm">{categoryNames[claim.category]}</p><h3>{claim.wording}</h3></div>
      <span className="claim-status" data-status={claim.category === 'promotional' ? 'promotional' : claim.category === 'disclaimer' ? 'disclaimer' : status}>
        {claim.category === 'promotional' ? 'Promotional slogan' : claim.category === 'disclaimer' ? uiText('Package disclaimer') : uiText(outcomes[status])}
      </span>
    </div>
    <p className="mt-2">{verdict}</p>
    {!!claim.qualifiers.length && <p className="muted mt-1">Printed conditions · {claim.qualifiers.join(' · ')}</p>}
    {(!!checks.length || context || rule || reference) && <details className="comparison-original">
      <summary>Assessment details</summary>
      {context && <p className="mt-2">{context}</p>}
      {!!checks.length && <ul className="claim-checks">
        {checks.map(({basis,requirement,calculation,status},index)=><li key={`${basis}:${index}`}>
          <strong>{status==='pass'?'Meets condition':status==='fail'?'Falls outside condition':'Evidence needed'}</strong>
          <p>{requirement}</p>
          {calculation && <p className="muted">{calculation}</p>}
        </li>)}
      </ul>}
      {rule && <div className="mt-2">
        <p>{rule.disclosure}</p>
        <p className="muted">{rule.exceptions}</p>
        <a className="text-link block" href={rule.source} target="_blank" rel="noreferrer">{rule.regulation} · {rule.clause}</a>
        <p className="muted text-sm">Ruleset {ruleVersion} · Reviewed {rule.reviewed}</p>
      </div>}
      {reference && <a className="text-link block mt-1" href={reference.url} target="_blank" rel="noreferrer">{reference.title}</a>}
    </details>}
    <details className="comparison-original">
      <summary>Original package evidence</summary>
      <ul className="claim-checks">{evidenceItems.map(({photo,evidence})=><li key={`${photo}:${evidence}`}>
        <strong>Photo {photo}</strong><p className="muted claim-quote">{evidence}</p>
      </li>)}</ul>
      {[...new Set(claim.sources.map(({photo})=>photo))].map((photo)=>
        photo !== undefined && files?.[photo-1] && <ClaimPhoto key={photo} file={files[photo-1]!} photo={photo} />)}
    </details>
  </article>;
}

function ClaimPhoto({ file, photo }: { file: File; photo: number }) {
  const [open,setOpen] = useState(false);
  const [url,setUrl] = useState('');
  useEffect(()=>{
    if (!open) return;
    const preview = URL.createObjectURL(file);
    setUrl(preview);
    return ()=>URL.revokeObjectURL(preview);
  },[file,open]);
  return <details className="mt-2" onToggle={(event)=>setOpen(event.currentTarget.open)}>
    <summary>View package photo {photo}</summary>
    {open && url && <img className="claim-photo" src={url} alt={`Uploaded package photo ${photo}`} loading="lazy" />}
  </details>;
}
