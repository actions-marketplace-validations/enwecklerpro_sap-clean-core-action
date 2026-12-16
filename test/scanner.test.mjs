import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractDynamicCallsFromAbap, extractObjectsFromAbap, parseObjectList, scanWorkspace } from '../src/scanner.mjs';
import { buildSummaryMarkdown } from '../src/index.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

describe('ABAP Clean Core scanner', () => {
  it('extracts classic tables, BAPIs, and released CDS views while ignoring comments and Z-objects', () => {
    const abap = `
* Comment mentioning VBAK should be ignored
CLASS zcl_demo IMPLEMENTATION.
  METHOD run.
    DATA lt_z TYPE TABLE OF zcustom_table. " inline comment KNA1 ignored
    SELECT matnr FROM mara INTO TABLE @DATA(lt_m).
    SELECT belnr FROM bseg INTO TABLE @DATA(lt_b).
    CALL FUNCTION 'BAPI_BILLINGDOC_GETDETAIL'.
    SELECT product FROM i_producttp_2 INTO TABLE @DATA(lt_p).
  ENDMETHOD.
ENDCLASS.
`;
    const objs = extractObjectsFromAbap(abap);
    assert.ok(objs.includes('MARA'));
    assert.ok(objs.includes('BSEG'));
    assert.ok(objs.includes('BAPI_BILLINGDOC_GETDETAIL'));
    assert.ok(objs.includes('I_PRODUCTTP_2'));
    assert.ok(!objs.includes('VBAK'), 'full-line comments must be stripped');
    assert.ok(!objs.includes('KNA1'), 'inline comments must be stripped');
    assert.ok(!objs.includes('ZCUSTOM_TABLE'), 'customer Z* objects must be excluded');
  });

  it('parses CSV/TXT object lists cleanly and deduplicates entries', () => {
    const objs = parseObjectList('OBJECT_NAME\nmara, BSEG; "I_PRODUCT"\nMARA\nZ_LOCAL_OBJ');
    assert.deepEqual(objs, ['MARA', 'BSEG', 'I_PRODUCT']);
  });

  it('scans the example ABAP class directory', () => {
    const res = scanWorkspace({ targetPath: path.join(repoRoot, 'examples') });
    assert.equal(res.scannedFiles.length, 1);
    assert.ok(res.objects.includes('MARA'));
    assert.ok(res.objects.includes('BAPI_BILLINGDOC_GETDETAIL'));
    assert.ok(res.objects.includes('I_PRODUCTTP_2'));
  });

  it('renders a GitHub Job Summary table with clickable Clean Core and migration links', () => {
    const md = buildSummaryMarkdown(
      {
        snapshot: { seq: 4, contentSha256: 'eb3f056109480587b5ae770c49a3329b' },
        summary: {
          totalChecked: 2,
          releasedCount: 1,
          successorAvailableCount: 1,
          notReleasedCount: 0,
          unknownCount: 0,
          cleanCorePercent: 50,
        },
        lockedCount: 0,
        items: [
          {
            objectKey: 'MARA',
            sapObjectType: 'TABL',
            slug: 'mara',
            verdict: 'SUCCESSOR_AVAILABLE',
            successors: [{ objectKey: 'I_PRODUCT', slug: 'i-product' }],
          },
          {
            objectKey: 'I_PRODUCTTP_2',
            sapObjectType: 'BDEF',
            slug: 'i-producttp-2',
            verdict: 'RELEASED',
            successors: [],
          },
        ],
      },
      ['MARA', 'I_PRODUCTTP_2'],
      'https://erppreflight.com'
    );
    assert.ok(md.includes('**50%**'));
    assert.ok(md.includes('https://erppreflight.com/en/sap/clean-core/mara'));
    assert.ok(md.includes('https://erppreflight.com/en/sap/cloud/migration/mara'));
    assert.ok(md.includes('?bulk=MARA%2CI_PRODUCTTP_2#bulk-check'));
  });

  it('detects dynamic ABAP calls and dynamic SQL table targets with exact lines while ignoring static calls, comments, and literals', () => {
    const abap = [
      '* CALL FUNCTION lv_commented_out.',
      'CLASS zcl_dyn IMPLEMENTATION.',
      '  METHOD run.',
      '    " SELECT * FROM (lv_inline_comment).',
      "    DATA(lv_msg) = 'CALL FUNCTION lv_in_string FROM (lv_str_tab)'.",
      '    DATA(lv_tpl) = |CALL FUNCTION lv_in_tpl|.',
      "    CALL FUNCTION 'BAPI_USER_GET_DETAIL'.",
      '    SELECT matnr FROM mara INTO TABLE @DATA(lt_m).',
      '    SELECT * FROM ( SELECT matnr FROM mara ) INTO TABLE @DATA(lt_sub).',
      '    CALL FUNCTION lv_name.',
      '    CALL FUNCTION ls_cfg-fm_name.',
      '    CALL FUNCTION |BAPI_{ lv_suffix }|.',
      '    SELECT * FROM (lv_tab) INTO TABLE @<lt_data>.',
      '    SELECT a~k FROM mara AS a INNER JOIN (lv_join_tab) AS b ON a~k = b~k.',
      '    DELETE FROM (lv_del_tab) WHERE id = @lv_id.',
      '    UPDATE (lv_upd_tab) SET flag = @abap_true.',
      '    INSERT INTO (lv_ins_tab) VALUES @ls_row.',
      '    CALL METHOD (lv_cls)=>(lv_meth).',
      '    lo_obj->(lv_dyn_m)( ).',
      '    CREATE OBJECT lo_ref TYPE (lv_type).',
      '    SUBMIT (lv_prog).',
      '    PERFORM do_it IN PROGRAM (lv_rep).',
      '    lo_obj->static_method( iv_x = 1 ).',
      '  ENDMETHOD.',
      'ENDCLASS.',
    ].join('\n');

    const dyn = extractDynamicCallsFromAbap(abap, 'src/zcl_dyn.clas.abap');
    const summary = dyn.map((d) => `${d.line}:${d.kind}:${d.target}`);
    assert.deepEqual(summary, [
      '10:CALL_FUNCTION:lv_name',
      '11:CALL_FUNCTION:ls_cfg-fm_name',
      '12:CALL_FUNCTION:<string-template>',
      '13:DYNAMIC_SQL:lv_tab',
      '14:DYNAMIC_SQL:lv_join_tab',
      '15:DYNAMIC_SQL:lv_del_tab',
      '16:DYNAMIC_SQL:lv_upd_tab',
      '17:DYNAMIC_SQL:lv_ins_tab',
      '18:CALL_METHOD:lv_cls=>lv_meth',
      '19:CALL_METHOD:lv_dyn_m',
      '20:CREATE_OBJECT:lv_type',
      '21:SUBMIT_PERFORM:lv_prog',
      '22:SUBMIT_PERFORM:lv_rep',
    ]);
    assert.ok(dyn.every((d) => d.rule === 'CLEAN_CORE_DYNAMIC_CALL_UNVERIFIABLE'));

    const md = buildSummaryMarkdown(
      {
        summary: { totalChecked: 0, releasedCount: 0, successorAvailableCount: 0, notReleasedCount: 0, unknownCount: 0, cleanCorePercent: 100 },
        lockedCount: 0,
        items: [],
      },
      [],
      'https://erppreflight.com',
      dyn
    );
    assert.ok(md.includes('Unverifiable Dynamic Calls / SQL | 13'));
    assert.ok(md.includes('src/zcl_dyn.clas.abap:10'));
    assert.ok(md.includes('\\|BAPI_{ lv_suffix }\\|'));
  });
});
