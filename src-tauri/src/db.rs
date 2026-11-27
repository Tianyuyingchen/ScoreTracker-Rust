//! SQLite 持久化层：表结构、CRUD、总分计算。
//! 踩坑复盘 #11：数据文件必须落在 exe 同级目录，不能落在临时解压目录。

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

pub const FULL_CHINESE: f64 = 150.0;
pub const FULL_MATH: f64 = 150.0;
pub const FULL_ENGLISH: f64 = 150.0;
pub const FULL_PHYSICS: f64 = 100.0;
pub const FULL_CHEM: f64 = 100.0;
pub const FULL_BIO: f64 = 100.0;
pub const FULL_TOTAL: f64 = 750.0;

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct Record {
    #[serde(default)]
    pub id: i64,
    #[serde(default)]
    pub exam_name: String,
    #[serde(default)]
    pub exam_date: String,
    #[serde(default)]
    pub remark: String,

    #[serde(default)]
    pub chinese: Option<f64>,
    #[serde(default)]
    pub chinese_rank: Option<i64>,
    #[serde(default)]
    pub math: Option<f64>,
    #[serde(default)]
    pub math_rank: Option<i64>,
    #[serde(default)]
    pub english: Option<f64>,
    #[serde(default)]
    pub english_rank: Option<i64>,
    #[serde(default)]
    pub physics: Option<f64>,
    #[serde(default)]
    pub physics_rank: Option<i64>,

    #[serde(default)]
    pub chem_raw: Option<f64>,
    #[serde(default)]
    pub chem_final: Option<f64>,
    #[serde(default)]
    pub chem_rank: Option<i64>,
    #[serde(default)]
    pub bio_raw: Option<f64>,
    #[serde(default)]
    pub bio_final: Option<f64>,
    #[serde(default)]
    pub bio_rank: Option<i64>,

    #[serde(default)]
    pub total_raw: Option<f64>,
    #[serde(default)]
    pub total_final: Option<f64>,
    #[serde(default)]
    pub total_rank: Option<i64>,
}

const SCHEMA: &str = r#"
CREATE TABLE IF NOT EXISTS exam_record (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    exam_name TEXT NOT NULL,
    exam_date TEXT NOT NULL,
    remark TEXT,

    chinese REAL,
    chinese_rank INTEGER,
    math REAL,
    math_rank INTEGER,
    english REAL,
    english_rank INTEGER,
    physics REAL,
    physics_rank INTEGER,

    chem_raw REAL,
    chem_final REAL,
    chem_rank INTEGER,
    bio_raw REAL,
    bio_final REAL,
    bio_rank INTEGER,

    total_raw REAL,
    total_final REAL,
    total_rank INTEGER
);
"#;

/// exe 同级目录；可用环境变量 ST_DB 覆盖（仅供自检脚本用临时库）。
pub fn data_dir() -> PathBuf {
    if let Ok(p) = std::env::var("ST_DB") {
        return PathBuf::from(p);
    }
    std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|d| d.to_path_buf()))
        .unwrap_or_else(|| PathBuf::from("."))
        .join("score.db")
}

pub fn export_dir() -> PathBuf {
    data_dir()
        .parent()
        .map(|d| d.join("export"))
        .unwrap_or_else(|| PathBuf::from("export"))
}

pub fn connect(path: &Path) -> Result<Connection, String> {
    let conn = Connection::open(path).map_err(|e| format!("打开数据库失败：{e}"))?;
    conn.execute_batch(SCHEMA)
        .map_err(|e| format!("初始化数据表失败：{e}"))?;
    Ok(conn)
}

fn row_to_record(row: &rusqlite::Row<'_>) -> rusqlite::Result<Record> {
    Ok(Record {
        id: row.get(0)?,
        exam_name: row.get(1)?,
        exam_date: row.get(2)?,
        remark: row.get::<_, Option<String>>(3)?.unwrap_or_default(),
        chinese: row.get(4)?,
        chinese_rank: row.get(5)?,
        math: row.get(6)?,
        math_rank: row.get(7)?,
        english: row.get(8)?,
        english_rank: row.get(9)?,
        physics: row.get(10)?,
        physics_rank: row.get(11)?,
        chem_raw: row.get(12)?,
        chem_final: row.get(13)?,
        chem_rank: row.get(14)?,
        bio_raw: row.get(15)?,
        bio_final: row.get(16)?,
        bio_rank: row.get(17)?,
        total_raw: row.get(18)?,
        total_final: row.get(19)?,
        total_rank: row.get(20)?,
    })
}

