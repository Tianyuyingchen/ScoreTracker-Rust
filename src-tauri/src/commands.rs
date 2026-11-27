//! Tauri Command 层：所有校验、持久化、文件 IO 都在 Rust 侧完成，前端不碰数据库。

use crate::db::{self, Record, FULL_BIO, FULL_CHEM, FULL_CHINESE, FULL_ENGLISH, FULL_MATH, FULL_PHYSICS};
use crate::{csvio, pdf};
use base64::{engine::general_purpose, Engine as _};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

fn conn() -> Result<rusqlite::Connection, String> {
    db::connect(&db::data_dir())
}

fn ts() -> String {
    chrono::Local::now().format("%Y%m%d_%H%M%S").to_string()
}

fn err_map(m: BTreeMap<String, String>) -> String {
    serde_json::to_string(&m).unwrap_or_else(|_| "{\"_\":\"校验失败\"}".to_string())
}

/// 校验并回填总分。错误以 {字段名: 说明} 返回，前端按同名字段标红（踩坑复盘 #7）。
fn validate(r: &mut Record) -> Result<(), String> {
    let mut e: BTreeMap<String, String> = BTreeMap::new();

    r.exam_name = r.exam_name.trim().to_string();
    if r.exam_name.is_empty() {
        e.insert("exam_name".into(), "考试名称必填".into());
    }
    r.exam_date = r.exam_date.trim().to_string();
    if r.exam_date.is_empty() {
        e.insert("exam_date".into(), "考试日期必填".into());
    } else if chrono::NaiveDate::parse_from_str(&r.exam_date, "%Y-%m-%d").is_err() {
        e.insert("exam_date".into(), "日期格式应为 YYYY-MM-DD".into());
    }

    fn score(v: Option<f64>, max: f64, key: &str, label: &str, e: &mut BTreeMap<String, String>) {
        match v {
            None => {
                e.insert(key.into(), format!("{label}必填"));
            }
            Some(x) => {
                if !x.is_finite() {
                    e.insert(key.into(), "数值非法".into());
                } else if x < 0.0 {
                    e.insert(key.into(), "不能小于 0".into());
                } else if x > max {
                    e.insert(key.into(), format!("不能超过满分 {}", db::fmt_num(max)));
                }
            }
        }
    }

    score(r.chinese, FULL_CHINESE, "chinese", "语文", &mut e);
    score(r.math, FULL_MATH, "math", "数学", &mut e);
    score(r.english, FULL_ENGLISH, "english", "英语", &mut e);
    score(r.physics, FULL_PHYSICS, "physics", "物理", &mut e);
    score(r.chem_raw, FULL_CHEM, "chem_raw", "化学原始分", &mut e);
    score(r.chem_final, FULL_CHEM, "chem_final", "化学赋后分", &mut e);
    score(r.bio_raw, FULL_BIO, "bio_raw", "生物原始分", &mut e);
    score(r.bio_final, FULL_BIO, "bio_final", "生物赋后分", &mut e);

    for (key, label, v) in [
        ("chinese_rank", "语文排名", r.chinese_rank),
        ("math_rank", "数学排名", r.math_rank),
        ("english_rank", "英语排名", r.english_rank),
        ("physics_rank", "物理排名", r.physics_rank),
        ("chem_rank", "化学排名", r.chem_rank),
        ("bio_rank", "生物排名", r.bio_rank),
    ] {
        if let Some(x) = v {
            if x < 0 {
                e.insert(key.into(), format!("{label}不能小于 0"));
            }
        }
    }

    match r.total_rank {
        None => {
            e.insert("total_rank".into(), "总成绩排名必填".into());
        }
        Some(x) if x < 0 => {
            e.insert("total_rank".into(), "总成绩排名不能小于 0".into());
        }
        _ => {}
    }

    if !e.is_empty() {
        return Err(err_map(e));
    }
    let (raw, fin) = db::calc_totals(r);
    r.total_raw = raw;
    r.total_final = fin;
    Ok(())
}

#[tauri::command]
pub fn get_records() -> Result<Vec<Record>, String> {
    let c = conn()?;
    db::list(&c)
}

/// 录入弹窗里的"赋后总成绩"预览：由 Rust 计算，前端只读展示
#[tauri::command]
pub fn preview_totals(record: Record) -> Result<(Option<f64>, Option<f64>), String> {
    Ok(db::calc_totals(&record))
}

#[tauri::command]
pub fn add_record(record: Record) -> Result<Vec<Record>, String> {
    let mut r = record;
    r.id = 0;
    validate(&mut r)?;
    let c = conn()?;
    db::insert(&c, &r)?;
    db::list(&c)
}

#[tauri::command]
pub fn update_record(record: Record) -> Result<Vec<Record>, String> {
    let mut r = record;
    if r.id <= 0 {
        return Err(err_map(BTreeMap::from([("_".into(), "缺少记录 ID".into())])));
    }
    validate(&mut r)?;
    let c = conn()?;
    db::update(&c, &r)?;
    db::list(&c)
}

