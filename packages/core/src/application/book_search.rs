use crate::domain::isbn::parse_isbn;
use crate::domain::Book;
use crate::ports::HttpClient;

use quick_xml::events::Event;
use quick_xml::name::QName;
use quick_xml::reader::Reader;

/// Application service: Search for books by ISBN using NDL API
pub async fn search_book_by_isbn<C: HttpClient>(
    isbn: &str,
    client: &C,
) -> Result<Vec<Book>, String> {
    // parse_isbn returns canonical ISBN-13 as u64
    let isbn_num = parse_isbn(isbn)
        .map_err(|e| format!("Failed to parse ISBN before search'{}': {}", isbn, e))?;
    let isbn_13 = isbn_num.to_string();

    let try_query = async |query_isbn: &str| -> Result<Vec<Book>, String> {
        let url = format!(
            "https://ndlsearch.ndl.go.jp/api/sru?operation=searchRetrieve&recordSchema=dcndl&recordPacking=xml&query=isbn%3d{}",
            query_isbn
        );
        dbg!("Querying NDL API URL: {}", &url);
        let text = client.get_text(&url).await?;
        let books = parse_response(&text)?;
        Ok(books)
    };

    // try ISBN-13 first
    let mut books = try_query(&isbn_13).await?;
    if !books.is_empty() {
        // ensure ISBN and image_url are set if parser didn't provide them
        for b in books.iter_mut() {
            if b.isbn == 0 {
                b.isbn = isbn_num;
            }
            if b.image_url.is_empty() && b.isbn != 0 {
                b.image_url = format!("https://ndlsearch.ndl.go.jp/thumbnail/{}.jpg", b.isbn);
            }
        }
        return Ok(books);
    }

    // fallback: try ISBN-10 (last 10 chars of ISBN-13)
    if isbn_13.len() >= 13 {
        if let Some(isbn_10) = isbn_13.get(3..13) {
            let mut books_10 = try_query(isbn_10).await?;
            for b in books_10.iter_mut() {
                if b.isbn == 0 {
                    b.isbn = isbn_num;
                }
                if b.image_url.is_empty() && b.isbn != 0 {
                    b.image_url = format!("https://ndlsearch.ndl.go.jp/thumbnail/{}.jpg", b.isbn);
                }
            }
            return Ok(books_10);
        }
    }

    Ok(Vec::new())
}

fn parse_response(response: &str) -> Result<Vec<Book>, String> {
    let mut reader = Reader::from_str(response);
    reader.config_mut().trim_text(true);

    let mut books = Vec::new();

    loop {
        match reader.read_event() {
            Err(e) => {
                return Err(format!(
                    "Error parsing XML at position {}: {}",
                    reader.error_position(),
                    e
                ))
            }
            Ok(Event::Start(e)) if e.name().as_ref() == b"record" => {
                books.push(parse_record(&mut reader)?);
            }
            Ok(Event::Eof) => break,

            _ => (),
        }
    }

    Ok(books)
}

fn text_of_element(reader: &mut Reader<&[u8]>, name: &[u8]) -> Result<String, String> {
    // read_text returns a Cow<str> — convert to String
    reader
        .read_text(QName(name))
        .map(|cow| cow.to_string())
        .map_err(|e| {
            format!(
                "Error reading text for {:?}: {}",
                String::from_utf8_lossy(name),
                e
            )
        })
}

fn parse_inner_value(reader: &mut Reader<&[u8]>, name: &[u8]) -> Result<String, String> {
    let mut buf = Vec::new();
    loop {
        match reader.read_event_into(&mut buf) {
            Err(e) => return Err(format!("Error parsing rdf:value: {}", e)),
            Ok(Event::Start(e)) if e.name().as_ref() == name => {
                let val = reader
                    .read_text(e.name())
                    .map(|cow| cow.to_string())
                    .unwrap_or_default();
                // consume until end of parent handled by caller
                return Ok(val);
            }
            Ok(Event::End(_)) | Ok(Event::Eof) => break,
            _ => (),
        }
        buf.clear();
    }
    Ok(String::new())
}

fn parse_inner_values(reader: &mut Reader<&[u8]>, name: &[u8]) -> Result<Vec<String>, String> {
    let mut buf = Vec::new();
    let mut values = Vec::new();
    loop {
        match reader.read_event_into(&mut buf) {
            Err(e) => return Err(format!("Error parsing rdf:value: {}", e)),
            Ok(Event::Start(e)) if e.name().as_ref() == name => {
                let val = reader
                    .read_text(e.name())
                    .map(|cow| cow.to_string())
                    .unwrap_or_default();
                values.push(val);
            }
            Ok(Event::End(_)) | Ok(Event::Eof) => break,
            _ => (),
        }
        buf.clear();
    }
    Ok(values)
}

