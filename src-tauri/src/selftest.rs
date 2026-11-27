//! 无界面自检（踩坑复盘 #15）：`ScoreTracker.exe --selftest`
//! 用临时数据库跑完整后端链路：建库 → 校验 → 增删改 → 总分 → CSV 往返 → PDF 生成 → 图表数据。

use crate::db::{self, Record};
use crate::{commands, csvio, pdf};
use base64::{engine::general_purpose, Engine as _};

const SAMPLE_JPEG: &str = "/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAAIAAgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD9U6KKKAP/2Q==";

struct Checker {
    pass: usize,
    fail: usize,
}

impl Checker {
    fn new() -> Self {
        Checker { pass: 0, fail: 0 }
    }
    fn ok(&mut self, cond: bool, what: &str, detail: &str) {
        if cond {
            self.pass += 1;
            println!("  [OK] {what}{detail}");
        } else {
            self.fail += 1;
            println!("  [FAIL] {what}{detail}");
        }
    }
}

fn sample(name: &str, date: &str, cn: f64) -> Record {
    Record {
        exam_name: name.into(),
        exam_date: date.into(),
        remark: "初始备注".into(),
        chinese: Some(cn),
        math: Some(128.5),
        english: Some(118.5),
        physics: Some(88.5),
        chem_raw: Some(82.5),
        chem_final: Some(78.5),
        bio_raw: Some(79.0),
        bio_final: Some(75.5),
        total_rank: Some(35),
        ..Default::default()
    }
}

pub fn dump() -> i32 {
    let path = db::data_dir();
    println!("db={}", path.display());
    match db::connect(&path) {
        Ok(c) => match db::list(&c) {
            Ok(rows) => {
                println!("count={}", rows.len());
                for r in rows.iter().take(3) {
                    println!("{}", serde_json::to_string(r).unwrap_or_default());
                }
                0
            }
            Err(e) => {
                println!("ERR list: {e}");
                1
            }
        },
        Err(e) => {
            println!("ERR open: {e}");
            1
        }
    }
}

