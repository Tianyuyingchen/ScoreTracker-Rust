// 发布版不弹控制台窗口
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod commands;
mod csvio;
mod db;
mod pdf;
mod selftest;

fn main() {
    // 无界面自检入口，便于打包后回归验证
    if std::env::args().any(|a| a == "--selftest") {
        let code = selftest::run();
        std::process::exit(code);
    }
    // 数据目录/记录数诊断（偶发"读不到数据"时用来定位路径问题）
    if std::env::args().any(|a| a == "--dump") {
        let code = selftest::dump();
        std::process::exit(code);
    }

    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            commands::get_records,
            commands::preview_totals,
            commands::add_record,
            commands::update_record,
            commands::delete_record,
            commands::save_remark,
            commands::export_csv,
            commands::choose_import_csv,
            commands::commit_import,
            commands::save_png,
            commands::export_pdf,
            commands::data_paths
        ])
        .run(tauri::generate_context!())
        .expect("ScoreTracker 启动失败");
}
