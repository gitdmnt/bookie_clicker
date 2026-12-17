mod api_token;
mod db;
mod handlers;
mod mcp;
mod middleware;
mod models;
mod principal;
mod service;
mod session;
mod utils;

use worker::*;

#[event(fetch)]
async fn main(req: Request, env: Env, ctx: Context) -> Result<Response> {
    console_error_panic_hook::set_once();

    let router = Router::new();

    let router_result = router
        //
        // Health check
        .get("/health", |_, _| Response::ok("OK"))
        //
        // Authentication
        .post_async("/api/auth/google/callback", handlers::auth::google_callback)
        .get_async("/api/auth/me", handlers::auth::get_current_user)
        .post_async("/api/auth/logout", handlers::auth::logout)
        .get_async("/api/admin/books", handlers::admin::list)
        .patch_async("/api/admin/books/:isbn", handlers::admin::patch)
        .put_async("/api/admin/books/:isbn/cover", handlers::admin::cover)
        .get_async("/api/admin/contacts", handlers::contact::list)
        .post_async("/api/contact", handlers::contact::create)
        //
        // Book operations
        .post_async("/api/books", |req, route| {
            handlers::books::add_book(req, route, &ctx)
        })
        .get_async("/api/books", handlers::books::select_books)
        .delete_async("/api/books", handlers::books::delete_books)
        //
        // Cover images (R2)
        .put_async("/api/books/:isbn/cover", handlers::covers::put_cover)
        .get_async("/covers/:key", handlers::covers::get_cover)
        //
        // Book search
        .post_async("/api/books/search", |req, route| {
            handlers::books::search_books(req, route, &ctx)
        })
        //
        // ReadingLog operations
        .post_async("/api/reading-logs", handlers::reading_logs::add_reading_log)
        .get_async(
            "/api/reading-logs",
            handlers::reading_logs::select_reading_logs,
        )
        .delete_async(
            "/api/reading-logs",
            handlers::reading_logs::delete_reading_logs,
        )
        //
        // Lap operations
        .post_async("/api/laps", handlers::laps::add_laps)
        .get_async("/api/laps", handlers::laps::select_laps)
        .delete_async("/api/laps/:id", handlers::laps::delete_lap)
        //
        // Timer session operations
        .post_async("/api/timer/sessions", handlers::timer::start_session)
        .get_async(
            "/api/timer/sessions/current",
            handlers::timer::get_current_session,
        )
        .patch_async(
            "/api/timer/sessions/:id/stop",
            handlers::timer::stop_session,
        )
        .patch_async(
            "/api/timer/sessions/:id/resume",
            handlers::timer::resume_session,
        )
        .post_async(
            "/api/timer/sessions/:id/save",
            handlers::timer::save_session,
        )
        .delete_async("/api/timer/sessions", handlers::timer::reset_session)
        //
        // Export
        .get_async("/api/export", handlers::export::export_database)
        //
        // API token management (login session only)
        .get_async("/api/tokens", handlers::tokens::list_tokens)
        .post_async("/api/tokens", handlers::tokens::create_token)
        .delete_async("/api/tokens/:id", handlers::tokens::revoke_token)
        //
        // REST v1 (API token or session)
        .get_async("/api/v1/me", handlers::v1::me)
        .get_async("/api/v1/books", handlers::v1::list_books)
        .post_async("/api/v1/books", |req, route| {
            handlers::v1::add_book(req, route, &ctx)
        })
        .get_async("/api/v1/books/search", |req, route| {
            handlers::v1::search_books(req, route, &ctx)
        })
        .get_async("/api/v1/reading-logs", handlers::v1::list_reading_logs)
        .post_async("/api/v1/reading-logs", handlers::v1::create_reading_log)
        .get_async("/api/v1/reading-logs/:id", handlers::v1::get_reading_log)
        .patch_async("/api/v1/reading-logs/:id", handlers::v1::update_reading_log)
        .delete_async("/api/v1/reading-logs/:id", handlers::v1::delete_reading_log)
        .get_async("/api/v1/reading-logs/:id/laps", handlers::v1::list_laps)
        .post_async("/api/v1/reading-logs/:id/laps", handlers::v1::add_laps)
        .delete_async("/api/v1/laps/:id", handlers::v1::delete_lap)
        .get_async("/api/v1/stats", handlers::v1::stats)
        .get_async("/api/v1/export", handlers::v1::export)
        //
        // MCP (Streamable HTTP, API token only)。/mcp は wrangler.toml の run_worker_first に
        // 載っている必要があるため、/api/v1/mcp でも同じものを受ける。
        .post_async("/mcp", |req, route| handlers::mcp::post(req, route, &ctx))
        .get_async("/mcp", handlers::mcp::method_not_allowed)
        .delete_async("/mcp", handlers::mcp::method_not_allowed)
        .post_async("/api/v1/mcp", |req, route| {
            handlers::mcp::post(req, route, &ctx)
        })
        .get_async("/api/v1/mcp", handlers::mcp::method_not_allowed)
        .delete_async("/api/v1/mcp", handlers::mcp::method_not_allowed)
        .run(req, env)
        .await;

    // ルーター処理中のエラーもステータス付きレスポンス(既定は500)に変換する
    match router_result {
        Ok(resp) => Ok(resp),
        Err(e) => {
            let (status, message) = utils::errors::error_status(&e);
            Response::error(message, status)
        }
    }
}
