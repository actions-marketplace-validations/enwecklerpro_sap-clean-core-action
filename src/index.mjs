import fs from 'node:fs';
import path from 'node:path';
import { scanWorkspace } from './scanner.mjs';

function escapeProp(value) {
  return String(value).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A').replace(/:/g, '%3A').replace(/,/g, '%2C');
}

function escapeData(value) {
  return String(value).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
}

function escapeCell(value) {
  return String(value).replace(/\|/g, '\\|').replace(/`/g, "'");
}

function toRelPath(file) {
  if (!file) return '';
  const rel = path.isAbsolute(file) ? path.relative(process.cwd(), file) : file;
  return rel.replace(/\\/g, '/');
}

export function buildDynamicCallsSection(dynamicCalls) {
  if (!dynamicCalls || dynamicCalls.length === 0) return [];
  const shown = dynamicCalls.slice(0, 30);
  const lines = [
    '',
    `### Unverifiable Dynamic Targets (${dynamicCalls.length} — Manual Review)`,
    '',
    'Dynamic ABAP targets cannot be verified statically against the SAP Cloudification Repository (`CLEAN_CORE_DYNAMIC_CALL_UNVERIFIABLE`). Replace with static calls or enforce an explicit allow-list alongside ATC / ABAP Cloud runtime checks.',
    '',
    '| Location | Kind | Target | Snippet |',
    '| --- | --- | --- | --- |',
  ];
  for (const d of shown) {
    const loc = d.file ? `\`${escapeCell(toRelPath(d.file))}:${d.line}\`` : `Line ${d.line}`;
    lines.push(`| ${loc} | \`${d.kind}\` | \`${escapeCell(d.target)}\` | \`${escapeCell(d.snippet)}\` |`);
  }
  if (dynamicCalls.length > shown.length) {
    lines.push('', `> _+${dynamicCalls.length - shown.length} additional dynamic target(s) omitted from this summary._`);
  }
  return lines;
}

function getInput(name, fallback = '') {
  const envKey = `INPUT_${name.replace(/ /g, '_').toUpperCase()}`;
  const raw = process.env[envKey];
  return raw !== undefined && raw.trim() !== '' ? raw.trim() : fallback;
}

function setOutput(name, value) {
  const outPath = process.env.GITHUB_OUTPUT;
  if (!outPath) return;
  fs.appendFileSync(outPath, `${name}=${String(value)}\n`, 'utf8');
}

function appendSummary(markdown) {
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (!summaryPath) return;
  fs.appendFileSync(summaryPath, `${markdown}\n`, 'utf8');
}

