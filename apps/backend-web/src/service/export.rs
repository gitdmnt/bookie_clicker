//! エクスポート。JSON と CSV の 2 形式。
//!
//! CSV は 1 ファイルに全データを入れる。先頭列 `record_type` (book / log / lap) で行の種類を分け、
//! 使わない列は空にする。`authors` は JSON 配列の文字列。

use bookie_core::domain::ReadingLog;
use serde::{Deserialize, Serialize};

use crate::db::repo_v1::{LapRow, LibraryBook};

pub const FORMAT_VERSION: u32 = 1;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Export {
    pub format_version: u32,
    pub exported_at: String,
    pub books: Vec<LibraryBook>,
    pub reading_logs: Vec<ReadingLog>,
    pub laps: Vec<LapRow>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ExportFormat {
    Json,
    Csv,
}

impl ExportFormat {
    pub fn parse(s: &str) -> Option<Self> {
        match s {
            "json" => Some(ExportFormat::Json),
            "csv" => Some(ExportFormat::Csv),
            _ => None,
        }
    }

    pub fn content_type(self) -> &'static str {
        match self {
            ExportFormat::Json => "application/json",
            ExportFormat::Csv => "text/csv; charset=utf-8",
        }
    }

    pub fn file_name(self) -> &'static str {
        match self {
            ExportFormat::Json => "bookie-export.json",
            ExportFormat::Csv => "bookie-export.csv",
        }
    }
}

pub const CSV_HEADER: [&str; 21] = [
    "record_type",
    "id",
    "parent_id",
    "isbn",
    "title",
    "series_title",
    "authors",
    "publisher",
    "year",
    "page_count",
    "image_url",
    "added_at",
    "status",
    "rating",
    "created_at",
    "session_duration_sec",
    "page_start",
    "page_end",
    "elapsed_ms",
    "note",
    "ref_page",
];

fn csv_cell(out: &mut String, value: &str) {
    if value.contains([',', '"', '\n', '\r']) {
        out.push('"');
        out.push_str(&value.replace('"', "\"\""));
        out.push('"');
    } else {
        out.push_str(value);
    }
}

fn csv_row(out: &mut String, cells: &[String]) {
    for (i, cell) in cells.iter().enumerate() {
        if i > 0 {
            out.push(',');
        }
        csv_cell(out, cell);
    }
    out.push_str("\r\n");
}

/// 指定した列名だけを埋めた行を作る
fn row(fields: &[(&str, String)]) -> Vec<String> {
    CSV_HEADER
        .iter()
        .map(|col| {
            fields
                .iter()
                .find(|(name, _)| name == col)
                .map(|(_, v)| v.clone())
                .unwrap_or_default()
        })
        .collect()
}

fn opt<T: ToString>(v: &Option<T>) -> String {
    v.as_ref().map(ToString::to_string).unwrap_or_default()
}

impl Export {
    pub fn to_json(&self) -> Result<String, serde_json::Error> {
        serde_json::to_string(self)
    }

    pub fn to_csv(&self) -> String {
        let mut out = String::new();
        csv_row(&mut out, &CSV_HEADER.map(String::from));
        for b in &self.books {
            csv_row(
                &mut out,
                &row(&[
                    ("record_type", "book".into()),
                    ("isbn", b.isbn.to_string()),
                    ("title", b.title.clone()),
                    ("series_title", opt(&b.series_title)),
                    (
                        "authors",
                        serde_json::to_string(&b.authors).unwrap_or_default(),
                    ),
                    ("publisher", b.publisher.clone()),
                    ("year", b.year.to_string()),
                    ("page_count", b.page_count.to_string()),
                    ("image_url", b.image_url.clone()),
                    ("added_at", b.added_at.clone()),
                    ("status", opt(&b.status)),
                    ("rating", opt(&b.rating)),
                ]),
            );
        }
        for l in &self.reading_logs {
            csv_row(
                &mut out,
                &row(&[
                    ("record_type", "log".into()),
                    ("id", opt(&l.id)),
                    ("isbn", l.isbn.to_string()),
                    ("rating", opt(&l.rating)),
                    ("created_at", l.created_at.clone()),
                    ("session_duration_sec", l.session_duration_sec.to_string()),
                    ("page_start", l.page[0].to_string()),
                    ("page_end", l.page[1].to_string()),
                ]),
            );
        }
        for l in &self.laps {
            csv_row(
                &mut out,
                &row(&[
                    ("record_type", "lap".into()),
                    ("id", l.id.clone()),
                    ("parent_id", l.reading_log_id.clone()),
                    ("created_at", l.created_at.clone()),
                    ("elapsed_ms", l.elapsed_ms.to_string()),
                    ("note", opt(&l.note)),
                    ("ref_page", opt(&l.ref_page)),
                ]),
            );
        }
        out
    }

    pub fn render(&self, format: ExportFormat) -> Result<String, serde_json::Error> {
        match format {
            ExportFormat::Json => self.to_json(),
            ExportFormat::Csv => Ok(self.to_csv()),
        }
    }
}
