//! 読書統計。ログの一覧から計算する純粋関数。

use std::collections::BTreeSet;

use bookie_core::domain::ReadingLog;
use chrono::{DateTime, Duration, NaiveDate, Utc};
use serde::Serialize;

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Stats {
    /// 所持している本の冊数
    pub books: u64,
    /// 読書セッション数
    pub sessions: u64,
    pub total_reading_sec: u64,
    /// 各セッションの (終了ページ - 開始ページ) の合計
    pub total_pages: u64,
    pub average_session_sec: u64,
    pub longest_session_sec: u64,
    /// 1 時間あたりのページ数。読書時間が 0 ならなし。
    pub pages_per_hour: Option<f64>,
    /// 読書した日数。日付は各ログを記録したときのオフセットで数える。
    pub reading_days: u64,
    /// 今日 (UTC) または昨日まで続いている連続日数
    pub current_streak_days: u64,
    pub last_7_days_sec: u64,
    pub last_30_days_sec: u64,
}

pub fn compute(books: u64, logs: &[ReadingLog], now: DateTime<Utc>) -> Stats {
    let total_reading_sec: u64 = logs.iter().map(|l| l.session_duration_sec).sum();
    let total_pages: u64 = logs.iter().map(|l| u64::from(l.pages_read())).sum();
    let sessions = logs.len() as u64;

    let parsed: Vec<(DateTime<chrono::FixedOffset>, &ReadingLog)> = logs
        .iter()
        .filter_map(|l| Some((DateTime::parse_from_rfc3339(&l.created_at).ok()?, l)))
        .collect();
    let days: BTreeSet<NaiveDate> = parsed.iter().map(|(t, _)| t.date_naive()).collect();
    let within = |d: Duration| -> u64 {
        parsed
            .iter()
            .filter(|(t, _)| t.with_timezone(&Utc) > now - d)
            .map(|(_, l)| l.session_duration_sec)
            .sum()
    };

    Stats {
        books,
        sessions,
        total_reading_sec,
        total_pages,
        average_session_sec: total_reading_sec.checked_div(sessions).unwrap_or(0),
        longest_session_sec: logs
            .iter()
            .map(|l| l.session_duration_sec)
            .max()
            .unwrap_or(0),
        pages_per_hour: (total_reading_sec > 0).then(|| {
            (total_pages as f64 * 3600.0 / total_reading_sec as f64 * 10.0).round() / 10.0
        }),
        reading_days: days.len() as u64,
        current_streak_days: streak(&days, now.date_naive()),
        last_7_days_sec: within(Duration::days(7)),
        last_30_days_sec: within(Duration::days(30)),
    }
}

/// 最新の読書日から遡る連続日数。最新が今日でも昨日でもなければ 0。
fn streak(days: &BTreeSet<NaiveDate>, today: NaiveDate) -> u64 {
    let Some(&latest) = days.iter().next_back() else {
        return 0;
    };
    if latest < today - Duration::days(1) {
        return 0;
    }
    let mut count = 0;
    let mut day = latest;
    while days.contains(&day) {
        count += 1;
        day -= Duration::days(1);
    }
    count
}

#[cfg(test)]
mod tests {
    use super::*;

    fn log(created_at: &str, sec: u64, pages: [u16; 2]) -> ReadingLog {
        ReadingLog {
            id: None,
            isbn: 9784003101018,
            created_at: created_at.to_string(),
            session_duration_sec: sec,
            page: pages,
            rating: None,
        }
    }

    fn now() -> DateTime<Utc> {
        DateTime::parse_from_rfc3339("2026-03-10T12:00:00+00:00")
            .unwrap()
            .with_timezone(&Utc)
    }

    #[test]
    fn empty_is_all_zero() {
        let s = compute(0, &[], now());
        assert_eq!(s.sessions, 0);
        assert_eq!(s.average_session_sec, 0);
        assert_eq!(s.pages_per_hour, None);
        assert_eq!(s.current_streak_days, 0);
    }

    #[test]
    fn totals_and_windows() {
        let logs = vec![
            log("2026-03-10T08:00:00+00:00", 1800, [1, 31]),
            log("2026-03-09T08:00:00+00:00", 3600, [31, 91]),
            log("2026-03-09T20:00:00+00:00", 600, [91, 101]),
            log("2026-02-01T08:00:00+00:00", 7200, [0, 100]),
        ];
        let s = compute(2, &logs, now());
        assert_eq!(s.books, 2);
        assert_eq!(s.sessions, 4);
        assert_eq!(s.total_reading_sec, 13200);
        assert_eq!(s.total_pages, 30 + 60 + 10 + 100);
        assert_eq!(s.average_session_sec, 3300);
        assert_eq!(s.longest_session_sec, 7200);
        assert_eq!(s.reading_days, 3);
        assert_eq!(s.current_streak_days, 2);
        assert_eq!(s.last_7_days_sec, 6000);
        assert_eq!(s.last_30_days_sec, 6000);
        assert_eq!(s.pages_per_hour, Some(54.5));
    }

    #[test]
    fn streak_broken_when_latest_is_old() {
        let logs = vec![log("2026-03-07T08:00:00+00:00", 60, [1, 2])];
        assert_eq!(compute(1, &logs, now()).current_streak_days, 0);
        let logs = vec![log("2026-03-09T08:00:00+00:00", 60, [1, 2])];
        assert_eq!(compute(1, &logs, now()).current_streak_days, 1);
    }
}
