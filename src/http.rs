//! Small single-request loopback HTTP transport. No filesystem paths are served.
use serde_json::{Value, json};
use std::{
    borrow::Cow,
    io::{self, Read, Write},
    net::TcpStream,
    time::Duration,
};
pub const HOST: &str = "127.0.0.1:18765";
pub const ORIGIN: &str = "http://127.0.0.1:18765";
const JSON: &str = "application/json; charset=utf-8";
const TEXT: &str = "text/plain; charset=utf-8";
const HEAD_LIMIT: usize = 16384;
const BODY_LIMIT: usize = 4096;

pub struct Response {
    pub status: u16,
    pub kind: &'static str,
    pub body: Cow<'static, [u8]>,
    pub retry: Option<u64>,
}
impl Response {
    pub fn data(status: u16, v: Value) -> Self {
        Self {
            status,
            kind: JSON,
            body: Cow::Owned(v.to_string().into_bytes()),
            retry: None,
        }
    }
    pub fn error(status: u16, reason: &'static str) -> Self {
        Self::data(status, json!({"error":reason}))
    }
    pub fn wait(reason: &'static str, seconds: u64) -> Self {
        let mut resp = Self::data(429, json!({"error":reason,"retry":seconds}));
        resp.retry = Some(seconds);
        resp
    }
    pub fn token(t: &str) -> Self {
        Self {
            status: 200,
            kind: TEXT,
            body: Cow::Owned(t.as_bytes().to_vec()),
            retry: None,
        }
    }
    fn asset(kind: &'static str, b: &'static [u8]) -> Self {
        Self {
            status: 200,
            kind,
            body: Cow::Borrowed(b),
            retry: None,
        }
    }
}
pub fn asset(path: &str) -> Response {
    macro_rules! include_web {
        ($name:literal,$kind:expr) => {
            Response::asset($kind, include_bytes!(concat!("../web/", $name)))
        };
    }
    const JS: &str = "application/javascript; charset=utf-8";
    const BIN: &str = "application/octet-stream";
    match path {
        "/" => include_web!("index.html", "text/html; charset=utf-8"),
        "/truck.png" => include_web!("truck.png", "image/png"),
        "/mark.svg" => include_web!("mark.svg", "image/svg+xml"),
        "/styles.css" => include_web!("styles.css", "text/css; charset=utf-8"),
        "/core.mjs" => include_web!("core.mjs", JS),
        "/providers.mjs" => include_web!("providers.mjs", JS),
        "/ui.mjs" => include_web!("ui.mjs", JS),
        "/documents.mjs" => include_web!("documents.mjs", JS),
        "/ocr.js" => include_web!("ocr.js", JS),
        "/ocr-core.js" => include_web!("ocr-core.js", JS),
        "/pdf.mjs" => include_web!("pdf.mjs", JS),
        "/pdf.worker.mjs" => include_web!("pdf.worker.mjs", JS),
        "/eng.traineddata" => include_web!("eng.traineddata", BIN),
        "/spa.traineddata" => include_web!("spa.traineddata", BIN),
        "/modelo.json" => include_web!("modelo.json", JSON),
        "/LICENSE-OCR.txt" => include_web!("LICENSE-OCR.txt", TEXT),
        "/LICENSE-PDF.txt" => include_web!("LICENSE-PDF.txt", TEXT),
        _ => Response::error(404, "ruta"),
    }
}

pub struct Request {
    pub post: bool,
    pub path: String,
    pub body: String,
    pub session: String,
}
