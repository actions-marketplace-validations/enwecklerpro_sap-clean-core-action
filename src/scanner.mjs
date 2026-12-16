import fs from 'node:fs';
import path from 'node:path';

const IGNORED_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  'build',
  '.next',
  'coverage',
  'vendor',
]);

const ABAP_EXTENSIONS = new Set(['.abap', '.asddls', '.asbdef', '.prog', '.clas', '.fugr', '.intf']);
const LIST_EXTENSIONS = new Set(['.txt', '.csv', '.tsv']);

/** Standard ABAP SQL / syntax keywords that must never be mistaken for SAP DDIC tables. */
const ABAP_KEYWORDS = new Set([
  'SELECT', 'SINGLE', 'FROM', 'INTO', 'TABLE', 'CORRESPONDING', 'FIELDS', 'OF', 'WHERE',
  'INNER', 'LEFT', 'OUTER', 'RIGHT', 'JOIN', 'ON', 'AS', 'UP', 'TO', 'ROWS', 'ORDER', 'BY',
  'GROUP', 'HAVING', 'FOR', 'ALL', 'ENTRIES', 'IN', 'APPENDING', 'CLIENT', 'SPECIFIED',
  'BYPASSING', 'BUFFER', 'DISTINCT', 'ENDSELECT', 'UPDATE', 'SET', 'INSERT', 'VALUES',
  'DELETE', 'MODIFY', 'COMMIT', 'WORK', 'ROLLBACK', 'DATA', 'TYPES', 'TYPE', 'LIKE',
  'STANDARD', 'SORTED', 'HASHED', 'REF', 'VALUE', 'BASE', 'NEW', 'COND', 'SWITCH',
  'LOOP', 'AT', 'ASSIGNING', 'FIELD-SYMBOL', 'READ', 'CLEAR', 'REFRESH', 'FREE',
  'CALL', 'FUNCTION', 'METHOD', 'EXPORTING', 'IMPORTING', 'CHANGING', 'TABLES',
  'EXCEPTIONS', 'OTHERS', 'IF', 'ELSE', 'ELSEIF', 'ENDIF', 'CASE', 'WHEN', 'ENDCASE',
  'CLASS', 'IMPLEMENTATION', 'DEFINITION', 'ENDCLASS', 'ENDMETHOD', 'PUBLIC', 'PRIVATE',
  'PROTECTED', 'SECTION', 'FINAL', 'ABSTRACT', 'CREATE', 'INTERFACES', 'ALIASES',
  'STRING', 'INT4', 'INT8', 'CHAR', 'NUMC', 'DATS', 'TIMS', 'DEC', 'CURR', 'QUAN',
  'ABAP_BOOL', 'ABAP_TRUE', 'ABAP_FALSE', 'SY', 'SYST', 'SCREEN', 'MEMORY', 'ID',
  'INITIAL', 'LINE', 'INDEX', 'KEY', 'WITH', 'WITHOUT', 'HEADER', 'DEFAULT', 'OPTIONAL',
  'RETURNING', 'RAISING', 'TRY', 'CATCH', 'ENDTRY', 'CLEANUP', 'RAISE', 'EXCEPTION',
  'MESSAGE', 'REPORT', 'PROGRAM', 'INCLUDE', 'FORM', 'ENDFORM', 'PERFORM', 'USING',
  'PARAMETER', 'PARAMETERS', 'SELECT-OPTIONS', 'CHECK', 'EXIT', 'CONTINUE', 'RETURN',
  'OBJECT', 'OBJECT_NAME', 'OBJECT_KEY', 'OBJ_NAME', 'NAME', 'HEADER', 'FILE',
]);

