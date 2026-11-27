fn main() {
    // 把 ICO 写进 exe 资源，保证打包后图标正确（踩坑复盘：图标/版本信息要一次做全）
    let attrs = tauri_build::Attributes::new().windows_attributes(
        tauri_build::WindowsAttributes::new().window_icon_path("icons/icon.ico"),
    );
    tauri_build::try_build(attrs).expect("tauri-build 失败");
}