#[tauri::command]
pub fn delete_record(id: i64) -> Result<Vec<Record>, String> {
    let c = conn()?;
    db::delete(&c, id)?;
    db::list(&c)
}

#[tauri::command]
pub fn save_remark(id: i64, remark: String) -> Result<Vec<Record>, String> {
    let c = conn()?;
    db::update_remark(&c, id, &remark)?;
    db::list(&c)
}

#[tauri::command]
pub fn export_csv() -> Result<String, String> {
    let c = conn()?;
    let rows = db::list(&c)?;
    if rows.is_empty() {
        return Err("还没有成绩记录".into());
    }
    let dir = db::export_dir();
    let _ = std::fs::create_dir_all(&dir);
    let path = rfd::FileDialog::new()
        .set_directory(&dir)
        .set_file_name(format!("ScoreTracker_成绩_{}.csv", ts()))
        .add_filter("CSV 文件", &["csv"])
        .save_file()
        .ok_or_else(|| "已取消导出".to_string())?;
    csvio::export(&path, &rows)?;
    Ok(path.display().to_string())
}

#[derive(Serialize, Deserialize)]
pub struct ImportPreview {
    pub rows: Vec<Record>,
    pub conflicts: Vec<String>,
    pub warnings: Vec<String>,
}

#[tauri::command]
pub fn choose_import_csv() -> Result<ImportPreview, String> {
    let dir = db::export_dir();
    let path = rfd::FileDialog::new()
        .set_directory(if dir.exists() { dir.clone() } else { std::env::current_dir().unwrap_or_default() })
        .add_filter("CSV 文件", &["csv"])
        .pick_file()
        .ok_or_else(|| "已取消导入".to_string())?;
    let parsed = csvio::import(&path)?;
    let c = conn()?;
    let mut conflicts = Vec::new();
    for r in &parsed.rows {
        if db::find_id_by_name(&c, &r.exam_name)?.is_some() {
            conflicts.push(r.exam_name.clone());
        }
    }
    Ok(ImportPreview {
        rows: parsed.rows,
        conflicts,
        warnings: parsed.warnings,
    })
}

#[tauri::command]
pub fn commit_import(rows: Vec<Record>, mode: String) -> Result<Vec<Record>, String> {
    let c = conn()?;
    let overwrite = mode == "overwrite";
    for mut r in rows {
        r.id = 0;
        let (raw, fin) = db::calc_totals(&r);
        r.total_raw = raw;
        r.total_final = fin;
        match db::find_id_by_name(&c, &r.exam_name)? {
            Some(existing) => {
                if overwrite {
                    r.id = existing;
                    db::update(&c, &r)?;
                }
            }
            None => {
                db::insert(&c, &r)?;
            }
        }
    }
    db::list(&c)
}

fn strip_data_url(s: &str) -> &str {
    match s.find(',') {
        Some(i) if s.starts_with("data:") => &s[i + 1..],
        _ => s,
    }
}

#[tauri::command]
pub fn save_png(data_url: String, name: String) -> Result<String, String> {
    let b64 = strip_data_url(&data_url);
    let bytes = general_purpose::STANDARD
        .decode(b64.trim())
        .map_err(|e| format!("图片数据解析失败：{e}"))?;
    let dir = db::export_dir();
    std::fs::create_dir_all(&dir).map_err(|e| format!("创建导出目录失败：{e}"))?;
    let file = if name.trim().is_empty() {
        format!("图表_{}.png", ts())
    } else {
        format!("{}_{}.png", name.trim(), ts())
    };
    let path = dir.join(file);
    std::fs::write(&path, bytes).map_err(|e| format!("保存 PNG 失败：{e}"))?;
    Ok(path.display().to_string())
}

#[derive(Deserialize)]
pub struct PageIn {
    pub data: String,
    pub width: f64,
    pub height: f64,
}

#[tauri::command]
pub fn export_pdf(pages: Vec<PageIn>) -> Result<String, String> {
    if pages.is_empty() {
        return Err("没有可导出的图表".into());
    }
    let dir = db::export_dir();
    let _ = std::fs::create_dir_all(&dir);
    let path = rfd::FileDialog::new()
        .set_directory(&dir)
        .set_file_name(format!("ScoreTracker_成绩报表_{}.pdf", ts()))
        .add_filter("PDF 文件", &["pdf"])
        .save_file()
        .ok_or_else(|| "已取消导出".to_string())?;
    let mut imgs = Vec::with_capacity(pages.len());
    for p in pages {
        let bytes = general_purpose::STANDARD
            .decode(strip_data_url(&p.data).trim())
            .map_err(|e| format!("图片数据解析失败：{e}"))?;
        imgs.push(pdf::PdfImage {
            jpeg: bytes,
            width: p.width.max(1.0),
            height: p.height.max(1.0),
        });
    }
    pdf::save(&path, &imgs)?;
    Ok(path.display().to_string())
}

#[tauri::command]
pub fn data_paths() -> Result<(String, String), String> {
    Ok((
        db::data_dir().display().to_string(),
        db::export_dir().display().to_string(),
    ))
}
