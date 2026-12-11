import { strFromU8, unzipSync } from "fflate";
import { XMLParser, XMLValidator } from "fast-xml-parser";

type CellValue = string | number | boolean | null;
interface XmlCell { r: string; t?: string; v?: string; is?: { t?: string } }
interface XmlRow { r: string; c?: XmlCell[] }

/** Acceptance-test inspection only. This is never an application upload reader. */
export function readTestWorkbook(buffer: Uint8Array) {
  let declaredSize = 0;
  const files = unzipSync(buffer, {
    filter(file) {
      declaredSize += file.originalSize;
      if (declaredSize > 64 * 1024 * 1024) throw new Error("Test workbook is unexpectedly large.");
      return true;
    },
  });
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "",
    parseTagValue: false,
    isArray: (name) => ["sheet", "row", "c", "si"].includes(name),
  });
  const read = (path: string) => {
    if (!files[path]) throw new Error(`Missing workbook part: ${path}`);
    const text = strFromU8(files[path]);
    if (XMLValidator.validate(text) !== true) throw new Error(`Invalid workbook XML: ${path}`);
    return parser.parse(text);
  };
  const strings: string[] = files["xl/sharedStrings.xml"]
    ? read("xl/sharedStrings.xml").sst.si.map((entry: { t?: string | { "#text"?: string } }) =>
      (typeof entry.t === "string" ? entry.t : entry.t?.["#text"] ?? "")
        .replace(/_x005F_(?=x[0-9a-f]{4}_)/gi, "_"),
    ) : [];
  const workbookSheets = read("xl/workbook.xml").workbook.sheets.sheet as { name: string; sheetId: string }[];
  const sheets = workbookSheets.map((sheet) => {
    const worksheet = read(`xl/worksheets/sheet${sheet.sheetId}.xml`).worksheet;
    const rows: CellValue[][] = [];
    for (const row of (worksheet.sheetData.row ?? []) as XmlRow[]) {
      const values: CellValue[] = [];
      for (const cell of row.c ?? []) {
        let column = 0;
        for (const character of cell.r.replace(/[0-9]/g, "")) column = column * 26 + character.charCodeAt(0) - 64;
        values[column - 1] = cell.t === "s" ? strings[Number(cell.v)]
          : cell.t === "b" ? cell.v === "1"
          : cell.t === "inlineStr" ? cell.is?.t ?? ""
          : cell.v === undefined ? null : Number(cell.v);
      }
      rows[Number(row.r) - 1] = values;
    }
    return { name: sheet.name, rows, rowCount: rows.length };
  });
  return { sheets, getSheet: (name: string) => sheets.find((sheet) => sheet.name === name) };
}
