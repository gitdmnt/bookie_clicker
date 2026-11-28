//! 個人用 API トークン: スコープ、生成、ハッシュ化。
//!
//! 平文 (`bkc_` + 乱数) は発行時に 1 度だけ返し、保存するのは SHA-256 (hex) だけ。

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use uuid::Uuid;

/// 平文トークンの接頭辞。セッショントークン (UUID) と見分けるために使う。
pub const TOKEN_PREFIX: &str = "bkc_";
/// 一覧表示用に保存する先頭の文字数 (接頭辞を含む)。
const DISPLAY_PREFIX_LEN: usize = 8;
/// ユーザーあたりの有効トークン数の上限。
pub const MAX_TOKENS_PER_USER: i64 = 20;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Scope {
    /// 本、読書ログ、ラップ、統計の参照
    Read,
    /// 本、読書ログ、ラップの追加、更新、削除
    Write,
    /// 全データのエクスポート
    Export,
}

impl Scope {
    pub const ALL: [Scope; 3] = [Scope::Read, Scope::Write, Scope::Export];

    pub fn as_str(self) -> &'static str {
        match self {
            Scope::Read => "read",
            Scope::Write => "write",
            Scope::Export => "export",
        }
    }

    pub fn parse(s: &str) -> Option<Scope> {
        Scope::ALL.into_iter().find(|sc| sc.as_str() == s)
    }

    fn bit(self) -> u8 {
        1 << (self as u8)
    }
}

/// スコープの集合
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Scopes(u8);

impl Scopes {
    /// セッション (ブラウザのログイン) は全スコープを持つ。
    pub fn all() -> Self {
        Scopes::from_iter(Scope::ALL)
    }

    pub fn contains(self, scope: Scope) -> bool {
        self.0 & scope.bit() != 0
    }

    pub fn is_empty(self) -> bool {
        self.0 == 0
    }

    pub fn iter(self) -> impl Iterator<Item = Scope> {
        Scope::ALL.into_iter().filter(move |s| self.contains(*s))
    }

    /// 発行リクエストの検証用。未知のスコープと空集合は Err。
    pub fn parse_list<S: AsRef<str>>(names: &[S]) -> Result<Self, String> {
        let mut set = Scopes(0);
        for name in names {
            let scope = Scope::parse(name.as_ref())
                .ok_or_else(|| format!("Unknown scope: {}", name.as_ref()))?;
            set.0 |= scope.bit();
        }
        if set.is_empty() {
            return Err("At least one scope is required".to_string());
        }
        Ok(set)
    }

    /// D1 の `scopes` 列 (カンマ区切り) から復元する。未知の語は無視する (権限は増えない)。
    pub fn from_csv(csv: &str) -> Self {
        csv.split(',')
            .filter_map(|s| Scope::parse(s.trim()))
            .collect()
    }

    pub fn to_csv(self) -> String {
        self.iter().map(Scope::as_str).collect::<Vec<_>>().join(",")
    }
}

impl FromIterator<Scope> for Scopes {
    fn from_iter<I: IntoIterator<Item = Scope>>(iter: I) -> Self {
        Scopes(iter.into_iter().fold(0, |acc, s| acc | s.bit()))
    }
}

impl Serialize for Scopes {
    fn serialize<S: serde::Serializer>(&self, ser: S) -> Result<S::Ok, S::Error> {
        ser.collect_seq(self.iter().map(Scope::as_str))
    }
}

impl<'de> Deserialize<'de> for Scopes {
    fn deserialize<D: serde::Deserializer<'de>>(de: D) -> Result<Self, D::Error> {
        let names = Vec::<String>::deserialize(de)?;
        Scopes::parse_list(&names).map_err(serde::de::Error::custom)
    }
}

/// 一覧、発行レスポンスに載せるトークンのメタ情報 (秘密は含まない)
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ApiToken {
    pub id: String,
    pub name: String,
    /// 先頭数文字。どのトークンかを見分けるためだけに使う。
    pub prefix: String,
    pub scopes: Scopes,
    pub created_at: String,
    pub expires_at: Option<String>,
    pub last_used_at: Option<String>,
}

/// 新しいトークンの平文とその保存用情報
pub struct GeneratedToken {
    pub plaintext: String,
    pub hash: String,
    pub prefix: String,
}

/// 平文トークンを作る。UUID v4 (暗号論的乱数) を 2 つ連結して 244 bit の乱数にする。
pub fn generate_token() -> GeneratedToken {
    let plaintext = format!(
        "{}{}{}",
        TOKEN_PREFIX,
        Uuid::new_v4().simple(),
        Uuid::new_v4().simple()
    );
    GeneratedToken {
        hash: hash_token(&plaintext),
        prefix: plaintext.chars().take(DISPLAY_PREFIX_LEN).collect(),
        plaintext,
    }
}

/// SHA-256 の hex
pub fn hash_token(plaintext: &str) -> String {
    Sha256::digest(plaintext.as_bytes())
        .iter()
        .map(|b| format!("{:02x}", b))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hash_matches_known_sha256() {
        assert_eq!(
            hash_token("abc"),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
    }

    #[test]
    fn generated_tokens_are_unique_and_prefixed() {
        let a = generate_token();
        let b = generate_token();
        assert_ne!(a.plaintext, b.plaintext);
        assert!(a.plaintext.starts_with(TOKEN_PREFIX));
        assert_eq!(a.plaintext.len(), 4 + 64);
        assert_eq!(a.hash, hash_token(&a.plaintext));
        assert!(a.plaintext.starts_with(&a.prefix));
        assert!(!a.hash.contains(&a.plaintext));
    }

    #[test]
    fn scopes_parse_and_roundtrip_csv() {
        let s = Scopes::parse_list(&["write", "read"]).unwrap();
        assert!(s.contains(Scope::Read) && s.contains(Scope::Write));
        assert!(!s.contains(Scope::Export));
        assert_eq!(s.to_csv(), "read,write");
        assert_eq!(Scopes::from_csv("read,write"), s);
        assert_eq!(
            Scopes::from_csv("read,bogus"),
            Scopes::parse_list(&["read"]).unwrap()
        );
    }

    #[test]
    fn scopes_reject_unknown_and_empty() {
        assert!(Scopes::parse_list(&["admin"]).is_err());
        assert!(Scopes::parse_list::<&str>(&[]).is_err());
        assert!(serde_json::from_str::<Scopes>(r#"["read","nope"]"#).is_err());
        assert_eq!(
            serde_json::to_string(&Scopes::all()).unwrap(),
            r#"["read","write","export"]"#
        );
    }
}
