use bookie_core::domain::Book;
use serde_json::Value;

pub fn parse(isbn: u64, text: &str) -> Option<Book> {
    let response: Value = serde_json::from_str(text).ok()?;
    let record = response.as_array()?.first()?.as_object()?;
    let summary = record.get("summary")?.as_object()?;
    let field = |name: &str| {
        summary
            .get(name)
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim()
            .to_owned()
    };
    let title = field("title");
    if title.is_empty() {
        return None;
    }
    let series = field("series");
    let author = bookie_core::application::book_search::normalize_author(&field("author"));
    let page_count = record
        .get("onix")
        .and_then(|onix| onix.pointer("/DescriptiveDetail/Extent"))
        .and_then(Value::as_array)
        .and_then(|extents| {
            extents.iter().find_map(|extent| {
                let kind = extent.get("ExtentType")?.as_str()?;
                let unit = extent.get("ExtentUnit")?.as_str()?;
                if kind != "11" || unit != "03" {
                    return None;
                }
                extent.get("ExtentValue")?.as_str()?.parse().ok()
            })
        })
        .unwrap_or(0);
    Some(Book {
        isbn,
        title,
        series_title: (!series.is_empty()).then_some(series),
        authors: if author.is_empty() {
            vec![]
        } else {
            vec![author]
        },
        publisher: field("publisher"),
        year: field("pubdate")
            .get(..4)
            .and_then(|s| s.parse().ok())
            .unwrap_or(0),
        page_count,
        image_url: field("cover"),
        ndc: None,
        created_at: None,
    })
}

#[cfg(test)]
mod tests {
    use super::parse;

    #[test]
    fn parses_summary_and_page_extent() {
        let book = parse(9784003101018, r#"[{"summary":{"title":"題名","series":"叢書","author":"著者","publisher":"出版社","pubdate":"202401","cover":"https://example.com/cover.jpg"},"onix":{"DescriptiveDetail":{"Extent":[{"ExtentType":"00","ExtentUnit":"03","ExtentValue":"9"},{"ExtentType":"11","ExtentUnit":"03","ExtentValue":"240"}]}}}]"#).unwrap();
        assert_eq!(book.title, "題名");
        assert_eq!(book.series_title.as_deref(), Some("叢書"));
        assert_eq!(book.authors, ["著者"]);
        assert_eq!(book.publisher, "出版社");
        assert_eq!(book.year, 2024);
        assert_eq!(book.page_count, 240);
        assert_eq!(book.image_url, "https://example.com/cover.jpg");
    }

    #[test]
    fn normalizes_author() {
        let book = parse(
            1,
            r#"[{"summary":{"title":"題名","author":"Žižek, Slavoj, 1949-"}}]"#,
        )
        .unwrap();
        assert_eq!(book.authors, ["Slavoj Žižek"]);
    }

    #[test]
    fn ignores_missing_and_invalid_records() {
        assert!(parse(1, "[null]").is_none());
        assert!(parse(1, "not json").is_none());
        assert!(parse(1, r#"[{"summary":{"title":""}}]"#).is_none());
        let book = parse(1, r#"[{"summary":{"title":"題名","pubdate":"不明"}}]"#).unwrap();
        assert_eq!(book.year, 0);
        assert_eq!(book.page_count, 0);
    }
}