/** Well-known classic SAP standard tables (4-char and short DDIC names). */
const KNOWN_CLASSIC_TABLES = new Set([
  'MARA', 'MARC', 'MARD', 'MARM', 'MAKT', 'MBEW', 'MVKE', 'MLAN', 'MLGN', 'MLGT',
  'MKPF', 'MSEG', 'MSKA', 'MSKU', 'MSLB', 'MSPR', 'MATDOC',
  'EKKO', 'EKPO', 'EKBE', 'EKET', 'EKKN', 'EINA', 'EINE', 'EBAN', 'EBKN', 'RBKP', 'RSEG',
  'VBAK', 'VBAP', 'VBEP', 'VBFA', 'VBPA', 'VBUK', 'VBUP', 'LIKP', 'LIPS', 'VBRK', 'VBRP',
  'KNA1', 'KNB1', 'KNVV', 'KNVP', 'LFA1', 'LFB1', 'LFM1', 'BUT000', 'ADRC', 'ADR6',
  'BKPF', 'BSEG', 'BSID', 'BSAD', 'BSIK', 'BSAK', 'BSIS', 'BSAS', 'FAGLFLEXA', 'ACDOCA',
  'SKA1', 'SKB1', 'SKAT', 'CSKS', 'CSKA', 'COEP', 'COBK', 'ANLA', 'ANLP',
  'AFKO', 'AFPO', 'AFVC', 'AUFK', 'RESB', 'MAST', 'STKO', 'STPO', 'PLKO', 'PLPO',
  'QALS', 'QAVE', 'QMEL', 'QMFE', 'EQUI', 'IFLO', 'AFIH', 'VIQMEL',
  'T001', 'T001W', 'T001L', 'T024', 'T024E', 'T006', 'T100', 'TCURR', 'USR02', 'AGR_USERS',
  'EDIDC', 'EDID4', 'EDIDS', 'BDCP2', 'NAST', 'STXH', 'STXL', 'CDHDR', 'CDPOS', 'NRIV',
]);

const VALID_TOKEN_RE = /^[A-Z0-9_/~-]{3,120}$/;

export function isCustomCustomerObject(token) {
  return /^(Z|Y)[A-Z0-9_/]+$/.test(token) && !KNOWN_CLASSIC_TABLES.has(token);
}

/** Strip ABAP full-line (*) and inline (") comments while keeping quoted literals safe. */
export function stripAbapComments(source) {
  return source
    .split(/\r?\n/)
    .map((line) => {
      if (line.startsWith('*')) return '';
      let inSingle = false;
      let inPipe = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === "'" && !inPipe) inSingle = !inSingle;
        else if (ch === '|' && !inSingle) inPipe = !inPipe;
        else if (ch === '"' && !inSingle && !inPipe) return line.slice(0, i);
      }
      return line;
    })
    .join('\n');
}