export function buildSummaryMarkdown(result, objects, appUrl, dynamicCalls = []) {
  const base = appUrl.replace(/\/+$/, '');
  const s = result.summary;
  const bulkUrl = `${base}/en/tools/clean-core-lookup?bulk=${encodeURIComponent(objects.join(','))}#bulk-check`;
  const lines = [
    '## SAP S/4HANA Clean Core Check (ERP Preflight)',
    '',
    `| Metric | Value |`,
    `| --- | --- |`,
    `| **Clean Core Score** | **${s.cleanCorePercent}%** |`,
    `| **Objects Checked** | ${s.totalChecked} |`,
    `| Released (ABAP Cloud Tier 1) | ${s.releasedCount} |`,
    `| Successor Available | ${s.successorAvailableCount} |`,
    `| Not Released (No Successor) | ${s.notReleasedCount} |`,
    `| Not in SAP Cloudification Repository | ${s.unknownCount} |`,
    `| Unverifiable Dynamic Calls / SQL | ${dynamicCalls.length} |`,
    '',
    `### Evaluated Objects (showing ${result.items.length} of ${s.totalChecked})`,
    '',
    '| SAP Object | Type | Verdict | Cloud Successor(s) | Guides |',
    '| --- | --- | --- | --- | --- |',
  ];

  for (const item of result.items) {
    const objLink = item.slug ? `[${item.objectKey}](${base}/en/sap/clean-core/${item.slug})` : `\`${item.objectKey}\``;
    const succText =
      item.successors && item.successors.length > 0
        ? item.successors
            .map((sc) => (sc.slug ? `[${sc.objectKey}](${base}/en/sap/clean-core/${sc.slug})` : `\`${sc.objectKey}\``))
            .join(', ')
        : '—';
    const guides = [];
    if (item.slug) guides.push(`[Status](${base}/en/sap/clean-core/${item.slug})`);
    if (item.slug && item.successors && item.successors.length > 0) {
      guides.push(`[Migration](${base}/en/sap/cloud/migration/${item.slug})`);
    }
    lines.push(
      `| ${objLink} | ${item.sapObjectType ?? '—'} | \`${item.verdict}\` | ${succText} | ${guides.join(' · ') || '—'} |`
    );
  }

  lines.push(...buildDynamicCallsSection(dynamicCalls));

  lines.push('');
  if (result.lockedCount > 0) {
    lines.push(
      `> **+${result.lockedCount} additional object(s)** were evaluated in your aggregate score. [Open interactive batch results](${bulkUrl}) or [create a free ERP Preflight workspace](${base}/en/signup) (14-day Professional trial, no credit card) to unlock full line-level SHA-256 evidence and PDF/Excel exports.`
    );
  } else {
    lines.push(
      `[Open interactive batch results](${bulkUrl}) · [Run full 21-engine SAP preflight audit (free trial)](${base}/en/signup)`
    );
  }
  if (result.snapshot) {
    lines.push(
      '',
      `<sub>Data source: Official SAP Cloudification Repository · Knowledge Snapshot #${result.snapshot.seq} (\`${result.snapshot.contentSha256.slice(0, 12)}\`) · Powered by [ERP Preflight](${base}/en)</sub>`
    );
  }
  return lines.join('\n');
}