pub fn run() -> i32 {
    let dir = std::env::temp_dir().join(format!("st_selftest_{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).expect("创建临时目录失败");
    std::env::set_var("ST_DB", dir.join("score.db"));

    let mut c = Checker::new();
    println!("== ScoreTracker (Rust) 自检 ==");
    println!("临时数据目录：{}", dir.display());

    // 1. 建库 + 新增
    let r1 = sample("高一上第一次月考", "2026-10-21", 101.5);
    let list = commands::add_record(r1.clone()).expect("新增第一条失败");
    c.ok(list.len() == 1, "建库/新增", &format!("，记录数 {}", list.len()));

    let r2 = sample("高一下期中考试", "2026-11-17", 108.5);
    let list = commands::add_record(r2.clone()).expect("新增第二条失败");
    c.ok(list.len() == 2, "新增第二条", &format!("，记录数 {}", list.len()));

    // 2. 总分口径（含小数）
    let (raw, fin) = db::calc_totals(&r1);
    c.ok(raw == Some(598.5), "赋前总分", &format!("，实际 {:?}", raw));
    c.ok(fin == Some(591.0), "赋后总分", &format!("，实际 {:?}", fin));

    // 3. 校验：超满分、缺排名、缺名称
    let mut bad = r1.clone();
    bad.chinese = Some(200.0);
    let e = commands::add_record(bad).unwrap_err();
    c.ok(e.contains("chinese"), "校验-超满分", &format!("，错误 {}", e));

    let mut bad2 = r1.clone();
    bad2.total_rank = None;
    let e2 = commands::add_record(bad2).unwrap_err();
    c.ok(e2.contains("total_rank"), "校验-缺总排名", &format!("，错误 {}", e2));

    let mut bad3 = r1.clone();
    bad3.exam_name = "   ".into();
    let e3 = commands::add_record(bad3).unwrap_err();
    c.ok(e3.contains("exam_name"), "校验-名称为空", &format!("，错误 {}", e3));

    // 4. 备注 / 编辑 / 删除
    let mut upd = sample("高一上第一次月考", "2026-10-21", 101.5);
    upd.id = 1;
    upd.remark = "换了个备注".into();
    let list = commands::save_remark(1, "换了个备注".into()).expect("保存备注失败");
    c.ok(list[0].remark == "换了个备注", "保存备注", "");
    let list = commands::update_record(upd).expect("编辑失败");
    c.ok(list[0].math == Some(128.5), "编辑记录", "");

    // 5. CSV 往返（表头与 Python 版一致）
    let csv_path = dir.join("roundtrip.csv");
    let rows = commands::get_records().expect("读取失败");
    csvio::export(&csv_path, &rows).expect("导出 CSV 失败");
    let text = std::fs::read(&csv_path).expect("读取 CSV 失败");
    c.ok(text.starts_with(&[0xEF, 0xBB, 0xBF]), "CSV BOM(utf-8-sig)", "");
    c.ok(
        String::from_utf8_lossy(&text).contains("考试名称,考试日期,备注,语文,语文排名"),
        "CSV 表头与 Python 版一致",
        "",
    );
    let parsed = csvio::import(&csv_path).expect("导入 CSV 失败");
    c.ok(parsed.rows.len() == rows.len(), "CSV 往返行数", &format!("，{} 行", parsed.rows.len()));
    c.ok(parsed.rows[0].total_final == rows[0].total_final, "CSV 往返总分", "");

    // 6. PDF 生成（多页 JPEG 嵌入）
    let jpeg = general_purpose::STANDARD.decode(SAMPLE_JPEG).expect("样本 JPEG 解码失败");
    let pages: Vec<pdf::PdfImage> = (0..3)
        .map(|_| pdf::PdfImage { jpeg: jpeg.clone(), width: 1600.0, height: 800.0 })
        .collect();
    let pdf_path = dir.join("report.pdf");
    pdf::save(&pdf_path, &pages).expect("生成 PDF 失败");
    let bytes = std::fs::read(&pdf_path).expect("读取 PDF 失败");
    c.ok(bytes.starts_with(b"%PDF-1.4"), "PDF 文件头", "");
    c.ok(bytes.ends_with(b"%%EOF\n"), "PDF 文件尾", "");
    c.ok(
        String::from_utf8_lossy(&bytes[..bytes.len().min(4096)]).contains("/Type /Catalog"),
        "PDF 目录对象",
        "",
    );
    c.ok(bytes.len() > 2000, "PDF 体积", &format!("，{} 字节", bytes.len()));

    // 7. 图表数据点数量（前端用同样的字段名取数，这里只校验后端字段齐全）
    let rows = commands::get_records().expect("读取失败");
    let score_points = rows.iter().filter(|r| r.chinese.is_some()).count();
    c.ok(score_points == 2, "图表数据点", &format!("，语文 {} 个点", score_points));
    c.ok(
        rows.iter().all(|r| r.chinese_rank.is_none()),
        "空排名场景", "，单科排名全空不报错",
    );

    // 8. 删除
    let list = commands::delete_record(2).expect("删除失败");
    c.ok(list.len() == 1, "删除记录", &format!("，剩余 {}", list.len()));

    println!("== 通过 {} 项，失败 {} 项 ==", c.pass, c.fail);
    // 设置 ST_SELFTEST_DIR 可保留自检产物（用于人工复核 PDF / CSV）
    if let Ok(keep) = std::env::var("ST_SELFTEST_DIR") {
        let _ = std::fs::create_dir_all(&keep);
        let _ = std::fs::copy(dir.join("report.pdf"), std::path::Path::new(&keep).join("selftest.pdf"));
        let _ = std::fs::copy(dir.join("roundtrip.csv"), std::path::Path::new(&keep).join("selftest.csv"));
        println!("自检产物已保留到：{keep}");
    } else {
        let _ = std::fs::remove_dir_all(&dir);
    }
    if c.fail == 0 {
        println!("SELFTEST OK");
        0
    } else {
        println!("SELFTEST FAILED");
        1
    }
}
