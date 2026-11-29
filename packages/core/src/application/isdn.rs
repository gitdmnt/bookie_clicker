//! ISDN (国際標準同人誌番号) の書誌を isdn.jp の XML API から取得する。
//! 仕様: https://isdn.jp/about.html

use quick_xml::events::Event;
use quick_xml::reader::Reader;

use crate::domain::Book;
use crate::ports::HttpClient;

/// isdn.jp から書誌を 1 件取る。落ちている、404、XML が不正、該当なしはすべて `None`
/// (呼び出し側は「見つからない」として扱う)。
pub async fn fetch_book_by_isdn<C: HttpClient>(isdn: u64, client: &C) -> Option<Book> {
    let text = client
        .get_text(&format!("https://isdn.jp/xml/{isdn}"))
        .await
        .ok()?;
    parse_isdn_xml(&text, isdn)
}

/// isdn.jp の XML (`<isdn><item>…`) を `Book` にする。作品名が無い、XML が不正なら `None`。
/// 発行者 (サークル) を著者とし、ページ数は単位が「ページ」のときだけ採る。
pub fn parse_isdn_xml(xml: &str, isdn: u64) -> Option<Book> {
    let mut reader = Reader::from_str(xml);
    reader.config_mut().trim_text(true);
    let mut depth = 0;
    let mut name = String::new();
    let mut fields: Vec<(String, String)> = Vec::new();
    loop {
        match reader.read_event().ok()? {
            Event::Start(e) => {
                depth += 1;
                if depth == 3 {
                    name = String::from_utf8_lossy(e.local_name().as_ref()).into_owned();
                }
            }
            Event::End(_) => {
                depth -= 1;
                name.clear();
            }
            Event::Text(t) if depth == 3 && !name.is_empty() => {
                fields.push((name.clone(), t.decode().ok()?.trim().to_string()));
            }
            Event::Eof => break,
            _ => {}
        }
    }
    if depth != 0 {
        return None;
    }
    let get = |k: &str| {
        fields
            .iter()
            .find(|(n, v)| n == k && !v.is_empty())
            .map(|(_, v)| v.clone())
    };
    let title = get("product-name")?;
    let publisher = get("publisher-name").unwrap_or_default();
    let author = super::book_search::normalize_author(&publisher);
    let year = get("issue-date")
        .and_then(|d| d.get(..4).and_then(|y| y.parse().ok()))
        .unwrap_or(0);
    let page_count = match get("product-capacity-unit").as_deref() {
        Some("ページ" | "頁" | "p" | "P") => get("product-capacity")
            .and_then(|c| c.split('.').next().and_then(|n| n.parse().ok()))
            .unwrap_or(0),
        _ => 0,
    };
    Some(Book::new(
        isdn,
        title,
        if author.is_empty() {
            vec![]
        } else {
            vec![author]
        },
        publisher,
        year,
        page_count,
        get("sample-image-uri").unwrap_or_default(),
        None,
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_publisher_as_author() {
        let xml = "<isdn><item><product-name>題名</product-name><publisher-name>柚木,麻子</publisher-name></item></isdn>";
        let book = parse_isdn_xml(xml, 1).unwrap();
        assert_eq!(book.authors, ["柚木麻子"]);
        assert_eq!(book.publisher, "柚木,麻子");
    }

    const XML: &str = include_str!("fixtures/isdn_2784702901978.xml");

    #[test]
    fn parses_real_response() {
        let b = parse_isdn_xml(XML, 2784702901978).unwrap();
        assert_eq!(b.isbn, 2784702901978);
        assert_eq!(b.title, "みほん同人誌");
        assert_eq!(b.publisher, "見本サークル");
        assert_eq!(b.authors, vec!["見本サークル"]);
        assert_eq!(b.year, 2008);
        assert_eq!(b.page_count, 0);
        assert_eq!(
            b.image_url,
            "https://isdn.jp/images/thumbs/2784702901978.png"
        );
    }

    #[test]
    fn page_count_needs_page_unit() {
        let x = XML
            .replace(
                "<product-capacity></product-capacity>",
                "<product-capacity>32</product-capacity>",
            )
            .replace(
                "<product-capacity-unit></product-capacity-unit>",
                "<product-capacity-unit>ページ</product-capacity-unit>",
            );
        assert_eq!(parse_isdn_xml(&x, 1).unwrap().page_count, 32);
        let x = x.replace(
            "ページ</product-capacity-unit>",
            "分</product-capacity-unit>",
        );
        assert_eq!(parse_isdn_xml(&x, 1).unwrap().page_count, 0);
    }

    #[test]
    fn invalid_xml_is_none() {
        assert!(parse_isdn_xml("<isdn><item><product-name>x</item>", 1).is_none());
        assert!(parse_isdn_xml("not xml", 1).is_none());
        assert!(parse_isdn_xml("<isdn></isdn>", 1).is_none());
    }
}
