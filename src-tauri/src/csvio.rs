//! CSV 导入导出。表头与 Python/Flet 版逐字一致，保证两套软件数据互通（踩坑复盘 #10）。

use crate::db::{calc_totals, fmt_num, Record};
use csv::{ReaderBuilder, StringRecord, WriterBuilder};
use std::path::Path;

pub const CSV_HEADERS: [&str; 21] = [
    "ID",
    "考试名称",
    "考试日期",
    "备注",
    "语文",
    "语文排名",
    "数学",
    "数学排名",
    "英语",
    "英语排名",
    "物理",
    "物理排名",
    "化学原始分",
    "化学赋后分",
    "化学排名",
    "生物原始分",
    "生物赋后分",
    "生物排名",
    "赋前总分",
    "赋后总分",
    "总成绩排名",
];

fn num_cell(v: Option<f64>) -> String {
    v.map(fmt_num).unwrap_or_default()
}

fn int_cell(v: Option<i64>) -> String {
    v.map(|x| x.to_string()).unwrap_or_default()
}

pub fn export(path: &Path, rows: &[Record]) -> Result<(), String> {
    let mut wtr = WriterBuilder::new().from_writer(Vec::<u8>::new());
    wtr.write_record(CSV_HEADERS)
        .map_err(|e| format!("写入表头失败：{e}"))?;
    for r in rows {
        let cells = [
            r.id.to_string(),
            r.exam_name.clone(),
            r.exam_date.clone(),
            r.remark.clone(),
            num_cell(r.chinese),
            int_cell(r.chinese_rank),
            num_cell(r.math),
            int_cell(r.math_rank),
            num_cell(r.english),
            int_cell(r.english_rank),
            num_cell(r.physics),
            int_cell(r.physics_rank),
            num_cell(r.chem_raw),
            num_cell(r.chem_final),
            int_cell(r.chem_rank),
            num_cell(r.bio_raw),
            num_cell(r.bio_final),
            int_cell(r.bio_rank),
            num_cell(r.total_raw),
            num_cell(r.total_final),
            int_cell(r.total_rank),
        ];
        wtr.write_record(&cells)
            .map_err(|e| format!("写入数据失败：{e}"))?;
    }
    let body = wtr
        .into_inner()
        .map_err(|e| format!("生成 CSV 失败：{e}"))?;
    let mut out = Vec::with_capacity(body.len() + 3);
    out.extend_from_slice(&[0xEF, 0xBB, 0xBF]); // utf-8-sig，Excel 打开不乱码
    out.extend_from_slice(&body);
    std::fs::write(path, out).map_err(|e| format!("保存 CSV 失败：{e}"))
}

pub struct Parsed {
    pub rows: Vec<Record>,
    pub warnings: Vec<String>,
}

fn col_of(headers: &StringRecord, name: &str) -> Option<usize> {
    headers.iter().position(|h| h.trim() == name)
}

fn parse_f64(cells: &StringRecord, idx: Option<usize>, field: &str, errs: &mut Vec<String>, line: usize) -> Option<f64> {
    let idx = idx?;
    let raw = cells.get(idx).unwrap_or("").trim();
    if raw.is_empty() {
        return None;
    }
    match raw.parse::<f64>() {
        Ok(v) if v.is_finite() => Some(v),
        _ => {
            errs.push(format!("第 {line} 行「{field}」不是合法数字：{raw}"));
            None
        }
    }
}

fn parse_i64(cells: &StringRecord, idx: Option<usize>, field: &str, errs: &mut Vec<String>, line: usize) -> Option<i64> {
    let idx = idx?;
    let raw = cells.get(idx).unwrap_or("").trim();
    if raw.is_empty() {
        return None;
    }
    match raw.parse::<i64>() {
        Ok(v) if v >= 0 => Some(v),
        _ => {
            errs.push(format!("第 {line} 行「{field}」不是合法的非负整数：{raw}"));
            None
        }
    }
}