fn extract_digits(s: &str) -> String {
    s.chars().filter(|c| c.is_ascii_digit()).collect()
}

fn matches_tag(name: &[u8], tags: &[&[u8]]) -> bool {
    tags.contains(&name)
}

pub fn normalize_author(raw: &str) -> String {
    let mut s = raw.trim();
    if let Some((name, last)) = s.rsplit_once(|c: char| c == ',' || c.is_whitespace()) {
        let mut years = last.trim().split('-');
        let first = years.next().unwrap_or("");
        let second = years.next();
        let is_year = |part: &str| part.len() == 4 && part.bytes().all(|c| c.is_ascii_digit());
        if is_year(first)
            && second.map_or(true, |end| end.is_empty() || is_year(end))
            && years.next().is_none()
        {
            s = name.trim_end_matches(|c: char| c == ',' || c.is_whitespace());
        }
    }
    if let Some((family, given)) = s.split_once(',') {
        if !given.contains(',') && !family.trim().is_empty() && !given.trim().is_empty() {
            let family = family.trim();
            let given = given.trim();
            if family
                .chars()
                .chain(given.chars())
                .any(|c| matches!(c as u32, 0x3040..=0x30ff | 0x3400..=0x9fff | 0xf900..=0xfaff))
            {
                return format!("{}{}", family, given);
            }
            return format!("{} {}", given, family);
        }
    }
    s.to_owned()
}

fn parse_page_count(raw: &str) -> u32 {
    let extent = raw.split(';').next().unwrap_or("");
    if !extent.contains(['p', 'P']) && !extent.contains("ページ") && !extent.contains('頁') {
        return 0;
    }
    let digits: String = extent
        .chars()
        .skip_while(|c| !c.is_ascii_digit())
        .take_while(|c| c.is_ascii_digit())
        .collect();
    digits.parse().unwrap_or(0)
}

