use serde_json::{json, Value};

fn formatted(p: &str) -> Option<String> {
    if p.len()!=6 || !p.bytes().all(|b| b.is_ascii_uppercase() || b.is_ascii_digit()) {
        return None;
    }
    let cut = if p[..4].bytes().all(|b| b.is_ascii_digit()) && p.as_bytes()[5].is_ascii_uppercase() {
        4
    } else if p[3..].bytes().all(|b| b.is_ascii_digit()) && p[..3].bytes().any(|b| b.is_ascii_uppercase()) {
        3
    } else { return None };
    Some(format!("{}-{}", &p[..cut], &p[cut..]))
}

pub fn plan(body: &str) -> Option<Value> {
    let data:Value=serde_json::from_str(body).ok()?;
    let plate=formatted(data["placa"].as_str()?)?;
    Some(json!({"plate":plate,"steps":["VENDER SOAT INDIVIDUAL","BUSCAR","NUEVO","CONTINUAR","BUSCAR","CONTINUAR"]}))
}
#[test]
fn formatos(){
    assert_eq!(formatted("A1B123").as_deref(),Some("A1B-123"));
    assert_eq!(formatted("12345Y").as_deref(),Some("1234-5Y"));
    assert!(formatted("AAAAAA").is_none());
    assert!(formatted("123456").is_none());
}
