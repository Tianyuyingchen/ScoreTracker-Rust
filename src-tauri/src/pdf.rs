//! PDF 生成：A4 横版多页，每页嵌入一张 JPEG 图（图表页 / 成绩明细表页）。
//! 踩坑复盘 #13：不依赖外部渲染器与字体文件，ECharts 直接出 JPEG，Rust 只做 PDF 容器。

use std::io::Write;
use std::path::Path;

pub struct PdfImage {
    pub jpeg: Vec<u8>,
    pub width: f64,
    pub height: f64,
}

const PAGE_W: f64 = 841.89; // A4 横向
const PAGE_H: f64 = 595.28;
const MARGIN: f64 = 24.0;

fn push_obj(objs: &mut Vec<Vec<u8>>, body: Vec<u8>) -> usize {
    objs.push(body);
    objs.len() // 1-based 对象号
}

fn build_pdf_bytes(pages: &[PdfImage]) -> Vec<u8> {
    let mut objs: Vec<Vec<u8>> = Vec::new();

    // 占位：1 = Catalog, 2 = Pages
    objs.push(Vec::new());
    objs.push(Vec::new());

    let mut kids: Vec<usize> = Vec::new();
    for img in pages {
        let scale = ((PAGE_W - 2.0 * MARGIN) / img.width)
            .min((PAGE_H - 2.0 * MARGIN) / img.height);
        let w = img.width * scale;
        let h = img.height * scale;
        let x = (PAGE_W - w) / 2.0;
        let y = (PAGE_H - h) / 2.0;

        let content_id = objs.len() + 3; // 当前长度 + 图片 + 页面对象 + 内容流
        let img_id = push_obj(&mut objs, Vec::new()); // 先占位，后面填流
        let page_id = push_obj(
            &mut objs,
            format!(
                "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {PAGE_W:.2} {PAGE_H:.2}] \
                 /Resources << /XObject << /Im0 {img_id} 0 R >> >> /Contents {content_id} 0 R >>"
            )
            .into_bytes(),
        );
        let content = format!("q {w:.2} 0 0 {h:.2} {x:.2} {y:.2} cm /Im0 Do Q\n").into_bytes();
        let mut body = Vec::new();
        body.extend_from_slice(format!("<< /Length {} >>\nstream\n", content.len()).as_bytes());
        body.extend_from_slice(&content);
        body.extend_from_slice(b"\nendstream");
        push_obj(&mut objs, body);

        // 回填图片对象
        let mut body = Vec::new();
        body.extend_from_slice(
            format!(
                "<< /Type /XObject /Subtype /Image /Width {} /Height {} /ColorSpace /DeviceRGB \
                 /BitsPerComponent 8 /Filter /DCTDecode /Interpolate true /Length {} >>\nstream\n",
                img.width.round() as i64,
                img.height.round() as i64,
                img.jpeg.len()
            )
            .as_bytes(),
        );
        body.extend_from_slice(&img.jpeg);
        body.extend_from_slice(b"\nendstream");
        objs[img_id - 1] = body;

        kids.push(page_id);
    }

    objs[0] = b"<< /Type /Catalog /Pages 2 0 R >>".to_vec();
    let kid_refs: Vec<String> = kids.iter().map(|k| format!("{k} 0 R")).collect();
    objs[1] = format!(
        "<< /Type /Pages /Kids [{}] /Count {} >>",
        kid_refs.join(" "),
        kids.len()
    )
    .into_bytes();

    // 写文件体 + xref
    let mut out: Vec<u8> = Vec::new();
    out.extend_from_slice(b"%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
    let mut offsets: Vec<usize> = Vec::with_capacity(objs.len());
    for (i, body) in objs.iter().enumerate() {
        offsets.push(out.len());
        out.extend_from_slice(format!("{} 0 obj\n", i + 1).as_bytes());
        out.extend_from_slice(body);
        out.extend_from_slice(b"\nendobj\n");
    }
    let xref_pos = out.len();
    out.extend_from_slice(format!("xref\n0 {}\n", objs.len() + 1).as_bytes());
    out.extend_from_slice(b"0000000000 65535 f \n");
    for off in &offsets {
        out.extend_from_slice(format!("{:010} 00000 n \n", off).as_bytes());
    }
    out.extend_from_slice(
        format!(
            "trailer\n<< /Size {} /Root 1 0 R >>\nstartxref\n{}\n%%EOF\n",
            objs.len() + 1,
            xref_pos
        )
        .as_bytes(),
    );
    out
}

pub fn save(path: &Path, pages: &[PdfImage]) -> Result<(), String> {
    if pages.is_empty() {
        return Err("没有可写入 PDF 的页面".into());
    }
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let bytes = build_pdf_bytes(pages);
    let mut f = std::fs::File::create(path).map_err(|e| format!("创建 PDF 失败：{e}"))?;
    f.write_all(&bytes).map_err(|e| format!("写入 PDF 失败：{e}"))?;
    Ok(())
}