function normalizeCandidate(raw) {
  if (!raw) return null;
  const cleaned = raw.replace(/^['"`@~]+|['"`.,;:()]+$/g, '').trim().toUpperCase();
  if (!cleaned || !VALID_TOKEN_RE.test(cleaned)) return null;
  if (ABAP_KEYWORDS.has(cleaned)) return null;
  if (isCustomCustomerObject(cleaned)) return null;
  if (/^\d+$/.test(cleaned)) return null;
  return cleaned;
}

/** Extract standard SAP object references from ABAP / CDS source code. */
export function extractObjectsFromAbap(source) {
  const code = stripAbapComments(source);
  const found = new Set();

  const add = (candidate) => {
    const norm = normalizeCandidate(candidate);
    if (norm) found.add(norm);
  };

  // 1. CALL FUNCTION 'BAPI_...' or classic function modules
  for (const m of code.matchAll(/\bCALL\s+FUNCTION\s+['"]([A-Za-z0-9_/]+)['"]/gi)) {
    add(m[1]);
  }

  // 2. OpenSQL / DML statements: FROM / JOIN / UPDATE / INSERT INTO / DELETE FROM / MODIFY
  const sqlPatterns = [
    /\b(?:FROM|JOIN)\s+([A-Za-z0-9_/]{3,60})(?=\s|$|\.|,)/gi,
    /\b(?:UPDATE|MODIFY)\s+([A-Za-z0-9_/]{3,60})(?=\s+(?:SET|FROM|CLIENT|TABLE)|\s*$)/gi,
    /\bINSERT\s+(?:INTO\s+)?([A-Za-z0-9_/]{3,60})(?=\s+(?:VALUES|FROM|CLIENT|TABLE))/gi,
    /\bDELETE\s+FROM\s+([A-Za-z0-9_/]{3,60})(?=\s|$|\.)/gi,
    /\bTABLES\s*:\s*([A-Za-z0-9_/,\s]{3,200})\./gi,
  ];
  for (const re of sqlPatterns) {
    for (const m of code.matchAll(re)) {
      for (const part of m[1].split(/[,\s]+/)) {
        const up = part.trim().toUpperCase();
        if (KNOWN_CLASSIC_TABLES.has(up) || /^(I|C|R|P|A|E)_[A-Z0-9_]{3,}$/.test(up) || /^\/[A-Z0-9]+\/[A-Z0-9_]+$/.test(up)) {
          add(up);
        }
      }
    }
  }

  // 3. Explicit SAP Cloud / Clean Core / Classic prefixed identifiers anywhere in ABAP/CDS
  const prefixedRe = /\b((?:BAPI|BAL|CSAP|MATERIAL|CL|IF|CX|BADI|API|I|C|R|A)_[A-Z0-9_]{3,80})\b/gi;
  for (const m of code.matchAll(prefixedRe)) {
    add(m[1]);
  }

  // 4. TYPE / LIKE references to classic SAP tables (e.g. TYPE mara, TYPE TABLE OF bseg)
  for (const m of code.matchAll(/\b(?:TYPE|LIKE)\s+(?:(?:STANDARD|SORTED|HASHED)\s+TABLE\s+OF\s+|TABLE\s+OF\s+|RANGE\s+OF\s+)?([A-Za-z0-9_/]{3,40})(?=\s|$|\.|,|-)/gi)) {
    const up = m[1].toUpperCase();
    if (KNOWN_CLASSIC_TABLES.has(up)) add(up);
  }

  return [...found];
}

/** Parse plain TXT/CSV/TSV SAP object lists. */
export function parseObjectList(raw) {
  const found = new Set();
  for (const part of raw.split(/[\r\n,;\t\s]+/)) {
    const norm = normalizeCandidate(part);
    if (norm) found.add(norm);
  }
  return [...found];
}

/** Mask single-quoted, backtick, and string-template literals while preserving line numbers. */
function maskAbapLiterals(code) {
  let out = '';
  let i = 0;
  while (i < code.length) {
    const ch = code[i];
    if (ch === "'" || ch === '`') {
      const q = ch;
      out += q;
      i++;
      while (i < code.length) {
        if (code[i] === q) {
          if (code[i + 1] === q) {
            out += '  ';
            i += 2;
          } else {
            out += q;
            i++;
            break;
          }
        } else {
          out += code[i] === '\n' ? '\n' : ' ';
          i++;
        }
      }
    } else if (ch === '|') {
      out += '|';
      i++;
      let hasInterp = false;
      let innerLen = 0;
      while (i < code.length && code[i] !== '|') {
        if (code[i] === '\\' && i + 1 < code.length) {
          innerLen += 2;
          i += 2;
          continue;
        }
        if (code[i] === '{') hasInterp = true;
        if (code[i] === '\n') {
          out += ' '.repeat(innerLen) + '\n';
          innerLen = 0;
        } else {
          innerLen++;
        }
        i++;
      }
      if (hasInterp && innerLen >= 2) {
        out += '{}' + ' '.repeat(innerLen - 2);
      } else {
        out += ' '.repeat(innerLen);
      }
      if (code[i] === '|') {
        out += '|';
        i++;
      }
    } else {
      out += ch;
      i++;
    }
  }
  return out;
}

const OPERAND = '[A-Za-z_<][A-Za-z0-9_>/<-]*';
const DYNAMIC_RULES = [
  {
    kind: 'CALL_FUNCTION',
    // CALL FUNCTION lv_name, CALL FUNCTION ls-fm, CALL FUNCTION <fs>, CALL FUNCTION (lv_name)
    re: new RegExp(`\\bCALL\\s+FUNCTION\\s+(?:\\(\\s*(${OPERAND})\\s*\\)|(${OPERAND}))(?=\\s|$|\\.|,)`, 'gi'),
    target: (m) => m[1] || m[2],
    rejectKeywords: true,
  },
  {
    kind: 'CALL_FUNCTION',
    // CALL FUNCTION |BAPI_{ lv_suffix }| (masked as |{}   |)
    re: /\bCALL\s+FUNCTION\s+(\|\{\}[^|\n]*\|)/gi,
    target: () => '<string-template>',
    rejectKeywords: false,
  },
  {
    kind: 'DYNAMIC_SQL',
    // SELECT ... FROM (lv_tab), JOIN (lv_tab), DELETE FROM (lv_tab), FROM DATABASE (lv_tab)
    re: new RegExp(`\\b(?:DELETE\\s+FROM|FROM\\s+DATABASE|FROM|JOIN)\\s*\\(\\s*(${OPERAND})\\s*\\)`, 'gi'),
    target: (m) => m[1],
    rejectKeywords: true,
  },
  {
    kind: 'DYNAMIC_SQL',
    // UPDATE (lv_tab) SET|FROM|CLIENT|CONNECTION|TABLE, MODIFY (lv_tab) FROM|CLIENT|CONNECTION|TABLE
    re: new RegExp(`\\b(?:UPDATE|MODIFY)\\s*\\(\\s*(${OPERAND})\\s*\\)(?=\\s*(?:SET|FROM|CLIENT|CONNECTION|TABLE|\\.|,|$))`, 'gi'),
    target: (m) => m[1],
    rejectKeywords: true,
  },
  {
    kind: 'DYNAMIC_SQL',
    // INSERT INTO (lv_tab) or INSERT (lv_tab) FROM|VALUES|CLIENT|CONNECTION|TABLE
    re: new RegExp(`\\bINSERT\\s+(?:INTO\\s*\\(\\s*(${OPERAND})\\s*\\)|\\(\\s*(${OPERAND})\\s*\\)(?=\\s*(?:VALUES|FROM|CLIENT|CONNECTION|TABLE|\\.|,|$)))`, 'gi'),
    target: (m) => m[1] || m[2],
    rejectKeywords: true,
  },
  {
    kind: 'CALL_METHOD',
    // CALL METHOD (lv_cls)=>(lv_meth), CALL METHOD lo_obj->(lv_meth), CALL METHOD (lv_meth)
    re: new RegExp(`\\bCALL\\s+METHOD\\s+(?:[A-Za-z0-9_<>/-]+(?:=>|->))?\\(\\s*(${OPERAND})\\s*\\)(?:(?:=>|->)\\(\\s*(${OPERAND})\\s*\\))?`, 'gi'),
    target: (m) => (m[2] ? `${m[1]}=>${m[2]}` : m[1]),
    rejectKeywords: true,
  },
  {
    kind: 'CALL_METHOD',
    // Functional dynamic method call: lo_obj->(lv_meth)( ) or zcl_foo=>(lv_meth)( )
    re: new RegExp(`(?:=>|->)\\(\\s*(${OPERAND})\\s*\\)\\s*\\(`, 'gi'),
    target: (m) => m[1],
    rejectKeywords: true,
  },
  {
    kind: 'CREATE_OBJECT',
    // CREATE OBJECT lo_ref TYPE (lv_class)
    re: new RegExp(`\\bCREATE\\s+OBJECT\\s+[A-Za-z0-9_<>/-]+\\s+TYPE\\s*\\(\\s*(${OPERAND})\\s*\\)`, 'gi'),
    target: (m) => m[1],
    rejectKeywords: true,
  },
  {
    kind: 'SUBMIT_PERFORM',
    // SUBMIT (lv_prog), PERFORM (lv_form), PERFORM sub IN PROGRAM (lv_prog)
    re: new RegExp(`\\b(?:SUBMIT|PERFORM(?:\\s+[A-Za-z0-9_/-]+\\s+IN\\s+PROGRAM)?)\\s*\\(\\s*(${OPERAND})\\s*\\)`, 'gi'),
    target: (m) => m[1],
    rejectKeywords: true,
  },
];

function lineNumberAt(text, index) {
  let line = 1;
  for (let i = 0; i < index; i++) {
    if (text.charCodeAt(i) === 10) line++;
  }
  return line;
}

/**
 * Detect dynamic ABAP call / OpenSQL table targets whose runtime values cannot be
 * verified statically against the SAP Cloudification Repository.
 */
export function extractDynamicCallsFromAbap(source, file = '') {
  const rawLines = source.split(/\r?\n/);
  const stripped = stripAbapComments(source);
  const masked = maskAbapLiterals(stripped);
  const seen = new Set();
  const findings = [];

  for (const rule of DYNAMIC_RULES) {
    rule.re.lastIndex = 0;
    let m;
    while ((m = rule.re.exec(masked)) !== null) {
      const target = rule.target(m)?.trim();
      if (!target) continue;
      if (rule.rejectKeywords && ABAP_KEYWORDS.has(target.toUpperCase())) continue;
      // Avoid double-matching the `FROM (` inside `DELETE FROM (lv_tab)`
      const line = lineNumberAt(masked, m.index);
      const dedupeKey = `${line}:${rule.kind}:${target.toUpperCase()}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      const snippet = (rawLines[line - 1] ?? m[0]).trim().replace(/\s+/g, ' ').slice(0, 140);
      findings.push({
        rule: 'CLEAN_CORE_DYNAMIC_CALL_UNVERIFIABLE',
        kind: rule.kind,
        file,
        line,
        target,
        snippet,
      });
    }
  }

  findings.sort((a, b) => a.line - b.line || a.kind.localeCompare(b.kind) || a.target.localeCompare(b.target));
  return findings;
}

/** Recursively walk directory and extract unique SAP objects (capped at maxObjects) and dynamic calls. */
export function scanWorkspace({ targetPath = '.', objectsFile = '', maxObjects = 50, maxDynamicCalls = 200 }) {
  const cap = Math.min(Math.max(Number(maxObjects) || 50, 1), 50);
  const dynamicCap = Math.min(Math.max(Number(maxDynamicCalls) || 200, 0), 500);
  const objects = new Set();
  const scannedFiles = [];
  const dynamicCalls = [];

  if (objectsFile) {
    const full = path.resolve(objectsFile);
    const content = fs.readFileSync(full, 'utf8');
    scannedFiles.push(full);
    for (const obj of parseObjectList(content)) {
      objects.add(obj);
      if (objects.size >= cap) break;
    }
    return { objects: [...objects], scannedFiles, dynamicCalls };
  }

  const root = path.resolve(targetPath);
  const walk = (entryPath) => {
    if (objects.size >= cap && dynamicCalls.length >= dynamicCap) return;
    const stat = fs.statSync(entryPath);
    if (stat.isDirectory()) {
      const base = path.basename(entryPath);
      if (IGNORED_DIRS.has(base)) return;
      for (const child of fs.readdirSync(entryPath).sort()) {
        walk(path.join(entryPath, child));
        if (objects.size >= cap && dynamicCalls.length >= dynamicCap) return;
      }
      return;
    }
    const ext = path.extname(entryPath).toLowerCase();
    if (!ABAP_EXTENSIONS.has(ext) && !LIST_EXTENSIONS.has(ext)) return;
    // Skip README/license/test fixture noise when auto-scanning a whole repo
    if (LIST_EXTENSIONS.has(ext) && stat.size > 200_000) return;
    const content = fs.readFileSync(entryPath, 'utf8');
    if (!ABAP_EXTENSIONS.has(ext)) return;
    const extracted = objects.size < cap ? extractObjectsFromAbap(content) : [];
    const dyn = dynamicCalls.length < dynamicCap ? extractDynamicCallsFromAbap(content, entryPath) : [];
    if (extracted.length > 0 || dyn.length > 0) {
      scannedFiles.push(entryPath);
      for (const obj of extracted) {
        if (objects.size >= cap) break;
        objects.add(obj);
      }
      for (const d of dyn) {
        if (dynamicCalls.length >= dynamicCap) break;
        dynamicCalls.push(d);
      }
    }
  };

  walk(root);
  return { objects: [...objects], scannedFiles, dynamicCalls };
}