pub fn list(conn: &Connection) -> Result<Vec<Record>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, exam_name, exam_date, COALESCE(remark,''), chinese, chinese_rank, math, math_rank, \
             english, english_rank, physics, physics_rank, chem_raw, chem_final, chem_rank, \
             bio_raw, bio_final, bio_rank, total_raw, total_final, total_rank \
             FROM exam_record ORDER BY exam_date ASC, id ASC",
        )
        .map_err(|e| format!("查询失败：{e}"))?;
    let rows = stmt
        .query_map([], |r| row_to_record(r))
        .map_err(|e| format!("查询失败：{e}"))?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r.map_err(|e| format!("读取记录失败：{e}"))?);
    }
    Ok(out)
}

pub fn find_id_by_name(conn: &Connection, name: &str) -> Result<Option<i64>, String> {
    conn.query_row(
        "SELECT id FROM exam_record WHERE exam_name = ?1 ORDER BY id ASC LIMIT 1",
        params![name],
        |r| r.get::<_, i64>(0),
    )
    .optional()
    .map_err(|e| format!("查询失败：{e}"))
}

pub fn insert(conn: &Connection, r: &Record) -> Result<i64, String> {
    conn.execute(
        "INSERT INTO exam_record (exam_name, exam_date, remark, \
         chinese, chinese_rank, math, math_rank, english, english_rank, physics, physics_rank, \
         chem_raw, chem_final, chem_rank, bio_raw, bio_final, bio_rank, total_raw, total_final, total_rank) \
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20)",
        params![
            r.exam_name, r.exam_date, r.remark,
            r.chinese, r.chinese_rank, r.math, r.math_rank,
            r.english, r.english_rank, r.physics, r.physics_rank,
            r.chem_raw, r.chem_final, r.chem_rank,
            r.bio_raw, r.bio_final, r.bio_rank,
            r.total_raw, r.total_final, r.total_rank
        ],
    )
    .map_err(|e| format!("写入失败：{e}"))?;
    Ok(conn.last_insert_rowid())
}

pub fn update(conn: &Connection, r: &Record) -> Result<(), String> {
    conn.execute(
        "UPDATE exam_record SET exam_name=?2, exam_date=?3, remark=?4, \
         chinese=?5, chinese_rank=?6, math=?7, math_rank=?8, english=?9, english_rank=?10, \
         physics=?11, physics_rank=?12, chem_raw=?13, chem_final=?14, chem_rank=?15, \
         bio_raw=?16, bio_final=?17, bio_rank=?18, total_raw=?19, total_final=?20, total_rank=?21 \
         WHERE id=?1",
        params![
            r.id, r.exam_name, r.exam_date, r.remark,
            r.chinese, r.chinese_rank, r.math, r.math_rank,
            r.english, r.english_rank, r.physics, r.physics_rank,
            r.chem_raw, r.chem_final, r.chem_rank,
            r.bio_raw, r.bio_final, r.bio_rank,
            r.total_raw, r.total_final, r.total_rank
        ],
    )
    .map_err(|e| format!("更新失败：{e}"))?;
    Ok(())
}

pub fn delete(conn: &Connection, id: i64) -> Result<(), String> {
    conn.execute("DELETE FROM exam_record WHERE id = ?1", params![id])
        .map_err(|e| format!("删除失败：{e}"))?;
    Ok(())
}

pub fn update_remark(conn: &Connection, id: i64, remark: &str) -> Result<(), String> {
    conn.execute(
        "UPDATE exam_record SET remark = ?2 WHERE id = ?1",
        params![id, remark],
    )
    .map_err(|e| format!("保存备注失败：{e}"))?;
    Ok(())
}

/// 数值格式：最多两位小数，去掉无意义的尾零（103.5 / 96 / 78.25）
pub fn fmt_num(v: f64) -> String {
    if !v.is_finite() {
        return String::new();
    }
    let s = format!("{:.2}", v);
    let s = s.trim_end_matches('0').trim_end_matches('.').to_string();
    if s == "-0" {
        "0".to_string()
    } else {
        s
    }
}

/// 赋前总分 = 语数英物 + 化原始 + 生原始；赋后总分 = 语数英物 + 化赋后 + 生赋后
pub fn calc_totals(r: &Record) -> (Option<f64>, Option<f64>) {
    let raw = match (r.chinese, r.math, r.english, r.physics, r.chem_raw, r.bio_raw) {
        (Some(a), Some(b), Some(c), Some(d), Some(e), Some(f)) => Some(a + b + c + d + e + f),
        _ => None,
    };
    let fin = match (r.chinese, r.math, r.english, r.physics, r.chem_final, r.bio_final) {
        (Some(a), Some(b), Some(c), Some(d), Some(e), Some(f)) => Some(a + b + c + d + e + f),
        _ => None,
    };
    (raw, fin)
}