pub fn import(path: &Path) -> Result<Parsed, String> {
    let bytes = std::fs::read(path).map_err(|e| format!("读取文件失败：{e}"))?;
    let bytes = if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) {
        bytes[3..].to_vec()
    } else {
        bytes
    };
    let mut rdr = ReaderBuilder::new()
        .flexible(true)
        .has_headers(true)
        .from_reader(bytes.as_slice());
    let headers = rdr
        .headers()
        .map_err(|e| format!("读取表头失败：{e}"))?
        .clone();
    if col_of(&headers, "考试名称").is_none() {
        return Err("CSV 缺少「考试名称」列，无法导入".into());
    }

    let mut rows = Vec::new();
    let mut errs = Vec::new();
    let mut warnings = Vec::new();
    for (i, rec) in rdr.records().enumerate() {
        let line = i + 2; // 1 是表头
        let cells = match rec {
            Ok(c) => c,
            Err(e) => {
                errs.push(format!("第 {line} 行解析失败：{e}"));
                continue;
            }
        };
        if cells.iter().all(|c| c.trim().is_empty()) {
            continue;
        }
        let name = cells
            .get(col_of(&headers, "考试名称").unwrap())
            .unwrap_or("")
            .trim()
            .to_string();
        let date = col_of(&headers, "考试日期")
            .and_then(|i| cells.get(i))
            .unwrap_or("")
            .trim()
            .to_string();
        let remark = col_of(&headers, "备注")
            .and_then(|i| cells.get(i))
            .unwrap_or("")
            .trim()
            .to_string();
        if name.is_empty() {
            errs.push(format!("第 {line} 行「考试名称」为空"));
            continue;
        }
        if date.is_empty() {
            errs.push(format!("第 {line} 行「考试日期」为空"));
            continue;
        }

        let mut r = Record {
            exam_name: name,
            exam_date: date,
            remark,
            ..Default::default()
        };
        r.chinese = parse_f64(&cells, col_of(&headers, "语文"), "语文", &mut errs, line);
        r.chinese_rank = parse_i64(&cells, col_of(&headers, "语文排名"), "语文排名", &mut errs, line);
        r.math = parse_f64(&cells, col_of(&headers, "数学"), "数学", &mut errs, line);
        r.math_rank = parse_i64(&cells, col_of(&headers, "数学排名"), "数学排名", &mut errs, line);
        r.english = parse_f64(&cells, col_of(&headers, "英语"), "英语", &mut errs, line);
        r.english_rank = parse_i64(&cells, col_of(&headers, "英语排名"), "英语排名", &mut errs, line);
        r.physics = parse_f64(&cells, col_of(&headers, "物理"), "物理", &mut errs, line);
        r.physics_rank = parse_i64(&cells, col_of(&headers, "物理排名"), "物理排名", &mut errs, line);
        r.chem_raw = parse_f64(&cells, col_of(&headers, "化学原始分"), "化学原始分", &mut errs, line);
        r.chem_final = parse_f64(&cells, col_of(&headers, "化学赋后分"), "化学赋后分", &mut errs, line);
        r.chem_rank = parse_i64(&cells, col_of(&headers, "化学排名"), "化学排名", &mut errs, line);
        r.bio_raw = parse_f64(&cells, col_of(&headers, "生物原始分"), "生物原始分", &mut errs, line);
        r.bio_final = parse_f64(&cells, col_of(&headers, "生物赋后分"), "生物赋后分", &mut errs, line);
        r.bio_rank = parse_i64(&cells, col_of(&headers, "生物排名"), "生物排名", &mut errs, line);
        r.total_rank = parse_i64(&cells, col_of(&headers, "总成绩排名"), "总成绩排名", &mut errs, line);

        // 总分一律由 Rust 重算，不信任 CSV 里的值；化学/生物只有赋后分时补原始分口径
        let (raw, fin) = calc_totals(&r);
        r.total_raw = raw;
        r.total_final = fin;
        if r.total_final.is_none() {
            warnings.push(format!("第 {line} 行「{}」分数不完整，赋后总分为空", r.exam_name));
        }
        rows.push(r);
    }

    if !errs.is_empty() {
        let mut msg = errs;
        msg.truncate(8);
        return Err(format!("CSV 校验未通过：\n{}", msg.join("\n")));
    }
    if rows.is_empty() {
        return Err("CSV 中没有可导入的数据行".into());
    }
    Ok(Parsed { rows, warnings })
}
