import { strToU8, zipSync } from "fflate";

import { siteConfig } from "@/lib/config/site";

type WorkbookValue = string | number | boolean | Date;

export interface RegistrationWorkbookSheet {
  name: string;
  widths: number[];
  rows: WorkbookValue[][];
  summary?: boolean;
}

const xmlHeader = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const spreadsheetNamespace = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const relationshipNamespace = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const packageRelationshipNamespace = "http://schemas.openxmlformats.org/package/2006/relationships";

function xml(value: string) {
  return value.toWellFormed().replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

function columnName(index: number) {
  let result = "";
  for (let value = index + 1; value > 0; value = Math.floor((value - 1) / 26)) {
    result = String.fromCharCode(65 + (value - 1) % 26) + result;
  }
  return result;
}

function cellStyle(summary: boolean, row: number, column: number, value: WorkbookValue) {
  if (row === 0) return summary ? (column === 0 ? 6 : 7) : 1;
  const even = (row + 1) % 2 === 0;
  if (summary) {
    if (column === 0) return even ? 9 : 8;
    if (row === 11 && column === 1) return 14;
    if (value instanceof Date) return even ? 13 : 12;
    return even ? 11 : 10;
  }
  if (value instanceof Date) return even ? 5 : 4;
  return even ? 3 : 2;
}

function stylesXml() {
  const font = (color: string, size = 11, bold = false, underline = false) =>
    `<font><sz val="${size}"/><color rgb="FF${color}"/><name val="Calibri"/>${bold ? "<b/>" : ""}${underline ? "<u/>" : ""}</font>`;
  const fill = (color: string) => `<fill><patternFill patternType="solid"><fgColor rgb="FF${color}"/><bgColor indexed="64"/></patternFill></fill>`;
  const xf = (fontId: number, fillId: number, borderId: number, date = false) =>
    `<xf numFmtId="${date ? 164 : 0}" fontId="${fontId}" fillId="${fillId}" borderId="${borderId}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"${date ? ' applyNumberFormat="1"' : ""}><alignment vertical="center" horizontal="left" wrapText="1"/></xf>`;
  return xmlHeader + `<styleSheet xmlns="${spreadsheetNamespace}">`
    + '<numFmts count="1"><numFmt numFmtId="164" formatCode="mmm d, yyyy h:mm AM/PM"/></numFmts>'
    + '<fonts count="6">' + font("000000") + font("FFFFFF", 11, true)
    + font("FFFFFF", 13, true) + font("D9A21B", 13, true)
    + font("0B4A24", 11, true) + font("0B4A24", 11, false, true) + '</fonts>'
    + '<fills count="6"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'
    + fill("0B4A24") + fill("EDF3EB") + fill("06381C") + fill("F7F5EF") + '</fills>'
    + '<borders count="3"><border/><border><bottom style="hair"><color rgb="FFD5DDD4"/></bottom></border>'
    + '<border><bottom style="medium"><color rgb="FFD9A21B"/></bottom></border></borders>'
    + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
    + '<cellXfs count="15">' + xf(0, 0, 0) + xf(1, 2, 2) + xf(0, 0, 1) + xf(0, 3, 1)
    + xf(0, 0, 1, true) + xf(0, 3, 1, true) + xf(2, 4, 1) + xf(3, 4, 1)
    + xf(4, 0, 1) + xf(4, 5, 1) + xf(0, 0, 1) + xf(0, 5, 1)
    + xf(0, 0, 1, true) + xf(0, 5, 1, true) + xf(5, 5, 1) + '</cellXfs>'
    + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
}

/**
 * The report's small, fixed OOXML surface needs no spreadsheet reader or filesystem
 * archiver. User strings are always shared-string cells, never formulas or XML.
 */
export async function writeRegistrationWorkbook(sheets: RegistrationWorkbookSheet[], eventTitle: string) {
  const files: Record<string, Uint8Array> = {};
  const strings: string[] = [];
  const stringIds = new Map<string, number>();
  let stringCount = 0;
  const sharedString = (value: string) => {
    stringCount += 1;
    let id = stringIds.get(value);
    if (id === undefined) {
      id = strings.length;
      strings.push(value);
      stringIds.set(value, id);
    }
    return id;
  };
  const relationships: string[] = [];
  const workbookSheets: string[] = [];
  const sheetContentTypes: string[] = [];

  sheets.forEach((sheet, sheetIndex) => {
    const id = sheetIndex + 1;
    const summary = sheet.summary === true;
    const lastColumn = columnName(sheet.widths.length - 1);
    const lastRow = Math.max(1, sheet.rows.length);
    const cell = (value: WorkbookValue, row: number, column: number) => {
      const address = columnName(column) + (row + 1);
      const style = cellStyle(summary, row, column, value);
      let contents: string;
      let type = "";
      if (value instanceof Date) {
        if (!Number.isFinite(value.getTime())) throw new Error("Cannot export an invalid registration date.");
        let serial = value.getTime() / 86400000 + 25569;
        if (serial < 61) serial -= 1;
        contents = String(serial);
      } else if (typeof value === "number") {
        if (!Number.isFinite(value)) throw new Error("Cannot export a non-finite registration number.");
        contents = String(value);
      } else if (typeof value === "boolean") {
        type = ' t="b"';
        contents = value ? "1" : "0";
      } else {
        type = ' t="s"';
        contents = String(sharedString(value));
      }
      return `<c r="${address}" s="${style}"${type}><v>${contents}</v></c>`;
    };
    const rows = sheet.rows.map((values, row) =>
      `<row r="${row + 1}" ht="${row === 0 ? (summary ? 34 : 30) : (summary ? 25 : 24)}" customHeight="1">${values.map((value, column) => cell(value, row, column)).join("")}</row>`,
    ).join("");
    const columns = sheet.widths.map((width, column) =>
      `<col min="${column + 1}" max="${column + 1}" width="${width}" customWidth="1"/>`,
    ).join("");
    const footer = summary
      ? `&LProvided free of charge by ${siteConfig.ministryName}&RPage &P of &N`
      : `&L${siteConfig.launchName} - provided free by ${siteConfig.ministryName}&RPage &P of &N`;
    files[`xl/worksheets/sheet${id}.xml`] = strToU8(xmlHeader
      + `<worksheet xmlns="${spreadsheetNamespace}" xmlns:r="${relationshipNamespace}">`
      + `<sheetPr><tabColor rgb="FF${summary ? "D9A21B" : "0B4A24"}"/><pageSetUpPr fitToPage="1"/></sheetPr>`
      + `<dimension ref="A1:${lastColumn}${lastRow}"/>`
      + '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews>'
      + '<sheetFormatPr defaultRowHeight="22"/>' + `<cols>${columns}</cols><sheetData>${rows}</sheetData>`
      + (summary ? '<hyperlinks><hyperlink ref="B12" r:id="rId-support" tooltip="Support El Roi Digital Ministries"/></hyperlinks>'
        : `<autoFilter ref="A1:${lastColumn}${lastRow}"/>`)
      + '<pageMargins left="0.25" right="0.25" top="0.5" bottom="0.6" header="0.2" footer="0.2"/>'
      + `<pageSetup orientation="${summary ? "portrait" : "landscape"}" fitToWidth="1" fitToHeight="${summary ? 1 : 0}"/>`
      + `<headerFooter><oddFooter>${xml(footer)}</oddFooter><evenFooter>${xml(footer)}</evenFooter></headerFooter></worksheet>`);
    if (summary) {
      files[`xl/worksheets/_rels/sheet${id}.xml.rels`] = strToU8(xmlHeader
        + `<Relationships xmlns="${packageRelationshipNamespace}"><Relationship Id="rId-support" Type="${relationshipNamespace}/hyperlink" Target="${xml(siteConfig.ministryDonationUrl)}" TargetMode="External"/></Relationships>`);
    }
    workbookSheets.push(`<sheet name="${xml(sheet.name)}" sheetId="${id}" r:id="rId-sheet-${id}"/>`);
    relationships.push(`<Relationship Id="rId-sheet-${id}" Type="${relationshipNamespace}/worksheet" Target="worksheets/sheet${id}.xml"/>`);
    sheetContentTypes.push(`<Override PartName="/xl/worksheets/sheet${id}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`);
  });
  files["xl/workbook.xml"] = strToU8(xmlHeader
    + `<workbook xmlns="${spreadsheetNamespace}" xmlns:r="${relationshipNamespace}"><workbookPr date1904="0"/><bookViews><workbookView/></bookViews><sheets>${workbookSheets.join("")}</sheets></workbook>`);
  files["xl/_rels/workbook.xml.rels"] = strToU8(xmlHeader
    + `<Relationships xmlns="${packageRelationshipNamespace}">${relationships.join("")}`
    + `<Relationship Id="rId-styles" Type="${relationshipNamespace}/styles" Target="styles.xml"/>`
    + `<Relationship Id="rId-strings" Type="${relationshipNamespace}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`);
  // Escape literal OOXML escape sequences before encoding actual XML text.
  files["xl/sharedStrings.xml"] = strToU8(xmlHeader
    + `<sst xmlns="${spreadsheetNamespace}" count="${stringCount}" uniqueCount="${strings.length}">`
    + strings.map((value) => `<si><t xml:space="preserve">${xml(value.replace(/_x[0-9a-f]{4}_/gi, (match) => "_x005F_" + match.slice(1)))}</t></si>`).join("") + '</sst>');
  files["xl/styles.xml"] = strToU8(stylesXml());
  const created = new Date().toISOString();
  files["docProps/core.xml"] = strToU8(xmlHeader
    + '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">'
    + `<dc:creator>${xml(siteConfig.launchName + " / " + siteConfig.ministryName)}</dc:creator>`
    + `<dc:title>${xml(eventTitle + " registration workbook")}</dc:title><dc:subject>${xml("Registration report for " + eventTitle)}</dc:subject>`
    + `<dc:description>${xml(siteConfig.launchName + " is provided free of charge by " + siteConfig.ministryName + ".")}</dc:description>`
    + `<dcterms:created xsi:type="dcterms:W3CDTF">${created}</dcterms:created></cp:coreProperties>`);
  files["docProps/app.xml"] = strToU8(xmlHeader
    + '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">'
    + `<Application>${xml(siteConfig.launchName)}</Application><Company>${xml(siteConfig.ministryName)}</Company></Properties>`);
  files["_rels/.rels"] = strToU8(xmlHeader + `<Relationships xmlns="${packageRelationshipNamespace}">`
    + `<Relationship Id="rId-workbook" Type="${relationshipNamespace}/officeDocument" Target="xl/workbook.xml"/>`
    + '<Relationship Id="rId-core" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>'
    + `<Relationship Id="rId-app" Type="${relationshipNamespace}/extended-properties" Target="docProps/app.xml"/></Relationships>`);
  files["[Content_Types].xml"] = strToU8(xmlHeader + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
    + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
    + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
    + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
    + '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>'
    + '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>'
    + '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>'
    + sheetContentTypes.join("") + '</Types>');
  return Buffer.from(zipSync(files, { level: 6 }));
}
