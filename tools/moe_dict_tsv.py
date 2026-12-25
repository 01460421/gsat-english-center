#!/usr/bin/env python3
"""把教育部辭典的下載檔（.xlsx）轉成 TSV，給 validate_chinese_library.mjs --moe 核對注音、給寫手離線查。

用法：python3 -I tools/moe_dict_tsv.py 辭典.xlsx 輸出.tsv
下載：https://language.moe.gov.tw/001/Upload/Files/site_content/M0001/respub/index.html
辭典採創用 CC「姓名標示－禁止改作 3.0 臺灣」：只在本機核對，TSV 不進版控，釋義也不可改寫後放上站。
"""
import sys

import openpyxl


def cell(value) -> str:
    return str(value or "").replace("_x000D_", "").replace("\r", "").replace("\n", "⏎").replace("\t", " ")


def main() -> int:
    if len(sys.argv) != 3:
        print(__doc__)
        return 2
    sheet = openpyxl.load_workbook(sys.argv[1], read_only=True).worksheets[0]
    count = -1
    with open(sys.argv[2], "w", encoding="utf-8") as out:
        for row in sheet.iter_rows(values_only=True):
            out.write("\t".join(cell(v) for v in row) + "\n")
            count += 1
    print(f"{count} 筆")
    return 0


if __name__ == "__main__":
    sys.exit(main())
