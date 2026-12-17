pub mod d1_adapter;
pub mod exec;
pub mod repo;
pub mod repo_contact;
#[cfg(test)]
mod repo_tests;
pub mod repo_tokens;
pub mod repo_v1;
#[cfg(test)]
pub(crate) mod test_support;

pub use d1_adapter::D1Database;
use worker::{Result, RouteContext};

use exec::D1Exec;
use repo::Repo;

pub fn database_from_ctx(ctx: &RouteContext<()>) -> Result<D1Database> {
    let d1 = ctx.env.d1("DB")?;
    Ok(Repo::new(D1Exec::new(d1)))
}
