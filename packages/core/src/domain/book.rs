use crate::domain::isbn::{is_manual_id, Isbn};
use serde::{Deserialize, Serialize};

/// Book entity - core domain model
#[derive(Serialize, Deserialize, PartialEq, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Book {
    /// 主キー。ISBN のない本は `is_manual_id` の範囲の内部 ID
    pub isbn: u64,
    pub title: String,
    pub series_title: Option<String>,
    pub authors: Vec<String>,
    pub publisher: String,
    pub year: u32,
    pub page_count: u32,
    pub image_url: String,
    /// 日本十進分類法 (NDC) の分類記号 ("913.6" など)。国立国会図書館の 10 版、無ければ 9 版。不明は None
    pub ndc: Option<String>,
    pub created_at: Option<String>,
}

impl Book {
    /// Create a new Book with required fields
    #[allow(clippy::too_many_arguments)]
    pub fn new(
        isbn: u64,
        title: String,
        authors: Vec<String>,
        publisher: String,
        year: u32,
        page_count: u32,
        image_url: String,
        created_at: Option<String>,
    ) -> Self {
        Self {
            isbn,
            title,
            series_title: None,
            authors,
            publisher,
            year,
            page_count,
            image_url,
            ndc: None,
            created_at,
        }
    }

    /// Validate book data
    pub fn validate(&self) -> Result<(), String> {
        if !is_manual_id(self.isbn) {
            Isbn::new(self.isbn).map_err(|e| format!("Invalid ISBN: {}", e))?;
        }

        if self.title.trim().is_empty() {
            return Err("Title cannot be empty".to_string());
        }
        if self.authors.is_empty() {
            return Err("Book must have at least one author".to_string());
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_book_creation() {
        let book = Book::new(
            9784873119038,
            "プログラミングRust".to_string(),
            vec!["Jim Blandy".to_string()],
            "オライリー・ジャパン".to_string(),
            2018,
            600,
            "https://example.com/image.jpg".to_string(),
            Some("2024-01-01T00:00:00Z".to_string()),
        );

        assert_eq!(book.isbn, 9784873119038);
        assert_eq!(book.title, "プログラミングRust");
        assert!(book.validate().is_ok());
    }

    #[test]
    fn test_book_validation_empty_title() {
        let book = Book::new(
            9784873119038,
            "".to_string(),
            vec!["Author".to_string()],
            "Publisher".to_string(),
            2024,
            100,
            "".to_string(),
            Some("2024-01-01T00:00:00Z".to_string()),
        );

        assert!(book.validate().is_err());
    }

    #[test]
    fn test_book_validation_manual_id() {
        let book = Book::new(
            crate::domain::manual_id_from(42),
            "同人誌".to_string(),
            vec!["Author".to_string()],
            "".to_string(),
            0,
            0,
            "".to_string(),
            None,
        );
        assert!(book.validate().is_ok());
    }

    #[test]
    fn test_book_validation_no_authors() {
        let book = Book::new(
            9784873119038,
            "Title".to_string(),
            vec![],
            "Publisher".to_string(),
            2024,
            100,
            "".to_string(),
            Some("2024-01-01T00:00:00Z".to_string()),
        );

        assert!(book.validate().is_err());
    }
}