export async function run() {
  const targetPath = getInput('path', '.');
  const objectsFile = getInput('objects-file', '');
  const minScore = Number(getInput('min-clean-core-score', '0')) || 0;
  const failOnUnreleased = getInput('fail-on-unreleased', 'false').toLowerCase() === 'true';
  const failOnDynamic = getInput('fail-on-dynamic', 'false').toLowerCase() === 'true';
  const maxObjects = Number(getInput('max-objects', '50')) || 50;
  const apiUrl = getInput('api-url', 'https://api.erppreflight.com').replace(/\/+$/, '');
  const appUrl = getInput('app-url', 'https://erppreflight.com').replace(/\/+$/, '');

  const { objects, scannedFiles, dynamicCalls = [] } = scanWorkspace({ targetPath, objectsFile, maxObjects });
  console.log(
    `Scanned ${scannedFiles.length} file(s); extracted ${objects.length} unique static SAP object reference(s) and ${dynamicCalls.length} unverifiable dynamic target(s).`
  );

  const emitDynamicWarnings = () => {
    for (const d of dynamicCalls.slice(0, 50)) {
      const rel = toRelPath(d.file);
      const loc = rel ? `file=${escapeProp(rel)},line=${d.line},` : '';
      const msg = `Dynamic ${d.kind} target (${d.target}) cannot be verified statically against the SAP Cloudification Repository. Prefer a static call or an explicit allow-list plus ATC / ABAP Cloud runtime checks.`;
      console.log(`::warning ${loc}title=SAP Clean Core (${d.rule})::${escapeData(msg)}`);
    }
    if (dynamicCalls.length > 50) {
      console.log(`::warning title=SAP Clean Core (CLEAN_CORE_DYNAMIC_CALL_UNVERIFIABLE)::${dynamicCalls.length - 50} additional dynamic target(s) omitted from annotations.`);
    }
  };

  if (objects.length === 0) {
    console.log('No static standard SAP object references found. Skipping Clean Core API check.');
    emitDynamicWarnings();
    setOutput('clean-core-percent', 100);
    setOutput('total-checked', 0);
    setOutput('released-count', 0);
    setOutput('successor-available-count', 0);
    setOutput('not-released-count', 0);
    setOutput('dynamic-calls-count', dynamicCalls.length);
    setOutput('report-url', `${appUrl}/en/tools/clean-core-lookup#bulk-check`);
    if (dynamicCalls.length > 0) {
      appendSummary(
        ['## SAP S/4HANA Clean Core Check (ERP Preflight)', '', 'No static standard SAP object references were found.', ...buildDynamicCallsSection(dynamicCalls)].join('\n')
      );
    }
    if (failOnDynamic && dynamicCalls.length > 0) {
      console.error(`::error::Clean Core gate failed: ${dynamicCalls.length} unverifiable dynamic target(s) detected.`);
      process.exitCode = 1;
    }
    return;
  }

  const endpoint = `${apiUrl}/api/v1/public/tools/clean-core-bulk`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ objects }),
    signal: AbortSignal.timeout(20_000),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`ERP Preflight API returned HTTP ${res.status}: ${body.slice(0, 300)}`);
  }

  const data = await res.json();
  const s = data.summary;
  const reportUrl = `${appUrl}/en/tools/clean-core-lookup?bulk=${encodeURIComponent(objects.join(','))}#bulk-check`;

  console.log(
    `Clean Core Score: ${s.cleanCorePercent}% (${s.releasedCount} released, ${s.successorAvailableCount} with successor, ${s.notReleasedCount} not released, ${s.unknownCount} unknown out of ${s.totalChecked}).`
  );
  console.log(`Interactive results: ${reportUrl}`);

  for (const item of data.items ?? []) {
    if (item.verdict === 'SUCCESSOR_AVAILABLE' || item.verdict === 'CONCEPT_AVAILABLE') {
      const succs = (item.successors ?? []).map((x) => x.objectKey).join(', ');
      console.log(`::warning title=SAP Clean Core (${item.objectKey})::${item.objectKey} is not released for ABAP Cloud. Official successor: ${succs || 'see SAP concept'}. Details: ${appUrl}/en/sap/clean-core/${item.slug ?? ''}`);
    } else if (item.verdict === 'NOT_RELEASED_NO_SUCCESSOR') {
      console.log(`::warning title=SAP Clean Core (${item.objectKey})::${item.objectKey} is not released for ABAP Cloud and has no published successor.`);
    }
  }

  emitDynamicWarnings();

  setOutput('clean-core-percent', s.cleanCorePercent);
  setOutput('total-checked', s.totalChecked);
  setOutput('released-count', s.releasedCount);
  setOutput('successor-available-count', s.successorAvailableCount);
  setOutput('not-released-count', s.notReleasedCount);
  setOutput('dynamic-calls-count', dynamicCalls.length);
  setOutput('report-url', reportUrl);

  appendSummary(buildSummaryMarkdown(data, objects, appUrl, dynamicCalls));

  const unreleasedTotal = s.successorAvailableCount + s.notReleasedCount;
  if (failOnUnreleased && unreleasedTotal > 0) {
    console.error(`::error::Clean Core gate failed: ${unreleasedTotal} unreleased SAP object(s) detected.`);
    process.exitCode = 1;
    return;
  }
  if (failOnDynamic && dynamicCalls.length > 0) {
    console.error(`::error::Clean Core gate failed: ${dynamicCalls.length} unverifiable dynamic target(s) detected.`);
    process.exitCode = 1;
    return;
  }
  if (minScore > 0 && s.cleanCorePercent < minScore) {
    console.error(`::error::Clean Core gate failed: score ${s.cleanCorePercent}% is below min-clean-core-score (${minScore}%).`);
    process.exitCode = 1;
  }
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, '/')}` || process.argv[1]?.endsWith('index.mjs')) {
  run().catch((err) => {
    console.error(`::error::${err?.message ?? err}`);
    process.exitCode = 1;
  });
}
