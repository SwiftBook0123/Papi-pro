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

fn key(value: &Value) -> String {
    value.as_str().unwrap_or_default().to_ascii_uppercase().chars()
        .filter(|c| c.is_ascii_alphanumeric()).collect()
}

// Patrones_SOAT: 3 coincidencias como mínimo y 80 % por campo.
fn defaults(data: &Value) -> Value {
    let brand = key(&data["marca"]);
    let model = key(&data["modelo"]);
    if brand == "BAJAJ" && ["AUTORIKSHA", "REAUTORIKSHA", "REAUTORISKHA", "REAUTORICKSHA", "REAUTORISJGA"]
        .iter().any(|prefix| model.starts_with(*prefix)) {
        return json!({"clase":"Mototaxi","uso":"Urbano","asientos":"4","autoriksha":true});
    }
    let table: Value = serde_json::from_str(include_str!("patrones.json")).expect("catálogo válido");
    table.get(format!("{brand}:{model}").as_str()).cloned().unwrap_or_else(|| json!({}))
}

pub fn plan(body: &str) -> Option<Value> {
    let data:Value=serde_json::from_str(body).ok()?;
    let plate=formatted(data["placa"].as_str()?)?;
    Some(json!({"plate":plate,"defaults":defaults(&data),"zona":"ICA","steps":["VENDER SOAT INDIVIDUAL","BUSCAR","NUEVO","CONTINUAR","BUSCAR","CONTINUAR"]}))
}
#[test]
fn formatos(){
    assert_eq!(formatted("A1B123").as_deref(),Some("A1B-123"));
    assert_eq!(formatted("12345Y").as_deref(),Some("1234-5Y"));
    assert!(formatted("AAAAAA").is_none());
    assert!(formatted("123456").is_none());
}


#[test]
fn patrones() {
    assert_eq!(defaults(&json!({"marca":"Bajaj","modelo":"RE Autoriksha Torito 4T R"}))["asientos"],"4");
    assert_eq!(defaults(&json!({"marca":"BAJAJ","modelo":"RE Autoriskha"}))["uso"],"Urbano");
    assert_eq!(defaults(&json!({"marca":"DAEWOO","modelo":"TICO"}))["asientos"],"5");
    assert_eq!(defaults(&json!({"marca":"OTRA","modelo":"RE Autoriksha"})),json!({}));
}