fn parse_record(reader: &mut Reader<&[u8]>) -> Result<Book, String> {
    let mut buf = Vec::new();
    let mut title = String::new();
    let mut series_title: Option<String> = None;
    let mut authors: Vec<String> = Vec::new();
    let mut publisher = String::new();
    let mut year: u32 = 0;
    let mut page_count: u32 = 0;
    let mut isbn_str = String::new();
    let mut ndc10: Option<String> = None;
    let mut ndc9: Option<String> = None;

    loop {
        match reader.read_event_into(&mut buf) {
            Err(e) => {
                return Err(format!(
                    "Error parsing XML at position {}: {}",
                    reader.error_position(),
                    e
                ))
            }
            // <dcterms:subject rdf:resource="http://id.ndl.go.jp/class/ndc10/913.6"/>
            Ok(Event::Empty(e)) | Ok(Event::Start(e))
                if e.name().as_ref() == b"dcterms:subject" =>
            {
                if let Some(attr) = e
                    .attributes()
                    .flatten()
                    .find(|a| a.key.as_ref() == b"rdf:resource")
                {
                    let uri = String::from_utf8_lossy(&attr.value).into_owned();
                    if let Some(n) = uri.strip_prefix("http://id.ndl.go.jp/class/ndc10/") {
                        ndc10.get_or_insert_with(|| n.to_string());
                    } else if let Some(n) = uri.strip_prefix("http://id.ndl.go.jp/class/ndc9/") {
                        ndc9.get_or_insert_with(|| n.to_string());
                    }
                }
            }
            Ok(Event::Start(e)) => {
                let name = e.name().as_ref().to_vec();
                if name.as_slice() == b"dc:title" {
                    title = parse_inner_value(reader, b"rdf:value")?;
                } else if name.as_slice() == b"dcndl:seriesTitle" {
                    let s = parse_inner_value(reader, b"rdf:value")?;
                    if !s.is_empty() {
                        series_title = Some(s);
                    }
                } else if name.as_slice() == b"dcterms:creator" {
                    // prefer explicit foaf:name entries, fallback to inner text
                    let name = parse_inner_values(reader, b"foaf:name")?;
                    authors.extend(name);
                } else if matches_tag(name.as_slice(), &[b"dcterms:publisher", b"dc:publisher"]) {
                    publisher = parse_inner_value(reader, b"foaf:name")?;
                    if publisher.is_empty() {
                        publisher = text_of_element(reader, name.as_slice())?;
                    }
                } else if matches_tag(name.as_slice(), &[b"dcterms:issued", b"dc:date"]) {
                    let raw = text_of_element(reader, name.as_slice())?;
                    if let Some(num) = raw.split_whitespace().next() {
                        if let Ok(y) = num.trim().parse::<u32>() {
                            year = y;
                        }
                    }
                } else if name.as_slice() == b"dcterms:extent" {
                    let raw = text_of_element(reader, name.as_slice())?;
                    page_count = parse_page_count(&raw);
                } else if name.as_slice() == b"dcterms:identifier" {
                    // Only accept identifiers explicitly typed as ISBN by rdf:datatype.
                    let attr = e
                        .attributes()
                        .flatten()
                        .find(|a| a.key.as_ref() == b"rdf:datatype");

                    if let Some(attr) = attr {
                        if attr.value.as_ref() == b"http://ndl.go.jp/dcndl/terms/ISBN" {
                            let raw = text_of_element(reader, name.as_slice())?;
                            let digits = extract_digits(&raw);
                            if parse_isbn(&digits).is_ok() {
                                isbn_str = digits;
                            }
                        }
                    }
                } else {
                    // ignore
                }
            }
            Ok(Event::End(e)) if e.name().as_ref() == b"record" => break,
            Ok(Event::Eof) => break,
            _ => (),
        }
        buf.clear();
    }

    // normalize authors
    authors = authors
        .into_iter()
        .map(|a| normalize_author(&a))
        .filter(|s| !s.is_empty())
        .collect();

    let isbn_num = parse_isbn(&isbn_str)
        .map_err(|e| format!("Failed to normalize extracted ISBN '{}': {}", isbn_str, e))?;

    // image_url
    let image_url = if isbn_num != 0 {
        // use isbn_num as string (already 13 ideally)
        let isbn_s = isbn_num.to_string();
        format!("https://ndlsearch.ndl.go.jp/thumbnail/{}.jpg", isbn_s)
    } else {
        String::new()
    };

    Ok(Book {
        isbn: isbn_num,
        title,
        series_title,
        authors,
        publisher,
        year,
        page_count,
        image_url,
        ndc: ndc10.or(ndc9),
        created_at: None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_response_parses_basic_record() {
        let xml = r#"
<searchRetrieveResponse>
  <records>
    <record>
      <recordData>
        <rdf:RDF>
          <dcndl:BibResource>
            <dc:title><rdf:Description><rdf:value>サンプルタイトル</rdf:value></rdf:Description></dc:title>
            <dcndl:seriesTitle><rdf:Description><rdf:value>シリーズ</rdf:value></rdf:Description></dcndl:seriesTitle>
            <dcterms:creator><rdf:Description><foaf:Agent><foaf:name>山田, 太郎</foaf:name></foaf:Agent></rdf:Description></dcterms:creator>
            <dcterms:publisher><foaf:Agent><foaf:name>出版社名</foaf:name></foaf:Agent></dcterms:publisher>
            <dcterms:issued>2001</dcterms:issued>
            <dcterms:extent>203p ; 26cm</dcterms:extent>
            <dcterms:identifier rdf:datatype="http://ndl.go.jp/dcndl/terms/ISBN">4102130225</dcterms:identifier>
          </dcndl:BibResource>
          <dcndl:Item rdf:about="https://ndlsearch.ndl.go.jp/books/R100000001-I13111154642218#item">
            <dcndl:holdingAgent>
              <foaf:Agent>
                <foaf:name>東京都立中央図書館</foaf:name>
                <dcndl:transcription>とうきょうとりつちゅうおうとしょかん</dcndl:transcription>
                <dcterms:identifier rdf:datatype="http://ndl.go.jp/dcndl/terms/NDLLibCode">1311</dcterms:identifier>
              </foaf:Agent>
            </dcndl:holdingAgent>
            <rdfs:seeAlso rdf:resource="https://catalog.library.metro.tokyo.lg.jp/winj/opac/switch-detail-iccap.do?bibid=1154642218"/>
            <dcterms:identifier rdf:datatype="http://ndl.go.jp/dcndl/terms/somokuBibID">1154642218</dcterms:identifier>
            <dcterms:identifier rdf:datatype="http://ndl.go.jp/dcndl/terms/somokuSubID">7118581389</dcterms:identifier>
            <dcndl:callNumber>816.5-5073-2024</dcndl:callNumber>
            <dcndl:availability>閲可/個否/協可</dcndl:availability>
            <dcterms:description>所蔵場所 : 3FB開</dcterms:description>
            <dcterms:description>101</dcterms:description>
          </dcndl:Item>
        </rdf:RDF>
      </recordData>
    </record>
  </records>
</searchRetrieveResponse>
"#;
        let books = parse_response(xml).unwrap();
        assert_eq!(books.len(), 1);
        let b = &books[0];
        assert_eq!(b.title, "サンプルタイトル");
        assert_eq!(b.series_title.as_deref(), Some("シリーズ"));
        assert_eq!(b.authors.len(), 1);
        assert_eq!(b.authors[0], "山田太郎");
        assert_eq!(b.publisher, "出版社名");
        assert_eq!(b.year, 2001);
        assert_eq!(b.page_count, 203);
        // ISBN 4102130225 -> ISBN-13 9784102130223 (starts with 978)
        assert!(b.isbn.to_string().starts_with("978"));
        assert!(b.created_at.is_none());
    }

    #[test]
    fn parse_response_errors_if_typed_identifier_missing() {
        let xml = r#"
<searchRetrieveResponse>
  <records>
    <record>
      <recordData>
        <rdf:RDF>
          <dcndl:BibResource>
            <dc:title><rdf:Description><rdf:value>サンプルタイトル</rdf:value></rdf:Description></dc:title>
            <!-- no typed ISBN here -->
          </dcndl:BibResource>
        </rdf:RDF>
      </recordData>
    </record>
  </records>
</searchRetrieveResponse>
"#;
        let res = parse_response(xml);
        assert!(res.is_err());
    }

    fn ndl_xml_with_subjects(subjects: &str) -> String {
        format!(
            r#"<searchRetrieveResponse><records><record><recordData><rdf:RDF><dcndl:BibResource>
<dc:title><rdf:Description><rdf:value>タイトル</rdf:value></rdf:Description></dc:title>
<dcterms:identifier rdf:datatype="http://ndl.go.jp/dcndl/terms/ISBN">978-4-06-288437-2</dcterms:identifier>
<dcterms:subject><rdf:Description><rdf:value>哲学</rdf:value></rdf:Description></dcterms:subject>
<dcterms:subject rdf:resource="http://id.ndl.go.jp/class/ndlc/HD86"/>
{subjects}
</dcndl:BibResource></rdf:RDF></recordData></record></records></searchRetrieveResponse>"#
        )
    }

    #[test]
    fn parse_response_reads_ndc_preferring_10th_edition() {
        let ndc = |subjects: &str| {
            parse_response(&ndl_xml_with_subjects(subjects)).unwrap()[0]
                .ndc
                .clone()
        };
        assert_eq!(
            ndc(r#"<dcterms:subject rdf:resource="http://id.ndl.go.jp/class/ndc10/134.96"/>"#)
                .as_deref(),
            Some("134.96")
        );
        // 9 版しか無ければ 9 版
        assert_eq!(
            ndc(r#"<dcterms:subject rdf:resource="http://id.ndl.go.jp/class/ndc9/596.23"/>"#)
                .as_deref(),
            Some("596.23")
        );
        // 両方あれば並び順によらず 10 版
        assert_eq!(
            ndc(
                r#"<dcterms:subject rdf:resource="http://id.ndl.go.jp/class/ndc9/007.1"/>
<dcterms:subject rdf:resource="http://id.ndl.go.jp/class/ndc10/007.13"/>"#
            )
            .as_deref(),
            Some("007.13")
        );
        assert_eq!(ndc(""), None);
    }

    #[test]
    fn parse_response_errors_if_typed_identifier_invalid() {
        let xml = r#"
<searchRetrieveResponse>
  <records>
    <record>
      <recordData>
        <rdf:RDF>
          <dcndl:BibResource>
            <dc:title><rdf:Description><rdf:value>サンプルタイトル</rdf:value></rdf:Description></dc:title>
            <dcterms:identifier rdf:datatype="http://ndl.go.jp/dcndl/terms/ISBN">1234567890</dcterms:identifier>
          </dcndl:BibResource>
        </rdf:RDF>
      </recordData>
    </record>
  </records>
</searchRetrieveResponse>
"#;
        let res = parse_response(xml);
        assert!(res.is_err());
    }

    #[test]
    fn normalize_author_various() {
        assert_eq!(normalize_author("山田, 太郎"), "山田太郎");
        assert_eq!(normalize_author("山田 太郎 2001"), "山田 太郎");
        assert_eq!(normalize_author("Some Org"), "Some Org");
        assert_eq!(normalize_author("Žižek, Slavoj, 1949-"), "Slavoj Žižek");
        assert_eq!(
            normalize_author("Russell, Bertrand, 1872-1970"),
            "Bertrand Russell"
        );
        assert_eq!(normalize_author("高村, 夏輝, 1972-"), "高村夏輝");
        assert_eq!(normalize_author("柚木,麻子"), "柚木麻子");
        assert_eq!(normalize_author("Gradierwerk"), "Gradierwerk");
        assert_eq!(normalize_author("Žižek, Slavoj, 1949-2020"), "Slavoj Žižek");
    }

    #[test]
    fn page_counts() {
        for (raw, expected) in [
            ("504, 2p ; 20cm", 504),
            ("884, 7p ; 26cm", 884),
            ("203p ; 26cm", 203),
            ("xii, 345p", 345),
            ("345p", 345),
            ("345ページ", 345),
            ("1冊", 0),
            ("ページ数なし", 0),
            ("", 0),
        ] {
            assert_eq!(parse_page_count(raw), expected, "{raw}");
        }
    }
}
