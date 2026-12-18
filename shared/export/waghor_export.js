/* ============================================================================
 * Waghor Unified Export Engine (Zero-Dependency Pure JS)
 * Shared across Waghor AquaLog & Waghor AquaBreed
 * - Genuine OpenXML .docx (PKZIP + CRC32 + WordprocessingML, TH SarabunPSK,
 *   thaiDistribute, Portrait/Landscape multi-section, embedded JPEG/PNG images)
 * - Multi-Sheet SpreadsheetML .xls (A4 Portrait/Landscape ready-to-print)
 * - CSV (UTF-8 BOM + Excel Formula Injection Guard)
 * - TSV Copy Table & Plain Text Copy
 * - A4 Orientation Print Helper
 * - LINE Share Summary Helper
 * ============================================================================ */
(function (global) {
  'use strict';

  /* ==================== 1. PKZIP & CRC32 ENGINE ==================== */
  const CRC_TABLE = new Uint32Array(256).map((_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    return c >>> 0;
  });

  function crc32(buf) {
    let c = -1;
    for (let i = 0; i < buf.length; i++) {
      c = (c >>> 8) ^ CRC_TABLE[(c ^ buf[i]) & 0xFF];
    }
    return (c ^ -1) >>> 0;
  }

  function buildZipBlob(files, mime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
    const enc = new TextEncoder();
    const locals = [];
    const centrals = [];
    let offset = 0;

    files.forEach(({ name, content }) => {
      const nameBytes = enc.encode(name);
      const dataBytes = (content instanceof Uint8Array) ? content : enc.encode(String(content ?? ''));
      const crc = crc32(dataBytes);

      const lh = new Uint8Array(30 + nameBytes.length);
      const lhv = new DataView(lh.buffer);
      lhv.setUint32(0, 0x04034b50, true);
      lhv.setUint16(4, 20, true);
      lhv.setUint16(8, 0, true);
      lhv.setUint32(14, crc, true);
      lhv.setUint32(18, dataBytes.length, true);
      lhv.setUint32(22, dataBytes.length, true);
      lhv.setUint16(26, nameBytes.length, true);
      lh.set(nameBytes, 30);
      locals.push(lh, dataBytes);

      const ch = new Uint8Array(46 + nameBytes.length);
      const chv = new DataView(ch.buffer);
      chv.setUint32(0, 0x02014b50, true);
      chv.setUint16(4, 20, true);
      chv.setUint16(6, 20, true);
      chv.setUint32(16, crc, true);
      chv.setUint32(20, dataBytes.length, true);
      chv.setUint32(24, dataBytes.length, true);
      chv.setUint16(28, nameBytes.length, true);
      chv.setUint32(42, offset, true);
      ch.set(nameBytes, 46);
      centrals.push(ch);

      offset += lh.length + dataBytes.length;
    });

    const centralSize = centrals.reduce((s, b) => s + b.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);

    return new Blob([...locals, ...centrals, eocd], { type: mime });
  }

  /* ==================== 2. XML & DOWNLOAD HELPERS ==================== */
  function xmlEscape(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function downloadBlob(filename, blob) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      if (a.parentNode) a.parentNode.removeChild(a);
    }, 1500);
  }

  function downloadText(filename, content, mime = 'text/plain;charset=utf-8') {
    const blob = new Blob([content], { type: mime });
    downloadBlob(filename, blob);
  }

  function base64ToUint8Array(dataUrlOrB64) {
    const b64 = String(dataUrlOrB64 || '').includes(',') ? String(dataUrlOrB64).split(',')[1] : String(dataUrlOrB64 || '');
    const bin = atob(b64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return arr;
  }

  /* ==================== 3. GENUINE OPENXML .DOCX BUILDER ==================== */
  const SCI_NAMES_RE = /(\b(?:Tetraselmis|Artemia|Nannochloropsis|Chaetoceros|Chlorella|Isochrysis|Brachionus|Amphiprion|Sepia|Chiloscyllium)\b)/g;

  function docxHelpers() {
    const xe = xmlEscape;

    const p = (text, opts = {}) => {
      const jc = opts.align ? `<w:jc w:val="${opts.align}"/>` : '<w:jc w:val="thaiDistribute"/>';
      const ind = opts.indent ? `<w:ind w:firstLine="${opts.indent}"/>` : '';
      const sz = opts.size || 32; // 16pt = 32 half-points
      const b = opts.bold ? '<w:b/><w:bCs/>' : '';
      const before = opts.before != null ? ` w:before="${opts.before}"` : '';
      const after = opts.after != null ? opts.after : 80;
      const line = opts.line || 276;
      const parts = String(text ?? '').split(SCI_NAMES_RE);
      const runs = parts.filter(Boolean).map((seg) => {
        const isSci = SCI_NAMES_RE.test(seg);
        SCI_NAMES_RE.lastIndex = 0;
        const it = isSci ? '<w:i/><w:iCs/>' : '';
        return `<w:r><w:rPr><w:rFonts w:ascii="TH SarabunPSK" w:hAnsi="TH SarabunPSK" w:cs="TH SarabunPSK"/>${b}${it}<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/></w:rPr><w:t xml:space="preserve">${xe(seg)}</w:t></w:r>`;
      }).join('');
      const fallbackRun = `<w:r><w:rPr><w:rFonts w:ascii="TH SarabunPSK" w:hAnsi="TH SarabunPSK" w:cs="TH SarabunPSK"/>${b}<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/></w:rPr><w:t xml:space="preserve"></w:t></w:r>`;
      return `<w:p><w:pPr>${jc}${ind}<w:spacing${before} w:after="${after}" w:line="${line}" w:lineRule="auto"/></w:pPr>${runs || fallbackRun}</w:p>`;
    };

    const cell = (text, optsOrBold = false, align = 'center', sz = 24) => {
      let opts = {};
      if (typeof optsOrBold === 'object' && optsOrBold !== null) {
        opts = optsOrBold;
      } else {
        opts = { bold: Boolean(optsOrBold), align, size: sz };
      }
      const spanXml = opts.colSpan && opts.colSpan > 1 ? `<w:gridSpan w:val="${opts.colSpan}"/>` : '';
      const vMergeXml = opts.vMerge === 'restart'
        ? '<w:vMerge w:val="restart"/>'
        : (opts.vMerge === 'continue' ? '<w:vMerge/>' : '');
      const shdXml = opts.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${opts.fill}"/>` : '';
      const wXml = opts.width ? `<w:tcW w:w="${opts.width}" w:type="dxa"/>` : '';
      const vAlignXml = `<w:vAlign w:val="${opts.vAlign || 'center'}"/>`;
      const lines = String(text ?? '').split('\n');
      const paras = lines.map((ln) => p(ln, {
        bold: Boolean(opts.bold),
        align: opts.align || 'center',
        size: opts.size || 24,
        after: 20,
        line: 240
      })).join('');
      return `<w:tc><w:tcPr>${wXml}${spanXml}${vMergeXml}${shdXml}${vAlignXml}<w:tcBorders><w:top w:val="single" w:sz="4" w:color="000000"/><w:left w:val="single" w:sz="4" w:color="000000"/><w:bottom w:val="single" w:sz="4" w:color="000000"/><w:right w:val="single" w:sz="4" w:color="000000"/></w:tcBorders><w:tcMar><w:top w:w="40" w:type="dxa"/><w:bottom w:w="40" w:type="dxa"/><w:left w:w="60" w:type="dxa"/><w:right w:w="60" w:type="dxa"/></w:tcMar></w:tcPr>${paras}</w:tc>`;
    };

    const row = (cells, isHeader = false) =>
      `<w:tr>${isHeader ? '<w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>' : '<w:trPr><w:cantSplit/></w:trPr>'}${cells.join('')}</w:tr>`;

    const table = (rowsXml, widthDxa = 9600) =>
      `<w:tbl><w:tblPr><w:tblW w:w="${widthDxa}" w:type="dxa"/><w:jc w:val="center"/><w:tblLayout w:type="autofit"/></w:tblPr>${rowsXml.join('')}</w:tbl>`;

    const sectPr = (orientation = 'portrait') => {
      if (orientation === 'landscape') {
        return '<w:sectPr><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720"/></w:sectPr>';
      }
      return '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1417"/></w:sectPr>';
    };

    const sectionBreak = (orientation = 'portrait') =>
      `<w:p><w:pPr>${sectPr(orientation)}</w:pPr></w:p>`;

    const imgP = (rId, docId, ph = {}) => {
      const maxW = (ph.maxWidthCm || 12) * 360000;
      const maxH = (ph.maxHeightCm || 8) * 360000;
      const ratio = (ph.width && ph.height) ? (ph.height / ph.width) : 0.75;
      let cx = maxW;
      let cy = Math.round(cx * ratio);
      if (cy > maxH) {
        cy = maxH;
        cx = Math.round(cy / ratio);
      }
      const align = ph.align || 'center';
      return `<w:p><w:pPr><w:jc w:val="${align}"/><w:spacing w:after="60"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${docId}" name="Photo${docId}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${docId}" name="photo${docId}.jpg"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
    };

    return { xe, p, cell, row, table, sectPr, sectionBreak, imgP };
  }

  /**
   * Build and optionally download a genuine OpenXML .docx supporting multiple
   * Portrait/Landscape sections and embedded JPEG/PNG images.
   * @param {Object} opts
   * @param {Array<{bodyXml: string, orientation?: 'portrait'|'landscape'}>} opts.sections
   * @param {Array<{rId: string, ext: 'jpg'|'png', data: Uint8Array|string}>} [opts.images]
   * @param {string} [opts.filename]
   * @returns {Blob}
   */
  function buildDocx(opts = {}) {
    const h = docxHelpers();
    const sections = Array.isArray(opts.sections) && opts.sections.length
      ? opts.sections
      : [{ bodyXml: opts.bodyXml || '', orientation: opts.orientation || 'portrait' }];
    const images = Array.isArray(opts.images) ? opts.images : [];

    let fullBody = '';
    sections.forEach((sec, idx) => {
      fullBody += sec.bodyXml || '';
      if (idx < sections.length - 1) {
        fullBody += h.sectionBreak(sec.orientation || 'portrait');
      } else {
        fullBody += h.sectPr(sec.orientation || 'portrait');
      }
    });

    const nsExtra = images.length > 0
      ? ' xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"'
      : '';

    const docXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"${nsExtra}>
  <w:body>
    ${fullBody}
  </w:body>
</w:document>`;

    const hasJpg = images.some((im) => (im.ext || 'jpg').toLowerCase() === 'jpg' || (im.ext || '').toLowerCase() === 'jpeg');
    const hasPng = images.some((im) => (im.ext || '').toLowerCase() === 'png');

    const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${hasJpg ? '<Default Extension="jpg" ContentType="image/jpeg"/>' : ''}${hasPng ? '<Default Extension="png" ContentType="image/png"/>' : ''}<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`;
    const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`;

    const zipFiles = [
      { name: '[Content_Types].xml', content: contentTypes },
      { name: '_rels/.rels', content: rootRels },
      { name: 'word/document.xml', content: docXml }
    ];

    if (images.length > 0) {
      const imgRels = images.map((im, i) => {
        const ext = (im.ext || 'jpg').toLowerCase() === 'png' ? 'png' : 'jpg';
        const target = `media/img${i + 1}.${ext}`;
        const bytes = (im.data instanceof Uint8Array) ? im.data : base64ToUint8Array(im.data);
        zipFiles.push({ name: `word/${target}`, content: bytes });
        return `<Relationship Id="${im.rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${target}"/>`;
      }).join('');
      zipFiles.push({
        name: 'word/_rels/document.xml.rels',
        content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${imgRels}</Relationships>`
      });
    }

    const blob = buildZipBlob(zipFiles);
    if (opts.filename) {
      downloadBlob(opts.filename, blob);
    }
    return blob;
  }

  /* ==================== 4. SPREADSHEETML .XLS BUILDER ==================== */
  function xmlCell(value, styleId = 'Default', type = 'String', extraAttrs = '') {
    const attr = extraAttrs ? ' ' + extraAttrs.trim() : '';
    const v = type === 'Number' ? (Number(value) || 0) : xmlEscape(value);
    return `<Cell ss:StyleID="${styleId}"${attr}><Data ss:Type="${type}">${v}</Data></Cell>`;
  }

  function xmlEmptyCell(styleId = 'CellCenter', extraAttrs = '') {
    const attr = extraAttrs ? ' ' + extraAttrs.trim() : '';
    return `<Cell ss:StyleID="${styleId}"${attr}/>`;
  }

  function buildSpreadsheetMlWorkbook(worksheetsXml) {
    return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:o="urn:schemas-microsoft-com:office:office"
  xmlns:x="urn:schemas-microsoft-com:office:excel"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:html="http://www.w3.org/TR/REC-html40">
  <Styles>
    <Style ss:ID="Default" ss:Name="Normal"><Font ss:FontName="TH SarabunPSK" ss:Size="14"/><Alignment ss:Vertical="Center"/></Style>
    <Style ss:ID="Title"><Font ss:FontName="TH SarabunPSK" ss:Size="18" ss:Bold="1"/><Alignment ss:Horizontal="Center" ss:Vertical="Center"/></Style>
    <Style ss:ID="Header"><Font ss:FontName="TH SarabunPSK" ss:Size="14" ss:Bold="1"/><Alignment ss:Horizontal="Center" ss:Vertical="Center" ss:WrapText="1"/><Interior ss:Color="#E2E8F0" ss:Pattern="Solid"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1"/><Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1"/><Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1"/><Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1"/></Borders></Style>
    <Style ss:ID="CellLeft"><Font ss:FontName="TH SarabunPSK" ss:Size="14"/><Alignment ss:Horizontal="Left" ss:Vertical="Center" ss:WrapText="1"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1"/><Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1"/><Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1"/><Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1"/></Borders></Style>
    <Style ss:ID="CellCenter"><Font ss:FontName="TH SarabunPSK" ss:Size="14"/><Alignment ss:Horizontal="Center" ss:Vertical="Center" ss:WrapText="1"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1"/><Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1"/><Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1"/><Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1"/></Borders></Style>
    <Style ss:ID="CellNum"><Font ss:FontName="TH SarabunPSK" ss:Size="14"/><Alignment ss:Horizontal="Right" ss:Vertical="Center"/><NumberFormat ss:Format="#,##0"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1"/><Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1"/><Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1"/><Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1"/></Borders></Style>
    <Style ss:ID="CellMoney"><Font ss:FontName="TH SarabunPSK" ss:Size="14"/><Alignment ss:Horizontal="Right" ss:Vertical="Center"/><NumberFormat ss:Format="#,##0.00"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1"/><Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1"/><Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1"/><Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1"/></Borders></Style>
    <Style ss:ID="TotalCenter"><Font ss:FontName="TH SarabunPSK" ss:Size="14" ss:Bold="1"/><Alignment ss:Horizontal="Center" ss:Vertical="Center"/><Interior ss:Color="#F1F5F9" ss:Pattern="Solid"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1"/><Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1"/><Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1"/><Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1"/></Borders></Style>
    <Style ss:ID="TotalNum"><Font ss:FontName="TH SarabunPSK" ss:Size="14" ss:Bold="1"/><Alignment ss:Horizontal="Right" ss:Vertical="Center"/><NumberFormat ss:Format="#,##0"/><Interior ss:Color="#F1F5F9" ss:Pattern="Solid"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1"/><Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1"/><Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1"/><Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1"/></Borders></Style>
    <Style ss:ID="TotalMoney"><Font ss:FontName="TH SarabunPSK" ss:Size="14" ss:Bold="1"/><Alignment ss:Horizontal="Right" ss:Vertical="Center"/><NumberFormat ss:Format="#,##0.00"/><Interior ss:Color="#F1F5F9" ss:Pattern="Solid"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1"/><Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1"/><Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1"/><Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1"/></Borders></Style>
    <Style ss:ID="PlainBold"><Font ss:FontName="TH SarabunPSK" ss:Size="14" ss:Bold="1"/><Alignment ss:Horizontal="Left" ss:Vertical="Center"/></Style>
  </Styles>
${worksheetsXml}
</Workbook>`;
  }

  function buildSimpleWorksheet(opts = {}) {
    const name = xmlEscape(String(opts.name || 'Sheet1').slice(0, 31));
    const headers = Array.isArray(opts.headers) ? opts.headers : [];
    const rows = Array.isArray(opts.rows) ? opts.rows : [];
    const colCount = Math.max(headers.length, 1);
    const widths = Array.isArray(opts.colWidths) ? opts.colWidths : headers.map(() => 85);
    const orientation = String(opts.orientation || '').toLowerCase() === 'landscape' ? 'Landscape' : 'Portrait';

    const colsXml = widths.map((w) => `      <Column ss:AutoFitWidth="0" ss:Width="${w}"/>`).join('\n');
    const titleXml = opts.title
      ? `      <Row ss:Height="26">${xmlCell(opts.title, 'Title', 'String', `ss:MergeAcross="${colCount - 1}"`)}</Row>\n`
      : '';
    const headerXml = headers.length
      ? `      <Row ss:Height="24">${headers.map((h) => xmlCell(h, 'Header', 'String')).join('')}</Row>\n`
      : '';
    const rowsXml = rows.length
      ? rows.map((r) => {
          const isTotal = r && r.__total === true;
          const vals = Array.isArray(r) ? r : (r.cells || []);
          return `      <Row ss:Height="20">${vals.map((v) => {
            if (v && typeof v === 'object' && 'v' in v) {
              const style = v.style || (isTotal ? 'TotalCenter' : 'CellCenter');
              const type = v.type || (typeof v.v === 'number' ? 'Number' : 'String');
              return xmlCell(v.v, style, type);
            }
            if (typeof v === 'number' && Number.isFinite(v)) {
              return xmlCell(v, isTotal ? 'TotalNum' : 'CellNum', 'Number');
            }
            return xmlCell(v ?? '', isTotal ? 'TotalCenter' : 'CellLeft', 'String');
          }).join('')}</Row>`;
        }).join('\n')
      : `      <Row ss:Height="24">${xmlCell('ไม่มีรายการในเดือนที่เลือก', 'CellCenter', 'String', `ss:MergeAcross="${colCount - 1}"`)}</Row>`;

    const footerXml = Array.isArray(opts.footerLines) && opts.footerLines.length
      ? '\n      <Row ss:Height="8"/>\n' + opts.footerLines.map((ln) => `      <Row ss:Height="20">${xmlCell(ln, 'PlainBold', 'String', `ss:MergeAcross="${colCount - 1}"`)}</Row>`).join('\n')
      : '';

    return `  <Worksheet ss:Name="${name}">
    <Table>
${colsXml}
${titleXml}${headerXml}${rowsXml}${footerXml}
    </Table>
    <WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel">
      <PageSetup>
        <Layout x:Orientation="${orientation}"/>
        <PageMargins x:Bottom="0.4" x:Left="0.4" x:Right="0.4" x:Top="0.4"/>
      </PageSetup>
      <FitToPage/>
      <Print>
        <ValidPrinterInfo/>
        <PaperSizeIndex>9</PaperSizeIndex>
        <FitWidth>1</FitWidth>
        <FitHeight>0</FitHeight>
      </Print>
    </WorksheetOptions>
  </Worksheet>`;
  }

  /* ==================== 5. CSV / TSV / LINE SHARE ==================== */
  function csvSafeCell(value) {
    let s = String(value ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }

  function exportCsv(filename, headers, rows) {
    const lines = [];
    if (Array.isArray(headers) && headers.length) {
      lines.push(headers.map(csvSafeCell).join(','));
    }
    (rows || []).forEach((r) => {
      lines.push((r || []).map(csvSafeCell).join(','));
    });
    downloadText(filename, '\uFEFF' + lines.join('\r\n'), 'text/csv;charset=utf-8');
  }

  async function copyTableTsv(headers, rows) {
    const lines = [];
    if (Array.isArray(headers) && headers.length) {
      lines.push(headers.map((v) => String(v ?? '').replace(/\t|\r?\n/g, ' ')).join('\t'));
    }
    (rows || []).forEach((r) => {
      lines.push((r || []).map((v) => String(v ?? '').replace(/\t|\r?\n/g, ' ')).join('\t'));
    });
    const tsv = lines.join('\n');
    return copyPlainText(tsv);
  }

  async function copyPlainText(text) {
    const str = String(text ?? '');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(str);
        return true;
      } catch (e) {
        console.warn('Clipboard API fallback:', e);
      }
    }
    const ta = document.createElement('textarea');
    ta.value = str;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }

  function shareToLine(summaryText) {
    const text = String(summaryText || '').trim();
    if (!text) return false;
    copyPlainText(text).catch(() => {});
    const url = 'https://line.me/R/msg/text/?' + encodeURIComponent(text);
    const win = window.open(url, '_blank', 'noopener,noreferrer');
    if (!win) {
      window.location.href = url;
    }
    return true;
  }

  function downloadSpreadsheetMl(filename, sheets) {
    const xmlSheets = (sheets || []).map((s) => (typeof s === 'string' ? s : buildSimpleWorksheet(s)));
    const xml = buildSpreadsheetMlWorkbook(xmlSheets.join('\n'));
    downloadText(filename, xml, 'application/vnd.ms-excel;charset=utf-8');
    return xml;
  }

  async function copyTsv(rows) {
    return copyTableTsv([], rows || []);
  }

  function printWithOrientation(orientation = 'portrait') {
    const isLand = String(orientation || '').toLowerCase() === 'landscape';
    let styleEl = document.getElementById('wsu-print-orientation-style');
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'wsu-print-orientation-style';
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = '@page { size: A4 ' + (isLand ? 'landscape' : 'portrait') + '; margin: 10mm; }';
    window.print();
  }

  global.WaghorExport = {
    crc32,
    buildZipBlob,
    xmlEscape,
    downloadBlob,
    downloadText,
    base64ToUint8Array,
    docxHelpers,
    buildDocx,
    xmlCell,
    xmlEmptyCell,
    buildSpreadsheetMlWorkbook,
    buildSimpleWorksheet,
    csvSafeCell,
    exportCsv,
    copyTableTsv,
    copyPlainText,
    downloadSpreadsheetMl,
    downloadCsv: exportCsv,
    copyTsv,
    shareToLine,
    shareLine: shareToLine,
    printWithOrientation
  };
})(window);