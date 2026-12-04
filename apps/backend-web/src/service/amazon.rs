use bookie_core::domain::Book;

pub fn isbn10(isbn: u64) -> Option<String> {
    let s = isbn.to_string();
    if s.len() != 13 || !s.starts_with("978") {
        return None;
    }
    let digits = &s[3..12];
    let sum: u32 = digits
        .bytes()
        .enumerate()
        .map(|(i, b)| (10 - i as u32) * (b - b'0') as u32)
        .sum();
    let check = (11 - sum % 11) % 11;
    Some(format!(
        "{}{}",
        digits,
        if check == 10 {
            "X".to_string()
        } else {
            check.to_string()
        }
    ))
}

pub fn parse(isbn: u64, html: &str) -> Option<Book> {
    if html.to_ascii_lowercase().contains("captcha") || !html.contains("amazon") {
        return None;
    }
    let mut text = String::new();
    let mut tag = false;
    for ch in html.chars() {
        match ch {
            '<' => {
                tag = true;
                text.push(' ');
            }
            '>' => tag = false,
            _ if !tag => text.push(ch),
            _ => {}
        }
    }
    let mut pages = 0;
    for label in ["本の長さ", "ページ数", "ページ"] {
        for (index, _) in text.match_indices(label) {
            let after = &text[index + label.len()..];
            let segment: String = after.chars().take(100).collect();
            for token in segment.split(|c: char| !c.is_ascii_digit()) {
                if let Ok(n) = token.parse::<u32>() {
                    if (1..100000).contains(&n) {
                        pages = n;
                        break;
                    }
                }
            }
            if pages > 0 {
                break;
            }
        }
        if pages > 0 {
            break;
        }
    }
    let title = ["id=\"productTitle\"", "id='productTitle'"]
        .iter()
        .find_map(|marker| {
            let tail = html.split_once(marker)?.1;
            Some(
                tail.split_once('>')?
                    .1
                    .split('<')
                    .next()?
                    .trim()
                    .to_string(),
            )
        })
        .unwrap_or_default();
    if pages == 0 && title.is_empty() {
        return None;
    }
    Some(Book {
        isbn,
        title,
        series_title: None,
        authors: vec![],
        publisher: String::new(),
        year: 0,
        page_count: pages,
        image_url: String::new(),
        ndc: None,
        created_at: None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn conversion() {
        assert_eq!(isbn10(9784003101018).as_deref(), Some("4003101014"));
        assert_eq!(isbn10(9791234567896), None);
    }
    #[test]
    fn pages() {
        let b = parse(
            1,
            "<html>amazon<div>本の長さ</div><span>564ページ</span></html>",
        )
        .unwrap();
        assert_eq!(b.page_count, 564);
        assert!(parse(1, "amazon captcha 本の長さ 10ページ").is_none());
    }
}
